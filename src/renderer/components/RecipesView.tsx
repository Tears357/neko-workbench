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
  Image as ImageIcon,
  Layers,
  Maximize2,
  Pin,
  Plus,
  RefreshCw,
  Search,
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
  PrivateAddonState,
  SanitizeReport,
  WorkflowOverrides,
  WorkflowPreset
} from '../../shared/types';
import { SectionLabel, toMediaUrl } from './ui';

interface Props {
  addon: PrivateAddonState | null;
  customRecipes: CustomRecipe[];
  recipeGroups: string[];
  modelScan: ModelScanResult | null;
  recipeHallRepo: string;
  activePreset: WorkflowPreset | null;
  activeRawWorkflow: unknown;
  activeOverrides: WorkflowOverrides;
  onApplyRecipeToStudio: (recipe: LoraRecipe) => void;
  onDeleteCustomRecipe: (id: string) => void;
  onRecipesUpdated: (recipes: CustomRecipe[], groups?: string[]) => void;
  onSaveHallRepo: (repoSlug: string) => void;
  onNotify: (msg: string) => void;
}

function normalizeLoraKey(raw: string): string {
  return String(raw || '')
    .replace(/\\/g, '/')
    .trim()
    .toLowerCase();
}

function toHubImgUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  return `neko-media://hub-img/?url=${encodeURIComponent(rawUrl)}`;
}

export const RecipesView: React.FC<Props> = ({
  addon,
  customRecipes,
  recipeGroups,
  modelScan,
  recipeHallRepo,
  activePreset,
  activeRawWorkflow,
  activeOverrides,
  onApplyRecipeToStudio,
  onDeleteCustomRecipe,
  onRecipesUpdated,
  onSaveHallRepo,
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
  const [hallRepoInput, setHallRepoInput] = useState(recipeHallRepo);
  const [hallData, setHallData] = useState<OnlineRecipeHallResult | null>(null);
  const [hallLoading, setHallLoading] = useState(false);
  const [hallSearch, setHallSearch] = useState('');
  const [hallFamilyFilter, setHallFamilyFilter] = useState<'all' | 'krea2' | 'moss'>('all');
  const [hallSaveGroup, setHallSaveGroup] = useState('');
  const [installingHallId, setInstallingHallId] = useState<string | null>(null);

  const [lastSanitize, setLastSanitize] = useState<{
    filePath?: string;
    checklistPath?: string;
    report: SanitizeReport;
  } | null>(null);

  useEffect(() => {
    setHallRepoInput(recipeHallRepo);
  }, [recipeHallRepo]);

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

  const fetchHall = async (force = false) => {
    setHallLoading(true);
    try {
      const repo = hallRepoInput.trim() || recipeHallRepo;
      const res = await window.workbench.fetchOnlineRecipeHall(repo, force);
      setHallData(res);
    } catch (err) {
      onNotify(`加载方案大厅失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setHallLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'hall' && !hallData && !hallLoading) {
      void fetchHall(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab]);

  const filteredHallEntries = useMemo(() => {
    const entries = hallData?.entries || [];
    const q = hallSearch.trim().toLowerCase();
    return entries.filter((entry) => {
      if (hallFamilyFilter !== 'all' && entry.targetFamily !== hallFamilyFilter) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        (entry.description || '').toLowerCase().includes(q) ||
        (entry.author || '').toLowerCase().includes(q) ||
        (entry.group || '').toLowerCase().includes(q) ||
        entry.items.some((it) => it.lora.toLowerCase().includes(q))
      );
    });
  }, [hallData, hallSearch, hallFamilyFilter]);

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
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>社区方案源 (GitHub):</span>
                  <input
                    className="input"
                    style={{ flex: 1, minWidth: 200, padding: '6px 10px' }}
                    value={hallRepoInput}
                    onChange={(e) => setHallRepoInput(e.target.value)}
                    placeholder="owner/repo，默认 Tears357/neko-workbench"
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      onSaveHallRepo(hallRepoInput);
                      void fetchHall(true);
                    }}
                    disabled={hallLoading}
                  >
                    <RefreshCw size={12} /> {hallLoading ? '拉取中...' : '刷新大厅'}
                  </button>
                </div>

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
                    style={{ width: 145, padding: '5px 8px', fontSize: 11.5 }}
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
              </div>

              {hallLoading && !hallData ? (
                <div className="card" style={{ color: 'var(--text-secondary)' }}>
                  正在拉取社区方案大厅索引，请稍候...
                </div>
              ) : hallData?.notPublishedYet || filteredHallEntries.length === 0 ? (
                <div className="card" style={{ color: 'var(--text-secondary)', gap: 8 }}>
                  <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                    {hallData?.notPublishedYet
                      ? `当前仓库 (${hallData.repo}) 暂未发布社区方案索引`
                      : '当前筛选条件下没有匹配的社区方案'}
                  </div>
                  <div style={{ fontSize: 12 }}>
                    仓库只需在根路径提供 <code>recipes/index.json</code>（可随附展示图 <code>recipes/previews/...</code>），工作台即可自动拉取展示图卡、检测本地 LoRA 依赖并支持一键收藏到你的分组。你也可以点左侧「导入配方」直接导入群友传来的 <code>.recipe.json</code> 文件。
                  </div>
                </div>
              ) : (
                <div className="recipe-hall-grid">
                  {filteredHallEntries.map((entry) => {
                    const matchedCount = entry.items.filter((it) =>
                      isLocalLoraInstalled(it.lora)
                    ).length;
                    return (
                      <div key={entry.id} className="recipe-card">
                        <div className="recipe-cover-box">
                          {entry.previewUrl ? (
                            <img
                              src={toHubImgUrl(entry.previewUrl)}
                              alt={entry.name}
                              onClick={() =>
                                setLightboxSrc({
                                  src: toHubImgUrl(entry.previewUrl),
                                  title: entry.name
                                })
                              }
                            />
                          ) : (
                            <div className="recipe-cover-placeholder" style={{ cursor: 'default' }}>
                              <Sparkles size={18} />
                              <span>{entry.targetFamily.toUpperCase()} 社区方案</span>
                            </div>
                          )}
                          {entry.author && (
                            <span className="recipe-pin-badge">@{entry.author}</span>
                          )}
                        </div>

                        <div className="recipe-card-body">
                          <div className="card-title">
                            <span>{entry.name}</span>
                            <span className="pill pill-violet tabular">
                              {entry.targetFamily.toUpperCase()} · {entry.items.length} 支
                            </span>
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
