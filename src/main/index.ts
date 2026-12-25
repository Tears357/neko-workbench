// 猫猫工作台 · Tears357 · 仅限非商业使用，分发及修改条件见项目根目录 LICENSE。
import { diagnoseEnv } from './envDiagnostics';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  net,
  protocol,
  screen,
  session,
  shell,
  Tray
} from 'electron';
import { execFileSync } from 'node:child_process';
import { getDanbooruDbStatus, searchDanbooruDb, rollDanbooruGacha } from './danbooruDbService';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import type WebSocket from 'ws';
import {
  buildComfyViewUrl,
  clearObjectInfoCache,
  clearPendingQueue,
  connectWebSocket,
  deleteQueueItems,
  getHistory,
  getObjectInfo,
  getQueue,
  getSystemStats,
  queuePrompt as submitComfyPrompt,
  uploadImage
} from '../core/comfyClient';
import {
  buildInterrogateApiPrompt,
  detectLocalInterrogators,
  parseInterrogatorHistoryOutput,
  runVisionApiInterrogate
} from '../core/localInterrogator';
import {
  buildModelSearchLinks,
  queryOnlineModelLinks
} from '../core/modelLookup';
import {
  type ApiPrompt,
  COMPILER_LOWERED_NODE_TYPES,
  applyOverridesToLiteGraph,
  compileLiteGraphToApiPrompt,
  detectWorkflowBaseModel,
  extractComboOptionsFromSpec,
  extractEditableControls,
  extractWorkflowModelDeps,
  extractWorkflowNodeTypes,
  flattenSubgraphs,
  matchModelFilename,
  sanitizeWorkflowForPublic
} from '../core/workflowCompiler';
import type {
  AgentClientId,
  BatchCharacterJobInput,
  ComfyConfig,
  ComfyLiveObjectInfo,
  ComfyQueueJobSummary,
  ComfyQueueSnapshot,
  CustomRecipe,
  GenerationEvent,
  HubModelCard,
  HubModelFileOption,
  HubSearchParams,
  InterrogateMode,
  InterrogateResult,
  LoraRecipe,
  McpUiCommand,
  ModelCategory,
  ModelHubConfig,
  OnlineRecipeHallEntry,
  OutputImageRef,
  PreparedCommunityWorkflow,
  PresetCoverMap,
  ThemeTone,
  VaultRarity,
  CollectionVaultData,
  WorkflowCategory,
  WorkflowDepCheckItem,
  WorkflowNodeCheckResult,
  WorkflowOverrides
} from '../shared/types';
import { loadPrivateAddon } from './addonLoader';
import { disposeUnifiedLibraryWorker, getUnifiedLibraryStatus, getUnifiedLibraryCategories, queryUnifiedLibrary, randomUnifiedLibrary } from './unifiedLibraryService';
import {
  cancelAppUpdate,
  checkAppUpdate,
  downloadAndLaunchAppUpdate,
  getAppUpdateLiveState,
  getCurrentAppVersion,
  normalizeRepoSlug
} from './appUpdater';
import { listBuiltinPresets } from './builtinPresetStore';
import {
  loadCollectionVault,
  saveCollectionVault,
  toggleVaultArtwork,
  toggleVaultCharacter,
  toggleVaultFeaturedLora,
  updateVaultArtwork
} from './collectionVaultStore';
import { bindCharacterLora } from '../shared/types';
import { listTelaLoras, TelaManager } from './telaManager';
import { installTela, recommendedBuild } from './telaInstaller';
import { ComfyManager } from './comfyManager';
import { detectComfyDesktop, loadConfig, saveConfig } from './configStore';
import { ModelHubService, resolveModelDestDir } from './modelHubService';
import {
  readGalleryMetadata,
  readImageAsDataUrl,
  scanGallery
} from './galleryScanner';
import {
  detectAgentClients,
  installAgentClient,
  uninstallAgentClient
} from './mcpClientInstaller';
import {
  buildK2Prompt,
  getK2Catalog,
  getK2CharOutfits,
  queryK2Chars,
  resolveK2ThumbPath
} from './k2EditorialService';
import { type ActiveWorkflowSnapshot, WorkbenchMcpServer } from './mcpServer';
import { scanModels } from './modelScanner';
import {
  checkK2GitHubUpdate,
  getK2PluginStatus,
  importK2FromZip,
  installK2FromGitHub
} from './pluginInstaller';
import { civitaiCatalogService } from './civitaiCatalogService';
import { listPresetCovers, resolveSidecarCover, setPresetCover } from './presetCoverStore';
import {
  approveHallSubmission,
  checkHallAdminPermission,
  deleteHallRecipe,
  fetchHallWorkflowJson,
  fetchOnlineRecipeHall,
  fetchPendingHallSubmissions,
  installHallRecipe,
  likeHallRecipe,
  rejectHallSubmission,
  setHallRecipePreview,
  submitHallRecipe
} from './recipeHallService';
import {
  autoGroupBracketRecipes,
  buildShareableRecipeJson,
  deleteCustomRecipe,
  deleteRecipeGroup,
  importRecipesFromFiles,
  listCustomRecipes,
  listRecipeGroups,
  renameRecipeGroup,
  reorderCustomRecipes,
  saveCustomRecipe,
  saveRecipeGroups,
  addRecipePreviewImage, removeRecipePreviewImage, setRecipePrimaryPreview, setRecipePreviewImage
} from './recipeStore';
import { listSplashVideos, resolveSplashVideoPath } from './splashStore';
import { TelemetryMonitor } from './telemetry';
import {
  deleteUserPreset,
  listRecentImported,
  listUserPresets,
  saveRecentImported,
  saveUserPreset,
  type RecentImportedWorkflowDiskItem
} from './userPresetStore';
import {
  deleteUserPrompt,
  exportUserPromptsJson,
  importUserPromptsFromFiles,
  listUserPrompts,
  saveUserPrompt
} from './userPromptStore';

// Zero-VRAM shell: disable Chromium GPU compositing so 8GB GPUs keep full VRAM for ComfyUI.
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'neko-media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
  }
]);

let mainWindow: BrowserWindow | null = null;
let mascotWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let currentConfig: ComfyConfig = loadConfig();

if (process.env.NEKO_SMOKE_TEST !== '1' && process.env.NEKO_ALLOW_MULTI !== '1') {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    process.exit(0);
  }
  app.on('second-instance', () => {
    showOrCreateMainWindow();
  });
}

const telemetry = new TelemetryMonitor();
let activeWs: WebSocket | null = null;
let activeWsPort: number | null = null;
const wsClientId = crypto.randomUUID();
let activeRunStartMs = 0;
let activeRunPeakVram = 0;
let activePromptId: string | null = null;
let lastCompletedPromptId: string | null = null;
let activePromptOutputsEmitted = false;
let reconcileTimer: NodeJS.Timeout | null = null;
let reconcileInFlight = false;
let activeNodeTitles: Record<string, string> = {};
let activeUiSnapshot: ActiveWorkflowSnapshot | null = null;
const wsEventListeners = new Set<(ev: GenerationEvent) => void>();

function resolveModelAlias(
  rawFilename: string,
  aliases?: Record<string, string>
): string | null {
  if (!rawFilename || !aliases) return null;
  const norm = rawFilename.replace(/\\/g, '/').trim();
  const base = path.posix.basename(norm);
  const lowNorm = norm.toLowerCase();
  const lowBase = base.toLowerCase();
  for (const [k, v] of Object.entries(aliases)) {
    const kn = k.replace(/\\/g, '/').trim().toLowerCase();
    const kb = path.posix.basename(kn);
    if (kn === lowNorm || kn === lowBase || kb === lowBase) {
      return v;
    }
  }
  return null;
}

const MODEL_INPUT_KEYS = new Set([
  'unet_name',
  'ckpt_name',
  'clip_name',
  'clip_name1',
  'clip_name2',
  'vae_name',
  'lora_name',
  'model_name',
  'control_lora_name',
  'control_net_name'
]);

function applyModelAliasesToApiPrompt(
  apiPrompt: ApiPrompt,
  objectInfo: Record<string, any> | null,
  aliases?: Record<string, string>
): void {
  if (!aliases || Object.keys(aliases).length === 0) return;
  for (const node of Object.values(apiPrompt)) {
    if (!node || typeof node !== 'object' || !node.inputs) continue;
    for (const [k, v] of Object.entries(node.inputs)) {
      if (typeof v === 'string' && MODEL_INPUT_KEYS.has(k)) {
        const mapped = resolveModelAlias(v, aliases);
        if (mapped) {
          const input = objectInfo?.[node.class_type]?.input;
          const options = extractComboOptionsFromSpec(input?.required?.[k] ?? input?.optional?.[k]) || [];
          const normalize = (s: string) => s.replace(/\\/g, '/').toLowerCase();
          const key = normalize(mapped);
          node.inputs[k] = options.find((s) => typeof s === 'string' && normalize(s) === key)
            ?? matchModelFilename(mapped, options).matched ?? mapped;
        }
      }
    }
  }
}

function summarizeQueueEntry(entry: any, state: 'running' | 'pending'): ComfyQueueJobSummary {
  const num = Number(entry?.[0] ?? 0);
  const promptId = String(entry?.[1] || '');
  const graph = entry?.[2] && typeof entry[2] === 'object' ? entry[2] : {};
  let label = `任务 #${num}`;
  for (const node of Object.values<any>(graph)) {
    if (!node || typeof node !== 'object') continue;
    if (node.class_type === 'K2EditorialBuilder' && node.inputs) {
      const ch = String(node.inputs['角色'] || '').trim();
      const mt = String(node.inputs['母题'] || '').trim();
      if (ch || mt) {
        label = `K2 · ${ch || '原创'}${mt ? ` (${mt})` : ''}`;
        break;
      }
    }
    if (node.class_type === 'SaveImage' && node.inputs?.filename_prefix) {
      label = String(node.inputs.filename_prefix);
    }
  }
  return { promptId, number: num, state, label };
}

function emitGenerationEvent(ev: GenerationEvent): void {
  for (const listener of wsEventListeners) {
    try {
      listener(ev);
    } catch {
      // ignore listener error
    }
  }
  sendToRenderer('generation:event', ev);
  sendToMascot('generation:event', ev);
}

function stopReconcileTimer(): void {
  if (reconcileTimer) {
    clearInterval(reconcileTimer);
    reconcileTimer = null;
  }
}

function completeActivePrompt(pid?: string, elapsedSec?: number, peakVramMiB?: number): void {
  if (pid && pid === lastCompletedPromptId) {
    return;
  }
  if (pid) {
    lastCompletedPromptId = pid;
  }
  const finalElapsed =
    elapsedSec ??
    (activeRunStartMs > 0 ? Number(((Date.now() - activeRunStartMs) / 1000).toFixed(1)) : undefined);
  const finalPeak =
    peakVramMiB ?? (activeRunStartMs > 0 ? activeRunPeakVram : undefined);
  activeRunStartMs = 0;
  activePromptId = null;
  activePromptOutputsEmitted = false;
  stopReconcileTimer();
  emitGenerationEvent({
    type: 'completed',
    promptId: pid,
    elapsedSec: finalElapsed,
    peakVramMiB: finalPeak
  });
}

function failActivePrompt(pid: string | undefined, errorMsg: string, interrupted = false): void {
  if (pid) {
    lastCompletedPromptId = pid;
  }
  activeRunStartMs = 0;
  activePromptId = null;
  activePromptOutputsEmitted = false;
  stopReconcileTimer();
  emitGenerationEvent({
    type: 'error',
    promptId: pid,
    error: errorMsg,
    interrupted
  });
}

function engineModels(info: Record<string, any> | null) {
  const unetNames = Array.from(
    new Set([
      ...(extractComboOptionsFromSpec(info?.UNETLoader?.input?.required?.unet_name) || []),
      ...(extractComboOptionsFromSpec(info?.UnetLoaderGGUF?.input?.required?.unet_name) || []),
      ...(extractComboOptionsFromSpec(info?.UNETLoaderGGUF?.input?.required?.unet_name) || []),
      ...(extractComboOptionsFromSpec(info?.DiffusionModelLoader?.input?.required?.model_name) ||
        [])
    ])
  );
  const loraNames = Array.from(new Set([
    ...(extractComboOptionsFromSpec(info?.LoraLoader?.input?.required?.lora_name) || []),
    ...(extractComboOptionsFromSpec(info?.LoraLoaderModelOnly?.input?.required?.lora_name) || [])
  ]));
  return { unetNames, loraNames };
}

const archivedPaths = new Map<string, string>();
const copiedVersions = new Map<string, string>();
const outputMedia = /\.(png|jpe?g|webp|gif|bmp|avif|mp4|webm|mov|mkv|avi)$/i;

function insideDirectory(root: string, file: string) {
  const rel = path.relative(root, file);
  return !!rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}

function archiveGeneratedOutput(img: OutputImageRef) {
  const { outputDir, customExportDir: dir, customExportMode: mode } = currentConfig;
  if (img.type !== 'output' || !outputDir || !dir || (mode !== 'move' && mode !== 'copy') ||
      !path.relative(outputDir, dir) || !outputMedia.test(img.filename)) return;
  const src = path.resolve(outputDir, img.subfolder || '', img.filename);
  const target = path.resolve(dir, img.subfolder || '', img.filename);
  if (!insideDirectory(outputDir, src) || !insideDirectory(dir, target)) return;
  const useArchive = (dest: string) => {
    img.fullPath = dest;
    img.url = 'neko-media://file/?path=' + encodeURIComponent(dest);
  };
  try {
    const previous = archivedPaths.get(src);
    if (!fs.existsSync(src)) {
      if (previous && fs.existsSync(previous)) useArchive(previous);
      return;
    }
    const stat = fs.lstatSync(src);
    if (!stat.isFile() || !stat.size ||
        !insideDirectory(fs.realpathSync(outputDir), fs.realpathSync(src))) return;
    const version = [stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(':');
    if (previous && copiedVersions.get(src) === version && fs.existsSync(previous)) return;

    fs.mkdirSync(dir, { recursive: true });
    const root = fs.realpathSync(dir);
    if (!path.relative(root, fs.realpathSync(outputDir))) return;
    const parsed = path.parse(target);
    fs.mkdirSync(parsed.dir, { recursive: true });
    if (!insideDirectory(root, path.join(fs.realpathSync(parsed.dir), parsed.base))) return;
    let dest = target;
    for (let i = 1; fs.existsSync(dest); i++) {
      dest = path.join(parsed.dir, parsed.name + '_' + i + parsed.ext);
    }
    fs.copyFileSync(src, dest, fs.constants.COPYFILE_EXCL);
    const after = fs.statSync(src);
    if (!fs.existsSync(dest) || fs.statSync(dest).size !== stat.size ||
        after.size !== stat.size || after.mtimeMs !== stat.mtimeMs || after.ino !== stat.ino) {
      throw new Error('文件校验失败，已保留原件');
    }
    archivedPaths.delete(src);
    archivedPaths.set(src, dest);
    copiedVersions.set(src, version);
    if (archivedPaths.size > 1024) {
      const oldest = archivedPaths.keys().next().value!;
      archivedPaths.delete(oldest);
      copiedVersions.delete(oldest);
    }
    if (mode === 'move') {
      fs.unlinkSync(src);
      useArchive(dest);
    }
  } catch (err) {
    console.warn('成品归档失败，已保留原件', err);
  }
}

function extractOutputsFromHistoryEntry(port: number, entry: any): OutputImageRef[] {
  const results: OutputImageRef[] = [];
  const outputsObj = entry?.outputs;
  if (!outputsObj || typeof outputsObj !== 'object') return results;

  for (const nodeOut of Object.values<any>(outputsObj)) {
    if (!nodeOut || typeof nodeOut !== 'object') continue;
    const rawList = [
      ...(Array.isArray(nodeOut.images) ? nodeOut.images : []),
      ...(Array.isArray(nodeOut.gifs) ? nodeOut.gifs : []),
      ...(Array.isArray(nodeOut.videos) ? nodeOut.videos : [])
    ];
    for (const img of rawList) {
      if (!img || !img.filename) continue;
      const filename = String(img.filename);
      const subfolder = String(img.subfolder ?? '');
      const type = String(img.type ?? 'output');
      let fullPath: string | undefined;
      if (type === 'output' && currentConfig.outputDir) {
        const candidatePath = path.join(currentConfig.outputDir, subfolder, filename);
        if (fs.existsSync(candidatePath)) {
          fullPath = candidatePath;
        }
      }
      results.push({
        filename,
        subfolder,
        type,
        url: buildComfyViewUrl(port, filename, subfolder, type),
        fullPath
      });
    }
  }
  return results;
}

async function reconcileActivePrompt(): Promise<void> {
  const pid = activePromptId;
  if (!pid || reconcileInFlight) return;
  reconcileInFlight = true;
  try {
    const st = comfyManager.getStatus();
    if (st.state !== 'running' && st.state !== 'attached') {
      failActivePrompt(pid, 'ComfyUI 已断开连接，任务状态已重置', true);
      return;
    }

    const [qRes, histRes] = await Promise.all([
      getQueue(st.port).catch(() => null),
      getHistory(st.port, pid).catch(() => null)
    ]);

    if (activePromptId !== pid) return;

    const entry = histRes?.[pid];
    if (entry) {
      const outputs = extractOutputsFromHistoryEntry(st.port, entry);
      outputs.forEach(archiveGeneratedOutput);
      if (outputs.length > 0 && !activePromptOutputsEmitted) {
        activePromptOutputsEmitted = true;
        emitGenerationEvent({
          type: 'executed',
          promptId: pid,
          images: outputs
        });
      }
      if (entry.status?.status_str === 'error') {
        let detailMsg = 'ComfyUI 执行报错';
        const msgs = Array.isArray(entry.status?.messages) ? entry.status.messages : [];
        const errItem = msgs.find(
          (m: unknown) => Array.isArray(m) && m[0] === 'execution_error' && m[1]
        );
        if (errItem && typeof errItem[1] === 'object') {
          const d = errItem[1] as Record<string, unknown>;
          const nodeTag =
            d.node_type || d.node_id
              ? `[节点 #${d.node_id ?? '?'} ${d.node_type ?? ''}`.trim() + '] '
              : '';
          const excType = d.exception_type ? `${String(d.exception_type)}: ` : '';
          const excMsg = String(d.exception_message || detailMsg).trim();
          detailMsg = `${nodeTag}${excType}${excMsg}`;
        }
        failActivePrompt(pid, detailMsg);
        return;
      }
      if (entry.status?.completed || entry.status?.status_str === 'success' || outputs.length > 0) {
        completeActivePrompt(pid);
        return;
      }
    }

    if (qRes) {
      const extractIds = (rows: any[]) =>
        rows.map((r) => (Array.isArray(r) && typeof r[1] === 'string' ? r[1] : '')).filter(Boolean);
      const inRunning = extractIds(qRes.queue_running).includes(pid);
      const inPending = extractIds(qRes.queue_pending).includes(pid);
      if (!inRunning && !inPending && activeRunStartMs > 0 && Date.now() - activeRunStartMs > 2500) {
        if (activePromptOutputsEmitted) {
          completeActivePrompt(pid);
        } else {
          failActivePrompt(pid, '当前任务已结束或已从队列移除', true);
        }
      }
    }
  } finally {
    reconcileInFlight = false;
  }
}

function startReconcileTimer(): void {
  stopReconcileTimer();
  reconcileTimer = setInterval(() => {
    void reconcileActivePrompt();
  }, 2500);
}

const modelHubService = new ModelHubService({
  getConfig: () => currentConfig,
  onTaskUpdate: (task) => sendToRenderer('models:downloadProgress', task),
  onDownloadComplete: () => {
    const port = comfyManager.getStatus().port;
    if (port) clearObjectInfoCache(port);
  }
});

async function runInterrogateTask(payload: {
  imagePath: string;
  backendId?: string;
  mode: InterrogateMode;
  modelName?: string;
}): Promise<InterrogateResult> {
  if (!payload.imagePath || !fs.existsSync(payload.imagePath)) {
    throw new Error('请选择有效的图片文件');
  }

  if (payload.backendId === 'vision_api') {
    const vCfg = currentConfig.visionApi;
    if (!vCfg || !vCfg.enabled || !vCfg.baseUrl || !vCfg.apiKey) {
      throw new Error('请先在“设置”中开启并填写 Vision API 配置');
    }
    return runVisionApiInterrogate(payload.imagePath, payload.mode, vCfg);
  }

  const st = comfyManager.getStatus();
  if (st.state !== 'running' && st.state !== 'attached') {
    if (currentConfig.visionApi?.enabled && currentConfig.visionApi.baseUrl && currentConfig.visionApi.apiKey) {
      return runVisionApiInterrogate(payload.imagePath, payload.mode, currentConfig.visionApi);
    }
    throw new Error('ComfyUI 未运行，请先启动或探测本机 ComfyUI 引擎');
  }

  const objectInfo = await getObjectInfo(st.port);
  const backends = detectLocalInterrogators(objectInfo);
  const backend = (payload.backendId ? backends.find((b) => b.id === payload.backendId) : undefined) || backends[0];
  if (!backend) {
    throw new Error('当前 ComfyUI 未检测到可用的反推节点（如 QwenVL / PixAITaggerPlus / WD14）');
  }

  const started = Date.now();
  const uploaded = await uploadImage(st.port, payload.imagePath);
  const apiPrompt = buildInterrogateApiPrompt(
    backend,
    uploaded.name,
    payload.mode,
    objectInfo,
    payload.modelName
  );
  applyModelAliasesToApiPrompt(apiPrompt, objectInfo, currentConfig.modelAliases);
  const queued = await queuePrompt(st.port, apiPrompt, `neko-interrogate-${Date.now()}`);
  const promptId = queued.prompt_id;

  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 600));
    try {
      const hist = await getHistory(st.port, promptId);
      const entry = hist?.[promptId];
      if (entry && (entry.status?.completed || (entry.outputs && Object.keys(entry.outputs).length > 0))) {
        const elapsedSec = Number(((Date.now() - started) / 1000).toFixed(1));
        return parseInterrogatorHistoryOutput(entry, backend, payload.mode, null, elapsedSec);
      }
      if (entry?.status?.status_str === 'error') {
        throw new Error('本机反推节点执行失败，请在 ComfyUI 日志中查看详细信息');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('本机反推节点执行失败')) {
        throw err;
      }
    }
  }

  throw new Error('本机反推超时（180s），请检查模型是否正在首次下载或显存不足');
}

function getEffectiveMcpPort(cfg: ComfyConfig): number {
  const envPort = Number(process.env.NEKO_MCP_PORT || '0');
  if (envPort >= 1024 && envPort <= 65535) return Math.floor(envPort);
  const cfgPort = Number(cfg.mcpServer?.port || 18188);
  return cfgPort >= 1024 && cfgPort <= 65535 ? Math.floor(cfgPort) : 18188;
}

const telaManager = new TelaManager(() => currentConfig, async () => {
  const st = comfyManager.getStatus();
  if (st.state === 'running' || st.state === 'attached') {
    const q = await getQueue(st.port);
    if (q.queue_running.length || q.queue_pending.length) throw Error('ComfyUI 队列尚未清空');
    if (!(await comfyManager.freeVram()).ok) throw Error('ComfyUI 显存释放失败');
  } else await comfyManager.freeVram().catch(() => {});
}, message => sendToRenderer('tela:progress',message));

const queuePrompt: typeof submitComfyPrompt = (...args) => telaManager.withComfy(() => submitComfyPrompt(...args));

const mcpServer = new WorkbenchMcpServer({
  telaManager,
  getConfig: () => currentConfig,
  getAddon: () => loadPrivateAddon(currentConfig.privateAddonDir),
  getComfyManager: () => comfyManager,
  getTelemetry: () => telemetry.getLatest(),
  getActiveSnapshot: () => activeUiSnapshot,
  getClientId: () => wsClientId,
  ensureWebSocket: (port) => ensureWebSocket(port),
  onPromptQueued: (promptId: string, nodeTitles: Record<string, string>) => {
    activeNodeTitles = nodeTitles;
    activeRunStartMs = Date.now();
    activeRunPeakVram = telemetry.getLatest().vramUsedMiB;
    activePromptId = promptId;
    activePromptOutputsEmitted = false;
    if (lastCompletedPromptId === promptId) {
      lastCompletedPromptId = null;
    }
    startReconcileTimer();
  },
  subscribeGenerationEvents: (listener: (ev: GenerationEvent) => void) => {
    wsEventListeners.add(listener);
    return () => {
      wsEventListeners.delete(listener);
    };
  },
  runInterrogate: runInterrogateTask,
  sendUiCommand: (cmd: McpUiCommand) => {
    showOrCreateMainWindow();
    sendToRenderer('mcp:uiCommand', cmd);
  },
  getStdioCommandInfo: (port: number): { command: string; args: string[]; env: Record<string, string> } => {
    if (app.isPackaged) {
      return {
        command: process.execPath,
        args: [path.join(process.resourcesPath, 'mcp-stdio.cjs')],
        env: { ELECTRON_RUN_AS_NODE: '1', NEKO_MCP_PORT: String(port) }
      };
    }
    return {
      command: 'node',
      args: [path.resolve(__dirname, 'mcp-stdio.cjs')],
      env: { NEKO_MCP_PORT: String(port) }
    };
  }
});

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function sendToMascot(channel: string, payload: unknown): void {
  if (mascotWindow && !mascotWindow.isDestroyed()) {
    mascotWindow.webContents.send(channel, payload);
  }
}

const comfyManager = new ComfyManager(
  (status) => {
    sendToRenderer('comfy:status', status);
    sendToMascot('comfy:status', status);
    if ((status.state === 'running' || status.state === 'attached') && activeWsPort !== status.port) {
      ensureWebSocket(status.port);
    }
    if ((status.state === 'stopped' || status.state === 'error') && activePromptId) {
      failActivePrompt(activePromptId, 'ComfyUI 引擎已停止', true);
    }
  },
  (log) => {
    sendToRenderer('comfy:log', log);
  }
);

function ensureWebSocket(port: number): void {
  if (activeWs && activeWsPort === port) return;
  if (activeWs) {
    try {
      activeWs.close();
    } catch {
      // ignore
    }
    activeWs = null;
  }

  activeWsPort = port;
  activeWs = connectWebSocket(
    port,
    wsClientId,
    (event: GenerationEvent) => {
      const currentVram = telemetry.getLatest().vramUsedMiB;
      if (activeRunStartMs > 0 && currentVram > activeRunPeakVram) {
        activeRunPeakVram = currentVram;
      }

      if (event.nodeId && activeNodeTitles[event.nodeId]) {
        event.nodeTitle = activeNodeTitles[event.nodeId];
      }

      if (event.type === 'status') {
        const rem = Number(event.value ?? 0);
        comfyManager.setQueueRemaining(rem);
        if (rem === 0 && activePromptId) {
          void reconcileActivePrompt();
        }
      }

      if (event.type === 'executed' && event.images && event.images.length > 0) {
        activePromptOutputsEmitted = true;
        if (currentConfig.outputDir) {
          for (const img of event.images) {
            if (!img.fullPath && img.type === 'output' && img.filename) {
              const candidatePath = path.join(currentConfig.outputDir, img.subfolder || '', img.filename);
              if (fs.existsSync(candidatePath)) {
                img.fullPath = candidatePath;
              }
            }
            archiveGeneratedOutput(img);
          }
        }
      }

      const isCompletion =
        (event.type === 'executing' && event.nodeId === null) || event.type === 'completed';
      if (isCompletion) {
        const pid = event.promptId || activePromptId || undefined;
        completeActivePrompt(pid);
        return;
      }

      if (event.type === 'error') {
        const pid = event.promptId || activePromptId || undefined;
        failActivePrompt(pid, event.error || 'ComfyUI 执行报错', event.error === '当前任务已中断');
        return;
      }

      emitGenerationEvent(event);
    },
    () => {
      activeWs = null;
      activeWsPort = null;
      if (activePromptId) {
        void reconcileActivePrompt();
      }
    }
  );
}

function resolveAppIconPath(filename: 'icon.png' | 'tray-icon.png'): string {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, filename), path.resolve(__dirname, '../build', filename)]
    : [path.resolve(__dirname, '../build', filename), path.resolve(process.cwd(), 'build', filename)];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return '';
}

function createTrayIcon(): Electron.NativeImage {
  const iconFile = resolveAppIconPath('tray-icon.png') || resolveAppIconPath('icon.png');
  if (iconFile) {
    const img = nativeImage.createFromPath(iconFile);
    if (!img.isEmpty()) {
      return img.resize({ width: 32, height: 32, quality: 'best' });
    }
  }

  // Fallback 16x16 RGBA raw buffer if asset file is unavailable
  const width = 16;
  const height = 16;
  const buf = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const dx = x - 7.5;
      const dy = y - 7.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= 6.8) {
        const t = x / (width - 1);
        const r = Math.round(16 + t * (168 - 16));
        const g = Math.round(229 + t * (85 - 229));
        const b = Math.round(255 + t * (247 - 255));
        buf[idx] = b;
        buf[idx + 1] = g;
        buf[idx + 2] = r;
        buf[idx + 3] = 255;
      } else {
        buf[idx + 3] = 0;
      }
    }
  }
  return nativeImage.createFromBitmap(buf, { width, height });
}

function createTray(): void {
  if (tray) return;
  tray = new Tray(createTrayIcon());
  tray.setToolTip('猫猫工作台');

  const menu = Menu.buildFromTemplate([
    {
      label: '显示工作台窗口',
      click: () => {
        showOrCreateMainWindow();
      }
    },
    {
      label: '打开 / 切换桌面猫猫挂件',
      click: () => {
        if (mascotWindow && !mascotWindow.isDestroyed()) {
          mascotWindow.close();
        } else {
          openOrFocusMascotWindow();
        }
      }
    },
    {
      label: '释放显存 (/free)',
      click: () => {
        void comfyManager.freeVram();
      }
    },
    {
      label: '浏览器打开 ComfyUI 原生画布',
      click: () => {
        const st = comfyManager.getStatus();
        void shell.openExternal(st.baseUrl);
      }
    },
    { type: 'separator' },
    {
      label: '退出工作台',
      click: async () => {
        isQuitting = true;
        await comfyManager.stop();
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(menu);
  tray.on('double-click', () => {
    showOrCreateMainWindow();
  });
}

function resolveWindowsDesktopWallpaper(): { filePath: string; title: string } | null {
  const allowed = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.avif']);
  try {
    const out = execFileSync(
      'reg.exe',
      ['query', 'HKCU\\Control Panel\\Desktop', '/v', 'WallPaper'],
      { encoding: 'utf8', windowsHide: true, timeout: 2000 }
    );
    const match = /WallPaper\s+REG_SZ\s+(.+)/i.exec(out);
    const candidate = match ? match[1].trim() : '';
    if (candidate && allowed.has(path.extname(candidate).toLowerCase()) && fs.existsSync(candidate)) {
      return {
        filePath: candidate,
        title: `本机桌面壁纸 (${path.basename(candidate)})`
      };
    }
  } catch {
    // fallback to TranscodedWallpaper
  }

  try {
    const transcoded = path.join(
      process.env.APPDATA || '',
      'Microsoft',
      'Windows',
      'Themes',
      'TranscodedWallpaper'
    );
    if (transcoded && fs.existsSync(transcoded)) {
      const destPath = path.join(app.getPath('userData'), 'system-wallpaper.jpg');
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(transcoded, destPath);
      return {
        filePath: destPath,
        title: '本机桌面壁纸'
      };
    }
  } catch {
    // ignore fallback errors
  }

  return null;
}

function getTitleBarOverlayStyle(tone: ThemeTone): { color: string; symbolColor: string; height: number } {
  return tone === 'dark'
    ? { color: '#00000000', symbolColor: '#cbd5e1', height: 51 }
    : { color: '#00000000', symbolColor: '#3b3363', height: 51 };
}

function showOrCreateMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function openOrFocusMascotWindow(): void {
  if (mascotWindow && !mascotWindow.isDestroyed()) {
    mascotWindow.show();
    mascotWindow.focus();
    sendToRenderer('mascot:popoutChanged', true);
    return;
  }

  const tone = currentConfig.appearance?.themeTone === 'dark' ? 'dark' : 'light';
  const iconPath = resolveAppIconPath('icon.png');
  const workArea = screen.getPrimaryDisplay().workArea;
  const winWidth = 316;
  const winHeight = 220;
  const x = Math.max(workArea.x, workArea.x + workArea.width - winWidth - 20);
  const y = Math.max(workArea.y, workArea.y + workArea.height - winHeight - 20);

  mascotWindow = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    x,
    y,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    alwaysOnTop: true,
    skipTaskbar: false,
    backgroundColor: tone === 'dark' ? '#161426' : '#f8f2ff',
    title: '猫猫桌面挂件',
    icon: iconPath || undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  mascotWindow.setMenuBarVisibility(false);

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    const cleanBase = devUrl.replace(/#.*$/, '');
    void mascotWindow.loadURL(`${cleanBase}#mascot`);
  } else {
    void mascotWindow.loadFile(path.resolve(__dirname, '../dist-renderer/index.html'), {
      hash: 'mascot'
    });
  }

  mascotWindow.once('ready-to-show', () => {
    sendToRenderer('mascot:popoutChanged', true);
  });

  mascotWindow.on('closed', () => {
    mascotWindow = null;
    sendToRenderer('mascot:popoutChanged', false);
  });
}

function createMainWindow(): void {
  const tone = currentConfig.appearance?.themeTone === 'dark' ? 'dark' : 'light';
  const iconPath = resolveAppIconPath('icon.png');
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: tone === 'dark' ? '#0f101a' : '#e6e2fa',
    titleBarStyle: 'hidden',
    titleBarOverlay: getTitleBarOverlayStyle(tone),
    show: process.env.NEKO_SMOKE_TEST !== '1',
    title: '猫猫工作台',
    icon: iconPath || undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.setMenuBarVisibility(false);

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.resolve(__dirname, '../dist-renderer/index.html'));
  }

  mainWindow.on('close', (e) => {
    if (currentConfig.minimizeToTrayOnClose && !isQuitting && process.env.NEKO_SMOKE_TEST !== '1') {
      e.preventDefault();
      mainWindow?.hide();
    } else {
      isQuitting = true;
    }
  });

  mainWindow.on('closed', () => {
    telaManager.cancel();
    mainWindow = null;
  });

  if (process.env.NEKO_SMOKE_TEST === '1') {
    mainWindow.webContents.once('did-finish-load', () => {
      console.log('SMOKE_TEST_OK: did-finish-load');
      if (process.env.NEKO_SMOKE_KEEPALIVE !== '1') {
        isQuitting = true;
        setTimeout(() => {
          app.quit();
        }, 250);
      }
    });
  }
}

function registerIpc(): void {
  ipcMain.handle('config:get', () => currentConfig);

  ipcMain.handle('config:save', async (_e, next: ComfyConfig) => {
    const prevEnabled = currentConfig.mcpServer?.enabled !== false;
    const prevPort = getEffectiveMcpPort(currentConfig);
    currentConfig = saveConfig(next);
    void modelHubService.applyProxyConfig(currentConfig.modelHub).catch(() => {});
    const nextEnabled = currentConfig.mcpServer?.enabled !== false;
    const nextPort = getEffectiveMcpPort(currentConfig);
    if (prevEnabled !== nextEnabled || prevPort !== nextPort) {
      if (nextEnabled) {
        await mcpServer.start(nextPort);
      } else {
        await mcpServer.stop();
      }
    }
    return currentConfig;
  });

  ipcMain.handle('config:redetect', () => {
    const detected = detectComfyDesktop();
    currentConfig = saveConfig({
      ...currentConfig,
      ...detected
    });
    return currentConfig;
  });

  ipcMain.handle('dialog:pickDir', async (_e, title?: string) => {
    const res = await dialog.showOpenDialog({
      title: title || '选择模型根目录',
      properties: ['openDirectory']
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('dialog:pickExtraModelYaml', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择 extra_model_paths.yaml / extra_models_config.yaml',
      filters: [{ name: 'ComfyUI YAML Config', extensions: ['yaml', 'yml'] }],
      properties: ['openFile']
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('addon:get', () => loadPrivateAddon(currentConfig.privateAddonDir));

  ipcMain.handle('addon:pickDir', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择外部预设扩展包目录 (含 manifest.json)',
      properties: ['openDirectory']
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    currentConfig = saveConfig({
      ...currentConfig,
      privateAddonDir: res.filePaths[0]
    });
    return loadPrivateAddon(currentConfig.privateAddonDir);
  });

  ipcMain.handle('addon:clear', () => {
    currentConfig = saveConfig({
      ...currentConfig,
      privateAddonDir: ''
    });
    return loadPrivateAddon('');
  });

  ipcMain.handle('shell:openExternal', async (_e, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
      return true;
    }
    return false;
  });

  ipcMain.handle('models:lookupOnline', async (_e, filename: string) => {
    const matches = await queryOnlineModelLinks(filename);
    return {
      links: buildModelSearchLinks(filename),
      matches
    };
  });

  ipcMain.handle('tela:install', (_e, kind) => installTela(kind,modelHubService,currentConfig.modelHub?.githubMirrorPrefix));
  ipcMain.handle('tela:build', () => recommendedBuild());
  ipcMain.handle('tela:status', () => telaManager.status());
  ipcMain.handle('tela:listLoras', () => listTelaLoras(currentConfig));
  ipcMain.handle('tela:pickAudio', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择 Tela 外挂音频 / BGM',
      filters: [
        { name: 'Audio Files', extensions: ['wav', 'mp3', 'flac', 'm4a', 'ogg', 'aac', 'opus'] }
      ],
      properties: ['openFile']
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });
  ipcMain.handle('tela:pickVideo', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择待超分的本地视频',
      filters: [
        { name: 'Video Files', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi'] }
      ],
      properties: ['openFile']
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });
  ipcMain.handle('tela:generate', (_e, req, video) => telaManager.generate(req,video));
  ipcMain.handle('tela:muxAudio', (_e, req) => telaManager.muxAudio(req));
  ipcMain.handle('tela:cancel', () => telaManager.cancel());
  ipcMain.handle('tela:free', () => telaManager.freeVram());
  ipcMain.handle('system:diagnoseEnv', () => diagnoseEnv(currentConfig, comfyManager.getStatus()));
  ipcMain.handle('comfy:status', () => comfyManager.getStatus());
  ipcMain.handle('comfy:logs', () => comfyManager.getLogs());
  ipcMain.handle('comfy:clearLogs', () => {
    comfyManager.clearLogs();
    return true;
  });

  ipcMain.handle('comfy:start', async () => {
    const st = await comfyManager.start(currentConfig);
    if (st.state === 'running' || st.state === 'attached') {
      ensureWebSocket(st.port);
    }
    return st;
  });

  ipcMain.handle('comfy:stop', () => comfyManager.stop());

  ipcMain.handle('comfy:attach', async () => {
    const st = await comfyManager.attachIfRunning(currentConfig.preferredPort);
    if (st.state === 'running' || st.state === 'attached') {
      ensureWebSocket(st.port);
    }
    return st;
  });

  ipcMain.handle('comfy:free', () => comfyManager.freeVram());
  ipcMain.handle('comfy:interrupt', async () => {
    const ok = await comfyManager.interruptCurrent();
    const st = comfyManager.getStatus();
    if (!ok || (st.state !== 'running' && st.state !== 'attached')) {
      failActivePrompt(activePromptId || undefined, '当前任务已停止', true);
      return ok;
    }
    setTimeout(() => {
      void (async () => {
        try {
          const q = await getQueue(st.port);
          if (q.queue_running.length === 0 && q.queue_pending.length === 0) {
            failActivePrompt(activePromptId || undefined, '当前任务已停止', true);
          } else {
            await reconcileActivePrompt();
          }
        } catch {
          failActivePrompt(activePromptId || undefined, '当前任务已停止', true);
        }
      })();
    }, 350);
    return ok;
  });

  ipcMain.handle('comfy:openNative', () => {
    const st = comfyManager.getStatus();
    return shell.openExternal(st.baseUrl);
  });

  ipcMain.handle('telemetry:get', () => telemetry.getLatest());

  ipcMain.handle('workflow:loadFile', async (_e, filePath: string) => {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const st = comfyManager.getStatus();
    const objectInfo =
      st.state === 'running' || st.state === 'attached'
        ? await getObjectInfo(st.port).catch(() => null)
        : null;
    const controls = extractEditableControls(raw, objectInfo);
    return { filePath, raw, controls };
  });

  ipcMain.handle('workflow:pickFile', async () => {
    const res = await dialog.showOpenDialog({
      title: '导入 ComfyUI 工作流 (.json)',
      filters: [{ name: 'ComfyUI Workflow JSON', extensions: ['json'] }],
      properties: ['openFile']
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const st = comfyManager.getStatus();
    const objectInfo =
      st.state === 'running' || st.state === 'attached'
        ? await getObjectInfo(st.port).catch(() => null)
        : null;
    const controls = extractEditableControls(raw, objectInfo);
    return { filePath, raw, controls };
  });

  ipcMain.handle('workflow:pickFiles', async () => {
    const res = await dialog.showOpenDialog({
      title: '导入 ComfyUI 工作流 (.json，支持多选)',
      filters: [{ name: 'ComfyUI Workflow JSON', extensions: ['json'] }],
      properties: ['openFile', 'multiSelections']
    });
    if (res.canceled || res.filePaths.length === 0) return [];
    return res.filePaths;
  });

  ipcMain.handle('workflow:reparseControls', async (_e, rawWorkflow: unknown) => {
    const st = comfyManager.getStatus();
    const objectInfo =
      st.state === 'running' || st.state === 'attached'
        ? await getObjectInfo(st.port).catch(() => null)
        : null;
    return extractEditableControls(rawWorkflow, objectInfo);
  });

  ipcMain.handle('workflow:pickImage', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择参考图 / 动作底图',
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile']
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    const dataUrl = readImageAsDataUrl(filePath);
    return { filePath, filename: path.basename(filePath), dataUrl };
  });

  ipcMain.handle('workflow:uploadImage', async (_e, localFilePath: string) => {
    const st = comfyManager.getStatus();
    if (st.state !== 'running' && st.state !== 'attached') {
      throw new Error('ComfyUI is not running');
    }
    return uploadImage(st.port, localFilePath);
  });

  ipcMain.handle(
    'workflow:queue',
    async (
      _e,
      payload: { rawWorkflow: unknown; overrides: WorkflowOverrides; skipMissingLoras?: boolean }
    ) => {
      const st = comfyManager.getStatus();
      if (st.state !== 'running' && st.state !== 'attached') {
        throw new Error('ComfyUI 未运行，请先点击顶部“启动 ComfyUI”或“连接已有实例”。');
      }

      ensureWebSocket(st.port);
      const compileForObjectInfo = (info: Record<string, any> | null) => {
        const skipped: string[] = [];

        // Resolve LoRAs before compilation so missing-file pruning sees the local name.
        const aliases = currentConfig.modelAliases;
        const effective: WorkflowOverrides = { ...payload.overrides };
        if (aliases && Object.keys(aliases).length) {
          effective.loraPanels = { ...effective.loraPanels };
          for (const ctrl of extractEditableControls(payload.rawWorkflow, info)) {
            const id = ctrl.nodeId;
            if (ctrl.kind === 'lora_panel') {
              effective.loraPanels[id] = (effective.loraPanels[id] ?? ctrl.slots).map((slot) => ({
                ...slot, lora: resolveModelAlias(slot.lora, aliases) ?? slot.lora
              }));
            } else if (ctrl.kind === 'lora_single') {
              const mapped = resolveModelAlias(String(effective[id]?.lora_name ?? ctrl.loraName), aliases);
              if (mapped) effective[id] = { ...effective[id], lora_name: mapped };
            }
          }
        }
        const prompt = compileLiteGraphToApiPrompt(
          payload.rawWorkflow,
          info,
          effective,
          {
            skipMissingLoras: payload.skipMissingLoras !== false,
            skippedLorasOut: skipped
          }
        );
        applyModelAliasesToApiPrompt(prompt, info, aliases);
        activeNodeTitles = {};
        for (const [id, node] of Object.entries(prompt)) {
          activeNodeTitles[id] = node._meta?.title || node.class_type;
        }
        return { apiPrompt: prompt, skippedLoras: skipped };
      };

      const objectInfo = await getObjectInfo(st.port);
      let { apiPrompt, skippedLoras } = compileForObjectInfo(objectInfo);

      activeRunStartMs = Date.now();
      activeRunPeakVram = telemetry.getLatest().vramUsedMiB;
      activePromptOutputsEmitted = false;

      let queued: Awaited<ReturnType<typeof queuePrompt>>;
      try {
        queued = await queuePrompt(st.port, apiPrompt, wsClientId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/value_not_in_list|not in list/i.test(msg)) {
          throw err;
        }
        const freshObjectInfo = await getObjectInfo(st.port, true).catch(() => null);
        if (!freshObjectInfo) {
          throw err;
        }
        ({ apiPrompt, skippedLoras } = compileForObjectInfo(freshObjectInfo));
        queued = await queuePrompt(st.port, apiPrompt, wsClientId);
      }
      activePromptId = queued.prompt_id;
      if (lastCompletedPromptId === queued.prompt_id) {
        lastCompletedPromptId = null;
      }
      startReconcileTimer();
      return { ...queued, skippedLoras };
    }
  );

  ipcMain.handle('gallery:list', (_e, subfolder = '', source = 'output') => {
    const root = source === 'custom' ? currentConfig.customExportDir : currentConfig.outputDir;
    return scanGallery(root || '', subfolder, 90);
  });

  ipcMain.handle('gallery:readMeta', (_e, filePath: string) => {
    return readGalleryMetadata(filePath);
  });

  ipcMain.handle('gallery:readImageDataUrl', (_e, filePath: string) => {
    return readImageAsDataUrl(filePath);
  });

  ipcMain.handle(
    'files:saveTempMaskPng',
    async (_e, payload: { dataUrl: string; sourceName?: string }) => {
      if (!payload || typeof payload.dataUrl !== 'string' || !payload.dataUrl.startsWith('data:image/png;base64,')) {
        throw new Error('仅支持 PNG data URL');
      }
      const encoded = payload.dataUrl.slice('data:image/png;base64,'.length);
      const buffer = Buffer.from(encoded, 'base64');
      if (buffer.length > 40 * 1024 * 1024) throw new Error('遮罩图片超过 40 MiB 限制');
      const safeSource = String(payload.sourceName || 'mask')
        .replace(/\.png$/i, '')
        .replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, '_')
        .replace(/^\.+|\.+$/g, '')
        .slice(0, 80) || 'mask';
      const dir = path.join(app.getPath('userData'), 'temp-masks');
      await fs.promises.mkdir(dir, { recursive: true });
      const filename = `${safeSource}-${Date.now()}.png`;
      const filePath = path.join(dir, filename);
      await fs.promises.writeFile(filePath, buffer);
      return { filePath, filename, dataUrl: payload.dataUrl };
    }
  );

  ipcMain.handle('gallery:openFolder', async () => {
    const derived =
      currentConfig.outputDir ||
      (currentConfig.comfyUiDir ? path.join(currentConfig.comfyUiDir, 'output') : '');
    if (!derived) {
      return '未配置输出目录，请先在「设置」页配置 ComfyUI 目录或输出目录';
    }
    if (!fs.existsSync(derived)) {
      if (currentConfig.comfyUiDir && fs.existsSync(currentConfig.comfyUiDir)) {
        try {
          fs.mkdirSync(derived, { recursive: true });
        } catch (err) {
          return `无法创建输出目录 (${derived}): ${err instanceof Error ? err.message : String(err)}`;
        }
      } else {
        return `输出目录不存在: ${derived}`;
      }
    }
    return await shell.openPath(derived);
  });

  ipcMain.handle('gallery:revealFile', (_e, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
      return true;
    }
    return false;
  });

  ipcMain.handle(
    'gallery:deleteItem',
    async (_e, filePath: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const outputRoot =
          currentConfig.outputDir ||
          (currentConfig.comfyUiDir ? path.join(currentConfig.comfyUiDir, 'output') : '');
        if (!outputRoot) {
          return { ok: false, error: '未配置输出目录，无法校验文件位置' };
        }
        const resolvedRoot = path.resolve(outputRoot);
        const resolvedTarget = path.resolve(String(filePath || ''));
        if (
          !resolvedTarget.toLowerCase().startsWith((resolvedRoot + path.sep).toLowerCase())
        ) {
          return { ok: false, error: '安全限制：仅允许删除输出目录内的文件' };
        }
        if (!fs.existsSync(resolvedTarget)) {
          return { ok: false, error: '目标文件不存在或已被移除' };
        }
        await shell.trashItem(resolvedTarget);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : String(err)
        };
      }
    }
  );

  ipcMain.handle('window:setTitleBarTheme', (_e, tone: ThemeTone) => {
    const cleanTone: ThemeTone = tone === 'dark' ? 'dark' : 'light';
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setTitleBarOverlay(getTitleBarOverlayStyle(cleanTone));
      }
    } catch {
      // ignore on platforms without titleBarOverlay
    }
    sendToMascot('mascot:themeChanged', cleanTone);
    return true;
  });

  ipcMain.handle('mascot:open', () => {
    openOrFocusMascotWindow();
    return true;
  });

  ipcMain.handle('mascot:close', () => {
    if (mascotWindow && !mascotWindow.isDestroyed()) {
      mascotWindow.close();
    }
    return true;
  });

  ipcMain.handle('mascot:focusMain', () => {
    showOrCreateMainWindow();
    return true;
  });

  ipcMain.handle('mascot:getState', () => {
    const tone: ThemeTone = currentConfig.appearance?.themeTone === 'dark' ? 'dark' : 'light';
    return {
      comfyStatus: comfyManager.getStatus(),
      isGenerating: Boolean(activePromptId),
      telemetry: telemetry.getLatest(),
      themeTone: tone
    };
  });

  ipcMain.handle('workflow:pickVideo', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择源视频 (.mp4 / .webm)',
      filters: [{ name: 'Videos', extensions: ['mp4', 'webm', 'mov'] }],
      properties: ['openFile']
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    return { filePath, filename: path.basename(filePath) };
  });

  ipcMain.handle(
    'workflow:exportJson',
    async (
      _e,
      payload: { rawWorkflow: unknown; overrides: WorkflowOverrides; suggestedName?: string }
    ) => {
      const baked = applyOverridesToLiteGraph(payload.rawWorkflow, payload.overrides);
      const res = await dialog.showSaveDialog({
        title: '导出完整工作流 JSON',
        defaultPath: `${payload.suggestedName || 'workflow_export'}.json`,
        filters: [{ name: 'ComfyUI Workflow JSON', extensions: ['json'] }]
      });
      if (res.canceled || !res.filePath) return { canceled: true };
      fs.writeFileSync(res.filePath, JSON.stringify(baked, null, 2), 'utf8');
      return { canceled: false, filePath: res.filePath };
    }
  );

  ipcMain.handle(
    'workflow:exportSanitized',
    async (
      _e,
      payload: { rawWorkflow: unknown; overrides: WorkflowOverrides; suggestedName?: string }
    ) => {
      const baked = applyOverridesToLiteGraph(payload.rawWorkflow, payload.overrides);
      const addon = loadPrivateAddon(currentConfig.privateAddonDir);
      const privateLoraNames: string[] = [];
      for (const list of Object.values(addon.loraCatalogs)) {
        for (const item of list) {
          if (item.lora) privateLoraNames.push(item.lora);
        }
      }
      const { sanitizedWorkflow, report } = sanitizeWorkflowForPublic(baked, privateLoraNames);
      const res = await dialog.showSaveDialog({
        title: '脱敏导出公开版工作流 JSON',
        defaultPath: `${payload.suggestedName || 'public_workflow'}_public.json`,
        filters: [{ name: 'ComfyUI Workflow JSON', extensions: ['json'] }]
      });
      if (res.canceled || !res.filePath) return { canceled: true, report };

      fs.writeFileSync(res.filePath, JSON.stringify(sanitizedWorkflow, null, 2), 'utf8');
      const checklistPath = res.filePath.replace(/\.json$/i, '') + '_模型清单.md';
      fs.writeFileSync(checklistPath, report.modelChecklistMarkdown, 'utf8');
      return {
        canceled: false,
        filePath: res.filePath,
        checklistPath,
        report
      };
    }
  );

  ipcMain.handle(
    'workflow:prepareCommunityShare',
    async (
      _e,
      payload: { rawWorkflow: unknown; overrides?: WorkflowOverrides }
    ): Promise<PreparedCommunityWorkflow> => {
      const baked = payload.overrides
        ? applyOverridesToLiteGraph(payload.rawWorkflow, payload.overrides)
        : payload.rawWorkflow;
      const addon = loadPrivateAddon(currentConfig.privateAddonDir);
      const privateLoraNames: string[] = [];
      for (const list of Object.values(addon.loraCatalogs)) {
        for (const item of list) {
          if (item.lora) privateLoraNames.push(item.lora);
        }
      }
      const { sanitizedWorkflow, report } = sanitizeWorkflowForPublic(baked, privateLoraNames);
      const wfObj =
        sanitizedWorkflow && typeof sanitizedWorkflow === 'object' && !Array.isArray(sanitizedWorkflow)
          ? (sanitizedWorkflow as Record<string, unknown>)
          : {};
      const deps = extractWorkflowModelDeps(wfObj);
      const requiredModels = Array.from(
        new Set(deps.map((d) => String(d.filename || '').trim()).filter(Boolean))
      );
      const nodeCount = Array.isArray(wfObj.nodes)
        ? wfObj.nodes.length
        : Object.keys(wfObj).length;
      const detected = detectWorkflowBaseModel(wfObj, '', currentConfig.baseModelRules || []);
      const baseModel =
        detected.defaultModelFile ||
        (detected.baseModel && detected.baseModel !== '未分类' ? detected.baseModel : undefined);
      const controls = extractEditableControls(wfObj);
      const posControl = controls.find(
        (c): c is Extract<(typeof controls)[number], { kind: 'prompt' }> =>
          c.kind === 'prompt' && !c.isNegative && Boolean(c.text.trim())
      );
      const negControl = controls.find(
        (c): c is Extract<(typeof controls)[number], { kind: 'prompt' }> =>
          c.kind === 'prompt' && c.isNegative && Boolean(c.text.trim())
      );
      const nodeTypes = extractWorkflowNodeTypes(wfObj);
      let category: WorkflowCategory = 'txt2img';
      if (
        nodeTypes.some((t) => /video|vhs_videocombine|saveanimated|wan|ltx/i.test(t.nodeType)) ||
        controls.some((c) => c.kind === 'video')
      ) {
        category = 'video';
      } else if (detected.family === 'moss') {
        category = 'moss';
      } else if (controls.some((c) => c.kind === 'image')) {
        category = 'img2img';
      }

      return {
        sanitizedWorkflow: wfObj,
        report,
        requiredModels,
        nodeCount,
        baseModel,
        category,
        positivePrompt: posControl?.text,
        negativePrompt: negControl?.text
      };
    }
  );

  ipcMain.handle(
    'workflow:checkDeps',
    async (
      _e,
      rawWorkflow: unknown,
      overrides?: WorkflowOverrides
    ): Promise<WorkflowDepCheckItem[]> => {
      const deps = extractWorkflowModelDeps(rawWorkflow, overrides);
      if (deps.length === 0) return [];
      const scanned = scanModels(
        currentConfig.comfyUiDir,
        currentConfig.sharedModelsDir,
        currentConfig.extraModelDirs || [],
        currentConfig.baseModelRules || []
      );
      const allCandidateMap = new Map<string, string>();
      const allCandidates: string[] = [];
      const catCandidateMaps = new Map<ModelCategory, Map<string, string>>();
      const catCandidateLists = new Map<ModelCategory, string[]>();

      const pushCandidate = (category: ModelCategory | null, key: string, val: string) => {
        if (!key) return;
        if (!allCandidateMap.has(key)) {
          allCandidateMap.set(key, val);
          allCandidates.push(key);
        }
        if (category) {
          let cMap = catCandidateMaps.get(category);
          let cList = catCandidateLists.get(category);
          if (!cMap || !cList) {
            cMap = new Map<string, string>();
            cList = [];
            catCandidateMaps.set(category, cMap);
            catCandidateLists.set(category, cList);
          }
          if (!cMap.has(key)) {
            cMap.set(key, val);
            cList.push(key);
          }
        }
      };

      // Only real relative paths: synthetic basename entries would hide ambiguous candidates.
      for (const m of scanned.items) {
        const normRel = m.relativePath.replace(/\\/g, '/');
        pushCandidate(m.category, normRel, m.fullPath);
      }

      const st = comfyManager.getStatus();
      if (st.state === 'running' || st.state === 'attached') {
        const objectInfo = await getObjectInfo(st.port).catch(() => null);
        if (objectInfo && typeof objectInfo === 'object') {
          const MODEL_RE = /\.(safetensors|ckpt|pt|pth|bin|gguf|onnx|sft)$/i;
          for (const nodeDef of Object.values<any>(objectInfo)) {
            const required = nodeDef?.input?.required;
            const optional = nodeDef?.input?.optional;
            for (const bucket of [required, optional]) {
              if (!bucket || typeof bucket !== 'object') continue;
              for (const [inputKey, spec] of Object.entries<any>(bucket)) {
                if (!Array.isArray(spec)) continue;
                const list = Array.isArray(spec[0])
                  ? spec[0]
                  : spec[0] === 'COMBO' && Array.isArray(spec[1]?.options)
                    ? spec[1].options
                    : null;
                if (!list) continue;
                let inferredCat: ModelCategory | null = null;
                if (/lora/i.test(inputKey)) inferredCat = 'loras';
                else if (/unet|diffusion|model/i.test(inputKey)) inferredCat = 'diffusion';
                else if (/ckpt/i.test(inputKey)) inferredCat = 'checkpoints';
                else if (/vae/i.test(inputKey)) inferredCat = 'vae';
                else if (/clip/i.test(inputKey)) inferredCat = 'text_encoders';
                else if (/control/i.test(inputKey)) inferredCat = 'controlnet';

                for (const rawOpt of list) {
                  if (typeof rawOpt !== 'string' || !MODEL_RE.test(rawOpt)) continue;
                  const normOpt = rawOpt.replace(/\\/g, '/');
                  pushCandidate(inferredCat, normOpt, 'ComfyUI 已加载 (实时 object_info)');
                }
              }
            }
          }
        }
      }

      return deps.map((d) => {
        const aliasedTarget = resolveModelAlias(d.filename, currentConfig.modelAliases);
        const effectiveName = aliasedTarget || d.filename;
        const catList = catCandidateLists.get(d.category);
        const catMap = catCandidateMaps.get(d.category);
        const catHit = catList ? matchModelFilename(effectiveName, catList) : {};
        const globalHit = catHit.matched ? catHit : matchModelFilename(effectiveName, allCandidates);
        const matchedRaw = catHit.matched
          ? catMap?.get(catHit.matched) || allCandidateMap.get(catHit.matched)
          : globalHit.matched
            ? allCandidateMap.get(globalHit.matched)
            : undefined;
        const matchedPath = matchedRaw
          ? aliasedTarget
            ? `别名自动映射 → ${aliasedTarget}`
            : matchedRaw
          : undefined;
        const suggestedMatch = !matchedPath
          ? catHit.suggested || globalHit.suggested || undefined
          : undefined;
        return {
          ...d,
          found: Boolean(matchedPath),
          matchedPath,
          suggestedMatch
        };
      });
    }
  );

  ipcMain.handle('models:scan', () => {
    return scanModels(
      currentConfig.comfyUiDir,
      currentConfig.sharedModelsDir,
      currentConfig.extraModelDirs || [],
      currentConfig.baseModelRules || []
    );
  });

  ipcMain.handle('models:openFolder', (_e, dirPath: string) => {
    if (dirPath && fs.existsSync(dirPath)) {
      return shell.openPath(dirPath);
    }
    return '';
  });

  ipcMain.handle('models:revealFile', (_e, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
      return true;
    }
    return false;
  });

  ipcMain.handle('models:hubSearch', (_e, params: HubSearchParams) => {
    return modelHubService.searchHub(params);
  });

  ipcMain.handle('models:hubResolveFiles', (_e, card: HubModelCard) => {
    return modelHubService.resolveFiles(card);
  });

  ipcMain.handle('models:hubTestConnectivity', (_e, overrideCfg?: Partial<ModelHubConfig>) => {
    return modelHubService.testConnectivity(overrideCfg);
  });

  ipcMain.handle(
    'models:hubResolveDest',
    (
      _e,
      payload: {
        category: ModelCategory;
        baseModel?: string;
        customSubfolder?: string;
        destRootOverride?: string;
        filename?: string;
      }
    ) => {
      const destDir = resolveModelDestDir(
        currentConfig,
        payload.category,
        payload.baseModel,
        payload.customSubfolder, payload.destRootOverride
      );
      return {
        destDir,
        destPath: payload.filename ? path.join(destDir, path.basename(payload.filename)) : destDir
      };
    }
  );

  ipcMain.handle(
    'models:hubDownload',
    (
      _e,
      payload: {
        card: HubModelCard;
        file: HubModelFileOption;
        category: ModelCategory;
        customSubfolder?: string;
        destRootOverride?: string;
      }
    ) => {
      return modelHubService.startDownload(payload);
    }
  );

  ipcMain.handle('models:hubCancelDownload', (_e, taskId: string) => {
    return modelHubService.cancelDownload(taskId);
  });

  ipcMain.handle('models:hubListDownloads', () => {
    return modelHubService.listDownloads();
  });

  ipcMain.handle('catalog:getMeta', () => {
    return civitaiCatalogService.getMeta();
  });
  ipcMain.handle('catalog:query', (_e, params) => {
    return civitaiCatalogService.queryCatalog(params || {});
  });
  ipcMain.handle('catalog:clearOnlineCache', () => {
    return civitaiCatalogService.clearOnlineCatalogCache();
  });

  ipcMain.handle('models:enrichLocalByHash', (_e, fullPath: string) => {
    return modelHubService.enrichLocalModelByHash(fullPath);
  });

  ipcMain.handle('recipes:listCustom', () => listCustomRecipes());
  ipcMain.handle('recipes:saveCustom', (_e, recipe: CustomRecipe) => saveCustomRecipe(recipe));
  ipcMain.handle('recipes:deleteCustom', (_e, id: string) => deleteCustomRecipe(id));
  ipcMain.handle('recipes:listGroups', () => listRecipeGroups());
  ipcMain.handle('recipes:saveGroups', (_e, groups: string[]) => saveRecipeGroups(groups));
  ipcMain.handle('recipes:renameGroup', (_e, oldName: string, newName: string) =>
    renameRecipeGroup(oldName, newName)
  );
  ipcMain.handle('recipes:deleteGroup', (_e, groupName: string) => deleteRecipeGroup(groupName));
  ipcMain.handle('recipes:reorder', (_e, orderedIds: string[]) => reorderCustomRecipes(orderedIds));
  ipcMain.handle('recipes:autoGroup', () => autoGroupBracketRecipes());
  ipcMain.handle('recipes:addPreviewImage', (_, id, file) => addRecipePreviewImage(id, file));
  ipcMain.handle('recipes:removePreviewImage', (_, id, file) => removeRecipePreviewImage(id, file));
  ipcMain.handle('recipes:setPrimaryPreview', (_, id, file) => setRecipePrimaryPreview(id, file));

  let importedLibrary: { path:string; addonDir:string } | undefined;
  function resolveEffectiveLibraryPaths() {
    const addon = loadPrivateAddon(currentConfig.privateAddonDir);
    const manual = importedLibrary && importedLibrary.path === currentConfig.danbooruDbPath &&
      importedLibrary.addonDir === currentConfig.privateAddonDir && importedLibrary.path !== addon.privateLibraryDbPath;
    return {
      pythonPath: currentConfig.pythonPath,
      privateLibraryDbPath: manual ? undefined : addon.privateLibraryDbPath,
      privateLibraryMediaDir: manual ? undefined : addon.privateLibraryMediaDir,
      danbooruDbPath: currentConfig.danbooruDbPath?.trim() || addon.danbooruDbPath
    };
  }
  ipcMain.handle('library:status', () => getUnifiedLibraryStatus(resolveEffectiveLibraryPaths()));
  ipcMain.handle('library:categories', (_, params) => getUnifiedLibraryCategories(resolveEffectiveLibraryPaths(), params));
  ipcMain.handle('library:query', (_, params) => queryUnifiedLibrary(resolveEffectiveLibraryPaths(), params));
  ipcMain.handle('library:random', (_, params) => randomUnifiedLibrary(resolveEffectiveLibraryPaths(), params));
  ipcMain.handle('library:importPack', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: '挂载词库', properties: ['openFile'],
      filters: [{ name: 'SQLite', extensions: ['db','sqlite','sqlite3'] }]
    });
    if (canceled || !filePaths[0]) return null;
    const status = await getUnifiedLibraryStatus({ pythonPath: currentConfig.pythonPath, danbooruDbPath: filePaths[0] });
    if (!status.mounted || !status.path) return status;
    importedLibrary = { path:status.path, addonDir:currentConfig.privateAddonDir };
    currentConfig = saveConfig({ ...currentConfig, danbooruDbPath: status.path });
    return status;
  });
  ipcMain.handle('danbooru:pickDb', async () => {
    const { filePaths } = await dialog.showOpenDialog({
      title: '挂载 Danbooru 离线词库', properties: ['openFile'],
      filters: [{ name: 'SQLite', extensions: ['db', 'sqlite', 'sqlite3'] }]
    });
    if (!filePaths[0]) return null;
    const status = await getDanbooruDbStatus({ ...currentConfig, danbooruDbPath: filePaths[0] });
    currentConfig = saveConfig({ ...currentConfig, danbooruDbPath: status.path });
    return status;
  });
  const resolveEffectiveDanbooruDbPath = (): string => {
    const direct = (currentConfig.danbooruDbPath || '').trim();
    if (direct) return direct;
    return (loadPrivateAddon(currentConfig.privateAddonDir).danbooruDbPath || '').trim();
  };
  ipcMain.handle('danbooru:status', () => {
    const dbPath = resolveEffectiveDanbooruDbPath();
    return dbPath ? getDanbooruDbStatus({ ...currentConfig, danbooruDbPath: dbPath }) : null;
  });
  ipcMain.handle('danbooru:search', (_, params) => {
    const dbPath = resolveEffectiveDanbooruDbPath();
    return searchDanbooruDb({ ...currentConfig, danbooruDbPath: dbPath }, params);
  });
  ipcMain.handle('danbooru:random', (_, params) => {
    const dbPath = resolveEffectiveDanbooruDbPath();
    return rollDanbooruGacha({ ...currentConfig, danbooruDbPath: dbPath }, params);
  });

  ipcMain.handle('files:saveTempInterrogateImage', (_, { bytesBase64 }: {
    bytesBase64: string; ext?: string; filename?: string;
  }) => {
    const limit = 32 * 1024 * 1024;
    if (typeof bytesBase64 !== 'string' || bytesBase64.length > Math.ceil(limit / 3) * 4)
      throw new Error('粘贴图片上限为 32 MiB');
    const bytes = Buffer.from(bytesBase64, 'base64');
    if (bytes.length > limit) throw new Error('粘贴图片上限为 32 MiB');
    const ext = bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ? '.png'
      : bytes[0] === 255 && bytes[1] === 216 ? '.jpg'
      : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? '.webp' : '';
    if (!ext) throw new Error('请粘贴 PNG / JPEG / WebP 图片');
    const dir = path.join(app.getPath('userData'), 'temp-interrogate');
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, crypto.randomUUID() + ext);
    fs.writeFileSync(filePath, bytes, { flag: 'wx' });
    return { filePath };
  });

  ipcMain.handle('recipes:pickPreviewImage', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择方案展示图',
      filters: [{ name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile']
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });
  ipcMain.handle('recipes:setPreviewImage', (_e, recipeId: string, sourceImagePath: string) =>
    setRecipePreviewImage(recipeId, sourceImagePath)
  );
  ipcMain.handle('recipes:importFiles', async () => {
    const res = await dialog.showOpenDialog({
      title: '导入配方方案 (.json)',
      filters: [{ name: 'JSON 配方文件', extensions: ['json'] }],
      properties: ['openFile', 'multiSelections']
    });
    if (res.canceled || res.filePaths.length === 0) {
      return {
        canceled: true,
        importedCount: 0,
        skippedCount: 0,
        recipes: listCustomRecipes(),
        groups: listRecipeGroups()
      };
    }
    const result = importRecipesFromFiles(res.filePaths);
    return { canceled: false, ...result };
  });
  ipcMain.handle(
    'recipes:exportShareJson',
    async (_e, payload: { recipe: LoraRecipe | CustomRecipe; includePreview: boolean }) => {
      const content = buildShareableRecipeJson(payload.recipe, Boolean(payload.includePreview));
      const safeName =
        String(payload.recipe.name || payload.recipe.id || 'recipe')
          .replace(/[<>:"/\\|?*]+/g, '_')
          .slice(0, 60) || 'recipe';
      const res = await dialog.showSaveDialog({
        title: '导出可分享配方包 (.json)',
        defaultPath: `${safeName}.recipe.json`,
        filters: [{ name: 'JSON', extensions: ['json'] }]
      });
      if (res.canceled || !res.filePath) return { canceled: true };
      fs.writeFileSync(res.filePath, content, 'utf8');
      return { canceled: false, filePath: res.filePath };
    }
  );
  ipcMain.handle(
    'recipes:fetchHall',
    (_e, repoOverride?: string, forceRefresh?: boolean, apiUrlOverride?: string) =>
      fetchOnlineRecipeHall(
        currentConfig,
        modelHubService,
        repoOverride,
        Boolean(forceRefresh),
        apiUrlOverride
      )
  );
  ipcMain.handle(
    'recipes:installHallEntry',
    (_e, entry: OnlineRecipeHallEntry, targetGroup?: string) =>
      installHallRecipe(entry, targetGroup, modelHubService)
  );
  ipcMain.handle(
    'recipes:loadHallWorkflow',
    (
      _e,
      entry: OnlineRecipeHallEntry,
      repoOverride?: string,
      apiUrlOverride?: string
    ) => fetchHallWorkflowJson(currentConfig, modelHubService, entry, repoOverride, apiUrlOverride)
  );
  ipcMain.handle(
    'recipes:submitHall',
    (
      _e,
      payload: import('../shared/types').RecipeHallSubmissionPayload,
      repoOverride?: string,
      apiUrlOverride?: string
    ) => submitHallRecipe(currentConfig, modelHubService, payload, repoOverride, apiUrlOverride)
  );
  ipcMain.handle('recipes:likeHall', (_e, entryId: string, apiUrlOverride?: string) =>
    likeHallRecipe(currentConfig, modelHubService, entryId, apiUrlOverride)
  );
  ipcMain.handle(
    'recipes:listPendingHall',
    (_e, repoOverride?: string, apiUrlOverride?: string, tokenOverride?: string) =>
      fetchPendingHallSubmissions(
        currentConfig,
        modelHubService,
        repoOverride,
        apiUrlOverride,
        tokenOverride
      )
  );
  ipcMain.handle(
    'recipes:approveHall',
    (
      _e,
      target: { id: string; issueNumber?: number; sourceMode: 'github' | 'api' },
      repoOverride?: string,
      apiUrlOverride?: string,
      tokenOverride?: string
    ) =>
      approveHallSubmission(
        currentConfig,
        modelHubService,
        target,
        repoOverride,
        apiUrlOverride,
        tokenOverride
      )
  );
  ipcMain.handle(
    'recipes:checkHallAdmin',
    (_e, repoOverride?: string, apiUrlOverride?: string, tokenOverride?: string) =>
      checkHallAdminPermission(
        currentConfig,
        modelHubService,
        repoOverride,
        apiUrlOverride,
        tokenOverride
      )
  );
  ipcMain.handle(
    'recipes:deleteHall',
    (
      _e,
      entryId: string,
      repoOverride?: string,
      apiUrlOverride?: string,
      tokenOverride?: string
    ) =>
      deleteHallRecipe(
        currentConfig,
        modelHubService,
        entryId,
        repoOverride,
        apiUrlOverride,
        tokenOverride
      )
  );
  ipcMain.handle(
    'recipes:setHallPreview',
    (
      _e,
      entryId: string,
      imagePath: string,
      repoOverride?: string,
      apiUrlOverride?: string,
      tokenOverride?: string
    ) =>
      setHallRecipePreview(
        currentConfig,
        modelHubService,
        entryId,
        imagePath,
        repoOverride,
        apiUrlOverride,
        tokenOverride
      )
  );
  ipcMain.handle(
    'recipes:rejectHall',
    (
      _e,
      target: { id: string; issueNumber?: number; sourceMode: 'github' | 'api'; reason?: string },
      repoOverride?: string,
      apiUrlOverride?: string,
      tokenOverride?: string
    ) =>
      rejectHallSubmission(
        currentConfig,
        modelHubService,
        target,
        repoOverride,
        apiUrlOverride,
        tokenOverride
      )
  );

  ipcMain.handle(
    'recipes:export',
    async (_e, payload: { name: string; content: string; ext: 'json' | 'md' }) => {
      const res = await dialog.showSaveDialog({
        title: '导出配方方案',
        defaultPath: `${payload.name || 'recipe'}.${payload.ext}`,
        filters: [{ name: payload.ext.toUpperCase(), extensions: [payload.ext] }]
      });
      if (res.canceled || !res.filePath) return { canceled: true };
      fs.writeFileSync(res.filePath, payload.content, 'utf8');
      return { canceled: false, filePath: res.filePath };
    }
  );

  ipcMain.handle('comfy:objectInfo', async (): Promise<ComfyLiveObjectInfo | null> => {
    const st = comfyManager.getStatus();
    if (st.state !== 'running' && st.state !== 'attached') return null;
    try {
      const [info, stats] = await Promise.all([
        getObjectInfo(st.port),
        getSystemStats(st.port).catch(() => null)
      ]);
      const { unetNames, loraNames } = engineModels(info);
      const ckptNames =
        extractComboOptionsFromSpec(info?.CheckpointLoaderSimple?.input?.required?.ckpt_name) || [];
      const clipNames = Array.from(
        new Set([
          ...(extractComboOptionsFromSpec(info?.CLIPLoader?.input?.required?.clip_name) || []),
          ...(extractComboOptionsFromSpec(info?.CLIPLoaderGGUF?.input?.required?.clip_name) || []),
          ...(extractComboOptionsFromSpec(info?.DualCLIPLoader?.input?.required?.clip_name1) || []),
          ...(extractComboOptionsFromSpec(info?.DualCLIPLoaderGGUF?.input?.required?.clip_name1) ||
            [])
        ])
      );
      const vaeNames = Array.from(
        new Set([
          ...(extractComboOptionsFromSpec(info?.VAELoader?.input?.required?.vae_name) || [])
        ])
      );
      const samplers = extractComboOptionsFromSpec(info?.KSampler?.input?.required?.sampler_name) || [];
      const schedulers = extractComboOptionsFromSpec(info?.KSampler?.input?.required?.scheduler) || [];
      const resolutionAspectRatios =
        extractComboOptionsFromSpec(info?.ResolutionSelector?.input?.required?.aspect_ratio) || [];
      const resolutionMegapixels =
        extractComboOptionsFromSpec(info?.ResolutionSelector?.input?.required?.megapixels) || [];
      const hasNativeSeedVR2 = Boolean(
        info?.SeedVR2Preprocess && info?.SeedVR2Conditioning && info?.SeedVR2PostProcessing
      );
      const hasNativeVideoUpscale = Boolean(
        hasNativeSeedVR2 && info?.LoadVideo && info?.GetVideoComponents && info?.CreateVideo && info?.SaveVideo
      );
      const comfyVersion =
        stats?.system?.comfyui_version != null ? String(stats.system.comfyui_version) : undefined;
      return {
        unetNames,
        ckptNames,
        clipNames,
        vaeNames,
        loraNames,
        samplers,
        schedulers,
        resolutionAspectRatios,
        resolutionMegapixels,
        comfyVersion,
        hasNativeSeedVR2,
        hasNativeVideoUpscale
      };
    } catch {
      return null;
    }
  });

  ipcMain.handle('upscale:pickWorkflow', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择自定义超分工作流 (.json)',
      filters: [{ name: 'ComfyUI Workflow JSON', extensions: ['json'] }],
      properties: ['openFile']
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    return { filePath, filename: path.basename(filePath) };
  });

  ipcMain.handle(
    'upscale:run',
    async (
      _e,
      payload: { mediaPath: string; mediaType: 'image' | 'video'; scale: number }
    ) => {
      const st = comfyManager.getStatus();
      if (st.state !== 'running' && st.state !== 'attached') {
        throw new Error('ComfyUI 未运行，请先启动或探测引擎。');
      }
      if (!payload.mediaPath || !fs.existsSync(payload.mediaPath)) {
        throw new Error('未找到待超分的本地文件，请确认文件仍在输出目录中。');
      }

      const scale = Math.round(Math.max(1.0, Math.min(4.0, Number(payload.scale) || 2.0)) * 100) / 100;
      ensureWebSocket(st.port);
      const objectInfo = await getObjectInfo(st.port);

      let inputImageRef = '';
      let inputVideoRef = '';
      if (payload.mediaType === 'image') {
        const uploaded = await uploadImage(st.port, payload.mediaPath);
        inputImageRef = uploaded.subfolder ? `${uploaded.subfolder}/${uploaded.name}` : uploaded.name;
      } else {
        try {
          const uploaded = await uploadImage(st.port, payload.mediaPath);
          inputVideoRef = uploaded.subfolder ? `${uploaded.subfolder}/${uploaded.name}` : uploaded.name;
        } catch {
          const ext = path.extname(payload.mediaPath) || '.mp4';
          const stem = path
            .basename(payload.mediaPath, ext)
            .replace(/[^\w.-]+/g, '_')
            .slice(0, 48);
          const targetName = `neko_up_${Date.now()}_${stem}${ext}`;
          if (currentConfig.inputDir && fs.existsSync(currentConfig.inputDir)) {
            fs.copyFileSync(payload.mediaPath, path.join(currentConfig.inputDir, targetName));
            inputVideoRef = targetName;
          } else {
            throw new Error('视频上传到 ComfyUI input 目录失败，且未配置有效的本地 inputDir。');
          }
        }
      }

      const customPath =
        payload.mediaType === 'video'
          ? currentConfig.upscale?.videoWorkflowPath
          : currentConfig.upscale?.imageWorkflowPath;

      let apiPrompt: ApiPrompt;

      if (customPath && fs.existsSync(customPath)) {
        const raw = JSON.parse(fs.readFileSync(customPath, 'utf8'));
        const flat = flattenSubgraphs(raw);
        const nodes = Array.isArray(flat.nodes) ? flat.nodes : [];
        const autoOverrides: WorkflowOverrides = {};

        for (const node of nodes) {
          if (!node || node.mode === 2 || node.mode === 4) continue;
          const nid = String(node.id);
          if (payload.mediaType === 'image' && node.type === 'LoadImage' && inputImageRef) {
            autoOverrides[nid] = { ...(autoOverrides[nid] || {}), image: inputImageRef };
            inputImageRef = '';
          } else if (payload.mediaType === 'video' && node.type === 'LoadVideo' && inputVideoRef) {
            autoOverrides[nid] = { ...(autoOverrides[nid] || {}), file: inputVideoRef };
            inputVideoRef = '';
          } else if (payload.mediaType === 'video' && node.type === 'VHS_LoadVideo') {
            autoOverrides[nid] = { ...(autoOverrides[nid] || {}), video: payload.mediaPath };
          }

          if (node.type === 'ImageScaleBy' || node.type === 'LatentUpscaleBy') {
            autoOverrides[nid] = { ...(autoOverrides[nid] || {}), scale_by: scale };
          } else {
            const widgetNames = (node.inputs || [])
              .map((inp) => inp.widget?.name)
              .filter((n): n is string => Boolean(n));
            for (const key of ['scale_by', 'upscale_by', 'scale_factor']) {
              if (widgetNames.includes(key)) {
                autoOverrides[nid] = { ...(autoOverrides[nid] || {}), [key]: scale };
                break;
              }
            }
          }
        }

        apiPrompt = compileLiteGraphToApiPrompt(raw, objectInfo, autoOverrides);
      } else {
        const hasSeedVR2 = Boolean(
          objectInfo?.SeedVR2Preprocess &&
            objectInfo?.SeedVR2Conditioning &&
            objectInfo?.SeedVR2PostProcessing
        );
        if (!hasSeedVR2) {
          throw new Error(
            '当前 ComfyUI 版本不支持原生 SeedVR2 超分（需要 ComfyUI ≥ 0.42.3）。请先更新 ComfyUI 至 0.42.3 及以上版本，或在「设置 → 一键超分工作流」中导入自定义超分工作流 JSON。'
          );
        }
        if (
          payload.mediaType === 'video' &&
          (!objectInfo?.LoadVideo ||
            !objectInfo?.GetVideoComponents ||
            !objectInfo?.CreateVideo ||
            !objectInfo?.SaveVideo)
        ) {
          throw new Error(
            '当前 ComfyUI 版本缺少原生视频超分节点（需要 ComfyUI ≥ 0.42.3）。请更新 ComfyUI 至 0.42.3+，或在「设置」中导入自定义视频超分工作流。'
          );
        }

        const unetOpts =
          extractComboOptionsFromSpec(objectInfo?.UNETLoader?.input?.required?.unet_name) || [];
        const vaeOpts =
          extractComboOptionsFromSpec(objectInfo?.VAELoader?.input?.required?.vae_name) || [];
        const seedvrUnet =
          unetOpts.find((n) => /seedvr2_7b_int8_convrot/i.test(n)) ||
          unetOpts.find((n) => /seedvr2/i.test(n));
        const seedvrVae =
          vaeOpts.find((n) => /ema_vae_fp16/i.test(n)) ||
          vaeOpts.find((n) => /ema_vae|seedvr/i.test(n));

        if (!seedvrUnet) {
          throw new Error(
            '未检测到 SeedVR2 主模型（models/diffusion_models/seedvr2_7b_int8_convrot.safetensors），请先在「模型」页下载或改用自定义超分工作流。'
          );
        }
        if (!seedvrVae) {
          throw new Error(
            '未检测到 SeedVR2 专用 VAE（models/vae/ema_vae_fp16.safetensors），请先在「模型」页下载或改用自定义超分工作流。'
          );
        }

        const randomSeed = Math.floor(100000000000000 + Math.random() * 899999999999999);

        if (payload.mediaType === 'image') {
          apiPrompt = {
            '1': {
              class_type: 'LoadImage',
              inputs: { image: inputImageRef },
              _meta: { title: '加载待超分原图' }
            },
            '2': {
              class_type: 'UNETLoader',
              inputs: { unet_name: seedvrUnet, weight_dtype: 'default' },
              _meta: { title: '原生 SeedVR2 主模型' }
            },
            '3': {
              class_type: 'VAELoader',
              inputs: { vae_name: seedvrVae },
              _meta: { title: 'SeedVR2 专用 VAE' }
            },
            '4': {
              class_type: 'ImageScaleBy',
              inputs: { image: ['1', 0], upscale_method: 'lanczos', scale_by: scale },
              _meta: { title: `前置缩放 ×${scale}` }
            },
            '5': {
              class_type: 'SeedVR2Preprocess',
              inputs: { resized_images: ['4', 0] },
              _meta: { title: 'SeedVR2 预处理' }
            },
            '6': {
              class_type: 'VAEEncodeTiled',
              inputs: {
                pixels: ['5', 0],
                vae: ['3', 0],
                tile_size: 512,
                overlap: 64,
                temporal_size: 64,
                temporal_overlap: 8
              },
              _meta: { title: '分块 VAE 编码' }
            },
            '7': {
              class_type: 'SeedVR2Conditioning',
              inputs: { model: ['2', 0], vae_conditioning: ['6', 0] },
              _meta: { title: 'SeedVR2 条件生成' }
            },
            '8': {
              class_type: 'KSampler',
              inputs: {
                model: ['2', 0],
                positive: ['7', 0],
                negative: ['7', 1],
                latent_image: ['6', 0],
                seed: randomSeed,
                steps: 1,
                cfg: 1.0,
                sampler_name: 'euler',
                scheduler: 'simple',
                denoise: 1.0
              },
              _meta: { title: 'SeedVR2 单步超分采样' }
            },
            '9': {
              class_type: 'VAEDecodeTiled',
              inputs: {
                samples: ['8', 0],
                vae: ['3', 0],
                tile_size: 512,
                overlap: 64,
                temporal_size: 64,
                temporal_overlap: 8
              },
              _meta: { title: '分块 VAE 解码' }
            },
            '10': {
              class_type: 'SeedVR2PostProcessing',
              inputs: {
                images: ['9', 0],
                original_resized_images: ['4', 0],
                color_correction_method: 'lab'
              },
              _meta: { title: 'CIELAB 色彩校正' }
            },
            '11': {
              class_type: 'SaveImage',
              inputs: { images: ['10', 0], filename_prefix: 'Upscale/image_seedvr2' },
              _meta: { title: '保存超分大图' }
            }
          };
        } else {
          const hasTemporalChunk = Boolean(
            objectInfo?.SeedVR2TemporalChunk && objectInfo?.SeedVR2TemporalMerge
          );
          const formatSpec = objectInfo?.SaveVideo?.input?.required?.format;
          const isDynamicFormat =
            Array.isArray(formatSpec) && formatSpec[0] === 'COMFY_DYNAMICCOMBO_V3';

          apiPrompt = {
            '1': {
              class_type: 'LoadVideo',
              inputs: { file: inputVideoRef },
              _meta: { title: '加载待超分视频' }
            },
            '12': {
              class_type: 'GetVideoComponents',
              inputs: { video: ['1', 0] },
              _meta: { title: '拆解视频帧与音频' }
            },
            '2': {
              class_type: 'UNETLoader',
              inputs: { unet_name: seedvrUnet, weight_dtype: 'default' },
              _meta: { title: '原生 SeedVR2 主模型' }
            },
            '3': {
              class_type: 'VAELoader',
              inputs: { vae_name: seedvrVae },
              _meta: { title: 'SeedVR2 专用 VAE' }
            },
            '4': {
              class_type: 'ImageScaleBy',
              inputs: { image: ['12', 0], upscale_method: 'lanczos', scale_by: scale },
              _meta: { title: `视频帧缩放 ×${scale}` }
            },
            '5': {
              class_type: 'SeedVR2Preprocess',
              inputs: { resized_images: ['4', 0] },
              _meta: { title: 'SeedVR2 视频预处理' }
            },
            '6': {
              class_type: 'VAEEncodeTiled',
              inputs: {
                pixels: ['5', 0],
                vae: ['3', 0],
                tile_size: 512,
                overlap: 64,
                temporal_size: 16,
                temporal_overlap: 4
              },
              _meta: { title: '分块 VAE 编码（8G 低显存时序）' }
            },
            ...(hasTemporalChunk
              ? {
                  '13': {
                    class_type: 'SeedVR2TemporalChunk',
                    inputs: { latent: ['6', 0], temporal_overlap: 1, chunking_mode: 'auto' },
                    _meta: { title: '时序自动分块（防爆显存）' }
                  },
                  '7': {
                    class_type: 'SeedVR2Conditioning',
                    inputs: { model: ['2', 0], vae_conditioning: ['13', 0] },
                    _meta: { title: 'SeedVR2 条件生成' }
                  },
                  '8': {
                    class_type: 'KSampler',
                    inputs: {
                      model: ['2', 0],
                      positive: ['7', 0],
                      negative: ['7', 1],
                      latent_image: ['13', 0],
                      seed: randomSeed,
                      steps: 1,
                      cfg: 1.0,
                      sampler_name: 'euler',
                      scheduler: 'simple',
                      denoise: 1.0
                    },
                    _meta: { title: 'SeedVR2 视频超分采样' }
                  },
                  '14': {
                    class_type: 'SeedVR2TemporalMerge',
                    inputs: { latents: ['8', 0], temporal_overlap: ['13', 1] },
                    _meta: { title: '时序融合还原' }
                  },
                  '9': {
                    class_type: 'VAEDecodeTiled',
                    inputs: {
                      samples: ['14', 0],
                      vae: ['3', 0],
                      tile_size: 512,
                      overlap: 64,
                      temporal_size: 16,
                      temporal_overlap: 4
                    },
                    _meta: { title: '分块 VAE 解码（8G 低显存时序）' }
                  }
                }
              : {
                  '7': {
                    class_type: 'SeedVR2Conditioning',
                    inputs: { model: ['2', 0], vae_conditioning: ['6', 0] },
                    _meta: { title: 'SeedVR2 条件生成' }
                  },
                  '8': {
                    class_type: 'KSampler',
                    inputs: {
                      model: ['2', 0],
                      positive: ['7', 0],
                      negative: ['7', 1],
                      latent_image: ['6', 0],
                      seed: randomSeed,
                      steps: 1,
                      cfg: 1.0,
                      sampler_name: 'euler',
                      scheduler: 'simple',
                      denoise: 1.0
                    },
                    _meta: { title: 'SeedVR2 视频超分采样' }
                  },
                  '9': {
                    class_type: 'VAEDecodeTiled',
                    inputs: {
                      samples: ['8', 0],
                      vae: ['3', 0],
                      tile_size: 512,
                      overlap: 64,
                      temporal_size: 16,
                      temporal_overlap: 4
                    },
                    _meta: { title: '分块 VAE 解码（8G 低显存时序）' }
                  }
                }),
            '10': {
              class_type: 'SeedVR2PostProcessing',
              inputs: {
                images: ['9', 0],
                original_resized_images: ['4', 0],
                color_correction_method: 'lab'
              },
              _meta: { title: 'CIELAB 色彩校正' }
            },
            '15': {
              class_type: 'CreateVideo',
              inputs: { images: ['10', 0], fps: ['12', 2], audio: ['12', 1] },
              _meta: { title: '合成视频与原音频' }
            },
            '16': {
              class_type: 'SaveVideo',
              inputs: isDynamicFormat
                ? {
                    video: ['15', 0],
                    filename_prefix: 'Upscale/video_seedvr2',
                    format: 'mp4',
                    'format.codec': 'auto'
                  }
                : {
                    video: ['15', 0],
                    filename_prefix: 'Upscale/video_seedvr2',
                    format: 'mp4',
                    codec: 'auto'
                  },
              _meta: { title: '保存超分视频' }
            }
          };
        }
      }

      activeNodeTitles = {};
      applyModelAliasesToApiPrompt(apiPrompt, objectInfo, currentConfig.modelAliases);
      for (const [id, node] of Object.entries(apiPrompt)) {
        activeNodeTitles[id] = node._meta?.title || node.class_type;
      }

      activeRunStartMs = Date.now();
      activeRunPeakVram = telemetry.getLatest().vramUsedMiB;
      activePromptOutputsEmitted = false;

      const queued = await queuePrompt(st.port, apiPrompt, wsClientId);
      activePromptId = queued.prompt_id;
      if (lastCompletedPromptId === queued.prompt_id) {
        lastCompletedPromptId = null;
      }
      startReconcileTimer();
      return {
        ...queued,
        mode: customPath && fs.existsSync(customPath) ? 'custom' : 'native_seedvr2'
      };
    }
  );

  ipcMain.handle('interrogate:detectBackends', async () => {
    const st = comfyManager.getStatus();
    const connected = st.state === 'running' || st.state === 'attached';
    const objectInfo = connected ? await getObjectInfo(st.port).catch(() => null) : null;
    const backends = detectLocalInterrogators(objectInfo);
    const visionConfigured = Boolean(
      currentConfig.visionApi?.enabled &&
        currentConfig.visionApi.baseUrl &&
        currentConfig.visionApi.apiKey
    );
    return { connected, backends, visionConfigured };
  });

  ipcMain.handle(
    'interrogate:run',
    async (
      _e,
      payload: {
        imagePath: string;
        backendId: string;
        mode: InterrogateMode;
        modelName?: string;
      }
    ) => {
      return runInterrogateTask(payload);
    }
  );

  ipcMain.handle('presets:listBuiltin', () => listBuiltinPresets());

  ipcMain.handle('workflow:checkMissingNodes', async (_e, rawWorkflow: unknown): Promise<WorkflowNodeCheckResult> => {
    const usedTypes = extractWorkflowNodeTypes(rawWorkflow).filter(
      (item) => !COMPILER_LOWERED_NODE_TYPES.has(item.nodeType)
    );
    if (usedTypes.length === 0) {
      return { connected: false, missingNodes: [] };
    }
    const st = comfyManager.getStatus();
    const connected = st.state === 'running' || st.state === 'attached';
    if (connected) {
      const objectInfo = await getObjectInfo(st.port).catch(() => null);
      if (objectInfo && typeof objectInfo === 'object') {
        const missingNodes = usedTypes
          .filter((item) => !(item.nodeType in objectInfo))
          .map((item) => ({
            ...item,
            isK2Editorial: item.nodeType === 'K2EditorialBuilder' || item.nodeType.startsWith('K2Editorial')
          }));
        return { connected: true, missingNodes };
      }
    }

    const k2Status = getK2PluginStatus(currentConfig);
    const missingNodes = usedTypes
      .filter((item) => !k2Status.installed && (item.nodeType === 'K2EditorialBuilder' || item.nodeType.startsWith('K2Editorial')))
      .map((item) => ({
        ...item,
        isK2Editorial: true
      }));
    return { connected: false, missingNodes };
  });

  ipcMain.handle('comfy:refreshObjectInfo', async () => {
    clearObjectInfoCache();
    const st = comfyManager.getStatus();
    if (st.state !== 'running' && st.state !== 'attached') return false;
    const info = await getObjectInfo(st.port, true).catch(() => null);
    return Boolean(info);
  });

  ipcMain.handle('plugins:getK2Status', () => getK2PluginStatus(currentConfig));
  ipcMain.handle('plugins:checkK2Update', () => checkK2GitHubUpdate(currentConfig, modelHubService));

  ipcMain.handle('appUpdate:getVersion', () => getCurrentAppVersion());
  ipcMain.handle('appUpdate:check', () => checkAppUpdate(currentConfig, modelHubService));
  ipcMain.handle('appUpdate:getProgress', () => getAppUpdateLiveState());
  ipcMain.handle('appUpdate:cancel', () => cancelAppUpdate());
  ipcMain.handle(
    'appUpdate:download',
    async (_e, assetUrl: string, assetName: string, expectedSizeBytes?: number) => {
      const res = await downloadAndLaunchAppUpdate(
        currentConfig,
        modelHubService,
        assetUrl,
        assetName,
        (p) => sendToRenderer('appUpdate:progress', p),
        expectedSizeBytes
      );
      if (res.ok && res.launched) {
        setTimeout(() => {
          isQuitting = true;
          app.quit();
        }, 800);
      }
      return res;
    }
  );
  ipcMain.handle('appUpdate:openReleases', (_e, url?: string) => {
    const repo = normalizeRepoSlug(currentConfig.appUpdate?.repo);
    const target =
      url && /^https:\/\/github\.com\//.test(url) ? url : `https://github.com/${repo}/releases`;
    return shell.openExternal(target);
  });

  ipcMain.handle('plugins:installK2FromGitHub', () =>
    installK2FromGitHub(currentConfig, modelHubService, (p) =>
      sendToRenderer('plugins:installProgress', p)
    )
  );

  ipcMain.handle('plugins:importK2FromZip', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择 Comfyui-K2-Editorial 插件 ZIP 压缩包',
      filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
      properties: ['openFile']
    });
    if (res.canceled || res.filePaths.length === 0) {
      return {
        ok: false,
        canceled: true,
        message: '已取消选择 ZIP 文件',
        status: getK2PluginStatus(currentConfig),
        needsRestart: false
      };
    }
    return importK2FromZip(currentConfig, res.filePaths[0], (p) =>
      sendToRenderer('plugins:installProgress', p)
    );
  });

  ipcMain.handle('plugins:openK2Folder', () => {
    const status = getK2PluginStatus(currentConfig);
    const target = fs.existsSync(status.installDir)
      ? status.installDir
      : path.dirname(status.installDir || '');
    if (target && fs.existsSync(target)) {
      return shell.openPath(target);
    }
    return '';
  });

  ipcMain.handle('k2:getCatalog', () => getK2Catalog(currentConfig));
  ipcMain.handle('k2:queryChars', (_e, params) => queryK2Chars(currentConfig, params || {}));
  ipcMain.handle('k2:getCharOutfits', (_e, charId: string) => getK2CharOutfits(currentConfig, charId));
  ipcMain.handle('k2:buildPrompt', (_e, params) => {
    const st = comfyManager.getStatus();
    const port = st.state === 'running' || st.state === 'attached' ? st.port : 0;
    return buildK2Prompt(currentConfig, port, params);
  });

  ipcMain.handle('presets:listUser', () => listUserPresets(currentConfig.baseModelRules || []));
  ipcMain.handle('splash:getStartupInfo', () => ({
    suppress: process.env.NEKO_SMOKE_TEST === '1',
    videos: listSplashVideos()
  }));
  ipcMain.handle(
    'presets:saveUser',
    (
      _e,
      input: {
        name: string;
        category: WorkflowCategory;
        badge?: string;
        description?: string;
        baseModel?: string;
        rawWorkflow: unknown;
      }
    ) => saveUserPreset(input, currentConfig.baseModelRules || [])
  );
  ipcMain.handle('presets:deleteUser', (_e, id: string) => deleteUserPreset(id));
  ipcMain.handle('presets:getRecentImported', () => listRecentImported());
  ipcMain.handle('presets:saveRecentImported', (_e, items: RecentImportedWorkflowDiskItem[]) =>
    saveRecentImported(items)
  );

  ipcMain.handle('prompts:listUser', () => listUserPrompts());
  ipcMain.handle('prompts:saveUser', (_e, input) => saveUserPrompt(input));
  ipcMain.handle('prompts:deleteUser', (_e, id: string) => deleteUserPrompt(id));
  ipcMain.handle(
    'prompts:importFiles',
    (
      _e,
      defaults: { kind: 'preset' | 'template'; cat?: string; author?: string; isNsfw?: boolean }
    ) =>
      dialog
        .showOpenDialog({
          title: '导入提示词预设 / 模板（支持多选 JSON / TXT / MD）',
          filters: [{ name: '提示词文件', extensions: ['json', 'txt', 'md'] }],
          properties: ['openFile', 'multiSelections']
        })
        .then((res) => {
          if (res.canceled || res.filePaths.length === 0) {
            return {
              canceled: true,
              entries: listUserPrompts(),
              importedCount: 0,
              skippedDuplicates: 0,
              errors: []
            };
          }
          return {
            canceled: false,
            ...importUserPromptsFromFiles(res.filePaths, defaults)
          };
        })
  );
  ipcMain.handle('prompts:exportJson', async () => {
    const entries = listUserPrompts();
    const res = await dialog.showSaveDialog({
      title: '导出我的自定义提示词库',
      defaultPath: '我的自定义提示词库.json',
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });
    if (res.canceled || !res.filePath) {
      return { canceled: true, count: entries.length };
    }
    exportUserPromptsJson(res.filePath, entries);
    return { canceled: false, filePath: res.filePath, count: entries.length };
  });

  ipcMain.handle('mcp:getInfo', () => mcpServer.getInfo());
  ipcMain.handle('mcp:detectClients', () => {
    const info = mcpServer.getInfo();
    return detectAgentClients(info.port, info);
  });
  ipcMain.handle('mcp:installClient', (_e, clientId: AgentClientId) =>
    installAgentClient(clientId, mcpServer.getInfo())
  );
  ipcMain.handle('mcp:uninstallClient', (_e, clientId: AgentClientId) => {
    const info = mcpServer.getInfo();
    return uninstallAgentClient(clientId, info.port, info);
  });
  ipcMain.handle('mcp:syncActiveWorkflow', (_e, snapshot: ActiveWorkflowSnapshot | null) => {
    activeUiSnapshot = snapshot;
    return true;
  });

  ipcMain.handle('presets:listCovers', () => listPresetCovers());
  ipcMain.handle('presets:setCover', (_e, presetId: string, imagePath: string): PresetCoverMap =>
    setPresetCover(presetId, imagePath)
  );
  ipcMain.handle('presets:resolveSidecar', (_e, workflowPath: string) =>
    resolveSidecarCover(workflowPath)
  );

  ipcMain.handle('appearance:pickMedia', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择自定义静态背景图片',
      filters: [
        {
          name: '背景图片',
          extensions: ['png', 'jpg', 'jpeg', 'webp']
        }
      ],
      properties: ['openFile']
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    return {
      filePath,
      title: path.basename(filePath)
    };
  });

  ipcMain.handle('appearance:getSystemTheme', (): ThemeTone => {
    return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  });

  ipcMain.handle('appearance:getSystemWallpaper', () => {
    return resolveWindowsDesktopWallpaper();
  });

  ipcMain.handle('help:openReadme', async () => {
    const candidates = [
      path.join(path.dirname(process.execPath), 'README-使用与MCP接入说明.txt'),
      path.resolve(__dirname, '../build/README-使用与MCP接入说明.txt'),
      path.resolve(process.cwd(), 'build/README-使用与MCP接入说明.txt')
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        const err = await shell.openPath(p);
        return !err;
      }
    }
    return false;
  });

  // Collection Vault (收藏室) IPC handlers
  ipcMain.handle('vault:get', () => loadCollectionVault());
  ipcMain.handle('vault:save', (_e, next: CollectionVaultData) => saveCollectionVault(next));
  ipcMain.handle(
    'vault:toggleArtwork',
    (
      _e,
      input: {
        fullPath: string;
        filename?: string;
        subfolder?: string;
        title?: string;
        note?: string;
        rarity?: VaultRarity;
      }
    ) => toggleVaultArtwork(input)
  );
  ipcMain.handle(
    'vault:updateArtwork',
    (
      _e,
      id: string,
      patch: { title?: string; note?: string; rarity?: VaultRarity; pinned?: boolean }
    ) => updateVaultArtwork(id, patch)
  );
  ipcMain.handle(
    'vault:toggleCharacter',
    (
      _e,
      input: {
        charId: string;
        name: string;
        work?: string;
        thumb?: string;
        customPrompt?: string;
        accent?: string;
      }
    ) => toggleVaultCharacter(input)
  );
  ipcMain.handle('vault:toggleFeaturedLora', (_e, loraName: string) =>
    toggleVaultFeaturedLora(loraName)
  );

  // Hot-refresh ComfyUI node definitions without restarting Electron
  ipcMain.handle('comfy:refreshNodes', async () => {
    const st = comfyManager.getStatus();
    clearObjectInfoCache();
    if (st.state !== 'running' && st.state !== 'attached') {
      return { ok: false, nodeCount: 0, loraCount: 0, unetCount: 0, message: 'ComfyUI 未连接' };
    }
    const info = await getObjectInfo(st.port, true).catch(() => null);
    const nodeCount = info && typeof info === 'object' ? Object.keys(info).length : 0;
    const models = engineModels(info);
    return {
      loraCount: models.loraNames.length,
      unetCount: models.unetNames.length,
      ok: nodeCount > 0,
      nodeCount,
      message: nodeCount > 0 ? `已热刷新 ${nodeCount} 个 ComfyUI 节点定义` : '刷新失败，请确认 ComfyUI 已就绪'
    };
  });

  // Live ComfyUI Queue inspection & cancellation
  ipcMain.handle('comfy:getQueue', async (): Promise<ComfyQueueSnapshot> => {
    const st = comfyManager.getStatus();
    if (st.state !== 'running' && st.state !== 'attached') {
      return { connected: false, running: [], pending: [] };
    }
    try {
      const q = await getQueue(st.port);
      return {
        connected: true,
        running: q.queue_running.map((e) => summarizeQueueEntry(e, 'running')),
        pending: q.queue_pending.map((e) => summarizeQueueEntry(e, 'pending'))
      };
    } catch {
      return { connected: false, running: [], pending: [] };
    }
  });

  ipcMain.handle('comfy:deleteQueueItem', async (_e, promptId: string): Promise<boolean> => {
    const st = comfyManager.getStatus();
    if (st.state !== 'running' && st.state !== 'attached') return false;
    return deleteQueueItems(st.port, [promptId]).catch(() => false);
  });

  ipcMain.handle('comfy:clearQueue', async (): Promise<boolean> => {
    const st = comfyManager.getStatus();
    if (st.state !== 'running' && st.state !== 'attached') return false;
    return clearPendingQueue(st.port).catch(() => false);
  });

  // Persistent Model Alias Map helpers
  ipcMain.handle('config:setModelAlias', (_e, sourceName: string, targetName: string) => {
    const key = String(sourceName || '').replace(/\\/g, '/').trim();
    const baseKey = path.posix.basename(key);
    const val = String(targetName || '').trim();
    if (!baseKey || !val) return currentConfig;
    const nextAliases = { ...(currentConfig.modelAliases || {}), [baseKey]: val };
    currentConfig = saveConfig({ ...currentConfig, modelAliases: nextAliases });
    return currentConfig;
  });

  ipcMain.handle('config:removeModelAlias', (_e, sourceKey: string) => {
    const nextAliases = { ...(currentConfig.modelAliases || {}) };
    delete nextAliases[sourceKey];
    currentConfig = saveConfig({ ...currentConfig, modelAliases: nextAliases });
    return currentConfig;
  });

  // Batch-generate series from selected Vault Character Standees
  ipcMain.handle(
    'vault:batchGenerateCharacters',
    async (_e, input: BatchCharacterJobInput): Promise<{ queuedCount: number; promptIds: string[] }> => {
      const st = comfyManager.getStatus();
      if (st.state !== 'running' && st.state !== 'attached') {
        throw new Error('请先启动或探测 ComfyUI 引擎后再发起系列批量出图');
      }
      const allPresets = [...listBuiltinPresets(), ...listUserPresets()];
      const preset =
        allPresets.find((p) => p.id === input.presetId) ||
        allPresets.find((p) => p.id === 'builtin-k2-editorial-chalk');
      if (!preset || !preset.filePath || !fs.existsSync(preset.filePath)) {
        throw new Error('未找到可用的 K2 预设工作流文件');
      }

      ensureWebSocket(st.port);
      const objectInfo = await getObjectInfo(st.port);
      const rawWorkflow = JSON.parse(fs.readFileSync(preset.filePath, 'utf8'));
      const controls = extractEditableControls(rawWorkflow, objectInfo);

      if (!controls.some((c) => c.kind === 'dynamic_node' && c.nodeType === 'K2EditorialBuilder')) {
        throw new Error('所选预设不支持 K2 角色立牌');
      }
      const promptIds: string[] = [];
      const baseSeed =
        input.seed !== undefined && input.seed >= 0
          ? input.seed
          : Math.floor(Math.random() * 1000000000);

      for (let i = 0; i < input.characters.length; i++) {
        const ch = input.characters[i];
        const overrides: WorkflowOverrides = {};

        for (const ctrl of controls) {
          if (ctrl.kind === 'dynamic_node' && ctrl.nodeType === 'K2EditorialBuilder') {
            overrides[ctrl.nodeId] = {
              ...(overrides[ctrl.nodeId] || {}),
              '角色': ch.charId,
              '每次重随机': false,
              '覆盖提示词': '',
              '母题': input.motifId || 'k2s_cx_022',
              ...(input.aspect ? { '画幅': input.aspect } : {}),
              ...(ch.costume ? { '服装': ch.costume } : {})
            };
          } else if (ctrl.kind === 'dimensions' && input.aspect) {
            const aspectDims: Record<string, [number, number]> = {
              '3:4': [1248, 1664],
              '1:1': [1536, 1536],
              '2:3': [1152, 1728],
              '3:2': [1728, 1152],
              '4:3': [1664, 1248],
              '4:5': [1344, 1664],
              '16:9': [1664, 960],
              '9:16': [960, 1664]
            };
            const mapped = aspectDims[input.aspect];
            if (mapped) {
              overrides[ctrl.nodeId] = {
                ...(overrides[ctrl.nodeId] || {}),
                width: mapped[0],
                height: mapped[1]
              };
            }
          } else if (ctrl.kind === 'sampler') {
            overrides[ctrl.nodeId] = {
              ...(overrides[ctrl.nodeId] || {}),
              seed: input.seed !== undefined && input.seed >= 0 ? baseSeed : baseSeed + i
            };
          } else if (ctrl.kind === 'seed') {
            overrides[ctrl.nodeId] = { [ctrl.field]: input.seed !== undefined && input.seed >= 0 ? baseSeed : baseSeed + i };
          }
        }

        const panel = controls.find((c) => c.kind === 'lora_panel');
        const recipe = ch.recipe || input.recipe;
        if (recipe?.items.length || ch.preferredLora) {
          if (panel?.kind !== 'lora_panel') throw new Error('所选工作流没有 LoRA 面板');
          const manager = panel.loaderKind === 'lora_manager';
          const localName = (name: string) => resolveModelAlias(name, currentConfig.modelAliases) || name;
          const slots = recipe?.items.length
            ? recipe.items.map((item, idx) => ({
                index: idx + 1, on: true, lora: localName(item.lora), strength: item.strength,
                strengthTwo: manager ? item.strength : null
              }))
            : panel.slots.map((slot) => ({ ...slot, lora: localName(slot.lora) }));
          overrides.loraPanels = {
            [panel.nodeId]: ch.preferredLora
              ? bindCharacterLora(slots, localName(ch.preferredLora), ch.preferredLoraStrength, manager)
              : slots
          };
        }

        const apiPrompt = compileLiteGraphToApiPrompt(rawWorkflow, objectInfo, overrides, {
          skipMissingLoras: false
        });
        applyModelAliasesToApiPrompt(apiPrompt, objectInfo, currentConfig.modelAliases);
        const queued = await queuePrompt(st.port, apiPrompt, wsClientId);
        promptIds.push(queued.prompt_id);
        if (i === 0) {
          activeRunStartMs = Date.now();
          activePromptId = queued.prompt_id;
          activePromptOutputsEmitted = false;
          startReconcileTimer();
        }
      }

      return { queuedCount: promptIds.length, promptIds };
    }
  );
}

app.whenReady().then(async () => {
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['http://127.0.0.1:*/*', 'http://localhost:*/*'] },
    (details, callback) => {
      const headers = { ...details.requestHeaders };
      for (const key of Object.keys(headers)) {
        const low = key.toLowerCase();
        if (low === 'sec-fetch-site') {
          delete headers[key];
        } else if (low === 'origin') {
          const val = String(headers[key] || '');
          if (!val || val === 'null' || val.startsWith('file://')) {
            delete headers[key];
          }
        }
      }
      callback({ requestHeaders: headers });
    }
  );

  protocol.handle('neko-media', async (request) => {
    try {
      const url = new URL(request.url);
      if (url.hostname === 'hub-img') {
        const remoteUrl = url.searchParams.get('url') || '';
        if (!remoteUrl) return new Response('Missing url', { status: 400 });

        const candidates: string[] = [];
        const rawGh =
          /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/i.exec(
            remoteUrl
          );
        if (rawGh) {
          const [, owner, repo, branch, relPath] = rawGh;
          const customMirror = (currentConfig.modelHub?.githubMirrorPrefix || '')
            .trim()
            .replace(/\/+$/, '');
          if (customMirror) candidates.push(`${customMirror}/${remoteUrl}`);
          candidates.push(`https://ghfast.top/${remoteUrl}`);
          candidates.push(`https://gh-proxy.com/${remoteUrl}`);
          candidates.push(`https://fastly.jsdelivr.net/gh/${owner}/${repo}@${branch}/${relPath}`);
          candidates.push(`https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}/${relPath}`);
          candidates.push(remoteUrl);
        } else {
          candidates.push(remoteUrl);
        }

        const uniqueCandidates = Array.from(new Set(candidates.filter(Boolean)));
        let lastFetched: { status: number; contentType: string; body: Buffer } | null = null;
        for (const candUrl of uniqueCandidates) {
          try {
            const fetched = await modelHubService.fetchHubImage(candUrl);
            lastFetched = fetched;
            if (fetched.status >= 200 && fetched.status < 300 && fetched.body.length > 0) {
              return new Response(new Uint8Array(fetched.body), {
                status: fetched.status,
                headers: {
                  'content-type': fetched.contentType,
                  'cache-control': 'public, max-age=300'
                }
              });
            }
          } catch {
            // Try next mirror
          }
        }
        if (lastFetched && lastFetched.body.length > 0) {
          return new Response(new Uint8Array(lastFetched.body), {
            status: lastFetched.status,
            headers: {
              'content-type': lastFetched.contentType,
              'cache-control': 'no-cache'
            }
          });
        }
        return new Response('Image unavailable', { status: 404 });
      }

      if (url.hostname === 'comfy-view') {
        const portNum = Number(url.searchParams.get('port') || '8188');
        const filename = url.searchParams.get('filename') || '';
        const subfolder = url.searchParams.get('subfolder') || '';
        const typeParam = url.searchParams.get('type') || 'output';
        const safeType =
          typeParam === 'input' || typeParam === 'temp' || typeParam === 'output'
            ? typeParam
            : 'output';
        if (!filename || !Number.isInteger(portNum) || portNum < 1024 || portNum > 65535) {
          return new Response('Bad comfy-view request', { status: 400 });
        }

        const { outputDir, customExportDir } = currentConfig;
        if (safeType === 'output' && outputDir && customExportDir && outputMedia.test(filename)) {
          const src = path.resolve(outputDir, subfolder, filename);
          const dest = archivedPaths.get(src) || path.resolve(customExportDir, subfolder, filename);
          if (insideDirectory(outputDir, src) && insideDirectory(customExportDir, dest) &&
              !fs.existsSync(src) && fs.existsSync(dest) &&
              insideDirectory(fs.realpathSync(customExportDir), fs.realpathSync(dest))) {
            return net.fetch(pathToFileURL(dest).href, { headers: request.headers });
          }
        }
        const upstreamPath = `/view?filename=${encodeURIComponent(filename)}&subfolder=${encodeURIComponent(
          subfolder
        )}&type=${encodeURIComponent(safeType)}`;
        const forwardHeaders: Record<string, string> = {};
        const rangeHeader = request.headers.get('range');
        if (rangeHeader) {
          forwardHeaders.Range = rangeHeader;
        }

        const upstream = await new Promise<{
          statusCode: number;
          headers: http.IncomingHttpHeaders;
          body: Buffer;
        }>((resolve, reject) => {
          const req = http.request(
            {
              hostname: '127.0.0.1',
              port: portNum,
              path: upstreamPath,
              method: 'GET',
              headers: forwardHeaders,
              agent: false
            },
            (res) => {
              const chunks: Buffer[] = [];
              res.on('data', (chunk: Buffer) => chunks.push(chunk));
              res.on('end', () => {
                resolve({
                  statusCode: res.statusCode ?? 502,
                  headers: res.headers,
                  body: Buffer.concat(chunks)
                });
              });
            }
          );
          req.setTimeout(20000, () => {
            req.destroy(new Error('ComfyUI /view proxy timeout'));
          });
          req.on('error', reject);
          req.end();
        });

        const respHeaders = new Headers();
        for (const hName of [
          'content-type',
          'content-length',
          'content-range',
          'accept-ranges',
          'cache-control'
        ]) {
          const val = upstream.headers[hName];
          if (typeof val === 'string' && val) {
            respHeaders.set(hName, val);
          }
        }
        return new Response(new Uint8Array(upstream.body), {
          status: upstream.statusCode,
          headers: respHeaders
        });
      }

      if (url.hostname === 'k2-thumb') {
        const tail = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
        const filePath = resolveK2ThumbPath(currentConfig, tail);
        if (!filePath) {
          return new Response('Thumbnail not found', { status: 404 });
        }
        const ext = path.extname(filePath).toLowerCase();
        const contentType =
          ext === '.png'
            ? 'image/png'
            : ext === '.jpg' || ext === '.jpeg'
              ? 'image/jpeg'
              : 'image/webp';
        return new Response(new Uint8Array(fs.readFileSync(filePath)), {
          status: 200,
          headers: {
            'content-type': contentType,
            'cache-control': 'public, max-age=86400'
          }
        });
      }

      if (url.hostname === 'splash') {
        const filename = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
        const filePath = resolveSplashVideoPath(filename);
        if (!filePath) {
          return new Response('Splash video not found', { status: 404 });
        }
        const ext = path.extname(filePath).toLowerCase();
        const contentType = ext === '.webm' ? 'video/webm' : 'video/mp4';
        const stat = fs.statSync(filePath);
        const fileSize = stat.size;
        const rangeHeader = request.headers.get('range');

        if (rangeHeader) {
          const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
          if (!match) {
            return new Response('Range Not Satisfiable', {
              status: 416,
              headers: { 'Content-Range': `bytes */${fileSize}` }
            });
          }
          const start = match[1] ? Number(match[1]) : 0;
          const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
          if (
            !Number.isInteger(start) ||
            !Number.isInteger(end) ||
            start < 0 ||
            end < start ||
            start >= fileSize
          ) {
            return new Response('Range Not Satisfiable', {
              status: 416,
              headers: { 'Content-Range': `bytes */${fileSize}` }
            });
          }
          const chunkSize = end - start + 1;
          const stream = Readable.toWeb(
            fs.createReadStream(filePath, { start, end })
          ) as unknown as BodyInit;
          return new Response(stream, {
            status: 206,
            headers: {
              'Content-Range': `bytes ${start}-${end}/${fileSize}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': String(chunkSize),
              'Content-Type': contentType
            }
          });
        }

        const stream = Readable.toWeb(fs.createReadStream(filePath)) as unknown as BodyInit;
        return new Response(stream, {
          status: 200,
          headers: {
            'Accept-Ranges': 'bytes',
            'Content-Length': String(fileSize),
            'Content-Type': contentType
          }
        });
      }

      const targetPath = url.searchParams.get('path') || '';
      const ext = path.extname(targetPath).toLowerCase();
      const allowed = new Set([
        '.png',
        '.jpg',
        '.jpeg',
        '.webp',
        '.gif',
        '.bmp',
        '.avif',
        '.mp4',
        '.webm',
        '.mov',
        '.mkv',
        '.avi'
      ]);
      if (!targetPath || !allowed.has(ext) || !fs.existsSync(targetPath)) {
        return new Response('Not found', { status: 404 });
      }
      return net.fetch(pathToFileURL(targetPath).href, { headers: request.headers });
    } catch {
      return new Response('Bad request', { status: 400 });
    }
  });

  registerIpc();
  void modelHubService.applyProxyConfig(currentConfig.modelHub).catch(() => {});
  createMainWindow();

  nativeTheme.on('updated', () => {
    sendToRenderer(
      'appearance:systemThemeChanged',
      nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
    );
  });

  const shouldStartMcp =
    currentConfig.mcpServer?.enabled !== false &&
    (process.env.NEKO_SMOKE_TEST !== '1' || Boolean(process.env.NEKO_MCP_PORT));
  if (shouldStartMcp) {
    await mcpServer.start(getEffectiveMcpPort(currentConfig));
  }

  if (process.env.NEKO_SMOKE_TEST !== '1') {
    createTray();
    telemetry.start((t) => {
      sendToRenderer('telemetry:update', t);
      sendToMascot('telemetry:update', t);
    });
    await comfyManager.attachIfRunning(currentConfig.preferredPort);
  }
});

app.on('before-quit', async () => {
  telaManager.shutdown();
  disposeUnifiedLibraryWorker();
  isQuitting = true;
  if (mascotWindow && !mascotWindow.isDestroyed()) {
    mascotWindow.close();
  }
  telemetry.stop();
  await mcpServer.stop();
  if (activeWs) {
    try {
      activeWs.close();
    } catch {
      // ignore
    }
  }
  await comfyManager.stop();
});

app.on('window-all-closed', () => {
  if (!currentConfig.minimizeToTrayOnClose || process.env.NEKO_SMOKE_TEST === '1') {
    app.quit();
  }
});
