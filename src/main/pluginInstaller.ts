import { app } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { clearObjectInfoCache } from '../core/comfyClient';
import type {
  ComfyConfig,
  K2GitHubUpdateInfo,
  K2PluginInstallProgress,
  K2PluginInstallResult,
  K2PluginStatus
} from '../shared/types';
import { clearK2EditorialCache } from './k2EditorialService';
import type { ModelHubService } from './modelHubService';

export const K2_DIR_NAME = 'Comfyui-K2-Editorial';
export const K2_GITHUB_REPO_URL = 'https://github.com/lingdongbudong/Comfyui-K2-Editorial';
export const K2_GITHUB_API_COMMIT_URL =
  'https://api.github.com/repos/lingdongbudong/Comfyui-K2-Editorial/commits/main';
export const K2_GITHUB_RAW_INIT_URL =
  'https://raw.githubusercontent.com/lingdongbudong/Comfyui-K2-Editorial/main/__init__.py';
export const K2_GITHUB_ZIP_URL =
  'https://github.com/lingdongbudong/Comfyui-K2-Editorial/archive/refs/heads/main.zip';
export const K2_QUARK_FALLBACK_URL = 'https://pan.quark.cn/s/bfad1553f7b9';
const K2_META_FILENAME = '.neko-k2-meta.json';

interface ZipEntry {
  rawName: string;
  normalizedPath: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  isDir: boolean;
}

function parseK2Version(initPyPath: string): string {
  if (!fs.existsSync(initPyPath)) return '';
  try {
    const content = fs.readFileSync(initPyPath, 'utf8');
    const match = content.match(/__version__\s*=\s*["']([^"']+)["']/);
    return match ? match[1].trim() : 'unknown';
  } catch {
    return '';
  }
}

function isValidK2RootDir(dir: string): boolean {
  if (!dir || !fs.existsSync(path.join(dir, '__init__.py'))) return false;
  return (
    fs.existsSync(path.join(dir, 'k2ed_node.py')) ||
    (fs.existsSync(path.join(dir, 'assembler.py')) && fs.existsSync(path.join(dir, 'presets')))
  );
}

export function resolveInstalledK2Dir(comfyUiDir: string): string {
  const cleanComfy = (comfyUiDir || '').trim();
  if (!cleanComfy) return '';
  const customNodesDir = path.join(cleanComfy, 'custom_nodes');
  const standardDir = path.join(customNodesDir, K2_DIR_NAME);
  if (isValidK2RootDir(standardDir)) return standardDir;

  if (!fs.existsSync(customNodesDir)) return standardDir;
  try {
    const level1 = fs.readdirSync(customNodesDir, { withFileTypes: true });
    for (const ent of level1) {
      if (!ent.isDirectory()) continue;
      const p1 = path.join(customNodesDir, ent.name);
      if (isValidK2RootDir(p1)) return p1;
      try {
        const level2 = fs.readdirSync(p1, { withFileTypes: true });
        for (const sub of level2) {
          if (!sub.isDirectory()) continue;
          const p2 = path.join(p1, sub.name);
          if (isValidK2RootDir(p2)) return p2;
        }
      } catch {
        // ignore unreadable level-2 folder
      }
    }
  } catch {
    // ignore unreadable custom_nodes folder
  }
  return standardDir;
}

export function getK2PluginStatus(config: ComfyConfig): K2PluginStatus {
  const comfyUiDir = (config.comfyUiDir || '').trim();
  const hasComfyDir = Boolean(comfyUiDir && fs.existsSync(comfyUiDir));
  const installDir = comfyUiDir ? resolveInstalledK2Dir(comfyUiDir) : '';
  const initPy = installDir ? path.join(installDir, '__init__.py') : '';
  const installed = Boolean(initPy && fs.existsSync(initPy));
  const version = installed ? parseK2Version(initPy) : '';

  return {
    installed,
    version,
    installDir,
    comfyUiDir,
    hasComfyDir,
    githubRepoUrl: K2_GITHUB_REPO_URL,
    quarkFallbackUrl: K2_QUARK_FALLBACK_URL
  };
}

function findEocdOffset(buf: Buffer): number {
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      return i;
    }
  }
  return -1;
}

function validateSafeRelativePath(rawName: string): string {
  const posix = rawName.replace(/\\/g, '/').replace(/\/+$/, '');
  if (!posix) return '';
  if (posix.startsWith('/') || /^[A-Za-z]:/.test(posix) || posix.includes('\0')) {
    throw new Error(`Unsafe ZIP entry path rejected: ${rawName}`);
  }
  const segments = posix.split('/');
  for (const seg of segments) {
    if (seg === '..' || seg === '.') {
      throw new Error(`Zip-Slip path traversal rejected: ${rawName}`);
    }
  }
  return segments.join('/');
}

function parseZipEntries(buf: Buffer): ZipEntry[] {
  const eocdOffset = findEocdOffset(buf);
  if (eocdOffset < 0) {
    throw new Error('无效的 ZIP 压缩包：未找到目录结束标记 (EOCD)');
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buf.readUInt32LE(eocdOffset + 16);
  if (centralDirOffset >= buf.length) {
    throw new Error('无效的 ZIP 压缩包：中央目录偏移越界');
  }

  const entries: ZipEntry[] = [];
  let cursor = centralDirOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('ZIP 中央目录结构损坏');
    }
    const flags = buf.readUInt16LE(cursor + 8);
    const compressionMethod = buf.readUInt16LE(cursor + 10);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > buf.length) {
      throw new Error('ZIP 文件名长度越界');
    }

    const isUtf8 = (flags & 0x0800) !== 0;
    const rawName = buf.subarray(nameStart, nameEnd).toString(isUtf8 ? 'utf8' : 'utf8');
    const isDir = rawName.endsWith('/') || rawName.endsWith('\\');
    const normalizedPath = validateSafeRelativePath(rawName);

    if (normalizedPath) {
      entries.push({
        rawName,
        normalizedPath,
        compressionMethod,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
        isDir
      });
    }

    cursor = nameEnd + extraLen + commentLen;
  }

  return entries;
}

function detectCommonRootPrefix(entries: ZipEntry[]): string {
  const firstSegments = new Set<string>();
  let hasRootFile = false;
  for (const e of entries) {
    const parts = e.normalizedPath.split('/');
    if (parts.length === 1 && !e.isDir) {
      hasRootFile = true;
      break;
    }
    firstSegments.add(parts[0]);
  }
  if (!hasRootFile && firstSegments.size === 1) {
    const only = Array.from(firstSegments)[0];
    return `${only}/`;
  }
  return '';
}

export function extractZipSafely(
  zipPath: string,
  targetDir: string,
  onProgress?: (p: K2PluginInstallProgress) => void
): { extractedFiles: number } {
  const buf = fs.readFileSync(zipPath);
  const entries = parseZipEntries(buf);
  const fileEntries = entries.filter((e) => !e.isDir);
  if (fileEntries.length === 0) {
    throw new Error('ZIP 压缩包内没有任何文件');
  }

  const stripPrefix = detectCommonRootPrefix(entries);
  const customNodesDir = path.dirname(targetDir);
  fs.mkdirSync(customNodesDir, { recursive: true });

  const stagingDir = path.join(customNodesDir, `.${K2_DIR_NAME}.staging-${Date.now()}`);
  fs.mkdirSync(stagingDir, { recursive: true });
  const resolvedRoot = path.resolve(stagingDir);

  let extractedFiles = 0;
  try {
    for (let i = 0; i < fileEntries.length; i++) {
      const entry = fileEntries[i];
      let relPath = entry.normalizedPath;
      if (stripPrefix && relPath.startsWith(stripPrefix)) {
        relPath = relPath.slice(stripPrefix.length);
      }
      if (!relPath) continue;

      const destPath = path.resolve(stagingDir, relPath);
      if (destPath !== resolvedRoot && !destPath.startsWith(resolvedRoot + path.sep)) {
        throw new Error(`Zip-Slip target path rejected: ${relPath}`);
      }

      const lfh = entry.localHeaderOffset;
      if (lfh + 30 > buf.length || buf.readUInt32LE(lfh) !== 0x04034b50) {
        throw new Error(`ZIP 本地文件头损坏: ${entry.rawName}`);
      }
      const lfhNameLen = buf.readUInt16LE(lfh + 26);
      const lfhExtraLen = buf.readUInt16LE(lfh + 28);
      const dataStart = lfh + 30 + lfhNameLen + lfhExtraLen;
      const dataEnd = dataStart + entry.compressedSize;
      if (dataEnd > buf.length) {
        throw new Error(`ZIP 文件数据越界: ${entry.rawName}`);
      }

      const compressed = buf.subarray(dataStart, dataEnd);
      let data: Buffer;
      if (entry.compressionMethod === 0) {
        data = compressed;
      } else if (entry.compressionMethod === 8) {
        data = zlib.inflateRawSync(compressed);
      } else {
        throw new Error(`不支持的 ZIP 压缩方式 (${entry.compressionMethod}): ${entry.rawName}`);
      }

      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, data);
      extractedFiles += 1;

      if (onProgress && (extractedFiles % 120 === 0 || i === fileEntries.length - 1)) {
        const pct = Math.min(99, 60 + Math.round(((i + 1) / fileEntries.length) * 39));
        onProgress({
          stage: 'extracting',
          percent: pct,
          message: `正在解压 K2-Editorial (${extractedFiles}/${fileEntries.length})...`,
          extractedFiles,
          totalFiles: fileEntries.length
        });
      }
    }

    const stagingInit = path.join(stagingDir, '__init__.py');
    if (!fs.existsSync(stagingInit)) {
      throw new Error('解压完成但未检测到 __init__.py，请确认所选 ZIP 为 Comfyui-K2-Editorial 插件包');
    }

    if (fs.existsSync(targetDir)) {
      fs.rmSync(targetDir, { recursive: true, force: true });
    }
    fs.renameSync(stagingDir, targetDir);
  } catch (err) {
    if (fs.existsSync(stagingDir)) {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    }
    throw err;
  }

  return { extractedFiles };
}

function buildGitHubUrl(config: ComfyConfig, rawUrl: string): string {
  let mirror = (config.modelHub?.githubMirrorPrefix || '').trim().replace(/\/+$/, '');
  if (!mirror) return rawUrl;
  if (!/^https?:\/\//i.test(mirror)) mirror = `https://${mirror}`;
  if (rawUrl.toLowerCase().startsWith(`${mirror.toLowerCase()}/`)) return rawUrl;
  return `${mirror}/${rawUrl}`;
}

let k2InstallRunning = false;

async function readChunkWithStallTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  stallTimeoutMs: number,
  controller: AbortController
): Promise<ReadableStreamReadResult<Uint8Array>> {
  let stalled = false;
  const timer = setTimeout(() => {
    stalled = true;
    controller.abort();
  }, stallTimeoutMs);
  try {
    return await reader.read();
  } catch (err) {
    if (stalled) {
      throw new Error(`GitHub 下载流 ${Math.round(stallTimeoutMs / 1000)} 秒无响应（连接已卡顿）`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function readK2LocalMeta(installDir: string): { version?: string; commitSha?: string; updatedAt?: string } {
  if (!installDir) return {};
  const metaPath = path.join(installDir, K2_META_FILENAME);
  if (!fs.existsSync(metaPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {
      version?: string;
      commitSha?: string;
      updatedAt?: string;
    };
  } catch {
    return {};
  }
}

function writeK2LocalMeta(installDir: string, meta: { version?: string; commitSha?: string }): void {
  if (!installDir || !fs.existsSync(installDir)) return;
  try {
    fs.writeFileSync(
      path.join(installDir, K2_META_FILENAME),
      JSON.stringify({ ...meta, updatedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
  } catch {
    // ignore metadata write errors
  }
}

export async function checkK2GitHubUpdate(
  config: ComfyConfig,
  modelHubService: ModelHubService
): Promise<K2GitHubUpdateInfo> {
  const status = getK2PluginStatus(config);
  const localMeta = readK2LocalMeta(status.installDir);
  const localVersion = status.version || localMeta.version || '';
  const localSha = localMeta.commitSha || '';
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'neko-workbench'
  };
  if (config.modelHub?.githubToken) {
    headers.Authorization = `Bearer ${config.modelHub.githubToken}`;
  }

  let remoteSha = '';
  let remoteDate = '';
  let remoteMessage = '';
  let remoteVersion = '';

  try {
    const [commitRes, initRes] = await Promise.allSettled([
      modelHubService.hubFetch(K2_GITHUB_API_COMMIT_URL, { headers, timeoutMs: 12000 }),
      modelHubService.hubFetch(buildGitHubUrl(config, K2_GITHUB_RAW_INIT_URL), { timeoutMs: 12000 })
    ]);

    if (commitRes.status === 'fulfilled' && commitRes.value.ok) {
      const json = (await commitRes.value.json()) as {
        sha?: string;
        commit?: { message?: string; committer?: { date?: string }; author?: { date?: string } };
      };
      remoteSha = String(json.sha || '').trim();
      remoteDate = String(json.commit?.committer?.date || json.commit?.author?.date || '').trim();
      remoteMessage = String(json.commit?.message || '').split(/\r?\n/)[0].trim();
    }

    if (initRes.status === 'fulfilled' && initRes.value.ok) {
      const initText = await initRes.value.text();
      const verMatch = initText.match(/__version__\s*=\s*["']([^"']+)["']/);
      if (verMatch) remoteVersion = verMatch[1].trim();
    }

    if (!remoteSha && !remoteVersion) {
      throw new Error('未能连接 GitHub 获取远端提交信息，可在“模型库 -> 代理节点”检查代理或填 GitHub 加速前缀');
    }

    let hasUpdate = false;
    if (!status.installed) {
      hasUpdate = true;
    } else if (remoteVersion && localVersion && remoteVersion !== localVersion) {
      hasUpdate = true;
    } else if (remoteSha && localSha && remoteSha !== localSha) {
      hasUpdate = true;
    } else if (remoteDate && !localSha) {
      const initPy = path.join(status.installDir, '__init__.py');
      const localMtime = fs.existsSync(initPy) ? fs.statSync(initPy).mtimeMs : 0;
      const remoteTime = Date.parse(remoteDate);
      if (Number.isFinite(remoteTime) && remoteTime > localMtime + 3600_000) {
        hasUpdate = true;
      }
    }

    return {
      ok: true,
      hasUpdate,
      localVersion,
      remoteVersion,
      localSha: localSha ? localSha.slice(0, 7) : undefined,
      remoteSha: remoteSha ? remoteSha.slice(0, 7) : undefined,
      remoteDate,
      remoteMessage
    };
  } catch (err) {
    return {
      ok: false,
      hasUpdate: false,
      localVersion,
      remoteVersion,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

export async function installK2FromGitHub(
  config: ComfyConfig,
  modelHubService: ModelHubService,
  onProgress?: (p: K2PluginInstallProgress) => void
): Promise<K2PluginInstallResult> {
  const preStatus = getK2PluginStatus(config);
  if (!preStatus.hasComfyDir) {
    return {
      ok: false,
      message: '未配置有效的 ComfyUI 主目录，请先在「设置」中确认 ComfyUI 路径',
      status: preStatus,
      needsRestart: false
    };
  }
  if (k2InstallRunning) {
    return {
      ok: false,
      message: 'K2-Editorial 正在安装/更新中，请勿重复操作',
      status: preStatus,
      needsRestart: false
    };
  }

  k2InstallRunning = true;
  const mirroredUrl = buildGitHubUrl(config, K2_GITHUB_ZIP_URL);
  const candidateUrls = mirroredUrl !== K2_GITHUB_ZIP_URL ? [mirroredUrl, K2_GITHUB_ZIP_URL] : [K2_GITHUB_ZIP_URL];
  const tempZip = path.join(os.tmpdir(), `k2_editorial_${Date.now()}.zip`);

  try {
    let lastEmittedAt = 0;
    let lastEmittedPct = 5;
    onProgress?.({
      stage: 'downloading',
      percent: 5,
      message: '正在从 GitHub 下载 Comfyui-K2-Editorial...'
    });

    let downloadedBuf: Buffer | null = null;
    let lastErr: Error | null = null;
    const maxAttempts = Math.max(2, candidateUrls.length + 1);

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const targetUrl = candidateUrls[Math.min(attempt - 1, candidateUrls.length - 1)];
      const attemptController = new AbortController();
      let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
      try {
        if (attempt > 1) {
          onProgress?.({
            stage: 'downloading',
            percent: lastEmittedPct,
            message: `正在重试下载 K2-Editorial（第 ${attempt}/${maxAttempts} 次）...`
          });
        }

        const res = await modelHubService.hubFetch(targetUrl, {
          timeoutMs: 30000,
          signal: attemptController.signal
        });
        if (!res.ok || !res.body) {
          throw new Error(`GitHub 下载失败 (HTTP ${res.status})`);
        }
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.startsWith('text/html') || ct.startsWith('application/xhtml') || ct.startsWith('application/json')) {
          throw new Error(`下载源返回异常页面 (${ct.split(';')[0]})`);
        }

        const totalBytes = Number(res.headers.get('content-length') || '0');
        reader = res.body.getReader();
        const chunks: Buffer[] = [];
        let receivedBytes = 0;

        while (true) {
          const { done, value } = await readChunkWithStallTimeout(reader, 25000, attemptController);
          if (done) break;
          if (value && value.length > 0) {
            const bufChunk = Buffer.from(value);
            chunks.push(bufChunk);
            receivedBytes += bufChunk.length;
            const rawPct =
              totalBytes > 0
                ? Math.min(58, 5 + Math.round((receivedBytes / totalBytes) * 53))
                : Math.min(55, 8 + Math.round(receivedBytes / (1024 * 1024)));
            const pct = Math.max(lastEmittedPct, rawPct);
            const now = Date.now();
            if (now - lastEmittedAt >= 180 || (pct > lastEmittedPct && now - lastEmittedAt >= 80)) {
              lastEmittedAt = now;
              lastEmittedPct = pct;
              onProgress?.({
                stage: 'downloading',
                percent: pct,
                message: `正在下载 K2-Editorial (${(receivedBytes / (1024 * 1024)).toFixed(1)} MB)...`,
                receivedBytes,
                totalBytes: totalBytes || undefined
              });
            }
          }
        }

        if (totalBytes > 0 && receivedBytes < totalBytes) {
          throw new Error('K2-Editorial 下载流提前断开');
        }
        const combined = Buffer.concat(chunks);
        if (combined.length < 4 || combined[0] !== 0x50 || combined[1] !== 0x4b) {
          throw new Error('下载内容不是有效的 ZIP 压缩包');
        }
        downloadedBuf = combined;
        break;
      } catch (err) {
        try {
          await reader?.cancel();
        } catch {
          // ignore
        }
        lastErr = err instanceof Error ? err : new Error(String(err));
      }
    }

    if (!downloadedBuf) {
      throw lastErr || new Error('GitHub 下载失败');
    }

    fs.writeFileSync(tempZip, downloadedBuf);

    onProgress?.({
      stage: 'extracting',
      percent: 60,
      message: '下载完成，正在安全解压到 custom_nodes...'
    });

    const { extractedFiles } = extractZipSafely(tempZip, preStatus.installDir, onProgress);
    clearObjectInfoCache();
    clearK2EditorialCache();
    const nextStatus = getK2PluginStatus(config);
    try {
      const hdrs: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'neko-workbench'
      };
      if (config.modelHub?.githubToken) hdrs.Authorization = `Bearer ${config.modelHub.githubToken}`;
      const cRes = await modelHubService.hubFetch(K2_GITHUB_API_COMMIT_URL, { headers: hdrs, timeoutMs: 6000 });
      if (cRes.ok) {
        const cJson = (await cRes.json()) as { sha?: string };
        writeK2LocalMeta(preStatus.installDir, { version: nextStatus.version, commitSha: cJson.sha });
      } else {
        writeK2LocalMeta(preStatus.installDir, { version: nextStatus.version });
      }
    } catch {
      writeK2LocalMeta(preStatus.installDir, { version: nextStatus.version });
    }

    onProgress?.({
      stage: 'done',
      percent: 100,
      message: `K2-Editorial (${nextStatus.version || '已安装'}) 安装完成，共 ${extractedFiles} 个文件，请重启 ComfyUI 引擎生效`
    });

    return {
      ok: true,
      message: `已从 GitHub 安装 Comfyui-K2-Editorial (${nextStatus.version || '最新'})，请重启 ComfyUI 引擎生效`,
      status: nextStatus,
      needsRestart: true
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    onProgress?.({
      stage: 'error',
      percent: 0,
      message: `GitHub 安装失败: ${msg}（可改用夸克网盘下载后本地 ZIP 导入）`
    });
    return {
      ok: false,
      message: `GitHub 安装失败: ${msg}`,
      status: getK2PluginStatus(config),
      needsRestart: false
    };
  } finally {
    k2InstallRunning = false;
    if (fs.existsSync(tempZip)) {
      try {
        fs.unlinkSync(tempZip);
      } catch {
        // ignore temp cleanup errors
      }
    }
  }
}

export function importK2FromZip(
  config: ComfyConfig,
  zipPath: string,
  onProgress?: (p: K2PluginInstallProgress) => void
): K2PluginInstallResult {
  const preStatus = getK2PluginStatus(config);
  if (!preStatus.hasComfyDir) {
    return {
      ok: false,
      message: '未配置有效的 ComfyUI 主目录，请先在「设置」中确认 ComfyUI 路径',
      status: preStatus,
      needsRestart: false
    };
  }
  if (!zipPath || !fs.existsSync(zipPath)) {
    return {
      ok: false,
      message: '所选 ZIP 文件不存在',
      status: preStatus,
      needsRestart: false
    };
  }

  try {
    onProgress?.({
      stage: 'extracting',
      percent: 60,
      message: `正在导入 ${path.basename(zipPath)}...`
    });
    const { extractedFiles } = extractZipSafely(zipPath, preStatus.installDir, onProgress);
    clearObjectInfoCache();
    clearK2EditorialCache();
    const nextStatus = getK2PluginStatus(config);
    writeK2LocalMeta(preStatus.installDir, { version: nextStatus.version });

    onProgress?.({
      stage: 'done',
      percent: 100,
      message: `本地导入完成（${nextStatus.version || '已安装'}，共 ${extractedFiles} 个文件），请重启 ComfyUI 引擎`
    });

    return {
      ok: true,
      message: `已导入 Comfyui-K2-Editorial (${nextStatus.version || '已就绪'})，请重启 ComfyUI 引擎生效`,
      status: nextStatus,
      needsRestart: true
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    onProgress?.({
      stage: 'error',
      percent: 0,
      message: `ZIP 导入失败: ${msg}`
    });
    return {
      ok: false,
      message: `ZIP 导入失败: ${msg}`,
      status: getK2PluginStatus(config),
      needsRestart: false
    };
  }
}
