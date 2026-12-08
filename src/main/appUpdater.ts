import { app, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppUpdateAsset,
  AppUpdateDownloadResult,
  AppUpdateInfo,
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
  return '1.1.1';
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

function buildGitHubAssetUrl(config: ComfyConfig, rawUrl: string): string {
  const mirror = (config.modelHub?.githubMirrorPrefix || '').trim().replace(/\/+$/, '');
  return mirror ? `${mirror}/${rawUrl}` : rawUrl;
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

const OLD_SETUP_RE = /^猫猫工作台-Setup-[\d.]+\.exe$/i;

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
      'recent-imported.json'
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

/**
 * Download a GitHub release asset to the user's Downloads folder and launch setup/explorer.
 */
export async function downloadAndLaunchAppUpdate(
  config: ComfyConfig,
  modelHubService: ModelHubService,
  assetUrl: string,
  assetName: string,
  onProgress?: (p: AppUpdateProgress) => void
): Promise<AppUpdateDownloadResult> {
  if (!isAllowedGitHubAssetUrl(assetUrl)) {
    return {
      ok: false,
      message: '已拦截非 GitHub 官方域名的更新包链接'
    };
  }

  const safeName =
    path.basename(String(assetName || 'neko-workbench-update.exe')).replace(/[<>:"/\\|?*]/g, '_') ||
    'neko-workbench-update.exe';
  const downloadsDir = app.getPath('downloads');
  fs.mkdirSync(downloadsDir, { recursive: true });
  const destPath = path.join(downloadsDir, safeName);
  const partPath = `${destPath}.part`;
  const downloadUrl = buildGitHubAssetUrl(config, assetUrl);

  try {
    onProgress?.({
      stage: 'downloading',
      percent: 5,
      message: `正在连接 GitHub 下载 ${safeName}...`
    });

    const res = await modelHubService.hubFetch(downloadUrl, { timeoutMs: 300000 });
    if (!res.ok || !res.body) {
      throw new Error(`下载失败 (HTTP ${res.status})`);
    }

    const totalBytes = Number(res.headers.get('content-length') || '0');
    const reader = res.body.getReader();
    const outStream = fs.createWriteStream(partPath);
    let receivedBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.length > 0) {
          const bufChunk = Buffer.from(value);
          await new Promise<void>((resolve, reject) => {
            if (!outStream.write(bufChunk)) {
              outStream.once('drain', resolve);
              outStream.once('error', reject);
            } else {
              resolve();
            }
          });
          receivedBytes += bufChunk.length;
          const pct =
            totalBytes > 0
              ? Math.min(95, 5 + Math.round((receivedBytes / totalBytes) * 90))
              : Math.min(90, 8 + Math.round(receivedBytes / (2 * 1024 * 1024)));
          onProgress?.({
            stage: 'downloading',
            percent: pct,
            message: `正在下载 ${safeName} (${(receivedBytes / (1024 * 1024)).toFixed(1)} MB)...`,
            receivedBytes,
            totalBytes: totalBytes || undefined
          });
        }
      }
      await new Promise<void>((resolve, reject) => {
        outStream.end(() => resolve());
        outStream.once('error', reject);
      });
    } catch (streamErr) {
      outStream.destroy();
      throw streamErr;
    }

    if (fs.existsSync(destPath)) {
      fs.rmSync(destPath, { force: true });
    }
    fs.renameSync(partPath, destPath);
    backupUserDataBeforeUpdate();
    cleanupOldSetupInstallers(downloadsDir, safeName);

    if (safeName.toLowerCase().endsWith('.exe')) {
      onProgress?.({
        stage: 'launching',
        percent: 98,
        message: `下载完成，正在备份用户工作流并启动安装程序 ${safeName}...`,
        filePath: destPath
      });
      const openErr = await shell.openPath(destPath);
      if (openErr) {
        shell.showItemInFolder(destPath);
        onProgress?.({
          stage: 'done',
          percent: 100,
          message: `已下载至下载目录：${safeName}`,
          filePath: destPath
        });
        return {
          ok: true,
          filePath: destPath,
          launched: false,
          message: `新版已下载至 ${destPath}，请手动双击运行（自动调起返回：${openErr}）`
        };
      }
      onProgress?.({
        stage: 'done',
        percent: 100,
        message: `已启动新版安装程序 ${safeName}，工作台即将自动退出以完成覆盖安装`,
        filePath: destPath
      });
      return {
        ok: true,
        filePath: destPath,
        launched: true,
        message: '已备份你的工作流与配置、清理旧安装包并启动新版安装器，工作台将自动关闭以完成覆盖升级'
      };
    }

    shell.showItemInFolder(destPath);
    onProgress?.({
      stage: 'done',
      percent: 100,
      message: `新版压缩包已下载至下载目录：${safeName}`,
      filePath: destPath
    });
    return {
      ok: true,
      filePath: destPath,
      launched: false,
      message: '新版压缩包已下载至下载目录，请解压覆盖使用'
    };
  } catch (err) {
    if (fs.existsSync(partPath)) {
      try {
        fs.unlinkSync(partPath);
      } catch {
        // ignore cleanup failures
      }
    }
    const msg = err instanceof Error ? err.message : String(err);
    onProgress?.({
      stage: 'error',
      percent: 0,
      message: `下载更新包失败：${msg}`
    });
    return {
      ok: false,
      message: `下载更新包失败：${msg}`
    };
  }
}
