import { app, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppUpdateAsset,
  AppUpdateDownloadResult,
  AppUpdateInfo,
  AppUpdateLiveState,
  AppUpdateProgress,
  ComfyConfig
} from '../shared/types';
import type { ModelHubService } from './modelHubService';

export const DEFAULT_APP_UPDATE_REPO = 'Tears357/neko-workbench';
const REPO_SLUG_RE = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

/**
 * Normalize a GitHub repository URL or owner/repo string into `owner/repo`.
 */
export function normalizeRepoSlug(raw?: string): string {
  let s = String(raw || '').trim();
  if (!s) return DEFAULT_APP_UPDATE_REPO;
  s = s.replace(/^https?:\/\/(www\.)?github\.com\//i, '');
  s = s.replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  const parts = s.split('/').filter(Boolean);
  if (parts.length >= 2) {
    const candidate = `${parts[0]}/${parts[1]}`;
    if (REPO_SLUG_RE.test(candidate)) return candidate;
  }
  return DEFAULT_APP_UPDATE_REPO;
}

/**
 * Read current workbench application version.
 */
export function getCurrentAppVersion(): string {
  try {
    const v = app?.getVersion?.();
    if (v && /^\d/.test(v)) return v.trim();
  } catch {
    // ignore outside full Electron runtime
  }
  const candidates = [
    path.resolve(__dirname, '../package.json'),
    path.resolve(process.cwd(), 'package.json')
  ];
  for (const pkgPath of candidates) {
    if (!fs.existsSync(pkgPath)) continue;
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
      if (pkg.version) return String(pkg.version).trim();
    } catch {
      // ignore parse failures
    }
  }
  return '1.6.2';
}

function parseSemverTuple(ver: string): [number, number, number] {
  const cleaned = String(ver || '')
    .trim()
    .replace(/^[vV]/, '')
    .split(/[-+]/)[0];
  const parts = cleaned.split('.').map((n) => {
    const parsed = Number.parseInt(n, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  });
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

/**
 * Compare two semver strings; returns 1 when remoteVer > localVer, -1 when lower, 0 when equal.
 */
export function compareSemver(localVer: string, remoteVer: string): number {
  const a = parseSemverTuple(localVer);
  const b = parseSemverTuple(remoteVer);
  for (let i = 0; i < 3; i++) {
    if (b[i] > a[i]) return 1;
    if (b[i] < a[i]) return -1;
  }
  return 0;
}

interface GitHubReleaseAssetRaw {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

interface GitHubReleaseRaw {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  html_url?: string;
  assets?: GitHubReleaseAssetRaw[];
}

function classifyReleaseAssets(rawAssets: GitHubReleaseAssetRaw[] = []): {
  setupAsset?: AppUpdateAsset;
  zipAsset?: AppUpdateAsset;
} {
  const assets: AppUpdateAsset[] = rawAssets
    .map((item): AppUpdateAsset | null => {
      const name = String(item?.name || '').trim();
      const downloadUrl = String(item?.browser_download_url || '').trim();
      if (!name || !downloadUrl) return null;
      const lower = name.toLowerCase();
      let kind: AppUpdateAsset['kind'] = 'other';
      if (lower.endsWith('.exe') && !lower.endsWith('.blockmap')) {
        kind = 'setup';
      } else if (lower.endsWith('.zip') && !lower.includes('源码') && !lower.includes('source')) {
        kind = 'zip';
      }
      return {
        name,
        downloadUrl,
        sizeBytes: Number(item?.size) || 0,
        kind
      };
    })
    .filter((item): item is AppUpdateAsset => Boolean(item));

  const setupAsset =
    assets.find((a) => a.kind === 'setup' && /setup/i.test(a.name)) ||
    assets.find((a) => a.kind === 'setup');
  const zipAsset =
    assets.find((a) => a.kind === 'zip' && /(win|x64|portable)/i.test(a.name)) ||
    assets.find((a) => a.kind === 'zip');

  return { setupAsset, zipAsset };
}

export function normalizeGitHubMirrorPrefix(raw?: string): string {
  let mirror = String(raw || '').trim().replace(/\/+$/, '');
  if (!mirror) return '';
  if (!/^https?:\/\//i.test(mirror)) {
    mirror = `https://${mirror}`;
  }
  return mirror;
}

function buildGitHubAssetUrl(config: ComfyConfig, rawUrl: string): string {
  const mirror = normalizeGitHubMirrorPrefix(config.modelHub?.githubMirrorPrefix);
  if (!mirror) return rawUrl;
  if (rawUrl.toLowerCase().startsWith(`${mirror.toLowerCase()}/`)) return rawUrl;
  return `${mirror}/${rawUrl}`;
}

function isAllowedGitHubAssetUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'github.com' ||
      host.endsWith('.github.com') ||
      host === 'githubusercontent.com' ||
      host.endsWith('.githubusercontent.com')
    );
  } catch {
    return false;
  }
}

function extractTagFromReleaseUrl(urlStr: string): string {
  const m = /\/releases\/tag\/([^/?#]+)/i.exec(String(urlStr || ''));
  return m ? decodeURIComponent(m[1]) : '';
}

function parseReleaseAssetsFromExpandedHtml(html: string, repo: string): GitHubReleaseAssetRaw[] {
  const escapedRepo = repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hrefRe = new RegExp(`href=["'](/${escapedRepo}/releases/download/[^"']+)["']`, 'gi');
  const seen = new Set<string>();
  const assets: GitHubReleaseAssetRaw[] = [];
  let match: RegExpExecArray | null;
  while ((match = hrefRe.exec(html)) !== null) {
    const relPath = match[1];
    const fullUrl = `https://github.com${relPath}`;
    if (seen.has(fullUrl)) continue;
    seen.add(fullUrl);
    const rawName = relPath.split('/').pop() || '';
    const name = decodeURIComponent(rawName).trim();
    if (!name) continue;
    assets.push({
      name,
      browser_download_url: fullUrl,
      size: 0
    });
  }
  return assets;
}

async function checkAppUpdateViaWeb(
  config: ComfyConfig,
  modelHubService: ModelHubService,
  repo: string,
  currentVersion: string
): Promise<AppUpdateInfo> {
  const defaultReleaseUrl = `https://github.com/${repo}/releases`;
  const latestPageUrl = buildGitHubAssetUrl(config, `${defaultReleaseUrl}/latest`);
  const webRes = await modelHubService.hubFetch(latestPageUrl, {
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) NekoWorkbench/${getCurrentAppVersion()}`
    },
    timeoutMs: 12000
  });

  if (webRes.status === 404) {
    return {
      ok: true,
      hasUpdate: false,
      notPublishedYet: true,
      currentVersion,
      latestVersion: currentVersion,
      repo,
      releaseUrl: defaultReleaseUrl
    };
  }
  if (!webRes.ok) {
    throw new Error(`GitHub Web 查询失败 (HTTP ${webRes.status})`);
  }

  let tagRaw = extractTagFromReleaseUrl(webRes.url);
  if (!tagRaw) {
    const html = await webRes.text();
    const canonicalMatch = new RegExp(`/${repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/releases/tag/([^"'?#<\\s]+)`, 'i').exec(html);
    if (canonicalMatch) {
      tagRaw = decodeURIComponent(canonicalMatch[1]);
    }
  }

  if (!tagRaw) {
    return {
      ok: true,
      hasUpdate: false,
      notPublishedYet: true,
      currentVersion,
      latestVersion: currentVersion,
      repo,
      releaseUrl: defaultReleaseUrl
    };
  }

  const latestVersion = tagRaw.replace(/^[vV]/, '') || currentVersion;
  const hasUpdate = Boolean(tagRaw && compareSemver(currentVersion, latestVersion) > 0);
  const tagUrl = `${defaultReleaseUrl}/tag/${encodeURIComponent(tagRaw)}`;

  let setupAsset: AppUpdateAsset | undefined;
  let zipAsset: AppUpdateAsset | undefined;
  try {
    const assetsUrl = buildGitHubAssetUrl(
      config,
      `${defaultReleaseUrl}/expanded_assets/${encodeURIComponent(tagRaw)}`
    );
    const assetsRes = await modelHubService.hubFetch(assetsUrl, {
      headers: {
        Accept: 'text/html',
        'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) NekoWorkbench/${getCurrentAppVersion()}`
      },
      timeoutMs: 12000
    });
    if (assetsRes.ok) {
      const assetsHtml = await assetsRes.text();
      const parsedAssets = parseReleaseAssetsFromExpandedHtml(assetsHtml, repo);
      const classified = classifyReleaseAssets(parsedAssets);
      setupAsset = classified.setupAsset;
      zipAsset = classified.zipAsset;
    }
  } catch {
    // Non-fatal: still return version status and release page URL
  }

  return {
    ok: true,
    hasUpdate,
    notPublishedYet: false,
    currentVersion,
    latestVersion,
    repo,
    releaseUrl: tagUrl,
    releaseName: tagRaw,
    setupAsset,
    zipAsset
  };
}

/**
 * Query GitHub Releases API (`releases/latest`) for workbench updates, with web-page fallback on API rate-limit (403).
 */
export async function checkAppUpdate(
  config: ComfyConfig,
  modelHubService: ModelHubService
): Promise<AppUpdateInfo> {
  const repo = normalizeRepoSlug(config.appUpdate?.repo);
  const currentVersion = getCurrentAppVersion();
  const defaultReleaseUrl = `https://github.com/${repo}/releases`;
  const apiUrl = `https://api.github.com/repos/${repo}/releases/latest`;

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'neko-workbench'
  };
  if (config.modelHub?.githubToken) {
    headers.Authorization = `Bearer ${config.modelHub.githubToken}`;
  }

  try {
    const res = await modelHubService.hubFetch(apiUrl, { headers, timeoutMs: 12000 });
    if (res.status === 404) {
      return {
        ok: true,
        hasUpdate: false,
        notPublishedYet: true,
        currentVersion,
        latestVersion: currentVersion,
        repo,
        releaseUrl: defaultReleaseUrl
      };
    }
    if (!res.ok) {
      return await checkAppUpdateViaWeb(config, modelHubService, repo, currentVersion);
    }

    const json = (await res.json()) as GitHubReleaseRaw;
    const tagRaw = String(json.tag_name || json.name || '').trim();
    const latestVersion = tagRaw.replace(/^[vV]/, '') || currentVersion;
    const { setupAsset, zipAsset } = classifyReleaseAssets(json.assets);
    const hasUpdate = Boolean(tagRaw && compareSemver(currentVersion, latestVersion) > 0);

    return {
      ok: true,
      hasUpdate,
      notPublishedYet: false,
      currentVersion,
      latestVersion,
      repo,
      releaseUrl: String(json.html_url || defaultReleaseUrl),
      releaseName: String(json.name || tagRaw || '').trim() || undefined,
      releaseNotes: String(json.body || '').trim() || undefined,
      publishedAt: String(json.published_at || '').trim() || undefined,
      setupAsset,
      zipAsset
    };
  } catch (apiErr) {
    try {
      return await checkAppUpdateViaWeb(config, modelHubService, repo, currentVersion);
    } catch (webErr) {
      const msg =
        webErr instanceof Error
          ? webErr.message
          : apiErr instanceof Error
            ? apiErr.message
            : String(apiErr);
      return {
        ok: false,
        hasUpdate: false,
        currentVersion,
        latestVersion: currentVersion,
        repo,
        releaseUrl: defaultReleaseUrl,
        error: msg
      };
    }
  }
}

const OLD_SETUP_RE = /^(猫猫工作台|neko-workbench)-Setup-[\d.]+\.exe$/i;

function backupUserDataBeforeUpdate(): void {
  try {
    const userDataDir = app.getPath('userData');
    if (!fs.existsSync(userDataDir)) return;
    const backupRoot = path.join(userDataDir, 'update-backup');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const snapDir = path.join(backupRoot, stamp);
    fs.mkdirSync(snapDir, { recursive: true });

    for (const file of [
      'workbench-config.json',
      'user-presets.json',
      'custom-recipes.json',
      'recipe-groups.json',
      'preset-covers.json',
      'user-prompt-library.json',
      'recent-imported.json',
      'collection-vault.json'
    ]) {
      const src = path.join(userDataDir, file);
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, path.join(snapDir, file));
      }
    }
    for (const dirName of ['user-workflows', 'recipe-previews']) {
      const srcDir = path.join(userDataDir, dirName);
      if (fs.existsSync(srcDir)) {
        fs.cpSync(srcDir, path.join(snapDir, dirName), { recursive: true });
      }
    }

    const execPresetPack = path.join(path.dirname(process.execPath), 'preset-pack');
    if (fs.existsSync(path.join(execPresetPack, 'manifest.json'))) {
      fs.cpSync(execPresetPack, path.join(snapDir, 'preset-pack'), { recursive: true });
      fs.cpSync(execPresetPack, path.join(userDataDir, 'preset-pack-backup'), { recursive: true });
    }

    const existingSnaps = fs
      .readdirSync(backupRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort()
      .reverse();
    for (const stale of existingSnaps.slice(3)) {
      fs.rmSync(path.join(backupRoot, stale), { recursive: true, force: true });
    }
  } catch {
    // non-fatal backup failure
  }
}

function cleanupOldSetupInstallers(downloadsDir: string, keepFilename: string): void {
  try {
    if (!fs.existsSync(downloadsDir)) return;
    const keepLower = keepFilename.toLowerCase();
    for (const ent of fs.readdirSync(downloadsDir, { withFileTypes: true })) {
      if (!ent.isFile()) continue;
      if (ent.name.toLowerCase() === keepLower) continue;
      if (OLD_SETUP_RE.test(ent.name)) {
        try {
          fs.unlinkSync(path.join(downloadsDir, ent.name));
        } catch {
          // ignore locked installer
        }
      }
    }
  } catch {
    // non-fatal cleanup failure
  }
}

interface ActiveAppUpdateTask {
  taskId: string;
  controller: AbortController;
  progress: AppUpdateProgress | null;
}

let activeDownload: ActiveAppUpdateTask | null = null;
let lastFinishedProgress: AppUpdateProgress | null = null;

export function getAppUpdateLiveState(): AppUpdateLiveState {
  if (activeDownload) {
    return {
      downloading: true,
      progress: activeDownload.progress ? { ...activeDownload.progress } : null
    };
  }
  return {
    downloading: false,
    progress: lastFinishedProgress ? { ...lastFinishedProgress } : null
  };
}

export function cancelAppUpdate(): boolean {
  if (!activeDownload) return false;
  activeDownload.controller.abort();
  return true;
}

function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '';
  if (bytesPerSec >= 1024 * 1024) {
    return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
  }
  return `${Math.max(1, Math.round(bytesPerSec / 1024))} KB/s`;
}

function isDisallowedUpdateContentType(contentType: string): boolean {
  const ct = String(contentType || '').toLowerCase();
  return (
    ct.startsWith('text/html') ||
    ct.startsWith('application/xhtml') ||
    ct.startsWith('application/json') ||
    ct.startsWith('text/plain')
  );
}

function parseContentRange(header: string | null): { start: number; end: number; total: number } | null {
  if (!header) return null;
  const m = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(header.trim());
  if (!m) return null;
  return {
    start: Number(m[1]),
    end: Number(m[2]),
    total: m[3] === '*' ? 0 : Number(m[3])
  };
}

function verifyDownloadedMagic(filePath: string, fileName: string): { ok: boolean; reason?: string } {
  const stat = fs.statSync(filePath);
  if (stat.size <= 0) {
    return { ok: false, reason: '下载的更新包为空文件' };
  }
  const lower = fileName.toLowerCase();
  const fd = fs.openSync(filePath, 'r');
  try {
    const head = Buffer.alloc(4);
    const bytesRead = fs.readSync(fd, head, 0, 4, 0);
    if (lower.endsWith('.exe')) {
      if (bytesRead < 2 || head[0] !== 0x4d || head[1] !== 0x5a) {
        return { ok: false, reason: '下载的安装程序文件头损坏（非有效 PE/EXE），可能是镜像返回异常页面' };
      }
    } else if (lower.endsWith('.zip')) {
      if (bytesRead < 2 || head[0] !== 0x50 || head[1] !== 0x4b) {
        return { ok: false, reason: '下载的压缩包文件头损坏（非有效 ZIP），可能是镜像返回异常页面' };
      }
    }
  } finally {
    fs.closeSync(fd);
  }
  return { ok: true };
}

async function sleepMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('已取消'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('已取消'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function closeWriteStream(stream: fs.WriteStream | null, destroy = false): Promise<void> {
  if (!stream) return;
  if (stream.closed || stream.destroyed) return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      stream.off('close', finish);
      stream.off('error', finish);
      resolve();
    };
    stream.once('close', finish);
    stream.once('error', finish);
    try {
      if (destroy) {
        stream.destroy();
      } else {
        stream.end();
      }
    } catch {
      finish();
    }
  });
}

async function safeUnlinkWithRetry(filePath: string): Promise<void> {
  for (let i = 0; i < 6; i++) {
    if (!fs.existsSync(filePath)) return;
    try {
      fs.unlinkSync(filePath);
      return;
    } catch (err: any) {
      const code = err?.code;
      if ((code === 'EBUSY' || code === 'EPERM') && i < 5) {
        await sleepMs(100);
        continue;
      }
      return;
    }
  }
}

async function safeRenameWithRetry(srcPath: string, destPath: string): Promise<void> {
  for (let i = 0; i < 6; i++) {
    try {
      if (fs.existsSync(destPath)) {
        fs.rmSync(destPath, { force: true });
      }
      fs.renameSync(srcPath, destPath);
      return;
    } catch (err: any) {
      const code = err?.code;
      if ((code === 'EBUSY' || code === 'EPERM') && i < 5) {
        await sleepMs(120);
        continue;
      }
      throw err;
    }
  }
}

async function readChunkWithStallTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  stallTimeoutMs: number,
  attemptController: AbortController
): Promise<ReadableStreamReadResult<Uint8Array>> {
  let stalled = false;
  const timer = setTimeout(() => {
    stalled = true;
    attemptController.abort();
  }, stallTimeoutMs);
  try {
    return await reader.read();
  } catch (err) {
    if (stalled) {
      throw new Error(`下载流 ${Math.round(stallTimeoutMs / 1000)} 秒无数据响应（连接已卡顿）`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export interface AppUpdateDownloadOptions {
  expectedSizeBytes?: number;
  stallTimeoutMs?: number;
  connectTimeoutMs?: number;
  maxAttempts?: number;
  allowAnyUrlForTest?: boolean;
}

/**
 * Download a GitHub release asset to the user's Downloads folder and launch setup/explorer.
 * Includes single-flight locking, monotonic throttled progress, stall detection, HTTP Range resume,
 * mirror-to-direct fallback, and file integrity verification.
 */
export async function downloadAndLaunchAppUpdate(
  config: ComfyConfig,
  modelHubService: Pick<ModelHubService, 'hubFetch'>,
  assetUrl: string,
  assetName: string,
  onProgress?: (p: AppUpdateProgress) => void,
  expectedSizeOrOpts?: number | AppUpdateDownloadOptions
): Promise<AppUpdateDownloadResult> {
  const opts: AppUpdateDownloadOptions =
    typeof expectedSizeOrOpts === 'number'
      ? { expectedSizeBytes: expectedSizeOrOpts }
      : (expectedSizeOrOpts || {});

  if (!opts.allowAnyUrlForTest && !isAllowedGitHubAssetUrl(assetUrl)) {
    return {
      ok: false,
      message: '已拦截非 GitHub 官方域名的更新包链接'
    };
  }

  if (activeDownload) {
    return {
      ok: false,
      message: '已有更新包正在下载中，请等待完成或先点击取消'
    };
  }

  const safeName =
    path.basename(String(assetName || 'neko-workbench-update.exe')).replace(/[<>:"/\\|?*]/g, '_') ||
    'neko-workbench-update.exe';
  const downloadsDir = app.getPath('downloads');
  fs.mkdirSync(downloadsDir, { recursive: true });
  const destPath = path.join(downloadsDir, safeName);
  const partPath = `${destPath}.part`;

  const taskId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const taskController = new AbortController();
  const taskState: ActiveAppUpdateTask = {
    taskId,
    controller: taskController,
    progress: null
  };
  activeDownload = taskState;

  const stallTimeoutMs = Math.max(500, opts.stallTimeoutMs ?? 25_000);
  const connectTimeoutMs = Math.max(1000, opts.connectTimeoutMs ?? 30_000);
  const maxAttempts = Math.max(1, opts.maxAttempts ?? 4);

  const mirroredUrl = buildGitHubAssetUrl(config, assetUrl);
  const candidateUrls = mirroredUrl !== assetUrl ? [mirroredUrl, assetUrl] : [assetUrl];

  let seq = 0;
  let lastEmittedAt = 0;
  let lastEmittedPct = 0;

  const emit = (
    patch: Omit<AppUpdateProgress, 'taskId' | 'seq'>,
    force = false,
    allowReset = false
  ) => {
    const now = Date.now();
    let pct = Math.max(0, Math.min(100, Math.round(patch.percent)));
    if (patch.stage === 'downloading') {
      pct = Math.max(5, Math.min(95, pct));
      if (!allowReset) {
        pct = Math.max(lastEmittedPct, pct);
      }
      if (!force) {
        const elapsed = now - lastEmittedAt;
        if (elapsed < 180 && !(pct > lastEmittedPct && elapsed >= 80)) {
          return;
        }
      }
    }
    seq += 1;
    lastEmittedAt = now;
    if (patch.stage === 'downloading') {
      lastEmittedPct = pct;
    }
    const payload: AppUpdateProgress = {
      ...patch,
      percent: pct,
      taskId,
      seq
    };
    taskState.progress = payload;
    if (patch.stage === 'done' || patch.stage === 'error' || patch.stage === 'canceled') {
      lastFinishedProgress = payload;
    }
    onProgress?.(payload);
  };

  let receivedBytes = 0;
  let knownTotalBytes =
    typeof opts.expectedSizeBytes === 'number' && opts.expectedSizeBytes > 0
      ? opts.expectedSizeBytes
      : 0;
  let outStream: fs.WriteStream | null = null;

  try {
    await safeUnlinkWithRetry(partPath);

    emit(
      {
        stage: 'downloading',
        percent: 5,
        message: `正在连接 GitHub 下载 ${safeName}...`,
        receivedBytes: 0,
        totalBytes: knownTotalBytes || undefined,
        attempt: 1,
        maxAttempts
      },
      true,
      true
    );

    let completed = false;
    let lastError: Error | null = null;
    let urlIdx = 0;
    let noProgressOnCurrentUrl = 0;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (taskController.signal.aborted) {
        throw new Error('已取消');
      }

      const currentUrl = candidateUrls[Math.min(urlIdx, candidateUrls.length - 1)];
      const usingMirror = currentUrl !== assetUrl;

      // Sync receivedBytes with actual .part file on disk before requesting Range
      if (receivedBytes > 0) {
        try {
          const st = fs.statSync(partPath);
          if (st.size !== receivedBytes) {
            receivedBytes = st.size;
          }
        } catch {
          receivedBytes = 0;
        }
      }

      const attemptController = new AbortController();
      const onTaskAbort = () => attemptController.abort();
      taskController.signal.addEventListener('abort', onTaskAbort, { once: true });

      const bytesBeforeAttempt = receivedBytes;
      let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

      try {
        const reqHeaders: Record<string, string> = {};
        if (receivedBytes > 0) {
          reqHeaders.Range = `bytes=${receivedBytes}-`;
        }

        if (attempt > 1) {
          emit(
            {
              stage: 'downloading',
              percent:
                knownTotalBytes > 0
                  ? Math.min(95, 5 + Math.round((receivedBytes / knownTotalBytes) * 90))
                  : Math.max(5, lastEmittedPct),
              message:
                receivedBytes > 0
                  ? `连接波动，正在断点续传 ${safeName}（第 ${attempt}/${maxAttempts} 次${usingMirror ? ' · 镜像' : ' · 直连'}）...`
                  : `正在重试下载 ${safeName}（第 ${attempt}/${maxAttempts} 次${usingMirror ? ' · 镜像' : ' · 直连'}）...`,
              receivedBytes,
              totalBytes: knownTotalBytes || undefined,
              attempt,
              maxAttempts
            },
            true
          );
        }

        const res = await modelHubService.hubFetch(currentUrl, {
          headers: reqHeaders,
          signal: attemptController.signal,
          timeoutMs: connectTimeoutMs
        });

        if (res.status === 416 && receivedBytes > 0) {
          if (knownTotalBytes > 0 && receivedBytes >= knownTotalBytes) {
            completed = true;
            break;
          }
          await safeUnlinkWithRetry(partPath);
          receivedBytes = 0;
          lastEmittedPct = 5;
          throw new Error('续传范围失效，正在从头重新下载');
        }

        if (!res.ok || !res.body) {
          throw new Error(`下载失败 (HTTP ${res.status})`);
        }

        const contentType = res.headers.get('content-type') || '';
        if (isDisallowedUpdateContentType(contentType)) {
          throw new Error(`下载源返回了异常页面 (${contentType.split(';')[0]})`);
        }

        const contentLen = Number(res.headers.get('content-length') || '0');
        let appendMode = false;

        if (receivedBytes > 0 && res.status === 206) {
          const parsedRange = parseContentRange(res.headers.get('content-range'));
          if (parsedRange && parsedRange.start === receivedBytes) {
            appendMode = true;
            if (parsedRange.total > 0) {
              knownTotalBytes = parsedRange.total;
            } else if (contentLen > 0) {
              knownTotalBytes = receivedBytes + contentLen;
            }
          } else {
            // Range header mismatch: safely restart from 0
            receivedBytes = 0;
            lastEmittedPct = 5;
            if (contentLen > 0) knownTotalBytes = contentLen;
          }
        } else {
          // 200 OK (either fresh download or server ignored Range)
          if (receivedBytes > 0) {
            receivedBytes = 0;
            lastEmittedPct = 5;
            emit(
              {
                stage: 'downloading',
                percent: 5,
                message: `服务器不支持断点续传，正在重新下载 ${safeName}（第 ${attempt}/${maxAttempts} 次）...`,
                receivedBytes: 0,
                totalBytes: (contentLen > 0 ? contentLen : knownTotalBytes) || undefined,
                attempt,
                maxAttempts
              },
              true,
              true
            );
          }
          if (contentLen > 0) {
            knownTotalBytes = contentLen;
          }
        }

        outStream = fs.createWriteStream(partPath, { flags: appendMode ? 'a' : 'w' });
        let streamError: Error | null = null;
        outStream.on('error', (err) => {
          streamError = err instanceof Error ? err : new Error(String(err));
        });

        reader = res.body.getReader();
        let speedWindowStart = Date.now();
        let speedWindowBytes = receivedBytes;
        let currentSpeed = 0;

        while (true) {
          if (taskController.signal.aborted) {
            throw new Error('已取消');
          }
          if (streamError) {
            throw streamError;
          }

          const { done, value } = await readChunkWithStallTimeout(
            reader,
            stallTimeoutMs,
            attemptController
          );
          if (done) break;

          if (value && value.length > 0) {
            const bufChunk = Buffer.from(value);
            if (streamError) throw streamError;
            if (!outStream.write(bufChunk)) {
              await new Promise<void>((resolve, reject) => {
                const stream = outStream!;
                const onDrain = () => {
                  cleanup();
                  resolve();
                };
                const onErr = (err: Error) => {
                  cleanup();
                  reject(err);
                };
                const onClose = () => {
                  cleanup();
                  reject(streamError || new Error('写入文件流意外关闭'));
                };
                const cleanup = () => {
                  stream.off('drain', onDrain);
                  stream.off('error', onErr);
                  stream.off('close', onClose);
                };
                stream.once('drain', onDrain);
                stream.once('error', onErr);
                stream.once('close', onClose);
              });
            }

            receivedBytes += bufChunk.length;
            const now = Date.now();
            const dt = (now - speedWindowStart) / 1000;
            if (dt >= 0.4) {
              currentSpeed = Math.round((receivedBytes - speedWindowBytes) / dt);
              speedWindowStart = now;
              speedWindowBytes = receivedBytes;
            }

            const pct =
              knownTotalBytes > 0
                ? Math.min(95, 5 + Math.round((receivedBytes / knownTotalBytes) * 90))
                : Math.min(90, 8 + Math.round(receivedBytes / (2 * 1024 * 1024)));

            const mbDone = (receivedBytes / (1024 * 1024)).toFixed(1);
            const mbPart =
              knownTotalBytes > 0
                ? `${mbDone} / ${(knownTotalBytes / (1024 * 1024)).toFixed(1)} MB`
                : `${mbDone} MB`;
            const speedStr = formatSpeed(currentSpeed);
            emit({
              stage: 'downloading',
              percent: pct,
              message: `正在下载 ${safeName} (${mbPart}${speedStr ? ` · ${speedStr}` : ''})...`,
              receivedBytes,
              totalBytes: knownTotalBytes || undefined,
              speedBytesPerSec: currentSpeed || undefined,
              attempt,
              maxAttempts
            });
          }
        }

        await closeWriteStream(outStream, false);
        outStream = null;
        if (streamError) {
          throw streamError;
        }

        if (knownTotalBytes > 0 && receivedBytes < knownTotalBytes) {
          throw new Error(
            `下载流提前断开（已接收 ${(receivedBytes / (1024 * 1024)).toFixed(1)} / ${(knownTotalBytes / (1024 * 1024)).toFixed(1)} MB）`
          );
        }

        const magicCheck = verifyDownloadedMagic(partPath, safeName);
        if (!magicCheck.ok) {
          await safeUnlinkWithRetry(partPath);
          receivedBytes = 0;
          lastEmittedPct = 5;
          throw new Error(magicCheck.reason || '更新包完整性校验失败');
        }

        completed = true;
        break;
      } catch (attemptErr) {
        try {
          await reader?.cancel();
        } catch {
          // ignore cancel errors
        }
        await closeWriteStream(outStream, true);
        outStream = null;

        if (taskController.signal.aborted) {
          throw new Error('已取消');
        }

        lastError = attemptErr instanceof Error ? attemptErr : new Error(String(attemptErr));

        const madeProgress = receivedBytes > bytesBeforeAttempt;
        if (madeProgress) {
          noProgressOnCurrentUrl = 0;
        } else {
          noProgressOnCurrentUrl += 1;
          if (urlIdx + 1 < candidateUrls.length) {
            urlIdx += 1;
            noProgressOnCurrentUrl = 0;
          }
        }

        if (attempt < maxAttempts) {
          const backoffMs = Math.min(3000, attempt * 900);
          await sleepMs(backoffMs, taskController.signal);
        }
      } finally {
        taskController.signal.removeEventListener('abort', onTaskAbort);
      }
    }

    if (!completed) {
      throw lastError || new Error('更新包下载失败，请检查代理或 GitHub 加速前缀');
    }

    await safeRenameWithRetry(partPath, destPath);
    backupUserDataBeforeUpdate();
    cleanupOldSetupInstallers(downloadsDir, safeName);

    if (safeName.toLowerCase().endsWith('.exe')) {
      emit(
        {
          stage: 'launching',
          percent: 98,
          message: `下载完成，正在备份用户工作流并启动安装程序 ${safeName}...`,
          receivedBytes,
          totalBytes: knownTotalBytes || receivedBytes,
          filePath: destPath
        },
        true
      );
      const openErr = await shell.openPath(destPath);
      if (openErr) {
        shell.showItemInFolder(destPath);
        emit(
          {
            stage: 'done',
            percent: 100,
            message: `已下载至下载目录：${safeName}`,
            receivedBytes,
            totalBytes: knownTotalBytes || receivedBytes,
            filePath: destPath
          },
          true
        );
        return {
          ok: true,
          filePath: destPath,
          launched: false,
          message: `新版已下载至 ${destPath}，请手动双击运行（自动调起返回：${openErr}）`
        };
      }
      emit(
        {
          stage: 'done',
          percent: 100,
          message: `已启动新版安装程序 ${safeName}，工作台即将自动退出以完成覆盖安装`,
          receivedBytes,
          totalBytes: knownTotalBytes || receivedBytes,
          filePath: destPath
        },
        true
      );
      return {
        ok: true,
        filePath: destPath,
        launched: true,
        message: '已备份你的工作流与配置、清理旧安装包并启动新版安装器，工作台将自动关闭以完成覆盖升级'
      };
    }

    shell.showItemInFolder(destPath);
    emit(
      {
        stage: 'done',
        percent: 100,
        message: `新版压缩包已下载至下载目录：${safeName}`,
        receivedBytes,
        totalBytes: knownTotalBytes || receivedBytes,
        filePath: destPath
      },
      true
    );
    return {
      ok: true,
      filePath: destPath,
      launched: false,
      message: '新版压缩包已下载至下载目录，请解压覆盖使用'
    };
  } catch (err) {
    await closeWriteStream(outStream, true);
    outStream = null;
    await safeUnlinkWithRetry(partPath);

    if (taskController.signal.aborted) {
      emit(
        {
          stage: 'canceled',
          percent: 0,
          message: '已取消更新下载'
        },
        true,
        true
      );
      return {
        ok: false,
        message: '已取消更新下载'
      };
    }

    const msg = err instanceof Error ? err.message : String(err);
    emit(
      {
        stage: 'error',
        percent: 0,
        message: `下载更新包失败：${msg}`
      },
      true,
      true
    );
    return {
      ok: false,
      message: `下载更新包失败：${msg}`
    };
  } finally {
    if (activeDownload === taskState) {
      activeDownload = null;
    }
  }
}
