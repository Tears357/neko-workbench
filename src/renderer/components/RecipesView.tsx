import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileJson,
  FolderPlus,
  Globe,
  GripVertical,
  Heart,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import type {
  CustomRecipe,
  LoraRecipe,
  LoraRecipeItem,
  ModelScanResult,
  OnlineRecipeHallEntry,
  OnlineRecipeHallResult,
  PendingHallSubmission,
  PrivacyConfig,
  PrivateAddonState,
  SanitizeReport,
  WorkflowOverrides,
  WorkflowPreset
} from '../../shared/types';
import { PrivacyMedia } from './PrivacyMedia';
import { SectionLabel, ToggleSwitch, toMediaUrl } from './ui';

interface Props {
  addon: PrivateAddonState | null;
  customRecipes: CustomRecipe[];
  recipeGroups: string[];
  modelScan: ModelScanResult | null;
  recipeHallRepo: string;
  recipeHallApiUrl: string;
  recipeHallToken: string;
  privacy?: PrivacyConfig;
  bossKeyActive: boolean;
  activePreset: WorkflowPreset | null;
  activeRawWorkflow: unknown;
  activeOverrides: WorkflowOverrides;
  onApplyRecipeToStudio: (recipe: LoraRecipe) => void;
  onDeleteCustomRecipe: (id: string) => void;
  onRecipesUpdated: (recipes: CustomRecipe[], groups?: string[]) => void;
  onSaveHallRepo: (repoSlug: string) => void;
  onSaveHallConfig: (patch: {
    recipeHallRepo?: string;
    recipeHallApiUrl?: string;
    recipeHallToken?: string;
  }) => void;
  onNotify: (msg: string) => void;
}

function normalizeLoraKey(raw: string): string {
  return String(raw || '')
    .replace(/\\/g, '/')
    .trim()
    .toLowerCase();
}

function toHubImgUrl(rawUrl?: string, cacheBust?: number): string {
  if (!rawUrl) return '';
  return `neko-media://hub-img/?url=${encodeURIComponent(rawUrl)}${cacheBust ? `&t=${cacheBust}` : ''}`;
}

export const RecipesView: React.FC<Props> = ({
  addon,
  customRecipes,
  recipeGroups,
  modelScan,
  recipeHallRepo,
  recipeHallApiUrl,
  recipeHallToken,
  privacy,
  bossKeyActive,
  activePreset,
  activeRawWorkflow,
  activeOverrides,
  onApplyRecipeToStudio,
  onDeleteCustomRecipe,
  onRecipesUpdated,
  onSaveHallRepo,
  onSaveHallConfig,
  onNotify
}) => {
  const [subTab, setSubTab] = useState<'local' | 'hall'>('local');
  const [selectedGroup, setSelectedGroup] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Group management
  const [addingGroupOpen, setAddingGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [renamingGroup, setRenamingGroup] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Drag & drop reorder
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // Lightbox preview & editing modal
  const [lightboxSrc, setLightboxSrc] = useState<{ src: string; title: string } | null>(null);
  const [editingRecipe, setEditingRecipe] = useState<CustomRecipe | null>(null);
  const [editItemsDraft, setEditItemsDraft] = useState<LoraRecipeItem[]>([]);

  // Online hall state
  const [hallSourceMode, setHallSourceMode] = useState<'github' | 'api'>(
    recipeHallApiUrl ? 'api' : 'github'
  );
  const [hallRepoInput, setHallRepoInput] = useState(recipeHallRepo);
  const [hallApiInput, setHallApiInput] = useState(recipeHallApiUrl);
  const [hallTokenInput, setHallTokenInput] = useState(recipeHallToken);
  const [hallShowToken, setHallShowToken] = useState(false);
  const [hallData, setHallData] = useState<OnlineRecipeHallResult | null>(null);
  const [hallLoading, setHallLoading] = useState(false);
  const [hallSearch, setHallSearch] = useState('');
  const [hallFamilyFilter, setHallFamilyFilter] = useState<'all' | 'krea2' | 'moss'>('all');
  const [hallSort, setHallSort] = useState<'default' | 'matched' | 'newest' | 'likes'>('default');
  const [hallSaveGroup, setHallSaveGroup] = useState('');
  const [installingHallId, setInstallingHallId] = useState<string | null>(null);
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

  // Submission modal state
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submittingHall, setSubmittingHall] = useState(false);
  const [submitSourceId, setSubmitSourceId] = useState('');
  const [submitName, setSubmitName] = useState('');
  const [submitFamily, setSubmitFamily] = useState<'krea2' | 'moss'>('krea2');
  const [submitBaseModel, setSubmitBaseModel] = useState('');
  const [submitGroup, setSubmitGroup] = useState('社区投稿');
  const [submitAuthor, setSubmitAuthor] = useState('');
  const [submitDesc, setSubmitDesc] = useState('');
  const [submitPrompt, setSubmitPrompt] = useState('');
  const [submitTags, setSubmitTags] = useState('');
  const [submitItems, setSubmitItems] = useState<LoraRecipeItem[]>([]);
  const [submitPreviewPath, setSubmitPreviewPath] = useState('');
  const [submitPreviewUrl, setSubmitPreviewUrl] = useState('');
  const [submitNsfw, setSubmitNsfw] = useState(false);

  const [lastSanitize, setLastSanitize] = useState<{
    filePath?: string;
    checklistPath?: string;
    report: SanitizeReport;
  } | null>(null);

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

  const localLoraKeys = useMemo(() => {
    const set = new Set<string>();
    for (const item of modelScan?.items || []) {
      if (item.category !== 'loras') continue;
      const full = normalizeLoraKey(item.relativePath || item.name);
      const base = normalizeLoraKey(item.name);
      if (full) set.add(full);
      if (base) set.add(base);
    }
    return set;
  }, [modelScan]);

  const isLocalLoraInstalled = (loraPath: string): boolean => {
    const norm = normalizeLoraKey(loraPath);
    const stem = norm.split('/').pop() || norm;
    return localLoraKeys.has(norm) || localLoraKeys.has(stem);
  };

  const hasAutoGroupCandidates = useMemo(() => {
    return customRecipes.some(
      (r) =>
        (!r.group || !r.group.trim()) &&
        /^\s*(?:【[^【】]{1,20}】|\[[^\[\]]{1,20}\])\s*/.test(r.name || '')
    );
  }, [customRecipes]);

  const pinnedCount = useMemo(
    () => customRecipes.filter((r) => Boolean(r.pinned)).length,
    [customRecipes]
  );

  const ungroupedCount = useMemo(
    () => customRecipes.filter((r) => !r.group || !r.group.trim()).length,
    [customRecipes]
  );

  // Ordered display: pinned items first while preserving relative order inside pinned / unpinned
  const sortedRecipes = useMemo(() => {
    const pinned = customRecipes.filter((r) => r.pinned);
    const rest = customRecipes.filter((r) => !r.pinned);
    return [...pinned, ...rest];
  }, [customRecipes]);

  const filteredCustomRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedRecipes.filter((rec) => {
      if (selectedGroup === 'PINNED' && !rec.pinned) return false;
      if (selectedGroup === 'UNGROUPED' && rec.group && rec.group.trim()) return false;
      if (
        selectedGroup !== 'ALL' &&
        selectedGroup !== 'PINNED' &&
        selectedGroup !== 'UNGROUPED' &&
        rec.group !== selectedGroup
      ) {
        return false;
      }
      if (!q) return true;
      return (
        rec.name.toLowerCase().includes(q) ||
        (rec.description || '').toLowerCase().includes(q) ||
        (rec.group || '').toLowerCase().includes(q) ||
        rec.items.some((it) => it.lora.toLowerCase().includes(q))
      );
    });
  }, [sortedRecipes, selectedGroup, searchQuery]);

  const filteredPrivateRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return privateRecipes;
    return privateRecipes.filter(
      (rec) =>
        rec.name.toLowerCase().includes(q) ||
        (rec.description || '').toLowerCase().includes(q) ||
        rec.items.some((it) => it.lora.toLowerCase().includes(q))
    );
  }, [privateRecipes, searchQuery]);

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
      onNotify(`加载方案大厅失败: ${err instanceof Error ? err.message : String(err)}`);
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
    if (subTab === 'hall' && !hallData && !hallLoading) {
      void fetchHall(false);
    }
    if (subTab === 'hall') {
      void syncHallAdminPermission();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab]);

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
      if (hallFamilyFilter !== 'all' && entry.targetFamily !== hallFamilyFilter) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        (entry.description || '').toLowerCase().includes(q) ||
        (entry.author || '').toLowerCase().includes(q) ||
        (entry.group || '').toLowerCase().includes(q) ||
        (entry.tags || []).some((t) => t.toLowerCase().includes(q)) ||
        entry.items.some((it) => it.lora.toLowerCase().includes(q))
      );
    });
    const sorted = [...list];
    if (hallSort === 'matched') {
      sorted.sort((a, b) => {
        const ra = a.items.filter((it) => isLocalLoraInstalled(it.lora)).length / Math.max(1, a.items.length);
        const rb = b.items.filter((it) => isLocalLoraInstalled(it.lora)).length / Math.max(1, b.items.length);
        return rb - ra;
      });
    } else if (hallSort === 'newest') {
      sorted.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
    } else if (hallSort === 'likes') {
      sorted.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    }
    return sorted;
  }, [hallData, hallSearch, hallFamilyFilter, hallSort, privacy?.nsfwVaultEnabled, bossKeyActive, localLoraKeys]);

  const openSubmitModalWithRecipe = (rec?: CustomRecipe | LoraRecipe) => {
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
      setSubmitSourceId('');
      setSubmitName('');
      setSubmitFamily('krea2');
      setSubmitBaseModel('');
      setSubmitGroup('社区投稿');
      setSubmitAuthor('');
      setSubmitDesc('');
      setSubmitPrompt('');
      setSubmitTags('');
      setSubmitItems([]);
      setSubmitPreviewPath('');
      setSubmitPreviewUrl('');
      setSubmitNsfw(false);
    }
    setSubmitModalOpen(true);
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
        `确定要从社区方案大厅下架并永久删除「${entry.name}」吗？所有用户刷新后将不再看到此方案。`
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
      onNotify('请填写方案名称');
      return;
    }
    if (submitItems.length === 0) {
      onNotify('请先在下拉框选择一个本地方案（或添加至少 1 支 LoRA）');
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
          name: submitName.trim(),
          targetFamily: submitFamily,
          baseModel: submitBaseModel.trim() || undefined,
          description: submitDesc.trim(),
          items: submitItems,
          samplePrompt: submitPrompt.trim() || undefined,
          group: submitGroup.trim() || '社区投稿',
          author: submitAuthor.trim() || '匿名猫友',
          tags,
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

  const handleAddGroup = async () => {
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    if (recipeGroups.includes(trimmed)) {
      setSelectedGroup(trimmed);
      setNewGroupName('');
      setAddingGroupOpen(false);
      return;
    }
    const nextGroups = await window.workbench.saveRecipeGroups([...recipeGroups, trimmed]);
    onRecipesUpdated(customRecipes, nextGroups);
    setSelectedGroup(trimmed);
    setNewGroupName('');
    setAddingGroupOpen(false);
    onNotify(`已新建分组: ${trimmed}`);
  };

  const handleConfirmRenameGroup = async (oldName: string) => {
    const trimmed = renameDraft.trim();
    if (!trimmed || trimmed === oldName) {
      setRenamingGroup(null);
      return;
    }
    const res = await window.workbench.renameRecipeGroup(oldName, trimmed);
    onRecipesUpdated(res.recipes, res.groups);
    if (selectedGroup === oldName) setSelectedGroup(trimmed);
    setRenamingGroup(null);
    onNotify(`分组已重命名为: ${trimmed}`);
  };

  const handleDeleteGroup = async (groupName: string) => {
    const res = await window.workbench.deleteRecipeGroup(groupName);
    onRecipesUpdated(res.recipes, res.groups);
    if (selectedGroup === groupName) setSelectedGroup('ALL');
    onNotify(`已移除分组「${groupName}」（组内配方已保留为未分组）`);
  };

  const handleAutoGroup = async () => {
    const res = await window.workbench.autoGroupBracketRecipes();
    onRecipesUpdated(res.recipes, res.groups);
    onNotify(
      res.changedCount > 0
        ? `已自动归类 ${res.changedCount} 套配方到对应分组`
        : '没有发现带【分组】前缀的未归类配方'
    );
  };

  const handleTogglePin = async (rec: CustomRecipe) => {
    const nextRecipe: CustomRecipe = {
      ...rec,
      pinned: !rec.pinned
    };
    const nextList = await window.workbench.saveCustomRecipe(nextRecipe);
    onRecipesUpdated(nextList);
    onNotify(nextRecipe.pinned ? `已置顶方案: ${rec.name}` : `已取消置顶: ${rec.name}`);
  };

  const handleMoveFront = async (recId: string) => {
    const curIds = sortedRecipes.map((r) => r.id);
    const idx = curIds.indexOf(recId);
    if (idx <= 0) return;
    const nextIds = [recId, ...curIds.filter((id) => id !== recId)];
    const reordered = await window.workbench.reorderCustomRecipes(nextIds);
    onRecipesUpdated(reordered);
    onNotify('已前置该方案');
  };

  const handleDropReorder = async (targetId: string) => {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      setDragOverId(null);
      return;
    }
    const visibleIds = sortedRecipes.map((r) => r.id);
    const fromIdx = visibleIds.indexOf(draggingId);
    const toIdx = visibleIds.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) {
      setDraggingId(null);
      setDragOverId(null);
      return;
    }
    const nextIds = [...visibleIds];
    const [moved] = nextIds.splice(fromIdx, 1);
    const insertAt = nextIds.indexOf(targetId);
    nextIds.splice(insertAt < 0 ? toIdx : insertAt, 0, moved);
    setDraggingId(null);
    setDragOverId(null);
    const reordered = await window.workbench.reorderCustomRecipes(nextIds);
    onRecipesUpdated(reordered);
    onNotify('已更新方案排序');
  };

  const handlePickAndSetPreview = async (recipeId: string) => {
    try {
      const imgPath = await window.workbench.pickRecipePreviewImage();
      if (!imgPath) return;
      const updated = await window.workbench.setRecipePreviewImage(recipeId, imgPath);
      onRecipesUpdated(updated);
      if (editingRecipe && editingRecipe.id === recipeId) {
        const refreshed = updated.find((r) => r.id === recipeId);
        if (refreshed) setEditingRecipe(refreshed);
      }
      onNotify('已更新方案展示图');
    } catch (err) {
      onNotify(`设置展示图失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleClearPreview = async (recipeId: string) => {
    const updated = await window.workbench.setRecipePreviewImage(recipeId, '');
    onRecipesUpdated(updated);
    if (editingRecipe && editingRecipe.id === recipeId) {
      const refreshed = updated.find((r) => r.id === recipeId);
      if (refreshed) setEditingRecipe(refreshed);
    }
    onNotify('已清除方案展示图');
  };

  const handleImportRecipes = async () => {
    const res = await window.workbench.importRecipesFromFiles();
    if (res.canceled) return;
    onRecipesUpdated(res.recipes, res.groups);
    onNotify(
      `成功导入 ${res.importedCount} 套方案` +
        (res.skippedCount > 0 ? `（跳过 ${res.skippedCount} 项无效格式）` : '')
    );
  };

  const handleShareRecipeJson = async (rec: LoraRecipe | CustomRecipe) => {
    const res = await window.workbench.exportShareableRecipeJson({
      recipe: rec,
      includePreview: Boolean(rec.previewImage)
    });
    if (!res.canceled && res.filePath) {
      onNotify(`已导出可分享配方包: ${res.filePath}`);
    }
  };

  const handleSaveEditedRecipe = async () => {
    if (!editingRecipe || !editingRecipe.name.trim()) return;
    const normalizedItems = editItemsDraft.map((it, idx) => ({
      index: idx + 1,
      lora: it.lora,
      strength: Number(it.strength)
    }));
    const updated: CustomRecipe = {
      ...editingRecipe,
      name: editingRecipe.name.trim(),
      group: editingRecipe.group?.trim() || undefined,
      description: editingRecipe.description.trim(),
      baseModel: editingRecipe.baseModel?.trim() || undefined,
      samplePrompt: editingRecipe.samplePrompt?.trim() || undefined,
      items: normalizedItems
    };
    const nextList = await window.workbench.saveCustomRecipe(updated);
    const nextGroups = await window.workbench.listRecipeGroups();
    onRecipesUpdated(nextList, nextGroups);
    setEditingRecipe(null);
    onNotify(`已保存方案修改: ${updated.name}`);
  };

  const handleClonePrivateRecipe = async (rec: LoraRecipe) => {
    const now = Date.now();
    const cloned: CustomRecipe = {
      ...rec,
      id: `custom-${now}`,
      group: rec.group || '内置精选',
      createdAt: now,
      updatedAt: now
    };
    const nextList = await window.workbench.saveCustomRecipe(cloned);
    const nextGroups = await window.workbench.listRecipeGroups();
    onRecipesUpdated(nextList, nextGroups);
    onNotify(`已复制到「我的方案库」: ${rec.name}`);
  };

  const handleInstallHallEntry = async (entry: OnlineRecipeHallEntry) => {
    setInstallingHallId(entry.id);
    try {
      const targetGrp = hallSaveGroup.trim() || entry.group || undefined;
      const res = await window.workbench.installHallRecipe(entry, targetGrp);
      onRecipesUpdated(res.recipes, res.groups);
      onNotify(`已收藏到本地方案库: ${entry.name}`);
    } catch (err) {
      onNotify(`收藏失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setInstallingHallId(null);
    }
  };

  const handleExportBakedJson = async () => {
    if (!activeRawWorkflow) return;
    const res = await window.workbench.exportWorkflowJson({
      rawWorkflow: activeRawWorkflow,
      overrides: activeOverrides,
      suggestedName: activePreset?.id || 'workflow_baked'
    });
    if (!res.canceled && res.filePath) {
      onNotify(`已导出完整工作流: ${res.filePath}`);
    }
  };

  const handleExportSanitized = async () => {
    if (!activeRawWorkflow) return;
    const res = await window.workbench.exportSanitizedWorkflow({
      rawWorkflow: activeRawWorkflow,
      overrides: activeOverrides,
      suggestedName: activePreset?.id || 'public_workflow'
    });
    setLastSanitize({
      filePath: res.filePath,
      checklistPath: res.checklistPath,
      report: res.report
    });
    if (!res.canceled && res.filePath) {
      onNotify('已导出脱敏公开版 JSON 与模型清单');
    }
  };

  const handleExportRecipe = async (recipe: LoraRecipe | CustomRecipe, ext: 'json' | 'md') => {
    const content =
      ext === 'json'
        ? JSON.stringify(recipe, null, 2)
        : [
            `# ${recipe.name}`,
            '',
            recipe.group ? `- 分组: ${recipe.group}` : '',
            `- 适用家族: ${recipe.targetFamily}`,
            recipe.baseModel ? `- 推荐底模: \`${recipe.baseModel}\`` : '',
            `- 说明: ${recipe.description}`,
            '',
            '## LoRA 组合（按串联顺序）',
            ...recipe.items.map((it, idx) => `- #${idx + 1} \`${it.lora}\` (权重 ${it.strength})`),
            recipe.samplePrompt ? `\n## 示例提示词\n\`\`\`\n${recipe.samplePrompt}\n\`\`\`` : ''
          ]
            .filter(Boolean)
            .join('\n');

    const res = await window.workbench.exportRecipe({
      name: recipe.id || recipe.name,
      content,
      ext
    });
    if (!res.canceled && res.filePath) {
      onNotify(`已导出方案: ${res.filePath}`);
    }
  };

  return (
    <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 400px', gap: 10, minHeight: 0 }}>
      <section className="pane">
        <div className="pane-header" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={15} color="#ec4899" />
            <span>配方与方案库</span>
            <div style={{ display: 'inline-flex', gap: 4, marginLeft: 4 }}>
              <button
                type="button"
                className={`chip-btn ${subTab === 'local' ? 'active' : ''}`}
                onClick={() => setSubTab('local')}
              >
                <Layers size={11} /> 我的方案库 ({customRecipes.length + privateRecipes.length})
              </button>
              <button
                type="button"
                className={`chip-btn ${subTab === 'hall' ? 'active' : ''}`}
                onClick={() => setSubTab('hall')}
              >
                <Globe size={11} /> 社区方案大厅
                {hallData?.entries?.length ? ` (${hallData.entries.length})` : ''}
              </button>
            </div>
          </div>

          {subTab === 'local' && (
            <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
              {hasAutoGroupCandidates && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleAutoGroup()}
                  title="识别名称开头的【分组】标签自动归类"
                >
                  <Tag size={11} /> 一键按【标签】归类
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setAddingGroupOpen((v) => !v)}
              >
                <FolderPlus size={11} /> 新建分组
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void handleImportRecipes()}
              >
                <Upload size={11} /> 导入配方
              </button>
            </div>
          )}
        </div>

        <div className="pane-scroll">
          {subTab === 'local' ? (
            <>
              {/* Search & New group inline bar */}
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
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
                    placeholder="搜索方案名称、分组、说明或 LoRA 文件名..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                {addingGroupOpen && (
                  <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                    <input
                      className="input"
                      style={{ width: 150, padding: '6px 10px' }}
                      placeholder="输入新分组名..."
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleAddGroup();
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void handleAddGroup()}
                    >
                      添加
                    </button>
                  </div>
                )}
              </div>

              {/* Group filter chips */}
              <div className="recipe-group-bar">
                <button
                  type="button"
                  className={`chip-btn ${selectedGroup === 'ALL' ? 'active' : ''}`}
                  onClick={() => setSelectedGroup('ALL')}
                >
                  全部 ({customRecipes.length})
                </button>
                {pinnedCount > 0 && (
                  <button
                    type="button"
                    className={`chip-btn ${selectedGroup === 'PINNED' ? 'active' : ''}`}
                    onClick={() => setSelectedGroup('PINNED')}
                  >
                    <Pin size={10} /> 已置顶 ({pinnedCount})
                  </button>
                )}
                {recipeGroups.map((grp) => {
                  const cnt = customRecipes.filter((r) => r.group === grp).length;
                  const active = selectedGroup === grp;
                  if (renamingGroup === grp) {
                    return (
                      <div key={grp} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                        <input
                          className="input"
                          style={{ width: 110, padding: '3px 8px', fontSize: 11 }}
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleConfirmRenameGroup(grp);
                            if (e.key === 'Escape') setRenamingGroup(null);
                          }}
                          autoFocus
                        />
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => void handleConfirmRenameGroup(grp)}
                        >
                          确定
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div key={grp} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                      <button
                        type="button"
                        className={`chip-btn ${active ? 'active' : ''}`}
                        onClick={() => setSelectedGroup(grp)}
                      >
                        {grp} ({cnt})
                      </button>
                      {active && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '2px 5px' }}
                            title="重命名此分组"
                            onClick={() => {
                              setRenamingGroup(grp);
                              setRenameDraft(grp);
                            }}
                          >
                            <Edit3 size={10} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            style={{ padding: '2px 5px' }}
                            title="删除此分组（保留配方）"
                            onClick={() => void handleDeleteGroup(grp)}
                          >
                            <X size={10} />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
                {ungroupedCount > 0 && (
                  <button
                    type="button"
                    className={`chip-btn ${selectedGroup === 'UNGROUPED' ? 'active' : ''}`}
                    onClick={() => setSelectedGroup('UNGROUPED')}
                  >
                    未分组 ({ungroupedCount})
                  </button>
                )}
              </div>

              {/* Custom recipes visual gallery */}
              <SectionLabel
                title={`我的自定义方案 (${filteredCustomRecipes.length})`}
                right={
                  filteredCustomRecipes.length > 1 ? (
                    <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                      提示：按住卡片左侧手柄可自由拖拽调序，点图钉可永久置顶
                    </span>
                  ) : undefined
                }
              />
              {filteredCustomRecipes.length === 0 ? (
                <div className="card" style={{ color: 'var(--text-secondary)' }}>
                  当前筛选条件下暂无方案。可在「创作」页调好 LoRA 组合与顺序后点「存为配方」，或点右上角「导入配方」载入群友分享的 `.json`。
                </div>
              ) : (
                <div className="recipe-hall-grid">
                  {filteredCustomRecipes.map((rec, visIdx) => {
                    const isDragOver = dragOverId === rec.id && draggingId !== rec.id;
                    return (
                      <div
                        key={rec.id}
                        draggable
                        onDragStart={(e) => {
                          setDraggingId(rec.id);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', rec.id);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (draggingId && draggingId !== rec.id) {
                            setDragOverId(rec.id);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverId === rec.id) setDragOverId(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          void handleDropReorder(rec.id);
                        }}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDragOverId(null);
                        }}
                        className={`recipe-card ${isDragOver ? 'recipe-drag-over' : ''}`}
                      >
                        {/* Preview image banner */}
                        <div className="recipe-cover-box">
                          {rec.previewImage ? (
                            <>
                              <img
                                src={toMediaUrl(rec.previewImage)}
                                alt={rec.name}
                                onClick={() =>
                                  setLightboxSrc({
                                    src: toMediaUrl(rec.previewImage!),
                                    title: rec.name
                                  })
                                }
                              />
                              <div className="recipe-cover-actions">
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() =>
                                    setLightboxSrc({
                                      src: toMediaUrl(rec.previewImage!),
                                      title: rec.name
                                    })
                                  }
                                  title="查看大图"
                                >
                                  <Maximize2 size={11} />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() => void handlePickAndSetPreview(rec.id)}
                                  title="更换展示图"
                                >
                                  <ImageIcon size={11} /> 换图
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => void handleClearPreview(rec.id)}
                                  title="清除展示图"
                                >
                                  <X size={11} />
                                </button>
                              </div>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="recipe-cover-placeholder"
                              onClick={() => void handlePickAndSetPreview(rec.id)}
                            >
                              <ImageIcon size={18} />
                              <span>点击添加方案展示图</span>
                            </button>
                          )}
                          {rec.pinned && (
                            <span className="recipe-pin-badge">
                              <Pin size={10} /> 置顶
                            </span>
                          )}
                        </div>

                        <div className="recipe-card-body">
                          <div className="card-title" style={{ alignItems: 'flex-start', gap: 6 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, flex: 1 }}>
                              <span
                                className="recipe-drag-handle"
                                title="按住拖拽排序"
                              >
                                <GripVertical size={13} />
                              </span>
                              <span
                                style={{
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap'
                                }}
                                title={rec.name}
                              >
                                {rec.name}
                              </span>
                            </div>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                              {rec.group && <span className="pill pill-violet">{rec.group}</span>}
                              <span className="pill pill-emerald tabular">{rec.items.length} 支</span>
                            </div>
                          </div>

                          <div
                            style={{
                              fontSize: 11.5,
                              color: 'var(--text-secondary)',
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden'
                            }}
                          >
                            {rec.description || '自建配方快照'}
                          </div>

                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {rec.items.slice(0, 5).map((it, idx) => (
                              <span
                                key={`${it.lora}-${idx}`}
                                className="pill pill-slate tabular"
                                title={it.lora}
                              >
                                #{idx + 1} {it.strength}
                              </span>
                            ))}
                            {rec.items.length > 5 && (
                              <span className="pill pill-slate">+{rec.items.length - 5}</span>
                            )}
                          </div>

                          <div style={{ display: 'flex', gap: 5, marginTop: 'auto', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              style={{ flex: 1, minWidth: 96 }}
                              onClick={() => onApplyRecipeToStudio(rec)}
                            >
                              套用到创作区
                            </button>
                            <button
                              type="button"
                              className={`btn btn-sm ${rec.pinned ? 'btn-active-pin' : ''}`}
                              onClick={() => void handleTogglePin(rec)}
                              title={rec.pinned ? '取消置顶' : '置顶此方案'}
                            >
                              <Pin size={11} />
                            </button>
                            {visIdx > 0 && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => void handleMoveFront(rec.id)}
                                title="前置到最前面"
                              >
                                <ArrowUp size={11} />
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                setEditingRecipe({ ...rec });
                                setEditItemsDraft(rec.items.map((it) => ({ ...it })));
                              }}
                              title="编辑名称、分组与串联顺序"
                            >
                              <Edit3 size={11} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => openSubmitModalWithRecipe(rec)}
                              title="脱敏后投稿到社区方案大厅"
                            >
                              <Send size={11} /> 投稿
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => void handleShareRecipeJson(rec)}
                              title="导出带展示图的可分享配方 JSON"
                            >
                              <Share2 size={11} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => void handleExportRecipe(rec, 'md')}
                              title="导出 Markdown 配方卡"
                            >
                              MD
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => onDeleteCustomRecipe(rec.id)}
                              title="删除此配方"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Builtin / addon recipes */}
              <SectionLabel title={`扩展实测配方 (${filteredPrivateRecipes.length})`} />
              {filteredPrivateRecipes.length === 0 ? (
                <div className="card" style={{ color: 'var(--text-secondary)' }}>
                  当前未挂载外部扩展配方库。可在「创作」页调好 LoRA 组合后点击「存为配方」保存到本地方案库。
                </div>
              ) : (
                <div className="bento-pair">
                  {filteredPrivateRecipes.map((rec) => (
                    <div className="card" key={rec.id}>
                      <div className="card-title">
                        <span>{rec.name}</span>
                        <span className="pill pill-violet tabular">
                          {rec.targetFamily.toUpperCase()} · {rec.items.length} 支
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        {rec.description}
                      </div>
                      {rec.baseModel && (
                        <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                          推荐底模: {rec.baseModel}
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 6, marginTop: 'auto', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ flex: 1 }}
                          onClick={() => onApplyRecipeToStudio(rec)}
                        >
                          套用到创作区
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void handleClonePrivateRecipe(rec)}
                          title="复制到我的方案库以便分组、加展示图和排序"
                        >
                          <Plus size={11} /> 收纳编辑
                        </button>
                        {rec.samplePrompt && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              void navigator.clipboard.writeText(rec.samplePrompt || '');
                              onNotify('已复制示例提示词');
                            }}
                          >
                            <Copy size={11} /> 词
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void handleExportRecipe(rec, 'md')}
                        >
                          <Download size={11} /> 导出
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            /* Online Community Recipe Hall */
            <>
              <div className="card" style={{ gap: 8 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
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
                      className="btn btn-primary btn-sm"
                      onClick={() => openSubmitModalWithRecipe()}
                    >
                      <Send size={12} /> 投稿方案到大厅
                    </button>
                  </div>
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
                      placeholder="搜索大厅方案、作者、标签或 LoRA..."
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
                    title="社区方案排序方式"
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
                    title="收藏到本地时默认归入的分组"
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
                    已根据隐私设置隐藏 {hiddenHallNsfwCount} 条带 R18/NSFW 标记的社区方案（可在「设置 → 隐私防护」开启 R18 板块后查看）。
                  </div>
                )}
              </div>

              {reviewOpen && (
                <div className="card" style={{ gap: 10 }}>
                  <div className="card-title">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <ShieldCheck size={15} color={reviewCanModerate ? '#10b981' : '#f59e0b'} />
                      本地社区方案审核台（{hallSourceMode === 'api' ? '自定义 API 待审库' : 'GitHub 待审 Issue'}）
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
                    const busy = reviewBusyId === sub.id;
                    return (
                      <div key={sub.id} className="card-soft" style={{ gap: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 13 }}>{entry?.name || sub.title}</strong>
                            <span className="pill pill-slate">@{entry?.author || sub.submittedBy}</span>
                            {sub.issueNumber && (
                              <span className="pill pill-cyan">Issue #{sub.issueNumber}</span>
                            )}
                            {entry && (
                              <span className="pill pill-violet">
                                {entry.targetFamily.toUpperCase()} · {entry.items.length} 支
                              </span>
                            )}
                            {entry?.nsfw && <span className="pill pill-danger">R18</span>}
                            {sub.createdAt && (
                              <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>{sub.createdAt}</span>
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
                              <div style={{ width: 120, height: 120, borderRadius: 8, overflow: 'hidden', flexShrink: 0, border: '1px solid var(--border-glow)' }}>
                                <PrivacyMedia
                                  src={toHubImgUrl(entry.previewUrl)}
                                  alt={entry.name}
                                  fit="cover"
                                  masked={bossKeyActive || Boolean(entry.nsfw && privacy?.autoMaskR18Outputs !== false)}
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
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                {entry.items.map((it, idx) => (
                                  <span key={`${it.lora}-${idx}`} className="pill pill-slate tabular">
                                    #{idx + 1} {it.lora} · {it.strength}
                                  </span>
                                ))}
                              </div>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4, alignItems: 'center' }}>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  disabled={busy}
                                  onClick={() => onApplyRecipeToStudio(entry)}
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
                  正在拉取社区方案大厅索引，请稍候...
                </div>
              ) : hallData && !hallData.ok ? (
                <div className="card" style={{ color: 'var(--text-secondary)', gap: 8 }}>
                  <div style={{ fontWeight: 700, color: 'var(--accent-rose)' }}>
                    社区方案大厅拉取失败（网络超时或镜像受限）
                  </div>
                  <div style={{ fontSize: 12 }}>
                    {hallData.message || '连接社区方案大厅失败，可在「设置 → 模型下载代理」检查或点右侧重试。'}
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
                <div className="card" style={{ color: 'var(--text-secondary)', gap: 8 }}>
                  <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                    {hallData?.notPublishedYet
                      ? `当前仓库 (${hallData.repo}) 暂未发布社区方案索引`
                      : '当前筛选条件下没有匹配的社区方案'}
                  </div>
                  <div style={{ fontSize: 12 }}>
                    仓库只需提供 <code>recipes/index.json</code>，工作台会自动通过 jsDelivr / ghfast / GitHub 拉取并检测本地 LoRA 依赖。你也可以点上方「投稿方案到大厅」把你的配方贡献给群友，或填入自建社区 API 地址实现免登录直传。
                  </div>
                </div>
              ) : (
                <div className="recipe-hall-grid">
                  {filteredHallEntries.map((entry) => {
                    const matchedCount = entry.items.filter((it) =>
                      isLocalLoraInstalled(it.lora)
                    ).length;
                    const entryMasked =
                      bossKeyActive ||
                      Boolean(privacy?.maskMode && privacy.maskMode !== 'off') ||
                      Boolean(entry.nsfw && privacy?.autoMaskR18Outputs !== false);
                    const maskModeResolved =
                      privacy?.maskMode === 'mosaic' ? 'mosaic' : 'veil';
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
                              badgeText={entry.nsfw && !bossKeyActive ? 'R18 社区方案已遮罩' : '已遮罩'}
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
                              <Sparkles size={18} />
                              <span>
                                {hallCanDelete
                                  ? '点击为该方案添加展示图'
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
                                title="管理员：为该方案上传或更换展示图（官方默认/三方方案通用）"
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
                            <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                              {entry.nsfw && <span className="pill pill-danger">R18</span>}
                              <span className="pill pill-violet tabular">
                                {entry.targetFamily.toUpperCase()} · {entry.items.length} 支
                              </span>
                            </div>
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                            {entry.description || '社区分享方案'}
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {entry.group && <span className="pill pill-cyan">{entry.group}</span>}
                            <span
                              className={`pill tabular ${
                                matchedCount === entry.items.length ? 'pill-emerald' : 'pill-amber'
                              }`}
                            >
                              本地已有 {matchedCount}/{entry.items.length}
                            </span>
                            {entry.publishedAt && (
                              <span className="pill pill-slate tabular">{entry.publishedAt}</span>
                            )}
                          </div>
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

                          <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                            <button
                              type="button"
                              className={`btn btn-sm ${isLiked ? 'btn-danger' : ''}`}
                              onClick={() => void handleLikeHallEntry(entry)}
                              title="点赞此方案"
                            >
                              <Heart size={11} fill={isLiked ? 'currentColor' : 'none'} />{' '}
                              {entry.likes || 0}
                            </button>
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
                            {hallCanDelete && (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                disabled={deletingHallId === entry.id}
                                onClick={() => void handleDeleteHallEntry(entry)}
                                title="管理员：从社区方案大厅永久下架删除此方案"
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
            </>
          )}
        </div>
      </section>

      <section className="pane">
        <div className="pane-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <FileJson size={15} color="#8b5cf6" />
            工作流导出与公开脱敏中心
          </span>
        </div>

        <div className="pane-scroll">
          <div className="card">
            <div className="card-title">
              <span>当前编辑中工作流</span>
              <span className="pill pill-cyan">{activePreset ? activePreset.badge : '未加载'}</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              {activePreset
                ? activePreset.name
                : '请先在创作区、视频区或 MOSS 区打开一个工作流。'}
            </div>
            <button
              className="btn btn-primary"
              disabled={!activeRawWorkflow}
              onClick={() => void handleExportBakedJson()}
            >
              <Download size={14} /> 导出完整工作流 (.json)
            </button>
            <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
              将你在界面修改后的提示词、开关、LoRA 权重/顺序与种子烘焙回标准 ComfyUI JSON，方便自己备份或直接拖回原生画布。
            </div>
          </div>

          <div className="card">
            <div className="card-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={15} color="#10b981" />
                脱敏公开导出（分享专用）
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              自动剥离外部扩展 LoRA 槽位、清洗 Windows 本地路径泄露、检查示例图与风险开关，并附带生成一份公开模型依赖清单 (.md)。
            </div>
            <button
              className="btn btn-emerald"
              disabled={!activeRawWorkflow}
              onClick={() => void handleExportSanitized()}
            >
              <ShieldCheck size={14} /> 一键脱敏导出公开版 + 模型清单
            </button>
          </div>

          {lastSanitize && (
            <div className="card">
              <div className="card-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={14} color="#10b981" />
                  脱敏审计报告
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div>已剥离扩展 LoRA: {lastSanitize.report.removedPrivateLoras.length} 支</div>
                <div>已清洗本地路径: {lastSanitize.report.scrubbedPathCount} 处</div>
                {lastSanitize.filePath && (
                  <div style={{ fontSize: 11, color: 'var(--text-primary)' }}>
                    导出文件: {lastSanitize.filePath}
                  </div>
                )}
              </div>
              {lastSanitize.report.warnings.length > 0 && (
                <div className="alert-banner">
                  {lastSanitize.report.warnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}
              <pre
                style={{
                  margin: 0,
                  padding: 10,
                  borderRadius: 10,
                  background: 'var(--glass-well)',
                  border: '1px solid var(--border-glow)',
                  fontSize: 11,
                  maxHeight: 200,
                  overflowY: 'auto',
                  whiteSpace: 'pre-wrap'
                }}
              >
                {lastSanitize.report.modelChecklistMarkdown}
              </pre>
            </div>
          )}
        </div>
      </section>

      {/* Edit recipe modal */}
      {editingRecipe && (
        <div
          className="recipe-modal-backdrop"
          onClick={() => setEditingRecipe(null)}
        >
          <div
            className="recipe-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-title">
              <span style={{ fontSize: 15 }}>编辑配方方案</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setEditingRecipe(null)}
              >
                <X size={13} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="field">
                <label>方案名称</label>
                <input
                  className="input"
                  value={editingRecipe.name}
                  onChange={(e) =>
                    setEditingRecipe((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                  }
                />
              </div>
              <div className="field">
                <label>所属分组（可输入新分组名）</label>
                <input
                  className="input"
                  list="recipe-group-suggestions"
                  placeholder="留空则为未分组"
                  value={editingRecipe.group || ''}
                  onChange={(e) =>
                    setEditingRecipe((prev) => (prev ? { ...prev, group: e.target.value } : prev))
                  }
                />
                <datalist id="recipe-group-suggestions">
                  {recipeGroups.map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="field">
              <label>方案说明</label>
              <input
                className="input"
                value={editingRecipe.description}
                onChange={(e) =>
                  setEditingRecipe((prev) =>
                    prev ? { ...prev, description: e.target.value } : prev
                  )
                }
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10, alignItems: 'end' }}>
              <div className="field">
                <label>推荐底模</label>
                <input
                  className="input"
                  value={editingRecipe.baseModel || ''}
                  onChange={(e) =>
                    setEditingRecipe((prev) =>
                      prev ? { ...prev, baseModel: e.target.value } : prev
                    )
                  }
                />
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handlePickAndSetPreview(editingRecipe.id)}
                >
                  <ImageIcon size={12} /> {editingRecipe.previewImage ? '更换展示图' : '设置展示图'}
                </button>
                {editingRecipe.previewImage && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => void handleClearPreview(editingRecipe.id)}
                  >
                    清除图
                  </button>
                )}
              </div>
            </div>

            <div className="field">
              <label>LoRA 串联顺序与权重（#1 → #{editItemsDraft.length}）</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 190, overflowY: 'auto' }}>
                {editItemsDraft.map((item, idx) => (
                  <div
                    key={`${item.lora}-${idx}`}
                    className="card-soft"
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: '6px 8px' }}
                  >
                    <span className="pill pill-pink tabular" style={{ flexShrink: 0 }}>
                      #{idx + 1}
                    </span>
                    <span
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontSize: 11.5,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                      title={item.lora}
                    >
                      {item.lora}
                    </span>
                    <input
                      type="number"
                      className="input tabular"
                      style={{ width: 68, padding: '4px 6px', fontSize: 11.5 }}
                      step={0.05}
                      min={0}
                      max={2}
                      value={item.strength}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setEditItemsDraft((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, strength: Number.isFinite(val) ? val : 0.5 } : it
                          )
                        );
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={idx === 0}
                      onClick={() => {
                        setEditItemsDraft((prev) => {
                          const next = [...prev];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          return next;
                        });
                      }}
                      title="上移（串联更靠前）"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={idx === editItemsDraft.length - 1}
                      onClick={() => {
                        setEditItemsDraft((prev) => {
                          const next = [...prev];
                          [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                          return next;
                        });
                      }}
                      title="下移（串联更靠后）"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() =>
                        setEditItemsDraft((prev) => prev.filter((_, i) => i !== idx))
                      }
                      title="移除此 LoRA"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="field">
              <label>示例提示词（可选）</label>
              <textarea
                className="textarea"
                rows={3}
                value={editingRecipe.samplePrompt || ''}
                onChange={(e) =>
                  setEditingRecipe((prev) =>
                    prev ? { ...prev, samplePrompt: e.target.value } : prev
                  )
                }
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn"
                onClick={() => setEditingRecipe(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleSaveEditedRecipe()}
              >
                保存修改
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submit to Community Hall modal */}
      {submitModalOpen && (
        <div
          className="recipe-modal-backdrop"
          onClick={() => !submittingHall && setSubmitModalOpen(false)}
        >
          <div className="card hall-submit-modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Send size={15} color="#ec4899" />
                投稿方案到社区大厅（自动剥离本地绝对路径）
              </span>
              <span className="pill pill-cyan">
                {hallSourceMode === 'api' && hallApiInput.trim()
                  ? '通道：自定义社区 API 直传'
                  : hallTokenInput.trim()
                    ? '通道：GitHub API 自动提交 Issue'
                    : '通道：浏览器预填 GitHub Issue'}
              </span>
            </div>

            {customRecipes.length > 0 && (
              <div className="field">
                <label>快速导入本地已有方案</label>
                <select
                  className="select"
                  value={submitSourceId}
                  onChange={(e) => {
                    const picked = [...customRecipes, ...privateRecipes].find(
                      (r) => r.id === e.target.value
                    );
                    if (picked) openSubmitModalWithRecipe(picked);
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

            <div className="field-row">
              <div className="field">
                <label>方案名称 *</label>
                <input
                  className="input"
                  value={submitName}
                  onChange={(e) => setSubmitName(e.target.value)}
                  placeholder="例如：白垩纪水彩薄涂人像组合"
                />
              </div>
              <div className="field">
                <label>适用底模系列 *</label>
                <select
                  className="select"
                  value={submitFamily}
                  onChange={(e) => setSubmitFamily(e.target.value as 'krea2' | 'moss')}
                >
                  <option value="krea2">Krea2</option>
                  <option value="moss">MOSS</option>
                </select>
              </div>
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
              <div className="field">
                <label>推荐分组</label>
                <input
                  className="input"
                  value={submitGroup}
                  onChange={(e) => setSubmitGroup(e.target.value)}
                  placeholder="例如：二次元画风 / 质感增强"
                />
              </div>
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
                  placeholder="例如：厚涂, 光影, Krea2"
                />
              </div>
            </div>

            <div className="field">
              <label>适用场景与调参说明</label>
              <textarea
                className="textarea"
                rows={2}
                value={submitDesc}
                onChange={(e) => setSubmitDesc(e.target.value)}
                placeholder="说明适用题材、推荐权重区间或搭配技巧..."
              />
            </div>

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

            <div className="field">
              <label>示例提示词（可选）</label>
              <textarea
                className="textarea"
                rows={2}
                value={submitPrompt}
                onChange={(e) => setSubmitPrompt(e.target.value)}
              />
            </div>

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
                <div style={{ fontSize: 12, fontWeight: 600 }}>标记为成人 / R18 向配方</div>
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
                disabled={submittingHall || !submitName.trim() || submitItems.length === 0}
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
