import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FolderOpen,
  Globe,
  Heart,
  Image as ImageIcon,
  Layers,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
  X
} from 'lucide-react';
import type {
  CommunityEntryKind,
  CustomRecipe,
  LoraRecipe,
  LoraRecipeItem,
  ModelScanResult,
  OnlineRecipeHallEntry,
  OnlineRecipeHallResult,
  PendingHallSubmission,
  PreparedCommunityWorkflow,
  PrivacyConfig,
  PrivateAddonState,
  UserPromptEntry,
  UserPromptKind,
  WorkflowCategory,
  WorkflowOverrides,
  WorkflowPreset
} from '../../shared/types';
import { PrivacyMedia } from './PrivacyMedia';
import { ToggleSwitch, toMediaUrl } from './ui';

interface Props {
  addon: PrivateAddonState | null;
  customRecipes: CustomRecipe[];
  recipeGroups: string[];
  userPresets: WorkflowPreset[];
  builtinPresets: WorkflowPreset[];
  modelScan: ModelScanResult | null;
  recipeHallRepo: string;
  recipeHallApiUrl: string;
  recipeHallToken: string;
  privacy?: PrivacyConfig;
  bossKeyActive: boolean;
  activePreset: WorkflowPreset | null;
  activeRawWorkflow: unknown;
  activeOverrides: WorkflowOverrides;
  pendingSubmitRecipe?: CustomRecipe | LoraRecipe | null;
  onClearPendingSubmitRecipe?: () => void;
  onApplyRecipeToStudio: (recipe: LoraRecipe) => void;
  onLoadWorkflowToStudio: (
    filePath: string,
    raw: unknown,
    targetTab?: 'create' | 'video'
  ) => void;
  onSaveUserPreset: (input: {
    name: string;
    category: WorkflowCategory;
    badge?: string;
    description?: string;
    baseModel?: string;
    rawWorkflow: unknown;
  }) => Promise<void> | void;
  onApplyPromptToStudio: (patch: {
    mode: 'replace' | 'append' | 'style';
    positive: string;
    negative?: string;
  }) => void;
  onRecipesUpdated: (recipes: CustomRecipe[], groups?: string[]) => void;
  onSaveHallRepo: (repoSlug: string) => void;
  onSaveHallConfig: (patch: {
    recipeHallRepo?: string;
    recipeHallApiUrl?: string;
    recipeHallToken?: string;
  }) => void;
  onNotify: (msg: string) => void;
}

const PROMPT_CATEGORY_SUGGESTIONS = [
  '光影风格',
  '构图运镜',
  '画风质感',
  '人像角色',
  '场景氛围',
  '通用模板',
  '结构化长文'
];

function normalizeAssetKey(raw: string): string {
  return String(raw || '')
    .replace(/\\/g, '/')
    .trim()
    .toLowerCase();
}

function toHubImgUrl(rawUrl?: string, cacheBust?: number): string {
  if (!rawUrl) return '';
  return `neko-media://hub-img/?url=${encodeURIComponent(rawUrl)}${cacheBust ? `&t=${cacheBust}` : ''}`;
}

function resolveEntryKind(entry: OnlineRecipeHallEntry): CommunityEntryKind {
  if (entry.entryKind === 'workflow' || entry.entryKind === 'prompt') {
    return entry.entryKind;
  }
  if (entry.workflowUrl || entry.workflowJson) return 'workflow';
  return 'recipe';
}

function getWorkflowCategoryLabel(cat?: WorkflowCategory): string {
  switch (cat) {
    case 'video':
      return '视频生成';
    case 'img2img':
      return '图生图';
    case 'edit':
      return '图像编辑';
    case 'replace':
      return '换装/换人';
    case 'moss':
      return 'MOSS 构图';
    default:
      return '文生图';
  }
}

export const CommunityView: React.FC<Props> = ({
  addon,
  customRecipes,
  recipeGroups,
  userPresets,
  builtinPresets,
  modelScan,
  recipeHallRepo,
  recipeHallApiUrl,
  recipeHallToken,
  privacy,
  bossKeyActive,
  activePreset,
  activeRawWorkflow,
  activeOverrides,
  pendingSubmitRecipe,
  onClearPendingSubmitRecipe,
  onApplyRecipeToStudio,
  onLoadWorkflowToStudio,
  onSaveUserPreset,
  onApplyPromptToStudio,
  onRecipesUpdated,
  onSaveHallRepo,
  onSaveHallConfig,
  onNotify
}) => {
  const [hallSourceMode, setHallSourceMode] = useState<'github' | 'api'>(
    recipeHallApiUrl ? 'api' : 'github'
  );
  const [hallRepoInput, setHallRepoInput] = useState(recipeHallRepo);
  const [hallApiInput, setHallApiInput] = useState(recipeHallApiUrl);
  const [hallTokenInput, setHallTokenInput] = useState(recipeHallToken);
  const [hallShowToken, setHallShowToken] = useState(false);
  const [hallData, setHallData] = useState<OnlineRecipeHallResult | null>(null);
  const [hallLoading, setHallLoading] = useState(false);

  const [kindFilter, setKindFilter] = useState<'all' | CommunityEntryKind>('all');
  const [hallSearch, setHallSearch] = useState('');
  const [hallFamilyFilter, setHallFamilyFilter] = useState<'all' | 'krea2' | 'moss'>('all');
  const [hallSort, setHallSort] = useState<'default' | 'matched' | 'newest' | 'likes'>('default');
  const [hallSaveGroup, setHallSaveGroup] = useState('');

  const [installingHallId, setInstallingHallId] = useState<string | null>(null);
  const [loadingWorkflowId, setLoadingWorkflowId] = useState<string | null>(null);
  const [savingPromptId, setSavingPromptId] = useState<string | null>(null);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [pendingSubmissions, setPendingSubmissions] = useState<PendingHallSubmission[]>([]);
  const [reviewError, setReviewError] = useState('');
  const [reviewCanModerate, setReviewCanModerate] = useState(false);
  const [hallCanDelete, setHallCanDelete] = useState(false);
  const [deletingHallId, setDeletingHallId] = useState<string | null>(null);
  const [uploadingPreviewHallId, setUploadingPreviewHallId] = useState<string | null>(null);
  const [reviewRoleHint, setReviewRoleHint] = useState('');
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);
  const [rejectReasonMap, setRejectReasonMap] = useState<Record<string, string>>({});

  const [lightboxSrc, setLightboxSrc] = useState<{ src: string; title: string } | null>(null);

  // Unified 3-mode community submission modal state
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitKind, setSubmitKind] = useState<CommunityEntryKind>('recipe');
  const [submittingHall, setSubmittingHall] = useState(false);
  const [submitSourceId, setSubmitSourceId] = useState('');
  const [submitName, setSubmitName] = useState('');
  const [submitFamily, setSubmitFamily] = useState<'krea2' | 'moss'>('krea2');
  const [submitBaseModel, setSubmitBaseModel] = useState('');
  const [submitGroup, setSubmitGroup] = useState('社区投稿');
  const [submitAuthor, setSubmitAuthor] = useState('');
  const [submitDesc, setSubmitDesc] = useState('');
  const [submitPrompt, setSubmitPrompt] = useState('');
  const [submitNegativePrompt, setSubmitNegativePrompt] = useState('');
  const [submitTags, setSubmitTags] = useState('');
  const [submitItems, setSubmitItems] = useState<LoraRecipeItem[]>([]);
  const [submitPreviewPath, setSubmitPreviewPath] = useState('');
  const [submitPreviewUrl, setSubmitPreviewUrl] = useState('');
  const [submitNsfw, setSubmitNsfw] = useState(false);

  // Workflow submission fields
  const [submitPreparedWf, setSubmitPreparedWf] = useState<PreparedCommunityWorkflow | null>(null);
  const [submitWfCategory, setSubmitWfCategory] = useState<WorkflowCategory>('txt2img');
  const [submitWfBusy, setSubmitWfBusy] = useState(false);
  const [submitWfPresetId, setSubmitWfPresetId] = useState('');

  // Prompt / style preset submission fields
  const [submitPromptKind, setSubmitPromptKind] = useState<UserPromptKind>('preset');
  const [submitPromptCategory, setSubmitPromptCategory] = useState('光影风格');
  const [submitAspectRatio, setSubmitAspectRatio] = useState('');
  const [localUserPrompts, setLocalUserPrompts] = useState<UserPromptEntry[]>([]);
  const [submitUserPromptId, setSubmitUserPromptId] = useState('');

  useEffect(() => {
    setHallRepoInput(recipeHallRepo);
  }, [recipeHallRepo]);

  useEffect(() => {
    setHallApiInput(recipeHallApiUrl);
    if (recipeHallApiUrl && hallSourceMode !== 'api') {
      setHallSourceMode('api');
    }
  }, [recipeHallApiUrl]);

  useEffect(() => {
    setHallTokenInput(recipeHallToken);
  }, [recipeHallToken]);

  const privateRecipes = addon?.loaded ? addon.recipes : [];
  const allLocalPresets = useMemo(
    () => [...userPresets, ...builtinPresets],
    [userPresets, builtinPresets]
  );

  const localLoraKeys = useMemo(() => {
    const set = new Set<string>();
    for (const item of modelScan?.items || []) {
      if (item.category !== 'loras') continue;
      const full = normalizeAssetKey(item.relativePath || item.name);
      const base = normalizeAssetKey(item.name);
      if (full) set.add(full);
      if (base) set.add(base);
    }
    return set;
  }, [modelScan]);

  const localAllModelKeys = useMemo(() => {
    const set = new Set<string>();
    for (const item of modelScan?.items || []) {
      const full = normalizeAssetKey(item.relativePath || item.name);
      const base = normalizeAssetKey(item.name);
      const stem = base.replace(/\.(safetensors|ckpt|pt|pth|bin|gguf|sft)$/i, '');
      if (full) set.add(full);
      if (base) set.add(base);
      if (stem) set.add(stem);
    }
    return set;
  }, [modelScan]);

  const isLocalLoraInstalled = (loraPath: string): boolean => {
    const norm = normalizeAssetKey(loraPath);
    const stem = norm.split('/').pop() || norm;
    return localLoraKeys.has(norm) || localLoraKeys.has(stem);
  };

  const isLocalModelInstalled = (modelPath: string): boolean => {
    const norm = normalizeAssetKey(modelPath);
    const base = norm.split('/').pop() || norm;
    const stem = base.replace(/\.(safetensors|ckpt|pt|pth|bin|gguf|sft)$/i, '');
    return localAllModelKeys.has(norm) || localAllModelKeys.has(base) || localAllModelKeys.has(stem);
  };

  const fetchHall = async (
    force = false,
    modeOverride?: 'github' | 'api',
    apiOverride?: string,
    repoOverride?: string
  ) => {
    setHallLoading(true);
    try {
      const mode = modeOverride ?? hallSourceMode;
      const repo = (repoOverride ?? hallRepoInput).trim() || recipeHallRepo;
      const apiUrl = mode === 'api' ? (apiOverride ?? hallApiInput).trim() : '';
      const res = await window.workbench.fetchOnlineRecipeHall(repo, force, apiUrl);
      setHallData(res);
    } catch (err) {
      onNotify(`加载社区大厅失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setHallLoading(false);
    }
  };

  const syncHallAdminPermission = async (tokenOverride?: string) => {
    const resolvedToken = (tokenOverride !== undefined ? tokenOverride : hallTokenInput).trim();
    if (!resolvedToken) {
      setReviewCanModerate(false);
      setHallCanDelete(false);
      setReviewRoleHint('');
      return;
    }
    try {
      const repo = hallRepoInput.trim() || recipeHallRepo;
      const apiUrl = hallSourceMode === 'api' ? hallApiInput.trim() : '';
      const perm = await window.workbench.checkHallAdminPermission(repo, apiUrl, resolvedToken);
      setReviewCanModerate(Boolean(perm.canModerate));
      setHallCanDelete(Boolean(perm.canDirectPublish));
      setReviewRoleHint(perm.roleHint || '');
    } catch {
      setReviewCanModerate(false);
      setHallCanDelete(false);
    }
  };

  useEffect(() => {
    if (!hallData && !hallLoading) {
      void fetchHall(false);
    }
    void syncHallAdminPermission();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetSubmissionCommon = () => {
    setSubmitSourceId('');
    setSubmitName('');
    setSubmitFamily('krea2');
    setSubmitBaseModel('');
    setSubmitGroup('社区投稿');
    setSubmitAuthor('');
    setSubmitDesc('');
    setSubmitPrompt('');
    setSubmitNegativePrompt('');
    setSubmitTags('');
    setSubmitItems([]);
    setSubmitPreviewPath('');
    setSubmitPreviewUrl('');
    setSubmitNsfw(false);
    setSubmitPreparedWf(null);
    setSubmitWfPresetId('');
    setSubmitUserPromptId('');
  };

  const populateRecipeDraft = (rec?: CustomRecipe | LoraRecipe) => {
    const seed = rec || customRecipes[0] || privateRecipes[0];
    if (seed) {
      setSubmitSourceId(seed.id);
      setSubmitName(seed.name);
      setSubmitFamily(seed.targetFamily);
      setSubmitBaseModel(seed.baseModel || '');
      setSubmitGroup(seed.group || '社区投稿');
      setSubmitAuthor(seed.author || '');
      setSubmitDesc(seed.description || '');
      setSubmitPrompt(seed.samplePrompt || '');
      setSubmitTags((seed.tags || []).join(', '));
      setSubmitItems(seed.items.map((it) => ({ ...it })));
      setSubmitPreviewPath(seed.previewImage || '');
      setSubmitPreviewUrl('');
      setSubmitNsfw(false);
    } else {
      resetSubmissionCommon();
    }
  };

  const prepareWorkflowForSubmit = async (
    rawWorkflow: unknown,
    overrides?: WorkflowOverrides,
    hintMeta?: { name?: string; description?: string; category?: WorkflowCategory; baseModel?: string }
  ) => {
    setSubmitWfBusy(true);
    try {
      const prepared = await window.workbench.prepareCommunityWorkflow({
        rawWorkflow,
        overrides
      });
      setSubmitPreparedWf(prepared);
      const nextCat = hintMeta?.category || prepared.category || 'txt2img';
      setSubmitWfCategory(nextCat);
      setSubmitFamily(nextCat === 'moss' ? 'moss' : 'krea2');
      if (hintMeta?.name && !submitName.trim()) setSubmitName(hintMeta.name);
      if (hintMeta?.description && !submitDesc.trim()) setSubmitDesc(hintMeta.description);
      if (hintMeta?.baseModel || prepared.baseModel) {
        setSubmitBaseModel(hintMeta?.baseModel || prepared.baseModel || '');
      }
      if (prepared.positivePrompt && !submitPrompt.trim()) {
        setSubmitPrompt(prepared.positivePrompt);
      }
      if (prepared.negativePrompt && !submitNegativePrompt.trim()) {
        setSubmitNegativePrompt(prepared.negativePrompt);
      }
      setSubmitGroup('工作流分享');
      onNotify(
        `已自动脱敏工作流（${prepared.nodeCount} 个节点，${prepared.requiredModels.length} 个模型依赖）`
      );
    } catch (err) {
      onNotify(`解析或脱敏工作流失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSubmitWfBusy(false);
    }
  };

  const openSubmitModal = (
    preferredKind: CommunityEntryKind = 'recipe',
    seedRecipe?: CustomRecipe | LoraRecipe
  ) => {
    resetSubmissionCommon();
    setSubmitKind(preferredKind);
    void window.workbench.listUserPrompts().then(setLocalUserPrompts).catch(() => {});

    if (preferredKind === 'recipe') {
      populateRecipeDraft(seedRecipe);
    } else if (preferredKind === 'workflow') {
      setSubmitGroup('工作流分享');
      if (activeRawWorkflow) {
        void prepareWorkflowForSubmit(activeRawWorkflow, activeOverrides, {
          name: activePreset?.name,
          description: activePreset?.description,
          category: activePreset?.category,
          baseModel: activePreset?.baseModel
        });
      }
    } else if (preferredKind === 'prompt') {
      setSubmitGroup('光影风格');
      setSubmitPromptKind('preset');
      setSubmitPromptCategory('光影风格');
    }

    setSubmitModalOpen(true);
  };

  useEffect(() => {
    if (pendingSubmitRecipe) {
      openSubmitModal('recipe', pendingSubmitRecipe);
      onClearPendingSubmitRecipe?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSubmitRecipe]);

  const kindCounts = useMemo(() => {
    const entries = hallData?.entries || [];
    const allowNsfw = Boolean(privacy?.nsfwVaultEnabled && !bossKeyActive);
    let all = 0;
    let workflow = 0;
    let recipe = 0;
    let prompt = 0;
    for (const e of entries) {
      if (e.nsfw && !allowNsfw) continue;
      all += 1;
      const k = resolveEntryKind(e);
      if (k === 'workflow') workflow += 1;
      else if (k === 'prompt') prompt += 1;
      else recipe += 1;
    }
    return { all, workflow, recipe, prompt };
  }, [hallData, privacy?.nsfwVaultEnabled, bossKeyActive]);

  const hiddenHallNsfwCount = useMemo(() => {
    const entries = hallData?.entries || [];
    if (privacy?.nsfwVaultEnabled && !bossKeyActive) return 0;
    return entries.filter((e) => Boolean(e.nsfw)).length;
  }, [hallData, privacy?.nsfwVaultEnabled, bossKeyActive]);

  const filteredHallEntries = useMemo(() => {
    const entries = hallData?.entries || [];
    const q = hallSearch.trim().toLowerCase();
    const allowNsfw = Boolean(privacy?.nsfwVaultEnabled && !bossKeyActive);
    const list = entries.filter((entry) => {
      if (entry.nsfw && !allowNsfw) return false;
      const kind = resolveEntryKind(entry);
      if (kindFilter !== 'all' && kind !== kindFilter) return false;
      if (hallFamilyFilter !== 'all' && entry.targetFamily !== hallFamilyFilter) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        (entry.description || '').toLowerCase().includes(q) ||
        (entry.author || '').toLowerCase().includes(q) ||
        (entry.group || '').toLowerCase().includes(q) ||
        (entry.promptCategory || '').toLowerCase().includes(q) ||
        (entry.samplePrompt || '').toLowerCase().includes(q) ||
        (entry.baseModel || '').toLowerCase().includes(q) ||
        (entry.tags || []).some((t) => t.toLowerCase().includes(q)) ||
        (entry.requiredModels || []).some((m) => m.toLowerCase().includes(q)) ||
        entry.items.some((it) => it.lora.toLowerCase().includes(q))
      );
    });

    const getMatchRatio = (entry: OnlineRecipeHallEntry): number => {
      const k = resolveEntryKind(entry);
      if (k === 'prompt') return 1;
      if (k === 'workflow') {
        const models = entry.requiredModels || [];
        if (models.length === 0) return 1;
        return models.filter((m) => isLocalModelInstalled(m)).length / models.length;
      }
      if (entry.items.length === 0) return 1;
      return entry.items.filter((it) => isLocalLoraInstalled(it.lora)).length / entry.items.length;
    };

    const sorted = [...list];
    if (hallSort === 'matched') {
      sorted.sort((a, b) => getMatchRatio(b) - getMatchRatio(a));
    } else if (hallSort === 'newest') {
      sorted.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
    } else if (hallSort === 'likes') {
      sorted.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    }
    return sorted;
  }, [
    hallData,
    kindFilter,
    hallSearch,
    hallFamilyFilter,
    hallSort,
    privacy?.nsfwVaultEnabled,
    bossKeyActive,
    localLoraKeys,
    localAllModelKeys
  ]);

  const handleInstallHallEntry = async (entry: OnlineRecipeHallEntry) => {
    setInstallingHallId(entry.id);
    try {
      const targetGrp = hallSaveGroup.trim() || entry.group || undefined;
      const res = await window.workbench.installHallRecipe(entry, targetGrp);
      onRecipesUpdated(res.recipes, res.groups);
      onNotify(`已收藏到「我的方案库」: ${entry.name}`);
    } catch (err) {
      onNotify(`收藏失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setInstallingHallId(null);
    }
  };

  const handleLoadCommunityWorkflow = async (
    entry: OnlineRecipeHallEntry,
    mode: 'studio' | 'preset'
  ) => {
    setLoadingWorkflowId(entry.id);
    try {
      const repo = hallRepoInput.trim() || recipeHallRepo;
      const apiUrl = hallSourceMode === 'api' ? hallApiInput.trim() : '';
      const res = await window.workbench.loadHallWorkflow(entry, repo, apiUrl);
      if (!res.ok || !res.rawWorkflow) {
        onNotify(res.message || '拉取社区工作流失败');
        return;
      }
      if (mode === 'preset') {
        await onSaveUserPreset({
          name: entry.name,
          category: entry.workflowCategory || (entry.targetFamily === 'moss' ? 'moss' : 'txt2img'),
          badge: entry.author ? `社区 · @${entry.author}` : '社区工作流',
          description: entry.description || '来自猫猫工作台社区共享工作流',
          baseModel: entry.baseModel,
          rawWorkflow: res.rawWorkflow
        });
      } else {
        const targetTab = entry.workflowCategory === 'video' ? 'video' : 'create';
        onLoadWorkflowToStudio(`community://${entry.id}.json`, res.rawWorkflow, targetTab);
        onNotify(`已载入社区工作流: ${entry.name}`);
      }
    } finally {
      setLoadingWorkflowId(null);
    }
  };

  const handleSaveCommunityPrompt = async (entry: OnlineRecipeHallEntry) => {
    if (!entry.samplePrompt) return;
    setSavingPromptId(entry.id);
    try {
      await window.workbench.saveUserPrompt({
        kind: entry.promptKind || 'preset',
        name: entry.name,
        cat: entry.promptCategory || entry.group || '社区分享',
        tags: entry.samplePrompt,
        negative: entry.negativePrompt,
        desc: entry.description,
        ratio: entry.aspectRatio,
        author: entry.author,
        isNsfw: Boolean(entry.nsfw)
      });
      onNotify(`已存入 Prompt Forge 词库: ${entry.name}`);
    } catch (err) {
      onNotify(`保存词条失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingPromptId(null);
    }
  };

  const handleLikeHallEntry = async (entry: OnlineRecipeHallEntry) => {
    const apiUrl = hallSourceMode === 'api' ? hallApiInput.trim() : '';
    const res = await window.workbench.likeHallRecipe(entry.id, apiUrl);
    if (!res.ok) {
      onNotify(`点赞失败: ${res.message || '网络异常'}`);
      return;
    }
    setLikedIds((prev) => ({ ...prev, [entry.id]: res.liked }));
    setHallData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        entries: prev.entries.map((it) => {
          if (it.id !== entry.id) return it;
          const nextLikes =
            res.likes !== undefined
              ? res.likes
              : Math.max(0, (it.likes || 0) + (res.liked ? 1 : -1));
          return { ...it, likes: nextLikes };
        })
      };
    });
  };

  const showReviewDeskEntry = Boolean(addon?.loaded || hallTokenInput.trim() || reviewOpen);

  const loadPendingReview = async (tokenOverride?: string) => {
    setReviewLoading(true);
    setReviewError('');
    try {
      const repo = hallRepoInput.trim() || recipeHallRepo;
      const apiUrl = hallSourceMode === 'api' ? hallApiInput.trim() : '';
      const resolvedToken =
        tokenOverride !== undefined ? tokenOverride.trim() : hallTokenInput.trim();
      const res = await window.workbench.listPendingHallSubmissions(
        repo,
        apiUrl,
        resolvedToken || undefined
      );
      setReviewCanModerate(Boolean(res.canModerate));
      setHallCanDelete(Boolean(res.canDirectPublish));
      setReviewRoleHint(res.viewerRoleHint || '');
      if (!res.ok) {
        setReviewError(res.message || '拉取待审核队列失败');
      } else {
        setPendingSubmissions(res.items || []);
      }
    } catch (err) {
      setReviewCanModerate(false);
      setHallCanDelete(false);
      setReviewError(err instanceof Error ? err.message : String(err));
    } finally {
      setReviewLoading(false);
    }
  };

  const handleDeleteHallEntry = async (entry: OnlineRecipeHallEntry) => {
    if (
      !window.confirm(
        `确定要从社区大厅下架并永久删除「${entry.name}」吗？所有用户刷新后将不再看到此内容。`
      )
    ) {
      return;
    }
    setDeletingHallId(entry.id);
    try {
      const repo = hallRepoInput.trim() || recipeHallRepo;
      const apiUrl = hallSourceMode === 'api' ? hallApiInput.trim() : '';
      const resolvedToken = hallTokenInput.trim() || undefined;
      const res = await window.workbench.deleteHallRecipe(entry.id, repo, apiUrl, resolvedToken);
      onNotify(res.message);
      if (res.ok) {
        setHallData((prev) =>
          prev
            ? {
                ...prev,
                entries: prev.entries.filter((it) => it.id !== entry.id)
              }
            : prev
        );
        void fetchHall(true);
      }
    } finally {
      setDeletingHallId(null);
    }
  };

  const handleSetHallPreview = async (entry: OnlineRecipeHallEntry) => {
    const imgPath = await window.workbench.pickRecipePreviewImage();
    if (!imgPath) return;
    setUploadingPreviewHallId(entry.id);
    try {
      const repo = hallRepoInput.trim() || recipeHallRepo;
      const apiUrl = hallSourceMode === 'api' ? hallApiInput.trim() : '';
      const resolvedToken = hallTokenInput.trim() || undefined;
      const res = await window.workbench.setHallRecipePreview(
        entry.id,
        imgPath,
        repo,
        apiUrl,
        resolvedToken
      );
      onNotify(res.message);
      if (res.ok) {
        if (res.previewUrl) {
          const updatedAt = Date.now();
          setHallData((prev) =>
            prev
              ? {
                  ...prev,
                  fetchedAt: updatedAt,
                  entries: prev.entries.map((it) =>
                    it.id === entry.id
                      ? { ...it, previewUrl: res.previewUrl, previewImage: res.previewUrl }
                      : it
                  )
                }
              : prev
          );
        }
        void fetchHall(true);
      }
    } finally {
      setUploadingPreviewHallId(null);
    }
  };

  const handleApproveSubmission = async (sub: PendingHallSubmission) => {
    setReviewBusyId(sub.id);
    try {
      const repo = hallRepoInput.trim() || recipeHallRepo;
      const apiUrl = hallSourceMode === 'api' ? hallApiInput.trim() : '';
      const resolvedToken = hallTokenInput.trim() || undefined;
      const res = await window.workbench.approveHallSubmission(
        { id: sub.id, issueNumber: sub.issueNumber, sourceMode: sub.sourceMode },
        repo,
        apiUrl,
        resolvedToken
      );
      onNotify(res.message);
      if (res.ok) {
        setPendingSubmissions((prev) => prev.filter((x) => x.id !== sub.id));
        if (res.directPublished || sub.sourceMode === 'api') {
          void fetchHall(true);
        }
      }
    } finally {
      setReviewBusyId(null);
    }
  };

  const handleRejectSubmission = async (sub: PendingHallSubmission) => {
    setReviewBusyId(sub.id);
    try {
      const repo = hallRepoInput.trim() || recipeHallRepo;
      const apiUrl = hallSourceMode === 'api' ? hallApiInput.trim() : '';
      const reason = rejectReasonMap[sub.id] || '';
      const resolvedToken = hallTokenInput.trim() || undefined;
      const res = await window.workbench.rejectHallSubmission(
        { id: sub.id, issueNumber: sub.issueNumber, sourceMode: sub.sourceMode, reason },
        repo,
        apiUrl,
        resolvedToken
      );
      onNotify(res.message);
      if (res.ok) {
        setPendingSubmissions((prev) => prev.filter((x) => x.id !== sub.id));
      }
    } finally {
      setReviewBusyId(null);
    }
  };

  const handleSubmitToHall = async () => {
    if (!submitName.trim()) {
      onNotify('请填写分享名称');
      return;
    }
    if (submitKind === 'recipe' && submitItems.length === 0) {
      onNotify('请先在下拉框选择一个本地方案（或至少包含 1 支 LoRA）');
      return;
    }
    if (submitKind === 'workflow' && !submitPreparedWf?.sanitizedWorkflow) {
      onNotify('请先载入当前工作流、预设或本地 .json 文件');
      return;
    }
    if (submitKind === 'prompt' && !submitPrompt.trim()) {
      onNotify('请填写提示词 / 风格预设内容');
      return;
    }

    setSubmittingHall(true);
    try {
      onSaveHallConfig({
        recipeHallRepo: hallRepoInput,
        recipeHallApiUrl: hallSourceMode === 'api' ? hallApiInput : '',
        recipeHallToken: hallTokenInput
      });
      const tags = submitTags
        .split(/[,，\n]/)
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await window.workbench.submitHallRecipe(
        {
          entryKind: submitKind,
          name: submitName.trim(),
          targetFamily: submitFamily,
          baseModel: submitBaseModel.trim() || undefined,
          description: submitDesc.trim(),
          items: submitKind === 'recipe' ? submitItems : [],
          samplePrompt: submitPrompt.trim() || undefined,
          group:
            submitKind === 'prompt'
              ? submitPromptCategory.trim() || submitGroup.trim() || '提示词分享'
              : submitGroup.trim() || (submitKind === 'workflow' ? '工作流分享' : '社区投稿'),
          author: submitAuthor.trim() || '匿名猫友',
          tags,
          workflowJson:
            submitKind === 'workflow' ? submitPreparedWf?.sanitizedWorkflow : undefined,
          workflowCategory: submitKind === 'workflow' ? submitWfCategory : undefined,
          requiredModels:
            submitKind === 'workflow' ? submitPreparedWf?.requiredModels : undefined,
          nodeCount: submitKind === 'workflow' ? submitPreparedWf?.nodeCount : undefined,
          promptKind: submitKind === 'prompt' ? submitPromptKind : undefined,
          promptCategory:
            submitKind === 'prompt' ? submitPromptCategory.trim() || '光影风格' : undefined,
          negativePrompt: submitNegativePrompt.trim() || undefined,
          aspectRatio: submitKind === 'prompt' ? submitAspectRatio.trim() || undefined : undefined,
          nsfw: submitNsfw,
          previewImagePath: submitPreviewPath || undefined,
          previewUrl: submitPreviewUrl.trim() || undefined
        },
        hallRepoInput.trim() || recipeHallRepo,
        hallSourceMode === 'api' ? hallApiInput.trim() : ''
      );
      onNotify(res.message);
      if (res.ok) {
        setSubmitModalOpen(false);
        if (res.mode === 'api') {
          void fetchHall(true);
        }
      }
    } catch (err) {
      onNotify(`投稿失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSubmittingHall(false);
    }
  };

  const canConfirmSubmit =
    !submittingHall &&
    Boolean(submitName.trim()) &&
    (submitKind === 'recipe'
      ? submitItems.length > 0
      : submitKind === 'workflow'
        ? Boolean(submitPreparedWf?.sanitizedWorkflow)
        : Boolean(submitPrompt.trim()));

  return (
    <div style={{ flex: 1, display: 'flex', minHeight: 0, minWidth: 0 }}>
      <section className="pane" style={{ flex: 1 }}>
        <div className="pane-header" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Globe size={15} color="#0ea5e9" />
            <span>社区 · 工作流 / 方案 / 提示词共享大厅</span>
            <div style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap', marginLeft: 4 }}>
              <button
                type="button"
                className={`chip-btn ${kindFilter === 'all' ? 'active' : ''}`}
                onClick={() => setKindFilter('all')}
              >
                全部 ({kindCounts.all})
              </button>
              <button
                type="button"
                className={`chip-btn ${kindFilter === 'workflow' ? 'active' : ''}`}
                onClick={() => setKindFilter('workflow')}
              >
                <FileJson size={11} /> 工作流 ({kindCounts.workflow})
              </button>
              <button
                type="button"
                className={`chip-btn ${kindFilter === 'recipe' ? 'active' : ''}`}
                onClick={() => setKindFilter('recipe')}
              >
                <Layers size={11} /> 配方方案 ({kindCounts.recipe})
              </button>
              <button
                type="button"
                className={`chip-btn ${kindFilter === 'prompt' ? 'active' : ''}`}
                onClick={() => setKindFilter('prompt')}
              >
                <Sparkles size={11} /> 提示词预设 ({kindCounts.prompt})
              </button>
            </div>
          </div>

          <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
            {showReviewDeskEntry && (
              <button
                type="button"
                className={`btn btn-sm ${reviewOpen ? 'btn-primary' : ''}`}
                onClick={() => {
                  const next = !reviewOpen;
                  setReviewOpen(next);
                  if (next) void loadPendingReview();
                }}
                title="仅仓库管理员可用：拉取待审核投稿并试跑、直接通过入库或拒绝"
              >
                <ShieldCheck size={12} /> 本地审核台
                {pendingSubmissions.length > 0 ? ` (${pendingSubmissions.length})` : ''}
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => openSubmitModal('workflow')}
              title="脱敏后分享你的 ComfyUI 工作流 (.json)"
            >
              <FileJson size={12} /> 分享工作流
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => openSubmitModal('prompt')}
              title="分享提示词模板、光影/构图/画风预设"
            >
              <Sparkles size={12} /> 分享提示词预设
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() =>
                openSubmitModal(kindFilter === 'all' ? 'recipe' : kindFilter)
              }
            >
              <Send size={12} /> 投稿分享到社区
            </button>
          </div>
        </div>

        <div className="pane-scroll">
          <div className="card" style={{ gap: 8 }}>
            <div
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                flexWrap: 'wrap',
                justifyContent: 'space-between'
              }}
            >
              <div style={{ display: 'inline-flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 700 }}>社区数据源：</span>
                <button
                  type="button"
                  className={`chip-btn ${hallSourceMode === 'github' ? 'active' : ''}`}
                  onClick={() => {
                    setHallSourceMode('github');
                    onSaveHallConfig({ recipeHallApiUrl: '' });
                    void fetchHall(true, 'github', '', hallRepoInput);
                  }}
                >
                  GitHub 零服务器源
                </button>
                <button
                  type="button"
                  className={`chip-btn ${hallSourceMode === 'api' ? 'active' : ''}`}
                  onClick={() => {
                    setHallSourceMode('api');
                    if (hallApiInput.trim()) {
                      onSaveHallConfig({ recipeHallApiUrl: hallApiInput });
                      void fetchHall(true, 'api', hallApiInput, hallRepoInput);
                    }
                  }}
                >
                  自定义社区 API
                </button>
                {hallData?.mirrorUsed && (
                  <span className="pill pill-emerald" style={{ fontSize: 10 }}>
                    通道：{hallData.mirrorUsed}
                  </span>
                )}
              </div>

              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void window.workbench.openExternal(
                    `https://github.com/${hallRepoInput.trim() || recipeHallRepo || 'Tears357/neko-workbench'}/tree/main/workflows`
                  )
                }
                title="在浏览器查看仓库内置的 30 套历期公开工作流"
              >
                <ExternalLink size={11} /> 历期 30 套公开工作流
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {hallSourceMode === 'api' ? (
                <input
                  className="input"
                  style={{ flex: 1, minWidth: 220, padding: '6px 10px' }}
                  value={hallApiInput}
                  onChange={(e) => setHallApiInput(e.target.value)}
                  placeholder="https://hall.your-domain.com（兼容 Cloudflare Workers 后端模板）"
                />
              ) : (
                <input
                  className="input"
                  style={{ flex: 1, minWidth: 220, padding: '6px 10px' }}
                  value={hallRepoInput}
                  onChange={(e) => setHallRepoInput(e.target.value)}
                  placeholder="owner/repo，默认 Tears357/neko-workbench"
                />
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setHallShowToken((v) => !v)}
                title="可选填入投稿鉴权 Token 或 GitHub PAT"
              >
                {hallShowToken ? '收起 Token' : '鉴权 Token'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  if (hallSourceMode === 'api') {
                    onSaveHallConfig({
                      recipeHallApiUrl: hallApiInput,
                      recipeHallToken: hallTokenInput
                    });
                  } else {
                    onSaveHallConfig({
                      recipeHallRepo: hallRepoInput,
                      recipeHallApiUrl: '',
                      recipeHallToken: hallTokenInput
                    });
                    onSaveHallRepo(hallRepoInput);
                  }
                  void fetchHall(true);
                  void syncHallAdminPermission(hallTokenInput);
                }}
                disabled={hallLoading}
              >
                <RefreshCw size={12} /> {hallLoading ? '拉取中...' : '保存并刷新'}
              </button>
            </div>

            {hallShowToken && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>管理员 Token：</span>
                <input
                  type="password"
                  className="input"
                  style={{ flex: 1, minWidth: 220, padding: '5px 10px' }}
                  value={hallTokenInput}
                  onChange={(e) => setHallTokenInput(e.target.value)}
                  placeholder="管理员 GitHub PAT（或自定义 API ADMIN_TOKEN）；普通用户投稿无需填写"
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onSaveHallConfig({ recipeHallToken: hallTokenInput.trim() });
                    setReviewOpen(true);
                    void loadPendingReview(hallTokenInput.trim());
                  }}
                >
                  <ShieldCheck size={11} /> 保存并验证权限
                </button>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', flex: 1, minWidth: 180 }}>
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
                  placeholder="搜索工作流、方案、提示词、光影构图风格、作者或模型..."
                  value={hallSearch}
                  onChange={(e) => setHallSearch(e.target.value)}
                />
              </div>
              <div style={{ display: 'inline-flex', gap: 4 }}>
                {(['all', 'krea2', 'moss'] as const).map((fam) => (
                  <button
                    key={fam}
                    type="button"
                    className={`chip-btn ${hallFamilyFilter === fam ? 'active' : ''}`}
                    onClick={() => setHallFamilyFilter(fam)}
                  >
                    {fam === 'all' ? '全部' : fam.toUpperCase()}
                  </button>
                ))}
              </div>
              <select
                className="select"
                style={{ width: 122, padding: '5px 8px', fontSize: 11.5 }}
                value={hallSort}
                onChange={(e) => setHallSort(e.target.value as typeof hallSort)}
                title="社区内容排序方式"
              >
                <option value="default">默认排序</option>
                <option value="matched">本地已齐优先</option>
                <option value="newest">最新发布</option>
                <option value="likes">最多点赞</option>
              </select>
              <select
                className="select"
                style={{ width: 138, padding: '5px 8px', fontSize: 11.5 }}
                value={hallSaveGroup}
                onChange={(e) => setHallSaveGroup(e.target.value)}
                title="收藏配方到本地时默认归入的分组"
              >
                <option value="">按原分组收藏</option>
                {recipeGroups.map((g) => (
                  <option key={g} value={g}>
                    存入：{g}
                  </option>
                ))}
              </select>
            </div>

            {hallData?.message && (
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                {hallData.message}
              </div>
            )}
            {hiddenHallNsfwCount > 0 && (
              <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                已根据隐私设置隐藏 {hiddenHallNsfwCount} 条带 R18/NSFW 标记的社区内容（可在「设置 → 隐私防护」开启 R18 板块后查看）。
              </div>
            )}
          </div>

          {reviewOpen && (
            <div className="card" style={{ gap: 10 }}>
              <div className="card-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <ShieldCheck size={15} color={reviewCanModerate ? '#10b981' : '#f59e0b'} />
                  本地社区审核台（{hallSourceMode === 'api' ? '自定义 API 待审库' : 'GitHub 待审 Issue'}）
                  {reviewCanModerate ? (
                    <span className="pill pill-emerald">管理员已鉴权</span>
                  ) : (
                    <span className="pill pill-amber">只读预览（无写权限）</span>
                  )}
                </span>
                <div style={{ display: 'inline-flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={reviewLoading}
                    onClick={() => void loadPendingReview()}
                  >
                    <RefreshCw size={11} /> {reviewLoading ? '拉取中...' : '刷新待审'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setReviewOpen(false)}
                  >
                    收起
                  </button>
                </div>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {reviewRoleHint ? `${reviewRoleHint} · ` : ''}
                安全说明：通过/拒绝权限由 GitHub 或后端服务器强制校验，仅仓库管理员本人持有 Token 可执行入库，其他用户无法审核。
              </div>
              {reviewError && (
                <div style={{ fontSize: 12, color: 'var(--accent-rose)' }}>{reviewError}</div>
              )}
              {!reviewLoading && pendingSubmissions.length === 0 && !reviewError && (
                <div style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
                  当前没有待审核的社区投稿。
                </div>
              )}
              {pendingSubmissions.map((sub) => {
                const entry = sub.entry;
                const entryKind = entry ? resolveEntryKind(entry) : 'recipe';
                const busy = reviewBusyId === sub.id;
                return (
                  <div key={sub.id} className="card-soft" style={{ gap: 8 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 13 }}>{entry?.name || sub.title}</strong>
                        <span className="pill pill-slate">@{entry?.author || sub.submittedBy}</span>
                        {sub.issueNumber && (
                          <span className="pill pill-cyan">Issue #{sub.issueNumber}</span>
                        )}
                        {entry && (
                          <span className="pill pill-violet">
                            {entryKind === 'workflow'
                              ? `工作流${entry.nodeCount ? ` · ${entry.nodeCount} 节点` : ''}`
                              : entryKind === 'prompt'
                                ? `提示词 · ${entry.promptCategory || '预设'}`
                                : `${entry.targetFamily.toUpperCase()} · ${entry.items.length} 支`}
                          </span>
                        )}
                        {entry?.nsfw && <span className="pill pill-danger">R18</span>}
                        {sub.createdAt && (
                          <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                            {sub.createdAt}
                          </span>
                        )}
                      </div>
                      {sub.issueUrl && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void window.workbench.openExternal(sub.issueUrl!)}
                        >
                          查看原单
                        </button>
                      )}
                    </div>
                    {sub.parseError ? (
                      <div style={{ fontSize: 11.5, color: 'var(--accent-rose)' }}>
                        解析异常：{sub.parseError}
                      </div>
                    ) : entry ? (
                      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                        {entry.previewUrl && (
                          <div
                            style={{
                              width: 120,
                              height: 120,
                              borderRadius: 8,
                              overflow: 'hidden',
                              flexShrink: 0,
                              border: '1px solid var(--border-glow)'
                            }}
                          >
                            <PrivacyMedia
                              src={toHubImgUrl(entry.previewUrl)}
                              alt={entry.name}
                              fit="cover"
                              masked={
                                bossKeyActive ||
                                Boolean(entry.nsfw && privacy?.autoMaskR18Outputs !== false)
                              }
                              mode={privacy?.maskMode === 'mosaic' ? 'mosaic' : 'veil'}
                              forceLocked={bossKeyActive}
                              compact
                            />
                          </div>
                        )}
                        <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 5 }}>
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                            {entry.description || '无详细说明'}
                          </div>
                          {entry.baseModel && (
                            <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                              推荐底模：{entry.baseModel}
                            </div>
                          )}
                          {entryKind === 'prompt' && entry.samplePrompt && (
                            <div
                              style={{
                                fontSize: 11,
                                color: 'var(--text-secondary)',
                                background: 'var(--glass-well)',
                                borderRadius: 6,
                                padding: '6px 8px',
                                border: '1px solid var(--border-glow)'
                              }}
                            >
                              {entry.samplePrompt}
                            </div>
                          )}
                          {entryKind === 'recipe' && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              {entry.items.map((it, idx) => (
                                <span key={`${it.lora}-${idx}`} className="pill pill-slate tabular">
                                  #{idx + 1} {it.lora} · {it.strength}
                                </span>
                              ))}
                            </div>
                          )}
                          {entryKind === 'workflow' && entry.requiredModels && entry.requiredModels.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              {entry.requiredModels.slice(0, 6).map((m, idx) => (
                                <span key={`${m}-${idx}`} className="pill pill-slate">
                                  {m}
                                </span>
                              ))}
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4, alignItems: 'center' }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={busy || loadingWorkflowId === entry.id}
                              onClick={() => {
                                if (entryKind === 'workflow') {
                                  void handleLoadCommunityWorkflow(entry, 'studio');
                                } else if (entryKind === 'prompt') {
                                  if (entry.samplePrompt) {
                                    onApplyPromptToStudio({
                                      mode: 'replace',
                                      positive: entry.samplePrompt,
                                      negative: entry.negativePrompt
                                    });
                                    onNotify('已将待审提示词注入创作区');
                                  }
                                } else {
                                  onApplyRecipeToStudio(entry);
                                }
                              }}
                            >
                              本地试跑
                            </button>
                            <button
                              type="button"
                              className="btn btn-emerald btn-sm"
                              disabled={busy || !reviewCanModerate}
                              title={!reviewCanModerate ? '需要仓库管理员 Token 才可执行审核' : undefined}
                              onClick={() => void handleApproveSubmission(sub)}
                            >
                              <CheckCircle2 size={11} /> {busy ? '处理中...' : '通过并入库'}
                            </button>
                            <input
                              className="input"
                              style={{ width: 150, padding: '4px 8px', fontSize: 11 }}
                              placeholder="可选拒绝原因..."
                              disabled={busy || !reviewCanModerate}
                              value={rejectReasonMap[sub.id] || ''}
                              onChange={(e) =>
                                setRejectReasonMap((prev) => ({ ...prev, [sub.id]: e.target.value }))
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={busy || !reviewCanModerate}
                              title={!reviewCanModerate ? '需要仓库管理员 Token 才可执行审核' : undefined}
                              onClick={() => void handleRejectSubmission(sub)}
                            >
                              <X size={11} /> 拒绝关闭
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}

          {hallLoading && !hallData ? (
            <div className="card" style={{ color: 'var(--text-secondary)' }}>
              正在拉取社区索引，请稍候...
            </div>
          ) : hallData && !hallData.ok ? (
            <div className="card" style={{ color: 'var(--text-secondary)', gap: 8 }}>
              <div style={{ fontWeight: 700, color: 'var(--accent-rose)' }}>
                社区大厅拉取失败（网络超时或镜像受限）
              </div>
              <div style={{ fontSize: 12 }}>
                {hallData.message || '连接社区失败，可在「设置 → 模型下载代理」检查或点右侧重试。'}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={hallLoading}
                  onClick={() => void fetchHall(true)}
                >
                  <RefreshCw size={12} /> {hallLoading ? '拉取中...' : '立即重试拉取'}
                </button>
              </div>
            </div>
          ) : hallData?.notPublishedYet || filteredHallEntries.length === 0 ? (
            <div className="card" style={{ color: 'var(--text-secondary)', gap: 10 }}>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                {hallData?.notPublishedYet
                  ? `当前仓库 (${hallData.repo}) 暂未发布社区索引`
                  : kindFilter === 'workflow'
                    ? '当前筛选下暂无社区工作流投稿'
                    : kindFilter === 'prompt'
                      ? '当前筛选下暂无社区提示词 / 风格预设投稿'
                      : '当前筛选条件下没有匹配的社区内容'}
              </div>
              <div style={{ fontSize: 12, lineHeight: 1.6 }}>
                你可以在社区直接分享脱敏后的 <strong>ComfyUI 工作流 (.json)</strong>、<strong>LoRA 配方方案</strong> 或 <strong>提示词模板 / 光影构图风格预设</strong>。
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() =>
                    openSubmitModal(kindFilter === 'all' ? 'workflow' : kindFilter)
                  }
                >
                  <Send size={12} />{' '}
                  {kindFilter === 'workflow'
                    ? '率先分享一套工作流'
                    : kindFilter === 'prompt'
                      ? '率先分享提示词 / 光影构图预设'
                      : '立即分享到社区'}
                </button>
              </div>
            </div>
          ) : (
            <div className="recipe-hall-grid">
              {filteredHallEntries.map((entry) => {
                const entryKind = resolveEntryKind(entry);
                const matchedLoraCount = entry.items.filter((it) =>
                  isLocalLoraInstalled(it.lora)
                ).length;
                const wfModels = entry.requiredModels || [];
                const matchedModelCount = wfModels.filter((m) =>
                  isLocalModelInstalled(m)
                ).length;
                const entryMasked =
                  bossKeyActive ||
                  Boolean(privacy?.maskMode && privacy.maskMode !== 'off') ||
                  Boolean(entry.nsfw && privacy?.autoMaskR18Outputs !== false);
                const maskModeResolved = privacy?.maskMode === 'mosaic' ? 'mosaic' : 'veil';
                const isLiked = Boolean(likedIds[entry.id]);

                return (
                  <div key={entry.id} className="recipe-card">
                    <div className="recipe-cover-box">
                      {entry.previewUrl ? (
                        <PrivacyMedia
                          src={toHubImgUrl(entry.previewUrl, hallData?.fetchedAt)}
                          alt={entry.name}
                          fit="cover"
                          masked={entryMasked}
                          mode={maskModeResolved}
                          forceLocked={bossKeyActive}
                          badgeText={entry.nsfw && !bossKeyActive ? 'R18 社区分享已遮罩' : '已遮罩'}
                          onImageClick={() =>
                            setLightboxSrc({
                              src: toHubImgUrl(entry.previewUrl, hallData?.fetchedAt),
                              title: entry.name
                            })
                          }
                        />
                      ) : (
                        <div
                          className="recipe-cover-placeholder"
                          style={{ cursor: hallCanDelete ? 'pointer' : 'default' }}
                          onClick={() => {
                            if (hallCanDelete && uploadingPreviewHallId !== entry.id) {
                              void handleSetHallPreview(entry);
                            }
                          }}
                        >
                          {entryKind === 'workflow' ? (
                            <FileJson size={18} />
                          ) : entryKind === 'prompt' ? (
                            <Wand2 size={18} />
                          ) : (
                            <Sparkles size={18} />
                          )}
                          <span>
                            {hallCanDelete
                              ? '点击为该分享添加展示图'
                              : entryKind === 'workflow'
                                ? `${getWorkflowCategoryLabel(entry.workflowCategory)} · 社区工作流`
                                : entryKind === 'prompt'
                                  ? `${entry.promptCategory || '提示词预设'} · 社区分享`
                                  : `${entry.targetFamily.toUpperCase()} 社区方案`}
                          </span>
                        </div>
                      )}
                      {hallCanDelete && (
                        <div className="recipe-cover-actions always-visible">
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={uploadingPreviewHallId === entry.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleSetHallPreview(entry);
                            }}
                            title="管理员：为该社区内容上传或更换展示图"
                          >
                            <ImageIcon size={11} />{' '}
                            {uploadingPreviewHallId === entry.id
                              ? '上传中...'
                              : entry.previewUrl
                                ? '换展示图'
                                : '添加展示图'}
                          </button>
                        </div>
                      )}
                      {entry.author && (
                        <span className="recipe-pin-badge">@{entry.author}</span>
                      )}
                    </div>

                    <div className="recipe-card-body">
                      <div className="card-title">
                        <span>{entry.name}</span>
                        <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                          {entry.nsfw && <span className="pill pill-danger">R18</span>}
                          {entryKind === 'workflow' ? (
                            <span className="pill pill-cyan tabular">
                              工作流 · {getWorkflowCategoryLabel(entry.workflowCategory)}
                            </span>
                          ) : entryKind === 'prompt' ? (
                            <span className="pill pill-emerald">
                              {entry.promptCategory || (entry.promptKind === 'template' ? '提示词模板' : '风格预设')}
                            </span>
                          ) : (
                            <span className="pill pill-violet tabular">
                              {entry.targetFamily.toUpperCase()} · {entry.items.length} 支
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        {entry.description ||
                          (entryKind === 'workflow'
                            ? '社区分享 ComfyUI 工作流'
                            : entryKind === 'prompt'
                              ? '社区分享提示词 / 风格预设'
                              : '社区分享配方方案')}
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {entry.group && entryKind !== 'prompt' && (
                          <span className="pill pill-cyan">{entry.group}</span>
                        )}
                        {entryKind === 'workflow' && (
                          <>
                            {entry.nodeCount && (
                              <span className="pill pill-slate tabular">{entry.nodeCount} 节点</span>
                            )}
                            {wfModels.length > 0 && (
                              <span
                                className={`pill tabular ${
                                  matchedModelCount === wfModels.length ? 'pill-emerald' : 'pill-amber'
                                }`}
                              >
                                本地模型 {matchedModelCount}/{wfModels.length}
                              </span>
                            )}
                          </>
                        )}
                        {entryKind === 'recipe' && (
                          <span
                            className={`pill tabular ${
                              matchedLoraCount === entry.items.length ? 'pill-emerald' : 'pill-amber'
                            }`}
                          >
                            本地已有 {matchedLoraCount}/{entry.items.length}
                          </span>
                        )}
                        {entryKind === 'prompt' && (
                          <>
                            <span className="pill pill-violet">
                              {entry.promptKind === 'template' ? '完整模板' : '叠加预设'}
                            </span>
                            {entry.aspectRatio && (
                              <span className="pill pill-slate tabular">{entry.aspectRatio}</span>
                            )}
                            {entry.negativePrompt && (
                              <span className="pill pill-slate">含负向</span>
                            )}
                          </>
                        )}
                        {entry.publishedAt && (
                          <span className="pill pill-slate tabular">{entry.publishedAt}</span>
                        )}
                      </div>

                      {entryKind === 'recipe' && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {entry.items.slice(0, 4).map((it, idx) => {
                            const ok = isLocalLoraInstalled(it.lora);
                            const shortName = it.lora.split(/[\\/]/).pop() || it.lora;
                            return (
                              <span
                                key={`${it.lora}-${idx}`}
                                className={`pill tabular ${ok ? 'pill-emerald' : 'pill-slate'}`}
                                title={`${it.lora} (${ok ? '本地已安装' : '本地未检测到'})`}
                              >
                                #{idx + 1} {shortName.slice(0, 14)} · {it.strength}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      {entryKind === 'workflow' && wfModels.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {wfModels.slice(0, 4).map((m, idx) => {
                            const ok = isLocalModelInstalled(m);
                            const shortName = m.split(/[\\/]/).pop() || m;
                            return (
                              <span
                                key={`${m}-${idx}`}
                                className={`pill ${ok ? 'pill-emerald' : 'pill-slate'}`}
                                title={`${m} (${ok ? '本地已有' : '本地未检测到'})`}
                              >
                                {shortName.slice(0, 18)}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      {entryKind === 'prompt' && entry.samplePrompt && (
                        <div
                          style={{
                            fontSize: 11,
                            lineHeight: 1.45,
                            color: 'var(--text-secondary)',
                            background: 'var(--glass-bg)',
                            border: '1px solid var(--border-glow)',
                            borderRadius: 8,
                            padding: '6px 8px',
                            display: '-webkit-box',
                            WebkitLineClamp: 3,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                            wordBreak: 'break-word'
                          }}
                          title={entry.samplePrompt}
                        >
                          {entry.samplePrompt}
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 6, marginTop: 'auto', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${isLiked ? 'btn-danger' : ''}`}
                          onClick={() => void handleLikeHallEntry(entry)}
                          title="点赞支持"
                        >
                          <Heart size={11} fill={isLiked ? 'currentColor' : 'none'} />{' '}
                          {entry.likes || 0}
                        </button>

                        {entryKind === 'workflow' ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              style={{ flex: 1 }}
                              disabled={loadingWorkflowId === entry.id}
                              onClick={() => void handleLoadCommunityWorkflow(entry, 'studio')}
                            >
                              <Play size={11} />
                              {loadingWorkflowId === entry.id ? '载入中...' : '载入创作区'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={loadingWorkflowId === entry.id}
                              onClick={() => void handleLoadCommunityWorkflow(entry, 'preset')}
                            >
                              <BookmarkPlus size={11} /> 存为预设
                            </button>
                          </>
                        ) : entryKind === 'prompt' ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              style={{ flex: 1 }}
                              onClick={() => {
                                if (!entry.samplePrompt) return;
                                onApplyPromptToStudio({
                                  mode: 'append',
                                  positive: entry.samplePrompt,
                                  negative: entry.negativePrompt
                                });
                                onNotify(`已叠加「${entry.name}」到当前提示词`);
                              }}
                              title="追加到当前工作流正向提示词末尾（适合光影/构图/画风预设）"
                            >
                              <Plus size={11} /> 追加叠加
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                if (!entry.samplePrompt) return;
                                onApplyPromptToStudio({
                                  mode: 'replace',
                                  positive: entry.samplePrompt,
                                  negative: entry.negativePrompt
                                });
                                onNotify(`已替换注入「${entry.name}」到创作区`);
                              }}
                            >
                              替换
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={savingPromptId === entry.id}
                              onClick={() => void handleSaveCommunityPrompt(entry)}
                              title="保存到 Prompt Forge 本地词库"
                            >
                              <BookmarkPlus size={11} /> 存词库
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                void navigator.clipboard.writeText(entry.samplePrompt || '');
                                onNotify('已复制提示词内容');
                              }}
                              title="复制提示词"
                            >
                              <Copy size={11} />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ flex: 1 }}
                              onClick={() => onApplyRecipeToStudio(entry)}
                            >
                              直接试用
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              style={{ flex: 1 }}
                              disabled={installingHallId === entry.id}
                              onClick={() => void handleInstallHallEntry(entry)}
                            >
                              <Download size={11} />
                              {installingHallId === entry.id ? '收藏中...' : '收藏到本地'}
                            </button>
                          </>
                        )}

                        {hallCanDelete && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={deletingHallId === entry.id}
                            onClick={() => void handleDeleteHallEntry(entry)}
                            title="管理员：从社区大厅永久下架删除此内容"
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Unified 3-Mode Community Share Modal */}
      {submitModalOpen && (
        <div
          className="recipe-modal-backdrop"
          onClick={() => !submittingHall && setSubmitModalOpen(false)}
        >
          <div className="card hall-submit-modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Send size={15} color="#ec4899" />
                投稿分享到社区（自动脱敏本地路径）
              </span>
              <span className="pill pill-cyan">
                {hallSourceMode === 'api' && hallApiInput.trim()
                  ? '通道：自定义社区 API 直传'
                  : hallTokenInput.trim()
                    ? '通道：GitHub API 自动提交 Issue'
                    : '通道：浏览器预填 GitHub Issue'}
              </span>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`chip-btn ${submitKind === 'workflow' ? 'active' : ''}`}
                onClick={() => {
                  setSubmitKind('workflow');
                  if (!submitGroup || submitGroup === '社区投稿') setSubmitGroup('工作流分享');
                }}
              >
                <FileJson size={12} /> 分享工作流 (.json)
              </button>
              <button
                type="button"
                className={`chip-btn ${submitKind === 'recipe' ? 'active' : ''}`}
                onClick={() => {
                  setSubmitKind('recipe');
                  if (submitItems.length === 0) populateRecipeDraft();
                }}
              >
                <Layers size={12} /> 分享配方方案 (LoRA)
              </button>
              <button
                type="button"
                className={`chip-btn ${submitKind === 'prompt' ? 'active' : ''}`}
                onClick={() => {
                  setSubmitKind('prompt');
                  void window.workbench.listUserPrompts().then(setLocalUserPrompts).catch(() => {});
                }}
              >
                <Sparkles size={12} /> 分享提示词 / 光影构图预设
              </button>
            </div>

            {submitKind === 'workflow' && (
              <div className="card-soft" style={{ gap: 8, padding: 10 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!activeRawWorkflow || submitWfBusy}
                    onClick={() =>
                      activeRawWorkflow &&
                      void prepareWorkflowForSubmit(activeRawWorkflow, activeOverrides, {
                        name: activePreset?.name,
                        description: activePreset?.description,
                        category: activePreset?.category,
                        baseModel: activePreset?.baseModel
                      })
                    }
                  >
                    <Wand2 size={11} /> 载入当前工作台工作流
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={submitWfBusy}
                    onClick={async () => {
                      const picked = await window.workbench.pickWorkflowFile();
                      if (picked?.raw) {
                        const fileName = picked.filePath.split(/[\\/]/).pop()?.replace(/\.json$/i, '');
                        await prepareWorkflowForSubmit(picked.raw, undefined, { name: fileName });
                      }
                    }}
                  >
                    <FolderOpen size={11} /> 选择本地 .json 文件
                  </button>
                  {allLocalPresets.length > 0 && (
                    <select
                      className="select"
                      style={{ flex: 1, minWidth: 180, padding: '4px 8px', fontSize: 11.5 }}
                      value={submitWfPresetId}
                      disabled={submitWfBusy}
                      onChange={async (e) => {
                        const pickedId = e.target.value;
                        setSubmitWfPresetId(pickedId);
                        const preset = allLocalPresets.find((p) => p.id === pickedId);
                        if (!preset) return;
                        try {
                          const loaded = await window.workbench.loadWorkflowFile(preset.filePath);
                          await prepareWorkflowForSubmit(loaded.raw, undefined, {
                            name: preset.name,
                            description: preset.description,
                            category: preset.category,
                            baseModel: preset.baseModel
                          });
                        } catch (err) {
                          onNotify(
                            `读取预设文件失败: ${err instanceof Error ? err.message : String(err)}`
                          );
                        }
                      }}
                    >
                      <option value="">-- 或从本地/内置预设导入 --</option>
                      {allLocalPresets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.badge})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {submitPreparedWf ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                    <span className="pill pill-emerald">
                      已自动脱敏 · {submitPreparedWf.nodeCount} 节点 · 依赖{' '}
                      {submitPreparedWf.requiredModels.length} 模型
                    </span>
                    {submitPreparedWf.report.removedPrivateLoras.length > 0 && (
                      <span className="pill pill-amber">
                        已剥离扩展 LoRA {submitPreparedWf.report.removedPrivateLoras.length} 支
                      </span>
                    )}
                    {submitPreparedWf.report.scrubbedPathCount > 0 && (
                      <span className="pill pill-cyan">
                        已清洗本地路径 {submitPreparedWf.report.scrubbedPathCount} 处
                      </span>
                    )}
                  </div>
                ) : (
                  <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>
                    {submitWfBusy
                      ? '正在解析并脱敏工作流...'
                      : '请选择上方任一来源载入工作流（将自动剥离本机路径与扩展 LoRA）。'}
                  </div>
                )}
              </div>
            )}

            {submitKind === 'recipe' && customRecipes.length + privateRecipes.length > 0 && (
              <div className="field">
                <label>快速导入本地已有配方</label>
                <select
                  className="select"
                  value={submitSourceId}
                  onChange={(e) => {
                    const picked = [...customRecipes, ...privateRecipes].find(
                      (r) => r.id === e.target.value
                    );
                    if (picked) populateRecipeDraft(picked);
                  }}
                >
                  <option value="">-- 请选择本地方案作为投稿草稿 --</option>
                  {customRecipes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.targetFamily.toUpperCase()} · {r.items.length} 支)
                    </option>
                  ))}
                  {privateRecipes.map((r) => (
                    <option key={r.id} value={r.id}>
                      [扩展] {r.name} ({r.targetFamily.toUpperCase()} · {r.items.length} 支)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {submitKind === 'prompt' && (
              <div className="card-soft" style={{ gap: 8, padding: 10 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  {Boolean(activeRawWorkflow) && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={async () => {
                        try {
                          const prep = await window.workbench.prepareCommunityWorkflow({
                            rawWorkflow: activeRawWorkflow,
                            overrides: activeOverrides
                          });
                          if (prep.positivePrompt) setSubmitPrompt(prep.positivePrompt);
                          if (prep.negativePrompt) setSubmitNegativePrompt(prep.negativePrompt);
                          if (!submitName.trim() && activePreset?.name) {
                            setSubmitName(`${activePreset.name} 提示词预设`);
                          }
                          onNotify('已提取当前工作台提示词');
                        } catch (err) {
                          onNotify(
                            `提取提示词失败: ${err instanceof Error ? err.message : String(err)}`
                          );
                        }
                      }}
                    >
                      <Wand2 size={11} /> 提取当前工作台提示词
                    </button>
                  )}
                  {localUserPrompts.length > 0 && (
                    <select
                      className="select"
                      style={{ flex: 1, minWidth: 180, padding: '4px 8px', fontSize: 11.5 }}
                      value={submitUserPromptId}
                      onChange={(e) => {
                        const pid = e.target.value;
                        setSubmitUserPromptId(pid);
                        const found = localUserPrompts.find((p) => p.id === pid);
                        if (!found) return;
                        setSubmitName(found.name);
                        setSubmitPromptKind(found.kind);
                        setSubmitPromptCategory(found.cat || '光影风格');
                        setSubmitPrompt(found.tags);
                        setSubmitNegativePrompt(found.negative || '');
                        setSubmitDesc(found.desc || '');
                        setSubmitAspectRatio(found.ratio || '');
                        setSubmitAuthor(found.author || '');
                        setSubmitNsfw(Boolean(found.isNsfw));
                      }}
                    >
                      <option value="">-- 从我的 Prompt Forge 词库导入 --</option>
                      {localUserPrompts.map((p) => (
                        <option key={p.id} value={p.id}>
                          [{p.kind === 'preset' ? '预设' : '模板'}] {p.name} ({p.cat})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600 }}>类型：</span>
                  <button
                    type="button"
                    className={`chip-btn ${submitPromptKind === 'preset' ? 'active' : ''}`}
                    onClick={() => setSubmitPromptKind('preset')}
                  >
                    局部风格 / 光影 / 构图预设
                  </button>
                  <button
                    type="button"
                    className={`chip-btn ${submitPromptKind === 'template' ? 'active' : ''}`}
                    onClick={() => setSubmitPromptKind('template')}
                  >
                    完整提示词模板
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  {PROMPT_CATEGORY_SUGGESTIONS.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`chip-btn ${submitPromptCategory === cat ? 'active' : ''}`}
                      onClick={() => {
                        setSubmitPromptCategory(cat);
                        setSubmitGroup(cat);
                      }}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="field-row">
              <div className="field">
                <label>名称 *</label>
                <input
                  className="input"
                  value={submitName}
                  onChange={(e) => setSubmitName(e.target.value)}
                  placeholder={
                    submitKind === 'workflow'
                      ? '例如：Krea2 原生双阶段人像工作流'
                      : submitKind === 'prompt'
                        ? '例如：丁达尔逆光柔焦光影预设'
                        : '例如：白垩纪水彩薄涂人像组合'
                  }
                />
              </div>
              {submitKind === 'workflow' ? (
                <div className="field">
                  <label>工作流分类 *</label>
                  <select
                    className="select"
                    value={submitWfCategory}
                    onChange={(e) => setSubmitWfCategory(e.target.value as WorkflowCategory)}
                  >
                    <option value="txt2img">文生图 (txt2img)</option>
                    <option value="img2img">图生图 (img2img)</option>
                    <option value="edit">图像编辑 (edit)</option>
                    <option value="replace">换装/换人 (replace)</option>
                    <option value="video">视频生成 (video)</option>
                    <option value="moss">MOSS 构图 (moss)</option>
                  </select>
                </div>
              ) : (
                <div className="field">
                  <label>适用底模系列 *</label>
                  <select
                    className="select"
                    value={submitFamily}
                    onChange={(e) => setSubmitFamily(e.target.value as 'krea2' | 'moss')}
                  >
                    <option value="krea2">Krea2 / 通用</option>
                    <option value="moss">MOSS</option>
                  </select>
                </div>
              )}
            </div>

            <div className="field-row">
              <div className="field">
                <label>作者署名</label>
                <input
                  className="input"
                  value={submitAuthor}
                  onChange={(e) => setSubmitAuthor(e.target.value)}
                  placeholder="你的群昵称 / GitHub ID"
                />
              </div>
              {submitKind === 'prompt' ? (
                <div className="field">
                  <label>分类 / 推荐画幅</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      value={submitPromptCategory}
                      onChange={(e) => setSubmitPromptCategory(e.target.value)}
                      placeholder="光影风格 / 构图运镜"
                    />
                    <input
                      className="input"
                      style={{ width: 88 }}
                      value={submitAspectRatio}
                      onChange={(e) => setSubmitAspectRatio(e.target.value)}
                      placeholder="3:4"
                    />
                  </div>
                </div>
              ) : (
                <div className="field">
                  <label>推荐分组</label>
                  <input
                    className="input"
                    value={submitGroup}
                    onChange={(e) => setSubmitGroup(e.target.value)}
                    placeholder="例如：二次元画风 / 质感增强"
                  />
                </div>
              )}
            </div>

            <div className="field-row">
              <div className="field">
                <label>推荐底模文件名</label>
                <input
                  className="input"
                  value={submitBaseModel}
                  onChange={(e) => setSubmitBaseModel(e.target.value)}
                  placeholder="例如：krea2_fp8_scaled.safetensors"
                />
              </div>
              <div className="field">
                <label>标签（逗号分隔）</label>
                <input
                  className="input"
                  value={submitTags}
                  onChange={(e) => setSubmitTags(e.target.value)}
                  placeholder="例如：光影, 构图, 厚涂"
                />
              </div>
            </div>

            <div className="field">
              <label>适用场景与使用说明</label>
              <textarea
                className="textarea"
                rows={2}
                value={submitDesc}
                onChange={(e) => setSubmitDesc(e.target.value)}
                placeholder="说明适用题材、推荐参数区间或搭配技巧..."
              />
            </div>

            {submitKind === 'recipe' && (
              <div className="field">
                <label>脱敏后的 LoRA 串联预览（{submitItems.length} 支）</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {submitItems.length === 0 ? (
                    <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>
                      暂无 LoRA 项，请先在上方选择一条本地配方。
                    </span>
                  ) : (
                    submitItems.map((it, idx) => (
                      <span key={`${it.lora}-${idx}`} className="pill pill-violet tabular">
                        #{idx + 1} {it.lora.split(/[\\/]/).pop()} · {it.strength}
                      </span>
                    ))
                  )}
                </div>
              </div>
            )}

            <div className="field">
              <label>
                {submitKind === 'prompt' ? '正向提示词 / 预设词条 *' : '示例提示词（可选）'}
              </label>
              <textarea
                className="textarea"
                rows={submitKind === 'prompt' ? 4 : 2}
                value={submitPrompt}
                onChange={(e) => setSubmitPrompt(e.target.value)}
                placeholder={
                  submitKind === 'prompt'
                    ? '填入可叠加的光影、构图、画风词条或完整提示词模板...'
                    : undefined
                }
              />
            </div>

            {submitKind === 'prompt' && (
              <div className="field">
                <label>配套负向提示词（可选）</label>
                <textarea
                  className="textarea"
                  rows={2}
                  value={submitNegativePrompt}
                  onChange={(e) => setSubmitNegativePrompt(e.target.value)}
                  placeholder="若预设配套特定负向词可填写在此..."
                />
              </div>
            )}

            <div className="switch-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                {(submitPreviewPath || /^https?:\/\//i.test(submitPreviewUrl.trim())) && (
                  <img
                    src={
                      submitPreviewPath
                        ? toMediaUrl(submitPreviewPath)
                        : toHubImgUrl(submitPreviewUrl.trim())
                    }
                    alt="展示图预览"
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 6,
                      objectFit: 'cover',
                      border: '1px solid var(--border-glow)',
                      flexShrink: 0
                    }}
                  />
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>展示图预览（自动压缩 · 支持 4K 原图）</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                    {submitPreviewPath
                      ? `已选：${submitPreviewPath.split(/[\\/]/).pop()}（管理员或自定义 API 自动直传；普通 GitHub 投稿会复制图片到剪贴板，打开页按 Ctrl+V 粘贴）`
                      : '本地选图会自动压缩：管理员/API 模式自动上传，普通群友 GitHub 投稿打开网页后按 Ctrl+V 粘贴即可'}
                  </div>
                </div>
              </div>
              <div style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    const p = await window.workbench.pickRecipePreviewImage();
                    if (p) setSubmitPreviewPath(p);
                  }}
                >
                  <ImageIcon size={12} /> 选择展示图
                </button>
                {(submitPreviewPath || submitPreviewUrl) && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      setSubmitPreviewPath('');
                      setSubmitPreviewUrl('');
                    }}
                  >
                    清除
                  </button>
                )}
              </div>
            </div>

            <div className="field">
              <label>展示图外链 URL（可选，支持图床 / GitHub 链接）</label>
              <input
                className="input"
                value={submitPreviewUrl}
                onChange={(e) => setSubmitPreviewUrl(e.target.value)}
                placeholder="https://...（若无本地截图，也可直接贴图床链接）"
              />
            </div>

            <div className="switch-row">
              <div>
                <div style={{ fontSize: 12, fontWeight: 600 }}>标记为成人 / R18 向内容</div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  勾选后未启用 R18 私密板块的用户将自动隐藏该投稿卡片
                </div>
              </div>
              <ToggleSwitch checked={submitNsfw} onChange={setSubmitNsfw} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn"
                disabled={submittingHall}
                onClick={() => setSubmitModalOpen(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canConfirmSubmit}
                onClick={() => void handleSubmitToHall()}
              >
                <Send size={12} /> {submittingHall ? '提交中...' : '确认脱敏并投稿'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image lightbox */}
      {lightboxSrc && (
        <div
          className="recipe-modal-backdrop"
          onClick={() => setLightboxSrc(null)}
        >
          <div
            style={{
              maxWidth: '88vw',
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              alignItems: 'center'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxSrc.src}
              alt={lightboxSrc.title}
              style={{
                maxWidth: '86vw',
                maxHeight: '80vh',
                borderRadius: 12,
                objectFit: 'contain'
              }}
            />
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', color: '#fff', fontSize: 13 }}>
              <span>{lightboxSrc.title}</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setLightboxSrc(null)}
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
