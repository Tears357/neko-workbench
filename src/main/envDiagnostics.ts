import { execFile } from 'node:child_process';
import { telaDoctor } from './telaManager';
import { statfs, readFile, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { ComfyConfig, ComfyStatus, EnvDiagnostic } from '../shared/types';

const run = promisify(execFile);
const options = { windowsHide: true, timeout: 6000, maxBuffer: 65536 };
const plugins = ['Comfyui-K2-Editorial', 'ComfyUI-Easy-Use', 'rgthree-comfy', 'ComfyUI-Lora-Manager', 'comfyui_controlnet_aux'];

function older(version: string, minimum: string) {
  const parts = version.split('.').map(Number);
  for (const [i, n] of minimum.split('.').map(Number).entries()) {
    if (parts[i] !== n) return parts[i] < n;
  }
  return false;
}

async function gpu(): Promise<EnvDiagnostic> {
  const base = { id: 'gpu', title: 'NVIDIA 驱动与显存' };
  try {
    const { stdout } = await run('nvidia-smi', ['--query-gpu=driver_version,memory.total', '--format=csv,noheader,nounits'], options);
    const cards = stdout.trim().split(/\r?\n/).map(line => {
      const match = /^(\d+(?:\.\d+)*)\s*,\s*(\d+)$/.exec(line.trim());
      if (!match) throw Error();
      return { driver: match[1], memory: match[2] };
    });
    const risk = cards.some(card => parseInt(card.driver, 10) < 570);
    return { ...base, status: risk ? 'warn' : 'ok',
      summary: cards.map((card, i) => `GPU ${i} · 驱动 ${card.driver} · ${card.memory} MiB`).join(' / '),
      fixHint: risk ? '驱动低于 570，--use-ck-attention 可能导致崩溃。可在设置中切换到 PyTorch 后端。' : undefined };
  } catch {
    return { ...base, status: 'warn', summary: 'nvidia-smi 不可用、超时或未返回有效显存数据', fixHint: '如使用 NVIDIA 显卡，请检查驱动和 nvidia-smi。' };
  }
}

async function dependencies(exe: string, available: boolean): Promise<EnvDiagnostic[]> {
  const packages = ['torch', 'comfy-aimdo', 'comfy-kitchen'];
  const minimum = ['', '0.6.0', '0.2.40'];
  let versions: unknown;
  if (available) {
    const script = `import json, importlib.metadata as m
def version(name):
    try: return m.version(name)
    except m.PackageNotFoundError: return None
print(json.dumps([version(n) for n in ${JSON.stringify(packages)}]))`;
    try {
      const result = await run(exe, ['-B', '-c', script], options);
      versions = JSON.parse(result.stdout);
    } catch { /* Report unavailable versions without exposing interpreter output. */ }
  }
  return packages.map((name, i) => {
    const value = Array.isArray(versions) ? versions[i] : undefined;
    const version = typeof value === 'string' ? value.match(/^\d+\.\d+\.\d+(?:\+cu\d+|\+cpu)?/)?.[0] : undefined;
    const low = !!version && !!minimum[i] && older(version.split('+')[0], minimum[i]);
    return { id: name, title: name, status: !version || low ? 'warn' : 'ok',
      summary: version || (value === null ? '未安装' : available ? '版本查询失败或超时' : '未检测到配置的 Python'),
      fixHint: low || !version ? `请核对引擎 Python 环境${minimum[i] ? '，建议版本 ≥ ' + minimum[i] : ''}。` : undefined };
  });
}

async function nodes(dir: string): Promise<EnvDiagnostic[]> {
  const entries = dir ? await readdir(path.join(dir, 'custom_nodes'), { withFileTypes: true }).catch(() => null) : null;
  return plugins.map(name => {
    const found = entries?.some(e => (e.isDirectory() || e.isSymbolicLink()) && e.name.toLowerCase() === name.toLowerCase());
    return { id: 'plugin-' + name, title: name, status: found ? 'ok' : 'warn',
      summary: found ? '已找到插件目录' : entries ? '未找到插件目录' : '无法读取 custom_nodes',
      fixHint: found ? undefined : '如需该插件，请检查 custom_nodes 中的目录名称和启用状态。' };
  });
}

async function probe(port: number) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/system_stats`, { signal: AbortSignal.timeout(2500), redirect: 'error' });
    const stats = response.ok ? await response.json().catch(() => null) : null;
    return { reachable: true, engine: !!stats?.system, version: stats?.system?.comfyui_version };
  } catch {
    return { reachable: false, engine: false, version: undefined };
  }
}

async function engine(dir: string, port: number, status: ComfyStatus): Promise<EnvDiagnostic[]> {
  const active = status.state === 'running' || status.state === 'attached';
  const [preferred, other] = await Promise.all([probe(port), active && status.port !== port ? probe(status.port) : null]);
  const live = other?.engine ? other : preferred;
  const states = { stopped: '已停止', starting: '启动中', error: '异常', running: '运行中', attached: '已连接' };
  const portItem: EnvDiagnostic = {
    id: 'port', title: '首选端口与引擎', status: preferred.engine && active && (!other || other.engine) ? 'ok' : 'warn',
    summary: `${port} · ${preferred.engine ? 'ComfyUI 可用' : preferred.reachable ? '有响应，未识别到 ComfyUI' : '无响应'}`,
    detail: `工作台状态 · ${states[status.state]}${active ? ' (' + status.port + ')' : ''}`,
    fixHint: !active || !preferred.engine || (other && !other.engine) ? '请核对端口，启动引擎或重新探测连接。' : undefined
  };
  const remote = typeof live.version === 'string' ? live.version.match(/^v?(\d+\.\d+\.\d+)/)?.[1] : undefined;
  let version = remote;
  if (!version && dir) {
    const source = await readFile(path.join(dir, 'comfyui_version.py'), 'utf8').catch(() => '');
    version = source.match(/^\s*__version__\s*=\s*['"]v?(\d+\.\d+\.\d+)/m)?.[1];
  }
  const hints = [];
  if (version && older(version, '0.43.0')) hints.push('MOSS 指令修图需要 ≥ 0.43.0');
  if (version && older(version, '0.42.3')) hints.push('原生 SeedVR2 需要 ≥ 0.42.3');
  return [portItem, { id: 'version', title: 'ComfyUI 版本', status: !version || hints.length ? 'warn' : 'ok',
    summary: version ? `${version} · ${remote ? '在线' : '本地'}` : '无法读取版本',
    fixHint: version ? hints.join('，') || undefined : '请检查引擎目录或连接运行中的引擎。' }];
}

// Only expose known directory names, never the configured path or account name.
function maskedPath(target: string, dir: string) {
  const inside = (base: string) => !!base && !path.relative(base, target).startsWith('..')
    && !path.isAbsolute(path.relative(base, target));
  const root = inside(dir) ? '<ComfyUI>' : inside(homedir()) ? '<USER>' : '<ComfyUI>';
  const leaf = path.basename(target);
  return dir && path.resolve(target) === path.resolve(dir) ? root
    : root + (/^(models|input|output|python(?:\.exe)?)$/i.test(leaf) ? '/' + leaf : '/…');
}

export async function diagnoseEnv(config: ComfyConfig, status: ComfyStatus): Promise<EnvDiagnostic[]> {
  try {
    const dir = config.comfyUiDir;
    const paths = [
      ['comfyUiDir', 'ComfyUI 目录', dir],
      ['pythonExe', 'Python 解释器', config.pythonPath],
      ['modelsRoot', '模型目录', config.sharedModelsDir || (dir && path.join(dir, 'models'))],
      ['outputDir', '输出目录', config.outputDir],
      ['inputDir', '输入目录', config.inputDir]
    ];
    const checks = await Promise.all(paths.map(async ([id, title, target]): Promise<EnvDiagnostic> => {
      const info = target && await stat(target).catch(() => null);
      const ok = info && (id === 'pythonExe' ? info.isFile() : info.isDirectory());
      return { id, title, status: ok ? 'ok' : 'error', summary: ok ? '已找到' : target ? '路径无效或不可访问' : '未配置',
        detail: target ? maskedPath(target, dir) : undefined,
        fixHint: ok ? undefined : '请在设置中核对' + title + '路径。' };
    }));
    const [card, runtime, packages, pluginsFound] = await Promise.all([
      gpu(), engine(dir, config.preferredPort || 8188, status),
      dependencies(config.pythonPath, checks[1].status === 'ok'), nodes(dir)
    ]);
    if (config.tela?.exePath) {
      const report = await telaDoctor(config).catch(() => null);
      checks.push({id:'tela', title:'Tela doctor', status:report?.ok ? 'ok' : 'warn',
        summary:report ? [report.version, report.gpuName, report.vramTotalMb + ' MB'].join(' · ') : '无法读取引擎报告'});
      checks.push({id:'tela-tools',title:'Tela FFmpeg / FFprobe',
        status:report?.hasFfmpeg && report.hasFfprobe ? 'ok' : 'warn',
        summary:'ffmpeg ' + (report?.hasFfmpeg ? '✓' : '缺失') + ' / ffprobe ' + (report?.hasFfprobe ? '✓' : '缺失')});
      const disk = await statfs(config.tela.spillDir).catch(() => null);
      const gb = disk && Math.floor(disk.bavail * disk.bsize / 2**30);
      checks.push({id:'tela-space',title:'Tela spill 空间',status:gb && gb >= 30 ? 'ok' : 'warn',
        summary:gb == null ? '目录不存在或不可访问' : '剩余 ' + gb + ' GiB，建议预留 30 GiB'});
    }
    return [card, ...runtime, ...checks, ...packages, ...pluginsFound];
  } catch {
    return [{ id: 'diagnosis', title: '环境体检', status: 'error', summary: '读取环境失败，请检查配置后重试。' }];
  }
}
