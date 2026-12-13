import { app } from 'electron';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { checkAlive, clearObjectInfoCache, freeMemory, getSystemStats, interrupt } from '../core/comfyClient';
import type { ComfyConfig, ComfyStatus, LogEntry } from '../shared/types';
import { resolveEffectiveModelsRoot } from './modelScanner';

function isPortOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(250);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, '127.0.0.1');
  });
}

export class ComfyManager {
  private proc: ChildProcess | null = null;
  private status: ComfyStatus = {
    state: 'stopped',
    pid: null,
    port: 8188,
    baseUrl: 'http://127.0.0.1:8188',
    message: 'ComfyUI not started',
    queueRemaining: 0
  };
  private logs: LogEntry[] = [];
  private logSeq = 1;
  private cachedNvidiaDriverMajor?: number;
  private onStatusChange: (status: ComfyStatus) => void;
  private onLog: (entry: LogEntry) => void;

  constructor(
    onStatusChange: (status: ComfyStatus) => void,
    onLog: (entry: LogEntry) => void
  ) {
    this.onStatusChange = onStatusChange;
    this.onLog = onLog;
  }

  getStatus(): ComfyStatus {
    return { ...this.status };
  }

  getLogs(): LogEntry[] {
    return [...this.logs];
  }

  clearLogs(): void {
    this.logs = [];
  }

  private pushLog(stream: LogEntry['stream'], text: string): void {
    const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
    for (const line of lines) {
      const entry: LogEntry = {
        id: this.logSeq++,
        stream,
        text: line,
        timestamp: Date.now()
      };
      this.logs.push(entry);
      if (this.logs.length > 500) {
        this.logs.shift();
      }
      this.onLog(entry);
    }
  }

  private updateStatus(partial: Partial<ComfyStatus>): void {
    this.status = { ...this.status, ...partial };
    this.onStatusChange(this.getStatus());
  }

  setQueueRemaining(count: number): void {
    const next = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
    if (next !== this.status.queueRemaining) {
      this.updateStatus({ queueRemaining: next });
    }
  }

  async attachIfRunning(preferredPort = 8188): Promise<ComfyStatus> {
    const ports = [preferredPort, 8188, 8189, 8190, 8191, 8192, 8193, 8194, 8195];
    const seen = new Set<number>();

    for (const port of ports) {
      if (seen.has(port)) continue;
      seen.add(port);
      const alive = await checkAlive(port);
      if (alive) {
        this.updateStatus({
          state: this.proc ? 'running' : 'attached',
          pid: this.proc?.pid ?? null,
          port,
          baseUrl: `http://127.0.0.1:${port}`,
          message: this.proc
            ? `Managed ComfyUI running on 127.0.0.1:${port}`
            : `Attached to existing ComfyUI on 127.0.0.1:${port}`
        });
        return this.getStatus();
      }
    }

    if (!this.proc) {
      this.updateStatus({
        state: 'stopped',
        pid: null,
        message: 'No running ComfyUI detected on ports 8188-8195'
      });
    }
    return this.getStatus();
  }

  private buildExtraModelPathsYaml(
    dirPaths: string[]
  ): string | null {
    const validDirs: string[] = [];
    const seen = new Set<string>();
    for (const raw of dirPaths) {
      const resolved = resolveEffectiveModelsRoot(raw);
      if (!resolved || !fs.existsSync(resolved)) continue;
      const key = resolved.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      validDirs.push(resolved);
    }
    if (validDirs.length === 0) return null;

    const yamlPath = path.join(app.getPath('userData'), 'extra_model_paths.yaml');
    const lines: string[] = [];
    validDirs.forEach((dir, idx) => {
      const sectionName = idx === 0 ? 'workbench_shared' : `workbench_extra_${idx}`;
      const norm = dir.replace(/\\/g, '/');
      lines.push(
        `${sectionName}:`,
        `    base_path: "${norm}"`,
        '    checkpoints: checkpoints',
        '    diffusion_models: diffusion_models',
        '    unet: unet',
        '    text_encoders: text_encoders',
        '    clip: clip',
        '    vae: vae',
        '    loras: loras',
        '    upscale_models: upscale_models',
        '    seedvr2: seedvr2',
        '    frame_interpolation: frame_interpolation',
        '    controlnet: controlnet',
        '    clip_vision: clip_vision',
        '    embeddings: embeddings',
        '    style_models: style_models',
        '    audio_encoders: audio_encoders',
        '    model_patches: model_patches',
        '    latent_upscale_models: latent_upscale_models'
      );
    });
    fs.writeFileSync(yamlPath, lines.join('\n'), 'utf8');
    return yamlPath;
  }

  private detectNvidiaDriverMajor(): number | null {
    if (this.cachedNvidiaDriverMajor !== undefined) {
      return this.cachedNvidiaDriverMajor;
    }
    try {
      const out = execFileSync(
        'nvidia-smi',
        ['--query-gpu=driver_version', '--format=csv,noheader'],
        { encoding: 'utf8', timeout: 2500, windowsHide: true }
      ).trim();
      const match = /^(\d+)(?:\.\d+)*$/.exec(out.split(/\r?\n/, 1)[0].trim());
      if (!match) return null;
      const major = Number(match[1]);
      if (!Number.isSafeInteger(major) || major <= 0) return null;
      this.cachedNvidiaDriverMajor = major;
      return major;
    } catch {
      return null;
    }
  }

  private detectSupportedCliFlags(comfyUiDir: string): Set<string> {
    const supported = new Set<string>();
    const cliArgsPath = path.join(comfyUiDir, 'comfy', 'cli_args.py');
    if (!fs.existsSync(cliArgsPath)) return supported;
    try {
      const content = fs.readFileSync(cliArgsPath, 'utf8');
      const candidates = [
        '--enable-manager',
        '--use-ck-attention',
        '--use-pytorch-cross-attention',
        '--vram-headroom',
        '--disable-pinned-memory',
        '--fast-disk',
        '--disable-partner-nodes',
        '--cache-none',
        '--preview-method'
      ];
      for (const flag of candidates) {
        if (content.includes(flag)) supported.add(flag);
      }
    } catch {
      // ignore read errors
    }
    return supported;
  }

  private resolvePythonExecutable(config: ComfyConfig): string {
    if (config.pythonPath && fs.existsSync(config.pythonPath)) {
      return config.pythonPath;
    }
    const parent = path.dirname(config.comfyUiDir);
    const candidates = [
      path.join(config.comfyUiDir, '.venv', 'Scripts', 'python.exe'),
      path.join(parent, '.venv', 'Scripts', 'python.exe'),
      path.join(parent, 'python_embeded', 'python.exe'),
      path.join(config.comfyUiDir, 'python', 'python.exe'),
      path.join(config.comfyUiDir, 'venv', 'Scripts', 'python.exe')
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return config.pythonPath || 'python';
  }

  async start(config: ComfyConfig): Promise<ComfyStatus> {
    const existing = await this.attachIfRunning(config.preferredPort);
    if (existing.state === 'running' || existing.state === 'attached') {
      this.pushLog('system', existing.message);
      return existing;
    }

    if (!config.comfyUiDir || !fs.existsSync(path.join(config.comfyUiDir, 'main.py'))) {
      this.updateStatus({
        state: 'error',
        message: '未找到 ComfyUI main.py，请前往「设置」确认 ComfyUI 主目录。'
      });
      return this.getStatus();
    }

    let pickedPort = config.preferredPort || 8188;
    for (let p = 8188; p <= 8195; p++) {
      if (!(await isPortOpen(p))) {
        pickedPort = p;
        break;
      }
    }

    const supportedFlags = this.detectSupportedCliFlags(config.comfyUiDir);
    const args: string[] = ['main.py', '--listen', '127.0.0.1', '--port', String(pickedPort)];

    if (supportedFlags.has('--enable-manager')) args.push('--enable-manager');
    if (config.attentionBackend === 'pytorch') {
      if (supportedFlags.has('--use-pytorch-cross-attention')) args.push('--use-pytorch-cross-attention');
    } else if (supportedFlags.has('--use-ck-attention')) {
      const forceCk = config.attentionBackend === 'ck_attention';
      const driverMajor = forceCk ? null : this.detectNvidiaDriverMajor();
      if (forceCk || (driverMajor !== null && driverMajor >= 570)) {
        args.push('--use-ck-attention');
      } else if (driverMajor === null) {
        this.pushLog('system', '未能确认 NVIDIA 驱动版本，自动跳过 --use-ck-attention，下次启动将重新探测。');
      } else {
        this.pushLog(
          'system',
          `检测到 NVIDIA 驱动 ${driverMajor} (< 570)，自动跳过 --use-ck-attention 以防 CUDA 核函数报错，改用 PyTorch 默认注意力后端。`
        );
      }
    }
    const reserveGb = Number(config.reserveVramGb || 0);
    if (Number.isFinite(reserveGb) && reserveGb > 0) {
      args.push('--reserve-vram', String(reserveGb));
    } else if (supportedFlags.has('--vram-headroom')) {
      args.push('--vram-headroom', config.launchProfile === '6g_ultra' ? '0.8' : '0.6');
    }
    if (supportedFlags.has('--disable-pinned-memory')) args.push('--disable-pinned-memory');
    if (supportedFlags.has('--disable-partner-nodes')) args.push('--disable-partner-nodes');
    if (config.launchProfile === '6g_ultra' && supportedFlags.has('--cache-none')) {
      args.push('--cache-none');
    }
    if (supportedFlags.has('--preview-method')) {
      args.push('--preview-method', 'auto');
    }

    // Keep Windows backslashes and quoted segments, including --flag="a b".
    const extra = config.extraLaunchArgs?.trim() || '';
    const tokens = extra.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
    if (/["']/.test(extra.replace(/"[^"]*"|'[^']*'/g, ''))) {
      throw new Error('额外启动参数的引号未闭合');
    }
    args.push(...tokens.map((token) => token.replace(/"([^"]*)"|'([^']*)'/g, '$1$2')));

    if (config.inputDir && fs.existsSync(config.inputDir)) {
      args.push('--input-directory', config.inputDir);
    }
    if (config.outputDir && fs.existsSync(config.outputDir)) {
      args.push('--output-directory', config.outputDir);
    }

    const ownModels = path.join(config.comfyUiDir, 'models').replace(/[\\/]+$/, '').toLowerCase();
    const extraDirCandidates: string[] = [];
    const customYamlFiles: string[] = [];
    const pushDirIfDistinct = (raw: string) => {
      const trimmed = String(raw || '').trim();
      if (!trimmed) return;
      if (/\.(ya?ml)$/i.test(trimmed)) {
        const resolvedYaml = path.resolve(trimmed);
        const autoYaml = path.resolve(path.join(config.comfyUiDir, 'extra_model_paths.yaml'));
        if (
          fs.existsSync(resolvedYaml) &&
          resolvedYaml.toLowerCase() !== autoYaml.toLowerCase()
        ) {
          customYamlFiles.push(resolvedYaml);
        }
        return;
      }
      const eff = resolveEffectiveModelsRoot(trimmed).replace(/[\\/]+$/, '');
      if (eff && eff.toLowerCase() !== ownModels) {
        extraDirCandidates.push(eff);
      }
    };

    if (config.sharedModelsDir) pushDirIfDistinct(config.sharedModelsDir);
    for (const d of config.extraModelDirs || []) {
      pushDirIfDistinct(d);
    }

    if (extraDirCandidates.length > 0) {
      const yamlPath = this.buildExtraModelPathsYaml(extraDirCandidates);
      if (yamlPath) {
        args.push('--extra-model-paths-config', yamlPath);
      }
    }
    for (const yf of customYamlFiles) {
      args.push('--extra-model-paths-config', yf);
    }

    const pythonExe = this.resolvePythonExecutable(config);
    this.pushLog('system', `Starting ComfyUI (${config.launchProfile}) on 127.0.0.1:${pickedPort}`);
    this.pushLog('system', `${pythonExe} ${args.join(' ')}`);

    this.updateStatus({
      state: 'starting',
      pid: null,
      port: pickedPort,
      baseUrl: `http://127.0.0.1:${pickedPort}`,
      message: `正在启动 ComfyUI (:${pickedPort})...`
    });

    const child = spawn(pythonExe, args, {
      cwd: config.comfyUiDir,
      windowsHide: true,
      env: {
        ...process.env,
        NO_PROXY: '127.0.0.1,localhost',
        no_proxy: '127.0.0.1,localhost',
        PYTHONUNBUFFERED: '1',
        PYTHONIOENCODING: 'utf-8',
        PYTHONUTF8: '1'
      }
    });

    this.proc = child;
    this.updateStatus({ pid: child.pid ?? null });

    const trackBootStage = (text: string) => {
      if (this.status.state !== 'starting') return;
      if (/Import times for custom nodes/i.test(text)) {
        this.updateStatus({ message: '正在加载 ComfyUI 节点...' });
      } else if (/Starting server/i.test(text)) {
        this.updateStatus({ message: '正在初始化 HTTP 服务...' });
      }
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      const txt = chunk.toString('utf8');
      this.pushLog('stdout', txt);
      trackBootStage(txt);
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      const txt = chunk.toString('utf8');
      this.pushLog('stderr', txt);
      trackBootStage(txt);
    });

    child.on('error', (err) => {
      this.pushLog('system', `ComfyUI spawn failed: ${err.message}`);
      this.proc = null;
      this.updateStatus({
        state: 'error',
        pid: null,
        message: `启动进程失败: ${err.message}`
      });
    });

    child.on('exit', (code) => {
      this.pushLog('system', `ComfyUI process exited with code ${code ?? 'null'}`);
      this.proc = null;
      clearObjectInfoCache(pickedPort);
      this.updateStatus({
        state: code && code !== 0 ? 'error' : 'stopped',
        pid: null,
        message:
          code && code !== 0
            ? `ComfyUI 异常退出 (code ${code})，请查看「日志」页`
            : 'ComfyUI 已停止'
      });
    });

    const deadline = Date.now() + 180000;
    while (Date.now() < deadline) {
      if (!this.proc) break;
      const stats = await getSystemStats(pickedPort);
      if (stats) {
        this.updateStatus({
          state: 'running',
          pid: child.pid ?? null,
          port: pickedPort,
          baseUrl: `http://127.0.0.1:${pickedPort}`,
          message: `ComfyUI ready on 127.0.0.1:${pickedPort}`
        });
        this.pushLog('system', `ComfyUI API ready at http://127.0.0.1:${pickedPort}`);
        return this.getStatus();
      }
      await new Promise((r) => setTimeout(r, 800));
    }

    if (this.proc) {
      this.updateStatus({
        state: 'error',
        message: 'ComfyUI 启动超时 (180s)，请查看「日志」页排查插件卡顿或端口占用。'
      });
    }
    return this.getStatus();
  }

  async stop(): Promise<ComfyStatus> {
    if (!this.proc || !this.proc.pid) {
      if (this.status.state === 'attached') {
        this.updateStatus({
          state: 'stopped',
          pid: null,
          message: 'Detached from external ComfyUI instance (external process left running).'
        });
      }
      return this.getStatus();
    }

    const pid = this.proc.pid;
    this.pushLog('system', `Stopping managed ComfyUI PID ${pid}...`);
    await new Promise<void>((resolve) => {
      const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
        windowsHide: true
      });
      killer.on('exit', () => resolve());
      killer.on('error', () => resolve());
    });

    this.proc = null;
    clearObjectInfoCache(this.status.port);
    this.updateStatus({
      state: 'stopped',
      pid: null,
      message: 'ComfyUI stopped'
    });
    return this.getStatus();
  }

  async freeVram(): Promise<{ ok: boolean; statusCode: number }> {
    if (this.status.state !== 'running' && this.status.state !== 'attached') {
      return { ok: false, statusCode: 0 };
    }
    const res = await freeMemory(this.status.port, true, true);
    this.pushLog('system', `/free executed -> HTTP ${res.statusCode}`);
    return res;
  }

  async interruptCurrent(): Promise<boolean> {
    if (this.status.state !== 'running' && this.status.state !== 'attached') {
      return false;
    }
    const ok = await interrupt(this.status.port);
    this.pushLog('system', `/interrupt -> ${ok ? 'ok' : 'failed'}`);
    return ok;
  }
}
