import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bone,
  BookMarked,
  BookmarkPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Dices,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileJson,
  Film,
  FlaskConical,
  FolderOpen,
  Gem,
  GripVertical,
  History,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  Lock,
  Maximize2,
  Pin,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanEye,
  Search,
  Settings,
  Sparkles,
  Square,
  Star,
  Trash2,
  Unlock,
  Upload,
  X
} from 'lucide-react';
import {
  clearPromptHistory,
  clearRecentImported,
  deleteWorkflowDraft,
  getWorkflowDraftKey,
  loadSessionDraft,
  loadWorkflowDraft,
  MAX_RECENT_IMPORTED,
  patchSessionDraft,
  pushPromptHistory,
  pushRecentImported,
  pushRecentImportedBatch,
  removePromptHistory,
  removeRecentImported,
  saveWorkflowDraft,
  type RecentImportedWorkflow
} from '../../core/draftStore';
import {
  buildModelSearchLinks,
  K2_CHALK_LORA_QUARK_URL,
  type OnlineModelMatch
} from '../../core/modelLookup';
import {
  BUILTIN_BASE_MODEL_LABELS,
  areModelFamiliesCompatible,
  classifyBaseModelName,
  getTaskCategoryShortLabel,
  inferFolderFamilyKey,
  matchCustomBaseModelRule,
  inferModelFamilyKey
} from '../../core/baseModelClassifier';
import {
  buildMossLayoutPromptJson,
  inferCanvasResolution,
  type MossLayoutBox
} from '../../core/mossLayout';
import { generateSmartNegative } from '../../core/promptForgeEngine';
import { evaluateQwen21Guardrails, prependQwen21TriggerPrefix } from '../../core/qwen21Guardrails';
import {
  detectWorkflowBaseModel,
  extractEditableControls,
  inferWorkflowTaskCategory,
  matchModelFilename
} from '../../core/workflowCompiler';
import { mergeTagsIntoPrompt } from '../../core/promptForgeEngine';
import {
  isModelInNsfwVault,
  isPathInNsfwGallery,
  isPromptLikelyNsfw,
  normalizePrivacyKey
} from '../../core/privacyHelper';
import type {
  BaseModelRule,
  ComfyLiveObjectInfo,
  ComfyStatus,
  CustomRecipe,
  EditableControl,
  FullRecreatePatch,
  GalleryItem,
  GenerationEvent,
  K2PluginInstallProgress,
  K2PluginStatus,
  LoraCatalogEntry,
  LoraRecipe,
  McpK2EditorialInput,
  ModelScanResult,
  OutputImageRef,
  PowerLoraSlot,
  PresetCoverMap,
  PrivacyConfig,
  PrivacyMaskMode,
  PrivateAddonState,
  RunHistoryItem,
  UpscaleConfig,
  WorkflowCategory,
  WorkflowDepCheckItem,
  WorkflowNodeCheckResult,
  WorkflowOverrides,
  WorkflowPreset
} from '../../shared/types';
import { bindCharacterLora } from '../../shared/types';
import { BatchSweepModal } from './BatchSweepModal';
import { DynamicNodeCard, DynamicNodeModules } from './DynamicNodeModules';
import { InpaintMaskModal } from './InpaintMaskModal';
import { K2EditorialModal, NO_CHAR_ID } from './K2EditorialModal';
import { MultiRefSlotsPanel } from './MultiRefSlotsPanel';
import { MossLayoutCanvas } from './MossLayoutCanvas';
import { PrivacyMedia } from './PrivacyMedia';
import { PromptAssistDrawer } from './PromptAssistDrawer';
import { PrecisionSlider, SectionLabel, ToggleSwitch, toMediaUrl } from './ui';
import { SearchableSelect } from './SearchableSelect';

export type StudioWorkspaceMode = 'create' | 'video';

const globalStyleKey = 'neko_studio_global_style_v1';
type StylePosition = 'prefix' | 'suffix';

function readGlobalStyle() {
  try {
    const saved = JSON.parse(localStorage.getItem(globalStyleKey) || '{}');
    return {
      globalStylePrompt: typeof saved.globalStylePrompt === 'string' ? saved.globalStylePrompt : '',
      globalStyleEnabled: saved.globalStyleEnabled !== false,
      globalStylePosition: saved.globalStylePosition === 'suffix' ? 'suffix' as const : 'prefix' as const
    };
  } catch {
    return { globalStylePrompt: '', globalStyleEnabled: true, globalStylePosition: 'prefix' as const };
  }
}

export function mergeGlobalStyleTrigger(basePrompt: string, trigger: string, position: StylePosition): string {
  if (!trigger.trim()) return basePrompt;
  function merge(text: string) {
    const seen = new Set(text.split(',').map(word => word.trim().toLowerCase()));
    const extra = trigger.split(',').map(word => word.trim()).filter(word => {
      const key = word.toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).join(', ');
    if (!extra) return text;
    const parts = position === 'prefix' ? [extra, text.trim()] : [text.trim(), extra];
    return parts.filter(Boolean).join(', ');
  }
  if (basePrompt.trim().startsWith('{')) {
    try {
      const doc = JSON.parse(basePrompt);
      if (typeof doc.summary?.caption === 'string') {
        doc.summary.caption = merge(doc.summary.caption);
        return JSON.stringify(doc);
      }
    } catch { /* Free-form prompts can also start with a brace. */ }
  }
  return merge(basePrompt);
}

interface Props {
  onSendToTela: (file:string,mode:'fl2va'|'ref2va') => void;
  active: boolean;
  workspaceMode: StudioWorkspaceMode;
  addon: PrivateAddonState | null;
  userPresets: WorkflowPreset[];
  builtinPresets: WorkflowPreset[];
  comfyStatus: ComfyStatus;
  genEvent: GenerationEvent | null;
  inputDir: string;
  customExportDir?: string;
  customExportMode?: 'off' | 'move' | 'copy';
  onExportChange: (dir: string, mode: 'off' | 'move' | 'copy') => Promise<void>;
  showNsfwPromptTags: boolean;
  onToggleShowNsfw?: (next: boolean) => void;
  upscaleConfig?: UpscaleConfig;
  modelScan: ModelScanResult | null;
  baseModelRules?: BaseModelRule[];
  loraFamilyOverrides?: Record<string, string>;
  onLoraFamilyChange: (key: string, family: string) => void;
  customRecipes: CustomRecipe[];
  recipeGroups: string[];
  favoriteLoras: string[];
  privacy?: PrivacyConfig;
  bossKeyActive?: boolean;
  onToggleFavoriteLora: (loraName: string) => void;
  onUpdatePrivacy?: (patch: Partial<PrivacyConfig>) => void;
  onAutoMarkNsfwPaths?: (paths: string[]) => void;
  externalWorkflow: { filePath: string; raw: unknown } | null;
  pendingRecipe: LoraRecipe | null;
  pendingPresetId?: string | null;
  pendingK2Patch?: McpK2EditorialInput | null;
  pendingRecreatePatch?: FullRecreatePatch | null;
  pendingPromptPatch: {
    promptSize?: [number, number];
    layoutSize?: [number, number];
    nodeId?: string;
    mode: 'replace' | 'append' | 'style';
    positive: string;
    negative?: string;
  } | null;
  vaultedPaths?: string[];
  onToggleVaultArtworkPath?: (fullPath: string, filename?: string) => void;
  onSaveModelAlias?: (sourceName: string, targetName: string) => Promise<void> | void;
  onGeneratingChange?: (generating: boolean) => void;
  onClearExternalWorkflow: () => void;
  onClearPendingRecipe: () => void;
  onClearPendingPresetId?: () => void;
  onClearPendingK2Patch?: () => void;
  onClearPendingRecreatePatch?: () => void;
  onClearPendingPromptPatch: () => void;
  onOpenCraft: (nodeId: string) => void;
  onOpenDanbooru?: (nodeId: string) => void;
  libraryPath?: string;
  onMountLibrary?: (path: string) => void;
  onOpenInterrogate: () => void;
  onWorkflowSnapshotChange: (snapshot: {
    preset: WorkflowPreset | null;
    rawWorkflow: unknown;
    overrides: WorkflowOverrides;
    depChecks: WorkflowDepCheckItem[];
  }) => void;
  onSaveUserPreset: (input: {
    name: string;
    category: WorkflowCategory;
    badge?: string;
    description?: string;
    baseModel?: string;
    rawWorkflow: unknown;
  }) => void;
  onDeleteUserPreset: (id: string) => void;
  onSaveCustomRecipe: (recipe: CustomRecipe) => Promise<void> | void;
  onRecipesUpdated: (recipes: CustomRecipe[], groups?: string[]) => void;
  onRefreshModels: () => Promise<void> | void;
  onStartComfy: () => void;
  onAttachComfy: () => void;
  onGoToModels: () => void;
  onOpenGallery: () => void;
  onOpenSettings?: () => void;
  onNotify: (msg: string) => void;
}

const CREATE_SUBMODES: Array<{ id: WorkflowCategory; label: string }> = [
  { id: 'txt2img', label: '文生图' },
  { id: 'img2img', label: '图生图' },
  { id: 'edit', label: '图像编辑' },
  { id: 'replace', label: '替换背景·人物' }
];

const DEFAULT_ASPECT_OPTIONS = [
  { value: '16:9 (Widescreen)', label: '16:9', w: 18, h: 10 },
  { value: '9:16 (Portrait Widescreen)', label: '9:16', w: 10, h: 18 },
  { value: '4:3 (Standard)', label: '4:3', w: 16, h: 12 },
  { value: '3:4 (Portrait Standard)', label: '3:4', w: 12, h: 16 },
  { value: '1:1 (Square)', label: '1:1', w: 14, h: 14 },
  { value: '3:2 (Photo)', label: '3:2', w: 16, h: 11 },
  { value: '2:3 (Portrait Photo)', label: '2:3', w: 11, h: 16 },
  { value: '21:9 (Ultrawide)', label: '21:9', w: 19, h: 8 }
];

const DEFAULT_MEGAPIXELS = ['1.0', '1.5', '2.0'];

function buildAspectOptionItem(optValue: string): { value: string; label: string; w: number; h: number } {
  const m = optValue.trim().match(/^(\d+)\s*:\s*(\d+)/);
  if (m) {
    const rw = Math.max(1, Number(m[1]));
    const rh = Math.max(1, Number(m[2]));
    const label = `${rw}:${rh}`;
    const maxDim = 18;
    const scale = maxDim / Math.max(rw, rh);
    return {
      value: optValue,
      label,
      w: Math.max(7, Math.round(rw * scale)),
      h: Math.max(7, Math.round(rh * scale))
    };
  }
  return { value: optValue, label: optValue.split(' ')[0] || optValue, w: 14, h: 14 };
}

function formatLoraForPanel(loraPath: string, loaderKind?: 'rgthree' | 'lora_manager'): string {
  if (loaderKind === 'lora_manager') {
    const base = loraPath.split(/[\\/]/).pop() || loraPath;
    return base.replace(/\.(safetensors|ckpt|pt|pth|bin)$/i, '');
  }
  return loraPath;
}

function inferCategory(p: WorkflowPreset): WorkflowCategory {
  if (p.category) return p.category;
  if (p.family === 'moss') return 'moss';
  const n = `${p.name} ${p.description}`.toLowerCase();
  if (n.includes('换人') || n.includes('换背景')) return 'replace';
  if (n.includes('视频') || (n.includes('h3') && !n.includes('双图编辑'))) return 'video';
  if (n.includes('双图编辑') || n.includes('编辑')) return 'edit';
  if (n.includes('超分') || n.includes('导入') || n.includes('吸画风') || n.includes('参考图')) {
    return 'img2img';
  }
  return 'txt2img';
}

function normalizeLegacySeriesFilter(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s || s === 'all') return 'all';
  if (s === 'krea2') return 'Krea2 / Kroma';
  if (s === 'moss') return 'MOSS';
  return s;
}

function joinInputMedia(inputDir: string, filename: string): string {
  if (!filename) return '';
  if (filename.startsWith('data:')) return filename;
  if (/^[A-Za-z]:[\\/]/.test(filename)) return toMediaUrl(filename);
  if (!inputDir) return '';
  const sep = inputDir.endsWith('\\') || inputDir.endsWith('/') ? '' : '\\';
  return toMediaUrl(`${inputDir}${sep}${filename}`);
}

function normalizeLoraFavKey(raw: string): string {
  return String(raw || '')
    .replace(/\\/g, '/')
    .trim()
    .toLowerCase();
}

function PresetNotices({ preset }: { preset: WorkflowPreset | null }) {
  const license = preset?.licenseNotice?.trim();
  const hardware = preset?.hardwareAlert?.trim();
  if (!license && !hardware) return null;
  return (
    <div className="studio-preset-notices" role="note" aria-label="当前预设提示">
      {license && (
        <div>
          <span className="pill pill-violet">{preset?.licenseTag?.trim() || '授权说明'}</span>
          <span>{license}</span>
        </div>
      )}
      {hardware && (
        <div>
          <span className="pill pill-amber"><AlertTriangle size={12} /> 内存提醒</span>
          <span>{hardware}</span>
        </div>
      )}
    </div>
  );
}

export const StudioView: React.FC<Props> = ({
  onSendToTela,
  active,
  workspaceMode,
  addon,
  userPresets,
  builtinPresets,
  comfyStatus,
  genEvent: _genEvent,
  inputDir,
  customExportDir = '', customExportMode = 'off', onExportChange,
  showNsfwPromptTags,
  onToggleShowNsfw,
  libraryPath,
  onMountLibrary,
  upscaleConfig,
  modelScan,
  baseModelRules = [],
  loraFamilyOverrides,
  onLoraFamilyChange,
  customRecipes,
  recipeGroups,
  favoriteLoras,
  privacy,
  bossKeyActive = false,
  onToggleFavoriteLora,
  onUpdatePrivacy,
  onAutoMarkNsfwPaths,
  externalWorkflow,
  pendingRecipe,
  pendingPresetId,
  pendingK2Patch,
  pendingRecreatePatch,
  pendingPromptPatch,
  vaultedPaths = [],
  onToggleVaultArtworkPath,
  onSaveModelAlias,
  onGeneratingChange,
  onClearExternalWorkflow,
  onClearPendingRecipe,
  onClearPendingPresetId,
  onClearPendingK2Patch,
  onClearPendingRecreatePatch,
  onClearPendingPromptPatch,
  onOpenCraft,
  onOpenDanbooru,
  onOpenInterrogate,
  onWorkflowSnapshotChange,
  onSaveUserPreset,
  onDeleteUserPreset,
  onSaveCustomRecipe,
  onRecipesUpdated,
  onRefreshModels,
  onStartComfy,
  onAttachComfy,
  onGoToModels,
  onOpenGallery,
  onOpenSettings,
  onNotify
}) => {
  const [globalStyle, setGlobalStyle] = useState(readGlobalStyle);
  const { globalStylePrompt, globalStyleEnabled, globalStylePosition } = globalStyle;
  useEffect(() => {
    try { localStorage.setItem(globalStyleKey, JSON.stringify(globalStyle)); }
    catch { /* Keep the current session usable when storage is unavailable. */ }
  }, [globalStyle]);
  const [initialSession] = useState(() => loadSessionDraft());
  const [createSubmode, setCreateSubmode] = useState<WorkflowCategory>(
    initialSession.createSubmode || 'txt2img'
  );
  const [txtSeriesFilter, setTxtSeriesFilter] = useState<string>(
    normalizeLegacySeriesFilter(initialSession.txtSeriesFilter)
  );
  const bootRestoredRef = useRef(false);
  const lastRecipeBaseModelNodeRef = useRef<string | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<WorkflowPreset | null>(null);
  const [rawWorkflow, setRawWorkflow] = useState<unknown>(null);
  const [controls, setControls] = useState<EditableControl[]>([]);
  const [overrides, setOverrides] = useState<WorkflowOverrides>({});
  const [randomSeedNodes, setRandomSeedNodes] = useState<Record<string, boolean>>({});
  const [uploadedImages, setUploadedImages] = useState<
    Record<string, { localPath: string; previewUrl: string }>
  >({});
  const [uploadedVideos, setUploadedVideos] = useState<
    Record<string, { localPath: string; filename: string }>
  >({});
  const [poseCapturedPreview, setPoseCapturedPreview] = useState<Record<string, string>>({});
  const [depChecks, setDepChecks] = useState<WorkflowDepCheckItem[]>([]);
  const [bypassModelLock, setBypassModelLock] = useState(false);
  const [bypassNodeLock, setBypassNodeLock] = useState(false);

  const [showModelSwitcher, setShowModelSwitcher] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showNegative, setShowNegative] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);

  const [loraSearch, setLoraSearch] = useState('');
  const [loraCategory, setLoraCategory] = useState('全部');
  const [onlyActiveLoras, setOnlyActiveLoras] = useState(false);
  const [onlyFavLoras, setOnlyFavLoras] = useState(false);
  const [favFirstView, setFavFirstView] = useState(false);
  const [draggingLoraPos, setDraggingLoraPos] = useState<{ nodeId: string; pos: number } | null>(
    null
  );
  const [dragOverLoraPos, setDragOverLoraPos] = useState<{ nodeId: string; pos: number } | null>(
    null
  );
  const [recipeGroupFilter, setRecipeGroupFilter] = useState<string>('ALL');
  const [appliedRecipeId, setAppliedRecipeId] = useState<string | null>(null);
  const [savingRecipeOpen, setSavingRecipeOpen] = useState(false);
  const [newRecipeName, setNewRecipeName] = useState('');
  const [newRecipeGroup, setNewRecipeGroup] = useState('');
  const [attachPreviewOnSave, setAttachPreviewOnSave] = useState(true);
  const [addingLoraNodeId, setAddingLoraNodeId] = useState<string | null>(null);
  const [addLoraSearch, setAddLoraSearch] = useState('');
  const [newLoraSelection, setNewLoraSelection] = useState('');
  const [newLoraStrength, setNewLoraStrength] = useState(0.8);
  const [singleLoraFilter, setSingleLoraFilter] = useState('');

  const [isGenerating, setIsGenerating] = useState(false);
  const [statusText, setStatusText] = useState('已就绪');
  const [progressInfo, setProgressInfo] = useState<{
    nodeTitle: string;
    value: number;
    max: number;
  } | null>(null);
  const [livePreviewUrl, setLivePreviewUrl] = useState<string>('');
  const [livePreviewIsVideo, setLivePreviewIsVideo] = useState(false);
  const [outputs, setOutputs] = useState<OutputImageRef[]>([]);
  const [recentGallery, setRecentGallery] = useState<GalleryItem[]>([]);
  const [selectedOutputKey, setSelectedOutputKey] = useState('');
  const [lastStats, setLastStats] = useState<string>('');
  const [queueError, setQueueError] = useState<string>('');
  const [zoomScale, setZoomScale] = useState<1 | 1.35>(1);
  const [upscaleScale, setUpscaleScale] = useState<number>(upscaleConfig?.defaultScale ?? 2.0);
  const [upscaling, setUpscaling] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxZoom, setLightboxZoom] = useState<1 | 1.5 | 2>(1);
  const [runHistory, setRunHistory] = useState<RunHistoryItem[]>(() =>
    (initialSession.runHistory || []).map((item) =>
      item.status === 'running'
        ? { ...item, status: item.elapsedSec != null ? 'done' : 'error' }
        : item
    )
  );
  const [promptHistory, setPromptHistory] = useState<string[]>(initialSession.promptHistory || []);
  const [recentImported, setRecentImported] = useState<RecentImportedWorkflow[]>(
    initialSession.recentImported || []
  );
  const [promptHistoryOpen, setPromptHistoryOpen] = useState(false);
  const [promptAssistOpen, setPromptAssistOpen] = useState(false);
  const [promptAssistTargetNodeId, setPromptAssistTargetNodeId] = useState<string | null>(null);
  const [promptAssistInitialDraft, setPromptAssistInitialDraft] = useState<{
    kind: 'preset' | 'template';
    tags: string;
    negative: string;
  } | null>(null);
  const [k2ModalOpen, setK2ModalOpen] = useState(false);
  const [k2TargetPromptNodeId, setK2TargetPromptNodeId] = useState<string | null>(null);
  const [hiddenPresetIds, setHiddenPresetIds] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('neko_hidden_preset_ids_v1') || '[]');
      return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });
  const [pinnedNodeMap, setPinnedNodeMap] = useState<Record<string, string[]>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('neko_pinned_nodes_v2') || '{}');
      return saved && typeof saved === 'object' && !Array.isArray(saved)
        ? (saved as Record<string, string[]>)
        : {};
    } catch {
      return {};
    }
  });
  const [nodeCheck, setNodeCheck] = useState<WorkflowNodeCheckResult | null>(null);
  const [k2Status, setK2Status] = useState<K2PluginStatus | null>(null);
  const [k2Progress, setK2Progress] = useState<K2PluginInstallProgress | null>(null);
  const [k2Busy, setK2Busy] = useState(false);
  const activePromptIdRef = useRef<string | null>(null);
  const completedPromptIdsRef = useRef<Set<string>>(new Set());
  const [presetCovers, setPresetCovers] = useState<PresetCoverMap>({});
  const [sidecarCovers, setSidecarCovers] = useState<PresetCoverMap>({});
  const [nodeRefresh, setNodeRefresh] = useState(0);
  useEffect(() => {
    const refresh = () => setNodeRefresh((v) => v + 1);
    window.addEventListener('comfy-nodes-refreshed', refresh);
    return () => window.removeEventListener('comfy-nodes-refreshed', refresh);
  }, []);
  const [liveObjectInfo, setLiveObjectInfo] = useState<ComfyLiveObjectInfo | null>(null);
  const [selectedLocalPreviewPath, setSelectedLocalPreviewPath] = useState<string>('');
  const [studioCtxMenu, setStudioCtxMenu] = useState<{
    x: number;
    y: number;
    fullPath: string;
    filename: string;
    isVideo: boolean;
  } | null>(null);
  const [dragTargetId, setDragTargetId] = useState<string | null>(null);
  const [maskTarget, setMaskTarget] = useState<Extract<EditableControl, { kind: 'image' }> | null>(null);
  const [maskedImageNodes, setMaskedImageNodes] = useState<Record<string, boolean>>({});
  const [enabledImageNodes, setEnabledImageNodes] = useState<Record<string, boolean>>({});
  const [savingPresetOpen, setSavingPresetOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetCat, setNewPresetCat] = useState<WorkflowCategory>('txt2img');
  const [newPresetBaseModel, setNewPresetBaseModel] = useState('');
  const [onlineModelMatches, setOnlineModelMatches] = useState<Record<string, OnlineModelMatch[]>>({});
  const [lookingUpModels, setLookingUpModels] = useState(false);
  const [mossLayoutOpen, setMossLayoutOpen] = useState(false);
  const [mossLayoutEnabled, setMossLayoutEnabled] = useState(false);
  const [mossBoxes, setMossBoxes] = useState<MossLayoutBox[]>([]);
  const [batchSweepOpen, setBatchSweepOpen] = useState(false);

  const allPresets = useMemo(() => {
    const merged = [...userPresets, ...builtinPresets, ...(addon?.presets ?? [])];
    const seen = new Set<string>();
    return merged.filter((p) => {
      if (seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
  }, [userPresets, builtinPresets, addon?.presets]);

  const resolvePresetBaseModel = (p: WorkflowPreset): string => {
    if (p.baseModel && p.baseModel !== '未分类') return p.baseModel;
    if (p.family === 'krea2') return 'Krea2 / Kroma';
    if (p.family === 'moss') return 'MOSS';
    if (p.family === 'h3') return 'MiniMax H3';
    const guessed = classifyBaseModelName(`${p.name} ${p.badge}`, baseModelRules).baseModel;
    return guessed !== '未分类' ? guessed : '';
  };

  const modeBasePresets = useMemo(() => {
    const base = allPresets.filter((p) => !hiddenPresetIds.includes(p.id));
    if (workspaceMode === 'video') {
      return base.filter((p) => {
        const cat = inferCategory(p);
        return cat === 'video' || cat === 'replace';
      });
    }
    if (createSubmode === 'txt2img') {
      return base.filter((p) => {
        const cat = inferCategory(p);
        return cat === 'txt2img' || cat === 'moss';
      });
    }
    return base.filter((p) => inferCategory(p) === createSubmode);
  }, [allPresets, hiddenPresetIds, workspaceMode, createSubmode]);

  const availableSeriesPartitions = useMemo(() => {
    const countMap = new Map<string, number>();
    for (const p of modeBasePresets) {
      const bm = resolvePresetBaseModel(p);
      if (!bm) continue;
      countMap.set(bm, (countMap.get(bm) || 0) + 1);
    }
    if (selectedPreset?.source === 'imported') {
      const impCat = inferCategory(selectedPreset);
      const matchesMode =
        workspaceMode === 'video'
          ? impCat === 'video' || impCat === 'replace'
          : createSubmode === 'txt2img'
            ? impCat === 'txt2img' || impCat === 'moss'
            : impCat === createSubmode;
      if (matchesMode) {
        const impBm = resolvePresetBaseModel(selectedPreset);
        if (impBm && !countMap.has(impBm)) {
          countMap.set(impBm, 1);
        }
      }
    }
    return Array.from(countMap.entries())
      .map(([baseModel, count]) => ({ baseModel, count }))
      .sort((a, b) => {
        const ai = BUILTIN_BASE_MODEL_LABELS.indexOf(a.baseModel);
        const bi = BUILTIN_BASE_MODEL_LABELS.indexOf(b.baseModel);
        if (ai >= 0 && bi >= 0) return ai - bi;
        if (ai >= 0) return -1;
        if (bi >= 0) return 1;
        return b.count - a.count;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeBasePresets, selectedPreset, workspaceMode, createSubmode, baseModelRules]);

  const visiblePresets = useMemo(() => {
    if (txtSeriesFilter === 'all') return modeBasePresets;
    const validFilter = availableSeriesPartitions.some((p) => p.baseModel === txtSeriesFilter);
    if (!validFilter) return modeBasePresets;
    return modeBasePresets.filter((p) => resolvePresetBaseModel(p) === txtSeriesFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeBasePresets, txtSeriesFilter, availableSeriesPartitions, baseModelRules]);

  useEffect(() => {
    if (
      txtSeriesFilter !== 'all' &&
      availableSeriesPartitions.length > 0 &&
      !availableSeriesPartitions.some((p) => p.baseModel === txtSeriesFilter)
    ) {
      setTxtSeriesFilter('all');
    }
  }, [txtSeriesFilter, availableSeriesPartitions]);

  const handleRemovePreset = (p: WorkflowPreset) => {
    const isActive = selectedPreset?.id === p.id;
    const isUserSaved = p.source === 'core' && p.id.startsWith('user-');
    if (isUserSaved) {
      onDeleteUserPreset(p.id);
    } else {
      setHiddenPresetIds((prev) => {
        if (prev.includes(p.id)) return prev;
        const next = [...prev, p.id];
        localStorage.setItem('neko_hidden_preset_ids_v1', JSON.stringify(next));
        return next;
      });
      onNotify(`已从列表移除预设「${p.name}」（可点击“恢复已移除预设”找回）`);
    }
    if (isActive) {
      const fallback = visiblePresets.find((item) => item.id !== p.id);
      if (fallback) void handleSelectPreset(fallback);
    }
  };

  const handleRestoreHiddenPresets = () => {
    setHiddenPresetIds([]);
    localStorage.removeItem('neko_hidden_preset_ids_v1');
    onNotify('已恢复全部被移除的预设');
  };

  const showR18InStudio = Boolean(privacy?.nsfwVaultEnabled && !bossKeyActive);

  const nsfwModelKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const item of modelScan?.items || []) {
      if (isModelInNsfwVault(item, privacy)) {
        for (const k of [item.relativePath, item.name, item.fullPath, item.id]) {
          const nk = normalizePrivacyKey(k);
          if (nk) set.add(nk);
        }
      }
    }
    return set;
  }, [modelScan, privacy]);

  const isStudioModelNsfw = (modelPathOrName: string): boolean => {
    const nk = normalizePrivacyKey(modelPathOrName);
    if (!nk) return false;
    const stem = nk.split('/').pop() || nk;
    if (nsfwModelKeySet.has(nk) || nsfwModelKeySet.has(stem)) return true;
    return isModelInNsfwVault({ id: modelPathOrName, relativePath: modelPathOrName }, privacy);
  };

  const localModelOptions = useMemo(() => {
    const visibleModels = (modelScan?.items || []).filter(
      (m) => showR18InStudio || !isModelInNsfwVault(m, privacy)
    );
    const diffusion = visibleModels
      .filter((m) => m.category === 'diffusion')
      .map((m) => m.relativePath);
    const checkpoints = visibleModels
      .filter((m) => m.category === 'checkpoints')
      .map((m) => m.relativePath);
    const text_encoders = visibleModels
      .filter((m) => m.category === 'text_encoders')
      .map((m) => m.relativePath);
    const vae = visibleModels
      .filter((m) => m.category === 'vae')
      .map((m) => m.relativePath);
    return { diffusion, checkpoints, text_encoders, vae };
  }, [modelScan, privacy, showR18InStudio]);

  const favoriteLoraSet = useMemo(
    () => new Set(favoriteLoras.map((f) => normalizeLoraFavKey(f)).filter(Boolean)),
    [favoriteLoras]
  );

  const isLoraFavorited = (loraName: string): boolean => {
    const full = normalizeLoraFavKey(loraName);
    const stem = full.split('/').pop() || full;
    return favoriteLoraSet.has(full) || favoriteLoraSet.has(stem);
  };

  const { availableLoraOptions, hiddenNsfwLoraCount } = useMemo(() => {
    let hiddenNsfwLoraCount = 0;
    const merged: string[] = [];
    const seen = new Set<string>();
    const pushName = (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      const key = clean.replace(/\\/g, '/').toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      if (!showR18InStudio && isStudioModelNsfw(clean)) {
        hiddenNsfwLoraCount++;
        return;
      }
      merged.push(clean);
    };
    for (const n of liveObjectInfo?.loraNames || []) pushName(n);
    for (const m of modelScan?.items || []) {
      if (m.category === 'loras') pushName(m.relativePath);
    }
    merged.sort((a, b) => {
      const aFav = isLoraFavorited(a) ? 0 : 1;
      const bFav = isLoraFavorited(b) ? 0 : 1;
      return aFav - bFav;
    });
    return { availableLoraOptions: merged, hiddenNsfwLoraCount };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveObjectInfo?.loraNames, modelScan, favoriteLoraSet, showR18InStudio, nsfwModelKeySet]);

  const hiddenLoraHint = hiddenNsfwLoraCount > 0 && !showR18InStudio && !bossKeyActive && (
    <div className="compact-actions">
      <span className="pill pill-amber">已因隐私设置隐藏 {hiddenNsfwLoraCount} 支含敏感词 LoRA</span>
      <button className="btn btn-sm" onClick={() => onUpdatePrivacy?.({ nsfwVaultEnabled: true })}>
        开启私密库显示
      </button>
    </div>
  );

  const [onlyCurrentFamily, setOnlyCurrentFamily] = useState(true);
  const loraPathKey = (name: string) => name.replace(/\\/g, '/').trim().toLowerCase();
  const familyLabels = Array.from(new Set([
    ...BUILTIN_BASE_MODEL_LABELS, ...baseModelRules.map((rule) => rule.name.trim())
  ]));
  const { remaining, familyHidden, familyLabel, allSelected } = useMemo(() => {
    const panel = controls.find((c) => c.kind === 'lora_panel' && c.nodeId === addingLoraNodeId);
    if (!addingLoraNodeId || panel?.kind !== 'lora_panel') {
      return { remaining: [], familyHidden: 0, familyLabel: '', allSelected: false };
    }
    const primary = controls.find((c) => c.kind === 'model' &&
      (c.modelBucket === 'diffusion' || c.modelBucket === 'checkpoints' ||
        /^(unet|checkpoint|diffusionmodel)/i.test(c.nodeType)));
    const metadata = new Map(modelScan?.items.map((m) => [loraPathKey(m.relativePath), m.baseModel]));
    const detect = (name: string) => {
      const file = name.split(/[\\/]/).pop() || name;
      for (const source of [file, name]) {
        const custom = matchCustomBaseModelRule(source, baseModelRules);
        if (custom) return custom.name.trim();
        const key = inferModelFamilyKey(source);
        if (key !== 'unknown') return BUILTIN_BASE_MODEL_LABELS.find((v) => inferModelFamilyKey(v) === key) || source;
      }
      const label = metadata.get(loraPathKey(name)) || '';
      return familyLabels.includes(label) || inferModelFamilyKey(label) !== 'unknown' ? label : '';
    };
    let familyLabel = '';
    if (primary?.kind === 'model') {
      const field = primary.fieldName || (primary.modelBucket === 'checkpoints' ||
        primary.nodeType.startsWith('Checkpoint') ? 'ckpt_name' : 'unet_name');
      familyLabel = detect(String(overrides[primary.nodeId]?.[field] ?? primary.modelName ?? ''));
    }
    const selected = new Set((overrides.loraPanels?.[addingLoraNodeId] ?? panel.slots)
      .map((slot) => loraPathKey(formatLoraForPanel(slot.lora, panel.loaderKind))));
    const compatible = onlyCurrentFamily && familyLabel ? availableLoraOptions.filter((name) => {
      const label = loraFamilyOverrides?.[loraPathKey(name)] || detect(name);
      if (!label) return true;
      if ([label, familyLabel].some((v) => inferModelFamilyKey(v) === 'unknown')) {
        return label.toLowerCase() === familyLabel.toLowerCase();
      }
      return areModelFamiliesCompatible(familyLabel, label);
    }) : availableLoraOptions;
    const remaining = compatible.filter((name) =>
      !selected.has(loraPathKey(formatLoraForPanel(name, panel.loaderKind))));
    return { remaining, familyHidden: availableLoraOptions.length - compatible.length,
      familyLabel, allSelected: compatible.length > 0 && remaining.length === 0 };
  }, [addingLoraNodeId, controls, overrides, availableLoraOptions, onlyCurrentFamily,
    modelScan, baseModelRules, loraFamilyOverrides]);

  const filteredAddLoraOptions = useMemo(() => {
    const tokens = addLoraSearch
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length === 0) return remaining;
    return remaining.filter((opt) => {
      const hay = opt.replace(/\\/g, '/').toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [remaining, addLoraSearch]);

  useEffect(() => {
    if (!addingLoraNodeId) return;
    if (
      filteredAddLoraOptions.length > 0 &&
      !filteredAddLoraOptions.includes(newLoraSelection)
    ) {
      setNewLoraSelection(filteredAddLoraOptions[0]);
    }
  }, [addingLoraNodeId, filteredAddLoraOptions, newLoraSelection]);

  useEffect(() => {
    if (upscaleConfig?.defaultScale != null) {
      setUpscaleScale(upscaleConfig.defaultScale);
    }
  }, [upscaleConfig?.defaultScale]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

  const movingOutputs = Boolean(customExportDir && customExportMode === 'move');
  const exportActive = Boolean(customExportDir && customExportMode !== 'off');
  const refreshRecentGallery = async () => {
    try {
      const res = await window.workbench.listGallery('', movingOutputs ? 'custom' : 'output');
      setRecentGallery(res.items.slice(0, 8));
    } catch {
      // ignore gallery load errors
    }
  };

  useEffect(() => {
    void refreshRecentGallery();
  }, [nodeRefresh, movingOutputs, customExportDir]);

  useEffect(() => {
    void window.workbench.listPresetCovers().then(setPresetCovers).catch(() => {});
    void window.workbench.getK2PluginStatus().then(setK2Status).catch(() => {});
    void window.workbench
      .getRecentImported()
      .then((diskList) => {
        if (!Array.isArray(diskList) || diskList.length === 0) {
          const curLocal = loadSessionDraft().recentImported || [];
          if (curLocal.length > 0) {
            void window.workbench.saveRecentImported(curLocal).catch(() => {});
          }
          return;
        }
        const localList = loadSessionDraft().recentImported || [];
        const byPath = new Map<string, RecentImportedWorkflow>();
        for (const item of [...localList, ...diskList]) {
          if (!item?.filePath) continue;
          const prev = byPath.get(item.filePath);
          if (!prev || (item.openedAt || 0) > (prev.openedAt || 0)) {
            byPath.set(item.filePath, item);
          }
        }
        const merged = Array.from(byPath.values())
          .sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0))
          .slice(0, MAX_RECENT_IMPORTED);
        patchSessionDraft({ recentImported: merged });
        setRecentImported(merged);
        if (merged.length !== diskList.length) {
          void window.workbench.saveRecentImported(merged).catch(() => {});
        }
      })
      .catch(() => {});
    const offK2 = window.workbench.onK2InstallProgress((p) => {
      setK2Progress(p);
      if (p.stage === 'done' || p.stage === 'error') {
        void window.workbench.getK2PluginStatus().then(setK2Status).catch(() => {});
      }
    });
    const onRecentUpdated = () => {
      setRecentImported(loadSessionDraft().recentImported || []);
    };
    window.addEventListener('workbench-recent-imported-updated', onRecentUpdated);
    return () => {
      offK2();
      window.removeEventListener('workbench-recent-imported-updated', onRecentUpdated);
    };
  }, []);

  useEffect(() => {
    if (!allPresets.length) return;
    let active = true;
    void Promise.all(
      allPresets.map(async (p) => {
        const sc = await window.workbench.resolvePresetSidecarCover(p.filePath).catch(() => '');
        return [p.id, sc] as const;
      })
    ).then((pairs) => {
      if (!active) return;
      const map: PresetCoverMap = {};
      for (const [id, sc] of pairs) {
        if (sc) map[id] = sc;
      }
      setSidecarCovers(map);
    });
    return () => {
      active = false;
    };
  }, [allPresets.length]);

  useEffect(() => {
    setBypassModelLock(false);
    setBypassNodeLock(false);
  }, [selectedPreset?.id, selectedPreset?.filePath]);

  useEffect(() => {
    const connected = comfyStatus.state === 'running' || comfyStatus.state === 'attached';
    if (!connected) { setLiveObjectInfo(null); return; }
    void window.workbench.getComfyObjectInfo().then(setLiveObjectInfo).catch(() => {});
    if (rawWorkflow) {
      void window.workbench
        .reparseWorkflowControls(rawWorkflow)
        .then((reparsed) => {
          if (Array.isArray(reparsed) && reparsed.length > 0) {
            setControls(reparsed);
          }
        })
        .catch(() => {});
    }
  }, [comfyStatus.state, rawWorkflow, nodeRefresh]);

  const loadWorkflowIntoForm = async (
    preset: WorkflowPreset,
    raw: unknown,
    parsedControls: EditableControl[],
    options?: { ignoreDraft?: boolean }
  ) => {
    const draftKey = getWorkflowDraftKey(preset);
    const cached = !options?.ignoreDraft ? loadWorkflowDraft(draftKey) : null;

    const rawOverrides = cached?.overrides
      ? (JSON.parse(JSON.stringify(cached.overrides)) as WorkflowOverrides)
      : {};
    let rolledBackModels = 0;
    for (const ctrl of parsedControls) {
      if (ctrl.kind !== 'model') continue;
      const nodeOv = rawOverrides[ctrl.nodeId];
      if (!nodeOv) continue;
      const isCkpt =
        ctrl.modelBucket === 'checkpoints' ||
        ctrl.nodeType.startsWith('CheckpointLoader') ||
        ctrl.nodeType === 'ImageOnlyCheckpointLoader' ||
        ctrl.nodeType === 'unCLIPCheckpointLoader';
      const isClip =
        ctrl.modelBucket === 'text_encoders' ||
        ctrl.nodeType === 'CLIPLoader' ||
        ctrl.nodeType === 'CLIPLoaderGGUF' ||
        ctrl.nodeType === 'DualCLIPLoader' ||
        ctrl.nodeType === 'DualCLIPLoaderGGUF';
      const isVae = ctrl.modelBucket === 'vae' || ctrl.nodeType === 'VAELoader';
      const fKey =
        ctrl.fieldName ||
        (isCkpt ? 'ckpt_name' : isClip ? 'clip_name' : isVae ? 'vae_name' : 'unet_name');
      const ovVal = nodeOv[fKey];
      if (
        typeof ovVal === 'string' &&
        ovVal.trim() &&
        ctrl.modelName &&
        !areModelFamiliesCompatible(ovVal, ctrl.modelName)
      ) {
        delete nodeOv[fKey];
        rolledBackModels += 1;
      }
      if (
        ctrl.secondaryFieldName &&
        typeof nodeOv[ctrl.secondaryFieldName] === 'string' &&
        ctrl.secondaryModelName &&
        !areModelFamiliesCompatible(
          String(nodeOv[ctrl.secondaryFieldName]),
          ctrl.secondaryModelName
        )
      ) {
        delete nodeOv[ctrl.secondaryFieldName];
        rolledBackModels += 1;
      }
      if (Object.keys(nodeOv).length === 0) {
        delete rawOverrides[ctrl.nodeId];
      }
    }
    lastRecipeBaseModelNodeRef.current = null;
    const initialOverrides = rawOverrides;
    setSelectedPreset(preset);
    setRawWorkflow(raw);
    setControls(parsedControls);
    setOverrides(initialOverrides);
    if (rolledBackModels > 0) {
      onNotify(`已自动回滚 ${rolledBackModels} 项与当前预设不兼容的残留底模覆盖`);
    }

    const restoredImages: Record<string, { localPath: string; previewUrl: string }> = {};
    if (cached?.uploadedImages) {
      for (const [nid, img] of Object.entries(cached.uploadedImages)) {
        if (img?.localPath) {
          restoredImages[nid] = {
            localPath: img.localPath,
            previewUrl: toMediaUrl(img.localPath)
          };
        }
      }
    }
    setUploadedImages(restoredImages);
    setMaskedImageNodes({});
    const initEnabledImages: Record<string, boolean> = {};
    for (const c of parsedControls) {
      if (c.kind !== 'image') continue;
      const ovEnabled = initialOverrides[c.nodeId]?.__enabled;
      initEnabledImages[c.nodeId] =
        typeof ovEnabled === 'boolean'
          ? ovEnabled
          : Boolean(restoredImages[c.nodeId]) || !c.defaultDisabled;
    }
    setEnabledImageNodes(initEnabledImages);
    setMaskTarget(null);
    setUploadedVideos(cached?.uploadedVideos || {});
    setPoseCapturedPreview({});
    setQueueError('');
    setMossLayoutEnabled(Boolean(cached?.mossLayoutEnabled));
    setMossBoxes(Array.isArray(cached?.mossBoxes) ? cached.mossBoxes : []);

    const initRandom: Record<string, boolean> = {};
    for (const c of parsedControls) {
      if (c.kind === 'sampler' || c.kind === 'seed') {
        initRandom[c.nodeId] = c.controlAfterGenerate === 'randomize';
      }
    }
    setRandomSeedNodes({
      ...initRandom,
      ...(cached?.randomSeedNodes || {})
    });

    if (preset.source === 'imported' && preset.filePath) {
      patchSessionDraft({ lastImportedPath: preset.filePath, lastPresetId: null });
      const nextRecent = pushRecentImported(preset.filePath, {
        baseModel: preset.baseModel,
        category: preset.category
      });
      setRecentImported(nextRecent);
      void window.workbench.saveRecentImported(nextRecent).catch(() => {});
    } else {
      patchSessionDraft({ lastPresetId: preset.id, lastImportedPath: null });
    }

    try {
      const checks = await window.workbench.checkWorkflowDeps(raw, initialOverrides);
      setDepChecks(checks);
    } catch {
      setDepChecks([]);
    }
  };

  useEffect(() => {
    patchSessionDraft({ createSubmode, txtSeriesFilter });
  }, [createSubmode, txtSeriesFilter]);

  useEffect(() => {
    patchSessionDraft({ runHistory: runHistory.slice(0, 8) });
  }, [runHistory]);

  const flushCurrentDraft = () => {
    if (!selectedPreset || !rawWorkflow) return;
    const compactImages: Record<string, { localPath: string }> = {};
    for (const [nid, img] of Object.entries(uploadedImages)) {
      if (img?.localPath) compactImages[nid] = { localPath: img.localPath };
    }
    saveWorkflowDraft({
      key: getWorkflowDraftKey(selectedPreset),
      overrides,
      uploadedImages: compactImages,
      uploadedVideos,
      randomSeedNodes,
      mossLayoutEnabled,
      mossBoxes,
      updatedAt: Date.now()
    });
  };

  useEffect(() => {
    if (!selectedPreset || !rawWorkflow) return;
    const timer = window.setTimeout(flushCurrentDraft, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedPreset,
    rawWorkflow,
    overrides,
    uploadedImages,
    uploadedVideos,
    randomSeedNodes,
    mossLayoutEnabled,
    mossBoxes
  ]);

  useEffect(() => {
    const onBeforeUnload = () => flushCurrentDraft();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedPreset,
    rawWorkflow,
    overrides,
    uploadedImages,
    uploadedVideos,
    randomSeedNodes,
    mossLayoutEnabled,
    mossBoxes
  ]);

  useEffect(() => {
    onWorkflowSnapshotChange({
      preset: selectedPreset,
      rawWorkflow,
      overrides,
      depChecks
    });
  }, [selectedPreset, rawWorkflow, overrides, depChecks, onWorkflowSnapshotChange]);

  const buildImportedPresetMeta = (filePath: string, raw: unknown): WorkflowPreset => {
    const fileName = filePath.split(/[\\/]/).pop() || '导入工作流';
    const detected = detectWorkflowBaseModel(raw, fileName, baseModelRules);
    const inferredCat = inferWorkflowTaskCategory(raw, fileName);
    const resolvedBase = detected.baseModel !== '未分类' ? detected.baseModel : '';
    return {
      id: 'imported-' + Date.now(),
      name: fileName,
      family: detected.family || 'generic',
      baseModel: resolvedBase || undefined,
      defaultModelFile: detected.defaultModelFile || undefined,
      category: inferredCat,
      badge: resolvedBase || 'JSON',
      description: filePath,
      filePath,
      source: 'imported'
    };
  };

  useEffect(() => {
    if (externalWorkflow) {
      const parsedControls = extractEditableControls(externalWorkflow.raw);
      const importedMeta = buildImportedPresetMeta(externalWorkflow.filePath, externalWorkflow.raw);
      if (importedMeta.category && importedMeta.category !== 'video') {
        setCreateSubmode(importedMeta.category);
      }
      if (importedMeta.baseModel) {
        setTxtSeriesFilter(importedMeta.baseModel);
      }
      void loadWorkflowIntoForm(importedMeta, externalWorkflow.raw, parsedControls);
      onClearExternalWorkflow();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalWorkflow]);

  useEffect(() => {
    if (addon === null || pendingK2Patch?.vaultRecipe !== undefined || pendingPromptPatch?.layoutSize) return;
    if (!bootRestoredRef.current) {
      bootRestoredRef.current = true;
      if (!externalWorkflow) {
        if (initialSession.lastImportedPath) {
          void window.workbench
            .loadWorkflowFile(initialSession.lastImportedPath)
            .then((loaded) =>
              loadWorkflowIntoForm(
                buildImportedPresetMeta(loaded.filePath, loaded.raw),
                loaded.raw,
                loaded.controls
              )
            )
            .catch(() => {
              if (visiblePresets.length > 0) void handleSelectPreset(visiblePresets[0]);
            });
          return;
        }
        if (initialSession.lastPresetId) {
          const savedPreset = allPresets.find((p) => p.id === initialSession.lastPresetId);
          if (savedPreset) {
            void handleSelectPreset(savedPreset);
            return;
          }
        }
      }
    }

    if (visiblePresets.length > 0) {
      const stillInList = selectedPreset && visiblePresets.some((p) => p.id === selectedPreset.id);
      if (!stillInList && selectedPreset?.source !== 'imported') {
        void handleSelectPreset(visiblePresets[0]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addon, workspaceMode, createSubmode, txtSeriesFilter, allPresets.length]);

  useEffect(() => {
    if (!pendingPresetId || allPresets.length === 0) return;
    const target = allPresets.find((p) => p.id === pendingPresetId);
    onClearPendingPresetId?.();
    if (target) {
      void handleSelectPreset(target);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPresetId, allPresets.length]);

  useEffect(() => {
    if (pendingRecipe) {
      if (pendingRecipe.targetFamily === 'moss') {
        setCreateSubmode('txt2img');
        setTxtSeriesFilter('moss');
      }
      if (controls.length > 0) {
        applyRecipe(pendingRecipe);
        onClearPendingRecipe();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRecipe, controls.length]);

  useEffect(() => {
    if (!pendingRecreatePatch || controls.length === 0) return;
    const patch = pendingRecreatePatch;
    const lockedSeedNodes: Record<string, boolean> = {};
    const appliedParts: string[] = [];

    const matchLocal = (rawName: string | undefined, category: 'diffusion' | 'checkpoints' | 'text_encoders' | 'vae' | 'loras'): string | undefined => {
      if (!rawName) return undefined;
      if (!modelScan) return rawName;
      const pool = modelScan.items
        .filter((m) =>
          category === 'diffusion'
            ? m.category === 'diffusion' || m.category === 'checkpoints'
            : m.category === category
        )
        .map((m) => m.relativePath);
      const exact = pool.find((p) => p.toLowerCase() === rawName.toLowerCase());
      if (exact) return exact;
      const base = rawName.split(/[\\/]/).pop()?.toLowerCase() || '';
      const byBase = pool.find((p) => (p.split(/[\\/]/).pop()?.toLowerCase() || '') === base);
      const stem = (value: string) => value.split(/[\\/]/).pop()?.toLowerCase().replace(/\.(safetensors|gguf|ckpt|pt)$/, '');
      return byBase || pool.find(p => stem(p) === stem(base)) || rawName;
    };

    const restoredOverrides = ((prev: WorkflowOverrides) => {
      const next: WorkflowOverrides = {
        ...prev,
        loraPanels: { ...(prev.loraPanels || {}) }
      };

      // 1. Models (UNet / CLIP / VAE)
      for (const mc of controls) {
        if (mc.kind !== 'model') continue;
        const field =
          mc.fieldName ||
          (mc.nodeType === 'UNETLoader' || mc.nodeType === 'UnetLoaderGGUF'
            ? 'unet_name'
            : mc.modelBucket === 'checkpoints' || mc.nodeType.startsWith('CheckpointLoader')
              ? 'ckpt_name'
              : mc.modelBucket === 'vae' || mc.nodeType === 'VAELoader'
                ? 'vae_name'
                : mc.modelBucket === 'text_encoders' || mc.nodeType.startsWith('CLIP') || mc.nodeType.startsWith('DualCLIP')
                  ? 'clip_name'
                  : 'model_name');

        if (patch.unet && (mc.modelBucket === 'diffusion' || mc.modelBucket === 'checkpoints' || mc.nodeType === 'UNETLoader' || mc.nodeType === 'UnetLoaderGGUF' || mc.nodeType.startsWith('CheckpointLoader'))) {
          const matched = matchLocal(patch.unet, mc.modelBucket === 'checkpoints' ? 'checkpoints' : 'diffusion');
          if (matched) {
            next[mc.nodeId] = { ...(next[mc.nodeId] || prev[mc.nodeId] || {}), [field]: matched };
            appliedParts.push('底模');
          }
        } else if (patch.clip && (mc.modelBucket === 'text_encoders' || mc.nodeType.startsWith('CLIP') || mc.nodeType.startsWith('DualCLIP'))) {
          const names = patch.clip.split(' + ');
          const matched = matchLocal(names[field.endsWith('2') ? 1 : 0], 'text_encoders');
          if (matched) {
            next[mc.nodeId] = { ...(next[mc.nodeId] || prev[mc.nodeId] || {}), [field]: matched };
            appliedParts.push('CLIP');
          }
        } else if (patch.vae && (mc.modelBucket === 'vae' || mc.nodeType === 'VAELoader')) {
          const matched = matchLocal(patch.vae, 'vae');
          if (matched) {
            next[mc.nodeId] = { ...(next[mc.nodeId] || prev[mc.nodeId] || {}), [field]: matched };
            appliedParts.push('VAE');
          }
        }
      }

      // 2. Positive prompt
      if (patch.positivePrompt && patch.positivePrompt.trim()) {
        const posCtrl = controls.find(
          (c): c is Extract<EditableControl, { kind: 'prompt' }> =>
            c.kind === 'prompt' && !c.isNegative && !c.isTemplate
        );
        if (posCtrl) {
          next[posCtrl.nodeId] = {
            ...(next[posCtrl.nodeId] || prev[posCtrl.nodeId] || {}),
            [posCtrl.field || 'text']: patch.positivePrompt.trim()
          };
          appliedParts.push('提示词');
        } else {
          const k2 = controls.find(
            (c): c is Extract<EditableControl, { kind: 'dynamic_node' }> =>
              c.kind === 'dynamic_node' && c.nodeType === 'K2EditorialBuilder'
          );
          if (k2) {
            next[k2.nodeId] = {
              ...(next[k2.nodeId] || prev[k2.nodeId] || {}),
              覆盖提示词: patch.positivePrompt.trim(),
              每次重随机: false
            };
            appliedParts.push('提示词');
          }
        }
      }

      if (patch.negativePrompt !== undefined) {
        const neg = controls.find((c) => c.kind === 'prompt' && c.isNegative && !c.isTemplate);
        if (neg?.kind === 'prompt') {
          next[neg.nodeId] = { ...next[neg.nodeId], [neg.field || 'text']: patch.negativePrompt };
          appliedParts.push('负面提示词');
        }
      }

      // 3. Sampler & Seed
      let appliedSampler = false;
      for (const sc of controls) {
        if (sc.kind === 'sampler') {
          const sObj: Record<string, unknown> = { ...(next[sc.nodeId] || prev[sc.nodeId] || {}) };
          if (patch.seed !== undefined && Number.isFinite(patch.seed)) {
            sObj.seed = patch.seed;
            sObj.control_after_generate = 'fixed';
            lockedSeedNodes[sc.nodeId] = false;
          }
          if (patch.steps !== undefined && Number.isFinite(patch.steps)) sObj.steps = patch.steps;
          if (patch.cfg !== undefined && Number.isFinite(patch.cfg)) sObj.cfg = patch.cfg;
          if (patch.sampler) sObj.sampler_name = patch.sampler;
          if (patch.scheduler) sObj.scheduler = patch.scheduler;
          next[sc.nodeId] = sObj;
          appliedSampler = true;
        } else if (sc.kind === 'seed' && patch.seed !== undefined && Number.isFinite(patch.seed)) {
          next[sc.nodeId] = {
            ...(next[sc.nodeId] || prev[sc.nodeId] || {}),
            [sc.field]: patch.seed,
            control_after_generate: 'fixed'
          };
          lockedSeedNodes[sc.nodeId] = false;
          appliedSampler = true;
        }
      }
      if (appliedSampler) appliedParts.push('采样/Seed');

      // 4. Dimensions
      if (patch.width && patch.height) {
        const dimCtrl = controls.find(
          (c): c is Extract<EditableControl, { kind: 'dimensions' }> => c.kind === 'dimensions'
        );
        if (dimCtrl) {
          next[dimCtrl.nodeId] = {
            ...(next[dimCtrl.nodeId] || prev[dimCtrl.nodeId] || {}),
            width: patch.width,
            height: patch.height
          };
          appliedParts.push(`${patch.width}×${patch.height}`);
        }
      }

      // 5. LoRAs
      if (patch.loras) {
        const lPanel = controls.find(
          (c): c is Extract<EditableControl, { kind: 'lora_panel' }> => c.kind === 'lora_panel'
        );
        if (lPanel) {
          const curSlots = prev.loraPanels?.[lPanel.nodeId] ?? lPanel.slots;
          const used = new Set<number>();
          const restored: PowerLoraSlot[] = [];
          for (const item of patch.loras) {
            const matchedLocal = matchLocal(item.lora, 'loras') || item.lora;
            const formatted = formatLoraForPanel(matchedLocal, lPanel.loaderKind);
            const existing = curSlots.find(
              (s) =>
                !used.has(s.index) &&
                (normalizeLoraFavKey(s.lora) === normalizeLoraFavKey(formatted) ||
                  (normalizeLoraFavKey(s.lora).split('/').pop() || '') ===
                    (normalizeLoraFavKey(formatted).split('/').pop() || ''))
            );
            if (existing) {
              used.add(existing.index);
              restored.push({ ...existing, lora: formatted, on: true, strength: item.strength,
                strengthTwo: lPanel.loaderKind === 'lora_manager' ? item.strength : null });
            } else {
              restored.push({
                index: 0,
                on: true,
                lora: formatted,
                strength: item.strength,
                strengthTwo: lPanel.loaderKind === 'lora_manager' ? item.strength : null
              });
            }
          }
          const restOff = curSlots
            .filter((s) => !used.has(s.index))
            .map((s) => ({ ...s, on: false }));
          next.loraPanels![lPanel.nodeId] = [...restored, ...restOff].map((s, idx) => ({
            ...s,
            index: idx + 1
          }));
          appliedParts.push(`${patch.loras.length}支LoRA`);
        } else {
          let index = 0;
          for (const c of controls) {
            if (c.kind !== 'lora_single') continue;
            const item = patch.loras[index++];
            next[c.nodeId] = {
              ...next[c.nodeId],
              ...(item ? { lora_name: matchLocal(item.lora, 'loras') } : {}),
              strength_model: item?.strength ?? 0,
              ...(c.nodeType === 'LoraLoader' ? { strength_clip: item?.strength ?? 0 } : {})
            };
          }
          if (index) appliedParts.push('LoRA');
        }
      }

      return next;
    })(overrides);
    setOverrides(restoredOverrides);

    if (Object.keys(lockedSeedNodes).length > 0) {
      setRandomSeedNodes((prev) => ({ ...prev, ...lockedSeedNodes }));
    }
    onClearPendingRecreatePatch?.();
    const uniq = Array.from(new Set(appliedParts));
    if (uniq.length > 0) {
      onNotify(`全参数复现成功（${uniq.join(' · ')}）`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRecreatePatch, controls.length]);

  useEffect(() => {
    if (!pendingK2Patch || (!controls.length && pendingK2Patch.vaultRecipe === undefined)) return;
    const k2Ctrl = controls.find(
      (c): c is Extract<EditableControl, { kind: 'dynamic_node' }> =>
        c.kind === 'dynamic_node' && c.nodeType === 'K2EditorialBuilder'
    );
    const dimTarget = controls.find(
      (c): c is Extract<EditableControl, { kind: 'dimensions' }> => c.kind === 'dimensions'
    );
    if (pendingK2Patch.vaultRecipe !== undefined) {
      if (!k2Ctrl) {
        const preset = builtinPresets.find((p) => p.id === 'builtin-k2-editorial-chalk');
        if (!preset || selectedPreset?.id === preset.id) {
          onNotify('未找到可用的 K2 角色节点，请检查预设和引擎连接');
          onClearPendingK2Patch?.();
          return;
        }
        setCreateSubmode('txt2img');
        setTxtSeriesFilter('all');
        let cancelled = false;
        void window.workbench.loadWorkflowFile(preset.filePath).then((res) => {
          if (!cancelled) return loadWorkflowIntoForm(preset, res.raw, res.controls);
        }).catch((error) => {
          if (cancelled) return;
          onNotify('加载 K2 预设失败：' + String(error));
          onClearPendingK2Patch?.();
        });
        return () => { cancelled = true; };
      }
      if (pendingK2Patch.vaultRecipe) applyRecipe(pendingK2Patch.vaultRecipe);
    }
    const bound = pendingK2Patch.preferredLora;
    if (bound) {
      const panel = controls.find((c) => c.kind === 'lora_panel');
      if (panel?.kind === 'lora_panel') {
        setOverrides((prev) => ({
          ...prev,
          loraPanels: {
            ...prev.loraPanels,
            [panel.nodeId]: bindCharacterLora(prev.loraPanels?.[panel.nodeId] ?? panel.slots,
              bound, pendingK2Patch.preferredLoraStrength, panel.loaderKind === 'lora_manager')
          }
        }));
      } else onNotify('当前工作流没有可绑定人物 LoRA 的面板');
    }
    if (k2Ctrl) {
      const isNoChar = !pendingK2Patch.charId || pendingK2Patch.charId === NO_CHAR_ID || pendingK2Patch.charId === 'none';
      const costumeNode =
        pendingK2Patch.costume === 'keep'
          ? '保持母题原样'
          : pendingK2Patch.costume && pendingK2Patch.costume !== 'auto'
            ? pendingK2Patch.costume
            : '自动（跟随母题）';
      setOverrides((prev) => {
        const next: WorkflowOverrides = {
          ...prev,
          [k2Ctrl.nodeId]: {
            ...(prev[k2Ctrl.nodeId] || {}),
            ...(pendingK2Patch.charId ? { 角色: isNoChar ? 'miku' : pendingK2Patch.charId } : {}),
            ...(pendingK2Patch.motifId ? { 母题: pendingK2Patch.motifId } : {}),
            ...(pendingK2Patch.aspect ? { 画幅: pendingK2Patch.aspect } : {}),
            服装: costumeNode,
            单品: pendingK2Patch.item || '',
            ...(pendingK2Patch.noText !== undefined
              ? { 画面不显示英文: Boolean(pendingK2Patch.noText) }
              : {}),
            覆盖提示词: isNoChar ? pendingK2Patch.builtPrompt || '' : '',
            每次重随机: false
          }
        };
        if (dimTarget && pendingK2Patch.aspect) {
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
          const mapped = aspectDims[pendingK2Patch.aspect];
          if (mapped) {
            next[dimTarget.nodeId] = {
              ...(prev[dimTarget.nodeId] || {}),
              width: mapped[0],
              height: mapped[1]
            };
          }
        }
        return next;
      });
    } else if (pendingK2Patch.builtPrompt) {
      const firstPos = controls.find(
        (c): c is Extract<EditableControl, { kind: 'prompt' }> =>
          c.kind === 'prompt' && !c.isNegative && !c.isTemplate
      );
      if (firstPos) {
        setNodeOverride(firstPos.nodeId, firstPos.field || 'text', pendingK2Patch.builtPrompt);
      }
    }
    onClearPendingK2Patch?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingK2Patch, controls.length, selectedPreset?.id]);

  useEffect(() => {
    if (!pendingPromptPatch) return;
    if (pendingPromptPatch.layoutSize && !isMossWorkflow) {
      const preset = allPresets.find(p => p.id === 'builtin-moss-8g-lora-switch') ||
        allPresets.find(p => p.family === 'moss' && inferCategory(p) === 'moss');
      if (!preset) {
        onNotify('没有可用的 MOSS 预设，请先加载 MOSS 工作流');
        onClearPendingPromptPatch();
        return;
      }
      setCreateSubmode('txt2img');
      setTxtSeriesFilter(resolvePresetBaseModel(preset));
      let cancelled = false;
      void window.workbench.loadWorkflowFile(preset.filePath).then(res => {
        if (!cancelled) return loadWorkflowIntoForm(preset, res.raw, res.controls);
      }).catch(error => {
        if (cancelled) return;
        onNotify('加载 MOSS 预设失败：' + String(error));
        onClearPendingPromptPatch();
      });
      return () => { cancelled = true; };
    }
    if (!controls.length && !pendingPromptPatch.layoutSize) return;
    const firstPos = controls.find(
      (c): c is Extract<EditableControl, { kind: 'prompt' }> =>
        c.kind === 'prompt' && c.nodeId === pendingPromptPatch.nodeId
    ) || controls.find(
      (c): c is Extract<EditableControl, { kind: 'prompt' }> =>
        c.kind === 'prompt' && !c.isNegative && !c.isTemplate
    );
    const requestedSize = pendingPromptPatch.layoutSize || pendingPromptPatch.promptSize;
    if (requestedSize) {
      if (!firstPos) {
        onNotify('当前工作流没有可编辑的正向提示词');
        onClearPendingPromptPatch();
        return;
      }
      if (pendingPromptPatch.layoutSize) setMossLayoutEnabled(false);
      const dim = controls.find(c => c.kind === 'dimensions');
      const fields = ['width','height'] as const;
      const targets = fields.map(field => dim || controls.find(c => c.kind === 'number' && c.field === field));
      if (targets.some(t => !t)) onNotify('已填入提示词，请手动检查工作流尺寸');
      else targets.forEach((t,i) => setNodeOverride(t!.nodeId, fields[i], requestedSize[i]));
    }
    if (firstPos && pendingPromptPatch.positive) {
      const fKey = firstPos.field || 'text';
      const currentVal = String(overrides[firstPos.nodeId]?.[fKey] ?? firstPos.text ?? '');
      const nextVal =
        pendingPromptPatch.mode === 'replace'
          ? pendingPromptPatch.positive
          : currentVal.trim()
            ? `${currentVal.trim()}, ${pendingPromptPatch.positive}`
            : pendingPromptPatch.positive;
      setNodeOverride(firstPos.nodeId, fKey, nextVal);
    }
    if (pendingPromptPatch.negative) {
      const firstNeg = controls.find(
        (c): c is Extract<EditableControl, { kind: 'prompt' }> =>
          c.kind === 'prompt' && c.isNegative
      );
      if (firstNeg) {
        setNodeOverride(firstNeg.nodeId, firstNeg.field || 'text', pendingPromptPatch.negative);
      }
    }
    onClearPendingPromptPatch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPromptPatch, controls.length, selectedPreset?.id]);

  useEffect(() => {
    onGeneratingChange?.(isGenerating);
  }, [isGenerating, onGeneratingChange]);

  useEffect(() => {
    const off = window.workbench.onGenerationEvent((ev) => {
      if (ev.type === 'executing') {
        if (ev.promptId && completedPromptIdsRef.current.has(ev.promptId)) {
          return;
        }
        if (ev.nodeId) {
          if (ev.promptId) activePromptIdRef.current = ev.promptId;
          setIsGenerating(true);
          setStatusText(`执行: ${ev.nodeTitle || ev.nodeId}`);
        } else {
          if (ev.promptId) completedPromptIdsRef.current.add(ev.promptId);
          activePromptIdRef.current = null;
          setIsGenerating(false);
          setProgressInfo(null);
        }
      } else if (ev.type === 'progress') {
        if (ev.promptId && completedPromptIdsRef.current.has(ev.promptId)) {
          return;
        }
        if (ev.promptId) activePromptIdRef.current = ev.promptId;
        setIsGenerating(true);
        setProgressInfo({
          nodeTitle: ev.nodeTitle || `Node ${ev.nodeId || ''}`,
          value: ev.value ?? 0,
          max: ev.max ?? 1
        });
      } else if (ev.type === 'preview' && ev.dataUrl) {
        setLivePreviewIsVideo(false);
        setLivePreviewUrl(ev.dataUrl);
      } else if (ev.type === 'executed' && ev.images && ev.images.length > 0) {
        const first = ev.images[0];
        const isVid = /\.(mp4|webm|mov)$/i.test(first.filename || '');
        setOutputs((prev) => [...ev.images!, ...prev].slice(0, 12));
        setSelectedOutputKey(first.url);
        setLivePreviewIsVideo(isVid);
        setLivePreviewUrl(first.url);
        setSelectedLocalPreviewPath(first.fullPath || '');
        if (isCurrentSessionR18Ref.current && autoMaskR18OutputsRef.current) {
          const paths = ev.images.map((im) => im.fullPath).filter((p): p is string => Boolean(p));
          if (paths.length > 0) {
            onAutoMarkNsfwPaths?.(paths);
          }
        }
      } else if (ev.type === 'completed') {
        if (ev.promptId) completedPromptIdsRef.current.add(ev.promptId);
        activePromptIdRef.current = null;
        setIsGenerating(false);
        setProgressInfo(null);
        setStatusText('创作完成');
        if (ev.elapsedSec != null) {
          setLastStats(
            `${ev.elapsedSec}s · 峰值 ${((ev.peakVramMiB ?? 0) / 1024).toFixed(2)}G`
          );
        }
        setRunHistory((prev) =>
          prev.map((item, idx) =>
            item.status === 'running'
              ? { ...item, status: 'done', elapsedSec: idx === 0 ? ev.elapsedSec : item.elapsedSec }
              : item
          )
        );
        void refreshRecentGallery();
      } else if (ev.type === 'error') {
        if (ev.promptId) completedPromptIdsRef.current.add(ev.promptId);
        activePromptIdRef.current = null;
        setIsGenerating(false);
        setProgressInfo(null);
        setStatusText(ev.interrupted ? '已停止' : '执行报错');
        if (!ev.interrupted) {
          setQueueError(ev.error || 'ComfyUI 报错');
        }
        setRunHistory((prev) =>
          prev.map((item) => (item.status === 'running' ? { ...item, status: 'error' } : item))
        );
      } else if (ev.type === 'status') {
        if (Number(ev.value ?? 0) === 0 && !activePromptIdRef.current && isGenerating) {
          setIsGenerating(false);
          setProgressInfo(null);
        }
      }
    });
    return () => {
      off();
    };
  }, [isGenerating, movingOutputs, customExportDir]);

  useEffect(() => {
    if (comfyStatus.state === 'stopped' || comfyStatus.state === 'error') {
      activePromptIdRef.current = null;
      setIsGenerating(false);
      setProgressInfo(null);
      setRunHistory((prev) =>
        prev.map((item) => (item.status === 'running' ? { ...item, status: 'error' } : item))
      );
    }
  }, [comfyStatus.state]);

  const handleSelectPreset = async (preset: WorkflowPreset) => {
    try {
      const res = await window.workbench.loadWorkflowFile(preset.filePath);
      await loadWorkflowIntoForm(preset, res.raw, res.controls);
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleImportJson = async () => {
    const filePaths = await window.workbench.pickWorkflowFiles();
    if (!filePaths || filePaths.length === 0) return;

    if (filePaths.length > 1) {
      const nextRecent = pushRecentImportedBatch(filePaths);
      setRecentImported(nextRecent);
      void window.workbench.saveRecentImported(nextRecent).catch(() => {});
    }

    const lastPath = filePaths[filePaths.length - 1];
    try {
      const res = await window.workbench.loadWorkflowFile(lastPath);
      const importedMeta = buildImportedPresetMeta(res.filePath, res.raw);
      if (importedMeta.category && importedMeta.category !== 'video') {
        setCreateSubmode(importedMeta.category);
      }
      if (importedMeta.baseModel) {
        setTxtSeriesFilter(importedMeta.baseModel);
      }
      await loadWorkflowIntoForm(importedMeta, res.raw, res.controls);
      if (filePaths.length > 1) {
        onNotify(`已收录 ${filePaths.length} 个工作流到「最近导入」，当前打开：${importedMeta.name}`);
      } else if (importedMeta.baseModel) {
        onNotify(`已自动识别底模「${importedMeta.baseModel}」并创建对应分区`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setQueueError(msg);
      onNotify(`打开工作流失败: ${msg}`);
    }
  };

  const setNodeOverride = (nodeId: string, field: string, value: unknown) => {
    setOverrides((prev) => ({
      ...prev,
      [nodeId]: {
        ...(prev[nodeId] || {}),
        [field]: value
      }
    }));
  };

  const getNodeValue = <T,>(nodeId: string, field: string, fallback: T): T => {
    const val = overrides[nodeId]?.[field];
    return (val !== undefined ? val : fallback) as T;
  };

  const activeCatalogMap = useMemo(() => {
    const map = new Map<string, LoraCatalogEntry>();
    if (!addon?.loaded || !selectedPreset?.loraCatalogId) return map;
    const entries = addon.loraCatalogs[selectedPreset.loraCatalogId] || [];
    for (const entry of entries) {
      map.set(entry.lora, entry);
    }
    return map;
  }, [addon, selectedPreset]);

  const availableRecipes = useMemo(() => {
    const fam = selectedPreset?.family;
    const builtin = addon?.loaded
      ? addon.recipes.filter((r) => !fam || fam === 'generic' || r.targetFamily === fam)
      : [];
    const custom = customRecipes.filter(
      (r) => !fam || fam === 'generic' || r.targetFamily === fam
    );
    const pinnedCustom = custom.filter((r) => r.pinned);
    const unpinnedCustom = custom.filter((r) => !r.pinned);
    return [...pinnedCustom, ...unpinnedCustom, ...builtin];
  }, [addon, customRecipes, selectedPreset]);

  const recipeQuickGroups = useMemo(() => {
    const set = new Set<string>();
    for (const r of availableRecipes) {
      if (r.group && r.group.trim()) set.add(r.group.trim());
    }
    return Array.from(set);
  }, [availableRecipes]);

  const filteredQuickRecipes = useMemo(() => {
    if (recipeGroupFilter === 'ALL') return availableRecipes;
    return availableRecipes.filter((r) => (r.group || '').trim() === recipeGroupFilter);
  }, [availableRecipes, recipeGroupFilter]);

  const getEffectiveSlots = (
    ctrl: Extract<EditableControl, { kind: 'lora_panel' }>
  ): PowerLoraSlot[] => {
    return overrides.loraPanels?.[ctrl.nodeId] ?? ctrl.slots;
  };

  const updateLoraSlot = (
    nodeId: string,
    baseSlots: PowerLoraSlot[],
    slotIndex: number,
    patch: Partial<PowerLoraSlot>
  ) => {
    const current = overrides.loraPanels?.[nodeId] ?? baseSlots;
    const next = current.map((s) => (s.index === slotIndex ? { ...s, ...patch } : s));
    setOverrides((prev) => ({
      ...prev,
      loraPanels: {
        ...(prev.loraPanels || {}),
        [nodeId]: next
      }
    }));
  };

  const reorderLoraSlots = (
    nodeId: string,
    baseSlots: PowerLoraSlot[],
    fromPos: number,
    toPos: number
  ) => {
    const current = [...(overrides.loraPanels?.[nodeId] ?? baseSlots)];
    if (
      fromPos < 0 ||
      toPos < 0 ||
      fromPos >= current.length ||
      toPos >= current.length ||
      fromPos === toPos
    ) {
      return;
    }
    const [moved] = current.splice(fromPos, 1);
    current.splice(toPos, 0, moved);
    const reindexed = current.map((s, idx) => ({ ...s, index: idx + 1 }));
    setOverrides((prev) => ({
      ...prev,
      loraPanels: {
        ...(prev.loraPanels || {}),
        [nodeId]: reindexed
      }
    }));
  };

  const applyRecipe = (recipe: LoraRecipe) => {
    const loraCtrl = controls.find(
      (c): c is Extract<EditableControl, { kind: 'lora_panel' }> => c.kind === 'lora_panel'
    );
    const recipeFamily = inferModelFamilyKey(recipe.baseModel || '') !== 'unknown'
      ? inferModelFamilyKey(recipe.baseModel || '') : inferModelFamilyKey(recipe.targetFamily || '');
    const blocked = conflicts(workflowNativeFamily, recipeFamily);
    const candidates = primaryFieldKey === 'ckpt_name'
      ? [...(liveObjectInfo?.ckptNames || []), ...localModelOptions.checkpoints]
      : [...(liveObjectInfo?.unetNames || []), ...localModelOptions.diffusion];
    const matched = recipe.baseModel && primaryModelCtrl
      ? matchModelFilename(recipe.baseModel, candidates.filter((name) => showR18InStudio || !isStudioModelNsfw(name))).matched
      : undefined;
    const base = matched && !conflicts(matched, workflowNativeFamily) && !conflicts(matched, recipeFamily)
      ? matched : undefined;
    const incompatibleBase = !!primaryOverride && (conflicts(primaryOverride, workflowNativeFamily) ||
      conflicts(primaryOverride, recipeFamily));
    const staleRecipe = primaryModelCtrl && lastRecipeBaseModelNodeRef.current === primaryModelCtrl.nodeId;
    const resetBase = incompatibleBase || (!blocked && Boolean(recipe.baseModel || staleRecipe));
    const badClips = clipFields.filter((clip) => clip.override && conflicts(clip.override, workflowNativeFamily));
    const notes: string[] = [];
    if (incompatibleBase || (resetBase && primaryOverride && !base)) notes.push('已自动回滚底模覆盖');
    if (badClips.length) notes.push('已自动回滚不兼容的 CLIP 覆盖');
    if (resetBase) lastRecipeBaseModelNodeRef.current = null;
    const cleaned = (prev: WorkflowOverrides) => removeModelFields(prev, [
      ...badClips, ...(resetBase && primaryModelCtrl ? [{ nodeId: primaryModelCtrl.nodeId, field: primaryFieldKey }] : [])
    ]);
    if (blocked) {
      setOverrides(cleaned);
      onNotify(['方案「' + recipe.name + '」与工作流底模不兼容，已阻止套用', ...notes].join(' · '));
      return;
    }
    if (recipe.baseModel && !base) notes.push('未找到兼容的本地方案底模，使用工作流原生底模');
    if (!loraCtrl) {
      setOverrides(cleaned);
      onNotify(['当前工作流没有可用的 LoRA 面板', ...notes].join(' · '));
      return;
    }
    if (primaryModelCtrl && base) lastRecipeBaseModelNodeRef.current = primaryModelCtrl.nodeId;

    setQueueError('');
    const current = getEffectiveSlots(loraCtrl);
    const slotByKey = new Map<string, PowerLoraSlot>();
    for (const s of current) {
      slotByKey.set(normalizeLoraFavKey(s.lora), s);
      const stem = normalizeLoraFavKey(s.lora).split('/').pop() || '';
      if (stem && !slotByKey.has(stem)) slotByKey.set(stem, s);
    }

    const usedIds = new Set<number>();
    const orderedMatched: PowerLoraSlot[] = [];
    for (const it of recipe.items) {
      const key = normalizeLoraFavKey(it.lora);
      const stem = key.split('/').pop() || '';
      const matched = slotByKey.get(key) || (stem ? slotByKey.get(stem) : undefined);
      if (matched && !usedIds.has(matched.index)) {
        usedIds.add(matched.index);
        orderedMatched.push({ ...matched, on: true, strength: it.strength });
      } else {
        orderedMatched.push({
          index: 0,
          on: true,
          lora: formatLoraForPanel(it.lora, loraCtrl.loaderKind),
          strength: it.strength,
          strengthTwo: loraCtrl.loaderKind === 'lora_manager' ? it.strength : null
        });
      }
    }

    const remainingDisabled = current
      .filter((s) => !usedIds.has(s.index))
      .map((s) => ({ ...s, on: false }));

    const nextSlots = [...orderedMatched, ...remainingDisabled].map((s, idx) => ({
      ...s,
      index: idx + 1
    }));

    setOverrides((prev) => {
      const next: WorkflowOverrides = {
        ...cleaned(prev),
        loraPanels: {
          ...(prev.loraPanels || {}),
          [loraCtrl.nodeId]: nextSlots
        }
      };
      if (primaryModelCtrl && base) {
        next[primaryModelCtrl.nodeId] = {
          ...next[primaryModelCtrl.nodeId], [primaryFieldKey]: base
        };
      }
      return next;
    });

    setAppliedRecipeId(recipe.id);
    setTimeout(() => setAppliedRecipeId(null), 1600);
    onNotify(['已按串联顺序套用方案 ' + recipe.name, ...notes].join(' · '));
  };

  const handleConfirmSaveRecipe = async () => {
    const loraCtrl = controls.find(
      (c): c is Extract<EditableControl, { kind: 'lora_panel' }> => c.kind === 'lora_panel'
    );
    if (!loraCtrl || !newRecipeName.trim()) return;
    const activeItems = getEffectiveSlots(loraCtrl)
      .filter((s) => s.on)
      .map((s, idx) => ({ index: idx + 1, lora: s.lora, strength: s.strength }));
    const modelCtrl = controls.find(
      (c): c is Extract<EditableControl, { kind: 'model' }> => c.kind === 'model'
    );
    const firstPrompt = controls.find(
      (c): c is Extract<EditableControl, { kind: 'prompt' }> =>
        c.kind === 'prompt' && !c.isNegative && !c.isTemplate
    );

    const recipeId = `custom-${Date.now()}`;
    const recipe: CustomRecipe = {
      id: recipeId,
      name: newRecipeName.trim(),
      group: newRecipeGroup.trim() || undefined,
      targetFamily: selectedPreset?.family === 'moss' ? 'moss' : 'krea2',
      baseModel: modelCtrl
        ? getNodeValue(
            modelCtrl.nodeId,
            modelCtrl.nodeType === 'UNETLoader' ? 'unet_name' : 'ckpt_name',
            modelCtrl.modelName
          )
        : undefined,
      description: `保存自 ${selectedPreset?.name || '工作流'}`,
      items: activeItems,
      samplePrompt: firstPrompt
        ? getNodeValue(firstPrompt.nodeId, firstPrompt.field || 'text', firstPrompt.text)
        : undefined,
      createdAt: Date.now(),
      presetId: selectedPreset?.id,
      presetName: selectedPreset?.name
    };

    await onSaveCustomRecipe(recipe);
    if (attachPreviewOnSave && selectedLocalPreviewPath && !livePreviewIsVideo) {
      try {
        const updated = await window.workbench.setRecipePreviewImage(
          recipeId,
          selectedLocalPreviewPath
        );
        onRecipesUpdated(updated);
      } catch {
        // ignore preview attachment failure
      }
    }
    setNewRecipeName('');
    setNewRecipeGroup('');
    setSavingRecipeOpen(false);
    onNotify(`已保存配方: ${recipe.name}`);
  };

  const promptControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'prompt' }> => c.kind === 'prompt'
  );
  const mainPrompts = promptControls.filter((c) => !c.isNegative && !c.isTemplate);
  const negPrompts = promptControls.filter((c) => c.isNegative);
  const templatePrompts = promptControls.filter((c) => c.isTemplate);

  const booleanControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'boolean' }> => c.kind === 'boolean'
  );
  const resolutionControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'resolution' }> => c.kind === 'resolution'
  );
  const dimensionControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'dimensions' }> => c.kind === 'dimensions'
  );
  const modelControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'model' }> => c.kind === 'model'
  );
  const samplerControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'sampler' }> => c.kind === 'sampler'
  );
  const seedControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'seed' }> => c.kind === 'seed'
  );
  const numberControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'number' }> => c.kind === 'number'
  );
  const imageControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'image' }> => c.kind === 'image'
  );
  const videoControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'video' }> => c.kind === 'video'
  );
  const poseStudioControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'pose_studio' }> => c.kind === 'pose_studio'
  );
  const saveControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'save_prefix' }> => c.kind === 'save_prefix'
  );
  const loraControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'lora_panel' }> => c.kind === 'lora_panel'
  );
  const singleLoraControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'lora_single' }> => c.kind === 'lora_single'
  );
  const dynamicControls = controls.filter(
    (c): c is Extract<EditableControl, { kind: 'dynamic_node' }> => c.kind === 'dynamic_node'
  );
  const k2NodeControl = dynamicControls.find((c) => c.nodeType === 'K2EditorialBuilder') || null;
  const getK2FieldVal = (name: string, fallback: string | boolean = ''): string | boolean => {
    if (!k2NodeControl) return fallback;
    const ov = overrides[k2NodeControl.nodeId]?.[name];
    if (ov !== undefined) return ov as string | boolean;
    const f = k2NodeControl.fields.find((item) => item.name === name);
    return f ? (f.value as string | boolean) : fallback;
  };
  const k2CharVal = k2NodeControl ? String(getK2FieldVal('角色', 'miku')) : 'miku';
  const k2MotifVal = k2NodeControl ? String(getK2FieldVal('母题', '')) : '';
  const k2AspectVal = k2NodeControl ? String(getK2FieldVal('画幅', '3:4')) : '3:4';
  const k2CostumeVal = k2NodeControl ? String(getK2FieldVal('服装', '自动（跟随母题）')) : '自动（跟随母题）';
  const k2ItemVal = k2NodeControl ? String(getK2FieldVal('单品', '')) : '';
  const k2NoTextVal = k2NodeControl ? Boolean(getK2FieldVal('画面不显示英文', false)) : false;
  const k2OverridePromptVal = k2NodeControl ? String(getK2FieldVal('覆盖提示词', '')) : '';
  const hasK2NodeControl = Boolean(k2NodeControl);
  const k2InitialValues = useMemo(
    () =>
      hasK2NodeControl
        ? {
            charId:
              k2OverridePromptVal.trim().length > 0 && k2CharVal === NO_CHAR_ID
                ? NO_CHAR_ID
                : k2CharVal,
            motifId: k2MotifVal,
            aspect: k2AspectVal,
            costume: k2CostumeVal,
            item: k2ItemVal,
            noText: k2NoTextVal
          }
        : undefined,
    [
      hasK2NodeControl,
      k2CharVal,
      k2OverridePromptVal,
      k2MotifVal,
      k2AspectVal,
      k2CostumeVal,
      k2ItemVal,
      k2NoTextVal
    ]
  );

  const activeDraftKey = selectedPreset ? getWorkflowDraftKey(selectedPreset) : '';
  const pinnedNodeIds = activeDraftKey ? pinnedNodeMap[activeDraftKey] || [] : [];

  const togglePinNode = (nodeId: string) => {
    if (!activeDraftKey) return;
    setPinnedNodeMap((prev) => {
      const cur = prev[activeDraftKey] || [];
      const nextList = cur.includes(nodeId) ? cur.filter((x) => x !== nodeId) : [...cur, nodeId];
      const next = { ...prev, [activeDraftKey]: nextList };
      localStorage.setItem('neko_pinned_nodes_v2', JSON.stringify(next));
      return next;
    });
  };

  // Extract dedicated Pose Control group so it renders as one cohesive visual card
  const poseMasterBool = booleanControls.find(
    (c) => c.title.includes('骨骼') || c.title.includes('Depth控姿')
  );
  const poseSourceBool = booleanControls.find((c) => c.title.includes('控姿来源'));
  const poseRefImage = imageControls.find((c) => c.title.includes('动作参考图'));
  const poseStudioCtrl = poseStudioControls[0];
  const depthStrengthCtrl = numberControls.find(
    (c) => c.extraFields?.control_lora_name !== undefined || c.title.includes('控姿')
  );
  const hasPoseCard = Boolean(poseMasterBool || poseStudioCtrl);

  const regularBooleans = booleanControls.filter(
    (c) => c.nodeId !== poseMasterBool?.nodeId && c.nodeId !== poseSourceBool?.nodeId
  );
  const regularImages = imageControls.filter((c) => c.nodeId !== poseRefImage?.nodeId);
  const regularNumbers = numberControls.filter((c) => c.nodeId !== depthStrengthCtrl?.nodeId);

  const poseMasterOn = poseMasterBool
    ? getNodeValue(poseMasterBool.nodeId, 'value', poseMasterBool.value) === true
    : false;
  const poseSourceIs3D = poseSourceBool
    ? getNodeValue(poseSourceBool.nodeId, 'value', poseSourceBool.value) === true
    : false;

  const activeLoraTriggers = useMemo(() => {
    const loraCtrl = loraControls[0];
    if (!loraCtrl) return [];
    const slots = overrides.loraPanels?.[loraCtrl.nodeId] ?? loraCtrl.slots;
    const triggers: string[] = [];
    for (const s of slots) {
      if (!s.on) continue;
      const tw = activeCatalogMap.get(s.lora)?.triggerWords;
      if (tw) triggers.push(tw);
    }
    return triggers;
  }, [loraControls, overrides.loraPanels, activeCatalogMap]);

  const prepareQueueOverrides = async (): Promise<WorkflowOverrides> => {
    const finalOverrides: WorkflowOverrides = JSON.parse(JSON.stringify(overrides));

    for (const ctrl of imageControls) {
      if (!ctrl.optional) continue;
      const isEnabled = enabledImageNodes[ctrl.nodeId] ?? !ctrl.defaultDisabled;
      finalOverrides[ctrl.nodeId] = {
        ...(finalOverrides[ctrl.nodeId] || {}),
        __enabled: isEnabled
      };
    }

    for (const [nodeId, imgData] of Object.entries(uploadedImages)) {
      if (enabledImageNodes[nodeId] === false) continue;
      const uploaded = await window.workbench.uploadImage(imgData.localPath);
      finalOverrides[nodeId] = {
        ...(finalOverrides[nodeId] || {}),
        image: uploaded.subfolder ? `${uploaded.subfolder}/${uploaded.name}` : uploaded.name
      };
    }

    for (const [nodeId, vidData] of Object.entries(uploadedVideos)) {
      const vidCtrl = controls.find((c) => c.kind === 'video' && c.nodeId === nodeId);
      if (vidCtrl && vidCtrl.kind === 'video' && (vidCtrl.nodeType === 'LoadVideo' || vidCtrl.field === 'file')) {
        const uploaded = await window.workbench.uploadImage(vidData.localPath);
        finalOverrides[nodeId] = {
          ...(finalOverrides[nodeId] || {}),
          file: uploaded.subfolder ? `${uploaded.subfolder}/${uploaded.name}` : uploaded.name
        };
      } else {
        finalOverrides[nodeId] = {
          ...(finalOverrides[nodeId] || {}),
          video: vidData.localPath
        };
      }
    }

    if (mossLayoutEnabled && mossBoxes.length > 0 && mainPrompts.length > 0) {
      const primaryPrompt = mainPrompts[0];
      const fieldKey = primaryPrompt.field || 'text';
      const summaryText = getNodeValue(primaryPrompt.nodeId, fieldKey, primaryPrompt.text);
      const canvasRes = inferCanvasResolution(controls, finalOverrides);
      finalOverrides[primaryPrompt.nodeId] = {
        ...(finalOverrides[primaryPrompt.nodeId] || {}),
        [fieldKey]: buildMossLayoutPromptJson(
          summaryText,
          mossBoxes,
          canvasRes.width,
          canvasRes.height
        )
      };
    }
    if (globalStyleEnabled && globalStylePrompt.trim() && mainPrompts.length > 0) {
      const primaryPrompt = mainPrompts[0];
      const fieldKey = primaryPrompt.field || 'text';
      const fields = finalOverrides[primaryPrompt.nodeId] || {};
      const base = fields[fieldKey] ?? getNodeValue(primaryPrompt.nodeId, fieldKey, primaryPrompt.text);
      finalOverrides[primaryPrompt.nodeId] = {
        ...fields,
        [fieldKey]: mergeGlobalStyleTrigger(String(base ?? ''), globalStylePrompt, globalStylePosition)
      };
    }
    return finalOverrides;
  };

  const handleQueue = async () => {
    if (!rawWorkflow) return;
    if (mainPrompts.length > 0) {
      const firstPos = mainPrompts[0];
      const posVal = getNodeValue(firstPos.nodeId, firstPos.field || 'text', firstPos.text);
      if (posVal && posVal.trim()) {
        setPromptHistory(pushPromptHistory(posVal));
      }
    }
    setQueueError('');
    setIsGenerating(true);
    setStatusText('提交队列中...');

    const runId = `${Date.now()}`;
    setRunHistory((prev) => [
      {
        id: runId,
        presetName: selectedPreset?.name || '自定义工作流',
        status: 'running',
        startedAt: Date.now()
      },
      ...prev.slice(0, 5)
    ]);

    try {
      const finalOverrides = await prepareQueueOverrides();

      for (const c of samplerControls) {
        if (randomSeedNodes[c.nodeId]) {
          finalOverrides[c.nodeId] = {
            ...(finalOverrides[c.nodeId] || {}),
            seed: -1
          };
        }
      }

      for (const c of seedControls) {
        if (randomSeedNodes[c.nodeId]) {
          finalOverrides[c.nodeId] = {
            ...(finalOverrides[c.nodeId] || {}),
            [c.field]: -1
          };
        }
      }

      const res = await window.workbench.queueWorkflow({
        rawWorkflow,
        overrides: finalOverrides,
        skipMissingLoras: bypassModelLock || missingLoraDeps.length > 0
      });
      if (res.skippedLoras && res.skippedLoras.length > 0) {
        onNotify(`已自动跳过 ${res.skippedLoras.length} 支缺失 LoRA 并提交出图`);
      }
      if (res.prompt_id) {
        activePromptIdRef.current = res.prompt_id;
      }
      if (res.node_errors && Object.keys(res.node_errors).length > 0) {
        setQueueError(`节点校验警告: ${JSON.stringify(res.node_errors)}`);
      }
    } catch (err) {
      setIsGenerating(false);
      setStatusText('提交失败');
      setQueueError(err instanceof Error ? err.message : String(err));
      setRunHistory((prev) =>
        prev.map((item) => (item.id === runId ? { ...item, status: 'error' } : item))
      );
    }
  };

  const isComfyConnected = comfyStatus.state === 'running' || comfyStatus.state === 'attached';
  const missingDeps = depChecks.filter((d) => d.active && !d.found);
  const missingCoreDeps = missingDeps.filter((d) => d.category !== 'loras');
  const missingLoraDeps = missingDeps.filter((d) => d.category === 'loras');
  const hasMissingModels = missingDeps.length > 0;
  const hasMissingCoreModels = missingCoreDeps.length > 0;
  const hasAnyQuarkLoRA = missingDeps.some((d) => buildModelSearchLinks(d.filename).isQuark);
  const missingCustomNodes = nodeCheck?.missingNodes || [];
  const hasMissingNodes =
    missingCustomNodes.length > 0 &&
    (Boolean(nodeCheck?.connected) || missingCustomNodes.some((n) => n.isK2Editorial));
  const hasMissingK2 = missingCustomNodes.some((n) => n.isK2Editorial);
  const isCoreModelLocked = hasMissingCoreModels && !bypassModelLock;
  const isNodeLocked = hasMissingNodes && !bypassNodeLock;
  const canStartQueue =
    Boolean(rawWorkflow) && isComfyConnected && !isCoreModelLocked && !isNodeLocked;

  const handleDisableMissingLoras = () => {
    if (missingLoraDeps.length === 0) return;
    const missingNames = new Set(missingLoraDeps.map((d) => d.filename.toLowerCase()));
    const missingStems = new Set(
      missingLoraDeps.map((d) =>
        (d.filename.split(/[\\/]/).pop() || d.filename)
          .replace(/\.(safetensors|ckpt|pt|pth|bin)$/i, '')
          .toLowerCase()
      )
    );
    setOverrides((prev) => {
      const next: WorkflowOverrides = {
        ...prev,
        loraPanels: { ...(prev.loraPanels || {}) }
      };
      for (const ctrl of loraControls) {
        const curSlots = prev.loraPanels?.[ctrl.nodeId] ?? ctrl.slots;
        next.loraPanels![ctrl.nodeId] = curSlots.map((s) => {
          const low = s.lora.toLowerCase();
          const stem = (low.split(/[\\/]/).pop() || low).replace(
            /\.(safetensors|ckpt|pt|pth|bin)$/i,
            ''
          );
          if (missingNames.has(low) || missingStems.has(stem)) {
            return { ...s, on: false };
          }
          return s;
        });
      }
      for (const sc of singleLoraControls) {
        const curName = String(prev[sc.nodeId]?.lora_name ?? sc.loraName).toLowerCase();
        const stem = (curName.split(/[\\/]/).pop() || curName).replace(
          /\.(safetensors|ckpt|pt|pth|bin)$/i,
          ''
        );
        if (missingNames.has(curName) || missingStems.has(stem)) {
          next[sc.nodeId] = { ...(prev[sc.nodeId] || {}), strength_model: 0 };
        }
      }
      return next;
    });
    onNotify(`已一键关闭 ${missingLoraDeps.length} 支缺失 LoRA`);
  };

  const handleUseSuggestedModel = (dep: WorkflowDepCheckItem) => {
    if (!dep.suggestedMatch) return;
    const nextFile = dep.suggestedMatch;
    if (dep.category === 'loras') {
      const loraPanelCtrl = loraControls.find((c) => c.nodeId === dep.nodeId);
      if (loraPanelCtrl) {
        const curSlots = getEffectiveSlots(loraPanelCtrl);
        const formatted = formatLoraForPanel(nextFile, loraPanelCtrl.loaderKind);
        const nextSlots = curSlots.map((s) =>
          s.lora.toLowerCase() === dep.filename.toLowerCase()
            ? { ...s, lora: formatted, on: true }
            : s
        );
        setOverrides((prev) => ({
          ...prev,
          loraPanels: {
            ...(prev.loraPanels || {}),
            [loraPanelCtrl.nodeId]: nextSlots
          }
        }));
        onNotify(`已切换 LoRA 为本地文件：${formatted}`);
        return;
      }
      setNodeOverride(dep.nodeId, 'lora_name', nextFile);
      onNotify(`已切换 LoRA 为本地文件：${nextFile}`);
      return;
    }

    const modelCtrl = modelControls.find((c) => c.nodeId === dep.nodeId);
    const fieldKey =
      modelCtrl?.fieldName ||
      (dep.nodeType === 'UNETLoader' || dep.nodeType === 'UnetLoaderGGUF'
        ? 'unet_name'
        : dep.category === 'checkpoints'
          ? 'ckpt_name'
          : dep.category === 'vae'
            ? 'vae_name'
            : dep.category === 'text_encoders'
              ? 'clip_name'
              : 'model_name');
    setNodeOverride(dep.nodeId, fieldKey, nextFile);
    onNotify(`已改用本地同类模型：${nextFile}`);
  };

  const getMissingDepLocalOptions = (dep: WorkflowDepCheckItem): string[] => {
    const rawList =
      dep.category === 'checkpoints'
        ? [...(liveObjectInfo?.ckptNames || []), ...localModelOptions.checkpoints]
        : dep.category === 'text_encoders'
          ? [...(liveObjectInfo?.clipNames || []), ...localModelOptions.text_encoders]
          : dep.category === 'vae'
            ? [...(liveObjectInfo?.vaeNames || []), ...localModelOptions.vae]
            : dep.category === 'diffusion'
              ? [...(liveObjectInfo?.unetNames || []), ...localModelOptions.diffusion]
              : [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const r of rawList) {
      const clean = String(r || '').trim();
      if (!clean) continue;
      const key = clean.replace(/\\/g, '/').toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
    }
    return out;
  };

  const handleReplaceMissingDepModel = (
    dep: WorkflowDepCheckItem,
    chosenFile: string,
    rememberAlias = true
  ) => {
    if (!chosenFile) return;
    if (dep.category === 'loras') {
      const loraPanelCtrl = loraControls.find((c) => c.nodeId === dep.nodeId);
      if (loraPanelCtrl) {
        const curSlots = getEffectiveSlots(loraPanelCtrl);
        const formatted = formatLoraForPanel(chosenFile, loraPanelCtrl.loaderKind);
        const nextSlots = curSlots.map((s) =>
          s.lora.toLowerCase() === dep.filename.toLowerCase()
            ? { ...s, lora: formatted, on: true }
            : s
        );
        setOverrides((prev) => ({
          ...prev,
          loraPanels: {
            ...(prev.loraPanels || {}),
            [loraPanelCtrl.nodeId]: nextSlots
          }
        }));
      } else {
        setNodeOverride(dep.nodeId, 'lora_name', chosenFile);
      }
    } else {
      const modelCtrl = modelControls.find((c) => c.nodeId === dep.nodeId);
      const fieldKey =
        modelCtrl?.fieldName ||
        (dep.nodeType === 'UNETLoader' || dep.nodeType === 'UnetLoaderGGUF'
          ? 'unet_name'
          : dep.category === 'checkpoints'
            ? 'ckpt_name'
            : dep.category === 'vae'
              ? 'vae_name'
              : dep.category === 'text_encoders'
                ? 'clip_name'
                : 'model_name');
      setNodeOverride(dep.nodeId, fieldKey, chosenFile);
    }

    if (rememberAlias && onSaveModelAlias) {
      void Promise.resolve(onSaveModelAlias(dep.filename, chosenFile)).then(() => {
        if (rawWorkflow) {
          void window.workbench.checkWorkflowDeps(rawWorkflow, overrides).then(setDepChecks).catch(() => {});
        }
      });
    } else {
      onNotify(`已将模型替换为本地文件：${chosenFile}`);
    }
  };

  const conflicts = (a: string, b: string) =>
    inferModelFamilyKey(a) !== 'unknown' && inferModelFamilyKey(b) !== 'unknown' &&
    !areModelFamiliesCompatible(a, b);
  const baseControls = modelControls.filter((c) => c.modelBucket === 'diffusion' ||
    c.modelBucket === 'checkpoints' || /^(unet|checkpoint|diffusionmodel)/i.test(c.nodeType));
  const primaryModelCtrl = baseControls[0];
  const primaryFieldKey = primaryModelCtrl?.fieldName ||
    (primaryModelCtrl?.modelBucket === 'checkpoints' || primaryModelCtrl?.nodeType.startsWith('Checkpoint')
      ? 'ckpt_name' : 'unet_name');
  const nativeName = primaryModelCtrl?.modelName || '';
  const workflowNativeFamily = inferModelFamilyKey(nativeName) !== 'unknown'
    ? inferModelFamilyKey(nativeName) : inferModelFamilyKey(selectedPreset?.family || '');
  const primaryOverride = primaryModelCtrl
    ? String(overrides[primaryModelCtrl.nodeId]?.[primaryFieldKey] || '') : '';
  const activePrimary = primaryOverride || nativeName;
  const clipFields = modelControls.filter((c) => c.modelBucket === 'text_encoders' ||
    /^(dual|triple|quad)?(clip|textencoder)/i.test(c.nodeType)).flatMap((ctrl) => {
    const fields = [{ field: ctrl.fieldName || 'clip_name', native: ctrl.modelName || '' }];
    if (ctrl.secondaryFieldName) fields.push({ field: ctrl.secondaryFieldName, native: ctrl.secondaryModelName || '' });
    return fields.map(({ field, native }) => {
      const override = String(overrides[ctrl.nodeId]?.[field] || '');
      return { nodeId: ctrl.nodeId, field, native, override, name: override || native };
    });
  });
  const removeModelFields = (prev: WorkflowOverrides, fields: { nodeId: string; field: string }[]) => {
    const next = { ...prev };
    for (const { nodeId, field } of fields) {
      const node = { ...next[nodeId] };
      delete node[field];
      if (Object.keys(node).length) next[nodeId] = node;
      else delete next[nodeId];
    }
    return next;
  };

  const resolveScannedFamily = (name: string, categories: string[]): string => {
    const key = loraPathKey(name);
    const manual = loraFamilyOverrides?.[key];
    if (manual) return manual;
    const folderFam = inferFolderFamilyKey(name);
    if (folderFam !== 'unknown') return folderFam;
    const scanned = modelScan?.items.find(
      (m) => categories.includes(m.category) && loraPathKey(m.relativePath) === key
    )?.baseModel;
    if (scanned && scanned !== '未分类' && inferModelFamilyKey(scanned) !== 'unknown') {
      return scanned;
    }
    return name;
  };
  const activePrimaryFamily = resolveScannedFamily(activePrimary, ['diffusion', 'checkpoints']);

  // 多阶段工作流的其他底模可能有独立的原生编码器。
  const conflictingClips = clipFields.filter((clip) => {
    const otherStage = conflicts(clip.native, workflowNativeFamily) && baseControls.slice(1).some((base) =>
      inferModelFamilyKey(base.modelName || '') === inferModelFamilyKey(clip.native));
    const clipFamily = resolveScannedFamily(clip.name, ['text_encoders', 'other']);
    return !(otherStage && !clip.override) && conflicts(activePrimaryFamily, clipFamily);
  });
  const modelClipMismatch = conflictingClips[0];
  const activeLoras = [
    ...loraControls.flatMap((ctrl) => getEffectiveSlots(ctrl).filter((slot) => slot.on).map((slot) => slot.lora)),
    ...singleLoraControls.filter((ctrl) => Number(getNodeValue(ctrl.nodeId, 'strength_model', ctrl.strengthModel)) !== 0)
      .map((ctrl) => String(getNodeValue(ctrl.nodeId, 'lora_name', ctrl.loraName)))
  ];
  const badLoras = activeLoras.filter((name) => {
    const loraFamily = resolveScannedFamily(name, ['loras']);
    return loraFamily && conflicts(activePrimaryFamily, loraFamily);
  });
  const baseMismatch = conflicts(activePrimaryFamily, workflowNativeFamily);
  const familyWarning = (baseMismatch || modelClipMismatch || badLoras.length > 0) && (
    <div className="alert-banner alert-warning" style={{ overflowWrap: 'anywhere' }}>
      <strong>疑似跨家族混搭 · 当前底模 {activePrimary}（仅供参考，不阻止提交）</strong>
      {baseMismatch && <div>与工作流原生底模 {nativeName} 可能不同家族</div>}
      {modelClipMismatch && <div>与 CLIP / TextEncoder {modelClipMismatch.name} 可能不同家族</div>}
      {badLoras.length > 0 && <div>请留意可能不兼容的 LoRA · {badLoras.map((name) =>
        !showR18InStudio && isStudioModelNsfw(name) ? '已隐藏' : name).join('、')}</div>}
      <button className="btn btn-sm" onClick={() => {
        const fields = clipFields.filter((clip) => clip.override &&
          (conflictingClips.includes(clip) || conflicts(clip.override, workflowNativeFamily)));
        setOverrides((prev) => removeModelFields(prev, [
          ...fields, ...(primaryModelCtrl ? [{ nodeId: primaryModelCtrl.nodeId, field: primaryFieldKey }] : [])
        ]));
        lastRecipeBaseModelNodeRef.current = null;
        setQueueError('');
        onNotify('已恢复工作流默认底模与冲突的 CLIP 设置');
      }}>
        <RotateCcw size={11} /> 一键回滚至工作流默认底模/CLIP
      </button>
    </div>
  );


  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        active &&
        (e.ctrlKey || e.metaKey) &&
        e.key === 'Enter' &&
        canStartQueue &&
        !isGenerating
      ) {
        e.preventDefault();
        void handleQueue();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, canStartQueue, isGenerating, bypassModelLock, overrides, uploadedImages, uploadedVideos, randomSeedNodes, mossLayoutEnabled, mossBoxes, controls, rawWorkflow, globalStyle]);

  const isMossWorkflow =
    workspaceMode !== 'video' &&
    (selectedPreset?.family === 'moss' ||
      selectedPreset?.category === 'moss' ||
      modelControls.some((m) => /moss/i.test(m.modelName)));
  const isQwen21Workflow =
    workspaceMode !== 'video' &&
    (selectedPreset?.family === 'qwen21' ||
      dynamicControls.some((c) => c.nodeType === 'TextEncodeQwenImage21'));
  const qwen21GuardrailNotices = useMemo(() => {
    if (!isQwen21Workflow) return [];
    const cfgCtrl = numberControls.find((c) => c.field === 'cfg');
    const qwenEncodeCtrl = dynamicControls.find((c) => c.nodeType === 'TextEncodeQwenImage21');
    const cacheCtrl = dynamicControls.find((c) => c.nodeType === 'QwenImage21Cache');
    const prompt = mainPrompts[0];
    const loras = [
      ...loraControls.flatMap((ctrl) => getEffectiveSlots(ctrl).map((slot) => ({ name: slot.lora, strength: Number(slot.strength), on: slot.on }))),
      ...singleLoraControls.map((ctrl) => ({ name: String(getNodeValue(ctrl.nodeId, 'lora_name', ctrl.loraName)), strength: Number(getNodeValue(ctrl.nodeId, 'strength_model', ctrl.strengthModel)), on: true }))
    ];
    const nodeTypes = dynamicControls.map((ctrl) => ctrl.nodeType);
    const resolutionField = qwenEncodeCtrl?.fields.find((field) => field.name === 'resolution');
    const deviceField = cacheCtrl?.fields.find((field) => field.name === 'device');
    const dtypeField = cacheCtrl?.fields.find((field) => field.name === 'dtype');
    return evaluateQwen21Guardrails({
      cfg: cfgCtrl ? Number(getNodeValue(cfgCtrl.nodeId, cfgCtrl.field, cfgCtrl.value)) : 1,
      activeMultiRefCount: regularImages.filter((control) => enabledImageNodes[control.nodeId] ?? !control.defaultDisabled).length,
      resolution: resolutionField ? Number(getNodeValue(qwenEncodeCtrl!.nodeId, 'resolution', resolutionField.value)) : 1024,
      cacheDevice: deviceField ? String(getNodeValue(cacheCtrl!.nodeId, 'device', deviceField.value)) : 'auto',
      cacheDtype: dtypeField ? String(getNodeValue(cacheCtrl!.nodeId, 'dtype', dtypeField.value)) : 'default',
      loras,
      positivePrompt: prompt ? String(getNodeValue(prompt.nodeId, prompt.field || 'text', prompt.text)) : '',
      promptNodeId: prompt?.nodeId,
      workflowNodeTypes: nodeTypes,
      workflowBaseModel: selectedPreset?.baseModel || 'Qwen-Image-2.1'
    });
  }, [isQwen21Workflow, numberControls, dynamicControls, loraControls, singleLoraControls, mainPrompts, regularImages, enabledImageNodes, overrides, selectedPreset]);
  const canvasRes = useMemo(
    () => inferCanvasResolution(controls, overrides),
    [controls, overrides]
  );

  const hasDraftEdits =
    Object.keys(overrides).length > 0 ||
    Object.keys(uploadedImages).length > 0 ||
    Object.keys(uploadedVideos).length > 0 ||
    mossBoxes.length > 0;

  const handleResetWorkflowDraft = async () => {
    if (!selectedPreset || !rawWorkflow) return;
    deleteWorkflowDraft(getWorkflowDraftKey(selectedPreset));
    await loadWorkflowIntoForm(selectedPreset, rawWorkflow, controls, { ignoreDraft: true });
    onNotify('已恢复当前工作流默认参数');
  };

  useEffect(() => {
    setMossLayoutOpen(false);
    if (!isMossWorkflow) {
      setMossLayoutEnabled(false);
    }
  }, [workspaceMode, selectedPreset?.id, isMossWorkflow]);

  useEffect(() => {
    if (!rawWorkflow) {
      setNodeCheck(null);
      return;
    }
    void window.workbench.checkMissingNodes(rawWorkflow).then(setNodeCheck).catch(() => {});
  }, [rawWorkflow, comfyStatus.state, k2Status?.installed, nodeRefresh]);

  const handleRefreshMissingNodes = async () => {
    await window.workbench.refreshComfyObjectInfo().catch(() => false);
    const k2 = await window.workbench.getK2PluginStatus().catch(() => null);
    if (k2) setK2Status(k2);
    if (rawWorkflow) {
      const check = await window.workbench.checkMissingNodes(rawWorkflow).catch(() => null);
      if (check) setNodeCheck(check);
    }
    onNotify('已刷新自定义节点状态');
  };

  const handleInstallK2FromGitHub = async () => {
    setK2Busy(true);
    try {
      const res = await window.workbench.installK2FromGitHub();
      setK2Status(res.status);
      onNotify(res.message);
      if (rawWorkflow) {
        const check = await window.workbench.checkMissingNodes(rawWorkflow).catch(() => null);
        if (check) setNodeCheck(check);
      }
    } finally {
      setK2Busy(false);
    }
  };

  const handleImportK2Zip = async () => {
    setK2Busy(true);
    try {
      const res = await window.workbench.importK2FromZip();
      setK2Status(res.status);
      if (!res.canceled) onNotify(res.message);
      if (rawWorkflow) {
        const check = await window.workbench.checkMissingNodes(rawWorkflow).catch(() => null);
        if (check) setNodeCheck(check);
      }
    } finally {
      setK2Busy(false);
    }
  };

  useEffect(() => {
    if (!rawWorkflow) return;
    const timer = window.setTimeout(() => {
      void window.workbench.checkWorkflowDeps(rawWorkflow, overrides).then(setDepChecks).catch(() => {});
    }, 160);
    return () => window.clearTimeout(timer);
  }, [rawWorkflow, overrides, modelScan, nodeRefresh]);

  const handleLookupMissingModels = async () => {
    if (missingDeps.length === 0) return;
    setLookingUpModels(true);
    try {
      const next: Record<string, OnlineModelMatch[]> = { ...onlineModelMatches };
      await Promise.all(
        missingDeps.map(async (dep) => {
          const res = await window.workbench.lookupModelOnline(dep.filename).catch(() => null);
          if (res?.matches) {
            next[dep.filename] = res.matches;
          }
        })
      );
      setOnlineModelMatches(next);
      onNotify('已完成缺失模型在线检索');
    } finally {
      setLookingUpModels(false);
    }
  };

  const handleRefreshModelsAndEngine = onRefreshModels;

  // Summary metrics for right pane
  const activeResolutionCtrl = resolutionControls[0];
  const currentRatioLabel = activeResolutionCtrl
    ? getNodeValue(activeResolutionCtrl.nodeId, 'aspect_ratio', activeResolutionCtrl.aspectRatio).split(' ')[0]
    : '';
  const currentMpLabel = activeResolutionCtrl
    ? getNodeValue(activeResolutionCtrl.nodeId, 'megapixels', activeResolutionCtrl.megapixels)
    : '';
  const activeLoraStats = useMemo(() => {
    const c = loraControls[0];
    let count = 0;
    let sum = 0;
    if (c) {
      const slots = getEffectiveSlots(c).filter((s) => s.on);
      count += slots.length;
      sum += slots.reduce((acc, s) => acc + s.strength, 0);
    }
    for (const sc of singleLoraControls) {
      const st = Number(getNodeValue(sc.nodeId, 'strength_model', sc.strengthModel));
      const ln = String(getNodeValue(sc.nodeId, 'lora_name', sc.loraName));
      if (ln && st > 0) {
        count += 1;
        sum += st;
      }
    }
    return count > 0 || c || singleLoraControls.length > 0 ? { count, sum } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loraControls, singleLoraControls, overrides]);

  const studioPrivacyMaskMode: PrivacyMaskMode = privacy?.maskMode || 'off';
  const studioResolvedMaskMode: 'veil' | 'mosaic' =
    studioPrivacyMaskMode === 'mosaic' ? 'mosaic' : 'veil';

  const isCurrentSessionR18 = useMemo(() => {
    for (const mc of modelControls) {
      const fk =
        mc.fieldName ||
        (mc.nodeType === 'CheckpointLoaderSimple'
          ? 'ckpt_name'
          : mc.nodeType === 'CLIPLoader'
            ? 'clip_name'
            : mc.nodeType === 'VAELoader'
              ? 'vae_name'
              : 'unet_name');
      const mv = String(overrides[mc.nodeId]?.[fk] ?? mc.modelName ?? '');
      if (mv && isStudioModelNsfw(mv)) return true;
    }
    for (const lc of loraControls) {
      const slots = overrides.loraPanels?.[lc.nodeId] ?? lc.slots;
      if (slots.some((s) => s.on && s.lora && isStudioModelNsfw(s.lora))) return true;
    }
    for (const sc of singleLoraControls) {
      const st = Number(overrides[sc.nodeId]?.['strength_model'] ?? sc.strengthModel);
      const ln = String(overrides[sc.nodeId]?.['lora_name'] ?? sc.loraName ?? '');
      if (ln && st > 0 && isStudioModelNsfw(ln)) return true;
    }
    for (const pc of mainPrompts) {
      const text = String(overrides[pc.nodeId]?.[pc.field || 'text'] ?? pc.text ?? '');
      if (isPromptLikelyNsfw(text)) return true;
    }
    return false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelControls, loraControls, singleLoraControls, mainPrompts, overrides, nsfwModelKeySet, privacy]);

  const isCurrentSessionR18Ref = useRef(isCurrentSessionR18);
  isCurrentSessionR18Ref.current = isCurrentSessionR18;
  const autoMaskR18OutputsRef = useRef(privacy?.autoMaskR18Outputs !== false);
  autoMaskR18OutputsRef.current = privacy?.autoMaskR18Outputs !== false;

  useEffect(() => {
    if (!studioCtxMenu) return;
    const onClose = () => setStudioCtxMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStudioCtxMenu(null);
    };
    window.addEventListener('click', onClose);
    window.addEventListener('contextmenu', onClose);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', onClose);
      window.removeEventListener('contextmenu', onClose);
      window.removeEventListener('keydown', onKey);
    };
  }, [studioCtxMenu]);

  const openStudioMediaContextMenu = (
    e: React.MouseEvent,
    fullPath: string,
    filename: string,
    isVideo: boolean
  ) => {
    if (!fullPath) return;
    e.preventDefault();
    e.stopPropagation();
    const menuW = 196;
    const menuH = 180;
    const x = Math.min(e.clientX, window.innerWidth - menuW - 12);
    const y = Math.min(e.clientY, window.innerHeight - menuH - 12);
    setStudioCtxMenu({ x: Math.max(8, x), y: Math.max(8, y), fullPath, filename, isVideo });
  };

  const handleDeleteStudioMedia = async (fullPath: string, filename: string) => {
    const res = await window.workbench.deleteGalleryItem(fullPath);
    if (!res.ok) {
      onNotify(`删除失败: ${res.error || '未知错误'}`);
      return;
    }
    const nextOutputs = outputs.filter((o) => o.fullPath !== fullPath);
    const nextRecent = recentGallery.filter((g) => g.fullPath !== fullPath);
    setOutputs(nextOutputs);
    setRecentGallery(nextRecent);
    if (selectedLocalPreviewPath === fullPath) {
      const nextFallback = nextOutputs[0];
      const nextRecentFallback = nextRecent[0];
      if (nextFallback) {
        const isVid = /\.(mp4|webm|mov)$/i.test(nextFallback.filename || '');
        setSelectedOutputKey(nextFallback.url);
        setLivePreviewIsVideo(isVid);
        setLivePreviewUrl(nextFallback.url);
        setSelectedLocalPreviewPath(nextFallback.fullPath || '');
      } else if (nextRecentFallback) {
        const nextUrl = toMediaUrl(nextRecentFallback.fullPath);
        setSelectedOutputKey(nextUrl);
        setLivePreviewIsVideo(Boolean(nextRecentFallback.isVideo));
        setLivePreviewUrl(nextUrl);
        setSelectedLocalPreviewPath(nextRecentFallback.fullPath);
      } else {
        setSelectedOutputKey('');
        setLivePreviewUrl('');
        setLivePreviewIsVideo(false);
        setSelectedLocalPreviewPath('');
      }
    }
    onNotify(`已移入系统回收站: ${filename}`);
  };

  const handleToggleStudioMediaPrivate = (fullPath: string, filename: string) => {
    if (!onUpdatePrivacy) return;
    const key = normalizePrivacyKey(fullPath);
    const cur = privacy?.nsfwGalleryPaths || [];
    const exists = cur.some((p) => normalizePrivacyKey(p) === key);
    const next = exists
      ? cur.filter((p) => normalizePrivacyKey(p) !== key)
      : [...cur, fullPath];
    onUpdatePrivacy({ nsfwGalleryPaths: next });
    onNotify(exists ? `已取消私密标记: ${filename}` : `已标记为私密隐藏: ${filename}`);
  };

  const isMediaPathProtected = (localPath?: string): boolean => {
    if (bossKeyActive) return true;
    if (studioPrivacyMaskMode !== 'off') return true;
    if (privacy?.autoMaskR18Outputs === false) return false;
    if (localPath && isPathInNsfwGallery(localPath, privacy)) return true;
    if (isCurrentSessionR18 && !localPath) return true;
    if (
      isCurrentSessionR18 &&
      localPath &&
      outputs.some((o) => o.fullPath && o.fullPath === localPath)
    ) {
      return true;
    }
    return false;
  };

  const livePreviewMasked =
    bossKeyActive ||
    studioPrivacyMaskMode !== 'off' ||
    (privacy?.autoMaskR18Outputs !== false &&
      (isCurrentSessionR18 ||
        (selectedLocalPreviewPath
          ? isPathInNsfwGallery(selectedLocalPreviewPath, privacy)
          : false)));

  const cycleStudioMaskMode = () => {
    if (!onUpdatePrivacy) return;
    const next: PrivacyMaskMode =
      studioPrivacyMaskMode === 'off'
        ? 'veil'
        : studioPrivacyMaskMode === 'veil'
          ? 'mosaic'
          : 'off';
    onUpdatePrivacy({ maskMode: next });
    onNotify(
      next === 'off'
        ? '已关闭预览防社死遮罩'
        : next === 'veil'
          ? '已开启纯色幕布防社死遮罩'
          : '已开启像素马赛克防社死遮罩'
    );
  };

  const handleViewportUpscale = async () => {
    if (!selectedLocalPreviewPath || upscaling || isGenerating) return;
    if (!isComfyConnected) {
      onNotify('请先启动或探测 ComfyUI 引擎后再使用一键超分');
      return;
    }
    setUpscaling(true);
    setQueueError('');
    setIsGenerating(true);
    setStatusText(`提交${livePreviewIsVideo ? '视频' : '图片'}超分 ×${upscaleScale}...`);
    const runId = `${Date.now()}`;
    setRunHistory((prev) => [
      {
        id: runId,
        presetName: `一键${livePreviewIsVideo ? '视频' : '图片'}超分 ×${upscaleScale}`,
        status: 'running',
        startedAt: Date.now()
      },
      ...prev.slice(0, 5)
    ]);
    try {
      const res = await window.workbench.runUpscale({
        mediaPath: selectedLocalPreviewPath,
        mediaType: livePreviewIsVideo ? 'video' : 'image',
        scale: upscaleScale
      });
      if (res.prompt_id) {
        activePromptIdRef.current = res.prompt_id;
      }
      if (res.node_errors && Object.keys(res.node_errors).length > 0) {
        setQueueError(`节点校验警告: ${JSON.stringify(res.node_errors)}`);
      } else {
        onNotify(
          `已提交${livePreviewIsVideo ? '视频' : '图片'} ×${upscaleScale} 超分（${
            res.mode === 'custom' ? '自定义工作流' : '原生 SeedVR2'
          }）`
        );
      }
    } catch (err) {
      setIsGenerating(false);
      setStatusText('超分提交失败');
      const msg = err instanceof Error ? err.message : String(err);
      setQueueError(msg);
      onNotify(msg);
      setRunHistory((prev) =>
        prev.map((item) => (item.id === runId ? { ...item, status: 'error' } : item))
      );
    } finally {
      setUpscaling(false);
    }
  };

  const handleImportPreviewParams = async () => {
    if (!selectedLocalPreviewPath || livePreviewIsVideo) return;
    try {
      const meta = await window.workbench.readGalleryMeta(selectedLocalPreviewPath);
      if (meta.workflowJson) {
        const parsedControls = await window.workbench
          .reparseWorkflowControls(meta.workflowJson)
          .catch(() => extractEditableControls(meta.workflowJson));
        await loadWorkflowIntoForm(
          {
            id: `imported-${Date.now()}`,
            name: `${meta.filename} (图片工作流)`,
            family: 'generic',
            badge: 'PNG参数',
            description: selectedLocalPreviewPath,
            filePath: selectedLocalPreviewPath,
            source: 'imported'
          },
          meta.workflowJson,
          parsedControls
        );
        onNotify(`已从「${meta.filename}」导入完整工作流与参数`);
        return;
      }
      let applied = false;
      if (meta.positivePrompts.length > 0 && mainPrompts[0]) {
        setNodeOverride(mainPrompts[0].nodeId, mainPrompts[0].field || 'text', meta.positivePrompts[0]);
        applied = true;
      }
      if (meta.seed !== undefined && samplerControls[0]) {
        setNodeOverride(samplerControls[0].nodeId, 'seed', meta.seed);
        applied = true;
      }
      onNotify(
        applied
          ? `已将「${meta.filename}」的提示词与种子参数填入当前工作流`
          : '该图片未包含 ComfyUI 参数元数据（仅 PNG 保留工作流信息）'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err));
    }
  };

  const toggleReferenceImageSlot = (nodeId: string, enabled: boolean) => {
    setEnabledImageNodes((prev) => ({ ...prev, [nodeId]: enabled }));
    setNodeOverride(nodeId, '__enabled', enabled);
  };
  const replaceReferenceImage = (nodeId: string, localPath: string, previewUrl = toMediaUrl(localPath)) => {
    setUploadedImages((prev) => ({ ...prev, [nodeId]: { localPath, previewUrl } }));
    setMaskedImageNodes((prev) => ({ ...prev, [nodeId]: false }));
    const ctrl = imageControls.find((c) => c.nodeId === nodeId);
    if (ctrl?.optional) {
      setEnabledImageNodes((prev) => ({ ...prev, [nodeId]: true }));
      setNodeOverride(nodeId, '__enabled', true);
    }
  };
  const pickReferenceImage = async (nodeId: string) => {
    const picked = await window.workbench.pickImageFile();
    if (picked) replaceReferenceImage(nodeId, picked.filePath, picked.dataUrl);
  };
  const dropReferenceImage = (nodeId: string, file: File) => {
    const localPath = window.workbench.getPathForFile(file);
    if (!localPath || !/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(localPath)) { onNotify('请拖入 PNG / JPG / WebP / GIF / BMP 图片'); return; }
    replaceReferenceImage(nodeId, localPath);
  };
  const clearReferenceImage = (nodeId: string) => {
    setUploadedImages((prev) => { const next = { ...prev }; delete next[nodeId]; return next; });
    setMaskedImageNodes((prev) => { const next = { ...prev }; delete next[nodeId]; return next; });
    const ctrl = imageControls.find((c) => c.nodeId === nodeId);
    if (ctrl?.optional) {
      setEnabledImageNodes((prev) => ({ ...prev, [nodeId]: false }));
      setNodeOverride(nodeId, '__enabled', false);
    }
  };
  const swapReferenceImages = (a: string, b: string) => {
    if (!uploadedImages[a] && !uploadedImages[b]) return;
    setUploadedImages((prev) => {
      const next = { ...prev }; const av = next[a]; const bv = next[b];
      if (av) next[b] = av; else delete next[b];
      if (bv) next[a] = bv; else delete next[a];
      return next;
    });
    setMaskedImageNodes((prev) => ({ ...prev, [a]: Boolean(prev[b]), [b]: Boolean(prev[a]) }));
    const ctrlA = imageControls.find((c) => c.nodeId === a);
    const ctrlB = imageControls.find((c) => c.nodeId === b);
    const nextAEnabled = Boolean(uploadedImages[b]);
    const nextBEnabled = Boolean(uploadedImages[a]);
    if (ctrlA?.optional) {
      setEnabledImageNodes((prev) => ({ ...prev, [a]: nextAEnabled }));
      setNodeOverride(a, '__enabled', nextAEnabled);
    }
    if (ctrlB?.optional) {
      setEnabledImageNodes((prev) => ({ ...prev, [b]: nextBEnabled }));
      setNodeOverride(b, '__enabled', nextBEnabled);
    }
  };
  const openMaskFor = (ctrl: Extract<EditableControl, { kind: 'image' }>) => setMaskTarget(ctrl);

  return (
    <div className="studio-split">
      {/* Left: Clean Partitioned Parameter Flow */}
      <section className="pane">
        <div className="pane-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {workspaceMode === 'create' ? (
              <div className="mode-tabs">
                {CREATE_SUBMODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`mode-tab ${createSubmode === m.id ? 'active' : ''}`}
                    onClick={() => setCreateSubmode(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            ) : (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Film size={16} color="#8b5cf6" /> 视频创作专区
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm btn-violet-soft"
              onClick={() => {
                setK2TargetPromptNodeId(mainPrompts[0]?.nodeId || null);
                setK2ModalOpen(true);
              }}
              title="打开 K2 长文出题可视化面板（不限白垩光，所有工作流均可使用）"
            >
              <Sparkles size={12} /> K2 长文出题
            </button>
            <button className="btn btn-sm" onClick={() => void handleImportJson()}>
              <FileJson size={12} /> 导入 JSON
            </button>
            {hasDraftEdits && Boolean(rawWorkflow) && (
              <button
                className="btn btn-sm"
                onClick={() => void handleResetWorkflowDraft()}
                title="清空此工作流的修改缓存并恢复默认"
              >
                <RotateCcw size={12} /> 恢复默认
              </button>
            )}
            <button
              className="btn btn-sm"
              disabled={!rawWorkflow}
              onClick={() => {
                const baseName = (selectedPreset?.name || '我的预设').replace(/\.json$/i, '');
                const detected = detectWorkflowBaseModel(rawWorkflow, baseName, baseModelRules);
                setNewPresetName(`${baseName} 副本`);
                setNewPresetCat(workspaceMode === 'video' ? 'video' : createSubmode);
                setNewPresetBaseModel(
                  detected.baseModel !== '未分类'
                    ? detected.baseModel
                    : selectedPreset?.baseModel || ''
                );
                setSavingPresetOpen((v) => !v);
              }}
            >
              <BookmarkPlus size={12} /> 存为预设
            </button>
            <button
              className="btn btn-sm"
              disabled={!rawWorkflow}
              onClick={async () => {
                const res = await window.workbench.exportWorkflowJson({
                  rawWorkflow,
                  overrides,
                  suggestedName: selectedPreset?.id || 'workflow'
                });
                if (!res.canceled && res.filePath) {
                  onNotify(`已导出: ${res.filePath}`);
                }
              }}
            >
              <Download size={12} /> 导出方案
            </button>
            {selectedPreset?.source === 'imported' && selectedPreset.filePath ? (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                title="从最近导入列表移除当前工作流"
                onClick={() => {
                  const targetPath = selectedPreset.filePath;
                  const next = removeRecentImported(targetPath);
                  setRecentImported(next);
                  void window.workbench.saveRecentImported(next).catch(() => {});
                  if (visiblePresets.length > 0) {
                    void handleSelectPreset(visiblePresets[0]);
                  }
                  onNotify('已从最近导入移除');
                }}
              >
                <Trash2 size={12} /> 移除此导入
              </button>
            ) : selectedPreset ? (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                title={
                  selectedPreset.source === 'core' && selectedPreset.id.startsWith('user-')
                    ? '删除当前选中的本地预设'
                    : '从预设列表移除当前预设（可恢复）'
                }
                onClick={() => handleRemovePreset(selectedPreset)}
              >
                <Trash2 size={12} />{' '}
                {selectedPreset.source === 'core' && selectedPreset.id.startsWith('user-')
                  ? '删除当前预设'
                  : '移除当前预设'}
              </button>
            ) : null}
          </div>
        </div>

        <div className="pane-scroll">
          {savingPresetOpen && Boolean(rawWorkflow) && (
            <div className="card-soft" style={{ gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 600 }}>保存当前工作流为本地预设</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  className="input"
                  style={{ flex: 1, minWidth: 160 }}
                  value={newPresetName}
                  placeholder="输入预设名称..."
                  onChange={(e) => setNewPresetName(e.target.value)}
                />
                <select
                  className="select"
                  style={{ width: 130 }}
                  value={newPresetCat}
                  onChange={(e) => setNewPresetCat(e.target.value as WorkflowCategory)}
                >
                  <option value="txt2img">文生图</option>
                  <option value="img2img">图生图</option>
                  <option value="edit">图像编辑</option>
                  <option value="replace">替换背景·人物</option>
                  <option value="video">视频创作</option>
                </select>
                <input
                  className="input"
                  style={{ width: 150 }}
                  list="studio-preset-basemodel-list"
                  value={newPresetBaseModel}
                  placeholder="底模分区（可自动识别）"
                  onChange={(e) => setNewPresetBaseModel(e.target.value)}
                />
                <datalist id="studio-preset-basemodel-list">
                  {BUILTIN_BASE_MODEL_LABELS.map((bm) => (
                    <option key={bm} value={bm} />
                  ))}
                </datalist>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    onSaveUserPreset({
                      name: newPresetName,
                      category: newPresetCat,
                      baseModel: newPresetBaseModel.trim() || undefined,
                      rawWorkflow
                    });
                    setTxtSeriesFilter(newPresetBaseModel.trim() || 'all');
                    if (newPresetCat !== 'video') {
                      setCreateSubmode(newPresetCat);
                    }
                    setSavingPresetOpen(false);
                  }}
                >
                  确认保存
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setSavingPresetOpen(false)}
                >
                  取消
                </button>
              </div>
            </div>
          )}

          {availableSeriesPartitions.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)', fontWeight: 600 }}>
                底模分区:
              </span>
              <div className="chip-row">
                <button
                  type="button"
                  className={`chip-btn ${txtSeriesFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setTxtSeriesFilter('all')}
                >
                  全部 ({modeBasePresets.length})
                </button>
                {availableSeriesPartitions.map((part) => {
                  const modeLabel = getTaskCategoryShortLabel(
                    workspaceMode === 'video' ? 'video' : createSubmode
                  );
                  return (
                    <button
                      key={part.baseModel}
                      type="button"
                      className={`chip-btn ${txtSeriesFilter === part.baseModel ? 'active' : ''}`}
                      onClick={() => setTxtSeriesFilter(part.baseModel)}
                    >
                      {part.baseModel} {modeLabel} ({part.count})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Clean Horizontal Preset Strip with Cover Thumbnails */}
          {visiblePresets.length > 0 ? (
            <div className="preset-strip">
              {visiblePresets.map((p) => {
                const coverPath = presetCovers[p.id] || sidecarCovers[p.id] || '';
                const isUserSaved = p.source === 'core' && p.id.startsWith('user-');
                const isActive = selectedPreset?.id === p.id;
                return (
                  <div
                    key={p.id}
                    className={`preset-chip-wrap has-del ${isActive ? 'active' : ''}`}
                  >
                    <button
                      type="button"
                      className="preset-chip-main"
                      onClick={() => void handleSelectPreset(p)}
                      title={p.description}
                    >
                      {coverPath && (
                        <img
                          className="preset-chip-cover"
                          src={toMediaUrl(coverPath)}
                          alt={p.name}
                        />
                      )}
                      <span className="preset-chip-name">{p.name}</span>
                      <span className={`pill ${p.family === 'moss' ? 'pill-cyan' : 'pill-violet'}`}>
                        {p.badge}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="preset-chip-del"
                      title={isUserSaved ? '删除此本地预设' : '从列表移除此预设（可恢复）'}
                      aria-label={isUserSaved ? '删除此本地预设' : '从列表移除此预设'}
                      onClick={() => handleRemovePreset(p)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="card-soft" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                当前分区暂无预设，可直接将 ComfyUI 工作流 .json 拖入窗口或点击右上角“导入 JSON”。
              </span>
              <button className="btn btn-sm" onClick={() => void handleImportJson()}>
                <FileJson size={12} /> 选择文件
              </button>
            </div>
          )}

          <PresetNotices preset={selectedPreset} />
          {isQwen21Workflow && qwen21GuardrailNotices.length > 0 && (
            <div className="studio-preset-notices" role="note" aria-label="Qwen 2.1 参数防呆提醒">
              {qwen21GuardrailNotices.map((notice) => (
                <div key={notice.id}>
                  <span className={`pill ${notice.severity === 'warning' ? 'pill-amber' : 'pill-slate'}`}><AlertTriangle size={12} /> {notice.title}</span>
                  <span>{notice.message}</span>
                  {notice.quickFix?.kind === 'prepend_prefix' && (
                    <button type="button" className="btn btn-sm" onClick={() => {
                      const target = mainPrompts.find((prompt) => prompt.nodeId === notice.quickFix?.nodeId) || mainPrompts[0];
                      if (!target) return;
                      const field = target.field || 'text';
                      const current = String(getNodeValue(target.nodeId, field, target.text));
                      setNodeOverride(target.nodeId, field, prependQwen21TriggerPrefix(current, notice.quickFix!.prefix));
                    }}>一键补全触发前缀</button>
                  )}
                </div>
              ))}
            </div>
          )}

          {hiddenPresetIds.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-tertiary)' }}>
              <span>已隐藏 {hiddenPresetIds.length} 个预设卡片</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleRestoreHiddenPresets}
              >
                <RotateCcw size={11} /> 恢复已移除预设 ({hiddenPresetIds.length})
              </button>
            </div>
          )}

          {recentImported.length > 0 && (
            <div className="recent-imported-section">
              <div className="recent-imported-head">
                <span>最近导入 ({recentImported.length})</span>
                <button
                  type="button"
                  className="recent-clear-btn"
                  onClick={() => {
                    const wasImported = selectedPreset?.source === 'imported';
                    const next = clearRecentImported();
                    setRecentImported(next);
                    void window.workbench.saveRecentImported(next).catch(() => {});
                    if (wasImported && visiblePresets.length > 0) {
                      void handleSelectPreset(visiblePresets[0]);
                    }
                    onNotify('已清空最近导入记录');
                  }}
                >
                  <Trash2 size={11} /> 清空全部
                </button>
              </div>
              <div className="preset-strip">
                {recentImported.slice(0, MAX_RECENT_IMPORTED).map((item) => {
                  const isActive =
                    selectedPreset?.source === 'imported' &&
                    selectedPreset.filePath === item.filePath;
                  const displayName = item.name.replace(/\.json$/i, '');
                  return (
                    <div
                      key={item.filePath}
                      className={`preset-chip-wrap has-del ${isActive ? 'active' : ''}`}
                    >
                      <button
                        type="button"
                        className="preset-chip-main"
                        title={item.filePath}
                        onClick={async () => {
                          try {
                            const loaded = await window.workbench.loadWorkflowFile(item.filePath);
                            const importedMeta = buildImportedPresetMeta(loaded.filePath, loaded.raw);
                            if (importedMeta.category && importedMeta.category !== 'video') {
                              setCreateSubmode(importedMeta.category);
                            }
                            if (importedMeta.baseModel) {
                              setTxtSeriesFilter(importedMeta.baseModel);
                            }
                            await loadWorkflowIntoForm(importedMeta, loaded.raw, loaded.controls);
                          } catch {
                            onNotify(`未能打开文件: ${item.name}`);
                          }
                        }}
                      >
                        <span className="preset-chip-name">{displayName}</span>
                        <span className="pill pill-cyan">JSON</span>
                      </button>
                      <button
                        type="button"
                        className="preset-chip-del"
                        title="从最近导入移除"
                        aria-label="从最近导入移除"
                        onClick={() => {
                          const next = removeRecentImported(item.filePath);
                          setRecentImported(next);
                          void window.workbench.saveRecentImported(next).catch(() => {});
                          if (isActive && visiblePresets.length > 0) {
                            void handleSelectPreset(visiblePresets[0]);
                          }
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Missing Model Health Guard */}
          {missingDeps.length > 0 && (
            <div className="alert-banner missing-models-card">
              <div className="missing-models-head">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                  <AlertTriangle size={14} />
                  {bypassModelLock
                    ? `检测到 ${missingDeps.length} 个未匹配模型（已忽略锁定，缺失 LoRA 将自动跳过）`
                    : !hasMissingCoreModels
                      ? `仅缺 ${missingLoraDeps.length} 支 LoRA（不阻断出图，提交时会自动跳过或可一键关闭）`
                      : `缺少 ${missingCoreDeps.length} 个底模/核心组件${
                          missingLoraDeps.length > 0 ? ` + ${missingLoraDeps.length} 支 LoRA` : ''
                        }，已锁定出图`}
                </span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {hasAnyQuarkLoRA && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void window.workbench.openExternal(K2_CHALK_LORA_QUARK_URL)}
                      title="打开夸克网盘下载白垩光内置画风 LoRA 合集"
                    >
                      <ExternalLink size={11} /> 夸克网盘下载白垩光 LoRA
                    </button>
                  )}
                  {missingLoraDeps.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={handleDisableMissingLoras}
                      title="将面板中本地不存在的 LoRA 一键关闭"
                    >
                      一键关闭缺失 LoRA ({missingLoraDeps.length})
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={lookingUpModels}
                    onClick={() => void handleLookupMissingModels()}
                  >
                    <Search size={11} /> {lookingUpModels ? '查询中...' : '联网查直链'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleRefreshModelsAndEngine()}
                    title="重新扫描本地磁盘模型并刷新 ComfyUI object_info 节点缓存"
                  >
                    <RefreshCw size={11} /> 刷新模型
                  </button>
                  <button type="button" className="btn btn-sm" onClick={onGoToModels}>
                    模型库
                  </button>
                  {onOpenSettings && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={onOpenSettings}
                      title="配置共享模型目录或 extra_model_paths.yaml 外部多盘路径"
                    >
                      <FolderOpen size={11} /> 模型目录
                    </button>
                  )}
                  <button
                    type="button"
                    className={`btn btn-sm ${bypassModelLock ? 'btn-active-pin' : ''}`}
                    onClick={() => {
                      const next = !bypassModelLock;
                      setBypassModelLock(next);
                      onNotify(
                        next
                          ? '已开启「忽略锁定继续」：将跳过缺失 LoRA 并允许直接提交出图'
                          : '已恢复核心模型缺失锁定保护'
                      );
                    }}
                    title="跳过缺失 LoRA 与模型检测锁，直接提交给 ComfyUI 执行"
                  >
                    {bypassModelLock ? '✓ 已忽略锁定（可出图）' : '忽略锁定继续'}
                  </button>
                </div>
              </div>

              <div className="missing-models-list">
                {missingDeps.map((dep, i) => {
                  const links = buildModelSearchLinks(dep.filename);
                  const matches = onlineModelMatches[dep.filename] || [];
                  return (
                    <div key={`${dep.nodeId}-${i}`} className="missing-model-row">
                      <div className="missing-model-meta">
                        <span className="pill pill-amber">{dep.category}</span>
                        <span className="missing-model-name" title={dep.filename}>
                          {dep.filename}
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                          ({dep.nodeTitle})
                        </span>
                        {dep.suggestedMatch && (
                          <>
                            <button
                              type="button"
                              className="trigger-chip"
                              onClick={() => handleUseSuggestedModel(dep)}
                              title="点击立即改用本地同名/相近版本文件"
                            >
                              改用本地：{dep.suggestedMatch}
                            </button>
                            {onSaveModelAlias && (
                              <button
                                type="button"
                                className="trigger-chip"
                                onClick={() => {
                                  handleUseSuggestedModel(dep);
                                  void Promise.resolve(onSaveModelAlias(dep.filename, dep.suggestedMatch!)).then(() => {
                                    if (rawWorkflow) {
                                      void window.workbench.checkWorkflowDeps(rawWorkflow, overrides).then(setDepChecks).catch(() => {});
                                    }
                                  });
                                }}
                                title="替换并永久记住为智能别名，以后导入含此模型的工作流不再标红"
                              >
                                <Link2 size={10} /> 替换并记住别名
                              </button>
                            )}
                          </>
                        )}
                        {(() => {
                          const localOpts =
                            dep.category === 'loras'
                              ? (modelScan?.items || []).filter((m) => m.category === 'loras').map((m) => m.relativePath)
                              : getMissingDepLocalOptions(dep);
                          if (localOpts.length === 0) return null;
                          return (
                            <div style={{ width: 235, maxWidth: '100%' }}>
                              <SearchableSelect
                                value=""
                                options={localOpts}
                                compact
                                minSearchThreshold={12}
                                emptyOptionLabel={`替换并记住别名 (${localOpts.length})...`}
                                searchPlaceholder="搜索本地模型/LoRA..."
                                selectStyle={{ padding: '2px 8px', fontSize: 11, height: 24 }}
                                title="替换为本机已有模型并自动记住智能别名映射"
                                onChange={(val) => {
                                  if (val) {
                                    handleReplaceMissingDepModel(dep, val, true);
                                  }
                                }}
                              />
                            </div>
                          );
                        })()}
                      </div>
                      <div className="missing-model-links">
                        {links.directUrl && (
                          <button
                            type="button"
                            className="trigger-chip"
                            onClick={() => void window.workbench.openExternal(links.directUrl!)}
                            title={links.directLabel}
                          >
                            <ExternalLink size={10} /> {links.isQuark ? '夸克网盘下载' : '推荐直链'}
                          </button>
                        )}
                        {matches.slice(0, 2).map((m) => (
                          <button
                            key={m.repoId}
                            type="button"
                            className="trigger-chip"
                            onClick={() => void window.workbench.openExternal(m.mirrorUrl)}
                            title={`HF 镜像仓库: ${m.repoId}`}
                          >
                            <ExternalLink size={10} /> {m.repoId}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="trigger-chip"
                          onClick={() => void window.workbench.openExternal(links.hfMirrorSearch)}
                        >
                          HF镜像搜
                        </button>
                        <button
                          type="button"
                          className="trigger-chip"
                          onClick={() => void window.workbench.openExternal(links.modelScopeSearch)}
                        >
                          魔搭搜
                        </button>
                        <button
                          type="button"
                          className="trigger-chip"
                          onClick={() => void window.workbench.openExternal(links.civitaiSearch)}
                        >
                          Civitai
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Missing Custom Nodes Guard */}
          {hasMissingNodes && (
            <div className="alert-banner missing-models-card">
              <div className="missing-models-head">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                  <AlertTriangle size={14} />
                  {bypassNodeLock
                    ? `检测到 ${missingCustomNodes.length} 个未识别节点（已忽略节点锁定）`
                    : `缺少 ${missingCustomNodes.length} 个自定义节点，已锁定出图`}
                </span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleRefreshMissingNodes()}
                  >
                    <RefreshCw size={11} /> 刷新节点状态
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${bypassNodeLock ? 'btn-active-pin' : ''}`}
                    onClick={() => setBypassNodeLock((v) => !v)}
                  >
                    {bypassNodeLock ? '✓ 已忽略节点锁' : '忽略节点锁定继续'}
                  </button>
                </div>
              </div>
              <div className="missing-models-list">
                {missingCustomNodes.map((n) => (
                  <div key={n.nodeType} className="missing-model-row">
                    <div className="missing-model-meta">
                      <span className="pill pill-amber">节点</span>
                      <span className="missing-model-name">{n.nodeType}</span>
                      <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                        ({n.titles.slice(0, 2).join(' / ')})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              {hasMissingK2 && (
                <div className="k2-install-banner">
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                    检测到工作流依赖「Comfyui-K2-Editorial」扩展节点（0 显存占用），可一键安装或通过网盘/ZIP 导入：
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={k2Busy}
                      onClick={() => void handleInstallK2FromGitHub()}
                    >
                      <Download size={11} /> {k2Busy ? '安装中...' : 'GitHub 一键安装 K2-Editorial'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        void window.workbench.openExternal(
                          k2Status?.quarkFallbackUrl || 'https://pan.quark.cn/s/bfad1553f7b9'
                        )
                      }
                    >
                      <ExternalLink size={11} /> 夸克网盘备用下载
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={k2Busy}
                      onClick={() => void handleImportK2Zip()}
                    >
                      <Upload size={11} /> 本地 ZIP 一键导入
                    </button>
                  </div>
                  {k2Progress && k2Progress.stage !== 'idle' && (
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      {k2Progress.message} ({k2Progress.percent}%)
                    </div>
                  )}
                  <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>
                    已获作者授权内置并保留署名：插件作者 灵冻不冻 (lingdongbudong) · 母题创作者 辞雪沐春
                  </div>
                </div>
              )}
            </div>
          )}

          {/* K2-Editorial In-Workbench Visual Picker Card */}
          {k2NodeControl && (
            <div className="card" style={{ gap: 8 }}>
              <div className="card-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={14} color="#8b5cf6" />
                  K2 长文出题 · 工作台内置可视化选图
                </span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setK2TargetPromptNodeId(null);
                    setK2ModalOpen(true);
                  }}
                >
                  <Sparkles size={12} /> 打开 K2 可视化选图面板（选角色 · 选母题）
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 11.5, alignItems: 'center' }}>
                {k2OverridePromptVal.trim().length > 0 ? (
                  <>
                    <span className="pill pill-emerald">
                      {k2CharVal === NO_CHAR_ID ? '原创无角色 · 长文已生效' : '自定义覆盖长文已生效'}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setNodeOverride(k2NodeControl.nodeId, '覆盖提示词', '')}
                    >
                      清空覆盖并恢复默认
                    </button>
                  </>
                ) : (
                  <span className="pill pill-cyan">
                    角色: {String(getK2FieldVal('角色', 'miku'))}
                  </span>
                )}
                <span className="pill pill-violet">
                  母题: {String(getK2FieldVal('母题', '默认'))}
                </span>
                <span className="pill pill-slate">
                  画幅: {String(getK2FieldVal('画幅', '3:4'))}
                </span>
                <span className="pill pill-slate">
                  服装: {String(getK2FieldVal('单品', '')) || String(getK2FieldVal('服装', '自动（跟随母题）'))}
                </span>
                {Boolean(getK2FieldVal('画面不显示英文', false)) && (
                  <span className="pill pill-amber">不显示画面文字</span>
                )}
              </div>
            </div>
          )}

          {/* Regular Image / Video Uploads */}
          {regularImages.length >= 2 && (
            <MultiRefSlotsPanel
              controls={regularImages}
              uploadedImages={uploadedImages}
              maskedImageNodes={maskedImageNodes}
              enabledImageNodes={enabledImageNodes}
              inputDir={inputDir}
              onPick={(nodeId) => void pickReferenceImage(nodeId)}
              onDrop={dropReferenceImage}
              onClear={clearReferenceImage}
              onSwap={swapReferenceImages}
              onMask={openMaskFor}
              onToggleSlot={toggleReferenceImageSlot}
              isMossWorkflow={isMossWorkflow}
              isQwen21Workflow={isQwen21Workflow}
            />
          )}
          {(regularImages.length > 0 || videoControls.length > 0) && (
            <div className={regularImages.length + videoControls.length > 1 ? 'bento-pair' : undefined}>
              {regularImages.length < 2 && regularImages.map((ctrl) => {
                const staged = uploadedImages[ctrl.nodeId];
                const previewSrc = staged?.previewUrl || joinInputMedia(inputDir, ctrl.filename);
                const isOver = dragTargetId === ctrl.nodeId;
                return (
                  <div
                    className={`card ${isOver ? 'is-drag-over' : ''}`}
                    key={ctrl.nodeId}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      if (dragTargetId !== ctrl.nodeId) setDragTargetId(ctrl.nodeId);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        setDragTargetId(null);
                      }
                    }}
                    onDrop={(e) => {
                      const file = e.dataTransfer.files?.[0];
                      if (!file) {
                        setDragTargetId(null);
                        return;
                      }
                      const p = window.workbench.getPathForFile(file);
                      if (p && p.toLowerCase().endsWith('.json')) {
                        setDragTargetId(null);
                        return;
                      }
                      e.preventDefault();
                      e.stopPropagation();
                      setDragTargetId(null);
                      if (p && /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(p)) {
                        replaceReferenceImage(ctrl.nodeId, p);
                        onNotify(`已载入参考图: ${p.split(/[\\/]/).pop()}`);
                      } else {
                        onNotify('请拖入 PNG / JPG / WebP / GIF / BMP 格式的图片');
                      }
                    }}
                  >
                    <div className="card-title">
                      <span>{ctrl.title}</span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void pickReferenceImage(ctrl.nodeId)}
                      >
                        <Upload size={11} /> 上传图片
                      </button>
                      {(staged || ctrl.filename) && <button type="button" className="btn btn-sm" onClick={() => openMaskFor(ctrl)}>涂抹遮罩</button>}
                      {staged && <button type="button" className="btn btn-sm" onClick={() => clearReferenceImage(ctrl.nodeId)}>清除/重置</button>}
                      {maskedImageNodes[ctrl.nodeId] && <span className="pill pill-emerald">已绘遮罩</span>}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {previewSrc && (
                        <img
                          src={previewSrc}
                          alt={ctrl.filename}
                          style={{
                            width: 64,
                            height: 64,
                            objectFit: 'cover',
                            borderRadius: 10,
                            border: '1px solid var(--border-glow)'
                          }}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      )}
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
                        <div>
                          {staged
                            ? `已选新图: ${staged.localPath.split(/[\\/]/).pop()}`
                            : `默认文件: ${ctrl.filename || '未指定'}`}
                        </div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)', marginTop: 2 }}>
                          支持拖拽图片到卡片或点击上传
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {videoControls.map((ctrl) => {
                const staged = uploadedVideos[ctrl.nodeId];
                const isOver = dragTargetId === ctrl.nodeId;
                return (
                  <div
                    className={`card ${isOver ? 'is-drag-over' : ''}`}
                    key={ctrl.nodeId}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      if (dragTargetId !== ctrl.nodeId) setDragTargetId(ctrl.nodeId);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        setDragTargetId(null);
                      }
                    }}
                    onDrop={(e) => {
                      const file = e.dataTransfer.files?.[0];
                      if (!file) {
                        setDragTargetId(null);
                        return;
                      }
                      const p = window.workbench.getPathForFile(file);
                      if (p && p.toLowerCase().endsWith('.json')) {
                        setDragTargetId(null);
                        return;
                      }
                      e.preventDefault();
                      e.stopPropagation();
                      setDragTargetId(null);
                      if (p && /\.(mp4|webm|mov|mkv|avi)$/i.test(p)) {
                        const filename = p.split(/[\\/]/).pop() || p;
                        setUploadedVideos((prev) => ({
                          ...prev,
                          [ctrl.nodeId]: {
                            localPath: p,
                            filename
                          }
                        }));
                        onNotify(`已载入源视频: ${filename}`);
                      } else {
                        onNotify('请拖入 MP4 / WebM / MOV / MKV / AVI 格式的视频');
                      }
                    }}
                  >
                    <div className="card-title">
                      <span>{ctrl.title}</span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={async () => {
                          const picked = await window.workbench.pickVideoFile();
                          if (!picked) return;
                          setUploadedVideos((prev) => ({
                            ...prev,
                            [ctrl.nodeId]: {
                              localPath: picked.filePath,
                              filename: picked.filename
                            }
                          }));
                        }}
                      >
                        <Film size={11} /> 选择源视频
                      </button>
                    </div>
                    <div style={{ fontSize: 12, color: staged ? 'var(--text-primary)' : 'var(--text-tertiary)' }}>
                      {staged ? `已选视频: ${staged.filename}` : `当前默认: ${ctrl.filename || 'example.mp4'}`}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {mainPrompts.length > 0 && (
            <section className="card studio-global-style">
              <div className="hub-row">
                <strong>全局画风 / 光影触发词</strong>
                <small className="hub-badge">常驻保留 · 一键填词不清空</small>
                <span className="hub-grow" />
                <label><input type="checkbox" checked={globalStyleEnabled}
                  onChange={e => setGlobalStyle({ ...globalStyle, globalStyleEnabled:e.target.checked })} /> 出图自动拼接</label>
                <div className="hub-seg-track">
                  {(['prefix','suffix'] as const).map(position => (
                    <button key={position} className="hub-seg-btn" aria-pressed={globalStylePosition === position}
                      onClick={() => setGlobalStyle({ ...globalStyle, globalStylePosition:position })}>
                      {position === 'prefix' ? '前置' : '后置'}
                    </button>
                  ))}
                </div>
                <button className="btn btn-sm" disabled={!globalStylePrompt}
                  onClick={() => setGlobalStyle({ ...globalStyle, globalStylePrompt:'' })}>清空</button>
              </div>
              <textarea className="textarea" rows={2} aria-label="全局画风 / 光影触发词" value={globalStylePrompt}
                onChange={e => setGlobalStyle({ ...globalStyle, globalStylePrompt:e.target.value })}
                placeholder="例如：anime_coloring, volumetric lighting, 你的画风 LoRA 触发词...（从工坊/反推/漫画一键填入时不会被清空）" />
            </section>
          )}
          {/* Main Positive Prompts */}
          {mainPrompts.map((ctrl) => {
            const fieldKey = ctrl.field || 'text';
            const val = getNodeValue(ctrl.nodeId, fieldKey, ctrl.text);
            return (
              <div className="card" key={ctrl.nodeId}>
                <div className="card-title">
                  <span>{ctrl.title}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className="pill pill-slate tabular">{val.length} 字</span>
                    <button type="button" className="btn btn-sm" onClick={() => onOpenCraft(ctrl.nodeId)}>
                      <LayoutGrid size={11}/> 灵感工坊
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => onOpenDanbooru?.(ctrl.nodeId)}>
                      随机抽卡
                    </button>
                    {isMossWorkflow && (
                      <button
                        type="button"
                        className={`btn btn-sm ${mossLayoutOpen || mossLayoutEnabled ? 'btn-primary' : ''}`}
                        onClick={() => setMossLayoutOpen((v) => !v)}
                        title="展开或收起 MOSS 坐标构图画板"
                      >
                        <LayoutGrid size={11} /> 坐标构图
                        {mossLayoutEnabled && mossBoxes.length > 0 ? ` (${mossBoxes.length})` : ''}
                      </button>
                    )}
                    <button
                      type="button"
                      className={`btn btn-sm ${promptHistoryOpen ? 'btn-primary' : ''}`}
                      disabled={promptHistory.length === 0}
                      onClick={() => setPromptHistoryOpen((v) => !v)}
                      title="查看最近 20 条出图提示词记录"
                    >
                      <History size={11} /> 历史词 ({promptHistory.length})
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setPromptAssistTargetNodeId(ctrl.nodeId);
                        setPromptAssistOpen(true);
                      }}
                      title="打开 Prompt Forge 词库 / 角色 / 预设 / 母题模板"
                    >
                      <BookMarked size={11} color="#ec4899" /> 词库·预设
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setPromptAssistTargetNodeId(ctrl.nodeId);
                        const curPos = getNodeValue(ctrl.nodeId, ctrl.field || 'text', ctrl.text);
                        const negTarget = negPrompts[0];
                        const curNeg = negTarget
                          ? getNodeValue(negTarget.nodeId, negTarget.field || 'text', negTarget.text)
                          : '';
                        setPromptAssistInitialDraft({
                          kind: 'template',
                          tags: curPos,
                          negative: curNeg
                        });
                        setPromptAssistOpen(true);
                      }}
                      title="将当前正/负向提示词保存为自定义模板或预设"
                    >
                      <Plus size={11} /> 存为提示词
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-violet-soft"
                      onClick={() => {
                        setK2TargetPromptNodeId(ctrl.nodeId);
                        setK2ModalOpen(true);
                      }}
                      title="打开 K2 长文出题可视化面板（不限白垩光，任意工作流均可填入或复制）"
                    >
                      <Sparkles size={11} /> K2 长文出题
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={onOpenInterrogate}
                      title="用本机反推节点提取提示词或解析画风"
                    >
                      <ScanEye size={11} color="#8b5cf6" /> 反推扒画风
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        void navigator.clipboard.writeText(val);
                        onNotify('已复制提示词');
                      }}
                    >
                      <Copy size={11} /> 复制
                    </button>
                  </div>
                </div>
                <textarea
                  className="textarea"
                  rows={4}
                  placeholder="描述你想要生成的画面内容、人物神态、光影或运镜..."
                  value={val}
                  onChange={(e) => setNodeOverride(ctrl.nodeId, fieldKey, e.target.value)}
                />
                {promptHistoryOpen && promptHistory.length > 0 && (
                  <div
                    className="card-soft"
                    style={{ gap: 6, maxHeight: 185, overflowY: 'auto', padding: 8 }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center'
                      }}
                    >
                      <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)' }}>
                        最近出图提示词（点击回填）
                      </span>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        style={{ padding: '2px 7px', fontSize: 10.5 }}
                        onClick={() => {
                          setPromptHistory(clearPromptHistory());
                          setPromptHistoryOpen(false);
                          onNotify('已清空历史提示词');
                        }}
                      >
                        <Trash2 size={10} /> 清空全部
                      </button>
                    </div>
                    {promptHistory.map((item, hIdx) => (
                      <div key={hIdx} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{
                            flex: 1,
                            minWidth: 0,
                            justifyContent: 'flex-start',
                            textAlign: 'left',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}
                          title={item}
                          onClick={() => {
                            setNodeOverride(ctrl.nodeId, fieldKey, item);
                            setPromptHistoryOpen(false);
                            onNotify('已回填历史提示词');
                          }}
                        >
                          {item}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          style={{ padding: '4px 6px', flexShrink: 0 }}
                          title="删除此条历史词"
                          onClick={() => {
                            const next = removePromptHistory(item);
                            setPromptHistory(next);
                            if (next.length === 0) setPromptHistoryOpen(false);
                            onNotify('已删除该条历史词');
                          }}
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {activeLoraTriggers.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                      触发词快插:
                    </span>
                    {activeLoraTriggers.map((tw) => (
                      <button
                        key={tw}
                        type="button"
                        className="trigger-chip"
                        onClick={() => {
                          if (!val.includes(tw)) {
                            setNodeOverride(
                              ctrl.nodeId,
                              fieldKey,
                              val.trim() ? `${val.trim()}, ${tw}` : tw
                            );
                          }
                        }}
                      >
                        <Plus size={10} /> {tw}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {isMossWorkflow && mossLayoutOpen && mainPrompts.length > 0 && (
            <MossLayoutCanvas
              enabled={mossLayoutEnabled}
              onToggleEnabled={setMossLayoutEnabled}
              onClose={() => setMossLayoutOpen(false)}
              boxes={mossBoxes}
              onChangeBoxes={setMossBoxes}
              width={canvasRes.width}
              height={canvasRes.height}
              summaryCaption={getNodeValue(
                mainPrompts[0].nodeId,
                mainPrompts[0].field || 'text',
                mainPrompts[0].text
              )}
              onNotify={onNotify}
            />
          )}

          {/* Dedicated Bone / Depth Pose Control Preview Card */}
          {hasPoseCard && (
            <div className="card">
              <div className="card-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <Bone size={15} color="#ec4899" />
                  骨骼动作控姿与姿态预览
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className={`pill ${poseMasterOn ? 'pill-violet' : 'pill-slate'}`}>
                    {!poseMasterOn
                      ? '纯文生图（未开启）'
                      : poseSourceIs3D
                        ? '3D 素白人偶'
                        : '动作参考图'}
                  </span>
                  {poseMasterBool && (
                    <ToggleSwitch
                      checked={poseMasterOn}
                      label="骨骼控姿总开关"
                      onChange={(next) => setNodeOverride(poseMasterBool.nodeId, 'value', next)}
                    />
                  )}
                </div>
              </div>

              {poseMasterOn && (
                <>
                  {poseSourceBool && (
                    <div className="switch-row">
                      <span style={{ fontWeight: 600, fontSize: 12 }}>控姿来源模式</span>
                      <div className="mode-tabs">
                        <button
                          type="button"
                          className={`mode-tab ${!poseSourceIs3D ? 'active' : ''}`}
                          onClick={() => setNodeOverride(poseSourceBool.nodeId, 'value', false)}
                        >
                          动作参考图
                        </button>
                        <button
                          type="button"
                          className={`mode-tab ${poseSourceIs3D ? 'active' : ''}`}
                          onClick={() => setNodeOverride(poseSourceBool.nodeId, 'value', true)}
                        >
                          3D 素白人偶
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="pose-studio-grid">
                    <div
                      className={`pose-preview-box ${dragTargetId === 'pose-box' ? 'is-drag-over' : ''}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'copy';
                        if (dragTargetId !== 'pose-box') setDragTargetId('pose-box');
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                          setDragTargetId(null);
                        }
                      }}
                      onDrop={async (e) => {
                        const file = e.dataTransfer.files?.[0];
                        if (!file) {
                          setDragTargetId(null);
                          return;
                        }
                        const p = window.workbench.getPathForFile(file);
                        if (p && p.toLowerCase().endsWith('.json')) {
                          setDragTargetId(null);
                          return;
                        }
                        e.preventDefault();
                        e.stopPropagation();
                        setDragTargetId(null);
                        if (!p || !/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(p)) {
                          onNotify('请拖入 PNG / JPG / WebP / GIF / BMP 格式的参考图');
                          return;
                        }
                        const filename = p.split(/[\\/]/).pop() || p;
                        if (!poseSourceIs3D && poseRefImage) {
                          replaceReferenceImage(poseRefImage.nodeId, p);
                          onNotify(`已载入动作参考图: ${filename}`);
                        } else if (poseSourceIs3D && poseStudioCtrl) {
                          setPoseCapturedPreview((prev) => ({
                            ...prev,
                            [poseStudioCtrl.nodeId]: toMediaUrl(p)
                          }));
                          const uploaded = isComfyConnected
                            ? await window.workbench.uploadImage(p)
                            : null;
                          setNodeOverride(
                            poseStudioCtrl.nodeId,
                            'captured_image',
                            uploaded
                              ? uploaded.subfolder
                                ? `${uploaded.subfolder}/${uploaded.name}`
                                : uploaded.name
                              : filename
                          );
                          onNotify(`已载入人偶截图: ${filename}`);
                        }
                      }}
                    >
                      {!poseSourceIs3D && poseRefImage ? (
                        (() => {
                          const staged = uploadedImages[poseRefImage.nodeId];
                          const src =
                            staged?.previewUrl || joinInputMedia(inputDir, poseRefImage.filename);
                          return src ? (
                            <img src={src} alt="动作参考图" />
                          ) : (
                            <span style={{ fontSize: 11, color: 'var(--text-tertiary)', textAlign: 'center' }}>
                              暂无参考图预览
                            </span>
                          );
                        })()
                      ) : poseStudioCtrl ? (
                        (() => {
                          const captured =
                            poseCapturedPreview[poseStudioCtrl.nodeId] ||
                            joinInputMedia(inputDir, poseStudioCtrl.capturedImage);
                          return captured ? (
                            <img src={captured} alt="3D人偶姿势" />
                          ) : (
                            <div style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: 11, padding: 8 }}>
                              <div style={{ fontWeight: 700, marginBottom: 4 }}>3D 人偶待捕捉</div>
                              <div>{poseStudioCtrl.poseSummary || '点击右侧打开原生画布摆姿势'}</div>
                            </div>
                          );
                        })()
                      ) : (
                        <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>暂无预览</span>
                      )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 9, justifyContent: 'space-between' }}>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        {!poseSourceIs3D && poseRefImage
                          ? `当前参考图: ${uploadedImages[poseRefImage.nodeId]?.localPath.split(/[\\/]/).pop() || poseRefImage.filename || '未指定'}（自动提取 Depth 深度图）`
                          : `3D 素白人偶工作室${poseStudioCtrl?.poseSummary ? ` (${poseStudioCtrl.poseSummary})` : ''} · 需在 ComfyUI 原生画布拖动骨骼并点击 Capture`}
                      </div>

                      {depthStrengthCtrl && (
                        <div className="field">
                          <label>Depth 控姿强度</label>
                          <PrecisionSlider
                            value={getNodeValue(
                              depthStrengthCtrl.nodeId,
                              depthStrengthCtrl.field,
                              depthStrengthCtrl.value
                            )}
                            min={depthStrengthCtrl.min}
                            max={depthStrengthCtrl.max}
                            step={depthStrengthCtrl.step}
                            onChange={(v) =>
                              setNodeOverride(depthStrengthCtrl.nodeId, depthStrengthCtrl.field, v)
                            }
                          />
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                        {!poseSourceIs3D && poseRefImage && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => void pickReferenceImage(poseRefImage.nodeId)}
                          >
                            <Upload size={11} /> 更换动作参考图
                          </button>
                        )}
                        {poseSourceIs3D && poseStudioCtrl && (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={async () => {
                                const picked = await window.workbench.pickImageFile();
                                if (!picked) return;
                                setPoseCapturedPreview((prev) => ({
                                  ...prev,
                                  [poseStudioCtrl.nodeId]: picked.dataUrl
                                }));
                                const uploaded = isComfyConnected
                                  ? await window.workbench.uploadImage(picked.filePath)
                                  : null;
                                setNodeOverride(
                                  poseStudioCtrl.nodeId,
                                  'captured_image',
                                  uploaded
                                    ? uploaded.subfolder
                                      ? `${uploaded.subfolder}/${uploaded.name}`
                                      : uploaded.name
                                    : picked.filename
                                );
                              }}
                            >
                              <Upload size={11} /> 导入人偶截图
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => void window.workbench.openNativeComfy()}
                            >
                              <ExternalLink size={11} /> 原生画布调 3D 骨骼
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Resolution, Dimensions & Regular Switches */}
          {(resolutionControls.length > 0 ||
            dimensionControls.length > 0 ||
            regularBooleans.length > 0) && (
            <div
              className={
                resolutionControls.length + dimensionControls.length > 0 &&
                regularBooleans.length > 0
                  ? 'bento-pair'
                  : undefined
              }
            >
              {dimensionControls.map((ctrl) => {
                const wVal = Number(getNodeValue(ctrl.nodeId, 'width', ctrl.width));
                const hVal = Number(getNodeValue(ctrl.nodeId, 'height', ctrl.height));
                const bVal = Number(getNodeValue(ctrl.nodeId, 'batch_size', ctrl.batchSize));
                const dimPresets = [
                  { label: '3:4', w: 1248, h: 1664, boxW: 12, boxH: 16 },
                  { label: '1:1', w: 1536, h: 1536, boxW: 14, boxH: 14 },
                  { label: '2:3', w: 1152, h: 1728, boxW: 11, boxH: 16 },
                  { label: '16:9', w: 1664, h: 960, boxW: 18, boxH: 10 },
                  { label: '9:16', w: 960, h: 1664, boxW: 10, boxH: 18 },
                  { label: '4:3', w: 1664, h: 1248, boxW: 16, boxH: 12 }
                ];
                return (
                  <div className="card" key={ctrl.nodeId}>
                    <div className="card-title">
                      <span>画布尺寸与比例</span>
                      <span className="pill pill-cyan tabular">
                        {wVal} × {hVal}
                      </span>
                    </div>
                    <div className="ratio-grid">
                      {dimPresets.map((p) => {
                        const isSelected = wVal === p.w && hVal === p.h;
                        return (
                          <button
                            key={p.label}
                            type="button"
                            className={`ratio-chip ${isSelected ? 'active' : ''}`}
                            onClick={() => {
                              setNodeOverride(ctrl.nodeId, 'width', p.w);
                              setNodeOverride(ctrl.nodeId, 'height', p.h);
                            }}
                          >
                            <span className="ratio-box" style={{ width: p.boxW, height: p.boxH }} />
                            <span>
                              {p.label} {p.w}×{p.h}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="field-row-3">
                      <div className="field">
                        <label>宽度 (Width)</label>
                        <input
                          className="input tabular"
                          type="number"
                          min={256}
                          max={2560}
                          step={32}
                          value={wVal}
                          onChange={(e) =>
                            setNodeOverride(ctrl.nodeId, 'width', Number(e.target.value) || 1024)
                          }
                        />
                      </div>
                      <div className="field">
                        <label>高度 (Height)</label>
                        <input
                          className="input tabular"
                          type="number"
                          min={256}
                          max={2560}
                          step={32}
                          value={hVal}
                          onChange={(e) =>
                            setNodeOverride(ctrl.nodeId, 'height', Number(e.target.value) || 1024)
                          }
                        />
                      </div>
                      <div className="field">
                        <label>批次 (Batch)</label>
                        <input
                          className="input tabular"
                          type="number"
                          min={1}
                          max={16}
                          step={1}
                          value={bVal}
                          onChange={(e) =>
                            setNodeOverride(
                              ctrl.nodeId,
                              'batch_size',
                              Math.max(1, Math.trunc(Number(e.target.value) || 1))
                            )
                          }
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
              {resolutionControls.map((ctrl) => {
                const ratio = getNodeValue(ctrl.nodeId, 'aspect_ratio', ctrl.aspectRatio);
                const mp = getNodeValue(ctrl.nodeId, 'megapixels', ctrl.megapixels);
                const rawAspectList =
                  ctrl.aspectOptions && ctrl.aspectOptions.length > 0
                    ? ctrl.aspectOptions
                    : liveObjectInfo?.resolutionAspectRatios &&
                        liveObjectInfo.resolutionAspectRatios.length > 0
                      ? liveObjectInfo.resolutionAspectRatios
                      : DEFAULT_ASPECT_OPTIONS.map((o) => o.value);
                const aspectChoices = rawAspectList.map(buildAspectOptionItem);
                const mpChoices =
                  ctrl.megapixelOptions && ctrl.megapixelOptions.length > 0
                    ? ctrl.megapixelOptions
                    : liveObjectInfo?.resolutionMegapixels &&
                        liveObjectInfo.resolutionMegapixels.length > 0
                      ? liveObjectInfo.resolutionMegapixels
                      : DEFAULT_MEGAPIXELS;
                const activeRatioPrefix = ratio.split(' ')[0].trim();
                return (
                  <div className="card" key={ctrl.nodeId}>
                    <div className="card-title">
                      <span>画幅比例与分辨率</span>
                      <span className="pill pill-cyan tabular">{mp} MP</span>
                    </div>
                    <div className="ratio-grid">
                      {aspectChoices.map((opt) => {
                        const isSelected =
                          ratio === opt.value || activeRatioPrefix === opt.label;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            className={`ratio-chip ${isSelected ? 'active' : ''}`}
                            onClick={() => setNodeOverride(ctrl.nodeId, 'aspect_ratio', opt.value)}
                          >
                            <span className="ratio-box" style={{ width: opt.w, height: opt.h }} />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="segmented">
                      {mpChoices.map((m) => (
                        <button
                          key={m}
                          type="button"
                          className={`segmented-btn tabular ${String(mp) === String(m) ? 'active' : ''}`}
                          onClick={() => setNodeOverride(ctrl.nodeId, 'megapixels', m)}
                        >
                          {m} MP
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}

              {regularBooleans.length > 0 && (
                <div className="card">
                  <SectionLabel title="功能与画质开关" />
                  {regularBooleans.map((ctrl) => {
                    const checked = getNodeValue(ctrl.nodeId, 'value', ctrl.value);
                    return (
                      <div className="switch-row" key={ctrl.nodeId}>
                        <span style={{ fontWeight: 600, fontSize: 12 }}>{ctrl.title}</span>
                        <ToggleSwitch
                          checked={checked}
                          label={ctrl.title}
                          onChange={(next) => setNodeOverride(ctrl.nodeId, 'value', next)}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Regular Numeric Sliders */}
          {regularNumbers.length > 0 && (
            <div className={regularNumbers.length > 1 ? 'bento-pair' : undefined}>
              {regularNumbers.map((ctrl) => {
                const numVal = getNodeValue(ctrl.nodeId, ctrl.field, ctrl.value);
                return (
                  <div className="card" key={ctrl.nodeId}>
                    <div className="card-title">
                      <span>{ctrl.title}</span>
                      <span className="pill pill-cyan tabular">
                        {ctrl.step >= 1 ? Math.round(numVal) : numVal.toFixed(2)}
                      </span>
                    </div>
                    <PrecisionSlider
                      value={numVal}
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      onChange={(next) => setNodeOverride(ctrl.nodeId, ctrl.field, next)}
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* Single LoRA Loader Nodes (LoraLoader / LoraLoaderModelOnly) */}
          {singleLoraControls.length > 0 && (
            <div className="card">
              <div className="card-title">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>LoRA 切换与强度 ({singleLoraControls.length} 个节点)</span>
                  <span className="pill pill-violet tabular">
                    可用 {availableLoraOptions.length} 支
                  </span>
                </div>
                {availableLoraOptions.length > 0 && (
                  <input
                    className="input"
                    style={{ width: 170, padding: '4px 8px', fontSize: 11.5 }}
                    placeholder="空格分隔多个关键词"
                    value={singleLoraFilter}
                    onChange={(e) => setSingleLoraFilter(e.target.value)}
                  />
                )}
              </div>
              {hiddenLoraHint}
              <div className="lora-grid">
                {singleLoraControls.map((ctrl) => {
                  const loraVal = String(getNodeValue(ctrl.nodeId, 'lora_name', ctrl.loraName));
                  const strengthModel = Number(
                    getNodeValue(ctrl.nodeId, 'strength_model', ctrl.strengthModel)
                  );
                  const strengthClip =
                    ctrl.nodeType === 'LoraLoader'
                      ? Number(getNodeValue(ctrl.nodeId, 'strength_clip', ctrl.strengthClip ?? 1.0))
                      : undefined;
                  const words = singleLoraFilter.toLowerCase().split(/\s+/).filter(Boolean);
                  const filteredOpts = availableLoraOptions.filter((name) =>
                    words.every((word) => loraPathKey(name).includes(word)));
                  const isActive = Boolean(loraVal) && strengthModel > 0;

                  return (
                    <div key={ctrl.nodeId} className={`lora-card ${isActive ? 'on' : ''}`}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap'
                            }}
                            title={loraVal || ctrl.title}
                          >
                            {ctrl.title}
                          </div>
                          <span style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>
                            {ctrl.nodeType}
                          </span>
                        </div>
                        <ToggleSwitch
                          checked={isActive}
                          label={ctrl.title}
                          onChange={(nextOn) =>
                            setNodeOverride(
                              ctrl.nodeId,
                              'strength_model',
                              nextOn ? (ctrl.strengthModel > 0 ? ctrl.strengthModel : 0.8) : 0
                            )
                          }
                        />
                      </div>

                      <SearchableSelect
                        value={loraVal}
                        options={filteredOpts.length > 0 ? filteredOpts : availableLoraOptions}
                        selectClassName="select lora-switch-select"
                        compact
                        showQuickHits
                        minSearchThreshold={0}
                        searchPlaceholder="搜索 LoRA（支持空格多关键词，如 4步 / dmd / moss）..."
                        currentMissingLabel={
                          isStudioModelNsfw(loraVal)
                            ? showR18InStudio
                              ? `[R18] ${loraVal} (当前)`
                              : '已隐藏 (当前)'
                            : `${loraVal} (当前)`
                        }
                        formatOption={(opt) => `${showR18InStudio && isStudioModelNsfw(opt) ? '[R18] ' : ''}${opt}`}
                        onChange={(val) => setNodeOverride(ctrl.nodeId, 'lora_name', val)}
                      />

                      <div className="field">
                        <label style={{ fontSize: 10.5 }}>模型权重 ({strengthModel.toFixed(2)})</label>
                        <PrecisionSlider
                          value={strengthModel}
                          min={0}
                          max={2.0}
                          step={0.05}
                          onChange={(next) => setNodeOverride(ctrl.nodeId, 'strength_model', next)}
                        />
                      </div>

                      {strengthClip !== undefined && (
                        <div className="field">
                          <label style={{ fontSize: 10.5 }}>CLIP 权重 ({strengthClip.toFixed(2)})</label>
                          <PrecisionSlider
                            value={strengthClip}
                            min={0}
                            max={2.0}
                            step={0.05}
                            onChange={(next) => setNodeOverride(ctrl.nodeId, 'strength_clip', next)}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* LoRA Power Panel */}
          {loraControls.map((ctrl) => {
            const slots = getEffectiveSlots(ctrl);
            const activeSlots = slots.filter((s) => s.on);
            const totalWeight = activeSlots.reduce((sum, s) => sum + s.strength, 0);
            const categories = ['全部', ...Array.from(new Set(Array.from(activeCatalogMap.values()).map((c) => c.category)))];
            const favCount = slots.filter((s) => isLoraFavorited(s.lora)).length;

            const slotsWithPos = slots.map((slot, chainPos) => ({ slot, chainPos }));
            const filteredEntries = slotsWithPos.filter(({ slot }) => {
              const info = activeCatalogMap.get(slot.lora);
              if (onlyActiveLoras && !slot.on) return false;
              if (onlyFavLoras && !isLoraFavorited(slot.lora)) return false;
              if (loraCategory !== '全部' && info?.category !== loraCategory) return false;
              if (loraSearch.trim()) {
                const q = loraSearch.trim().toLowerCase();
                const hitName = slot.lora.toLowerCase().includes(q);
                const hitNote = info?.styleNote.toLowerCase().includes(q);
                if (!hitName && !hitNote) return false;
              }
              return true;
            });

            const displayedEntries = favFirstView
              ? [...filteredEntries].sort((a, b) => {
                  const af = isLoraFavorited(a.slot.lora) ? 0 : 1;
                  const bf = isLoraFavorited(b.slot.lora) ? 0 : 1;
                  if (af !== bf) return af - bf;
                  return a.chainPos - b.chainPos;
                })
              : filteredEntries;

            const activeExclusiveGroups = new Set<string>();
            let hasMoss4Step = false;
            let hasMoss8Step = false;
            for (const s of activeSlots) {
              const g = activeCatalogMap.get(s.lora)?.exclusiveGroup;
              if (g) activeExclusiveGroups.add(g);
              if (s.lora.toLowerCase().includes('4step')) hasMoss4Step = true;
              if (s.lora.toLowerCase().includes('8step')) hasMoss8Step = true;
            }
            const hasConflict =
              (hasMoss4Step && hasMoss8Step) ||
              (activeExclusiveGroups.has('moss_4step') && activeExclusiveGroups.has('moss_8step'));

            return (
              <div className="card" key={ctrl.nodeId}>
                <div className="card-title">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span>LoRA 风格叠加面板</span>
                    <span className="pill pill-violet tabular">
                      已开 {activeSlots.length} / {slots.length}
                    </span>
                    <span className={`pill tabular ${totalWeight > 2.0 ? 'pill-amber' : 'pill-emerald'}`}>
                      总权 {totalWeight.toFixed(2)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {(availableLoraOptions.length > 0 || hiddenLoraHint) && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          if (addingLoraNodeId === ctrl.nodeId) {
                            setAddingLoraNodeId(null);
                            setAddLoraSearch('');
                          } else {
                            setAddingLoraNodeId(ctrl.nodeId);
                            setAddLoraSearch('');
                            setNewLoraSelection(availableLoraOptions[0] || '');
                            setNewLoraStrength(0.8);
                          }
                        }}
                      >
                        <Plus size={11} /> 添加 LoRA
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setSavingRecipeOpen((v) => !v)}
                    >
                      <BookmarkPlus size={11} /> 存为配方
                    </button>
                  </div>
                </div>

                {addingLoraNodeId === ctrl.nodeId && (
                  <div className="card-soft lora-add-panel">
                    {hiddenLoraHint}
                    <div className="lora-family-row">
                      <label>
                        <input type="checkbox" checked={onlyCurrentFamily}
                          onChange={(e) => setOnlyCurrentFamily(e.target.checked)} />
                        只看当前底模家族
                      </label>
                      <span>{familyLabel || '底模未识别，显示全部家族'} · 家族过滤隐藏 {familyHidden} 项</span>
                      {filteredAddLoraOptions.includes(newLoraSelection) && (
                        <label>候选 LoRA 家族
                          <select className="select" style={{ width: 'auto' }}
                            value={loraFamilyOverrides?.[loraPathKey(newLoraSelection)] || ''}
                            onChange={(e) => onLoraFamilyChange(loraPathKey(newLoraSelection), e.target.value)}>
                            <option value="">自动识别</option>
                            {familyLabels.map((label) => <option key={label}>{label}</option>)}
                          </select>
                        </label>
                      )}
                    </div>
                    <div className="lora-add-search-row">
                      <div style={{ position: 'relative', flex: 1, minWidth: 180 }}>
                        <Search
                          size={13}
                          style={{
                            position: 'absolute',
                            left: 9,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            color: 'var(--text-tertiary)'
                          }}
                        />
                        <input
                          className="input"
                          style={{ paddingLeft: 28, paddingRight: 26, paddingTop: 6, paddingBottom: 6 }}
                          placeholder="搜索要添加的 LoRA（支持空格多关键词，回车快速加入）..."
                          value={addLoraSearch}
                          onChange={(e) => setAddLoraSearch(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && filteredAddLoraOptions.includes(newLoraSelection)) {
                              e.preventDefault();
                              const nextIdx =
                                slots.reduce((max, s) => Math.max(max, s.index), 0) + 1;
                              const formatted = formatLoraForPanel(newLoraSelection, ctrl.loaderKind);
                              const nextSlots: PowerLoraSlot[] = [
                                ...slots,
                                {
                                  index: nextIdx,
                                  on: true,
                                  lora: formatted,
                                  strength: newLoraStrength,
                                  strengthTwo:
                                    ctrl.loaderKind === 'lora_manager' ? newLoraStrength : null
                                }
                              ];
                              setOverrides((prev) => ({
                                ...prev,
                                loraPanels: {
                                  ...(prev.loraPanels || {}),
                                  [ctrl.nodeId]: nextSlots
                                }
                              }));
                              setAddingLoraNodeId(null);
                              setAddLoraSearch('');
                              onNotify(`已添加 LoRA：${formatted}`);
                            }
                          }}
                        />
                        {addLoraSearch && (
                          <button
                            type="button"
                            className="lora-search-clear-btn"
                            title="清空搜索"
                            onClick={() => setAddLoraSearch('')}
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                      <span className="pill pill-slate tabular">
                        匹配 {filteredAddLoraOptions.length} / {availableLoraOptions.length} 支
                      </span>
                    </div>

                    {addLoraSearch.trim() && filteredAddLoraOptions.length > 0 && (
                      <div className="lora-quick-hits">
                        {filteredAddLoraOptions.slice(0, 8).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            className={`chip-btn ${newLoraSelection === opt ? 'active' : ''}`}
                            onClick={() => setNewLoraSelection(opt)}
                            title={opt}
                          >
                            {isLoraFavorited(opt) ? '★ ' : ''}
                            {showR18InStudio && isStudioModelNsfw(opt) ? '[R18] ' : ''}
                            {opt}
                          </button>
                        ))}
                      </div>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <select
                        className="select"
                        style={{ flex: 1, minWidth: 180, padding: '6px 10px' }}
                        value={newLoraSelection}
                        onChange={(e) => setNewLoraSelection(e.target.value)}
                      >
                        {filteredAddLoraOptions.length === 0 ? (
                          <option value="">{allSelected ? '当前范围的 LoRA 已全部加入此面板' : !remaining.length ? '暂无可添加的 LoRA，请检查家族筛选或模型目录' : '未找到匹配的 LoRA，请换个关键词'}</option>
                        ) : (
                          filteredAddLoraOptions.map((opt) => (
                            <option key={opt} value={opt}>
                              {isLoraFavorited(opt) ? '★ ' : ''}
                              {showR18InStudio && isStudioModelNsfw(opt) ? '[R18] ' : ''}
                              {opt}
                            </option>
                          ))
                        )}
                      </select>
                      <input
                        type="number"
                        className="input tabular"
                        style={{ width: 72, padding: '6px 8px' }}
                        min={0}
                        max={2}
                        step={0.05}
                        value={newLoraStrength}
                        onChange={(e) => setNewLoraStrength(Number(e.target.value) || 0.8)}
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!filteredAddLoraOptions.includes(newLoraSelection)}
                        onClick={() => {
                          if (!filteredAddLoraOptions.includes(newLoraSelection)) return;
                          const nextIdx =
                            slots.reduce((max, s) => Math.max(max, s.index), 0) + 1;
                          const formatted = formatLoraForPanel(newLoraSelection, ctrl.loaderKind);
                          const nextSlots: PowerLoraSlot[] = [
                            ...slots,
                            {
                              index: nextIdx,
                              on: true,
                              lora: formatted,
                              strength: newLoraStrength,
                              strengthTwo: ctrl.loaderKind === 'lora_manager' ? newLoraStrength : null
                            }
                          ];
                          setOverrides((prev) => ({
                            ...prev,
                            loraPanels: {
                              ...(prev.loraPanels || {}),
                              [ctrl.nodeId]: nextSlots
                            }
                          }));
                          setAddingLoraNodeId(null);
                          setAddLoraSearch('');
                          onNotify(`已添加 LoRA：${formatted}`);
                        }}
                      >
                        加入面板
                      </button>
                    </div>
                  </div>
                )}

                {savingRecipeOpen && (
                  <div className="card-soft" style={{ flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <input
                        className="input"
                        style={{ flex: 1, minWidth: 170, padding: '6px 10px' }}
                        placeholder="输入新配方名称（如：通透厚涂日常组合）..."
                        value={newRecipeName}
                        onChange={(e) => setNewRecipeName(e.target.value)}
                      />
                      <input
                        className="input"
                        list="studio-recipe-group-list"
                        style={{ width: 150, padding: '6px 10px' }}
                        placeholder="分组（可选/可手输）"
                        value={newRecipeGroup}
                        onChange={(e) => setNewRecipeGroup(e.target.value)}
                      />
                      <datalist id="studio-recipe-group-list">
                        {recipeGroups.map((g) => (
                          <option key={g} value={g} />
                        ))}
                      </datalist>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => void handleConfirmSaveRecipe()}
                      >
                        确认保存
                      </button>
                    </div>
                    {selectedLocalPreviewPath && !livePreviewIsVideo && (
                      <label
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 11.5,
                          color: 'var(--text-secondary)',
                          cursor: 'pointer'
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={attachPreviewOnSave}
                          onChange={(e) => setAttachPreviewOnSave(e.target.checked)}
                        />
                        附带当前预览图作为方案展示图
                      </label>
                    )}
                  </div>
                )}

                {availableRecipes.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {recipeQuickGroups.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                        <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>方案分组:</span>
                        <button
                          type="button"
                          className={`chip-btn ${recipeGroupFilter === 'ALL' ? 'active' : ''}`}
                          onClick={() => setRecipeGroupFilter('ALL')}
                        >
                          全部 ({availableRecipes.length})
                        </button>
                        {recipeQuickGroups.map((g) => (
                          <button
                            key={g}
                            type="button"
                            className={`chip-btn ${recipeGroupFilter === g ? 'active' : ''}`}
                            onClick={() => setRecipeGroupFilter(g)}
                          >
                            {g}
                          </button>
                        ))}
                      </div>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                      <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>一键配方:</span>
                      {filteredQuickRecipes.map((rec) => (
                        <button
                          key={rec.id}
                          type="button"
                          className={`chip-btn ${appliedRecipeId === rec.id ? 'active' : ''}`}
                          onClick={() => applyRecipe(rec)}
                          title={rec.description}
                        >
                          {rec.pinned && <Pin size={10} />}
                          {rec.name} ({rec.items.length})
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {hasConflict && (
                  <div className="alert-banner alert-danger">
                    <AlertTriangle size={13} style={{ marginRight: 5, verticalAlign: 'middle' }} />
                    检测到同时开启了 4步 与 8步 加速 LoRA，建议关闭其中一支以免画面畸变。
                  </div>
                )}

                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ position: 'relative', flex: 1, minWidth: 160 }}>
                    <Search
                      size={13}
                      style={{
                        position: 'absolute',
                        left: 10,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: 'var(--text-tertiary)'
                      }}
                    />
                    <input
                      className="input"
                      style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6 }}
                      placeholder="搜索画风、作者或编号..."
                      value={loraSearch}
                      onChange={(e) => setLoraSearch(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className={`chip-btn ${onlyActiveLoras ? 'active' : ''}`}
                    onClick={() => setOnlyActiveLoras((v) => !v)}
                  >
                    仅看已开 ({activeSlots.length})
                  </button>
                  <button
                    type="button"
                    className={`chip-btn ${onlyFavLoras ? 'active' : ''}`}
                    onClick={() => setOnlyFavLoras((v) => !v)}
                  >
                    <Star size={11} /> 仅看收藏 ({favCount})
                  </button>
                  <button
                    type="button"
                    className={`chip-btn ${favFirstView ? 'active' : ''}`}
                    onClick={() => setFavFirstView((v) => !v)}
                    title="视觉置顶收藏的 LoRA，不改变实际串联执行顺序"
                  >
                    {favFirstView ? '收藏视觉置顶中' : '收藏优先展示'}
                  </button>
                </div>

                {favFirstView && (
                  <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                    当前为「收藏视觉置顶」模式，仅影响显示顺序不改串联；关闭后可拖拽或点左右箭头调整真实 LoRA 串联先后顺序。
                  </div>
                )}

                {categories.length > 1 && (
                  <div className="chip-row">
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        className={`chip-btn ${loraCategory === cat ? 'active' : ''}`}
                        onClick={() => setLoraCategory(cat)}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}

                <div className="lora-grid">
                  {displayedEntries.map(({ slot, chainPos }) => {
                    const info = activeCatalogMap.get(slot.lora);
                    const shortName = slot.lora.split(/[\\/]/).pop() || slot.lora;
                    const isFav = isLoraFavorited(slot.lora);
                    const canReorder = !favFirstView;
                    const isDragTarget =
                      dragOverLoraPos?.nodeId === ctrl.nodeId &&
                      dragOverLoraPos.pos === chainPos &&
                      draggingLoraPos?.pos !== chainPos;
                    return (
                      <div
                        key={`${slot.index}-${chainPos}`}
                        onDragOver={(e) => {
                          if (!canReorder || draggingLoraPos?.nodeId !== ctrl.nodeId) return;
                          e.preventDefault();
                          if (draggingLoraPos.pos !== chainPos) {
                            setDragOverLoraPos({ nodeId: ctrl.nodeId, pos: chainPos });
                          }
                        }}
                        onDragLeave={() => {
                          if (
                            dragOverLoraPos?.nodeId === ctrl.nodeId &&
                            dragOverLoraPos.pos === chainPos
                          ) {
                            setDragOverLoraPos(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (
                            canReorder &&
                            draggingLoraPos?.nodeId === ctrl.nodeId &&
                            draggingLoraPos.pos !== chainPos
                          ) {
                            reorderLoraSlots(ctrl.nodeId, slots, draggingLoraPos.pos, chainPos);
                            onNotify(`已调整 LoRA 串联顺序至链 #${chainPos + 1}`);
                          }
                          setDraggingLoraPos(null);
                          setDragOverLoraPos(null);
                        }}
                        className={`lora-card ${slot.on ? 'on' : ''} ${
                          isDragTarget ? 'drag-over' : ''
                        }`}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, flex: 1 }}>
                            {canReorder && (
                              <span
                                className="recipe-drag-handle"
                                title="按住拖拽调整 LoRA 串联先后顺序"
                                draggable
                                onDragStart={(e) => {
                                  setDraggingLoraPos({ nodeId: ctrl.nodeId, pos: chainPos });
                                  e.dataTransfer.effectAllowed = 'move';
                                  e.dataTransfer.setData('text/plain', String(chainPos));
                                  const card = (e.currentTarget as HTMLElement).closest('.lora-card');
                                  if (card) e.dataTransfer.setDragImage(card, 16, 16);
                                }}
                                onDragEnd={() => {
                                  setDraggingLoraPos(null);
                                  setDragOverLoraPos(null);
                                }}
                              >
                                <GripVertical size={12} />
                              </span>
                            )}
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div
                                style={{
                                  fontSize: 12,
                                  fontWeight: 700,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap'
                                }}
                                title={slot.lora}
                              >
                                <span
                                  className="lora-order-pill tabular"
                                  title="ComfyUI 真实串联执行顺位"
                                >
                                  链 #{chainPos + 1}
                                </span>
                                {info?.styleNote || shortName}
                              </div>
                              {info?.category && (
                                <span style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>
                                  {info.category}
                                </span>
                              )}
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                            {canReorder && slots.length > 1 && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ padding: '2px 4px' }}
                                  disabled={chainPos === 0}
                                  title="串联顺序前移一位"
                                  onClick={() =>
                                    reorderLoraSlots(ctrl.nodeId, slots, chainPos, chainPos - 1)
                                  }
                                >
                                  <ChevronLeft size={11} />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ padding: '2px 4px' }}
                                  disabled={chainPos === slots.length - 1}
                                  title="串联顺序后移一位"
                                  onClick={() =>
                                    reorderLoraSlots(ctrl.nodeId, slots, chainPos, chainPos + 1)
                                  }
                                >
                                  <ChevronRight size={11} />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className={`lora-fav-btn ${isFav ? 'active' : ''}`}
                              title={isFav ? '取消收藏 LoRA' : '收藏/置顶展示此 LoRA'}
                              onClick={() => onToggleFavoriteLora(slot.lora)}
                            >
                              <Star size={12} fill={isFav ? '#f59e0b' : 'none'} />
                            </button>
                            <ToggleSwitch
                              checked={slot.on}
                              label={slot.lora}
                              onChange={(nextOn) =>
                                updateLoraSlot(ctrl.nodeId, slots, slot.index, { on: nextOn })
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ padding: '2px 5px' }}
                              title="从面板移除此 LoRA 槽位"
                              onClick={() => {
                                const nextSlots = slots
                                  .filter((s) => s.index !== slot.index)
                                  .map((s, idx) => ({ ...s, index: idx + 1 }));
                                setOverrides((prev) => ({
                                  ...prev,
                                  loraPanels: {
                                    ...(prev.loraPanels || {}),
                                    [ctrl.nodeId]: nextSlots
                                  }
                                }));
                              }}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>

                        {availableLoraOptions.length > 0 && (
                          <SearchableSelect
                            value={slot.lora}
                            options={availableLoraOptions.map((opt) => formatLoraForPanel(opt, ctrl.loaderKind))}
                            selectClassName="select lora-switch-select"
                            compact
                            minSearchThreshold={12}
                            searchPlaceholder="搜索要切换的 LoRA..."
                            formatOption={(val) => (isLoraFavorited(val) ? `★ ${val}` : val)}
                            onChange={(picked) => {
                              updateLoraSlot(ctrl.nodeId, slots, slot.index, {
                                lora: picked,
                                on: true
                              });
                            }}
                          />
                        )}

                        <PrecisionSlider
                          value={slot.strength}
                          min={0}
                          max={1.5}
                          step={0.05}
                          disabled={!slot.on}
                          onChange={(nextStrength) =>
                            updateLoraSlot(ctrl.nodeId, slots, slot.index, {
                              strength: nextStrength
                            })
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Core Model Switcher (UNet / Checkpoint / CLIP / VAE) */}
          {modelControls.length > 0 && (
            <>
              <button
                type="button"
                className="collapse-btn"
                onClick={() => setShowModelSwitcher((v) => !v)}
              >
                <span>核心模型与组件切换（底模 · CLIP · VAE，{modelControls.length} 项）</span>
                {showModelSwitcher ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>

              {showModelSwitcher && (
                <>
                  {familyWarning}
                  <div className={modelControls.length > 1 ? 'bento-pair' : undefined}>
                  {modelControls.map((ctrl) => {
                    const isCheckpoint =
                      ctrl.modelBucket === 'checkpoints' ||
                      ctrl.nodeType.startsWith('CheckpointLoader') ||
                      ctrl.nodeType === 'ImageOnlyCheckpointLoader' ||
                      ctrl.nodeType === 'unCLIPCheckpointLoader';
                    const isClip =
                      ctrl.modelBucket === 'text_encoders' ||
                      ctrl.nodeType === 'CLIPLoader' ||
                      ctrl.nodeType === 'CLIPLoaderGGUF' ||
                      ctrl.nodeType === 'DualCLIPLoader' ||
                      ctrl.nodeType === 'DualCLIPLoaderGGUF';
                    const isVae =
                      ctrl.modelBucket === 'vae' || ctrl.nodeType === 'VAELoader';
                    const fieldKey =
                      ctrl.fieldName ||
                      (isCheckpoint
                        ? 'ckpt_name'
                        : isClip
                          ? 'clip_name'
                          : isVae
                            ? 'vae_name'
                            : 'unet_name');
                    const modelVal = getNodeValue(ctrl.nodeId, fieldKey, ctrl.modelName);
                    const dtypeVal = getNodeValue(
                      ctrl.nodeId,
                      'weight_dtype',
                      ctrl.weightDtype || 'default'
                    );
                    const rawOptions = isCheckpoint
                      ? [...(liveObjectInfo?.ckptNames || []), ...localModelOptions.checkpoints]
                      : isClip
                        ? [...(liveObjectInfo?.clipNames || []), ...localModelOptions.text_encoders]
                        : isVae
                          ? [...(liveObjectInfo?.vaeNames || []), ...localModelOptions.vae]
                          : [...(liveObjectInfo?.unetNames || []), ...localModelOptions.diffusion];
                    const options: string[] = [];
                    const seenOpts = new Set<string>();
                    for (const raw of rawOptions) {
                      const clean = String(raw || '').trim();
                      if (!clean) continue;
                      if (!showR18InStudio && isStudioModelNsfw(clean)) continue;
                      const key = clean.replace(/\\/g, '/').toLowerCase();
                      if (seenOpts.has(key)) continue;
                      seenOpts.add(key);
                      options.push(clean);
                    }
                    const matchedOpt = matchModelFilename(modelVal, options).matched || '';
                    const fieldLabel = isCheckpoint
                      ? '融合大模型 (Checkpoint)'
                      : isClip
                        ? ctrl.secondaryFieldName
                          ? '文本编码器 1 (CLIP 1)'
                          : '文本编码器 (CLIP)'
                        : isVae
                          ? 'VAE 解码器'
                          : '底模 (UNet)';
                    const secondaryVal = ctrl.secondaryFieldName
                      ? getNodeValue(
                          ctrl.nodeId,
                          ctrl.secondaryFieldName,
                          ctrl.secondaryModelName || ''
                        )
                      : '';
                    const matchedSecondaryOpt = ctrl.secondaryFieldName
                      ? matchModelFilename(secondaryVal, options).matched || ''
                      : '';

                    return (
                      <div className="card" key={ctrl.nodeId}>
                        <div className="card-title">
                          <span>{ctrl.title}</span>
                          <span className="pill pill-slate" style={{ fontSize: 10 }}>
                            {ctrl.nodeType}
                          </span>
                        </div>
                        <div className="field">
                          <label>{fieldLabel}</label>
                          {options.length > 0 ? (
                            <SearchableSelect
                              value={matchedOpt}
                              options={options}
                              compact
                              minSearchThreshold={12}
                              searchPlaceholder="搜索底模 / CLIP / VAE..."
                              emptyOptionLabel={!matchedOpt ? `${modelVal} (当前)` : undefined}
                              onChange={(val) => {
                                if (val) setNodeOverride(ctrl.nodeId, fieldKey, val);
                              }}
                            />
                          ) : (
                            <input
                              className="input"
                              value={modelVal}
                              onChange={(e) =>
                                setNodeOverride(ctrl.nodeId, fieldKey, e.target.value)
                              }
                            />
                          )}
                        </div>
                        {ctrl.secondaryFieldName && (
                          <div className="field">
                            <label>文本编码器 2 (CLIP 2)</label>
                            {options.length > 0 ? (
                              <SearchableSelect
                                value={matchedSecondaryOpt}
                                options={options}
                                compact
                                minSearchThreshold={12}
                                searchPlaceholder="搜索文本编码器 2..."
                                emptyOptionLabel={!matchedSecondaryOpt ? `${secondaryVal} (当前)` : undefined}
                                onChange={(val) => {
                                  if (val) {
                                    setNodeOverride(
                                      ctrl.nodeId,
                                      ctrl.secondaryFieldName!,
                                      val
                                    );
                                  }
                                }}
                              />
                            ) : (
                              <input
                                className="input"
                                value={secondaryVal}
                                onChange={(e) =>
                                  setNodeOverride(
                                    ctrl.nodeId,
                                    ctrl.secondaryFieldName!,
                                    e.target.value
                                  )
                                }
                              />
                            )}
                          </div>
                        )}
                        {ctrl.nodeType === 'UNETLoader' && (
                          <div className="field">
                            <label>精度 (weight_dtype)</label>
                            <select
                              className="select"
                              value={dtypeVal}
                              onChange={(e) =>
                                setNodeOverride(ctrl.nodeId, 'weight_dtype', e.target.value)
                              }
                            >
                              <option value="default">default</option>
                              <option value="fp8_e4m3fn">fp8_e4m3fn</option>
                              <option value="fp8_e4m3fn_fast">fp8_e4m3fn_fast</option>
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  </div>
                </>
              )}
            </>
          )}

          {/* Collapsible Technical Parameters */}
          {(negPrompts.length > 0 ||
            templatePrompts.length > 0 ||
            samplerControls.length > 0 ||
            seedControls.length > 0 ||
            saveControls.length > 0) && (
            <>
              <button
                type="button"
                className="collapse-btn"
                onClick={() => setShowAdvanced((v) => !v)}
              >
                <span>采样器、种子与高级参数</span>
                {showAdvanced ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>

              {showAdvanced && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {(samplerControls.length > 0 || seedControls.length > 0) && (
                    <div className="bento-pair">
                      {samplerControls.map((ctrl) => {
                        const seed = getNodeValue(ctrl.nodeId, 'seed', ctrl.seed);
                        const steps = getNodeValue(ctrl.nodeId, 'steps', ctrl.steps);
                        const cfg = getNodeValue(ctrl.nodeId, 'cfg', ctrl.cfg);
                        const denoise = getNodeValue(ctrl.nodeId, 'denoise', ctrl.denoise);
                        const isRandom = Boolean(randomSeedNodes[ctrl.nodeId]);
                        return (
                          <div className="card" key={ctrl.nodeId}>
                            <div className="card-title">
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <span>{ctrl.title}</span>
                                {ctrl.passLabel && (
                                  <span className="pill pill-violet" style={{ fontSize: 10 }}>
                                    {ctrl.passLabel}
                                  </span>
                                )}
                              </span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>随机种子</span>
                                <ToggleSwitch
                                  checked={isRandom}
                                  label="每次随机种子"
                                  onChange={(next) =>
                                    setRandomSeedNodes((prev) => ({
                                      ...prev,
                                      [ctrl.nodeId]: next
                                    }))
                                  }
                                />
                              </div>
                            </div>
                            <div className="field-row-3">
                              <div className="field">
                                <label>Seed</label>
                                <div style={{ display: 'flex', gap: 4 }}>
                                  <input
                                    className="input tabular"
                                    type="number"
                                    disabled={isRandom}
                                    value={seed}
                                    onChange={(e) =>
                                      setNodeOverride(ctrl.nodeId, 'seed', Number(e.target.value))
                                    }
                                  />
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    disabled={isRandom}
                                    onClick={() =>
                                      setNodeOverride(
                                        ctrl.nodeId,
                                        'seed',
                                        Math.floor(100000000000000 + Math.random() * 899999999999999)
                                      )
                                    }
                                  >
                                    <Dices size={12} />
                                  </button>
                                </div>
                              </div>
                              <div className="field">
                                <label>步数 Steps</label>
                                <input
                                  className="input tabular"
                                  type="number"
                                  value={steps}
                                  onChange={(e) =>
                                    setNodeOverride(ctrl.nodeId, 'steps', Number(e.target.value))
                                  }
                                />
                              </div>
                              <div className="field">
                                <label>CFG</label>
                                <input
                                  className="input tabular"
                                  type="number"
                                  step="0.1"
                                  value={cfg}
                                  onChange={(e) =>
                                    setNodeOverride(ctrl.nodeId, 'cfg', Number(e.target.value))
                                  }
                                />
                              </div>
                            </div>
                            <div className="field-row-3">
                              <div className="field">
                                <label>采样器</label>
                                {liveObjectInfo?.samplers?.length ? (
                                  <select
                                    className="select"
                                    value={getNodeValue(ctrl.nodeId, 'sampler_name', ctrl.samplerName)}
                                    onChange={(e) =>
                                      setNodeOverride(ctrl.nodeId, 'sampler_name', e.target.value)
                                    }
                                  >
                                    {liveObjectInfo.samplers.map((s) => (
                                      <option key={s} value={s}>
                                        {s}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    className="input"
                                    value={getNodeValue(ctrl.nodeId, 'sampler_name', ctrl.samplerName)}
                                    onChange={(e) =>
                                      setNodeOverride(ctrl.nodeId, 'sampler_name', e.target.value)
                                    }
                                  />
                                )}
                              </div>
                              <div className="field">
                                <label>调度器</label>
                                {liveObjectInfo?.schedulers?.length ? (
                                  <select
                                    className="select"
                                    value={getNodeValue(ctrl.nodeId, 'scheduler', ctrl.scheduler)}
                                    onChange={(e) =>
                                      setNodeOverride(ctrl.nodeId, 'scheduler', e.target.value)
                                    }
                                  >
                                    {liveObjectInfo.schedulers.map((s) => (
                                      <option key={s} value={s}>
                                        {s}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    className="input"
                                    value={getNodeValue(ctrl.nodeId, 'scheduler', ctrl.scheduler)}
                                    onChange={(e) =>
                                      setNodeOverride(ctrl.nodeId, 'scheduler', e.target.value)
                                    }
                                  />
                                )}
                              </div>
                              <div className="field">
                                <label>重绘 Denoise</label>
                                <input
                                  className="input tabular"
                                  type="number"
                                  step="0.05"
                                  value={denoise}
                                  onChange={(e) =>
                                    setNodeOverride(ctrl.nodeId, 'denoise', Number(e.target.value))
                                  }
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {seedControls.map((ctrl) => {
                        const seedVal = getNodeValue(ctrl.nodeId, ctrl.field, ctrl.seed);
                        const isRandom = Boolean(randomSeedNodes[ctrl.nodeId]);
                        return (
                          <div className="card" key={ctrl.nodeId}>
                            <div className="card-title">
                              <span>{ctrl.title}</span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>随机</span>
                                <ToggleSwitch
                                  checked={isRandom}
                                  label={ctrl.title}
                                  onChange={(next) =>
                                    setRandomSeedNodes((prev) => ({
                                      ...prev,
                                      [ctrl.nodeId]: next
                                    }))
                                  }
                                />
                              </div>
                            </div>
                            <input
                              className="input tabular"
                              type="number"
                              disabled={isRandom}
                              value={seedVal}
                              onChange={(e) =>
                                setNodeOverride(ctrl.nodeId, ctrl.field, Number(e.target.value))
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {negPrompts.length > 0 && (
                    <div className="card">
                      <div className="card-title">
                        <span>负向提示词</span>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={(e) => {
                              const posText = mainPrompts
                                .map((p) => getNodeValue(p.nodeId, p.field || 'text', p.text))
                                .join(', ');
                              const generated = generateSmartNegative(posText, null, e.shiftKey);
                              const firstNeg = negPrompts[0];
                              if (firstNeg && generated) {
                                setNodeOverride(firstNeg.nodeId, firstNeg.field || 'text', generated);
                                setShowNegative(true);
                                onNotify('已根据当前正向提示词推导负向词');
                              }
                            }}
                            title="按当前正向词推导负向词（Shift+点击=全量）"
                          >
                            ↩ 智能推负向
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setShowNegative((v) => !v)}
                          >
                            {showNegative ? '收起' : '编辑'}
                          </button>
                        </div>
                      </div>
                      {showNegative &&
                        negPrompts.map((ctrl) => (
                          <textarea
                            key={ctrl.nodeId}
                            className="textarea"
                            rows={2}
                            value={getNodeValue(ctrl.nodeId, ctrl.field || 'text', ctrl.text)}
                            onChange={(e) =>
                              setNodeOverride(ctrl.nodeId, ctrl.field || 'text', e.target.value)
                            }
                          />
                        ))}
                    </div>
                  )}

                  {templatePrompts.length > 0 && (
                    <div className="card">
                      <div className="card-title">
                        <span>内置结构化模板（一般无需修改）</span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setShowTemplates((v) => !v)}
                        >
                          {showTemplates ? '收起' : '展开'}
                        </button>
                      </div>
                      {showTemplates &&
                        templatePrompts.map((ctrl) => (
                          <textarea
                            key={ctrl.nodeId}
                            className="textarea"
                            rows={4}
                            value={getNodeValue(ctrl.nodeId, ctrl.field || 'value', ctrl.text)}
                            onChange={(e) =>
                              setNodeOverride(ctrl.nodeId, ctrl.field || 'value', e.target.value)
                            }
                          />
                        ))}
                    </div>
                  )}

                  {saveControls.map((ctrl) => (
                    <div className="card" key={ctrl.nodeId}>
                      <div className="field">
                        <label>{ctrl.title} · 输出文件名前缀</label>
                        <input
                          className="input"
                          value={getNodeValue(ctrl.nodeId, 'filename_prefix', ctrl.prefix)}
                          onChange={(e) =>
                            setNodeOverride(ctrl.nodeId, 'filename_prefix', e.target.value)
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Pinned Universal Adaptive Nodes */}
          {dynamicControls
            .filter((c) => pinnedNodeIds.includes(c.nodeId))
            .map((ctrl) => (
              <DynamicNodeCard
                key={ctrl.nodeId}
                ctrl={ctrl}
                overrides={overrides}
                pinned
                onTogglePin={togglePinNode}
                onChangeField={setNodeOverride}
              />
            ))}

          {/* Universal Adaptive Extension Node Drawer */}
          <DynamicNodeModules
            dynamicControls={dynamicControls}
            overrides={overrides}
            pinnedNodeIds={pinnedNodeIds}
            onTogglePin={togglePinNode}
            onChangeField={setNodeOverride}
          />
        </div>
      </section>

      {/* Right: Action Center, Dot-Grid Preview Viewport, Config Summary & Recent Gallery */}
      <section className="pane">
        <div className="pane-header">
          <span>实时预览与成果</span>
          <span className="pill pill-slate tabular">{lastStats || statusText}</span>
        </div>

        <div className="pane-scroll">
          <div className="card-soft field">
            <strong>成品存放路径</strong>
            <span style={{ overflowWrap: 'anywhere' }}>
              {exportActive ? (movingOutputs ? '自定义(移动): ' : '自定义(复制): ') + customExportDir : '默认输出目录'}
            </span>
            <div className="compact-actions">
              <button className="btn btn-sm" onClick={async () => {
                const dir = await window.workbench.pickDirectory('指定成品存放目录');
                if (dir) await onExportChange(dir, 'move');
              }}>指定目录</button>
              <select className="select" aria-label="存放模式" style={{ width: 'auto' }}
                disabled={!customExportDir} value={customExportMode}
                onChange={(e) => void onExportChange(customExportDir, e.target.value === 'copy' ? 'copy' : 'move')}>
                {!exportActive && <option disabled value="off">默认</option>}
                <option value="move">移动省空间</option>
                <option value="copy">复制双份</option>
              </select>
              <button className="btn btn-sm" onClick={async () => {
                const error = await (exportActive ? window.workbench.openModelFolder(customExportDir)
                  : window.workbench.openOutputFolder());
                if (error) onNotify(error);
              }}>打开目录</button>
              <button className="btn btn-sm" disabled={!exportActive}
                onClick={() => void onExportChange(customExportDir, 'off')}>恢复默认</button>
            </div>
          </div>
          {familyWarning}
          {!isGenerating ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
              <button
                className="btn btn-primary btn-lg"
                style={{ flex: 1 }}
                disabled={!canStartQueue}
                onClick={() => void handleQueue()}
                title={
                  isCoreModelLocked
                    ? `缺少 ${missingCoreDeps.length} 个底模/核心组件，请先补齐、配置目录或点击忽略锁定`
                    : isNodeLocked
                      ? `缺少 ${missingCustomNodes.length} 个自定义节点，请先安装或点击忽略节点锁定`
                      : undefined
                }
              >
                <Play size={16} />{' '}
                {isCoreModelLocked
                  ? `缺少 ${missingCoreDeps.length} 个底模 · 无法启用出图`
                  : isNodeLocked
                    ? `缺少 ${missingCustomNodes.length} 个节点 · 无法启用出图`
                    : missingLoraDeps.length > 0
                      ? `开始创作 · 自动跳过 ${missingLoraDeps.length} 支缺失 LoRA`
                      : '开始创作 (Ctrl + Enter)'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '0 12px', whiteSpace: 'nowrap' }}
                disabled={!canStartQueue}
                onClick={() => setBatchSweepOpen(true)}
                title="固定当前 Seed，对单支 LoRA 权重阶梯或多套画风配方一键批量排队对比"
              >
                <FlaskConical size={14} color="#a855f7" /> 单变量批测
              </button>
            </div>
          ) : (
            <button
              className="btn btn-danger btn-lg"
              onClick={async () => {
                const ok = await window.workbench.interruptComfy().catch(() => false);
                if (!ok || !isComfyConnected) {
                  activePromptIdRef.current = null;
                  setIsGenerating(false);
                  setProgressInfo(null);
                  setStatusText('已停止');
                  setRunHistory((prev) =>
                    prev.map((item) =>
                      item.status === 'running' ? { ...item, status: 'error' } : item
                    )
                  );
                  onNotify('已重置任务状态');
                } else {
                  onNotify('已发送中断信号，正在结束当前任务...');
                }
              }}
            >
              <Square size={15} /> 停止当前任务
            </button>
          )}

          {(isCoreModelLocked || isNodeLocked) ? (
            <div style={{ fontSize: 11.5, color: 'var(--accent-rose)', textAlign: 'center' }}>
              {isCoreModelLocked
                ? '请先下载左侧提示的底模或核心组件并点击“刷新模型”，或点“忽略锁定继续”解锁。'
                : '请先安装左侧提示的缺失自定义节点并重启 ComfyUI 引擎，或点“忽略节点锁定继续”。'}
            </div>

          ) : (bypassModelLock || bypassNodeLock || missingLoraDeps.length > 0) && (
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', textAlign: 'center' }}>
              {missingLoraDeps.length > 0
                ? `已启用防卡死保护：提交出图时会自动跳过 ${missingLoraDeps.length} 支本地未找到的 LoRA。`
                : '已手动忽略检测锁定，可直接提交工作流给 ComfyUI 执行。'}
            </div>
          )}

          {!isComfyConnected && (
            <div className="card-soft" style={{ gap: 8, padding: '10px 12px' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                新手 3 步快速开始
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                1. 点下方「一键启动引擎」（若已打开 ComfyUI 点「探测引擎」）
                <br />
                2. 选一个预设或直接把任意 .json 工作流拖进窗口
                <br />
                3. 确认左侧无缺失模型提示后，写词点「开始创作」
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-emerald btn-sm"
                  style={{ flex: 1 }}
                  disabled={comfyStatus.state === 'starting'}
                  onClick={onStartComfy}
                >
                  <Play size={11} /> {comfyStatus.state === 'starting' ? '启动中...' : '一键启动引擎'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ flex: 1 }}
                  onClick={onAttachComfy}
                >
                  探测已运行引擎
                </button>
              </div>
            </div>
          )}

          {progressInfo && (
            <div className="card-soft">
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                <span>{progressInfo.nodeTitle}</span>
                <span className="tabular">
                  {progressInfo.value} / {progressInfo.max}
                </span>
              </div>
              <div className="meter-track">
                <div
                  className="meter-fill"
                  style={{
                    width: `${Math.min(100, Math.round((progressInfo.value / Math.max(1, progressInfo.max)) * 100))}%`,
                    background: 'var(--signature-grad)'
                  }}
                />
              </div>
            </div>
          )}

          {queueError && <div className="alert-banner alert-danger">{queueError}</div>}

          <div
            className="viewport-stage"
            onContextMenu={(e) => {
              if (!selectedLocalPreviewPath) return;
              const fname =
                selectedLocalPreviewPath.split(/[\\/]/).pop() || selectedLocalPreviewPath;
              openStudioMediaContextMenu(e, selectedLocalPreviewPath, fname, livePreviewIsVideo);
            }}
          >
            {livePreviewUrl ? (
              <>
                <PrivacyMedia
                  src={livePreviewUrl}
                  alt="preview"
                  isVideo={livePreviewIsVideo}
                  fit="contain"
                  videoControls
                  videoAutoPlay
                  videoLoop
                  videoMuted
                  imgStyle={!livePreviewIsVideo ? { transform: `scale(${zoomScale})` } : undefined}
                  masked={livePreviewMasked}
                  mode={studioResolvedMaskMode}
                  forceLocked={bossKeyActive}
                  badgeText={isCurrentSessionR18 && !bossKeyActive ? 'R18 成片已保护' : '已开启防社死遮罩'}
                />
                <div className="viewport-hud">
                  {onUpdatePrivacy && (
                    <button
                      type="button"
                      className={`btn btn-sm ${studioPrivacyMaskMode !== 'off' ? 'btn-primary' : ''}`}
                      onClick={cycleStudioMaskMode}
                      title="切换防社死遮罩（关闭 → 纯色幕布 → 像素马赛克）"
                    >
                      {studioPrivacyMaskMode === 'off' ? <Eye size={12} /> : <EyeOff size={12} />}
                      {studioPrivacyMaskMode === 'off'
                        ? '遮罩: 关'
                        : studioPrivacyMaskMode === 'veil'
                          ? '遮罩: 幕布'
                          : '遮罩: 马赛克'}
                    </button>
                  )}
                  {!livePreviewIsVideo && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setZoomScale((z) => (z === 1 ? 1.35 : 1))}
                      title="缩放预览"
                    >
                      <Maximize2 size={12} /> {zoomScale === 1 ? '1.35x' : '1.0x'}
                    </button>
                  )}
                  {!livePreviewIsVideo && selectedLocalPreviewPath && <>
                    <button className="btn btn-sm" onClick={() => onSendToTela(selectedLocalPreviewPath,'fl2va')}>送入 Tela 首帧 (路线 B)</button>
                    <button className="btn btn-sm" onClick={() => onSendToTela(selectedLocalPreviewPath,'ref2va')}>送入 Tela 参考图 (路线 A)</button>
                  </>}
                  {!livePreviewIsVideo && selectedPreset && selectedLocalPreviewPath && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={async () => {
                        const updated = await window.workbench.setPresetCover(
                          selectedPreset.id,
                          selectedLocalPreviewPath
                        );
                        setPresetCovers(updated);
                        onNotify(`已将此图设为「${selectedPreset.name}」封面`);
                      }}
                      title="设为当前工作流预设封面"
                    >
                      <Sparkles size={12} color="#ec4899" /> 设为封面
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      void window.workbench.openOutputFolder().then((err) => {
                        if (err) onNotify(err);
                      });
                    }}
                    title="打开输出目录"
                  >
                    <FolderOpen size={12} />
                  </button>
                </div>

                <div className={`viewport-hover-bar ${upscaling ? 'visible' : ''}`}>
                  <div
                    className="viewport-scale-group"
                    title="原生支持图片/视频超分（需 ComfyUI ≥ 0.42.3，低版本请更新或在设置导入自定义工作流）"
                  >
                    <select
                      className="viewport-scale-select"
                      value={[1.25, 1.5, 2, 2.5, 3, 4].includes(upscaleScale) ? String(upscaleScale) : 'custom'}
                      onChange={(e) => {
                        if (e.target.value !== 'custom') setUpscaleScale(Number(e.target.value));
                      }}
                    >
                      <option value="1.25">1.25x</option>
                      <option value="1.5">1.5x</option>
                      <option value="2">2.0x</option>
                      <option value="2.5">2.5x</option>
                      <option value="3">3.0x</option>
                      <option value="4">4.0x</option>
                      {![1.25, 1.5, 2, 2.5, 3, 4].includes(upscaleScale) && (
                        <option value="custom">自定义</option>
                      )}
                    </select>
                    <input
                      type="number"
                      className="viewport-scale-input tabular"
                      min={1}
                      max={4}
                      step={0.25}
                      value={upscaleScale}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) setUpscaleScale(Math.max(1, Math.min(4, v)));
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={upscaling || isGenerating || !isComfyConnected || !selectedLocalPreviewPath}
                      onClick={() => void handleViewportUpscale()}
                      title={
                        !selectedLocalPreviewPath
                          ? '请先点击下方已保存的成片后再一键超分'
                          : '一键超分（原生 SeedVR2 需 ComfyUI ≥ 0.42.3，低版本请更新或在设置导入自定义工作流）'
                      }
                    >
                      <Sparkles size={11} /> {upscaling ? '提交中...' : '一键超分'}
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setLightboxZoom(1);
                        setLightboxOpen(true);
                      }}
                      title="全屏放大查看"
                    >
                      <Maximize2 size={11} /> 放大
                    </button>
                    {!livePreviewIsVideo && selectedLocalPreviewPath && onToggleVaultArtworkPath && (() => {
                      const isVaulted = vaultedPaths.some(
                        (p) => normalizePrivacyKey(p) === normalizePrivacyKey(selectedLocalPreviewPath)
                      );
                      const fname = selectedLocalPreviewPath.split(/[\\/]/).pop() || 'preview.png';
                      return (
                        <button
                          type="button"
                          className={`btn btn-sm ${isVaulted ? 'btn-primary' : ''}`}
                          onClick={() => onToggleVaultArtworkPath(selectedLocalPreviewPath, fname)}
                          title={isVaulted ? '已收入水晶收藏室（点击移出）' : '一键将当前成片收入水晶收藏室'}
                        >
                          <Gem size={11} /> {isVaulted ? '已入藏' : '收收藏室'}
                        </button>
                      );
                    })()}
                    {!livePreviewIsVideo && selectedLocalPreviewPath && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void handleImportPreviewParams()}
                        title="从图片元数据导入完整工作流或提示词/种子参数"
                      >
                        <FileJson size={11} /> 导入参数
                      </button>
                    )}
                    {onOpenSettings && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={onOpenSettings}
                        title="在设置中导入自定义图片/视频超分工作流（原生超分需 ComfyUI ≥ 0.42.3）"
                      >
                        <Settings size={11} />
                      </button>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 8,
                  color: 'var(--text-tertiary)',
                  textAlign: 'center',
                  padding: 20
                }}
              >
                <ImageIcon size={32} color="#8b5cf6" />
                <div style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  实时预览视口
                </div>
                <div style={{ fontSize: 11.5 }}>
                  支持拖拽 .json 工作流至此窗口 · 点击下方成片可在此放大预览
                </div>
              </div>
            )}
          </div>

          {/* Current Config Summary Bar */}
          {selectedPreset && (
            <div className="summary-strip">
              <span className="summary-chip">{selectedPreset.badge}</span>
              {currentRatioLabel && (
                <span className="summary-chip tabular">
                  {currentRatioLabel} · {currentMpLabel}MP
                </span>
              )}
              {activeLoraStats && (
                <span className="summary-chip tabular">
                  LoRA {activeLoraStats.count} 支 ({activeLoraStats.sum.toFixed(2)})
                </span>
              )}
              {hasPoseCard && (
                <span className="summary-chip">
                  {poseMasterOn ? (poseSourceIs3D ? '3D人偶控姿' : '参考图控姿') : '骨骼未开'}
                </span>
              )}
            </div>
          )}

          {runHistory.length > 0 && (
            <>
              <SectionLabel title="本次任务记录" />
              <div className="run-history-list">
                {runHistory.slice(0, 3).map((item) => (
                  <div className="run-history-row" key={item.id}>
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        fontWeight: 600
                      }}
                    >
                      {item.presetName}
                    </span>
                    <span
                      className={`pill tabular ${
                        item.status === 'done'
                          ? 'pill-emerald'
                          : item.status === 'error'
                            ? 'pill-danger'
                            : 'pill-amber'
                      }`}
                    >
                      {item.status === 'done'
                        ? `${item.elapsedSec ?? 0}s`
                        : item.status === 'error'
                          ? '失败'
                          : '渲染中'}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Populate right pane bottom with live outputs + recent gallery works */}
          {(outputs.length > 0 || recentGallery.length > 0) && (
            <>
              <SectionLabel
                title={outputs.length > 0 ? `本次与近期成片` : `近期成片 (${recentGallery.length})`}
                right={
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-sm" onClick={onOpenGallery}>
                      画廊
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        void window.workbench.openOutputFolder().then((err) => {
                          if (err) onNotify(err);
                        });
                      }}
                    >
                      <FolderOpen size={11} /> 目录
                    </button>
                  </div>
                }
              />
              <div className="result-grid">
                {outputs.map((img, i) => {
                  const thumbMasked = isMediaPathProtected(img.fullPath);
                  const isVid = /\.(mp4|webm|mov)$/i.test(img.filename || '');
                  return (
                    <div
                      key={`live-${img.filename}-${i}`}
                      className={`result-thumb ${selectedOutputKey === img.url ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedOutputKey(img.url);
                        setLivePreviewIsVideo(isVid);
                        setLivePreviewUrl(img.url);
                        setSelectedLocalPreviewPath(img.fullPath || '');
                      }}
                      onContextMenu={(e) => {
                        if (!img.fullPath) return;
                        openStudioMediaContextMenu(e, img.fullPath, img.filename, isVid);
                      }}
                      title={img.filename}
                    >
                      <PrivacyMedia
                        src={img.url}
                        alt={img.filename}
                        isVideo={isVid}
                        fit="cover"
                        masked={thumbMasked}
                        mode={studioResolvedMaskMode}
                        forceLocked={bossKeyActive}
                        allowPeek={false}
                        compact
                      />
                    </div>
                  );
                })}

                {recentGallery.map((item) => {
                  const url = toMediaUrl(item.fullPath);
                  const thumbMasked = isMediaPathProtected(item.fullPath);
                  return (
                    <div
                      key={item.fullPath}
                      className={`result-thumb ${selectedOutputKey === url ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedOutputKey(url);
                        setLivePreviewIsVideo(Boolean(item.isVideo));
                        setLivePreviewUrl(url);
                        setSelectedLocalPreviewPath(item.fullPath);
                      }}
                      onContextMenu={(e) =>
                        openStudioMediaContextMenu(
                          e,
                          item.fullPath,
                          item.filename,
                          Boolean(item.isVideo)
                        )
                      }
                      title={item.filename}
                    >
                      <PrivacyMedia
                        src={url}
                        alt={item.filename}
                        isVideo={Boolean(item.isVideo)}
                        fit="cover"
                        mediaLoading="lazy"
                        masked={thumbMasked}
                        mode={studioResolvedMaskMode}
                        forceLocked={bossKeyActive}
                        allowPeek={false}
                        compact
                      />
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>

      <PromptAssistDrawer
        open={promptAssistOpen}
        showNsfw={showNsfwPromptTags}
        defaultNaturalMode={selectedPreset?.family === 'moss' || selectedPreset?.family === 'h3'}
        currentPositive={(() => {
          const target =
            mainPrompts.find((p) => p.nodeId === promptAssistTargetNodeId) || mainPrompts[0];
          return target ? getNodeValue(target.nodeId, target.field || 'text', target.text) : '';
        })()}
        currentNegative={(() => {
          const target = negPrompts[0];
          return target ? getNodeValue(target.nodeId, target.field || 'text', target.text) : '';
        })()}
        initialDraft={promptAssistInitialDraft}
        onClearInitialDraft={() => setPromptAssistInitialDraft(null)}
        onToggleShowNsfw={onToggleShowNsfw}
        libraryPath={libraryPath}
        onMountLibrary={onMountLibrary}
        onNotify={onNotify}
        onInsertTags={(tagsText) => {
          const target =
            mainPrompts.find((p) => p.nodeId === promptAssistTargetNodeId) || mainPrompts[0];
          if (!target) return;
          const fk = target.field || 'text';
          const cur = getNodeValue(target.nodeId, fk, target.text);
          const merged = mergeTagsIntoPrompt(cur, tagsText);
          setNodeOverride(target.nodeId, fk, merged.next);
        }}
        onReplacePositive={(nextPos, notifyMsg) => {
          const target =
            mainPrompts.find((p) => p.nodeId === promptAssistTargetNodeId) || mainPrompts[0];
          if (!target) return;
          setNodeOverride(target.nodeId, target.field || 'text', nextPos);
          if (notifyMsg) onNotify(notifyMsg);
        }}
        onApplyNegative={(nextNeg, silent) => {
          const target = negPrompts[0];
          if (!target) {
            if (!silent) onNotify('当前工作流没有可编辑的负向节点');
            return;
          }
          setNodeOverride(target.nodeId, target.field || 'text', nextNeg);
          setShowNegative(true);
          if (!silent) onNotify('已自动推导负向提示词');
        }}
        onClose={() => setPromptAssistOpen(false)}
      />

      <K2EditorialModal
        open={k2ModalOpen}
        hasK2Node={Boolean(k2NodeControl)}
        hasPromptTarget={mainPrompts.length > 0}
        initialValues={k2InitialValues}
        onApplyToNode={(vals) => {
          if (!k2NodeControl) return;
          setOverrides((prev) => {
            const next: WorkflowOverrides = {
              ...prev,
              [k2NodeControl.nodeId]: {
                ...(prev[k2NodeControl.nodeId] || {}),
                角色: vals.charId === NO_CHAR_ID ? 'miku' : vals.charId,
                母题: vals.motifId,
                画幅: vals.aspect,
                服装: vals.costume,
                单品: vals.item,
                画面不显示英文: vals.noText,
                覆盖提示词: vals.overridePrompt || '',
                每次重随机: false
              }
            };
            const dimTarget = dimensionControls[0];
            if (dimTarget) {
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
              const mapped = aspectDims[vals.aspect];
              if (mapped) {
                next[dimTarget.nodeId] = {
                  ...(prev[dimTarget.nodeId] || {}),
                  width: mapped[0],
                  height: mapped[1]
                };
              }
            }
            return next;
          });
          setK2ModalOpen(false);
          onNotify(
            vals.charId === NO_CHAR_ID
              ? `已生成原创无角色长文并应用：${vals.motifId}`
              : `已应用 K2 出题参数：${vals.charId} × ${vals.motifId}`
          );
        }}
        onInjectPrompt={(text, summary) => {
          if (k2TargetPromptNodeId) {
            const target =
              mainPrompts.find((p) => p.nodeId === k2TargetPromptNodeId) || mainPrompts[0];
            if (target) {
              setNodeOverride(target.nodeId, target.field || 'text', text);
            }
          } else if (k2NodeControl) {
            setNodeOverride(k2NodeControl.nodeId, '覆盖提示词', text);
          } else if (mainPrompts[0]) {
            setNodeOverride(mainPrompts[0].nodeId, mainPrompts[0].field || 'text', text);
          }
          setK2ModalOpen(false);
          onNotify(`已生成 K2 长提示词：${summary}`);
        }}
        onClose={() => setK2ModalOpen(false)}
        onNotify={onNotify}
      />

      {lightboxOpen && livePreviewUrl && (
        <div className="lightbox-backdrop" onClick={() => setLightboxOpen(false)}>
          <div className="lightbox-toolbar" onClick={(e) => e.stopPropagation()}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>
              {selectedLocalPreviewPath.split(/[\\/]/).pop() || '成片预览'}
            </span>
            {!livePreviewIsVideo && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  setLightboxZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1))
                }
              >
                <Maximize2 size={12} /> {lightboxZoom}x
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={() => setLightboxOpen(false)}>
              <X size={12} /> 关闭 (Esc)
            </button>
          </div>
          <div className="lightbox-stage" onClick={(e) => e.stopPropagation()}>
            <PrivacyMedia
              src={livePreviewUrl}
              alt="lightbox-preview"
              isVideo={livePreviewIsVideo}
              fit="contain"
              videoControls
              videoAutoPlay
              videoLoop
              imgStyle={!livePreviewIsVideo ? { transform: `scale(${lightboxZoom})` } : undefined}
              masked={livePreviewMasked}
              mode={studioResolvedMaskMode}
              forceLocked={bossKeyActive}
              badgeText="全屏防社死遮罩中"
            />
          </div>
        </div>
      )}

      {studioCtxMenu && (
        <div
          className="gallery-context-menu"
          style={{ left: studioCtxMenu.x, top: studioCtxMenu.y }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <button
            type="button"
            className="gallery-context-item danger"
            onClick={() => {
              const target = studioCtxMenu;
              setStudioCtxMenu(null);
              void handleDeleteStudioMedia(target.fullPath, target.filename);
            }}
          >
            <Trash2 size={13} /> 移入回收站删除
          </button>
          {onUpdatePrivacy && (
            <button
              type="button"
              className="gallery-context-item"
              onClick={() => {
                const target = studioCtxMenu;
                setStudioCtxMenu(null);
                handleToggleStudioMediaPrivate(target.fullPath, target.filename);
              }}
            >
              {isPathInNsfwGallery(studioCtxMenu.fullPath, privacy) ? (
                <>
                  <Unlock size={13} /> 取消私密隐藏
                </>
              ) : (
                <>
                  <Lock size={13} /> 标记为私密隐藏
                </>
              )}
            </button>
          )}
          <button
            type="button"
            className="gallery-context-item"
            onClick={() => {
              const target = studioCtxMenu;
              setStudioCtxMenu(null);
              void window.workbench.revealGalleryFile(target.fullPath);
            }}
          >
            <FolderOpen size={13} /> 打开所在目录
          </button>
          <button
            type="button"
            className="gallery-context-item"
            onClick={() => {
              const target = studioCtxMenu;
              setStudioCtxMenu(null);
              void navigator.clipboard.writeText(target.fullPath);
              onNotify('已复制文件路径');
            }}
          >
            <Copy size={13} /> 复制文件路径
          </button>
        </div>
      )}

      {maskTarget && (() => {
        const staged = uploadedImages[maskTarget.nodeId];
        const sourcePath = staged?.localPath || (inputDir && maskTarget.filename
          ? `${inputDir.replace(/[\\/]$/, '')}\\${maskTarget.filename}`
          : maskTarget.filename);
        const previewUrl = staged?.previewUrl || joinInputMedia(inputDir, maskTarget.filename);
        return <InpaintMaskModal
          sourcePath={sourcePath}
          previewUrl={previewUrl}
          sourceName={maskTarget.filename}
          onClose={() => setMaskTarget(null)}
          onApplied={(saved) => {
            setUploadedImages((prev) => ({ ...prev, [maskTarget.nodeId]: { localPath: saved.filePath, previewUrl: saved.dataUrl } }));
            setMaskedImageNodes((prev) => ({ ...prev, [maskTarget.nodeId]: true }));
            setMaskTarget(null);
            onNotify('已将遮罩应用到当前槽位');
          }}
        />;
      })()}

      <BatchSweepModal
        open={batchSweepOpen}
        onClose={() => setBatchSweepOpen(false)}
        rawWorkflow={rawWorkflow}
        controls={controls}
        overrides={overrides}
        prepareQueueOverrides={prepareQueueOverrides}
        customRecipes={customRecipes}
        isComfyConnected={isComfyConnected}
        onNotify={onNotify}
      />
    </div>
  );
};
