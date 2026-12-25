import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type {
  ComfyConfig,
  K2BuildPromptParams,
  K2BuildPromptResult,
  K2CatalogResponse,
  K2CharOutfitItem,
  K2CharQueryResponse,
  K2CharacterItem,
  K2CostumeTemplate,
  K2MotifItem,
  K2WorkItem
} from '../shared/types';
import { getK2PluginStatus } from './pluginInstaller';

const DEFAULT_ASPECTS = ['16:9', '3:2', '4:3', '1:1', '4:5', '3:4', '2:3', '9:16'];

const CHAR_ALIAS: Record<string, string> = {
  miku: 'hatsune_miku',
  furina: 'furina_(genshin_impact)'
};

const ALIAS_TARGETS = new Set(Object.values(CHAR_ALIAS));

const WORK_ZH_FALLBACK: Record<string, string> = {
  'genshin impact': '原神',
  'honkai: star rail': '崩坏：星穹铁道',
  'blue archive': '蔚蓝档案',
  arknights: '明日方舟',
  fate: 'Fate 系列',
  'azur lane': '碧蓝航线',
  'wuthering waves': '鸣潮',
  'zenless zone zero': '绝区零',
  touhou: '东方Project',
  vocaloid: 'VOCALOID',
  'kantai collection': '舰队Collection',
  hololive: 'hololive',
  idolmaster: '偶像大师',
  umamusume: '赛马娘'
};

const jsonCache = new Map<string, { stamp: string; data: unknown }>();

export function clearK2EditorialCache(): void {
  jsonCache.clear();
}

function readJsonCached<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const st = fs.statSync(filePath);
    const stamp = `${st.mtimeMs}:${st.size}`;
    const hit = jsonCache.get(filePath);
    if (hit && hit.stamp === stamp) {
      return hit.data as T;
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
    jsonCache.set(filePath, { stamp, data: parsed });
    return parsed;
  } catch {
    return fallback;
  }
}

function getK2Dir(config: ComfyConfig): string | null {
  const status = getK2PluginStatus(config);
  if (!status.installed || !status.installDir) return null;
  return status.installDir;
}

function resolveAnimaDataDir(k2Dir: string): string {
  const customNodesDir = path.dirname(k2Dir);
  const liveDir = path.join(customNodesDir, 'Comfyui-Anima-Wardrobe-V6', 'presets');
  if (fs.existsSync(path.join(liveDir, 'anima_v4_characters.json'))) {
    return liveDir;
  }
  return path.join(k2Dir, 'presets', 'anima');
}

function buildWorkMap(animaData: any): {
  workZhByEn: Map<string, string>;
  works: K2WorkItem[];
} {
  const workZhByEn = new Map<string, string>();
  const works: K2WorkItem[] = [];
  const rawWorks = animaData?.works;

  if (rawWorks && typeof rawWorks === 'object') {
    const rows = Array.isArray(rawWorks) ? rawWorks : Object.values(rawWorks);
    for (const w of rows) {
      if (!w || typeof w !== 'object') continue;
      const en = String((w as any).en || '').trim();
      const zh = String((w as any).zh || en).trim();
      const id = String((w as any).id || en).trim();
      const count = Number((w as any).count || 0);
      if (!en) continue;
      workZhByEn.set(en.toLowerCase(), zh || en);
      works.push({ id, en, zh: zh || en, count });
    }
  }
  works.sort((a, b) => b.count - a.count || a.zh.localeCompare(b.zh));
  return { workZhByEn, works };
}

function buildMergedChars(k2Dir: string): {
  chars: K2CharacterItem[];
  works: K2WorkItem[];
} {
  const localRaw = readJsonCached<{ characters?: Record<string, any> }>(
    path.join(k2Dir, 'presets', 'characters.json'),
    {}
  );
  const animaDir = resolveAnimaDataDir(k2Dir);
  const animaRaw = readJsonCached<any>(path.join(animaDir, 'anima_v4_characters.json'), {});
  const { workZhByEn, works } = buildWorkMap(animaRaw);

  const chars: K2CharacterItem[] = [];
  const seen = new Set<string>();

  const localMap = localRaw.characters || {};
  for (const [id, v] of Object.entries(localMap)) {
    if (!v || typeof v !== 'object') continue;
    const workEn = String(v.work || '').trim();
    const workZh =
      workZhByEn.get(workEn.toLowerCase()) ||
      WORK_ZH_FALLBACK[workEn.toLowerCase()] ||
      workEn;
    const thumbFile = v.thumb ? `thumbs/${String(v.thumb).replace(/^thumbs\//, '')}.webp` : '';
    chars.push({
      id,
      zh: String(v.zh || v.short || id),
      workEn,
      workZh,
      thumb: thumbFile ? `neko-media://k2-thumb/${thumbFile}` : '',
      pop: Number(v.pop || 999999),
      local: true
    });
    seen.add(id);
  }

  const animaList = Array.isArray(animaRaw?.characters) ? animaRaw.characters : [];
  for (const c of animaList) {
    if (!c || typeof c !== 'object') continue;
    const id = String(c.tag || c.id || '').trim();
    if (!id || seen.has(id) || ALIAS_TARGETS.has(id)) continue;
    const workEn = String(c.work || '').trim();
    const workZh =
      workZhByEn.get(workEn.toLowerCase()) ||
      WORK_ZH_FALLBACK[workEn.toLowerCase()] ||
      workEn;
    const rawThumb = String(c.thumb || '').trim();
    const thumbUrl = rawThumb
      ? `neko-media://k2-thumb/anima/${encodeURIComponent(rawThumb.replace(/\.webp$/i, '') + '.webp')}`
      : '';
    chars.push({
      id,
      zh: String(c.zh || c.name || id),
      workEn,
      workZh,
      thumb: thumbUrl,
      pop: Number(c.pop || 0)
    });
    seen.add(id);
  }

  return { chars, works };
}

export function getK2Catalog(config: ComfyConfig): K2CatalogResponse {
  const status = getK2PluginStatus(config);
  if (!status.installed || !status.installDir) {
    return {
      installed: false,
      version: '',
      totalMotifs: 0,
      totalChars: 0,
      motifs: [],
      branches: [],
      aspects: [...DEFAULT_ASPECTS],
      costumeTemplates: [],
      works: []
    };
  }

  const k2Dir = status.installDir;
  const manifest = readJsonCached<any>(path.join(k2Dir, 'presets', 'manifest.json'), {});
  const costumesFile = readJsonCached<{ templates?: any[] }>(
    path.join(k2Dir, 'presets', 'costumes.json'),
    {}
  );

  const rawMotifs = Array.isArray(manifest.motifs) ? manifest.motifs : [];
  const branchMap = new Map<string, string>();
  const motifs: K2MotifItem[] = rawMotifs.map((m: any) => {
    const branch = String(m.branch || 'scene');
    const branchZh = String(m.branch_zh || branch);
    if (!branchMap.has(branch)) {
      branchMap.set(branch, branchZh);
    }
    const rawThumb = String(m.thumb || '').replace(/\\/g, '/').replace(/^\/+/, '');
    return {
      id: String(m.id || ''),
      title: String(m.title || m.id || ''),
      zh: String(m.zh || m.title || m.id || ''),
      branch,
      branchZh,
      aspect: String(m.aspect || 'portrait'),
      aspectZh: String(m.aspect_zh || ''),
      ratio: String(m.ratio || '3:4'),
      words: Number(m.words || 0),
      paras: Number(m.paras || 0),
      thumb: rawThumb ? `neko-media://k2-thumb/${rawThumb}` : '',
      tags: Array.isArray(m.tags) ? m.tags.map((t: unknown) => String(t)) : []
    };
  });

  const rawCostumes = Array.isArray(manifest.costume_templates)
    ? manifest.costume_templates
    : Array.isArray(costumesFile.templates)
      ? costumesFile.templates
      : [];
  const costumeTemplates: K2CostumeTemplate[] = rawCostumes.map((t: any) => ({
    id: String(t.id || ''),
    zh: String(t.zh || t.id || ''),
    desc: String(t.desc || '')
  }));

  const { chars, works } = buildMergedChars(k2Dir);

  return {
    installed: true,
    version: status.version,
    totalMotifs: motifs.length,
    totalChars: chars.length,
    motifs,
    branches: Array.from(branchMap.entries()).map(([id, zh]) => ({ id, zh })),
    aspects: [...DEFAULT_ASPECTS],
    costumeTemplates,
    works
  };
}

export function queryK2Chars(
  config: ComfyConfig,
  params: { q?: string; work?: string; offset?: number; limit?: number }
): K2CharQueryResponse {
  const k2Dir = getK2Dir(config);
  if (!k2Dir) {
    return { total: 0, offset: 0, items: [] };
  }

  const q = String(params.q || '').trim().toLowerCase();
  const work = String(params.work || '').trim().toLowerCase();
  const offset = Math.max(0, Number(params.offset) || 0);
  const limit = Math.min(200, Math.max(1, Number(params.limit) || 72));

  let { chars } = buildMergedChars(k2Dir);
  if (q) {
    chars = chars.filter((r) =>
      `${r.zh} ${r.id} ${r.workEn} ${r.workZh}`.toLowerCase().includes(q)
    );
  }
  if (work) {
    chars = chars.filter(
      (r) => r.workEn.toLowerCase() === work || r.workZh.toLowerCase() === work
    );
  }

  return {
    total: chars.length,
    offset,
    items: chars.slice(offset, offset + limit)
  };
}

export function getK2CharOutfits(config: ComfyConfig, charId: string): K2CharOutfitItem[] {
  const k2Dir = getK2Dir(config);
  if (!k2Dir || !charId) return [];

  const animaDir = resolveAnimaDataDir(k2Dir);
  const outfitsData = readJsonCached<{ outfits?: Record<string, { list?: any[] }> }>(
    path.join(animaDir, 'character_outfits.json'),
    {}
  );
  const key = CHAR_ALIAS[charId] || charId;
  const entry = outfitsData.outfits?.[key];
  if (!entry || !Array.isArray(entry.list)) return [];

  return entry.list.map((o) => ({
    id: String(o.id || ''),
    zh: String(o.zh || o.id || '')
  }));
}

export function resolveK2ThumbPath(config: ComfyConfig, tail: string): string | null {
  const k2Dir = getK2Dir(config);
  if (!k2Dir || !tail) return null;

  const clean = tail.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.includes('..')) return null;

  if (clean.startsWith('char/')) {
    const rawId = clean.slice('char/'.length).replace(/\.webp$/i, '').trim();
    if (!rawId) return null;
    const { chars } = buildMergedChars(k2Dir);
    const hit = chars.find((c) => c.id.toLowerCase() === rawId.toLowerCase());
    if (hit?.thumb && hit.thumb.startsWith('neko-media://k2-thumb/')) {
      const innerTail = decodeURIComponent(hit.thumb.slice('neko-media://k2-thumb/'.length));
      if (!innerTail.startsWith('char/')) {
        const resolvedHit = resolveK2ThumbPath(config, innerTail);
        if (resolvedHit) return resolvedHit;
      }
    }
    const sanitized = rawId.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
    const fallbacks = [
      path.join(k2Dir, 'thumbs', `${rawId}.webp`),
      path.join(k2Dir, 'thumbs', `${sanitized}.webp`),
      path.join(k2Dir, 'thumbs', 'anima', `${sanitized}.webp`),
      path.join(k2Dir, 'thumbs', 'anima', `${rawId}.webp`)
    ];
    for (const f of fallbacks) {
      if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
    }
    return null;
  }

  if (clean.startsWith('anima/')) {
    const filename = path.basename(clean);
    const candidates = [
      path.join(k2Dir, 'thumbs', 'anima', filename),
      path.join(path.dirname(k2Dir), 'Comfyui-Anima-Wardrobe-V6', 'presets', 'thumbs', filename)
    ];
    for (const p of candidates) {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
    }
    return null;
  }

  const thumbsRoot = path.resolve(k2Dir, 'thumbs');
  const resolved = path.resolve(k2Dir, clean);
  if (
    resolved !== thumbsRoot &&
    !resolved.startsWith(thumbsRoot + path.sep)
  ) {
    return null;
  }
  if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
    return resolved;
  }
  // characters.json references thumbs/<name>.webp even when the file lives under thumbs/anima/.
  if (clean.startsWith('thumbs/')) {
    const filename = path.basename(clean);
    const stem = filename.replace(/\.webp$/i, '');
    const sanitized = stem.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
    const fallbacks = [
      path.join(k2Dir, 'thumbs', 'anima', filename),
      path.join(path.dirname(k2Dir), 'Comfyui-Anima-Wardrobe-V6', 'presets', 'thumbs', filename),
      path.join(k2Dir, 'thumbs', 'anima', `${sanitized}.webp`),
      path.join(k2Dir, 'thumbs', `${sanitized}.webp`)
    ];
    for (const candidate of fallbacks) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
  }
  return null;
}

function requestK2BuildHttp(port: number, params: K2BuildPromptParams): Promise<K2BuildPromptResult | null> {
  return new Promise((resolve) => {
    const qs = new URLSearchParams({
      motif: params.motifId,
      char: params.charId || 'miku',
      aspect: params.aspect || '3:4',
      costume: params.costume || 'auto',
      item: params.item || '',
      display: params.displayText || '',
      notext: params.noText ? '1' : '0'
    });
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: `/k2ed/build?${qs.toString()}`,
        method: 'GET',
        agent: false
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          if (res.statusCode !== 200) {
            resolve(null);
            return;
          }
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if (parsed?.ok && typeof parsed.text === 'string') {
              resolve({
                ok: true,
                text: parsed.text,
                words: Number(parsed.words || 0),
                paras: Number(parsed.paras || 0)
              });
              return;
            }
          } catch {
            // fallback to python runner
          }
          resolve(null);
        });
      }
    );
    req.setTimeout(3500, () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
    req.end();
  });
}

export async function buildK2Prompt(
  config: ComfyConfig,
  comfyPort: number,
  params: K2BuildPromptParams
): Promise<K2BuildPromptResult> {
  const k2Dir = getK2Dir(config);
  if (!k2Dir) {
    return { ok: false, text: '', error: '未检测到已安装的 Comfyui-K2-Editorial 插件' };
  }

  const rawChar = String(params.charId || '').trim();
  const isNoChar = !rawChar || rawChar === '__custom__' || rawChar === 'none';

  if (comfyPort > 0 && !isNoChar) {
    const httpRes = await requestK2BuildHttp(comfyPort, params);
    if (httpRes) return httpRes;
  }

  const pyExe = config.pythonPath && fs.existsSync(config.pythonPath) ? config.pythonPath : 'python';
  const k2ParentDir = path.dirname(k2Dir);
  const k2PkgName = path.basename(k2Dir);
  const pyCode = [
    'import sys, types, json, importlib',
    'sys.path.insert(0, sys.argv[1])',
    'p = json.loads(sys.argv[2])',
    'pkg = sys.argv[3]',
    'fp = types.ModuleType("folder_paths")',
    'fp.get_folder_paths = lambda k: [sys.argv[1]] if k == "custom_nodes" else []',
    'sys.modules["folder_paths"] = fp',
    'K = importlib.import_module(pkg + ".k2ed_node")',
    'A = importlib.import_module(pkg + ".assembler")',
    'B = importlib.import_module(pkg + ".anima_bridge")',
    'raw_char = (p.get("charId") or "").strip()',
    'is_no_char = (not raw_char) or (raw_char in ("__custom__", "none"))',
    'char_id = "__custom_oc__" if is_no_char else raw_char',
    'custom_desc = (p.get("customCharacter") or "").strip()',
    'motif_id = p.get("motifId") or ""',
    'aspect = p.get("aspect") or "3:4"',
    'costume_raw = p.get("costume") or "auto"',
    'costume = "auto" if costume_raw in ("auto", K.AUTO) else ("keep" if costume_raw in ("keep", K.KEEP) else costume_raw)',
    'item = p.get("item") or ""',
    'tags = []',
    'if (not is_no_char) and item.startswith("char:"): tags = B.outfit_tags("char", item[5:], char_id)',
    'elif item.startswith("lib:"): tags = B.outfit_tags("lib", item[4:])',
    'if not is_no_char:',
    '    tags, _ = K.auto_official_tags(char_id, motif_id, costume, tags)',
    '    ch = K.resolve_char(char_id)',
    '    if ch is None: raise ValueError("角色不存在: " + str(char_id))',
    'else:',
    '    desc_clause = (", featuring " + custom_desc) if custom_desc else ""',
    '    hair_clause = custom_desc if custom_desc else "smooth long flowing hair"',
    '    identity_text = ("Create an original fictional character" + (": " + custom_desc if custom_desc else " with refined anime editorial proportions, expressive clear eyes, natural hands and clean silhouette") + ". Keep her face, eyes, hands, hair and silhouette crisp and immediately readable without borrowing any existing franchise character traits.")',
    '    ch = {',
    '        "name": (custom_desc if custom_desc else "an original character"),',
    '        "feature_clause": ("featuring an original character as the only physical character" + desc_clause),',
    '        "short": "the original character",',
    '        "identity": identity_text,',
    '        "identity_plain": identity_text,',
    '        "hair_desc": hair_clause,',
    '        "design_language": "her bespoke editorial design language",',
    '        "accent": "pale silver-blue",',
    '        "palette": [["pure white, pearl white and pale silver", 58], ["slate gray and soft charcoal", 16], ["pale ice-blue and mist cyan", 11], ["ivory cream and warm stone", 8], ["matte graphite", 4], ["brushed champagne silver", 2], ["subtle coral-amber accent", 1]],',
    '        "ink": "slate-blue",',
    '        "block": "ice-blue",',
    '        "stain": "mist-cyan",',
    '        "metal": "champagne-silver",',
    '        "minor": "coral-amber",',
    '        "guard": "no duplicate figure, no pre-existing anime IP character, no twin-tail clone",',
    '        "guard_plain": "no duplicate figure, no pre-existing anime IP character",',
    '        "zh": "原创角色",',
    '    }',
    'text, _log = A.assemble(motif_id, char_id, aspect, costume, char_obj=ch, outfit_tags=tags, display_text=p.get("displayText") or "", no_text=bool(p.get("noText")))',
    'rep = A.validate(text, None if is_no_char or char_id == "keep" else char_id, A.seed_branch(motif_id), A.seed_character(motif_id))',
    'print("__K2_JSON__:" + json.dumps({"ok": True, "text": text, "words": rep.get("words", 0), "paras": rep.get("paras", 0)}, ensure_ascii=False))'
  ].join('\n');

  return new Promise((resolve) => {
    execFile(
      pyExe,
      ['-c', pyCode, k2ParentDir, JSON.stringify(params), k2PkgName],
      { windowsHide: true, timeout: 15000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          resolve({
            ok: false,
            text: '',
            error: stderr?.trim() || err.message
          });
          return;
        }
        const line = stdout
          .split(/\r?\n/)
          .find((l) => l.startsWith('__K2_JSON__:'));
        if (!line) {
          resolve({
            ok: false,
            text: '',
            error: 'K2 装配脚本未返回有效结果'
          });
          return;
        }
        try {
          const parsed = JSON.parse(line.slice('__K2_JSON__:'.length)) as K2BuildPromptResult;
          resolve(parsed);
        } catch (parseErr) {
          resolve({
            ok: false,
            text: '',
            error: parseErr instanceof Error ? parseErr.message : String(parseErr)
          });
        }
      }
    );
  });
}
