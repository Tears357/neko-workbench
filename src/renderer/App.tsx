import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  RefreshCw,
  Stethoscope,
  Sparkles,
  BookOpen,
  LayoutGrid,
  Box,
  Download,
  ExternalLink,
  EyeOff,
  Film,
  Gem,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Moon,
  Palette,
  Play,
  PlugZap,
  ScanEye,
  Settings,
  ShieldAlert,
  Square,
  Sun,
  Terminal,
  Trash2,
  Wand2
} from 'lucide-react';
import { loadSessionDraft, patchSessionDraft, pushRecentImportedBatch } from '../core/draftStore';
import type {
  AppearanceConfig,
  AppUpdateInfo,
  CollectionVaultData,
  ComfyConfig,
  ComfyStatus,
  CustomRecipe,
  FullRecreatePatch,
  GenerationEvent,
  GpuTelemetry,
  LogEntry,
  LoraRecipe,
  McpK2EditorialInput,
  McpServerInfo,
  ModelScanResult,
  PrivacyConfig,
  PrivateAddonState,
  SplashVideoItem,
  WorkflowCategory,
  WorkflowDepCheckItem,
  WorkflowOverrides,
  WorkflowPreset
} from '../shared/types';
import { EnvDiagnosticsModal } from './components/EnvDiagnosticsModal';
import { AboutModal } from './components/AboutModal';
import { CommunityView } from './components/CommunityView';
import { GalleryView } from './components/GalleryView';
import { GuideModal } from './components/GuideModal';
import { CreativeHubView, type HubTab } from './components/CreativeHubView';
import { InterrogateView } from './components/InterrogateView';
import { ModelsView } from './components/ModelsView';
import { NekoMascot } from './components/NekoMascot';
import { ProcessLogView } from './components/ProcessLogView';
import { QueuePopover } from './components/QueuePopover';
import { RecipesView } from './components/RecipesView';
import { TelaStudioPanel } from './components/TelaStudioPanel';
import { SettingsView } from './components/SettingsView';
import { SplashOverlay } from './components/SplashOverlay';
import { StudioView } from './components/StudioView';
import { VaultView } from './components/VaultView';
import {
  appFontFamily, AppearanceModal, AuthorRecommendedModal, BrandMark, playCompletionSound, Toast, toMediaUrl
} from './components/ui';

type NavTab =
  | 'hub'
  | 'create'
  | 'video'
  | 'interrogate'
  | 'vault'
  | 'community'
  | 'recipes'
  | 'models'
  | 'gallery'
  | 'logs'
  | 'settings';

const LAST_SPLASH_STORAGE_KEY = 'neko_last_splash_v1';

const COSMOS_STARS: Array<{
  left: string;
  top: string;
  size: number;
  dur: string;
  delay: string;
  color: string;
  diamond?: boolean;
}> = [
  { left: '4%', top: '8%', size: 10, dur: '3.2s', delay: '0s', color: '#e0f2fe', diamond: true },
  { left: '11%', top: '22%', size: 3, dur: '2.7s', delay: '0.6s', color: '#ffffff' },
  { left: '17%', top: '12%', size: 4, dur: '4.1s', delay: '1.3s', color: '#bae6fd' },
  { left: '24%', top: '34%', size: 9, dur: '3.9s', delay: '0.4s', color: '#e9d5ff', diamond: true },
  { left: '29%', top: '7%', size: 3, dur: '3.0s', delay: '2.1s', color: '#fef08a' },
  { left: '36%', top: '19%', size: 4, dur: '4.6s', delay: '0.9s', color: '#ffffff' },
  { left: '44%', top: '10%', size: 12, dur: '3.5s', delay: '1.7s', color: '#a5f3fc', diamond: true },
  { left: '51%', top: '28%', size: 3, dur: '2.8s', delay: '0.2s', color: '#fbcfe8' },
  { left: '58%', top: '14%', size: 4, dur: '4.2s', delay: '2.5s', color: '#ffffff' },
  { left: '66%', top: '9%', size: 11, dur: '3.7s', delay: '1.1s', color: '#fef08a', diamond: true },
  { left: '73%', top: '25%', size: 3, dur: '3.1s', delay: '0.5s', color: '#bae6fd' },
  { left: '81%', top: '13%', size: 4, dur: '4.4s', delay: '1.9s', color: '#ffffff' },
  { left: '89%', top: '18%', size: 10, dur: '3.3s', delay: '0.8s', color: '#e0f2fe', diamond: true },
  { left: '95%', top: '9%', size: 3, dur: '2.9s', delay: '2.2s', color: '#e9d5ff' },
  { left: '8%', top: '52%', size: 3, dur: '3.8s', delay: '1.4s', color: '#bae6fd' },
  { left: '14%', top: '74%', size: 9, dur: '4.3s', delay: '0.3s', color: '#a5f3fc', diamond: true },
  { left: '21%', top: '89%', size: 3, dur: '3.1s', delay: '1.8s', color: '#ffffff' },
  { left: '39%', top: '83%', size: 4, dur: '4.0s', delay: '0.7s', color: '#fef08a' },
  { left: '54%', top: '91%', size: 10, dur: '3.6s', delay: '2.0s', color: '#e9d5ff', diamond: true },
  { left: '69%', top: '81%', size: 3, dur: '2.6s', delay: '1.2s', color: '#ffffff' },
  { left: '79%', top: '67%', size: 9, dur: '4.5s', delay: '0.5s', color: '#fbcfe8', diamond: true },
  { left: '86%', top: '88%', size: 4, dur: '3.4s', delay: '1.6s', color: '#bae6fd' },
  { left: '93%', top: '56%', size: 3, dur: '3.0s', delay: '2.4s', color: '#ffffff' },
  { left: '96%', top: '78%', size: 8, dur: '4.2s', delay: '0.9s', color: '#a5f3fc', diamond: true }
];

function pickRandomSplashVideo(videos: SplashVideoItem[]): SplashVideoItem | null {
  if (!videos || videos.length === 0) return null;
  if (videos.length === 1) return videos[0];

  let lastFilename = '';
  try {
    lastFilename = localStorage.getItem(LAST_SPLASH_STORAGE_KEY) || '';
  } catch {
    lastFilename = '';
  }

  const pool = videos.filter((v) => v.filename !== lastFilename);
  const candidates = pool.length > 0 ? pool : videos;
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];

  try {
    localStorage.setItem(LAST_SPLASH_STORAGE_KEY, chosen.filename);
  } catch {
    // ignore storage write failures
  }
  return chosen;
}

const DEFAULT_APPEARANCE: AppearanceConfig = {
  mode: 'preset',
  preset: 'pastel-sakura',
  themeTone: 'light',
  mediaPath: '',
  wallpaperTitle: '樱紫晴空',
  dimOpacity: 0.28,
  cardOpacity: 0.86,
  userCustomized: false
};

export default function App() {
  const [tab, setTab] = useState<NavTab>(() => loadSessionDraft().lastTab || 'create');
  const [config, setConfig] = useState<ComfyConfig | null>(null);
  const [addon, setAddon] = useState<PrivateAddonState | null>(null);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [hub, setHub] = useState<{ start: HubTab; nodeId?: string; hubNonce:number }>({ hubNonce:0, start:'library' });
  function openHub(start: HubTab, nodeId?: string) {
    setHub(prev => ({ start, nodeId, hubNonce:prev.hubNonce+1 }));
    setTab('hub');
  }
  const mountDb = (danbooruDbPath: string) => setConfig(prev => prev ? { ...prev, danbooruDbPath } : prev);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [recommendationOpen, setRecommendationOpen] = useState(false);
  const completionSound = useRef(config?.completionSound);
  const finishedPrompts = useRef(new Set<string>());
  const lastCompletionTime = useRef(-Infinity);
  React.useLayoutEffect(() => {
    completionSound.current = config?.completionSound;
  }, [config?.completionSound]);
  const [systemTone, setSystemTone] = useState<'light' | 'dark'>('light');
  const [appVersion, setAppVersion] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [vaultData, setVaultData] = useState<CollectionVaultData>({
    lighting: 'aurora',
    artworks: [],
    characters: [],
    featuredLoras: []
  });

  const [comfyStatus, setComfyStatus] = useState<ComfyStatus>({
    state: 'stopped',
    pid: null,
    port: 8188,
    baseUrl: 'http://127.0.0.1:8188',
    message: '初始化中...',
    queueRemaining: 0
  });
  const [telemetry, setTelemetry] = useState<GpuTelemetry>({
    available: false,
    gpuName: 'GPU',
    vramUsedMiB: 0,
    vramTotalMiB: 8188,
    gpuUtilPct: 0,
    ramUsedMiB: 0,
    ramTotalMiB: 32768,
    timestamp: 0
  });
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [genEvent, setGenEvent] = useState<GenerationEvent | null>(null);
  const [freeHint, setFreeHint] = useState<string>('');
  const [probingComfy, setProbingComfy] = useState(false);

  const [modelScan, setModelScan] = useState<ModelScanResult | null>(null);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [customRecipes, setCustomRecipes] = useState<CustomRecipe[]>([]);
  const [recipeGroups, setRecipeGroups] = useState<string[]>([]);
  const [userPresets, setUserPresets] = useState<WorkflowPreset[]>([]);
  const [builtinPresets, setBuiltinPresets] = useState<WorkflowPreset[]>([]);
  const [splashVideos, setSplashVideos] = useState<SplashVideoItem[]>([]);
  const [activeSplash, setActiveSplash] = useState<SplashVideoItem | null>(null);
  const splashTriggeredRef = useRef(false);
  const updateCheckedRef = useRef(false);
  const [appUpdateBanner, setAppUpdateBanner] = useState<AppUpdateInfo | null>(null);
  const [studioIsGenerating, setStudioIsGenerating] = useState(false);
  const [bossKeyActive, setBossKeyActive] = useState(false);
  const [mascotPoppedOut, setMascotPoppedOut] = useState(false);
  const [mcpInfo, setMcpInfo] = useState<McpServerInfo | null>(null);
  const [pendingRecipe, setPendingRecipe] = useState<LoraRecipe | null>(null);
  const [pendingCommunityRecipe, setPendingCommunityRecipe] = useState<
    CustomRecipe | LoraRecipe | null
  >(null);
  const [pendingPresetId, setPendingPresetId] = useState<string | null>(null);
  const [pendingK2Patch, setPendingK2Patch] = useState<McpK2EditorialInput | null>(null);
  const [pendingRecreatePatch, setPendingRecreatePatch] = useState<FullRecreatePatch | null>(null);
  const [modelsSubTabRequest, setModelsSubTabRequest] = useState<{ tab: 'local' | 'nsfw_vault' | 'catalog' | 'market' | 'proxy'; nonce: number } | null>(null);
  const [bgImageBroken, setBgImageBroken] = useState(false);
  const [pendingPromptPatch, setPendingPromptPatch] = useState<{
    layoutSize?: [number, number];
    promptSize?: [number, number];
    nodeId?: string;
    mode: 'replace' | 'append' | 'style';
    positive: string;
    negative?: string;
  } | null>(null);

  const [importedWorkflow, setImportedWorkflow] = useState<{
    filePath: string;
    raw: unknown;
  } | null>(null);
  const [incomingInterrogatePath, setIncomingInterrogatePath] = useState<string | null>(null);
  const [studioSnapshot, setStudioSnapshot] = useState<{
    preset: WorkflowPreset | null;
    rawWorkflow: unknown;
    overrides: WorkflowOverrides;
    depChecks: WorkflowDepCheckItem[];
  }>({
    preset: null,
    rawWorkflow: null,
    overrides: {},
    depChecks: []
  });

  const handleSplashFinish = useCallback(() => {
    setActiveSplash(null);
  }, []);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2600);
  }, []);

  const refreshModels = useCallback(async () => {
    setModelsLoading(true);
    try {
      const res = await window.workbench.scanModels();
      setModelScan(res);
      return res.items.length;
    } finally {
      setModelsLoading(false);
    }
  }, []);

  const [globalRefreshing, setGlobalRefreshing] = useState(false);
  const refreshingRef = useRef(false);
  const handleGlobalRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setGlobalRefreshing(true);
    try {
      const count = await refreshModels().catch(() => null);
      const local = count === null ? '本地扫描失败' : '已重扫本地模型 ' + count + ' 个';
      const connected = comfyStatus.state === 'running' || comfyStatus.state === 'attached';
      const result = connected ? await window.workbench.refreshComfyNodes().catch(() => null) : null;
      window.dispatchEvent(new Event('comfy-nodes-refreshed'));
      window.dispatchEvent(new Event('workbench-global-refreshed'));
      notify(local + (!connected ? ' · 引擎离线' : result?.ok
        ? ' · 节点 ' + result.nodeCount + ' · LoRA ' + result.loraCount + ' · UNet ' + result.unetCount
        : ' · 引擎热刷新失败'));
    } finally {
      refreshingRef.current = false;
      setGlobalRefreshing(false);
    }
  }, [comfyStatus.state, notify, refreshModels]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.shiftKey || e.key.toLowerCase() !== 'r') return;
      if (!e.altKey && document.activeElement?.closest('input,textarea,select,[contenteditable]')) return;
      e.preventDefault();
      void handleGlobalRefresh();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [handleGlobalRefresh]);

  useEffect(() => {
    void (async () => {
      const [cfg, add, st, tel, initialLogs, recipes, groups, models, savedPresets, builtins, mcp, splashInfo, sysTone, currentVer] =
        await Promise.all([
          window.workbench.getConfig(),
          window.workbench.getAddon(),
          window.workbench.getComfyStatus(),
          window.workbench.getTelemetry(),
          window.workbench.getComfyLogs(),
          window.workbench.listCustomRecipes(),
          window.workbench.listRecipeGroups(),
          window.workbench.scanModels(),
          window.workbench.listUserPresets(),
          window.workbench.listBuiltinPresets(),
          window.workbench.getMcpInfo(),
          window.workbench.getSplashStartupInfo(),
          window.workbench.getSystemTheme(),
          window.workbench.getAppVersion().catch(() => '1.7.1')
        ]);
      if (currentVer) setAppVersion(currentVer);
      void window.workbench.getVault().then(setVaultData).catch(() => {});
      setSystemTone(sysTone);
      setConfig(cfg);
      setAddon(add);
      setComfyStatus(st);
      setTelemetry(tel);
      setLogs(initialLogs);
      setCustomRecipes(recipes);
      setRecipeGroups(groups);
      setModelScan(models);
      setUserPresets(savedPresets);
      setBuiltinPresets(builtins);
      setMcpInfo(mcp);
      setSplashVideos(splashInfo.videos);
      if (!splashTriggeredRef.current) {
        splashTriggeredRef.current = true;
        if (!splashInfo.suppress && cfg.splash?.enabled !== false && splashInfo.videos.length > 0) {
          setActiveSplash(pickRandomSplashVideo(splashInfo.videos));
        }
      }
      if (!updateCheckedRef.current && cfg.appUpdate?.autoCheckOnStartup !== false) {
        updateCheckedRef.current = true;
        window.setTimeout(() => {
          void window.workbench
            .checkAppUpdate()
            .then((info) => {
              if (info.ok && info.hasUpdate) {
                setAppUpdateBanner(info);
                notify(`发现猫猫工作台新版本 v${info.latestVersion}，可在「设置」一键更新`);
              }
            })
            .catch(() => {});
        }, 3500);
      }
    })();

    const offStatus = window.workbench.onComfyStatus((st) => setComfyStatus(st));
    const offSysTheme = window.workbench.onSystemThemeChanged((tone) => setSystemTone(tone));
    const offTel = window.workbench.onTelemetry((t) => setTelemetry(t));
    const offLog = window.workbench.onComfyLog((entry) =>
      setLogs((prev) => [...prev.slice(-499), entry])
    );
    const offGen = window.workbench.onGenerationEvent((ev) => {
      setGenEvent(ev);
      if (ev.type !== 'completed' && ev.type !== 'error') return;
      const now = performance.now();
      if (ev.promptId) {
        const seen = finishedPrompts.current;
        if (seen.has(ev.promptId)) return;
        seen.add(ev.promptId);
        if (seen.size > 256) seen.delete(seen.values().next().value!);
      } else if (now - lastCompletionTime.current < 1200) {
        return;
      }
      lastCompletionTime.current = now;
      if (ev.type !== 'completed' || ev.interrupted || ev.error) return;
      const sound = completionSound.current;
      if (sound?.enabled !== false) playCompletionSound(sound?.tone, sound?.volume);
    });
    const offMcpUi = window.workbench.onMcpUiCommand((cmd) => {
      if (cmd.tab) setTab(cmd.tab);
      if (cmd.presetId) {
        setPendingPresetId(cmd.presetId);
        if (!cmd.tab) setTab('create');
      }
      if (cmd.workflowPath) {
        void window.workbench.loadWorkflowFile(cmd.workflowPath).then((loaded) => {
          setImportedWorkflow({ filePath: loaded.filePath, raw: loaded.raw });
          if (!cmd.tab) setTab('create');
        });
      }
      if (cmd.k2Editorial) {
        setPendingK2Patch(cmd.k2Editorial);
        if (!cmd.tab) setTab('create');
      }
      if (cmd.positivePrompt || cmd.negativePrompt) {
        setPendingPromptPatch({
          layoutSize: cmd.layoutSize,
          mode: cmd.promptMode || 'replace',
          positive: cmd.positivePrompt || '',
          negative: cmd.negativePrompt
        });
        if (!cmd.tab) setTab('create');
      }
      if (cmd.recipe) {
        setPendingRecipe(cmd.recipe);
        if (!cmd.tab) setTab('create');
      }
      if (cmd.notice) {
        notify(cmd.notice);
      }
    });

    const offMascot = window.workbench.onMascotPopoutChanged((poppedOut) => {
      setMascotPoppedOut(poppedOut);
    });

    return () => {
      offStatus();
      offSysTheme();
      offTel();
      offLog();
      offGen();
      offMcpUi();
      offMascot();
    };
  }, [notify]);

  const appearance = config?.appearance ?? DEFAULT_APPEARANCE;
  const effectiveAppearance: AppearanceConfig = React.useMemo(() => {
    if (!appearance.followSystemTheme) return appearance;
    const isDarkPreset =
      appearance.preset === 'starlight-cosmos' ||
      appearance.preset === 'obsidian-prism' ||
      appearance.preset === 'dreamy-prism' ||
      appearance.preset === 'nebula-dark' ||
      appearance.preset === 'aurora-dark' ||
      appearance.preset === 'charcoal-dark';
    let nextPreset = appearance.preset;
    if (appearance.mode !== 'image') {
      if (systemTone === 'dark' && !isDarkPreset) nextPreset = 'charcoal-dark';
      if (systemTone === 'light' && isDarkPreset) nextPreset = 'pastel-sakura';
    }
    return {
      ...appearance,
      themeTone: systemTone,
      preset: nextPreset
    };
  }, [appearance, systemTone]);

  useEffect(() => {
    if (tab === 'create' || tab === 'video') {
      patchSessionDraft({ lastTab: tab });
    }
  }, [tab]);

  useEffect(() => {
    const style = document.documentElement.style;
    style.setProperty('--app-font-family', appFontFamily(effectiveAppearance));
    style.setProperty('--app-font-size', (effectiveAppearance.fontSize || 13) + 'px');
  }, [effectiveAppearance]);

  const studioStage = useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (tab !== 'create' && tab !== 'video') return;
    const stage = studioStage.current;
    if (!stage) return;
    stage.classList.remove('view-fade-enter');
    void stage.offsetWidth;
    stage.classList.add('view-fade-enter');
  }, [tab]);

  useEffect(() => {
    void window.workbench.setTitleBarTheme(effectiveAppearance.themeTone || 'light');
  }, [effectiveAppearance.themeTone]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setBossKeyActive((prev) => {
          const next = !prev;
          notify(
            next
              ? '已开启隐私模式：全画面已遮罩且隐藏 R18 板块（Ctrl+Shift+H 解除）'
              : '已退出隐私模式'
          );
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [notify]);

  const isRunning = comfyStatus.state === 'running' || comfyStatus.state === 'attached';
  const vramPct = telemetry.vramTotalMiB
    ? Math.min(100, Math.round((telemetry.vramUsedMiB / telemetry.vramTotalMiB) * 100))
    : 0;
  const ramPct = telemetry.ramTotalMiB
    ? Math.min(100, Math.round((telemetry.ramUsedMiB / telemetry.ramTotalMiB) * 100))
    : 0;

  const handleProfileChange = async (profile: '8g_main' | '6g_ultra') => {
    if (!config) return;
    const saved = await window.workbench.saveConfig({ ...config, launchProfile: profile });
    setConfig(saved);
  };

  const handleAppearanceChange = async (nextApp: AppearanceConfig) => {
    if (!config) return;
    const nextCfg = { ...config, appearance: nextApp };
    setConfig(nextCfg);
    await window.workbench.saveConfig(nextCfg);
  };

  const handleApplyMangaToStudio = ({ layoutJson, width, height, title }: {
    layoutJson: string; width: number; height: number; title: string;
  }) => {
    setPendingPromptPatch({ positive: layoutJson, mode: 'replace', layoutSize: [width,height] });
    setTab('create');
    notify('正在填入分镜「' + title + '」');
  };

  const handleToggleShowNsfw = async (next: boolean, manga = false) => {
    if (!config) return;
    if (manga) {
      if (!bossKeyActive) await handleUpdatePrivacy({ nsfwVaultEnabled: next })
        .catch(() => notify('隐私设置保存失败'));
      return;
    }
    const nextCfg = { ...config, showNsfwPromptTags: next };
    setConfig(nextCfg);
    await window.workbench.saveConfig(nextCfg);
  };

  const handleFreeVram = async () => {
    const res = await window.workbench.freeVram();
    setFreeHint(res.ok ? '已清理' : '未连接');
    setTimeout(() => setFreeHint(''), 2200);
  };

  const handleStartComfy = async () => {
    notify('正在启动 ComfyUI 引擎（可在「日志」页查看实时进度）...');
    const res = await window.workbench.startComfy();
    if (res.state === 'running' || res.state === 'attached') {
      notify(`ComfyUI 引擎已就绪 (:${res.port})`);
    } else if (res.state === 'error') {
      notify(res.message);
      if (res.message.includes('main.py')) {
        setTab('settings');
      }
    }
  };

  const handleAttachComfy = async () => {
    setProbingComfy(true);
    try {
      const res = await window.workbench.attachComfy();
      if (res.state === 'running' || res.state === 'attached') {
        notify(`已成功接入 ComfyUI (:${res.port})`);
      } else {
        notify('未探测到运行中的 ComfyUI (8188-8195)，可点击「启动引擎」直接拉起');
      }
    } finally {
      setProbingComfy(false);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const jsonPaths = Array.from(e.dataTransfer.files || [])
      .map((f) => window.workbench.getPathForFile(f))
      .filter((p): p is string => Boolean(p && p.toLowerCase().endsWith('.json')));
    if (jsonPaths.length === 0) return;

    if (jsonPaths.length > 1) {
      const nextRecent = pushRecentImportedBatch(jsonPaths);
      void window.workbench.saveRecentImported(nextRecent).catch(() => {});
      window.dispatchEvent(new Event('workbench-recent-imported-updated'));
    }

    const lastPath = jsonPaths[jsonPaths.length - 1];
    try {
      const loaded = await window.workbench.loadWorkflowFile(lastPath);
      setImportedWorkflow({ filePath: loaded.filePath, raw: loaded.raw });
      setTab('create');
      const shortName = loaded.filePath.split(/[\\/]/).pop();
      notify(
        jsonPaths.length > 1
          ? `已拖入收录 ${jsonPaths.length} 个工作流到「最近导入」，当前打开：${shortName}`
          : `已载入工作流: ${shortName}`
      );
    } catch (err) {
      notify(`工作流载入失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleSaveCustomRecipe = async (recipe: CustomRecipe) => {
    const next = await window.workbench.saveCustomRecipe(recipe);
    setCustomRecipes(next);
    const nextGroups = await window.workbench.listRecipeGroups();
    setRecipeGroups(nextGroups);
  };

  const handleDeleteCustomRecipe = async (id: string) => {
    const next = await window.workbench.deleteCustomRecipe(id);
    setCustomRecipes(next);
    notify('已删除自定义配方');
  };

  const handleRecipesUpdated = useCallback((recipes: CustomRecipe[], groups?: string[]) => {
    setCustomRecipes(recipes);
    if (groups) {
      setRecipeGroups(groups);
    }
  }, []);

  const handleToggleFavoriteLora = useCallback(
    async (loraName: string) => {
      if (!config) return;
      const key = String(loraName || '')
        .replace(/\\/g, '/')
        .trim()
        .toLowerCase();
      if (!key) return;
      const current = new Set(
        (config.favoriteLoras || []).map((x) =>
          String(x || '')
            .replace(/\\/g, '/')
            .trim()
            .toLowerCase()
        )
      );
      const adding = !current.has(key);
      if (adding) current.add(key);
      else current.delete(key);
      const saved = await window.workbench.saveConfig({
        ...config,
        favoriteLoras: Array.from(current)
      });
      setConfig(saved);
      notify(adding ? '已收藏置顶该 LoRA' : '已取消 LoRA 收藏');
    },
    [config, notify]
  );

  const handleSaveHallRepo = useCallback(
    async (repoSlug: string) => {
      if (!config) return;
      const saved = await window.workbench.saveConfig({
        ...config,
        recipeHallRepo: repoSlug.trim()
      });
      setConfig(saved);
    },
    [config]
  );

  const handleSaveHallConfig = useCallback(
    async (patch: {
      recipeHallRepo?: string;
      recipeHallApiUrl?: string;
      recipeHallToken?: string;
    }) => {
      if (!config) return;
      const saved = await window.workbench.saveConfig({
        ...config,
        ...(patch.recipeHallRepo !== undefined
          ? { recipeHallRepo: patch.recipeHallRepo.trim() }
          : {}),
        ...(patch.recipeHallApiUrl !== undefined
          ? { recipeHallApiUrl: patch.recipeHallApiUrl.trim() }
          : {}),
        ...(patch.recipeHallToken !== undefined
          ? { recipeHallToken: patch.recipeHallToken.trim() }
          : {})
      });
      setConfig(saved);
    },
    [config]
  );

  const handleUpdatePrivacy = useCallback(
    async (patch: Partial<PrivacyConfig>) => {
      if (!config) return;
      const currentPrivacy: PrivacyConfig = config.privacy || {
        nsfwVaultEnabled: false,
        maskMode: 'off',
        autoMaskR18Outputs: true,
        nsfwModelIds: [],
        excludedNsfwModelIds: [],
        nsfwGalleryPaths: []
      };
      const saved = await window.workbench.saveConfig({
        ...config,
        privacy: {
          ...currentPrivacy,
          ...patch
        }
      });
      setConfig(saved);
    },
    [config]
  );

  const handleAutoMarkNsfwPaths = useCallback(
    async (paths: string[]) => {
      if (!config || !paths || paths.length === 0) return;
      const currentPrivacy: PrivacyConfig = config.privacy || {
        nsfwVaultEnabled: false,
        maskMode: 'off',
        autoMaskR18Outputs: true,
        nsfwModelIds: [],
        excludedNsfwModelIds: [],
        nsfwGalleryPaths: []
      };
      const existing = new Set(
        (currentPrivacy.nsfwGalleryPaths || []).map((p) => p.replace(/\\/g, '/').toLowerCase())
      );
      const additions = paths.filter(
        (p) => p && !existing.has(p.replace(/\\/g, '/').toLowerCase())
      );
      if (additions.length === 0) return;
      const saved = await window.workbench.saveConfig({
        ...config,
        privacy: {
          ...currentPrivacy,
          nsfwGalleryPaths: [...(currentPrivacy.nsfwGalleryPaths || []), ...additions]
        }
      });
      setConfig(saved);
    },
    [config]
  );

  const handleSaveUserPreset = async (input: {
    name: string;
    category: WorkflowCategory;
    badge?: string;
    description?: string;
    baseModel?: string;
    rawWorkflow: unknown;
  }) => {
    const next = await window.workbench.saveUserPreset(input);
    setUserPresets(next);
    notify(`已保存本地预设: ${input.name}`);
  };

  const handleDeleteUserPreset = async (id: string) => {
    const next = await window.workbench.deleteUserPreset(id);
    setUserPresets(next);
    notify('已删除本地预设');
  };

  const handleSnapshotChange = useCallback(
    (snapshot: {
      preset: WorkflowPreset | null;
      rawWorkflow: unknown;
      overrides: WorkflowOverrides;
      depChecks: WorkflowDepCheckItem[];
    }) => {
      setStudioSnapshot(snapshot);
      void window.workbench.syncActiveWorkflow({
        preset: snapshot.preset,
        rawWorkflow: snapshot.rawWorkflow,
        overrides: snapshot.overrides
      });
    },
    []
  );

  const [useTela,setUseTela] = useState(false);
  const [telaSource,setTelaSource] = useState<{mode:'fl2va'|'ref2va'|'upscale';path:string}>();
  const sendToTela = (path:string,mode:'fl2va'|'ref2va'|'upscale') => {
    setTelaSource({path,mode});
    setUseTela(true);
    setTab('video');
  };
  useEffect(() => {
    setBgImageBroken(false);
  }, [effectiveAppearance.mediaPath, effectiveAppearance.mode]);
  const telaActive = tab === 'video' && useTela;
  const isStudioTab = tab === 'create' || (tab === 'video' && !useTela);

  return (
    <div
      className="app-root"
      data-theme={effectiveAppearance.themeTone || 'light'}
      data-bg-mode={effectiveAppearance.mode}
      data-bg-preset={effectiveAppearance.preset}
      data-crystal-motion={effectiveAppearance.crystalMotionEnabled === true ? 'on' : 'off'}
      style={
        {
          '--bg-dim': String(effectiveAppearance.dimOpacity),
          '--card-alpha': String(effectiveAppearance.cardOpacity)
        } as React.CSSProperties
      }
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(e) => void handleDrop(e)}
    >
      {effectiveAppearance.crystalMotionEnabled && effectiveAppearance.mode !== 'image' && effectiveAppearance.preset === 'starlight-cosmos' && (
        <div className="cosmos-sky-layer" aria-hidden="true">
          <div className="cosmos-dust-layer" />
          {COSMOS_STARS.map((st, idx) => (
            <span
              key={idx}
              className={st.diamond ? 'cosmos-star cosmos-star-diamond' : 'cosmos-star'}
              style={{
                left: st.left,
                top: st.top,
                ['--sz' as string]: `${st.size}px`,
                ['--dur' as string]: st.dur,
                ['--delay' as string]: st.delay,
                ['--c' as string]: st.color
              }}
            />
          ))}
          <span className="cosmos-meteor cosmos-meteor-1" />
          <span className="cosmos-meteor cosmos-meteor-2" />
        </div>
      )}
      {effectiveAppearance.mode === 'image' && effectiveAppearance.mediaPath && !bgImageBroken && (
        <img
          className="bg-media-layer"
          src={toMediaUrl(effectiveAppearance.mediaPath)}
          alt=""
          onError={() => setBgImageBroken(true)}
        />
      )}
      {effectiveAppearance.mode === 'image' && <div className="bg-dim-layer" />}

      <div className="app-shell">
        <header className="topbar">
          <div className="brand-group">
            <BrandMark size={22} />
            <span className="brand-title">猫猫工作台</span>
            <span className="pill pill-cyan">v{appVersion || '1.7.1'}</span>
            {addon?.loaded && (
              <span className="pill pill-violet brand-addon-pill">
                扩展包 · {addon.presets.length} 预设
              </span>
            )}
            {mcpInfo?.running && (
              <button
                type="button"
                className="pill pill-emerald"
                style={{ cursor: 'pointer', border: 'none' }}
                title={`Agent MCP 已就绪: ${mcpInfo.httpUrl}（点击查看接入配置）`}
                onClick={() => setTab('settings')}
              >
                MCP :{mcpInfo.port}
              </button>
            )}
            <span
              className={`pill ${
                isRunning
                  ? 'pill-emerald'
                  : comfyStatus.state === 'starting'
                    ? 'pill-amber'
                    : comfyStatus.state === 'error'
                      ? 'pill-danger'
                      : 'pill-slate'
              }`}
              style={{ cursor: comfyStatus.state === 'error' || comfyStatus.state === 'starting' ? 'pointer' : undefined }}
              title={comfyStatus.message}
              onClick={() => {
                if (comfyStatus.state === 'error' || comfyStatus.state === 'starting') {
                  setTab('logs');
                }
              }}
            >
              <Activity size={11} />
              {comfyStatus.state === 'running'
                ? `托管 :${comfyStatus.port}`
                : comfyStatus.state === 'attached'
                  ? `已接入 :${comfyStatus.port}`
                  : comfyStatus.state === 'starting'
                    ? '启动中'
                    : comfyStatus.state === 'error'
                      ? '启动失败 · 看日志'
                      : '未启动'}
            </span>
          </div>

          <div className="topbar-divider" aria-hidden="true" />

          <div className="telemetry-strip">
            <div className="telemetry-pill">
              <div className="telemetry-pill-text tabular">
                <span>VRAM</span>
                <strong>
                  {(telemetry.vramUsedMiB / 1024).toFixed(1)}/{(telemetry.vramTotalMiB / 1024).toFixed(1)}G
                </strong>
              </div>
              <div className="mini-bar-track">
                <div
                  className="meter-fill"
                  style={{
                    width: `${vramPct}%`,
                    background:
                      vramPct > 88
                        ? 'var(--accent-rose)'
                        : 'linear-gradient(90deg, #8b5cf6, #ec4899)'
                  }}
                />
              </div>
            </div>

            <div className="telemetry-pill">
              <div className="telemetry-pill-text tabular">
                <span>RAM</span>
                <strong>
                  {(telemetry.ramUsedMiB / 1024).toFixed(1)}/{(telemetry.ramTotalMiB / 1024).toFixed(0)}G
                </strong>
              </div>
              <div className="mini-bar-track">
                <div
                  className="meter-fill"
                  style={{
                    width: `${ramPct}%`,
                    background: 'linear-gradient(90deg, #38bdf8, #10b981)'
                  }}
                />
              </div>
            </div>
          </div>

          <div className="topbar-divider" aria-hidden="true" />

          <div className="topbar-controls topbar-right">
            <button type="button" className="btn btn-sm" title="环境体检" aria-label="环境体检" onClick={() => setDiagnosticsOpen(true)}>
              <Stethoscope size={14} />
            </button>
            <button
              type="button"
              className={`btn btn-sm ${bossKeyActive ? 'btn-danger' : ''}`}
              onClick={() => {
                setBossKeyActive((prev) => {
                  const next = !prev;
                  notify(
                    next
                      ? '已开启隐私模式：全画面已遮罩且隐藏 R18 板块（Ctrl+Shift+H 解除）'
                      : '已退出隐私模式'
                  );
                  return next;
                });
              }}
              title="隐私模式：一键遮罩预览与画廊并隐藏 R18 板块（快捷键 Ctrl+Shift+H）"
            >
              {bossKeyActive ? (
                <>
                  <ShieldAlert size={12} /> <span className="topbar-btn-label">隐私中</span>
                </>
              ) : (
                <>
                  <EyeOff size={12} /> <span className="topbar-btn-label">隐私模式</span>
                </>
              )}
            </button>

            <button
              className="btn btn-sm"
              onClick={() => {
                const isDark = effectiveAppearance.themeTone === 'dark';
                void handleAppearanceChange({
                  ...appearance,
                  followSystemTheme: false,
                  mode: appearance.mode === 'image' ? 'image' : 'preset',
                  preset: isDark ? 'pastel-sakura' : 'charcoal-dark',
                  themeTone: isDark ? 'light' : 'dark',
                  cardOpacity: isDark ? 0.86 : 0.88,
                  userCustomized: true
                });
              }}
              title={effectiveAppearance.themeTone === 'dark' ? '切换浅色昼间模式' : '切换深色暗黑模式'}
            >
              {effectiveAppearance.themeTone === 'dark' ? (
                <>
                  <Sun size={12} color="#f59e0b" /> <span className="topbar-btn-label">浅色</span>
                </>
              ) : (
                <>
                  <Moon size={12} color="#8b5cf6" /> <span className="topbar-btn-label">暗黑</span>
                </>
              )}
            </button>

            <button
              className="btn btn-sm"
              onClick={() => setAppearanceOpen(true)}
              title="切换主题配色与静态背景"
            >
              <Palette size={12} color="#ec4899" /> <span className="topbar-btn-label">主题背景</span>
            </button>

            <button
              className="btn btn-sm"
              onClick={() => setGuideOpen(true)}
              title="查看猫猫工作台使用说明与插件启用引导"
            >
              <HelpCircle size={12} color="#8b5cf6" /> <span className="topbar-btn-label">使用说明</span>
            </button>

            {appUpdateBanner?.hasUpdate && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setTab('settings')}
                title={`发现新版本 v${appUpdateBanner.latestVersion}，点击前往设置下载更新`}
              >
                <Download size={12} /> 新版本 v{appUpdateBanner.latestVersion}
              </button>
            )}

            <button className="btn btn-sm" disabled={globalRefreshing} onClick={handleGlobalRefresh}
              title="全局刷新：重扫本地底模/LoRA 并热刷新 ComfyUI 节点与模型列表（快捷键 R / Alt+R，无需重启引擎）">
              <RefreshCw size={12} className={globalRefreshing ? 'refresh-spinning' : ''} />
              <span className="topbar-btn-label">{globalRefreshing ? '刷新中...' : '刷新'}</span>
            </button>
            <QueuePopover
              onGlobalRefresh={handleGlobalRefresh}
              comfyStatus={comfyStatus}
              isGenerating={studioIsGenerating}
              onNotify={notify}
            />

            <select
              className="select"
              style={{ width: 96, paddingTop: 5, paddingBottom: 5, fontSize: 11.5 }}
              value={config?.launchProfile || '8g_main'}
              onChange={(e) => void handleProfileChange(e.target.value as '8g_main' | '6g_ultra')}
              disabled={isRunning}
              title="ComfyUI 启动显存档位"
            >
              <option value="8g_main">8G 主力档</option>
              <option value="6g_ultra">6G 救砖档</option>
            </select>

            {!isRunning ? (
              <>
                <button
                  className="btn btn-emerald btn-sm"
                  onClick={() => void handleStartComfy()}
                  disabled={comfyStatus.state === 'starting'}
                >
                  <Play size={12} /> {comfyStatus.state === 'starting' ? '启动中...' : '启动引擎'}
                </button>
                <button
                  className="btn btn-sm"
                  disabled={probingComfy}
                  onClick={() => void handleAttachComfy()}
                >
                  <PlugZap size={12} /> {probingComfy ? '探测中...' : '探测'}
                </button>
              </>
            ) : (
              <>
                <button
                  className="btn btn-sm"
                  onClick={() => void handleFreeVram()}
                  title="卸载模型释放显存"
                >
                  <Trash2 size={12} /> <span className="topbar-engine-label">{freeHint || '清显存'}</span>
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => void window.workbench.openNativeComfy()}
                  title="原生画布"
                >
                  <ExternalLink size={12} /> <span className="topbar-engine-label">原生画布</span>
                </button>
              </>
            )}
          </div>
          {isRunning && (
            <button className="btn btn-danger btn-sm topbar-stop" onClick={() => void window.workbench.stopComfy()}>
              <Square size={11} /> 停止
            </button>
          )}
        </header>

        <div className="main-body">
          <nav className="nav-rail">
            <button
              className={`nav-btn ${tab === 'create' ? 'active' : ''}`}
              onClick={() => setTab('create')}
            >
              <Wand2 size={18} />
              <span>创作</span>
            </button>
            <button className={`nav-btn ${tab === 'hub' ? 'active' : ''}`} onClick={() => { setHub(prev => ({...prev,nodeId:undefined})); setTab('hub'); }}>
              <LayoutGrid size={18} /><span>工坊</span>
            </button>
            <button
              className={`nav-btn ${tab === 'video' ? 'active' : ''}`}
              onClick={() => setTab('video')}
            >
              <Film size={18} />
              <span>视频</span>
            </button>
            <button
              className={`nav-btn ${tab === 'interrogate' ? 'active' : ''}`}
              onClick={() => setTab('interrogate')}
            >
              <ScanEye size={18} />
              <span>反推</span>
            </button>
            <button
              className={`nav-btn nav-btn-vault ${tab === 'vault' ? 'active' : ''}`}
              onClick={() => setTab('vault')}
              title="水晶收藏室：典藏画作展柜、LoRA 水晶卡册与角色亚克力立牌"
            >
              <Gem size={18} />
              <span>收藏室</span>
            </button>

            <div className="nav-divider" />

            <button
              className={`nav-btn ${tab === 'community' ? 'active' : ''}`}
              onClick={() => setTab('community')}
              title="社区：分享与发现工作流、配方方案与提示词预设"
            >
              <Globe size={18} />
              <span>社区</span>
            </button>
            <button
              className={`nav-btn ${tab === 'recipes' ? 'active' : ''}`}
              onClick={() => setTab('recipes')}
            >
              <BookOpen size={18} />
              <span>方案</span>
            </button>
            <button
              className={`nav-btn ${tab === 'models' ? 'active' : ''}`}
              onClick={() => setTab('models')}
            >
              <Box size={18} />
              <span>模型</span>
            </button>
            <button
              className={`nav-btn ${tab === 'gallery' ? 'active' : ''}`}
              onClick={() => setTab('gallery')}
            >
              <ImageIcon size={18} />
              <span>画廊</span>
            </button>

            <div className="nav-divider" />

            <button
              className={`nav-btn ${tab === 'logs' ? 'active' : ''}`}
              onClick={() => setTab('logs')}
            >
              <Terminal size={18} />
              <span>日志</span>
            </button>
            <button
              className={`nav-btn ${tab === 'settings' ? 'active' : ''}`}
              onClick={() => setTab('settings')}
            >
              <Settings size={18} />
              <span>设置</span>
            </button>
            <button className="nav-btn" style={{ marginTop: 'auto' }}
              title="作者推荐 · LightCC 光算云（云端低价炼丹与弹性算力）"
              onClick={() => setRecommendationOpen(true)}>
              <Sparkles size={17} />
              <span>云炼丹</span>
            </button>
          </nav>

          <main className="workspace-content" style={tab === 'video' ? {flexDirection:'column'} : undefined}>
            {tab === 'video' && <div className="video-engine-switch">
              <button className="btn btn-sm" aria-pressed={!useTela} onClick={() => setUseTela(false)}>ComfyUI 视频工作流</button>
              <button className="btn btn-sm" aria-pressed={useTela} onClick={() => setUseTela(true)}>⚡ Tela 裸金属引擎</button>
            </div>}
            {config && <div style={{ display: telaActive ? 'flex' : 'none', flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden' }}>
              <TelaStudioPanel config={config} modelScan={modelScan} saved={setConfig} locked={bossKeyActive}
                active={telaActive} source={telaSource} onFavorite={handleToggleFavoriteLora}/>
            </div>}
            <div
              ref={studioStage}
              style={{
                display: isStudioTab ? 'flex' : 'none',
                flex: 1,
                minWidth: 0,
                minHeight: 0
              }}
            >
              <StudioView onSendToTela={sendToTela}
                onOpenDanbooru={nodeId => openHub('gacha', nodeId)}
                onOpenCraft={nodeId => openHub('cover', nodeId)}
                libraryPath={config?.danbooruDbPath}
                onMountLibrary={mountDb}
                active={isStudioTab}
                workspaceMode={tab === 'video' ? 'video' : 'create'}
                addon={addon}
                userPresets={userPresets}
                builtinPresets={builtinPresets}
                comfyStatus={comfyStatus}
                genEvent={genEvent}
                inputDir={config?.inputDir || ''}
                showNsfwPromptTags={Boolean(config?.showNsfwPromptTags)}
                onToggleShowNsfw={(next) => void handleToggleShowNsfw(next)}
                upscaleConfig={config?.upscale}
                modelScan={modelScan}
                baseModelRules={config?.baseModelRules || []}
                loraFamilyOverrides={config?.loraFamilyOverrides}
                onLoraFamilyChange={async (key, label) => {
                  if (!config) return;
                  const next = { ...config.loraFamilyOverrides };
                  if (label) next[key] = label;
                  else delete next[key];
                  try {
                    setConfig(await window.workbench.saveConfig({ ...config, loraFamilyOverrides: next }));
                  } catch {
                    notify('LoRA 家族保存失败');
                  }
                }}
                customRecipes={customRecipes}
                recipeGroups={recipeGroups}
                favoriteLoras={config?.favoriteLoras || []}
                privacy={config?.privacy}
                bossKeyActive={bossKeyActive}
                onToggleFavoriteLora={(loraName) => void handleToggleFavoriteLora(loraName)}
                onUpdatePrivacy={(patch) => void handleUpdatePrivacy(patch)}
                onAutoMarkNsfwPaths={(paths) => void handleAutoMarkNsfwPaths(paths)}
                externalWorkflow={importedWorkflow}
                pendingRecipe={pendingRecipe}
                pendingPresetId={pendingPresetId}
                pendingK2Patch={pendingK2Patch}
                pendingRecreatePatch={pendingRecreatePatch}
                pendingPromptPatch={pendingPromptPatch}
                vaultedPaths={vaultData.artworks.map((a) => a.fullPath)}
                onToggleVaultArtworkPath={async (fullPath, filename) => {
                  const res = await window.workbench.toggleVaultArtwork({
                    fullPath,
                    filename,
                    rarity: 'prism'
                  });
                  setVaultData(res.vault);
                  notify(res.added ? `已收入水晶收藏室：${filename || '作品'}` : `已移出收藏室：${filename || '作品'}`);
                }}
                onSaveModelAlias={async (sourceName, targetName) => {
                  const updated = await window.workbench.setModelAlias(sourceName, targetName);
                  setConfig(updated);
                  notify(`已记住模型别名：${sourceName} → ${targetName}`);
                }}
                onGeneratingChange={setStudioIsGenerating}
                onClearExternalWorkflow={() => setImportedWorkflow(null)}
                onClearPendingRecipe={() => setPendingRecipe(null)}
                onClearPendingPresetId={() => setPendingPresetId(null)}
                onClearPendingK2Patch={() => setPendingK2Patch(null)}
                onClearPendingRecreatePatch={() => setPendingRecreatePatch(null)}
                onClearPendingPromptPatch={() => setPendingPromptPatch(null)}
                onOpenInterrogate={() => setTab('interrogate')}
                onWorkflowSnapshotChange={handleSnapshotChange}
                onSaveUserPreset={(input) => void handleSaveUserPreset(input)}
                onDeleteUserPreset={(id) => void handleDeleteUserPreset(id)}
                onSaveCustomRecipe={(r) => handleSaveCustomRecipe(r)}
                onRecipesUpdated={handleRecipesUpdated}
                onRefreshModels={handleGlobalRefresh}
                customExportDir={config?.customExportDir}
                customExportMode={config?.customExportMode}
                onExportChange={async (customExportDir, customExportMode) => {
                  if (!config) return;
                  try {
                    const nextGallerySource =
                      customExportDir && customExportMode !== 'off'
                        ? config.gallerySource || 'custom'
                        : customExportDir
                          ? config.gallerySource
                          : 'output';
                    const saved = await window.workbench.saveConfig({
                      ...config,
                      customExportDir,
                      customExportMode,
                      gallerySource: nextGallerySource
                    });
                    setConfig(saved);
                    notify(saved.customExportMode === 'off' ? '已恢复默认输出目录' : '已更新成品存放路径');
                  } catch (err) {
                    notify('存放路径保存失败 ' + String(err));
                  }
                }}
                onStartComfy={() => void handleStartComfy()}
                onAttachComfy={() => void handleAttachComfy()}
                onGoToModels={() => setTab('models')}
                onOpenGallery={() => setTab('gallery')}
                onOpenSettings={() => setTab('settings')}
                onNotify={notify}
              />
            </div>

            <div
              className={tab === 'interrogate' ? 'view-fade-enter' : ''}
              style={{
                display: tab === 'interrogate' ? 'flex' : 'none',
                flex: 1,
                minWidth: 0,
                minHeight: 0
              }}
            >
              <InterrogateView
                active={tab === 'interrogate'}
                onFullRecreateToStudio={patch => {
                  setPendingRecreatePatch(patch);
                  setTab('create');
                }}
                comfyStatus={comfyStatus}
                incomingImagePath={incomingInterrogatePath}
                onClearIncomingImagePath={() => setIncomingInterrogatePath(null)}
                onApplyPromptToStudio={(patch) => {
                  setPendingPromptPatch(patch);
                  setTab('create');
                  notify('已将反推词注入创作面板');
                }}
                onNotify={notify}
              />
            </div>

            <div style={{ display:tab === 'hub' ? 'flex' : 'none', flex:1, minWidth:0, minHeight:0 }}>
              {config && <CreativeHubView hubStartTab={hub.start} hubNonce={hub.hubNonce} libraryPath={config.danbooruDbPath} privacy={config?.privacy} bossKeyActive={bossKeyActive}
                onMount={mountDb}
                onApplyPromptToStudio={(positive, negative, promptSize) => {
                  setPendingPromptPatch({ positive, negative, promptSize, mode:'replace', nodeId:hub.nodeId });
                  setTab('create');
                }}
                onToggleShowNsfw={next => void handleToggleShowNsfw(next, true)}
                onApplyMangaToStudio={handleApplyMangaToStudio} onNotify={notify} />}
            </div>

            {!isStudioTab && !telaActive && tab !== 'interrogate' && tab !== 'hub' && (
              <div key={tab} className="view-fade-enter view-stage-fill">
            {tab === 'vault' && (
              <VaultView
                vault={vaultData}
                privacyModeActive={bossKeyActive}
                privacyConfig={config?.privacy}
                crystalMotionEnabled={effectiveAppearance.crystalMotionEnabled === true}
                customRecipes={customRecipes}
                modelScan={modelScan}
                onVaultChanged={setVaultData}
                onApplyRecipeToStudio={(rec) => {
                  setPendingRecipe(rec);
                  setTab('create');
                }}
                onLoadWorkflowToStudio={(filePath, raw) => {
                  setImportedWorkflow({ filePath, raw });
                  setTab('create');
                }}
                onSendToInterrogate={(filePath) => {
                  setIncomingInterrogatePath(filePath);
                  setTab('interrogate');
                }}
                onApplyK2CharToStudio={(character, preferredRecipe) => {
                  const { charId, name, preferredLora, preferredLoraStrength, preferredCostume } = character;
                  setPendingK2Patch({
                    charId, preferredLora, preferredLoraStrength, costume: preferredCostume,
                    vaultRecipe: preferredRecipe || null
                  });
                  setTab('create');
                  notify(
                    preferredRecipe
                      ? `已将立牌角色「${name}」与绑定配方「${preferredRecipe.name}」带入创作页`
                      : `已将立牌角色「${name}」带入 K2 创作页`
                  );
                }}
                onFullRecreateToStudio={(patch) => {
                  setPendingRecreatePatch(patch);
                  setTab('create');
                  notify(`已提取「${patch.label || '藏品'}」全套参数注入创作页`);
                }}
                onNotify={notify}
              />
            )}

            {tab === 'community' && (
              <CommunityView
                addon={addon}
                customRecipes={customRecipes}
                recipeGroups={recipeGroups}
                userPresets={userPresets}
                builtinPresets={builtinPresets}
                modelScan={modelScan}
                recipeHallRepo={
                  config?.recipeHallRepo || config?.appUpdate?.repo || 'Tears357/neko-workbench'
                }
                recipeHallApiUrl={config?.recipeHallApiUrl || ''}
                recipeHallToken={config?.recipeHallToken || ''}
                privacy={config?.privacy}
                bossKeyActive={bossKeyActive}
                activePreset={studioSnapshot.preset}
                activeRawWorkflow={studioSnapshot.rawWorkflow}
                activeOverrides={studioSnapshot.overrides}
                pendingSubmitRecipe={pendingCommunityRecipe}
                onClearPendingSubmitRecipe={() => setPendingCommunityRecipe(null)}
                onApplyRecipeToStudio={(rec) => {
                  setPendingRecipe(rec);
                  setTab('create');
                }}
                onLoadWorkflowToStudio={(filePath, raw, targetTab) => {
                  setImportedWorkflow({ filePath, raw });
                  setTab(targetTab === 'video' ? 'video' : 'create');
                }}
                onSaveUserPreset={async (input) => {
                  await handleSaveUserPreset(input);
                }}
                onApplyPromptToStudio={(patch) => {
                  setPendingPromptPatch(patch);
                  setTab('create');
                }}
                onRecipesUpdated={handleRecipesUpdated}
                onSaveHallRepo={(repo) => void handleSaveHallRepo(repo)}
                onSaveHallConfig={(patch) => void handleSaveHallConfig(patch)}
                onNotify={notify}
              />
            )}

            {tab === 'recipes' && (
              <RecipesView
                addon={addon}
                customRecipes={customRecipes}
                recipeGroups={recipeGroups}
                activePreset={studioSnapshot.preset}
                activeRawWorkflow={studioSnapshot.rawWorkflow}
                activeOverrides={studioSnapshot.overrides}
                onApplyRecipeToStudio={(rec) => {
                  setPendingRecipe(rec);
                  setTab('create');
                }}
                onDeleteCustomRecipe={(id) => void handleDeleteCustomRecipe(id)}
                onRecipesUpdated={handleRecipesUpdated}
                onOpenCommunity={() => setTab('community')}
                onShareRecipeToCommunity={(rec) => {
                  setPendingCommunityRecipe(rec);
                  setTab('community');
                }}
                onNotify={notify}
              />
            )}

            {tab === 'models' && (
              <ModelsView
                config={config}
                scanResult={modelScan}
                loading={modelsLoading}
                depChecks={studioSnapshot.depChecks}
                bossKeyActive={bossKeyActive}
                subTabRequest={modelsSubTabRequest}
                onRefresh={() => void refreshModels()}
                onConfigSaved={(next) => {
                  setConfig(next);
                  void refreshModels();
                  void window.workbench.listUserPresets().then(setUserPresets).catch(() => {});
                }}
                onUpdatePrivacy={(patch) => void handleUpdatePrivacy(patch)}
                onApplyPromptToStudio={(patch) => {
                  setPendingPromptPatch({
                    mode: patch.mode || 'append',
                    positive: patch.positive || ''
                  });
                  setTab('create');
                }}
                onNotify={notify}
              />
            )}

            {tab === 'gallery' && (
              <GalleryView onSendToTela={sendToTela}
                telaMounted={Boolean(config?.tela?.exePath)}
                customExportDir={config?.customExportDir}
                customExportMode={config?.customExportMode}
                gallerySource={config?.gallerySource}
                onGallerySourceChange={async (nextSource) => {
                  if (!config) return;
                  try {
                    const saved = await window.workbench.saveConfig({
                      ...config,
                      gallerySource: nextSource
                    });
                    setConfig(saved);
                  } catch (err) {
                    notify('画廊目录偏好保存失败 ' + String(err));
                  }
                }}
                upscaleConfig={config?.upscale}
                comfyStatus={comfyStatus}
                privacy={config?.privacy}
                bossKeyActive={bossKeyActive}
                vaultedPaths={vaultData.artworks.map((a) => a.fullPath)}
                onToggleVaultArtwork={async (item) => {
                  const res = await window.workbench.toggleVaultArtwork({
                    fullPath: item.fullPath,
                    filename: item.filename,
                    subfolder: item.subfolder,
                    rarity: 'prism'
                  });
                  setVaultData(res.vault);
                  notify(res.added ? `已收入水晶收藏室：${item.filename}` : `已移出收藏室：${item.filename}`);
                }}
                onUpdatePrivacy={(patch) => void handleUpdatePrivacy(patch)}
                onLoadWorkflowToStudio={(filePath, raw) => {
                  setImportedWorkflow({ filePath, raw });
                  setTab('create');
                }}
                onSendToInterrogate={(filePath) => {
                  setIncomingInterrogatePath(filePath);
                  setTab('interrogate');
                }}
                onFullRecreateToStudio={(patch) => {
                  setPendingRecreatePatch(patch);
                  setTab('create');
                  notify(`已提取「${patch.label || '图片'}」全套参数注入创作页`);
                }}
                onOpenSettings={() => setTab('settings')}
                onUpscaleStarted={() => setTab('create')}
                onNotify={notify}
              />
            )}

            {tab === 'logs' && (
              <ProcessLogView
                config={config}
                comfyStatus={comfyStatus}
                logs={logs}
                onClearLogs={async () => {
                  await window.workbench.clearComfyLogs();
                  setLogs([]);
                }}
              />
            )}

            {tab === 'settings' && (
              <SettingsView
                onMountDb={mountDb}
                onOpenDictionary={() => openHub('library')}
                globalModels={modelScan}
                onGlobalRefresh={handleGlobalRefresh}
                onDiagnose={() => setDiagnosticsOpen(true)}
                config={config}
                addon={addon}
                splashVideoCount={splashVideos.length}
                initialAppUpdateInfo={appUpdateBanner}
                onAppUpdateInfoChange={(info) => {
                  if (info.ok && info.hasUpdate) setAppUpdateBanner(info);
                  else if (info.ok) setAppUpdateBanner(null);
                }}
                onPreviewSplash={() => {
                  const next = pickRandomSplashVideo(splashVideos);
                  if (next) setActiveSplash(next);
                }}
                onConfigSaved={(next) => {
                  setConfig(next);
                  void refreshModels();
                  void window.workbench.getMcpInfo().then(setMcpInfo);
                }}
                onAddonReloaded={(next) => setAddon(next)}
                onOpenAppearanceModal={() => setAppearanceOpen(true)}
                onOpenGuideModal={() => setGuideOpen(true)}
                onOpenAboutModal={() => setAboutOpen(true)}
                onOpenModelsProxy={() => {
                  setModelsSubTabRequest({ tab: 'proxy', nonce: Date.now() });
                  setTab('models');
                }}
                onNotify={notify}
              />
            )}
              </div>
            )}
          </main>
        </div>
      </div>

      <AppearanceModal
        open={appearanceOpen}
        appearance={appearance}
        onChange={(next) => void handleAppearanceChange(next)}
        onClose={() => setAppearanceOpen(false)}
      />

      <GuideModal
        open={guideOpen}
        appVersion={appVersion}
        onClose={() => setGuideOpen(false)}
        onOpenAbout={() => setAboutOpen(true)}
      />

      {diagnosticsOpen && <EnvDiagnosticsModal onClose={() => setDiagnosticsOpen(false)} />}
      <AboutModal open={aboutOpen} appVersion={appVersion} onClose={() => setAboutOpen(false)} />
      <AuthorRecommendedModal open={recommendationOpen} onClose={() => setRecommendationOpen(false)} />

      <NekoMascot
        visible={config?.showMascot !== false}
        poppedOut={mascotPoppedOut}
        comfyStatus={comfyStatus}
        genEvent={genEvent}
        isGenerating={studioIsGenerating}
        onPopOut={() => void window.workbench.openMascotWindow()}
      />

      <Toast message={toastMsg} />

      {activeSplash && (
        <SplashOverlay
          video={activeSplash}
          volume={config?.splash?.volume ?? 0.35}
          onFinish={handleSplashFinish}
        />
      )}
    </div>
  );
}
