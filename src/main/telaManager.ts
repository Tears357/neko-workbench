import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import type { ComfyConfig, TelaConfig, TelaRequest } from '../shared/types';

export function alignTo32(value: number) {
  if (!Number.isFinite(value)) throw Error('无效尺寸');
  return Math.max(256, Math.ceil(value / 32) * 32);
}

export function computeDwdSinglePassWindowFrames(frames: number) {
  return 5 + 17 * Math.ceil(Math.max(0, frames - 5) / 17);
}

export function validateTelaModelCombo(model: { checkpointPath: string; dwdAdapterPath?: string; useDwd: boolean }) {
  if (model.useDwd && /int[-_]?4|w4a[48]|nvfp4/i.test(path.win32.basename(model.checkpointPath)))
    return '预量化 INT4 底模不支持 pi-H3 1.5 DWD（:fold）覆盖，请切换到 INT8 / BF16 混合底模';
  return '';
}

export function discoverTelaMountLayout(selectedPath: string) {
  let mountRoot = path.resolve(selectedPath);
  const selectedExe = /^tela\.exe$/i.test(path.basename(mountRoot));
  if (selectedExe) {
    mountRoot = path.dirname(mountRoot);
    for (let n = 0; n < 2 && /^bin$/i.test(path.basename(mountRoot)); n++) mountRoot = path.dirname(mountRoot);
  }
  const at = (...parts: string[]) => path.join(mountRoot, ...parts);
  const exePath = (selectedExe ? [path.resolve(selectedPath)] :
    [at('bin','bin','tela.exe'), at('bin','tela.exe'), at('tela.exe')])
    .find(file => fs.statSync(file, { throwIfNoEntry: false })?.isFile());
  if (!exePath) throw Error('未找到 tela.exe，请检查挂载目录');
  const ffmpegDir = [at('tools','ffmpeg'), at('tools','ffmpeg','bin'), path.dirname(exePath)]
    .find(dir => ['ffmpeg.exe','ffprobe.exe'].every(name => fs.existsSync(path.join(dir, name)))) || '';
  return { mountRoot, exePath, ffmpegDir, modelsDir: at('models'), spillDir: at('spill'), outputDir: at('outputs') };
}

export function parseTelaDoctorJson(raw: string) {
  let d: any = {};
  try { d = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) || {}; } catch { /* invalid report */ }
  const gpu = (Array.isArray(d.gpu) ? d.gpu[0] : d.gpu) || d.gpus?.[0] || d.cuda?.devices?.[0] || d.cuda?.gpu || {};
  const tools = d.tools || d.dependencies || d;
  const models = d.models?.inventory || d.models || d;
  const paths = d.paths || d;
  const available = (v: any) => Boolean(v?.found ?? v?.available ?? v?.ok ?? v?.path ?? (typeof v !== 'object' && v));
  const list = (v: any): string[] => {
    const items = Array.isArray(v) ? v : v?.files || v?.items;
    return Array.isArray(items) ? items.map(i => i?.path || i?.name || i?.filename || i).filter(i => typeof i === 'string') : [];
  };
  const version = String(d.tela?.version ?? d.version?.tela ?? d.version ?? d.tela_version ?? '');
  return {
    abiVersion: d.abi_version ?? d.abiVersion ?? d.abi ?? d.tela?.abi_version ?? '', version,
    gpuName: (typeof gpu === 'string' ? gpu : gpu.name) || d.gpu_name || d.gpuName || '', cc: gpu.cc || gpu.compute_capability || d.cc || '',
    vramTotalMb: Number(gpu.vram_total_mb ?? gpu.vram_total_mib ?? gpu.total_vram_mb ?? gpu.vram_mb ?? d.vram_total_mb ?? d.vramTotalMb) || 0,
    hasFfmpeg: available(d.media?.ffmpeg ?? tools.ffmpeg ?? d.ffmpeg ?? d.has_ffmpeg ?? d.hasFfmpeg),
    hasFfprobe: available(d.media?.ffprobe ?? tools.ffprobe ?? d.ffprobe ?? d.has_ffprobe ?? d.hasFfprobe),
    modelsDir: d.models?.dir || paths.models_dir || paths.modelsDir || paths.models_root || (typeof paths.models === 'string' && paths.models) || models.root || '',
    spillDir: d.spill?.dir || paths.spill_dir || paths.spillDir || paths.spill || '',
    checkpoints: list(models.checkpoints ?? models.diffusion_models), loras: list(models.loras),
    textEncoders: list(models.text_encoders ?? models.textEncoders), vaes: list(models.vaes ?? models.vae),
    ok: Boolean(d.ok ?? (d.status ? d.status === 'ok' : version))
  };
}

function roots(c: ComfyConfig) {
  const candidates = [
    c.comfyUiDir && path.join(c.comfyUiDir, 'models'),
    c.sharedModelsDir,
    ...(Array.isArray(c.extraModelDirs) ? c.extraModelDirs : [])
  ].filter(Boolean) as string[];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    const dir = fs.existsSync(path.join(raw, 'models')) ? path.join(raw, 'models') : raw;
    const norm = path.resolve(dir).toLowerCase();
    if (!seen.has(norm)) {
      seen.add(norm);
      out.push(dir);
    }
  }
  return out;
}

export function selectComfyModelsRoot(c: ComfyConfig) {
  const existing = roots(c).filter(dir => fs.existsSync(dir));
  if (!existing.length) return 'off';
  const score = (dir: string) => {
    let s = 0;
    if (fs.existsSync(path.join(dir, 'vae', 'minimax_h3_audio_vae_fp32.safetensors'))) s += 10;
    if (
      fs.existsSync(path.join(dir, 'vae', 'minimax_h3_video_vae_fp16.safetensors')) ||
      fs.existsSync(path.join(dir, 'vae', 'minimax_h3_video_vae_int8_convrot.safetensors'))
    ) s += 10;
    for (const sub of ['diffusion_models', 'text_encoders']) {
      const p = path.join(dir, sub);
      if (fs.existsSync(p)) {
        try {
          if (fs.readdirSync(p).some(n => /minimax.*h3/i.test(n) && n.endsWith('.safetensors'))) s += 2;
        } catch { /* ignore unreadable dir */ }
      }
    }
    return s;
  };
  let best = existing[0];
  let bestScore = score(best);
  for (const dir of existing.slice(1)) {
    const cur = score(dir);
    if (cur > bestScore) {
      best = dir;
      bestScore = cur;
    }
  }
  return best;
}

export function telaEnv(c: ComfyConfig) {
  const t = c.tela!;
  const env = { ...process.env };
  const search = process.env.PATH ?? env.Path;
  for (const key of Object.keys(env)) if (key.toUpperCase() === 'PATH') delete env[key];
  return { ...env, PATH: [t.ffmpegDir, path.dirname(t.exePath), search].filter(Boolean).join(path.delimiter),
    TELA_MODELS: t.modelsDir, TELA_SPILL_DIR: t.spillDir,
    COMFYUI_MODELS: selectComfyModelsRoot(c) };
}

const DURATION_FRAMES: Record<number, number> = { 3: 73, 5: 121, 8: 193, 10: 241, 15: 361 };

export function durationToFrames(durationSec?: number) {
  const sec = Number.isFinite(durationSec) ? Math.max(1, Math.min(15, Math.round(durationSec!))) : 5;
  return { seconds: sec, frames: DURATION_FRAMES[sec] ?? (sec * 24 + 1) };
}

export function renderPlan(t: TelaConfig, req: TelaRequest, files: string[]) {
  const width = alignTo32(req.width ?? 864), height = alignTo32(req.height ?? 480);
  const preset = req.preset || 'default';
  const ref = req.mode === 'ref2va';
  const stream = preset === 'stream', turbo = preset === 'turbo' || ref;
  const steps = turbo ? 8 : preset === 'preview' ? 2 : 4;
  const upscale = req.enableRelayVsr ?? preset === 'hd';
  const find = (re: RegExp) => files.find(p => re.test(path.basename(p)));
  const checkpoint = (ref ? t.refCheckpointPath : t.checkpointPath) ||
    find(ref ? /ref2va.*int8/i : /fl2va.*int8/i) || find(ref ? /ref2va.*bf16/i : /fl2va.*bf16/i) ||
    'minimax_h3_' + (ref ? 'ref' : 'fl') + '2va_pruned_int8_convrot.safetensors';
  const error = validateTelaModelCombo({ checkpointPath: checkpoint, useDwd: !turbo });
  if (error) throw Error(error);
  const explicitText = t.textEncoderPath;
  const textInt4 = explicitText ? /int[-_]?4|w4a8/i.test(path.basename(explicitText)) : Boolean(find(/qwen.*32b.*int4/i));
  const text = explicitText || find(/qwen.*32b.*int4/i) || find(/qwen.*32b.*int8/i) || 'qwen3vl_32b_minimax_h3_int4.safetensors';
  const defaults = ['--checkpoint', checkpoint, '--text-encoder', text, '--quant','dit=int8','--quant', textInt4 ? 'text=w4a8' : 'text=int8',
    '--vram-budget', stream || preset === 'hd' ? '3gb' : req.preset ? '4gb' : t.defaultVramBudget,
    '--ram-budget', (stream ? 8 : req.preset ? 18 : t.defaultRamBudgetGb) + 'gb', '--spill-dir', t.spillDir,
    '--preload-codecs','off','--cfg','1.0'];
  const loraArgs: string[] = [];
  for (const item of Array.isArray(req.loras) ? req.loras : []) {
    if (typeof item?.path !== 'string' || !/\.safetensors$/i.test(item.path)) continue;
    const file = path.resolve(item.path);
    try {
      if (!fs.statSync(file).isFile()) continue;
    } catch { continue; } // A scanned file may have moved or become inaccessible.
    const weight = Number.isFinite(item.weight) ? item.weight : 0.8;
    const mode = item.mode === 'fold' || item.mode === 'ref' ? item.mode : 'branch';
    loraArgs.push('--lora', `${file}:${weight}:${mode}`);
  }
  if (turbo) {
    const turboLora = t.turboLoraPath ||
      find(ref ? /pika_h3.*turbo.*8step|ref2va.*turbo/i : /fl2v.*turbo.*8step|pika_h3.*turbo.*8step/i) ||
      (ref ? 'pika_h3_flex_turbo_8step_hd_ref2va.safetensors' : 'minimax_h3_fl2v_turbo_8step_v1.0_768p_comfyui_bf16.safetensors');
    defaults.push('--steps','8','--sampler','euler','--shift','12/3','--lora', turboLora + ':1.0');
    if (!find(/^minimax_h3_video_vae_int8_convrot\.safetensors$/i) && find(/video_vae_fp16/i))
      defaults.push('--quant','vae-video-dec=fp16');
  } else {
    defaults.push('--steps',String(steps),'--sampler','piflow');
    if (!loraArgs.length) defaults.push('--lora','none');
    defaults.push('--dwd-adapter',
      t.dwdAdapterPath || find(new RegExp(steps + 'step.*dwd','i')) ||
      'pi_h3_1_5_' + steps + 'step_dwd_adapter_int8_convrot.safetensors');
  }
  defaults.push(...loraArgs);
  if (upscale) defaults.push('--upscaler','relayvsr');
  const { seconds, frames } = durationToFrames(req.mode === 'relay' ? 5 : req.durationSec);
  const size = width + 'x' + height;
  const body = { prompt: req.prompt, size, frames, audio: 'generate', seed: -1,
    window_frames: turbo ? undefined : computeDwdSinglePassWindowFrames(frames),
    refs: ref ? [req.refImage] : undefined, first_frame: req.mode === 'fl2va' ? req.firstFrame : undefined };
  const args = ['render', ...defaults, '--preview','off','--prompt', req.prompt, '--size',size,'--frames',String(frames),'--audio','generate','--seed','-1'];
  if (body.window_frames) args.push('--window-frames', String(body.window_frames));
  if (ref) args.push('--ref', req.refImage!);
  if (body.first_frame) args.push('--first-frame',body.first_frame);
  const scale = upscale ? 2 : 1;
  return { defaults, body, args, width: width * scale, height: height * scale, seconds, frames };
}

const children = new Set<ChildProcess>();
function kill(child?: ChildProcess) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    const result = spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
    if (!result.status) return;
  }
  child.kill('SIGKILL');
}

function launch(c: ComfyConfig, exe: string, args: string[], token?: string) {
  const child = spawn(exe, args, { windowsHide: true, cwd: path.dirname(c.tela!.exePath),
    env: { ...telaEnv(c), TELA_API_KEY: token || '' } });
  children.add(child);
  child.stdin.end();
  child.once('close', () => children.delete(child));
  return child;
}

function run(c: ComfyConfig, exe: string, args: string[], signal?: AbortSignal, timeout = 0) {
  return new Promise<string>((resolve, reject) => {
    signal?.throwIfAborted();
    const child = launch(c,exe,args);
    const cancel = () => kill(child);
    signal?.addEventListener('abort', cancel);
    const timer = timeout ? setTimeout(cancel,timeout) : undefined;
    let out = '', err = '';
    child.stdout.setEncoding('utf8').on('data', chunk => out = (out + chunk).slice(-4000000));
    child.stderr.setEncoding('utf8').on('data', chunk => err = (err + chunk).slice(-3000));
    child.once('error', reject);
    child.once('close', code => {
      clearTimeout(timer);
      signal?.removeEventListener('abort',cancel);
      if (signal?.aborted) reject(Error('已取消'));
      else if (code && args[0] === 'doctor' && out.includes('{')) resolve(out);
      else if (code !== 0) reject(Error(path.basename(exe) + ' 退出码 ' + code + ' ' + (err || out.slice(-1500))));
      else resolve(out);
    });
  });
}

export async function telaDoctor(c: ComfyConfig) {
  if (!c.tela?.exePath) throw Error('请先挂载 Tela');
  return parseTelaDoctorJson(await run(c,c.tela.exePath,['doctor','--json'],undefined,30000));
}

function portNumber() {
  return new Promise<number>((resolve,reject) => {
    const server = createServer();
    server.once('error',reject);
    server.listen(0,'127.0.0.1', () => {
      const port = (server.address() as {port:number}).port;
      server.close(() => resolve(port));
    });
  });
}

export interface TelaLocalLoraItem {
  fullPath: string;
  relativePath: string;
  name: string;
  rootLabel: string;
  baseModel?: string;
  author?: string;
}

export function listTelaLoras(c: ComfyConfig): TelaLocalLoraItem[] {
  const modelsDir = (c.tela?.modelsDir || '').trim();
  if (!modelsDir || !fs.existsSync(modelsDir)) return [];
  const results: TelaLocalLoraItem[] = [];
  const seen = new Set<string>();
  const scanRoots: Array<{ dir: string; base: string }> = [];
  const lorasSub = path.join(modelsDir, 'loras');
  if (fs.existsSync(lorasSub)) {
    scanRoots.push({ dir: lorasSub, base: lorasSub });
  }
  scanRoots.push({ dir: modelsDir, base: modelsDir });

  const walk = (dir: string, base: string, depth: number, skipTopDirs: boolean) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth <= 0) continue;
        if (skipTopDirs && ['vae', 'text_encoders', 'diffusion_models', 'checkpoints', 'upscale_models', 'loras'].includes(entry.name.toLowerCase())) {
          continue;
        }
        walk(fullPath, base, depth - 1, false);
      } else if (entry.isFile() && /\.safetensors$/i.test(entry.name)) {
        const norm = path.resolve(fullPath).toLowerCase();
        if (seen.has(norm)) continue;
        seen.add(norm);
        results.push({
          fullPath: path.resolve(fullPath),
          relativePath: path.relative(base, fullPath).replace(/\\/g, '/'),
          name: entry.name,
          rootLabel: 'Tela 模型目录'
        });
      }
    }
  };

  for (const r of scanRoots) {
    walk(r.dir, r.base, 3, r.dir === modelsDir);
  }
  return results;
}

function modelFiles(c: ComfyConfig) {
  const files: string[] = [];
  function scan(dir: string, depth: number) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
      const file = path.join(dir,entry.name);
      if (entry.isDirectory() && depth) scan(file,depth-1);
      else if (entry.isFile() && /\.safetensors$/i.test(file)) files.push(file);
    }
  }
  for (const dir of new Set([c.tela!.modelsDir,...roots(c)])) scan(dir,3);
  return files;
}

export function verifyMedia(raw: string, width: number, height: number, seconds: number) {
  const data = JSON.parse(raw);
  const video = data.streams?.find((s: any) => s.codec_type === 'video');
  const audio = data.streams?.find((s: any) => s.codec_type === 'audio');
  const [n,d] = String(video?.avg_frame_rate).split('/').map(Number);
  const fps = n / d;
  const duration = Number(video?.duration ?? data.format?.duration);
  if (!audio || video?.width !== width || video?.height !== height || !(Math.abs(fps-24) < 0.1) ||
    !(Math.abs(duration-seconds) < 0.25) || (audio.duration && !(Math.abs(+audio.duration-seconds) < 0.3)))
    throw Error('ffprobe 核验失败，预期 ' + width + '×' + height + ' 24fps ' + seconds +
      's 音视频，实际 ' + video?.width + '×' + video?.height + ' ' + fps + 'fps ' + duration + 's 音频 ' + (audio?.duration ?? !!audio));
  return {width,height,fps,duration};
}

export class TelaManager {
  private host?: { child: ChildProcess; url: string; key: string; token: string };
  private job?: AbortController;
  private submitting = 0;
  private closed = false;
  private current?: ComfyConfig;
  constructor(private config: () => ComfyConfig, private releaseComfy: () => Promise<void>,
    private progress: (message: string) => void) {}

  async status() {
    const c = this.config();
    return {running: !!this.host, busy: !!this.job, mounted: !!c.tela?.exePath,
      doctor: c.tela?.exePath ? await telaDoctor(c) : null};
  }

  private stopHost() {
    const host = this.host;
    this.host = undefined;
    kill(host?.child);
  }

  cancel() {
    this.job?.abort();
    this.stopHost();
    for (const child of children) kill(child);
  }

  shutdown() {
    this.closed = true;
    this.cancel();
  }

  async freeVram() {
    if (this.job) throw Error('Tela 正在生成，请先取消或等待完成');
    if (!this.host) return;
    try {
      const r = await fetch(this.host.url + '/free',{ method:'POST',signal:AbortSignal.timeout(6000),
        headers:{ Authorization:'Bearer ' + this.host.token } });
      if (!r.ok) this.stopHost();
    } catch { this.stopHost(); }
  }

  async withComfy<T>(submit: () => Promise<T>) {
    this.submitting++;
    try {
      await this.freeVram();
      return await submit();
    } finally { this.submitting--; }
  }

  private async serve(c: ComfyConfig, plan: ReturnType<typeof renderPlan>, out: string, signal: AbortSignal) {
    const t = c.tela!;
    const key = JSON.stringify([t,roots(c),plan.defaults]);
    if (this.host?.key !== key) {
      this.stopHost();
      const addr = '127.0.0.1:' + await portNumber();
      signal.throwIfAborted();
      const token = randomUUID();
      const child = launch(c,t.exePath,['serve','--listen',addr,'--start-free','--idle-unload-seconds',
        String(t.idleUnloadSeconds),'--allow-local-paths', ...plan.defaults],token);
      this.host = {child,key,url:'http://' + addr,token};
      child.stdout.resume();
      child.stderr.resume();
      const gone = () => { if (this.host?.child === child) this.host = undefined; };
      child.once('error',gone);
      child.once('close',gone);
      for (let i = 0; i < 100; i++) {
        signal.throwIfAborted();
        if (!this.host) throw Error('serve 已退出');
        const ready = await fetch('http://' + addr + '/health',{signal:AbortSignal.timeout(800)}).catch(() => null);
        if (ready?.ok) break;
        await delay(200);
      }
    }
    const host = this.host;
    if (!host) throw Error('服务不可用');
    const request = async (suffix: string, method = 'GET', body?: string) => {
      const r = await fetch(host.url + '/v1/videos' + suffix, { method,body,redirect:'error',
        headers:{'Content-Type':'application/json',Authorization:'Bearer ' + host.token},
        signal:AbortSignal.any([signal,AbortSignal.timeout(60000)]) });
      if (!r.ok) throw Error('Tela HTTP ' + r.status + ' ' + (await r.text()).slice(-500));
      return r;
    };
    const job = await (await request('','POST',JSON.stringify(plan.body))).json() as {id:string};
    if (!job.id) throw Error('未收到任务编号');
    const id = '/' + encodeURIComponent(job.id);
    for (;;) {
      const info = await (await request(id)).json() as {status:string;progress:number;error?:unknown};
      if (info.status === 'completed') break;
      if (!['queued','in_progress'].includes(info.status)) throw Error(JSON.stringify(info.error || info.status));
      this.progress('Tela · ' + (info.progress || 0) + '%');
      await delay(1000,undefined,{signal});
    }
    const data = await (await request(id + '/content')).arrayBuffer();
    signal.throwIfAborted();
    fs.writeFileSync(out,Buffer.from(data),{flag:'wx'});
    await request(id,'DELETE').catch(() => {});
  }

  private media(tool: 'ffmpeg'|'ffprobe', args: string[]) {
    const c = this.current || this.config();
    const exe = tool + '.exe';
    const mounted = path.join(c.tela!.ffmpegDir,exe);
    return run(c,c.tela!.ffmpegDir && fs.existsSync(mounted) ? mounted : exe,args,this.job?.signal,180000);
  }

  async extractLastFrame(videoPath: string) {
    const out = path.join(path.dirname(videoPath),randomUUID() + '.png');
    await this.media('ffmpeg',['-v','error','-sseof','-1','-i',videoPath,'-vf','reverse','-frames:v','1',out]);
    if (!fs.existsSync(out)) throw Error('尾帧提取失败');
    return out;
  }

  async concatRelayClips(clips: string[], outPath: string) {
    const filters = clips.map((_,i) =>
      '['+i+':v]trim=duration=5,setpts=PTS-STARTPTS[v'+i+'];['+i+':a]apad,atrim=duration=5,asetpts=PTS-STARTPTS,' +
      'afade=t=in:d=0.025,afade=t=out:st=4.975:d=0.025[a'+i+']');
    filters.push(clips.map((_,i) => '[v'+i+'][a'+i+']').join('') + 'concat=n='+clips.length+':v=1:a=1[v][a]');
    await this.media('ffmpeg',['-v','error',...clips.flatMap(p => ['-i',p]),'-filter_complex',filters.join(';'),
      '-map','[v]','-map','[a]','-c:v','libx264','-crf','17','-c:a','aac',outPath]);
  }

  async generate(req: TelaRequest, continueFrom?: string) {
    if (this.closed || this.job || this.submitting) throw Error('引擎忙，请稍后重试');
    const c = this.config(), t = c.tela;
    if (!t?.exePath || !t.modelsDir || !t.outputDir || !t.spillDir) throw Error('请先完整配置 Tela 路径');
    if (!req.prompt?.trim() || !['fl2va','t2va','ref2va','relay'].includes(req.mode)) throw Error('请填写提示词并选择模式');
    let frame = req.mode === 'relay' || req.mode === 'fl2va' ? req.firstFrame : undefined;
    const input = req.mode === 'ref2va' ? req.refImage : frame;
    if (continueFrom && (path.dirname(continueFrom) !== path.resolve(t.outputDir) || !/^tela-[a-f0-9-]+\.mp4$/i.test(path.basename(continueFrom)))) throw Error('无效的续写视频');
    if (!continueFrom && (input || req.mode === 'fl2va' || req.mode === 'ref2va') &&
      (!input || !path.isAbsolute(input) || /^[\\/]{2}/.test(input) || !/\.(png|jpe?g|webp|bmp)$/i.test(input) || !fs.existsSync(input)))
      throw Error('请选择本地参考图或首帧图片');
    this.current = c;
    this.job = new AbortController();
    const {signal} = this.job;
    try {
      const files = modelFiles(c);
      renderPlan(t,req,files); // Reject incompatible weights before unloading ComfyUI.
      fs.mkdirSync(t.spillDir,{recursive:true});
      fs.mkdirSync(t.outputDir,{recursive:true});
      const output = () => path.join(t.outputDir,'tela-' + randomUUID() + '.mp4');
      const clips: string[] = [];
      const count = req.mode === 'relay' ? 3 : 1;
      const probe = async (file: string, plan: ReturnType<typeof renderPlan>, seconds: number) =>
        verifyMedia(await this.media('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file]),
          plan.width,plan.height,seconds);
      if (continueFrom) frame = await this.extractLastFrame(continueFrom);
      signal.throwIfAborted();
      await this.releaseComfy();
      for (let i = 0; i < count; i++) {
        signal.throwIfAborted();
        const plan = renderPlan(t,{...req,mode:req.mode === 'relay' ? frame ? 'fl2va' : 't2va' : req.mode,firstFrame:frame},files);
        let out = output();
        this.progress('生成第 ' + (i+1) + ' / ' + count + ' 段');
        let cli = t.mode === 'render';
        if (!cli) {
          try { await this.serve(c,plan,out,signal); }
          catch (err) {
            signal.throwIfAborted();
            this.stopHost();
            this.progress(String(err) + '，回退 CLI');
            cli = true;
          }
        }
        if (cli) {
          this.stopHost();
          await run(c,t.exePath,[...plan.args,'-o',out],signal);
        }
        let media = await probe(out,plan,plan.seconds);
        // H3 can pad requested frames to its latent grid; trim when relaying or overflowing.
        if (count > 1 && media.duration > plan.seconds + 0.02 || media.duration > plan.seconds + 0.25) {
          const trimmed = output();
          await this.media('ffmpeg',['-v','error','-i',out,'-t',String(plan.seconds),'-c:v','libx264','-crf','17','-c:a','aac',trimmed]);
          media = await probe(trimmed,plan,plan.seconds);
          await fs.promises.unlink(out);
          out = trimmed;
        }
        clips.push(out);
        if (i+1 < count) frame = await this.extractLastFrame(out);
        else {
          const videoPath = count === 1 ? out : output();
          if (count > 1) await this.concatRelayClips(clips,videoPath);
          const result = count > 1 ? await probe(videoPath,plan,15) : media;
          signal.throwIfAborted();
          return { videoPath, ...result };
        }
      }
      throw Error('无视频输出');
    } finally { this.job = undefined; this.current = undefined; }
  }
}
