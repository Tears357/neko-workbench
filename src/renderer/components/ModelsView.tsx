import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Box,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Wifi,
  X
} from 'lucide-react';
import { BUILTIN_BASE_MODEL_LABELS } from '../../core/baseModelClassifier';
import { buildModelSearchLinks } from '../../core/modelLookup';
import { isModelInNsfwVault, normalizePrivacyKey } from '../../core/privacyHelper';
import type {
  BaseModelRule,
  CivitaiCatalogItem,
  CivitaiCatalogMediaFilter,
  CivitaiCatalogMeta,
  ComfyConfig,
  HubConnectivityItem,
  HubModelCard,
  HubModelFileOption,
  ModelCategory,
  ModelDownloadTask,
  ModelFileItem,
  ModelHubConfig,
  ModelHubSourceId,
  ModelScanResult,
  PrivacyConfig,
  ProxyMode,
  WorkflowDepCheckItem
} from '../../shared/types';
import { PrivacyMedia } from './PrivacyMedia';
import { SectionLabel, ToggleSwitch, toMediaUrl } from './ui';

interface Props {
  config: ComfyConfig | null;
  scanResult: ModelScanResult | null;
  loading: boolean;
  depChecks: WorkflowDepCheckItem[];
  bossKeyActive: boolean;
  subTabRequest?: { tab: HubViewTab; nonce: number } | null;
  onRefresh: () => void;
  onConfigSaved: (next: ComfyConfig) => void;
  onUpdatePrivacy: (patch: Partial<PrivacyConfig>) => void;
  onApplyPromptToStudio: (patch: { positive?: string; mode?: 'replace' | 'append' | 'style' }) => void;
  onNotify: (msg: string) => void;
}

type HubViewTab = 'local' | 'nsfw_vault' | 'catalog' | 'market' | 'proxy';

function PageJump({ page, total, disabled, onJump }: {
  page: number;
  total?: number;
  disabled: boolean;
  onJump: (page: number) => void;
}) {
  const [value, setValue] = useState(String(page));
  useEffect(() => setValue(String(page)), [page]);
  const submit = () => {
    if (disabled) return;
    const target = Math.max(1, Math.min(total ?? Number.MAX_SAFE_INTEGER, Math.trunc(Number(value)) || 1));
    setValue(String(target));
    if (target !== page) onJump(target);
  };
  return (
    <div className="compact-actions">
      <label>跳至 <input type="number" className="input tabular" style={{ width: 78, padding: '4px 6px' }}
        min={1} max={total} disabled={disabled} value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }} /> 页</label>
      <button className="btn btn-sm" disabled={disabled} onClick={submit}>跳转</button>
    </div>
  );
}

function catalogItemToHubCard(item: CivitaiCatalogItem): HubModelCard {
  let category: ModelCategory = 'other';
  if (item.type === 'LoRA') category = 'loras';
  else if (item.type === '底模') category = 'diffusion';
  else if (item.type === 'ControlNet') category = 'controlnet';
  else if (item.type === 'VAE') category = 'vae';
  else if (item.type === '超分') category = 'upscale';

  return {
    id: `${item.isNsfw ? 'civitai_red' : 'civitai_green'}:${item.id}`,
    source: item.isNsfw ? 'civitai_red' : 'civitai_green',
    name: item.zhName ? `${item.zhName} (${item.name})` : item.name,
    author: item.author || 'Civitai',
    category,
    baseModel: item.baseModels.join(', '),
    description: '',
    previewUrl: item.fullPreviewUrl || item.previewUrl || undefined,
    sourceUrl: item.sourceUrl,
    downloads: item.downloads,
    likes: item.likes,
    triggerWords: item.triggerWords || [],
    tags: item.categories,
    license: item.type,
    nsfw: item.isNsfw,
    files: []
  };
}

const CATEGORY_TABS: Array<{ id: 'all' | ModelCategory; label: string }> = [
  { id: 'all', label: '全部模型' },
  { id: 'loras', label: 'LoRA' },
  { id: 'diffusion', label: '主模型 (UNET)' },
  { id: 'checkpoints', label: '融合大模型' },
  { id: 'vae', label: 'VAE' },
  { id: 'text_encoders', label: '文本编码器' },
  { id: 'controlnet', label: '控姿 ControlNet' },
  { id: 'upscale', label: '超分 / 插帧' },
  { id: 'other', label: '其他 / 词嵌入' }
];

const BASE_MODEL_FILTERS = [
  'all',
  'FLUX / Krea2',
  'MOSS',
  'SDXL',
  'Illustrious',
  'Pony',
  'SD1.5',
  'Wan',
  'Qwen'
];

const HUB_SOURCES: Array<{
  id: ModelHubSourceId;
  label: string;
  badge: string;
  badgeClass: string;
  needDesc: string;
}> = [
  { id: 'modelscope', label: '魔搭 ModelScope', badge: '国内直连', badgeClass: 'pill-emerald', needDesc: '国内直连免代理，下载速度极快。' },
  { id: 'hf_mirror', label: 'HF 国内镜像', badge: '国内直连', badgeClass: 'pill-emerald', needDesc: 'hf-mirror 镜像站，国内直连免代理。' },
  { id: 'huggingface', label: 'Hugging Face', badge: '建议代理', badgeClass: 'pill-amber', needDesc: '海外主站，建议开本地代理；门控模型需填 HF Token。' },
  { id: 'civitai_green', label: 'Civitai 绿站', badge: '建议代理', badgeClass: 'pill-amber', needDesc: 'SFW 全年龄过滤版，建议开本地代理。' },
  { id: 'civitai_red', label: 'Civitai 主站', badge: '需代理', badgeClass: 'pill-danger', needDesc: '全量社区模型与 LoRA，国内需代理；受限模型需填 API Key。' },
  { id: 'github', label: 'GitHub 仓库', badge: '建议代理', badgeClass: 'pill-amber', needDesc: '搜索仓库与 Release 权重，建议代理或填写加速前缀。' }
];

const DEFAULT_HUB_CFG: ModelHubConfig = {
  proxyMode: 'system',
  proxyUrl: 'http://127.0.0.1:7890',
  bypassDomestic: true,
  preferHfMirror: true,
  githubMirrorPrefix: '',
  civitaiApiKey: '',
  hfToken: '',
  modelScopeToken: '',
  githubToken: '',
  allowCivitaiNsfw: false,
  organizeByBaseModel: false,
  favoriteModelIds: []
};

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes >= 1073741824) return `${(bytes / 1073741824).toFixed(2)} GB`;
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
  return `${(bytes / 1024).toFixed(0)} KB`;
}

function toHubImageUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  return `neko-media://hub-img/?url=${encodeURIComponent(rawUrl)}`;
}

export const ModelsView: React.FC<Props> = ({
  config,
  scanResult,
  loading,
  depChecks,
  bossKeyActive,
  subTabRequest,
  onRefresh,
  onConfigSaved,
  onUpdatePrivacy,
  onApplyPromptToStudio,
  onNotify
}) => {
  const [activeTab, setActiveTab] = useState<HubViewTab>('local');
  useEffect(() => {
    if (subTabRequest?.tab) {
      setActiveTab(subTabRequest.tab);
    }
  }, [subTabRequest?.nonce, subTabRequest?.tab]);
  const [viewMode, setViewMode] = useState<'grid' | 'compact'>('grid');
  const [vaultCoverMasked, setVaultCoverMasked] = useState(true);

  // Local library state
  const [category, setCategory] = useState<'all' | ModelCategory>('all');
  const [baseFilter, setBaseFilter] = useState<string>('all');
  const [subfolderFilter, setSubfolderFilter] = useState<string>('all');
  const [localFilterPill, setLocalFilterPill] = useState<
    'all' | 'fav' | 'cover' | 'trigger' | 'same_name'
  >('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'size' | 'name' | 'mtime'>('size');
  const [selectedLocal, setSelectedLocal] = useState<ModelFileItem | null>(null);
  const [enrichingPath, setEnrichingPath] = useState<string>('');
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [rulesDraft, setRulesDraft] = useState<BaseModelRule[]>([]);
  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleKeywords, setNewRuleKeywords] = useState('');

  // Offline Civitai Catalog state (built-in + online auto-cache)
  const [catalogMeta, setCatalogMeta] = useState<CivitaiCatalogMeta | null>(null);
  const [catMedia, setCatMedia] = useState<CivitaiCatalogMediaFilter>('all');
  const [catFamily, setCatFamily] = useState<string>('all');
  const [catItemType, setCatItemType] = useState<string>('all');
  const [catOnlyCached, setCatOnlyCached] = useState(false);
  const [catSelectedTags, setCatSelectedTags] = useState<string[]>([]);
  const [catMatchMode, setCatMatchMode] = useState<'and' | 'or'>('and');
  const [catQuery, setCatQuery] = useState('');
  const [catSort, setCatSort] = useState<'downloads' | 'likes' | 'newest' | 'cached_first'>('downloads');
  const catalogList = React.useRef<HTMLDivElement>(null);
  const [catPage, setCatPage] = useState(1);
  const [catIncludeNsfw, setCatIncludeNsfw] = useState(
    () => Boolean(config?.modelHub?.allowCivitaiNsfw)
  );
  const [catMaskNsfw, setCatMaskNsfw] = useState(true);
  const [catLoading, setCatLoading] = useState(false);
  const [catItems, setCatItems] = useState<CivitaiCatalogItem[]>([]);
  const [catTotal, setCatTotal] = useState(0);
  const [catTotalPages, setCatTotalPages] = useState(1);
  const [catAvailableTags, setCatAvailableTags] = useState<string[]>([]);
  const [selectedCatalogItem, setSelectedCatalogItem] = useState<CivitaiCatalogItem | null>(null);
  const [catResolvedFiles, setCatResolvedFiles] = useState<HubModelFileOption[]>([]);
  const [catResolvingFiles, setCatResolvingFiles] = useState(false);
  const [catSelectedFileId, setCatSelectedFileId] = useState('');
  const [catDlCategory, setCatDlCategory] = useState<ModelCategory>('loras');
  const [catDlSubfolder, setCatDlSubfolder] = useState('');
  const [catResolvedDestDir, setCatResolvedDestDir] = useState('');

  // Online Market state
  const [hubSource, setHubSource] = useState<ModelHubSourceId>('modelscope');
  const [hubQuery, setHubQuery] = useState('');
  const [hubCategory, setHubCategory] = useState<'all' | ModelCategory>('all');
  const [hubBase, setHubBase] = useState<string>('all');
  const [hubSort, setHubSort] = useState<'hot' | 'downloads' | 'newest'>('hot');
  const [hubPage, setHubPage] = useState(1);
  const [hubIncludeNsfw, setHubIncludeNsfw] = useState(
    () => Boolean(config?.modelHub?.allowCivitaiNsfw)
  );
  const [hubLoading, setHubLoading] = useState(false);
  const [hubError, setHubError] = useState('');
  const [hubItems, setHubItems] = useState<HubModelCard[]>([]);
  const [hubHasMore, setHubHasMore] = useState(false);
  const [selectedHubCard, setSelectedHubCard] = useState<HubModelCard | null>(null);
  const [resolvedFiles, setResolvedFiles] = useState<HubModelFileOption[]>([]);
  const [resolvingFiles, setResolvingFiles] = useState(false);
  const [selectedFileId, setSelectedFileId] = useState('');
  const [dlCategory, setDlCategory] = useState<ModelCategory>('loras');
  const [dlSubfolder, setDlSubfolder] = useState('');
  const [resolvedDestDir, setResolvedDestDir] = useState('');

  // Proxy & Downloads state
  const [hubDraft, setHubDraft] = useState<ModelHubConfig>(() => config?.modelHub || DEFAULT_HUB_CFG);
  const [connectivity, setConnectivity] = useState<HubConnectivityItem[]>([]);
  const [testingConn, setTestingConn] = useState(false);
  const [downloads, setDownloads] = useState<ModelDownloadTask[]>([]);

  useEffect(() => {
    if (config?.modelHub) {
      setHubDraft({ ...DEFAULT_HUB_CFG, ...config.modelHub });
      const nsfwOn = Boolean(config.modelHub.allowCivitaiNsfw);
      setCatIncludeNsfw(nsfwOn);
      setHubIncludeNsfw(nsfwOn);
    }
  }, [config?.modelHub]);

  const persistAllowCivitaiNsfw = async (next: boolean) => {
    if (!config) return;
    const nextHub = { ...hubDraft, allowCivitaiNsfw: next };
    setHubDraft(nextHub);
    const saved = await window.workbench.saveConfig({ ...config, modelHub: nextHub });
    onConfigSaved(saved);
  };

  useEffect(() => {
    void window.workbench.hubListDownloads().then(setDownloads).catch(() => {});
    const unsub = window.workbench.onModelDownloadUpdate((task) => {
      setDownloads((prev) => {
        const idx = prev.findIndex((t) => t.id === task.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = task;
          return next;
        }
        return [task, ...prev];
      });
      if (task.status === 'completed') {
        onNotify(`已下载并自动入库: ${task.filename}`);
        onRefresh();
      }
    });
    return unsub;
  }, [onNotify, onRefresh]);

  const favoritesSet = useMemo(
    () => new Set(hubDraft.favoriteModelIds || []),
    [hubDraft.favoriteModelIds]
  );

  const toggleFavorite = async (id: string) => {
    if (!config) return;
    const nextSet = new Set(favoritesSet);
    if (nextSet.has(id)) nextSet.delete(id);
    else nextSet.add(id);
    const nextHub = { ...hubDraft, favoriteModelIds: Array.from(nextSet) };
    setHubDraft(nextHub);
    const saved = await window.workbench.saveConfig({ ...config, modelHub: nextHub });
    onConfigSaved(saved);
  };

  const privacyCfg = config?.privacy;
  const nsfwVaultEnabled = Boolean(privacyCfg?.nsfwVaultEnabled);

  useEffect(() => {
    if (activeTab === 'nsfw_vault' && (!nsfwVaultEnabled || bossKeyActive)) {
      setActiveTab('local');
    }
  }, [activeTab, nsfwVaultEnabled, bossKeyActive]);

  const { regularLocalModels, nsfwVaultModels } = useMemo(() => {
    const all = scanResult?.items || [];
    const regular: ModelFileItem[] = [];
    const nsfw: ModelFileItem[] = [];
    for (const item of all) {
      if (isModelInNsfwVault(item, privacyCfg)) {
        nsfw.push(item);
      } else {
        regular.push(item);
      }
    }
    return { regularLocalModels: regular, nsfwVaultModels: nsfw };
  }, [scanResult, privacyCfg]);

  const activeLocalPool = useMemo(() => {
    return activeTab === 'nsfw_vault' ? nsfwVaultModels : regularLocalModels;
  }, [activeTab, nsfwVaultModels, regularLocalModels]);

  const localCategoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of activeLocalPool) {
      map[item.category] = (map[item.category] || 0) + 1;
    }
    return map;
  }, [activeLocalPool]);

  const handleToggleItemNsfwVault = (item: ModelFileItem, moveIn: boolean) => {
    const key = normalizePrivacyKey(item.fullPath || item.id);
    const curIds = privacyCfg?.nsfwModelIds || [];
    const curExcluded = privacyCfg?.excludedNsfwModelIds || [];
    const matchKey = (x: string) => {
      const nx = normalizePrivacyKey(x);
      return (
        nx === key ||
        nx === normalizePrivacyKey(item.id) ||
        nx === normalizePrivacyKey(item.relativePath)
      );
    };

    if (moveIn) {
      const nextIds = curIds.some(matchKey) ? curIds : [...curIds, item.fullPath || item.id];
      const nextExcluded = curExcluded.filter((x) => !matchKey(x));
      onUpdatePrivacy({
        nsfwVaultEnabled: true,
        nsfwModelIds: nextIds,
        excludedNsfwModelIds: nextExcluded
      });
      onNotify(
        nsfwVaultEnabled
          ? `已移入 R18 私密板块: ${item.name}`
          : `已启用 R18 私密板块并移入: ${item.name}`
      );
    } else {
      const nextIds = curIds.filter((x) => !matchKey(x));
      const needsExclude = Boolean(item.autoDetectedNsfw);
      const nextExcluded =
        needsExclude && !curExcluded.some(matchKey)
          ? [...curExcluded, item.fullPath || item.id]
          : curExcluded;
      onUpdatePrivacy({
        nsfwModelIds: nextIds,
        excludedNsfwModelIds: nextExcluded
      });
      onNotify(`已移出 R18 私密板块: ${item.name}`);
    }
  };

  // Local filtering & counts
  const baseCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of activeLocalPool) {
      const bm = item.baseModel || '未分类';
      map[bm] = (map[bm] || 0) + 1;
    }
    return map;
  }, [activeLocalPool]);

  const subfolders = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of activeLocalPool) {
      if (category !== 'all' && item.category !== category) continue;
      if (item.subfolder) {
        map[item.subfolder] = (map[item.subfolder] || 0) + 1;
      }
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [activeLocalPool, category]);

  const sameNameFileCount = useMemo(
    () => activeLocalPool.filter((i) => (i.sameNameCount || 1) > 1).length,
    [activeLocalPool]
  );

  const filteredLocal = useMemo(() => {
    const items = activeLocalPool;
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (baseFilter !== 'all' && (item.baseModel || '未分类') !== baseFilter) return false;
      if (subfolderFilter !== 'all' && (item.subfolder || '') !== subfolderFilter) return false;
      if (localFilterPill === 'fav' && !favoritesSet.has(item.id)) return false;
      if (localFilterPill === 'cover' && !item.previewPath) return false;
      if (localFilterPill === 'trigger' && (!item.triggerWords || item.triggerWords.length === 0)) return false;
      if (localFilterPill === 'same_name' && (item.sameNameCount || 1) <= 1) return false;
      if (q) {
        const hay = `${item.name} ${item.relativePath} ${(item.triggerWords || []).join(' ')} ${item.baseModel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const sorted = [...list];
    if (sortBy === 'size') sorted.sort((a, b) => b.sizeBytes - a.sizeBytes);
    if (sortBy === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name));
    if (sortBy === 'mtime') sorted.sort((a, b) => b.mtimeMs - a.mtimeMs);
    return sorted;
  }, [activeLocalPool, category, baseFilter, subfolderFilter, localFilterPill, search, sortBy, favoritesSet]);

  useEffect(() => {
    if (filteredLocal.length === 0) {
      setSelectedLocal(null);
      return;
    }
    if (!selectedLocal || !filteredLocal.some((x) => x.id === selectedLocal.id)) {
      setSelectedLocal(filteredLocal[0]);
    }
  }, [filteredLocal, selectedLocal]);

  const refreshCatalogMeta = async () => {
    try {
      const m = await window.workbench.getCivitaiCatalogMeta();
      setCatalogMeta(m);
    } catch {
      // ignore catalog meta read failures
    }
  };

  useEffect(() => {
    void refreshCatalogMeta();
  }, []);

  const runCatalogQuery = async (opts?: {
    mediaType?: CivitaiCatalogMediaFilter;
    family?: string;
    itemType?: string;
    onlyCachedOnline?: boolean;
    categories?: string[];
    catMatchMode?: 'and' | 'or';
    query?: string;
    sort?: 'downloads' | 'likes' | 'newest' | 'cached_first';
    includeNsfw?: boolean;
    page?: number;
  }) => {
    setCatLoading(true);
    try {
      const res = await window.workbench.queryCivitaiCatalog({
        mediaType: opts?.mediaType ?? catMedia,
        family: opts?.family ?? catFamily,
        itemType: opts?.itemType ?? catItemType,
        onlyCachedOnline: opts?.onlyCachedOnline ?? catOnlyCached,
        categories: opts?.categories ?? catSelectedTags,
        catMatchMode: opts?.catMatchMode ?? catMatchMode,
        query: opts?.query ?? catQuery,
        sort: opts?.sort ?? catSort,
        includeNsfw: opts?.includeNsfw ?? catIncludeNsfw,
        page: opts?.page ?? catPage,
        pageSize: 60
      });
      setCatItems(res.items);
      setCatTotal(res.total);
      setCatTotalPages(res.totalPages);
      setCatPage(res.page);
      if (catalogList.current && res.page !== catPage) catalogList.current.scrollTop = 0;
      setCatalogMeta(res.meta);
      setCatAvailableTags(res.availableCategories);
      if (res.items.length > 0) {
        setSelectedCatalogItem((prev) =>
          prev && res.items.some((x) => x.id === prev.id) ? prev : res.items[0]
        );
      } else {
        setSelectedCatalogItem(null);
      }
    } finally {
      setCatLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'catalog' && catItems.length === 0 && !catLoading) {
      void runCatalogQuery({ page: 1 });
    }
  }, [activeTab]);

  useEffect(() => {
    if (!selectedCatalogItem) {
      setCatResolvedFiles([]);
      setCatSelectedFileId('');
      return;
    }
    setCatResolvedFiles([]);
    setCatSelectedFileId('');
    setCatDlCategory(
      selectedCatalogItem.type === '底模'
        ? 'diffusion'
        : selectedCatalogItem.type === 'ControlNet'
          ? 'controlnet'
          : 'loras'
    );
    setCatDlSubfolder('');
  }, [selectedCatalogItem?.id]);

  useEffect(() => {
    if (!selectedCatalogItem) return;
    void window.workbench
      .hubResolveDest({
        category: catDlCategory,
        baseModel: selectedCatalogItem.baseModels[0] || selectedCatalogItem.families[0],
        customSubfolder: catDlSubfolder
      })
      .then((r) => setCatResolvedDestDir(r.destDir))
      .catch(() => setCatResolvedDestDir(''));
  }, [selectedCatalogItem, catDlCategory, catDlSubfolder, hubDraft.organizeByBaseModel]);

  const handleResolveCatalogFiles = async () => {
    if (!selectedCatalogItem || catResolvingFiles) return;
    setCatResolvingFiles(true);
    try {
      const card = catalogItemToHubCard(selectedCatalogItem);
      const files = await window.workbench.hubResolveFiles(card);
      setCatResolvedFiles(files);
      setCatSelectedFileId(files[0]?.id || '');
      if (files.length === 0) {
        onNotify('暂未从 Civitai API 解析到可直下文件（可检查代理设置或点下方网页打开）');
      } else {
        onNotify(`已解析到 ${files.length} 个模型文件`);
        void refreshCatalogMeta();
      }
    } catch (err) {
      onNotify(`解析失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCatResolvingFiles(false);
    }
  };

  const handleDownloadFromCatalog = async () => {
    if (!selectedCatalogItem) return;
    const file = catResolvedFiles.find((f) => f.id === catSelectedFileId) || catResolvedFiles[0];
    if (!file) {
      onNotify('请先点击「联网解析下载文件」，或点击下方打开原始网页');
      return;
    }
    const card = catalogItemToHubCard(selectedCatalogItem);
    const task = await window.workbench.hubDownload({
      card,
      file,
      category: catDlCategory,
      customSubfolder: catDlSubfolder
    });
    onNotify(`已加入下载队列: ${task.filename}`);
  };

  // Online Market search
  const runHubSearch = async (opts?: {
    source?: ModelHubSourceId;
    query?: string;
    page?: number;
    category?: 'all' | ModelCategory;
    baseModel?: string;
    sort?: 'hot' | 'downloads' | 'newest';
  }) => {
    const s = opts?.source ?? hubSource;
    const q = opts?.query ?? hubQuery;
    const p = opts?.page ?? hubPage;
    const c = opts?.category ?? hubCategory;
    const b = opts?.baseModel ?? hubBase;
    const st = opts?.sort ?? hubSort;

    setHubPage(p);
    setHubLoading(true);
    setHubError('');
    try {
      const res = await window.workbench.hubSearch({
        source: s,
        query: q,
        category: c,
        baseModel: b,
        sort: st,
        page: p,
        includeNsfw: hubIncludeNsfw
      });
      setHubItems(res.items);
      setHubHasMore(res.hasMore);
      if (res.error) setHubError(res.error);
      if (res.items.length > 0) {
        setSelectedHubCard(res.items[0]);
      } else {
        setSelectedHubCard(null);
      }
      if (s === 'civitai_green' || s === 'civitai_red') {
        void refreshCatalogMeta();
      }
    } catch (err) {
      setHubError(err instanceof Error ? err.message : String(err));
    } finally {
      setHubLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'market' && hubItems.length === 0 && !hubLoading && !hubError) {
      void runHubSearch({ page: 1 });
    }
  }, [activeTab]);

  useEffect(() => {
    if (!selectedHubCard) {
      setResolvedFiles([]);
      setSelectedFileId('');
      return;
    }
    setDlCategory(selectedHubCard.category || 'loras');
    setDlSubfolder('');
    if (selectedHubCard.files && selectedHubCard.files.length > 0) {
      setResolvedFiles(selectedHubCard.files);
      setSelectedFileId(selectedHubCard.files[0].id);
      return;
    }
    setResolvingFiles(true);
    setResolvedFiles([]);
    void window.workbench
      .hubResolveFiles(selectedHubCard)
      .then((files) => {
        setResolvedFiles(files);
        setSelectedFileId(files[0]?.id || '');
      })
      .catch(() => setResolvedFiles([]))
      .finally(() => setResolvingFiles(false));
  }, [selectedHubCard]);

  useEffect(() => {
    if (!selectedHubCard) return;
    void window.workbench
      .hubResolveDest({
        category: dlCategory,
        baseModel: selectedHubCard.baseModel,
        customSubfolder: dlSubfolder
      })
      .then((r) => setResolvedDestDir(r.destDir))
      .catch(() => setResolvedDestDir(''));
  }, [selectedHubCard, dlCategory, dlSubfolder, hubDraft.organizeByBaseModel]);

  const handleEnrichHash = async (item: ModelFileItem) => {
    setEnrichingPath(item.fullPath);
    try {
      const res = await window.workbench.enrichLocalModelByHash(item.fullPath);
      onNotify(res.message);
      if (res.found) {
        onRefresh();
      }
    } catch (err) {
      onNotify(`匹配失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setEnrichingPath('');
    }
  };

  const handleSaveHubCfg = async () => {
    if (!config) return;
    const saved = await window.workbench.saveConfig({ ...config, modelHub: hubDraft });
    onConfigSaved(saved);
    onNotify('代理节点与模型库密钥配置已保存');
  };

  const handleTestConnectivity = async () => {
    setTestingConn(true);
    try {
      const list = await window.workbench.hubTestConnectivity(hubDraft);
      setConnectivity(list);
    } finally {
      setTestingConn(false);
    }
  };

  const handleStartDownload = async () => {
    if (!selectedHubCard) return;
    const file = resolvedFiles.find((f) => f.id === selectedFileId) || resolvedFiles[0];
    if (!file) {
      onNotify('该仓库未找到可直接下载的模型权重文件，请点原页查看');
      return;
    }
    const task = await window.workbench.hubDownload({
      card: selectedHubCard,
      file,
      category: dlCategory,
      customSubfolder: dlSubfolder
    });
    onNotify(`已加入下载队列: ${task.filename}`);
  };

  const activeDownloadCount = downloads.filter((d) => d.status === 'downloading').length;
  const missingDeps = depChecks.filter((d) => d.active && !d.found);
  const currentSourceMeta = HUB_SOURCES.find((s) => s.id === hubSource) || HUB_SOURCES[0];
  const catalogPager = (compact: boolean) => (
    <div className="compact-actions" style={{ justifyContent: 'center', padding: '4px 0' }}>
      {!compact && <button className="btn btn-sm" disabled={catLoading || catPage <= 1}
        onClick={() => void runCatalogQuery({ page: 1 })}>首页</button>}
      <button className="btn btn-sm" disabled={catLoading || catPage <= 1}
        onClick={() => void runCatalogQuery({ page: catPage - 1 })}>上一页</button>
      <span className="pill pill-slate tabular">
        第 {catPage} / {catTotalPages} 页{!compact && '（共 ' + catTotal.toLocaleString() + ' 条）'}
      </span>
      <PageJump page={catPage} total={catTotalPages} disabled={catLoading || catTotalPages <= 1}
        onJump={(page) => void runCatalogQuery({ page })} />
      <button className="btn btn-sm" disabled={catLoading || catPage >= catTotalPages}
        onClick={() => void runCatalogQuery({ page: catPage + 1 })}>下一页</button>
      {!compact && <button className="btn btn-sm" disabled={catLoading || catPage >= catTotalPages}
        onClick={() => void runCatalogQuery({ page: catTotalPages })}>末页</button>}
    </div>
  );

  const hubJump = (
    <PageJump page={hubPage} disabled={hubLoading} onJump={(target) => {
      setHubPage(target);
      void runHubSearch({ page: target });
    }} />
  );

  const proxyLabel =
    hubDraft.proxyMode === 'direct'
      ? '直连模式'
      : hubDraft.proxyMode === 'custom'
        ? `自定义代理 (${hubDraft.proxyUrl})`
        : '跟随系统代理';

  return (
    <div className="pane" style={{ flex: 1 }}>
      {/* Top Bar */}
      <div className="pane-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            className={`btn btn-sm ${activeTab === 'local' ? 'btn-primary' : ''}`}
            onClick={() => setActiveTab('local')}
          >
            <Box size={13} /> 本地模型与 LoRA ({regularLocalModels.length})
          </button>
          {nsfwVaultEnabled && !bossKeyActive && (
            <button
              className={`btn btn-sm ${activeTab === 'nsfw_vault' ? 'btn-danger' : ''}`}
              onClick={() => setActiveTab('nsfw_vault')}
              title="红C站风 R18 私密模型与 LoRA 板块（仅逻辑隔离，不改动磁盘文件夹）"
            >
              <Lock size={13} /> R18 私密板块 ({nsfwVaultModels.length})
            </button>
          )}
          <button
            className={`btn btn-sm ${activeTab === 'catalog' ? 'btn-primary' : ''}`}
            onClick={() => setActiveTab('catalog')}
            title="小翼整理内置离线 Civitai 模型收录 + 在线搜库实时同步缓存"
          >
            <BookOpen size={13} /> 本地模型收录 (
            {catalogMeta ? catalogMeta.totalMerged.toLocaleString() : '45,023'})
          </button>
          <button
            className={`btn btn-sm ${activeTab === 'market' ? 'btn-primary' : ''}`}
            onClick={() => setActiveTab('market')}
          >
            <Globe size={13} /> 在线模型市场 (6大站点)
          </button>
          <button
            className={`btn btn-sm ${activeTab === 'proxy' ? 'btn-primary' : ''}`}
            onClick={() => setActiveTab('proxy')}
          >
            <Wifi size={13} /> 代理节点与下载队列
            {activeDownloadCount > 0 && (
              <span className="pill pill-emerald" style={{ padding: '1px 6px', fontSize: 10 }}>
                {activeDownloadCount}
              </span>
            )}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            className="btn btn-sm"
            onClick={() => setActiveTab('proxy')}
            title="点击配置本地代理节点与分流"
          >
            <Wifi size={12} /> {proxyLabel}
          </button>
          {activeTab !== 'proxy' && activeTab !== 'catalog' && (
            <button
              className="btn btn-sm"
              onClick={() => setViewMode((v) => (v === 'grid' ? 'compact' : 'grid'))}
            >
              {viewMode === 'grid' ? '紧凑标签视图' : '大图卡片视图'}
            </button>
          )}
          <button
            className="btn btn-sm"
            onClick={() => {
              onRefresh();
              void window.workbench.refreshComfyObjectInfo().catch(() => false);
              if (activeTab === 'catalog') {
                void runCatalogQuery({ page: catPage });
              }
            }}
            disabled={loading}
            title="重新扫描本地磁盘模型库并同步刷新 ComfyUI 节点缓存"
          >
            <RefreshCw size={12} /> {loading ? '扫描中...' : '刷新'}
          </button>
        </div>
      </div>

      {/* TAB 1 / TAB R18: LOCAL MODELS & LORA 3-COLUMN LIBRARY */}
      {(activeTab === 'local' || activeTab === 'nsfw_vault') && (
        <div className="modelhub-shell">
          {/* Left Sidebar */}
          <aside className="modelhub-sidebar">
            {activeTab === 'local' && nsfwVaultEnabled && !bossKeyActive && nsfwVaultModels.length > 0 && (
              <button
                className="modelhub-side-item"
                style={{ color: 'var(--accent-rose)' }}
                onClick={() => setActiveTab('nsfw_vault')}
                title="进入 R18 私密模型与 LoRA 板块"
              >
                <span>R18 私密已隔离</span>
                <span>{nsfwVaultModels.length}</span>
              </button>
            )}
            <button
              className={`modelhub-side-item ${localFilterPill === 'fav' ? 'active' : ''}`}
              onClick={() => {
                setLocalFilterPill((p) => (p === 'fav' ? 'all' : 'fav'));
                setCategory('all');
              }}
            >
              <span>★ 我的收藏</span>
              <span>{favoritesSet.size}</span>
            </button>

            <div className="modelhub-side-title">按类型分类</div>
            {CATEGORY_TABS.map((t) => {
              const count =
                t.id === 'all' ? activeLocalPool.length : localCategoryCounts[t.id] || 0;
              return (
                <button
                  key={t.id}
                  className={`modelhub-side-item ${category === t.id && localFilterPill !== 'fav' ? 'active' : ''}`}
                  onClick={() => {
                    setCategory(t.id);
                    setSubfolderFilter('all');
                    if (localFilterPill === 'fav') setLocalFilterPill('all');
                  }}
                >
                  <span>{t.label}</span>
                  <span>{count}</span>
                </button>
              );
            })}

            <div className="modelhub-side-title">按底座系列</div>
            {['all', ...Object.keys(baseCounts).sort((a, b) => baseCounts[b] - baseCounts[a])].map((bm) => (
              <button
                key={bm}
                className={`modelhub-side-item ${baseFilter === bm ? 'active' : ''}`}
                onClick={() => setBaseFilter(bm)}
              >
                <span>{bm === 'all' ? '全部底座' : bm}</span>
                <span>{bm === 'all' ? activeLocalPool.length : baseCounts[bm]}</span>
              </button>
            ))}

            {subfolders.length > 0 && (
              <>
                <div className="modelhub-side-title">子文件夹</div>
                <button
                  className={`modelhub-side-item ${subfolderFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setSubfolderFilter('all')}
                >
                  <span>全部目录</span>
                  <span>{subfolders.length}</span>
                </button>
                {subfolders.slice(0, 14).map(([sf, cnt]) => (
                  <button
                    key={sf}
                    className={`modelhub-side-item ${subfolderFilter === sf ? 'active' : ''}`}
                    onClick={() => setSubfolderFilter(sf)}
                    title={sf}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sf}</span>
                    <span>{cnt}</span>
                  </button>
                ))}
              </>
            )}
          </aside>

          {/* Center Grid */}
          <div className="modelhub-main">
            {missingDeps.length > 0 && (
              <div className="card" style={{ padding: '10px 12px', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12.5, fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <AlertTriangle size={14} color="#f59e0b" />
                    当前工作流缺少 {missingDeps.length} 个模型（点击直达市场搜索下载）
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {missingDeps.map((d) => {
                    const links = buildModelSearchLinks(d.filename);
                    return (
                      <div
                        key={`${d.nodeId}-${d.filename}`}
                        style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}
                      >
                        <button
                          className="btn btn-sm"
                          onClick={() => {
                            const clean =
                              d.filename.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || d.filename;
                            setHubQuery(clean);
                            setHubCategory(d.category);
                            setHubSource('hf_mirror');
                            setActiveTab('market');
                            void runHubSearch({
                              source: 'hf_mirror',
                              query: clean,
                              category: d.category,
                              page: 1
                            });
                          }}
                        >
                          <Search size={11} /> 搜并下载 {d.filename}
                        </button>
                        {links.directUrl && (
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => void window.workbench.openExternal(links.directUrl!)}
                            title={links.directLabel}
                          >
                            <ExternalLink size={11} /> {links.isQuark ? '夸克网盘' : '直链'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="card" style={{ padding: '10px 12px', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
                  <Search
                    size={13}
                    style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }}
                  />
                  <input
                    className="input"
                    style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6 }}
                    placeholder="搜索模型文件名 / 路径 / 触发词 / 底座..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <select
                  className="select"
                  style={{ width: 120, paddingTop: 6, paddingBottom: 6 }}
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'size' | 'name' | 'mtime')}
                >
                  <option value="size">按体积排序</option>
                  <option value="name">按名称排序</option>
                  <option value="mtime">按最新修改</option>
                </select>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setRulesDraft(config?.baseModelRules ? [...config.baseModelRules] : []);
                    setNewRuleName('');
                    setNewRuleKeywords('');
                    setRulesModalOpen(true);
                  }}
                  title="设定本地模型/同名文件自动识别规则，按关键词归类到底模与工作流分区"
                >
                  <SlidersHorizontal size={12} /> 分类规则
                  {(config?.baseModelRules?.length || 0) > 0 && ` (${config?.baseModelRules?.length})`}
                </button>
                <span className="pill pill-slate tabular">共 {filteredLocal.length} 项</span>
              </div>

              <div className="modelhub-filter-row">
                {[
                  { id: 'all', label: '全部' },
                  { id: 'fav', label: '★ 仅看收藏' },
                  { id: 'cover', label: '有封面预览' },
                  { id: 'trigger', label: '有触发词' },
                  ...(sameNameFileCount > 0
                    ? [{ id: 'same_name', label: `同名文件 (${sameNameFileCount})` }]
                    : [])
                ].map((p) => (
                  <button
                    key={p.id}
                    className={`chip-btn ${localFilterPill === p.id ? 'active' : ''}`}
                    onClick={() => setLocalFilterPill(p.id as typeof localFilterPill)}
                  >
                    {p.label}
                  </button>
                ))}
                {activeTab === 'nsfw_vault' && (
                  <button
                    type="button"
                    className={`chip-btn ${vaultCoverMasked ? 'active' : ''}`}
                    style={{ marginLeft: 'auto' }}
                    onClick={() => setVaultCoverMasked((v) => !v)}
                    title="切换 R18 板块封面防社死遮罩（隐私模式开启时强制锁定）"
                  >
                    {vaultCoverMasked ? <EyeOff size={11} /> : <Eye size={11} />}{' '}
                    {vaultCoverMasked ? '封面已遮罩' : '封面直显'}
                  </button>
                )}
              </div>
              {activeTab === 'nsfw_vault' && (
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  提示：包含 <code>nsfw</code> / <code>r18</code> 路径关键词或你手动「移入 R18 板块」的底模与 LoRA 均集中在此，绝不改动 ComfyUI 实际磁盘路径。
                </div>
              )}
            </div>

            {filteredLocal.length === 0 ? (
              <div className="card" style={{ color: 'var(--text-secondary)' }}>
                {activeTab === 'nsfw_vault'
                  ? 'R18 私密板块暂无模型。可在「本地模型与 LoRA」选中任意模型后点击右侧「移入 R18 私密板块」，或将模型放入 nsfw/r18 子目录后刷新。'
                  : scanResult?.roots.some((r) => r.exists)
                    ? '当前筛选条件下没有匹配的本地模型，可点上方「在线模型市场」直接检索下载。'
                    : '未探测到模型目录，请先前往「设置」页核对 ComfyUI 路径或共享模型目录。'}
              </div>
            ) : viewMode === 'compact' ? (
              <div className="modelhub-compact-grid">
                {filteredLocal.map((m) => {
                  const isFav = favoritesSet.has(m.id);
                  const isSel = selectedLocal?.id === m.id;
                  return (
                    <div
                      key={m.id}
                      className={`modelhub-card-compact ${isSel ? 'active' : ''}`}
                      onClick={() => setSelectedLocal(m)}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="modelhub-title-ellipsis" title={m.name}>{m.name}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>
                          {m.baseModel} · {formatBytes(m.sizeBytes)}
                        </div>
                      </div>
                      <button
                        className="btn-icon-star"
                        onClick={(e) => {
                          e.stopPropagation();
                          void toggleFavorite(m.id);
                        }}
                        title="收藏/取消收藏"
                      >
                        <Star size={13} fill={isFav ? '#f59e0b' : 'none'} color={isFav ? '#f59e0b' : 'currentColor'} />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="modelhub-grid">
                {filteredLocal.map((m) => {
                  const isFav = favoritesSet.has(m.id);
                  const isSel = selectedLocal?.id === m.id;
                  const maskModeResolved =
                    privacyCfg?.maskMode === 'mosaic' ? 'mosaic' : 'veil';
                  const shouldMaskCover =
                    bossKeyActive ||
                    (privacyCfg?.maskMode && privacyCfg.maskMode !== 'off') ||
                    (activeTab === 'nsfw_vault' && vaultCoverMasked);
                  return (
                    <div
                      key={m.id}
                      className={`modelhub-card ${isSel ? 'active' : ''}`}
                      onClick={() => setSelectedLocal(m)}
                    >
                      <div className="modelhub-card-media">
                        {m.previewPath ? (
                          <PrivacyMedia
                            src={toMediaUrl(m.previewPath)}
                            alt={m.name}
                            fit="cover"
                            mediaLoading="lazy"
                            masked={Boolean(shouldMaskCover)}
                            mode={maskModeResolved}
                            forceLocked={bossKeyActive}
                            badgeText={activeTab === 'nsfw_vault' ? 'R18 封面已遮罩' : '已遮罩'}
                          />
                        ) : (
                          <div className="modelhub-placeholder">
                            <Box size={28} color="#8b5cf6" />
                            <span>{m.folderName}</span>
                          </div>
                        )}
                        <span className="pill pill-slate modelhub-badge-tl">{m.baseModel || m.folderName}</span>
                        <button
                          className="modelhub-star-tr"
                          onClick={(e) => {
                            e.stopPropagation();
                            void toggleFavorite(m.id);
                          }}
                          title="收藏/取消收藏"
                        >
                          <Star size={13} fill={isFav ? '#f59e0b' : 'none'} color={isFav ? '#f59e0b' : '#ffffff'} />
                        </button>
                      </div>
                      <div className="modelhub-card-body">
                        <div className="modelhub-title-ellipsis" title={m.name}>{m.name}</div>
                        <div className="modelhub-sub-row">
                          <span>{m.subfolder || m.rootLabel}</span>
                          <span className="tabular">{formatBytes(m.sizeBytes)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Inspector */}
          <aside className="modelhub-inspector">
            {selectedLocal ? (
              <>
                <div className="modelhub-inspector-cover">
                  {selectedLocal.previewPath ? (
                    <PrivacyMedia
                      src={toMediaUrl(selectedLocal.previewPath)}
                      alt={selectedLocal.name}
                      fit="cover"
                      masked={Boolean(
                        bossKeyActive ||
                          (privacyCfg?.maskMode && privacyCfg.maskMode !== 'off') ||
                          (activeTab === 'nsfw_vault' && vaultCoverMasked)
                      )}
                      mode={privacyCfg?.maskMode === 'mosaic' ? 'mosaic' : 'veil'}
                      forceLocked={bossKeyActive}
                      badgeText={activeTab === 'nsfw_vault' ? 'R18 封面已遮罩' : '已遮罩'}
                    />
                  ) : (
                    <div className="modelhub-placeholder">
                      <Box size={34} color="#8b5cf6" />
                      <span>暂无封面图</span>
                    </div>
                  )}
                </div>

                <div style={{ fontWeight: 800, fontSize: 13.5, wordBreak: 'break-all' }}>{selectedLocal.name}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span className="pill pill-violet">{selectedLocal.baseModel || '未分类'}</span>
                  {selectedLocal.matchedRuleName && (
                    <span className="pill pill-emerald">规则：{selectedLocal.matchedRuleName}</span>
                  )}
                  {(selectedLocal.sameNameCount || 1) > 1 && (
                    <span className="pill pill-amber">同名副本 {selectedLocal.sameNameCount} 处</span>
                  )}
                  <span className="pill pill-slate">{selectedLocal.folderName}</span>
                  <span className="pill pill-slate tabular">{formatBytes(selectedLocal.sizeBytes)}</span>
                </div>

                <div style={{ fontSize: 11, color: 'var(--text-tertiary)', wordBreak: 'break-all' }}>
                  <HardDrive size={10} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                  {selectedLocal.fullPath}
                </div>

                {(selectedLocal.sameNamePaths?.length || 0) > 1 && (
                  <div className="card-soft" style={{ padding: 8, gap: 4 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-primary)' }}>
                      检测到同名文件分布（{selectedLocal.sameNamePaths!.length} 处）
                    </div>
                    {selectedLocal.sameNamePaths!.map((p) => (
                      <div
                        key={p}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                          fontSize: 10.5,
                          color: 'var(--text-secondary)',
                          wordBreak: 'break-all'
                        }}
                      >
                        <span style={{ flex: 1 }}>{p}</span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '2px 6px', fontSize: 10 }}
                          onClick={() => void window.workbench.revealModelFile(p)}
                        >
                          定位
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800 }}>触发词 (Trigger Words)</div>
                  {selectedLocal.triggerWords && selectedLocal.triggerWords.length > 0 ? (
                    <>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {selectedLocal.triggerWords.map((tw) => (
                          <button
                            key={tw}
                            className="chip-btn"
                            onClick={() => {
                              void navigator.clipboard.writeText(tw);
                              onNotify(`已复制触发词: ${tw}`);
                            }}
                          >
                            {tw}
                          </button>
                        ))}
                      </div>
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          onApplyPromptToStudio({
                            positive: selectedLocal.triggerWords!.join(', '),
                            mode: 'append'
                          });
                          onNotify('已把模型触发词追加到生图提示词');
                        }}
                      >
                        <Sparkles size={12} /> 一键填入创作提示词
                      </button>
                    </>
                  ) : (
                    <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                      本地暂无触发词元数据，可点击下方按钮按文件 SHA256 联网自动匹配封面与触发词。
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 'auto' }}>
                  {(() => {
                    const inVault = isModelInNsfwVault(selectedLocal, privacyCfg);
                    return (
                      <button
                        type="button"
                        className={`btn btn-sm ${inVault ? '' : 'btn-danger'}`}
                        onClick={() => handleToggleItemNsfwVault(selectedLocal, !inVault)}
                        title="仅在工作台做逻辑归类，绝不移动 ComfyUI 实际磁盘文件"
                      >
                        {inVault ? <ShieldAlert size={12} /> : <Lock size={12} />}
                        {inVault ? '移出 R18 私密板块' : '移入 R18 私密板块'}
                      </button>
                    );
                  })()}
                  <button
                    className="btn btn-sm"
                    disabled={enrichingPath === selectedLocal.fullPath}
                    onClick={() => void handleEnrichHash(selectedLocal)}
                  >
                    <Search size={12} />
                    {enrichingPath === selectedLocal.fullPath ? '哈希匹配中...' : '按 SHA256 补全封面与触发词'}
                  </button>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="btn btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => void window.workbench.revealModelFile(selectedLocal.fullPath)}
                    >
                      <FolderOpen size={12} /> 定位文件
                    </button>
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        void navigator.clipboard.writeText(selectedLocal.relativePath);
                        onNotify(`已复制相对路径: ${selectedLocal.relativePath}`);
                      }}
                    >
                      <Copy size={12} />
                    </button>
                  </div>
                  {selectedLocal.sourceUrl && (
                    <button
                      className="btn btn-sm"
                      onClick={() => void window.workbench.openExternal(selectedLocal.sourceUrl!)}
                    >
                      <ExternalLink size={12} /> 打开原始发布页
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div style={{ color: 'var(--text-tertiary)', fontSize: 12 }}>点击左侧或中间的模型卡片查看详情</div>
            )}
          </aside>
        </div>
      )}

      {/* TAB 2: OFFLINE CIVITAI CATALOG (BUILT-IN + ONLINE SYNC CACHE) */}
      {activeTab === 'catalog' && (
        <div className="modelhub-shell">
          <aside className="modelhub-sidebar">
            <div className="modelhub-side-title">任务大类</div>
            {[
              { id: 'all' as const, label: '全部收录', count: catalogMeta?.totalMerged || 0 },
              { id: 'image' as const, label: '生图类 (K2/MOSS/Anima)', count: catalogMeta?.imageCount || 0 },
              { id: 'video' as const, label: '视频类 (H3/Wan/LTX)', count: catalogMeta?.videoCount || 0 }
            ].map((m) => (
              <button
                key={m.id}
                className={`modelhub-side-item ${catMedia === m.id ? 'active' : ''}`}
                onClick={() => {
                  setCatMedia(m.id);
                  void runCatalogQuery({ mediaType: m.id, page: 1 });
                }}
              >
                <span>{m.label}</span>
                <span className="pill pill-slate" style={{ padding: '1px 6px', fontSize: 10 }}>
                  {m.count.toLocaleString()}
                </span>
              </button>
            ))}

            <div className="modelhub-side-title">按底模家族</div>
            {[
              { id: 'all', label: '全部家族' },
              { id: 'K2', label: `K2 · Krea 2 (${(catalogMeta?.familyCounts?.K2 || 0).toLocaleString()})` },
              { id: 'MOSS', label: `MOSS (${(catalogMeta?.familyCounts?.MOSS || 0).toLocaleString()})` },
              { id: 'Anima', label: `Anima (${(catalogMeta?.familyCounts?.Anima || 0).toLocaleString()})` },
              { id: 'Anima 2.9B', label: `Anima 2.9B (${catalogMeta?.familyCounts?.['Anima 2.9B'] || 0})` },
              { id: 'MiniMax H3', label: `MiniMax H3 视频 (${catalogMeta?.familyCounts?.['MiniMax H3'] || 0})` },
              { id: 'MiniMax H3 Image', label: `MiniMax H3 Image (${catalogMeta?.familyCounts?.['MiniMax H3 Image'] || 0})` }
            ].map((f) => (
              <button
                key={f.id}
                className={`modelhub-side-item ${catFamily === f.id && !catOnlyCached ? 'active' : ''}`}
                onClick={() => {
                  setCatFamily(f.id);
                  setCatOnlyCached(false);
                  void runCatalogQuery({ family: f.id, onlyCachedOnline: false, page: 1 });
                }}
              >
                <span>{f.label}</span>
              </button>
            ))}
            <button
              className={`modelhub-side-item ${catOnlyCached ? 'active' : ''}`}
              onClick={() => {
                const next = !catOnlyCached;
                setCatOnlyCached(next);
                void runCatalogQuery({ onlyCachedOnline: next, page: 1 });
              }}
            >
              <span>仅看在线缓存更新</span>
              <span className="pill pill-emerald" style={{ padding: '1px 6px', fontSize: 10 }}>
                {catalogMeta?.totalCachedOnline || 0}
              </span>
            </button>

            <div className="modelhub-side-title">按资源类型</div>
            {[
              { id: 'all', label: '全部类型' },
              { id: 'LoRA', label: 'LoRA' },
              { id: '工作流', label: '工作流' },
              { id: '底模', label: '底模' }
            ].map((t) => (
              <button
                key={t.id}
                className={`modelhub-side-item ${catItemType === t.id ? 'active' : ''}`}
                onClick={() => {
                  setCatItemType(t.id);
                  void runCatalogQuery({ itemType: t.id, page: 1 });
                }}
              >
                <span>{t.label}</span>
              </button>
            ))}
          </aside>

          <div className="modelhub-main" ref={catalogList}>
            <div
              className="card"
              style={{
                padding: '9px 12px',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 12.5 }}>内置 Civitai 本地收录清单</strong>
                <span className="pill pill-amber">来源：{catalogMeta?.author || '小翼'}</span>
                <span className="pill pill-cyan">
                  内置基准：{catalogMeta?.builtinUpdatedAt || '2026-12-06'}
                </span>
                <span className="pill pill-emerald">
                  实时缓存 +{catalogMeta?.totalCachedOnline || 0}
                  {catalogMeta?.lastOnlineSyncAt ? ` (${catalogMeta.lastOnlineSyncAt})` : ''}
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                  离线检索不占网络；在「在线模型市场」搜索 Civitai 会自动沉淀进此缓存
                </span>
              </div>
              {catalogPager(true)}
              <div style={{ display: 'flex', gap: 6 }}>
                {(catalogMeta?.totalCachedOnline || 0) > 0 && (
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      void window.workbench.clearCivitaiOnlineCache().then((nextMeta) => {
                        setCatalogMeta(nextMeta);
                        void runCatalogQuery({ page: 1 });
                        onNotify('已清空在线同步缓存，保留内置基准清单');
                      });
                    }}
                    title="清空在线市场同步缓存"
                  >
                    <Trash2 size={11} /> 清缓存
                  </button>
                )}
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setHubSource('civitai_green');
                    setHubQuery(catQuery);
                    setActiveTab('market');
                    void runHubSearch({ source: 'civitai_green', query: catQuery, page: 1 });
                  }}
                >
                  <Globe size={12} /> 联网搜最新 Civitai
                </button>
              </div>
            </div>

            <div className="card" style={{ padding: '10px 12px', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  className="input"
                  style={{ flex: 1, minWidth: 200, paddingTop: 6, paddingBottom: 6 }}
                  placeholder="离线检索：中文名 / 英文名 / 作者 / 底模 / Civitai 模型 ID..."
                  value={catQuery}
                  onChange={(e) => setCatQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void runCatalogQuery({ query: catQuery, page: 1 });
                  }}
                />
                <button
                  className="btn btn-primary btn-sm"
                  disabled={catLoading}
                  onClick={() => void runCatalogQuery({ query: catQuery, page: 1 })}
                >
                  <Search size={12} /> 检索 ({catTotal.toLocaleString()})
                </button>
                <select
                  className="select"
                  style={{ width: 126, paddingTop: 6, paddingBottom: 6 }}
                  value={catSort}
                  onChange={(e) => {
                    const s = e.target.value as 'downloads' | 'likes' | 'newest' | 'cached_first';
                    setCatSort(s);
                    void runCatalogQuery({ sort: s, page: 1 });
                  }}
                >
                  <option value="downloads">最多下载</option>
                  <option value="likes">最多点赞</option>
                  <option value="newest">最新发布</option>
                  <option value="cached_first">在线缓存优先</option>
                </select>
                <label style={{ fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <input
                    type="checkbox"
                    checked={catIncludeNsfw}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setCatIncludeNsfw(next);
                      setHubIncludeNsfw(next);
                      void persistAllowCivitaiNsfw(next);
                      void runCatalogQuery({ includeNsfw: next, page: 1 });
                    }}
                  />
                  含 NSFW
                </label>
                {catIncludeNsfw && (
                  <label style={{ fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <input
                      type="checkbox"
                      checked={catMaskNsfw}
                      onChange={(e) => setCatMaskNsfw(e.target.checked)}
                    />
                    遮罩成人封面
                  </label>
                )}
              </div>

              {catAvailableTags.length > 0 && (
                <div className="catalog-cat-row">
                  <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>标签：</span>
                  {catAvailableTags.slice(0, 12).map((tag) => {
                    const active = catSelectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        className={`chip-btn ${active ? 'active' : ''}`}
                        onClick={() => {
                          const next = active
                            ? catSelectedTags.filter((x) => x !== tag)
                            : [...catSelectedTags, tag];
                          setCatSelectedTags(next);
                          void runCatalogQuery({ categories: next, page: 1 });
                        }}
                      >
                        {tag}
                      </button>
                    );
                  })}
                  {catSelectedTags.length >= 2 && (
                    <button
                      className="chip-btn"
                      onClick={() => {
                        const nextMode = catMatchMode === 'and' ? 'or' : 'and';
                        setCatMatchMode(nextMode);
                        void runCatalogQuery({ catMatchMode: nextMode, page: 1 });
                      }}
                    >
                      匹配：{catMatchMode === 'and' ? '同时具备' : '任一即可'}
                    </button>
                  )}
                  {catSelectedTags.length > 0 && (
                    <button
                      className="chip-btn"
                      onClick={() => {
                        setCatSelectedTags([]);
                        void runCatalogQuery({ categories: [], page: 1 });
                      }}
                    >
                      清空标签
                    </button>
                  )}
                </div>
              )}
            </div>

            {catLoading ? (
              <div className="card" style={{ color: 'var(--text-secondary)' }}>
                正在过滤本地收录索引...
              </div>
            ) : catItems.length === 0 ? (
              <div className="card" style={{ color: 'var(--text-secondary)' }}>
                当前筛选下暂无条目，可清空筛选或点击右上角「联网搜最新 Civitai」。
              </div>
            ) : (
              <>
                <div className="modelhub-grid">
                  {catItems.map((item) => {
                    const isSel = selectedCatalogItem?.id === item.id;
                    const masked = (item.isNsfw && catMaskNsfw) || bossKeyActive;
                    return (
                      <div
                        key={item.id}
                        className={`modelhub-card ${isSel ? 'active' : ''}`}
                        onClick={() => setSelectedCatalogItem(item)}
                      >
                        <div className="modelhub-card-media">
                          {item.previewUrl ? (
                            item.isVideoPreview || /\.(mp4|webm)(\?|$)/i.test(item.previewUrl) ? (
                              <video
                                src={toHubImageUrl(item.previewUrl)}
                                muted
                                loop
                                playsInline
                                preload="metadata"
                                onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})}
                                onMouseLeave={(e) => {
                                  e.currentTarget.pause();
                                  e.currentTarget.currentTime = 0;
                                }}
                              />
                            ) : (
                              <img
                                src={toHubImageUrl(item.previewUrl)}
                                alt={item.zhName || item.name}
                                loading="lazy"
                              />
                            )
                          ) : (
                            <div className="modelhub-placeholder">
                              {item.mediaKind === 'video' ? (
                                <Film size={24} color="#8b5cf6" />
                              ) : (
                                <ImageIcon size={24} color="#ec4899" />
                              )}
                              <span>{item.type}</span>
                            </div>
                          )}
                          {masked && (
                            <div className="modelhub-nsfw-veil">
                              <span>NSFW 已遮罩</span>
                              <span style={{ fontSize: 10, opacity: 0.8 }}>取消勾选「遮罩成人封面」查看</span>
                            </div>
                          )}
                          <span className="pill pill-slate modelhub-badge-tl">
                            {item.versionGroup || item.families[0] || item.type}
                          </span>
                          <span
                            className={`pill ${item.mediaKind === 'video' ? 'pill-cyan' : 'pill-violet'} modelhub-badge-tr-pill`}
                          >
                            {item.mediaKind === 'video' ? '视频' : item.mediaKind === 'both' ? '图/视频' : '生图'}
                          </span>
                          {item.cachedFromOnline && (
                            <span className="pill pill-emerald modelhub-badge-bl">在线缓存</span>
                          )}
                        </div>
                        <div className="modelhub-card-body">
                          <div className="modelhub-title-ellipsis" title={item.zhName || item.name}>
                            {item.zhName || item.name}
                          </div>
                          {item.zhName && (
                            <div
                              style={{
                                fontSize: 10.5,
                                color: 'var(--text-tertiary)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap'
                              }}
                              title={item.name}
                            >
                              {item.name}
                            </div>
                          )}
                          <div className="modelhub-sub-row">
                            <span>{item.author}</span>
                            <span className="tabular">{item.downloads.toLocaleString()} 下载</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {catalogPager(false)}
              </>
            )}
          </div>

          <aside className="modelhub-inspector">
            {selectedCatalogItem ? (
              <>
                <div className="modelhub-inspector-cover" style={{ position: 'relative' }}>
                  {selectedCatalogItem.fullPreviewUrl || selectedCatalogItem.previewUrl ? (
                    selectedCatalogItem.isVideoPreview ||
                    /\.(mp4|webm)(\?|$)/i.test(
                      selectedCatalogItem.fullPreviewUrl || selectedCatalogItem.previewUrl
                    ) ? (
                      <video
                        src={toHubImageUrl(
                          selectedCatalogItem.fullPreviewUrl || selectedCatalogItem.previewUrl
                        )}
                        controls
                        muted
                        loop
                        playsInline
                      />
                    ) : (
                      <img
                        src={toHubImageUrl(
                          selectedCatalogItem.fullPreviewUrl || selectedCatalogItem.previewUrl
                        )}
                        alt={selectedCatalogItem.zhName || selectedCatalogItem.name}
                      />
                    )
                  ) : (
                    <div className="modelhub-placeholder">
                      <BookOpen size={34} color="#8b5cf6" />
                      <span>{selectedCatalogItem.type}</span>
                    </div>
                  )}
                  {((selectedCatalogItem.isNsfw && catMaskNsfw) || bossKeyActive) && (
                    <div className="modelhub-nsfw-veil">
                      {bossKeyActive ? '隐私模式已锁定' : 'NSFW 已遮罩'}
                    </div>
                  )}
                </div>

                <div style={{ fontWeight: 800, fontSize: 13.5 }}>
                  {selectedCatalogItem.zhName || selectedCatalogItem.name}
                </div>
                {selectedCatalogItem.zhName && (
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                    {selectedCatalogItem.name}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  <span className="pill pill-cyan">{selectedCatalogItem.type}</span>
                  <span className="pill pill-violet">
                    {selectedCatalogItem.versionGroup || selectedCatalogItem.families.join(' / ')}
                  </span>
                  {selectedCatalogItem.date && (
                    <span className="pill pill-slate">{selectedCatalogItem.date}</span>
                  )}
                  {selectedCatalogItem.isNsfw && <span className="pill pill-danger">NSFW</span>}
                  {selectedCatalogItem.cachedFromOnline && (
                    <span className="pill pill-emerald">在线实时更新</span>
                  )}
                </div>

                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  作者：<strong>{selectedCatalogItem.author}</strong> ·{' '}
                  {selectedCatalogItem.downloads.toLocaleString()} 下载 · ♥{' '}
                  {selectedCatalogItem.likes.toLocaleString()}
                  <br />
                  适配底模：{selectedCatalogItem.baseModels.join(', ') || '-'}
                  <br />
                  收录来源：{catalogMeta?.author || '小翼'}（{selectedCatalogItem.cachedAt ? `在线缓存于 ${selectedCatalogItem.cachedAt}` : `内置清单 ${catalogMeta?.builtinUpdatedAt || '2026-12-06'}`}）
                </div>

                {selectedCatalogItem.triggerWords && selectedCatalogItem.triggerWords.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 800 }}>已缓存触发词</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {selectedCatalogItem.triggerWords.map((tw) => (
                        <button
                          key={tw}
                          className="chip-btn"
                          onClick={() => {
                            void navigator.clipboard.writeText(tw);
                            onNotify(`已复制触发词: ${tw}`);
                          }}
                        >
                          {tw}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <button
                    className="btn btn-sm"
                    disabled={catResolvingFiles}
                    onClick={() => void handleResolveCatalogFiles()}
                  >
                    <RefreshCw size={12} />{' '}
                    {catResolvingFiles ? '正在联网解析...' : '联网解析下载文件（按需请求）'}
                  </button>

                  {catResolvedFiles.length > 0 && (
                    <>
                      <select
                        className="select"
                        value={catSelectedFileId}
                        onChange={(e) => setCatSelectedFileId(e.target.value)}
                      >
                        {catResolvedFiles.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name} ({formatBytes(f.sizeBytes)})
                          </option>
                        ))}
                      </select>
                      <select
                        className="select"
                        value={catDlCategory}
                        onChange={(e) => setCatDlCategory(e.target.value as ModelCategory)}
                      >
                        {CATEGORY_TABS.filter((c) => c.id !== 'all').map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <input
                        className="input"
                        placeholder="可选子目录（留空则自动归位）"
                        value={catDlSubfolder}
                        onChange={(e) => setCatDlSubfolder(e.target.value)}
                      />
                      {catResolvedDestDir && (
                        <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)', wordBreak: 'break-all' }}>
                          将存至：{catResolvedDestDir}
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 'auto' }}>
                  {catResolvedFiles.length > 0 && (
                    <button
                      className="btn btn-primary"
                      onClick={() => void handleDownloadFromCatalog()}
                    >
                      <Download size={13} /> 一键下载并自动入库
                    </button>
                  )}
                  <button
                    className="btn btn-sm"
                    onClick={() => void window.workbench.openExternal(selectedCatalogItem.sourceUrl)}
                  >
                    <ExternalLink size={12} /> 浏览器打开 Civitai 原页
                  </button>
                </div>
              </>
            ) : (
              <div style={{ color: 'var(--text-tertiary)', fontSize: 12 }}>
                点击任意模型卡片查看详情与按需解析下载
              </div>
            )}
          </aside>
        </div>
      )}

      {/* TAB 3: ONLINE 6-HUB MARKET */}
      {activeTab === 'market' && (
        <div className="modelhub-shell">
          <aside className="modelhub-sidebar">
            <div className="modelhub-side-title">模型源站点 (全内置)</div>
            {HUB_SOURCES.map((s) => (
              <button
                key={s.id}
                className={`modelhub-side-item ${hubSource === s.id ? 'active' : ''}`}
                onClick={() => {
                  setHubSource(s.id);
                  setHubPage(1);
                  void runHubSearch({ source: s.id, page: 1 });
                }}
              >
                <span>{s.label}</span>
                <span className={`pill ${s.badgeClass}`} style={{ padding: '1px 6px', fontSize: 9.5 }}>
                  {s.badge}
                </span>
              </button>
            ))}

            <div className="modelhub-side-title">按模型类型</div>
            {CATEGORY_TABS.slice(0, 7).map((t) => (
              <button
                key={t.id}
                className={`modelhub-side-item ${hubCategory === t.id ? 'active' : ''}`}
                onClick={() => {
                  setHubCategory(t.id);
                  setHubPage(1);
                  void runHubSearch({ category: t.id, page: 1 });
                }}
              >
                <span>{t.label}</span>
              </button>
            ))}

            <div className="modelhub-side-title">按底座筛选</div>
            {BASE_MODEL_FILTERS.map((bm) => (
              <button
                key={bm}
                className={`modelhub-side-item ${hubBase === bm ? 'active' : ''}`}
                onClick={() => {
                  setHubBase(bm);
                  setHubPage(1);
                  void runHubSearch({ baseModel: bm, page: 1 });
                }}
              >
                <span>{bm === 'all' ? '全部底座' : bm}</span>
              </button>
            ))}
          </aside>

          <div className="modelhub-main">
            {/* Proxy notice bar */}
            <div className="card" style={{ padding: '8px 12px', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>{currentSourceMeta.label}：</strong>
                {currentSourceMeta.needDesc}
              </div>
              <button className="btn btn-sm" onClick={() => setActiveTab('proxy')}>
                <Wifi size={12} /> 配置代理 / 测速
              </button>
            </div>

            {/* Search bar */}
            <div className="card" style={{ padding: '10px 12px', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  className="input"
                  style={{ flex: 1, minWidth: 200, paddingTop: 6, paddingBottom: 6 }}
                  placeholder={`在 ${currentSourceMeta.label} 搜索模型、LoRA 或关键词（如 flux, moss, anime）...`}
                  value={hubQuery}
                  onChange={(e) => setHubQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setHubPage(1);
                      void runHubSearch({ page: 1 });
                    }
                  }}
                />
                <button
                  className="btn btn-primary btn-sm"
                  disabled={hubLoading}
                  onClick={() => {
                    setHubPage(1);
                    void runHubSearch({ page: 1 });
                  }}
                >
                  <Search size={12} /> {hubLoading ? '搜索中...' : '搜索'}
                </button>
                <select
                  className="select"
                  style={{ width: 112, paddingTop: 6, paddingBottom: 6 }}
                  value={hubSort}
                  onChange={(e) => {
                    const s = e.target.value as 'hot' | 'downloads' | 'newest';
                    setHubSort(s);
                    setHubPage(1);
                    void runHubSearch({ sort: s, page: 1 });
                  }}
                >
                  <option value="hot">最热推荐</option>
                  <option value="downloads">最多下载</option>
                  <option value="newest">最新发布</option>
                </select>
                {hubSource === 'civitai_red' && (
                  <label style={{ fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <input
                      type="checkbox"
                      checked={hubIncludeNsfw}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setHubIncludeNsfw(next);
                        setCatIncludeNsfw(next);
                        void persistAllowCivitaiNsfw(next);
                        void runHubSearch({ page: 1 });
                      }}
                    />
                    显示 NSFW
                  </label>
                )}
              </div>
            </div>

            {!hubLoading && !hubItems.length && hubJump}
            {hubError && (
              <div className="card" style={{ borderColor: '#f43f5e', color: '#be123c', fontSize: 12 }}>
                请求失败：{hubError}（若为海外站点，请点右上角或「代理节点与下载队列」检查 Clash / v2rayN 代理端口）
              </div>
            )}

            {hubLoading ? (
              <div className="card" style={{ color: 'var(--text-secondary)' }}>正在从 {currentSourceMeta.label} 拉取模型列表...</div>
            ) : hubItems.length === 0 ? (
              <div className="card" style={{ color: 'var(--text-secondary)' }}>暂无匹配结果，可更换关键词或切换其他模型站点。</div>
            ) : (
              <>
                <div className="modelhub-grid">
                  {hubItems.map((card) => {
                    const isSel = selectedHubCard?.id === card.id;
                    const isFav = favoritesSet.has(card.id);
                    return (
                      <div
                        key={card.id}
                        className={`modelhub-card ${isSel ? 'active' : ''}`}
                        onClick={() => setSelectedHubCard(card)}
                      >
                        <div className="modelhub-card-media">
                          {card.previewUrl ? (
                            <img src={toHubImageUrl(card.previewUrl)} alt={card.name} loading="lazy" />
                          ) : (
                            <div className="modelhub-placeholder">
                              <Globe size={26} color="#8b5cf6" />
                              <span>{card.source}</span>
                            </div>
                          )}
                          <span className="pill pill-slate modelhub-badge-tl">
                            {card.baseModel || card.category}
                          </span>
                          <button
                            className="modelhub-star-tr"
                            onClick={(e) => {
                              e.stopPropagation();
                              void toggleFavorite(card.id);
                            }}
                          >
                            <Star size={13} fill={isFav ? '#f59e0b' : 'none'} color={isFav ? '#f59e0b' : '#ffffff'} />
                          </button>
                        </div>
                        <div className="modelhub-card-body">
                          <div className="modelhub-title-ellipsis" title={card.name}>{card.name}</div>
                          <div className="modelhub-sub-row">
                            <span>{card.author}</span>
                            <span className="tabular">
                              {typeof card.downloads === 'number'
                                ? `${card.downloads.toLocaleString()} 下载`
                                : typeof card.likes === 'number'
                                  ? `★ ${card.likes}`
                                  : ''}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="compact-actions" style={{ justifyContent: 'center', padding: '6px 0' }}>
                  <button
                    className="btn btn-sm"
                    disabled={hubPage <= 1 || hubLoading}
                    onClick={() => {
                      const p = Math.max(1, hubPage - 1);
                      setHubPage(p);
                      void runHubSearch({ page: p });
                    }}
                  >
                    上一页
                  </button>
                  <span className="pill pill-slate tabular">第 {hubPage} 页</span>
                  {hubJump}
                  <button
                    className="btn btn-sm"
                    disabled={!hubHasMore || hubLoading}
                    onClick={() => {
                      const p = hubPage + 1;
                      setHubPage(p);
                      void runHubSearch({ page: p });
                    }}
                  >
                    下一页
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Right Inspector & Auto-Routing Downloader */}
          <aside className="modelhub-inspector">
            {selectedHubCard ? (
              <>
                <div className="modelhub-inspector-cover">
                  {selectedHubCard.previewUrl ? (
                    <img src={toHubImageUrl(selectedHubCard.previewUrl)} alt={selectedHubCard.name} />
                  ) : (
                    <div className="modelhub-placeholder">
                      <Globe size={34} color="#8b5cf6" />
                      <span>{selectedHubCard.source}</span>
                    </div>
                  )}
                </div>

                <div style={{ fontWeight: 800, fontSize: 13.5 }}>{selectedHubCard.name}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {selectedHubCard.baseModel && <span className="pill pill-violet">{selectedHubCard.baseModel}</span>}
                  {selectedHubCard.license && <span className="pill pill-slate">{selectedHubCard.license}</span>}
                </div>

                {selectedHubCard.description && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    {selectedHubCard.description}
                  </div>
                )}

                {selectedHubCard.triggerWords.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 800 }}>触发词</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {selectedHubCard.triggerWords.map((tw) => (
                        <button
                          key={tw}
                          className="chip-btn"
                          onClick={() => {
                            void navigator.clipboard.writeText(tw);
                            onNotify(`已复制触发词: ${tw}`);
                          }}
                        >
                          {tw}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800 }}>选择下载文件</div>
                  {resolvingFiles ? (
                    <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>正在解析仓库文件列表...</div>
                  ) : resolvedFiles.length === 0 ? (
                    <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>
                      暂未探测到权重直链（请点击下方打开原始发布页）。
                    </div>
                  ) : (
                    <select
                      className="select"
                      value={selectedFileId}
                      onChange={(e) => setSelectedFileId(e.target.value)}
                    >
                      {resolvedFiles.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} ({formatBytes(f.sizeBytes)})
                        </option>
                      ))}
                    </select>
                  )}

                  <div style={{ fontSize: 11.5, fontWeight: 800, marginTop: 4 }}>自动归类目标目录</div>
                  <select
                    className="select"
                    value={dlCategory}
                    onChange={(e) => setDlCategory(e.target.value as ModelCategory)}
                  >
                    {CATEGORY_TABS.filter((c) => c.id !== 'all').map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    className="input"
                    placeholder="可选子目录（留空则自动归位）"
                    value={dlSubfolder}
                    onChange={(e) => setDlSubfolder(e.target.value)}
                  />
                  {resolvedDestDir && (
                    <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)', wordBreak: 'break-all' }}>
                      将自动存至：{resolvedDestDir}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 'auto' }}>
                  <button
                    className="btn btn-primary"
                    disabled={resolvingFiles || resolvedFiles.length === 0}
                    onClick={() => void handleStartDownload()}
                  >
                    <Download size={13} /> 一键下载并自动入库
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => void window.workbench.openExternal(selectedHubCard.sourceUrl)}
                  >
                    <ExternalLink size={12} /> 浏览器打开原始页（遵守作者协议）
                  </button>
                </div>
              </>
            ) : (
              <div style={{ color: 'var(--text-tertiary)', fontSize: 12 }}>点击任意卡片预览文件与自动入库路径</div>
            )}
          </aside>
        </div>
      )}

      {/* TAB 3: PROXY NODES, BYOK KEYS & DOWNLOAD QUEUE */}
      {activeTab === 'proxy' && (
        <div className="pane-scroll">
          <div className="card">
            <div className="card-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Wifi size={15} color="#0ea5e9" /> 各大模型站点代理需求说明与实时连通测速
              </span>
              <button className="btn btn-primary btn-sm" disabled={testingConn} onClick={() => void handleTestConnectivity()}>
                <RefreshCw size={12} /> {testingConn ? '测速中...' : '一键检测全部站点'}
              </button>
            </div>
            <div className="modelhub-conn-grid">
              {HUB_SOURCES.map((s) => {
                const probe = connectivity.find((c) => c.source === s.id);
                return (
                  <div key={s.id} className="modelhub-conn-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: 12.5 }}>{s.label}</strong>
                      {probe ? (
                        <span className={`pill ${probe.ok ? 'pill-emerald' : 'pill-danger'}`}>
                          {probe.ok ? `✓ ${probe.latencyMs}ms` : '✕ 不可达'}
                        </span>
                      ) : (
                        <span className={`pill ${s.badgeClass}`}>{s.badge}</span>
                      )}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>{s.needDesc}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card">
            <div className="card-title">
              <span>代理节点快捷配置（仅作用于模型市场，不影响本机 ComfyUI 通信）</span>
              <button className="btn btn-primary btn-sm" onClick={() => void handleSaveHubCfg()}>
                保存配置
              </button>
            </div>

            <div className="chip-row">
              {[
                { id: 'system', label: '跟随系统代理' },
                { id: 'direct', label: '直连（不走代理）' },
                { id: 'custom', label: '自定义本地代理节点' }
              ].map((m) => (
                <button
                  key={m.id}
                  className={`chip-btn ${hubDraft.proxyMode === m.id ? 'active' : ''}`}
                  onClick={() => setHubDraft((d) => ({ ...d, proxyMode: m.id as ProxyMode }))}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {hubDraft.proxyMode === 'custom' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="chip-row">
                  <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>常用节点一键填入：</span>
                  {[
                    { label: 'Clash (7890)', url: 'http://127.0.0.1:7890' },
                    { label: 'Mihomo / Verge (7897)', url: 'http://127.0.0.1:7897' },
                    { label: 'v2rayN HTTP (10809)', url: 'http://127.0.0.1:10809' },
                    { label: 'v2rayN SOCKS5 (10808)', url: 'socks5://127.0.0.1:10808' }
                  ].map((p) => (
                    <button
                      key={p.url}
                      className="btn btn-sm"
                      onClick={() => setHubDraft((d) => ({ ...d, proxyUrl: p.url }))}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <input
                  className="input"
                  placeholder="http://127.0.0.1:7890 或 socks5://127.0.0.1:10808"
                  value={hubDraft.proxyUrl}
                  onChange={(e) => setHubDraft((d) => ({ ...d, proxyUrl: e.target.value }))}
                />
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
              <ToggleSwitch
                checked={hubDraft.bypassDomestic}
                onChange={(v) => setHubDraft((d) => ({ ...d, bypassDomestic: v }))}
                label="国内站点直连分流（魔搭 / HF 镜像绕过代理）"
              />
              <ToggleSwitch
                checked={hubDraft.preferHfMirror}
                onChange={(v) => setHubDraft((d) => ({ ...d, preferHfMirror: v }))}
                label="Hugging Face 下载优先走 HF 国内镜像"
              />
              <ToggleSwitch
                checked={hubDraft.organizeByBaseModel}
                onChange={(v) => setHubDraft((d) => ({ ...d, organizeByBaseModel: v }))}
                label="下载 LoRA 时按底座自动建子目录"
              />
              <ToggleSwitch
                checked={hubDraft.allowCivitaiNsfw}
                onChange={(v) => setHubDraft((d) => ({ ...d, allowCivitaiNsfw: v }))}
                label="允许 Civitai 主站切换显示 NSFW（默认关闭）"
              />
            </div>

            <div className="field" style={{ marginTop: 4 }}>
              <label>GitHub Release 加速前缀（可选，如 https://gh-proxy.com）</label>
              <input
                className="input"
                placeholder="留空则直连或走上方代理"
                value={hubDraft.githubMirrorPrefix}
                onChange={(e) => setHubDraft((d) => ({ ...d, githubMirrorPrefix: e.target.value }))}
              />
            </div>

            <SectionLabel title="个人 API 密钥（BYOK · 仅本地保存，用于下载门控模型）" />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
              <div className="field">
                <label>Hugging Face Token (HF_TOKEN)</label>
                <input
                  className="input"
                  type="password"
                  placeholder="hf_..."
                  value={hubDraft.hfToken}
                  onChange={(e) => setHubDraft((d) => ({ ...d, hfToken: e.target.value }))}
                />
              </div>
              <div className="field">
                <label>Civitai API Key</label>
                <input
                  className="input"
                  type="password"
                  placeholder="可选，用于受限权重下载"
                  value={hubDraft.civitaiApiKey}
                  onChange={(e) => setHubDraft((d) => ({ ...d, civitaiApiKey: e.target.value }))}
                />
              </div>
              <div className="field">
                <label>ModelScope 魔搭 Token（可选）</label>
                <input
                  className="input"
                  type="password"
                  placeholder="可选"
                  value={hubDraft.modelScopeToken}
                  onChange={(e) => setHubDraft((d) => ({ ...d, modelScopeToken: e.target.value }))}
                />
              </div>
              <div className="field">
                <label>GitHub Token（可选，提高 API 配额）</label>
                <input
                  className="input"
                  type="password"
                  placeholder="ghp_..."
                  value={hubDraft.githubToken}
                  onChange={(e) => setHubDraft((d) => ({ ...d, githubToken: e.target.value }))}
                />
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-title">
              <span>下载与自动入库队列 ({downloads.length})</span>
            </div>
            {downloads.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
                暂无下载任务，前往「在线模型市场」点一键下载即可自动归位到对应模型目录。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {downloads.map((t) => {
                  const pct =
                    t.totalBytes > 0 ? Math.min(100, Math.round((t.receivedBytes / t.totalBytes) * 100)) : 0;
                  return (
                    <div key={t.id} className="modelhub-conn-item">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 12.5 }}>{t.filename}</strong>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className={`pill ${t.status === 'completed' ? 'pill-emerald' : t.status === 'error' ? 'pill-danger' : 'pill-violet'}`}>
                            {t.status === 'downloading'
                              ? `${pct}% · ${formatBytes(t.speedBytesPerSec)}/s`
                              : t.status === 'completed'
                                ? '✓ 已入库'
                                : t.status === 'canceled'
                                  ? '已取消'
                                  : '失败'}
                          </span>
                          {t.status === 'downloading' && (
                            <button
                              className="btn btn-sm"
                              onClick={() => void window.workbench.hubCancelDownload(t.id)}
                            >
                              <X size={12} />
                            </button>
                          )}
                          {t.status === 'completed' && (
                            <button
                              className="btn btn-sm"
                              onClick={() => void window.workbench.revealModelFile(t.destPath)}
                            >
                              <FolderOpen size={12} /> 定位
                            </button>
                          )}
                        </div>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 4 }}>{t.destPath}</div>
                      {t.error && <div style={{ fontSize: 11, color: '#be123c', marginTop: 2 }}>{t.error}</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {rulesModalOpen && (
        <div className="recipe-modal-backdrop" onClick={() => setRulesModalOpen(false)}>
          <div className="recipe-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 14 }}>底模自动分类规则 & 同名模型检测</strong>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setRulesModalOpen(false)}
              >
                <X size={13} /> 关闭
              </button>
            </div>

            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              工作台扫描多盘目录（含同名/无后缀模型、同目录 <code>trigger word.txt</code> 与封面图）时，会优先匹配下方自定义规则，再结合内置底模识别器自动归类，并在创作区动态生成对应底模分区。
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
              <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>内置兼容底模:</span>
              {BUILTIN_BASE_MODEL_LABELS.slice(0, 14).map((bm) => (
                <span key={bm} className="pill pill-slate" style={{ fontSize: 10 }}>
                  {bm}
                </span>
              ))}
            </div>

            <div className="rules-modal-list">
              {rulesDraft.length === 0 ? (
                <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', padding: 10 }}>
                  暂无自定义规则。可在下方新增，例如目标底模填 <code>Anima</code>，关键词填{' '}
                  <code>anima, 辉夜姬, remielle</code>（支持用 <code>/正则/</code> 匹配）。
                </div>
              ) : (
                rulesDraft.map((rule, idx) => (
                  <div key={rule.id} className="rule-row">
                    <ToggleSwitch
                      checked={rule.enabled !== false}
                      label={rule.name}
                      onChange={(nextOn) =>
                        setRulesDraft((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, enabled: nextOn } : r))
                        )
                      }
                    />
                    <input
                      className="input"
                      style={{ width: 130, padding: '4px 8px', fontSize: 12 }}
                      value={rule.name}
                      placeholder="目标底模名"
                      onChange={(e) =>
                        setRulesDraft((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                        )
                      }
                    />
                    <input
                      className="input"
                      style={{ flex: 1, minWidth: 180, padding: '4px 8px', fontSize: 12 }}
                      value={rule.keywords.join(', ')}
                      placeholder="匹配关键词（英文逗号分隔）"
                      onChange={(e) =>
                        setRulesDraft((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? {
                                  ...r,
                                  keywords: e.target.value
                                    .split(/[,，\n]/)
                                    .map((k) => k.trim())
                                    .filter(Boolean)
                                }
                              : r
                          )
                        )
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setRulesDraft((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="card-soft" style={{ padding: 10, gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 700 }}>添加新分类规则</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  className="input"
                  style={{ width: 150, padding: '5px 9px' }}
                  list="models-rules-builtin-list"
                  placeholder="目标底模名 (如 Anima)"
                  value={newRuleName}
                  onChange={(e) => setNewRuleName(e.target.value)}
                />
                <datalist id="models-rules-builtin-list">
                  {BUILTIN_BASE_MODEL_LABELS.map((bm) => (
                    <option key={bm} value={bm} />
                  ))}
                </datalist>
                <input
                  className="input"
                  style={{ flex: 1, minWidth: 200, padding: '5px 9px' }}
                  placeholder="关键词，逗号分隔（如：anima, /kaguya/）"
                  value={newRuleKeywords}
                  onChange={(e) => setNewRuleKeywords(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!newRuleName.trim() || !newRuleKeywords.trim()}
                  onClick={() => {
                    const keywords = newRuleKeywords
                      .split(/[,，\n]/)
                      .map((k) => k.trim())
                      .filter(Boolean);
                    if (!newRuleName.trim() || keywords.length === 0) return;
                    setRulesDraft((prev) => [
                      ...prev,
                      {
                        id: `rule-${Date.now()}`,
                        name: newRuleName.trim(),
                        keywords,
                        enabled: true
                      }
                    ]);
                    setNewRuleName('');
                    setNewRuleKeywords('');
                  }}
                >
                  <Plus size={12} /> 添加
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setRulesModalOpen(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={async () => {
                  if (!config) return;
                  const saved = await window.workbench.saveConfig({
                    ...config,
                    baseModelRules: rulesDraft
                  });
                  onConfigSaved(saved);
                  setRulesModalOpen(false);
                  onNotify('已保存底模自动分类规则并重新扫描模型库');
                }}
              >
                保存并重新分类
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
