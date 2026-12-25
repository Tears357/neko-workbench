import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'neko-updater-test-'));
const downloadsDir = path.join(tempRoot, 'downloads');
const userDataDir = path.join(tempRoot, 'userData');
fs.mkdirSync(downloadsDir, { recursive: true });
fs.mkdirSync(userDataDir, { recursive: true });

let openedPaths = [];
globalThis.__NEKO_TEST_ELECTRON__ = {
  app: {
    getVersion: () => '1.6.2',
    getPath: (name) => (name === 'downloads' ? downloadsDir : userDataDir)
  },
  shell: {
    openPath: async (p) => {
      openedPaths.push(p);
      return '';
    },
    showItemInFolder: () => {}
  }
};

const electronMockPlugin = {
  name: 'mock-electron',
  setup(b) {
    b.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'mock-electron' }));
    b.onLoad({ filter: /.*/, namespace: 'mock-electron' }, () => ({
      contents: `
        export const app = globalThis.__NEKO_TEST_ELECTRON__.app;
        export const shell = globalThis.__NEKO_TEST_ELECTRON__.shell;
        export default { app, shell };
      `,
      loader: 'js'
    }));
  }
};

const updaterBundle = await build({
  entryPoints: ['src/main/appUpdater.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  plugins: [electronMockPlugin]
});
const {
  downloadAndLaunchAppUpdate,
  cancelAppUpdate,
  getAppUpdateLiveState,
  normalizeGitHubMirrorPrefix
} = await import(
  'data:text/javascript;base64,' + Buffer.from(updaterBundle.outputFiles[0].contents).toString('base64')
);

const telaBundle = await build({
  entryPoints: ['src/main/telaManager.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false
});
const { listTelaLoras } = await import(
  'data:text/javascript;base64,' + Buffer.from(telaBundle.outputFiles[0].contents).toString('base64')
);

const compilerBundle = await build({
  entryPoints: ['src/core/workflowCompiler.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false
});
const { resolveMatchingComboOption, compileLiteGraphToApiPrompt } = await import(
  'data:text/javascript;base64,' + Buffer.from(compilerBundle.outputFiles[0].contents).toString('base64')
);

const fakeHub = {
  async hubFetch(url, init = {}) {
    return fetch(url, init);
  }
};

function makeValidExeBuffer(size = 256 * 1024) {
  const buf = Buffer.alloc(size, 0x41);
  buf[0] = 0x4d; // M
  buf[1] = 0x5a; // Z
  return buf;
}

function startServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(() => r()))
      });
    });
  });
}

test('normalizeGitHubMirrorPrefix adds https scheme and trims trailing slashes', () => {
  assert.equal(normalizeGitHubMirrorPrefix('gh-proxy.com/'), 'https://gh-proxy.com');
  assert.equal(normalizeGitHubMirrorPrefix('https://mirror.example.com///'), 'https://mirror.example.com');
  assert.equal(normalizeGitHubMirrorPrefix(''), '');
});

test('stalled stream triggers idle timeout and resumes via HTTP 206 Range with monotonic progress', async () => {
  const payload = makeValidExeBuffer(240 * 1024);
  let reqCount = 0;
  const seenRanges = [];

  const srv = await startServer((req, res) => {
    reqCount += 1;
    const range = req.headers.range;
    seenRanges.push(range || 'none');
    if (reqCount === 1) {
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(payload.length)
      });
      res.write(payload.subarray(0, 96 * 1024));
      // Intentionally stall without ending so idle watchdog fires
      return;
    }
    const m = /^bytes=(\d+)-$/.exec(String(range || ''));
    const start = m ? Number(m[1]) : 0;
    const slice = payload.subarray(start);
    res.writeHead(206, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(slice.length),
      'Content-Range': `bytes ${start}-${payload.length - 1}/${payload.length}`
    });
    res.end(slice);
  });

  try {
    const events = [];
    const res = await downloadAndLaunchAppUpdate(
      {},
      fakeHub,
      `${srv.baseUrl}/neko-workbench-Setup-1.6.1.exe`,
      'neko-workbench-Setup-1.6.1.exe',
      (p) => events.push(p),
      { stallTimeoutMs: 600, maxAttempts: 3, allowAnyUrlForTest: true }
    );

    assert.equal(res.ok, true, res.message);
    assert.equal(res.launched, true);
    assert.equal(seenRanges[0], 'none');
    assert.equal(seenRanges[1], `bytes=${96 * 1024}-`);

    const saved = fs.readFileSync(path.join(downloadsDir, 'neko-workbench-Setup-1.6.1.exe'));
    assert.equal(Buffer.compare(saved, payload), 0);

    // Verify seq strictly increasing and downloading percent never jumps backwards
    let prevSeq = 0;
    let prevDlPct = 0;
    for (const ev of events) {
      assert.ok(ev.seq > prevSeq, 'seq must strictly increase');
      prevSeq = ev.seq;
      if (ev.stage === 'downloading') {
        assert.ok(ev.percent >= prevDlPct, `percent regressed: ${prevDlPct} -> ${ev.percent}`);
        prevDlPct = ev.percent;
      }
    }
  } finally {
    await srv.close();
  }
});

test('single-flight lock blocks concurrent download and cancelAppUpdate cleans up .part', async () => {
  const payload = makeValidExeBuffer(128 * 1024);
  const srv = await startServer((_req, res) => {
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(payload.length)
    });
    res.write(payload.subarray(0, 16 * 1024));
    // Hold open until canceled
  });

  try {
    const firstPromise = downloadAndLaunchAppUpdate(
      {},
      fakeHub,
      `${srv.baseUrl}/neko-workbench-Setup-1.6.1.exe`,
      'neko-workbench-Setup-1.6.1.exe',
      undefined,
      { stallTimeoutMs: 5000, maxAttempts: 2, allowAnyUrlForTest: true }
    );

    await new Promise((r) => setTimeout(r, 80));
    assert.equal(getAppUpdateLiveState().downloading, true);

    const secondRes = await downloadAndLaunchAppUpdate(
      {},
      fakeHub,
      `${srv.baseUrl}/neko-workbench-Setup-1.6.1.exe`,
      'neko-workbench-Setup-1.6.1.exe',
      undefined,
      { allowAnyUrlForTest: true }
    );
    assert.equal(secondRes.ok, false);
    assert.match(secondRes.message, /正在下载/);

    assert.equal(cancelAppUpdate(), true);
    const firstRes = await firstPromise;
    assert.equal(firstRes.ok, false);
    assert.match(firstRes.message, /取消/);
    assert.equal(getAppUpdateLiveState().downloading, false);
    assert.equal(fs.existsSync(path.join(downloadsDir, 'neko-workbench-Setup-1.6.1.exe.part')), false);
  } finally {
    await srv.close();
  }
});

test('HTML error response on mirror falls back to direct URL and succeeds', async () => {
  const payload = makeValidExeBuffer(64 * 1024);
  const srv = await startServer((req, res) => {
    if (req.url?.startsWith('/mirror/')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><body>Rate limited</body></html>');
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(payload.length)
    });
    res.end(payload);
  });

  try {
    const res = await downloadAndLaunchAppUpdate(
      { modelHub: { githubMirrorPrefix: `${srv.baseUrl}/mirror` } },
      fakeHub,
      `${srv.baseUrl}/direct.exe`,
      'fallback-Setup-1.6.1.exe',
      undefined,
      { maxAttempts: 3, allowAnyUrlForTest: true }
    );
    assert.equal(res.ok, true, res.message);
    assert.equal(fs.readFileSync(path.join(downloadsDir, 'fallback-Setup-1.6.1.exe')).length, payload.length);
  } finally {
    await srv.close();
  }
});

test('corrupted non-MZ .exe payload is rejected without overwriting destination', async () => {
  const srv = await startServer((_req, res) => {
    const junk = Buffer.from('NOT_AN_EXE_FILE_CONTENT');
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(junk.length)
    });
    res.end(junk);
  });

  try {
    const res = await downloadAndLaunchAppUpdate(
      {},
      fakeHub,
      `${srv.baseUrl}/bad.exe`,
      'bad-Setup-1.6.1.exe',
      undefined,
      { maxAttempts: 1, allowAnyUrlForTest: true }
    );
    assert.equal(res.ok, false);
    assert.match(res.message, /文件头损坏/);
    assert.equal(fs.existsSync(path.join(downloadsDir, 'bad-Setup-1.6.1.exe')), false);
  } finally {
    await srv.close();
  }
});

test('listTelaLoras discovers .safetensors in Tela modelsDir/loras', () => {
  const modelsDir = path.join(tempRoot, 'tela-models');
  fs.mkdirSync(path.join(modelsDir, 'loras', 'style'), { recursive: true });
  fs.mkdirSync(path.join(modelsDir, 'vae'), { recursive: true });
  fs.writeFileSync(path.join(modelsDir, 'loras', 'style', 'h3_anime.safetensors'), 'x');
  fs.writeFileSync(path.join(modelsDir, 'vae', 'minimax_h3_video_vae_fp16.safetensors'), 'x');
  const found = listTelaLoras({ tela: { modelsDir } });
  assert.equal(found.length, 1);
  assert.equal(found[0].name, 'h3_anime.safetensors');
  assert.equal(found[0].relativePath, 'style/h3_anime.safetensors');
  assert.equal(found[0].rootLabel, 'Tela 模型目录');
});

test('Issue #6: resolveMatchingComboOption and compileWorkflowToApiPrompt align Windows backslash and mixed separators', () => {
  assert.equal(
    resolveMatchingComboOption('Qwen/qwen-image-2.1.safetensors', ['Qwen\\qwen-image-2.1.safetensors']),
    'Qwen\\qwen-image-2.1.safetensors'
  );
  assert.equal(
    resolveMatchingComboOption('a\\b.safetensors', ['a/b.safetensors', 'c\\d.safetensors']),
    'a/b.safetensors'
  );
  assert.equal(
    resolveMatchingComboOption('nosuchdir/foo.safetensors', ['Qwen\\qwen-image-2.1.safetensors']),
    'nosuchdir/foo.safetensors'
  );

  const wf = {
    nodes: [
      {
        id: 1,
        type: 'UNETLoader',
        inputs: [],
        outputs: [{ name: 'MODEL', type: 'MODEL', links: [10] }],
        widgets_values: ['Qwen/qwen-image-2.1.safetensors', 'default']
      },
      {
        id: 2,
        type: 'Power Lora Loader (rgthree)',
        inputs: [{ name: 'model', type: 'MODEL', link: 10 }],
        outputs: [{ name: 'MODEL', type: 'MODEL', links: [] }],
        widgets_values: [
          {},
          { type: 'PowerLoraLoaderHeaderWidget' },
          { on: true, lora: 'Illustrious/style_v1.safetensors', strength: 0.8, strengthTwo: null }
        ]
      }
    ],
    links: [[10, 1, 0, 2, 0, 'MODEL']]
  };
  const objectInfo = {
    UNETLoader: {
      input: {
        required: {
          unet_name: [['Qwen\\qwen-image-2.1.safetensors']],
          weight_dtype: [['default', 'fp8_e4m3fn']]
        }
      }
    },
    LoraLoader: {
      input: {
        required: {
          lora_name: [['Illustrious\\style_v1.safetensors']]
        }
      }
    },
    LoraLoaderModelOnly: {
      input: {
        required: {
          lora_name: [['Illustrious\\style_v1.safetensors']]
        }
      }
    }
  };
  const compiled = compileLiteGraphToApiPrompt(wf, objectInfo);
  assert.equal(compiled['1'].inputs.unet_name, 'Qwen\\qwen-image-2.1.safetensors');
  assert.equal(compiled['2__lora_0'].inputs.lora_name, 'Illustrious\\style_v1.safetensors');
});

test('MAX_RECENT_IMPORTED is aligned at 200 in both draftStore and userPresetStore', () => {
  const draftSrc = fs.readFileSync(path.resolve('src/core/draftStore.ts'), 'utf8');
  const storeSrc = fs.readFileSync(path.resolve('src/main/userPresetStore.ts'), 'utf8');
  assert.match(draftSrc, /export const MAX_RECENT_IMPORTED = 200;/);
  assert.match(storeSrc, /export const MAX_RECENT_IMPORTED = 200;/);
});

test('cross-family classifier trusts folder ownership and MOSS tokens over anima substring', async () => {
  const clfBundle = await build({
    entryPoints: ['src/core/baseModelClassifier.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false
  });
  const { inferModelFamilyKey, areModelFamiliesCompatible } =
    await import('data:text/javascript;base64,' + Buffer.from(clfBundle.outputFiles[0].contents).toString('base64'));
  assert.equal(inferModelFamilyKey('moss_pool\\anima_style.safetensors'), 'moss');
  assert.equal(inferModelFamilyKey('MOSS\\01_画师画风\\Anima二次元风格Base_AnimaStyle_MOSS_Base_BF16_r16a16.safetensors'), 'moss');
  assert.equal(inferModelFamilyKey('MOSS\\02_画质光影滑块\\质量手脚稳定滑块_moss_anima_pure_text_slider_rank16.safetensors'), 'moss');
  assert.equal(areModelFamiliesCompatible('moss_image_sft_int8_convrot.safetensors', 'moss_pool\\anima_nai5_style.safetensors'), true);
  assert.equal(areModelFamiliesCompatible('moss_image_sft_int8_convrot.safetensors', 'Krea2\\01_画师画风\\test.safetensors'), false);
});

test('SaveVideo preserves format/codec under COMFY_DYNAMICCOMBO_V3 and LoadVideo extracts/overrides file', async () => {
  const wcBundle = await build({
    entryPoints: ['src/core/workflowCompiler.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false
  });
  const { compileLiteGraphToApiPrompt, extractEditableControls, applyOverridesToLiteGraph } =
    await import('data:text/javascript;base64,' + Buffer.from(wcBundle.outputFiles[0].contents).toString('base64'));
  const raw = JSON.parse(fs.readFileSync(path.resolve('build/builtin-workflows/SeedVR2-本地视频2倍超分.json'), 'utf8'));
  const controls = extractEditableControls(raw, null);
  const vidCtrl = controls.find((c) => c.kind === 'video' && c.nodeType === 'LoadVideo');
  assert.ok(vidCtrl, 'LoadVideo must be extracted as kind: video');
  assert.equal(vidCtrl.field, 'file');
  const updated = applyOverridesToLiteGraph(raw, { [vidCtrl.nodeId]: { file: 'uploaded_clip.mp4' } });
  const mockObjectInfo = {
    SaveVideo: {
      input: {
        required: {
          video: ['VIDEO'],
          filename_prefix: ['STRING', { default: 'video/out' }],
          format: [
            'COMFY_DYNAMICCOMBO_V3',
            {
              options: [
                {
                  key: 'mp4',
                  inputs: {
                    required: {
                      codec: [['h264', 'av1']]
                    }
                  }
                }
              ]
            }
          ]
        }
      }
    }
  };
  const compiled = compileLiteGraphToApiPrompt(updated, mockObjectInfo);
  const loadNode = Object.values(compiled).find((n) => n.class_type === 'LoadVideo');
  const saveNode = Object.values(compiled).find((n) => n.class_type === 'SaveVideo');
  assert.equal(loadNode.inputs.file, 'uploaded_clip.mp4');
  assert.equal(saveNode.inputs.format, 'mp4');
  assert.equal(saveNode.inputs['format.codec'], 'auto');
});

test('Codex TOML block removal preserves subsequent sections when args contains array brackets', () => {
  const src = fs.readFileSync(path.resolve('src/main/mcpClientInstaller.ts'), 'utf8');
  assert.match(src, /\(\?:\\r\?\\n\(\?!\\s\*\\\[\)\[\^\\r\\n\]\*\)\*/);
  const sample = `[mcp_servers.neko_workbench]\ncommand = "node"\nargs = ["a", "b"]\n\n[mcp_servers.other]\nurl = "http://example.com"\n`;
  const re = /\r?\n?\[mcp_servers\.(?:neko_workbench|"neko-workbench"|'neko-workbench')\][^\r\n]*(?:\r?\n(?!\s*\[)[^\r\n]*)*/m;
  const cleaned = sample.replace(re, '\n').trim();
  assert.equal(cleaned, '[mcp_servers.other]\nurl = "http://example.com"');
});

test.after(() => {
  fs.rmSync(tempRoot, { recursive: true, force: true });
});
