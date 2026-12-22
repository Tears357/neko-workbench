import React, { useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  Check,
  Download,
  Lock,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Users,
  Wand2,
  X
} from 'lucide-react';
import type {
  LibraryCategory,
  LibraryItem,
  LibraryQueryResult,
  LibraryStatus,
  UserPromptEntry,
  UserPromptKind
} from '../../shared/types';
import {
  buildMossNaturalCaption,
  generateSmartNegative,
  hasAllTokensInPrompt,
  hasTokenInPrompt,
  isStructuredTemplate,
  mergeTagsIntoPrompt,
  removeTokensFromPrompt,
  searchForgeCharacters,
  searchForgeTags,
  splitPromptTokens,
  stripTagWeight,
  toggleSingleTagInPrompt,
  toggleTextBlockInPrompt,
  type PromptForgeDataset,
  type PromptForgePreset,
  type PromptForgeTemplate
} from '../../core/promptForgeEngine';

type AssistTab = 'tags' | 'chars' | 'presets' | 'templates' | 'nsfw';
type NsfwSubTab = 'templates' | 'presets' | 'tags';

interface Props {
  open: boolean;
  showNsfw: boolean;
  currentPositive: string;
  currentNegative?: string;
  defaultNaturalMode?: boolean;
  initialDraft?: {
    kind: UserPromptKind;
    tags: string;
    negative: string;
  } | null;
  onClearInitialDraft?: () => void;
  onToggleShowNsfw?: (next: boolean) => void;
  libraryPath?: string;
  onMountLibrary?: (path: string) => void;
  onNotify?: (msg: string) => void;
  onInsertTags?: (tagsText: string) => void;
  onReplacePositive: (nextPositive: string, notifyMessage?: string) => void;
  onApplyNegative: (nextNegative: string, silent?: boolean) => void;
  onClose: () => void;
}

function orderCatsWithCustom(cats: string[]): string[] {
  const unique = Array.from(new Set(cats));
  const idx = unique.indexOf('我的自定义');
  if (idx > 0) {
    unique.splice(idx, 1);
    unique.unshift('我的自定义');
  }
  return unique;
}

export const PromptAssistDrawer: React.FC<Props> = ({
  open,
  showNsfw,
  currentPositive,
  currentNegative = '',
  defaultNaturalMode = false,
  initialDraft,
  onClearInitialDraft,
  onToggleShowNsfw,
  libraryPath,
  onMountLibrary,
  onNotify,
  onReplacePositive,
  onApplyNegative,
  onClose
}) => {
  const [dataset, setDataset] = useState<PromptForgeDataset | null>(null);
  const [userPrompts, setUserPrompts] = useState<UserPromptEntry[]>([]);
  const [tab, setTab] = useState<AssistTab>('tags');
  const [nsfwSubTab, setNsfwSubTab] = useState<NsfwSubTab>('templates');
  const [query, setQuery] = useState('');
  const [catId, setCatId] = useState('all');
  const [nsfwTagCatId, setNsfwTagCatId] = useState('all');
  const [charGroup, setCharGroup] = useState('all');
  const [presetCat, setPresetCat] = useState('全部');
  const [templateCat, setTemplateCat] = useState('全部');
  const [nsfwTemplateCat, setNsfwTemplateCat] = useState('全部');
  const [nsfwPresetCat, setNsfwPresetCat] = useState('全部');
  const [selectedPresetKeys, setSelectedPresetKeys] = useState<string[]>([]);
  const [naturalMode, setNaturalMode] = useState(defaultNaturalMode);

  // Inline custom prompt editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftKind, setDraftKind] = useState<UserPromptKind>('template');
  const [draftName, setDraftName] = useState('');
  const [draftCat, setDraftCat] = useState('我的自定义');
  const [draftTags, setDraftTags] = useState('');
  const [draftNegative, setDraftNegative] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [draftRatio, setDraftRatio] = useState('');
  const [draftAuthor, setDraftAuthor] = useState('');
  const [draftIsNsfw, setDraftIsNsfw] = useState(false);

  // Inline batch file importer state
  const [importOpen, setImportOpen] = useState(false);
  const [importKind, setImportKind] = useState<UserPromptKind>('template');
  const [importCat, setImportCat] = useState('我的自定义');
  const [importAuthor, setImportAuthor] = useState('');
  const [importIsNsfw, setImportIsNsfw] = useState(false);
  const [importing, setImporting] = useState(false);

  // External mounted SQLite library pack state (shared with 工坊)
  const [extStatus, setExtStatus] = useState<LibraryStatus | null>(null);
  const [presetSource, setPresetSource] = useState<'local' | 'mounted'>('local');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [extCats, setExtCats] = useState<LibraryCategory[]>([]);
  const [extCat, setExtCat] = useState('');
  const [extPage, setExtPage] = useState(1);
  const [extResult, setExtResult] = useState<LibraryQueryResult | null>(null);
  const [extLoading, setExtLoading] = useState(false);

  const notify = (msg: string) => {
    if (onNotify) {
      onNotify(msg);
    } else {
      onReplacePositive(currentPositive, msg);
    }
  };

  useEffect(() => {
    setNaturalMode(defaultNaturalMode);
  }, [defaultNaturalMode]);

  useEffect(() => {
    if (!open) return;
    let mounted = true;
    if (!dataset) {
      void import('../data/promptForgeData.json').then((mod) => {
        if (mounted) {
          setDataset((mod.default || mod) as PromptForgeDataset);
        }
      });
    }
    void window.workbench.listUserPrompts().then((entries) => {
      if (mounted) setUserPrompts(entries || []);
    });
    return () => {
      mounted = false;
    };
  }, [open, dataset]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    void window.workbench
      .getLibraryStatus()
      .then((s) => {
        if (live) setExtStatus(s);
      })
      .catch(() => {
        if (live) setExtStatus(null);
      });
    return () => {
      live = false;
    };
  }, [open, libraryPath]);

  useEffect(() => {
    if (query === debouncedQuery) return;
    const t = setTimeout(() => {
      setExtPage(1);
      setDebouncedQuery(query);
    }, 220);
    return () => clearTimeout(t);
  }, [query, debouncedQuery]);

  const extSceneCount = extStatus?.typeCounts?.prompt_scene ?? 0;
  const hasMountedScenes = Boolean(extStatus?.mounted && extSceneCount > 0);
  const isMountedMode = hasMountedScenes && presetSource === 'mounted';
  const isExtViewTab =
    tab === 'presets' ||
    tab === 'templates' ||
    (tab === 'nsfw' && showNsfw && nsfwSubTab !== 'tags');
  const extAllowAdult = tab === 'nsfw' && showNsfw;

  useEffect(() => {
    if (!open || !isMountedMode || !isExtViewTab) return;
    let live = true;
    setExtLoading(true);
    const params = {
      libType: 'prompt_scene' as const,
      query: debouncedQuery.trim(),
      allowEcchi: extAllowAdult,
      allowR18: extAllowAdult,
      allowR18G: false
    };
    void Promise.all([
      window.workbench.getLibraryCategories(params),
      window.workbench.queryLibrary({ ...params, category: extCat, page: extPage, pageSize: 24 })
    ])
      .then(([cats, res]) => {
        if (!live) return;
        setExtCats(cats);
        setExtResult(res);
        setExtPage(res.page);
      })
      .catch((err) => {
        if (live) notify(`外挂词库查询失败：${String(err)}`);
      })
      .finally(() => {
        if (live) setExtLoading(false);
      });
    return () => {
      live = false;
    };
  }, [open, isMountedMode, isExtViewTab, extAllowAdult, debouncedQuery, extCat, extPage, extStatus]);

  useEffect(() => {
    if (!open || !initialDraft) return;
    setTab(initialDraft.kind === 'preset' ? 'presets' : 'templates');
    setImportOpen(false);
    setEditorOpen(true);
    setEditingId(null);
    setDraftKind(initialDraft.kind);
    setDraftName('');
    setDraftCat('我的自定义');
    setDraftTags(initialDraft.tags || '');
    setDraftNegative(initialDraft.negative || '');
    setDraftDesc('');
    setDraftRatio('');
    setDraftAuthor('');
    setDraftIsNsfw(false);
    onClearInitialDraft?.();
  }, [open, initialDraft, onClearInitialDraft]);

  const customPresets = useMemo<PromptForgePreset[]>(
    () =>
      userPrompts
        .filter((u) => u.kind === 'preset')
        .map((u) => ({
          id: u.id,
          name: u.name,
          cat: u.cat || '我的自定义',
          tags: u.tags,
          negative: u.negative,
          desc: u.desc,
          author: u.author,
          isNsfw: Boolean(u.isNsfw),
          isCustom: true
        })),
    [userPrompts]
  );

  const customTemplates = useMemo<PromptForgeTemplate[]>(
    () =>
      userPrompts
        .filter((u) => u.kind === 'template')
        .map((u) => ({
          id: u.id,
          name: u.name,
          cat: u.cat || '我的自定义',
          tags: u.tags,
          negative: u.negative,
          desc: u.desc || '',
          ratio: u.ratio,
          format: u.format,
          author: u.author,
          isNsfw: Boolean(u.isNsfw),
          isCustom: true
        })),
    [userPrompts]
  );

  // Strict SFW vs NSFW separation
  const sfwTagCats = useMemo(() => {
    if (!dataset) return [];
    return dataset.categories.filter((c) => !c.isNsfw);
  }, [dataset]);

  const nsfwTagCats = useMemo(() => {
    if (!dataset) return [];
    return dataset.categories.filter((c) => Boolean(c.isNsfw));
  }, [dataset]);

  const sfwTagTotal = useMemo(
    () => sfwTagCats.reduce((sum, cat) => sum + cat.tags.length, 0),
    [sfwTagCats]
  );

  const nsfwTagTotal = useMemo(
    () => nsfwTagCats.reduce((sum, cat) => sum + cat.tags.length, 0),
    [nsfwTagCats]
  );

  const sfwPresets = useMemo(() => {
    const builtin = (dataset?.presets || []).filter((p) => !p.isNsfw);
    const custom = customPresets.filter((p) => !p.isNsfw);
    return [...custom, ...builtin];
  }, [dataset, customPresets]);

  const nsfwPresets = useMemo(() => {
    const builtin = (dataset?.presets || []).filter((p) => Boolean(p.isNsfw));
    const custom = customPresets.filter((p) => Boolean(p.isNsfw));
    return [...custom, ...builtin];
  }, [dataset, customPresets]);

  const sfwTemplates = useMemo(() => {
    const builtin = (dataset?.templates || []).filter((t) => !t.isNsfw);
    const custom = customTemplates.filter((t) => !t.isNsfw);
    return [...custom, ...builtin];
  }, [dataset, customTemplates]);

  const nsfwTemplates = useMemo(() => {
    const builtin = (dataset?.templates || []).filter((t) => Boolean(t.isNsfw));
    const custom = customTemplates.filter((t) => Boolean(t.isNsfw));
    return [...custom, ...builtin];
  }, [dataset, customTemplates]);

  const sfwTagMatches = useMemo(() => {
    if (!dataset) return [];
    return searchForgeTags(dataset, query, catId, false, 140);
  }, [dataset, query, catId]);

  const nsfwTagMatches = useMemo(() => {
    if (!dataset || !showNsfw) return [];
    const results: Array<{ catId: string; catName: string; en: string; zh: string }> = [];
    const q = query.trim().toLowerCase();
    for (const cat of nsfwTagCats) {
      if (nsfwTagCatId !== 'all' && cat.id !== nsfwTagCatId) continue;
      for (const [en, zh, py] of cat.tags) {
        if (
          !q ||
          en.toLowerCase().includes(q) ||
          zh.toLowerCase().includes(q) ||
          (py && py.toLowerCase().includes(q))
        ) {
          results.push({ catId: cat.id, catName: cat.name, en, zh });
          if (results.length >= 160) return results;
        }
      }
    }
    return results;
  }, [dataset, showNsfw, nsfwTagCats, nsfwTagCatId, query]);

  const charGroupCounts = useMemo(() => {
    const counts = { all: 0, anime: 0, game: 0, vtuber: 0, other: 0 };
    if (!dataset) return counts;
    counts.all = dataset.characters.length;
    for (const c of dataset.characters) {
      const g = c[3] || 'other';
      if (g === 'anime') counts.anime += 1;
      else if (g === 'game') counts.game += 1;
      else if (g === 'vtuber') counts.vtuber += 1;
      else counts.other += 1;
    }
    return counts;
  }, [dataset]);

  const charMatches = useMemo(() => {
    if (!dataset) return [];
    return searchForgeCharacters(dataset, query, charGroup, 120);
  }, [dataset, query, charGroup]);

  const sfwPresetCats = useMemo(() => {
    const list = [
      ...customPresets.filter((p) => !p.isNsfw).map((p) => p.cat),
      ...(dataset?.presetCats || [])
    ];
    return orderCatsWithCustom(list);
  }, [dataset, customPresets]);

  const nsfwPresetCats = useMemo(
    () => orderCatsWithCustom(nsfwPresets.map((p) => p.cat)),
    [nsfwPresets]
  );

  const sfwPresetMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sfwPresets
      .filter((p) => {
        if (presetCat !== '全部' && p.cat !== presetCat) return false;
        if (!q) return true;
        return `${p.name} ${p.cat} ${p.tags} ${p.desc || ''} ${p.author || ''}`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 150);
  }, [sfwPresets, query, presetCat]);

  const nsfwPresetMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return nsfwPresets
      .filter((p) => {
        if (nsfwPresetCat !== '全部' && p.cat !== nsfwPresetCat) return false;
        if (!q) return true;
        return `${p.name} ${p.cat} ${p.tags} ${p.desc || ''} ${p.author || ''}`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 150);
  }, [nsfwPresets, query, nsfwPresetCat]);

  const sfwTemplateCats = useMemo(
    () => orderCatsWithCustom(sfwTemplates.map((t) => t.cat || '经典配方')),
    [sfwTemplates]
  );

  const nsfwTemplateCats = useMemo(
    () => orderCatsWithCustom(nsfwTemplates.map((t) => t.cat || '二次元 NSFW')),
    [nsfwTemplates]
  );

  const sfwTemplateMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sfwTemplates.filter((tpl) => {
      const cat = tpl.cat || '经典配方';
      if (templateCat !== '全部' && cat !== templateCat) return false;
      if (!q) return true;
      return `${tpl.name} ${tpl.desc} ${cat} ${tpl.tags} ${tpl.author || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [sfwTemplates, query, templateCat]);

  const nsfwTemplateMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return nsfwTemplates.filter((tpl) => {
      const cat = tpl.cat || '二次元 NSFW';
      if (nsfwTemplateCat !== '全部' && cat !== nsfwTemplateCat) return false;
      if (!q) return true;
      return `${tpl.name} ${tpl.desc} ${cat} ${tpl.tags} ${tpl.author || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [nsfwTemplates, query, nsfwTemplateCat]);

  const allCategorySuggestions = useMemo(() => {
    return orderCatsWithCustom([
      '我的自定义',
      ...sfwTemplateCats,
      ...nsfwTemplateCats,
      ...sfwPresetCats,
      ...nsfwPresetCats
    ]);
  }, [sfwTemplateCats, nsfwTemplateCats, sfwPresetCats, nsfwPresetCats]);

  if (!open) return null;

  const formatTags = (rawTags: string) => {
    if (!dataset || !naturalMode) return rawTags;
    const list = splitPromptTokens(rawTags);
    return buildMossNaturalCaption(list, dataset, 'general') || rawTags;
  };

  const openCreateEditor = (defaultKind?: UserPromptKind, defaultNsfw?: boolean) => {
    const inferredKind: UserPromptKind =
      defaultKind ||
      (tab === 'presets' || (tab === 'nsfw' && nsfwSubTab === 'presets') ? 'preset' : 'template');
    const inferredNsfw = defaultNsfw !== undefined ? defaultNsfw : tab === 'nsfw';
    setImportOpen(false);
    setEditingId(null);
    setDraftKind(inferredKind);
    setDraftName('');
    setDraftCat('我的自定义');
    setDraftTags('');
    setDraftNegative('');
    setDraftDesc('');
    setDraftRatio('');
    setDraftAuthor('');
    setDraftIsNsfw(inferredNsfw);
    setEditorOpen(true);
  };

  const openEditEntry = (entry: UserPromptEntry) => {
    setImportOpen(false);
    setEditingId(entry.id);
    setDraftKind(entry.kind);
    setDraftName(entry.name);
    setDraftCat(entry.cat || '我的自定义');
    setDraftTags(entry.tags);
    setDraftNegative(entry.negative || '');
    setDraftDesc(entry.desc || '');
    setDraftRatio(entry.ratio || '');
    setDraftAuthor(entry.author || '');
    setDraftIsNsfw(Boolean(entry.isNsfw));
    setEditorOpen(true);
  };

  const openImportPanel = () => {
    const inferredKind: UserPromptKind =
      tab === 'presets' || (tab === 'nsfw' && nsfwSubTab === 'presets') ? 'preset' : 'template';
    setEditorOpen(false);
    setImportKind(inferredKind);
    setImportCat('我的自定义');
    setImportAuthor('');
    setImportIsNsfw(tab === 'nsfw');
    setImportOpen((v) => !v);
  };

  const handleSaveCustomPrompt = async () => {
    if (!draftTags.trim()) {
      notify('请输入正向提示词内容');
      return;
    }
    const next = await window.workbench.saveUserPrompt({
      id: editingId || undefined,
      kind: draftKind,
      name: draftName.trim() || '自定义提示词',
      cat: draftCat.trim() || '我的自定义',
      tags: draftTags.trim(),
      negative: draftNegative.trim() || undefined,
      desc: draftDesc.trim() || undefined,
      ratio: draftRatio.trim() || undefined,
      author: draftAuthor.trim() || undefined,
      isNsfw: draftIsNsfw
    });
    setUserPrompts(next);
    setEditorOpen(false);
    setEditingId(null);
    notify(editingId ? '已更新自定义提示词' : '已保存自定义提示词');
  };

  const handleDeleteCustomPrompt = async (id: string, name: string) => {
    const next = await window.workbench.deleteUserPrompt(id);
    setUserPrompts(next);
    if (editingId === id) {
      setEditorOpen(false);
      setEditingId(null);
    }
    notify(`已删除自定义提示词：${name}`);
  };

  const handleImportFiles = async () => {
    setImporting(true);
    try {
      const res = await window.workbench.importUserPrompts({
        kind: importKind,
        cat: importCat.trim() || '我的自定义',
        author: importAuthor.trim() || undefined,
        isNsfw: importIsNsfw
      });
      if (res.canceled) return;
      setUserPrompts(res.entries || []);
      setImportOpen(false);
      const parts = [`已导入 ${res.importedCount} 条`];
      if (res.skippedDuplicates > 0) parts.push(`跳过重复 ${res.skippedDuplicates} 条`);
      if (res.errors.length > 0) parts.push(`失败 ${res.errors.length} 个文件`);
      notify(parts.join('，'));
    } finally {
      setImporting(false);
    }
  };

  const handleExportCustomPrompts = async () => {
    const res = await window.workbench.exportUserPrompts();
    if (!res.canceled) {
      notify(`已导出 ${res.count} 条自定义提示词`);
    }
  };

  const handleToggleCharacter = (en: string, zh: string, autoTags: string) => {
    if (!dataset) return;
    const rawFull = autoTags ? `${en}, ${autoTags}` : en;
    if (naturalMode) {
      const caption = formatTags(rawFull);
      const res = toggleTextBlockInPrompt(currentPositive, caption);
      onReplacePositive(res.next);
      return;
    }

    if (hasTokenInPrompt(currentPositive, en)) {
      const protectedNormSet = new Set<string>();
      for (const other of dataset.characters) {
        const [otherEn, , , , otherAuto] = other;
        if (otherEn === en) continue;
        if (hasTokenInPrompt(currentPositive, otherEn)) {
          protectedNormSet.add(stripTagWeight(otherEn).toLowerCase().replace(/_/g, ' '));
          for (const tok of splitPromptTokens(otherAuto)) {
            protectedNormSet.add(stripTagWeight(tok).toLowerCase().replace(/_/g, ' '));
          }
        }
      }
      const res = removeTokensFromPrompt(
        currentPositive,
        splitPromptTokens(rawFull),
        protectedNormSet
      );
      onReplacePositive(res.next, `已移除角色：${zh || en}`);
    } else {
      const res = mergeTagsIntoPrompt(currentPositive, rawFull);
      onReplacePositive(res.next);
    }
  };

  const handleTogglePreset = (name: string) => {
    setSelectedPresetKeys((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const handleApplyOrRemovePreset = (preset: PromptForgePreset) => {
    if (!dataset) return;
    if (naturalMode) {
      const formatted = formatTags(preset.tags);
      const res = toggleTextBlockInPrompt(currentPositive, formatted);
      onReplacePositive(res.next);
      if (res.action === 'added' && preset.negative) {
        onApplyNegative(preset.negative, true);
      }
      return;
    }
    if (hasAllTokensInPrompt(currentPositive, preset.tags)) {
      const res = removeTokensFromPrompt(currentPositive, splitPromptTokens(preset.tags));
      onReplacePositive(res.next);
    } else {
      const res = mergeTagsIntoPrompt(currentPositive, preset.tags);
      onReplacePositive(res.next);
      if (preset.negative) {
        onApplyNegative(preset.negative, true);
      }
    }
  };

  const handleApplyStackedPresets = (sourceList: PromptForgePreset[]) => {
    if (!dataset || selectedPresetKeys.length === 0) return;
    const combined = sourceList
      .filter((p) => selectedPresetKeys.includes(p.name))
      .map((p) => p.tags)
      .join(', ');
    if (naturalMode) {
      const formatted = formatTags(combined);
      const res = toggleTextBlockInPrompt(currentPositive, formatted);
      onReplacePositive(res.next, `已叠加套用 ${selectedPresetKeys.length} 套预设`);
    } else {
      const res = mergeTagsIntoPrompt(currentPositive, combined);
      onReplacePositive(res.next, `已叠加套用 ${selectedPresetKeys.length} 套预设`);
    }
    setSelectedPresetKeys([]);
  };

  const handleSmartNeg = (full: boolean) => {
    const neg = generateSmartNegative(currentPositive, dataset, full);
    if (neg) onApplyNegative(neg, false);
  };

  const handleConvertCurrentToNatural = () => {
    if (!dataset) return;
    const tokens = splitPromptTokens(currentPositive).map(stripTagWeight).filter(Boolean);
    const caption = buildMossNaturalCaption(tokens, dataset, 'general');
    if (caption) onReplacePositive(caption, '已转换为自然语言草稿');
  };

  const handleMountLibraryPack = async () => {
    try {
      const s = await window.workbench.importLibraryPack();
      if (!s) return;
      if (!s.mounted) {
        notify(s.error || '资源包不可用');
        return;
      }
      if (s.path) onMountLibrary?.(s.path);
      setExtStatus(s);
      setExtCat('');
      setExtPage(1);
      if ((s.typeCounts?.prompt_scene ?? 0) > 0) {
        setPresetSource('mounted');
      }
      notify(`已挂载词库包 · 共 ${s.totalItems} 条素材`);
    } catch (err) {
      notify(String(err));
    }
  };

  const renderMountedScenesPanel = () => {
    const rows: LibraryItem[] = extResult?.items || [];
    const total = extResult?.total || 0;
    const totalPages = Math.max(1, Math.ceil(total / 24));
    return (
      <>
        <div className="chip-scroll-row">
          <button
            type="button"
            className={`chip-btn ${extCat === '' ? 'active' : ''}`}
            onClick={() => {
              setExtCat('');
              setExtPage(1);
            }}
          >
            全部分类
          </button>
          {extCats.slice(0, 40).map((c) => (
            <button
              key={c.name}
              type="button"
              className={`chip-btn ${extCat === c.name ? 'active' : ''}`}
              onClick={() => {
                setExtCat(c.name);
                setExtPage(1);
              }}
            >
              {c.name || '未分类'} ({c.count})
            </button>
          ))}
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
            marginBottom: 8,
            fontSize: 11.5,
            color: 'var(--text-secondary)'
          }}
        >
          <strong>共 {total} 条</strong>
          {extLoading && <span className="pill pill-cyan" style={{ fontSize: 10 }}>查询中...</span>}
          <button
            type="button"
            className="btn btn-sm"
            disabled={extLoading || extPage <= 1}
            onClick={() => setExtPage((p) => Math.max(1, p - 1))}
          >
            上一页
          </button>
          <form
            key={extPage}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            onSubmit={(e) => {
              e.preventDefault();
              const val = Number(new FormData(e.currentTarget).get('page'));
              if (Number.isFinite(val)) setExtPage(Math.max(1, Math.min(totalPages, val)));
            }}
          >
            <input
              name="page"
              type="number"
              min={1}
              max={totalPages}
              defaultValue={extPage}
              className="input"
              style={{ width: 52, height: 24, padding: '2px 6px', fontSize: 11 }}
              aria-label="跳转页码"
            />
            <span>/ {totalPages}</span>
            <button type="submit" className="btn btn-sm">跳转</button>
          </form>
          <button
            type="button"
            className="btn btn-sm"
            disabled={extLoading || extPage >= totalPages}
            onClick={() => setExtPage((p) => Math.min(totalPages, p + 1))}
          >
            下一页
          </button>
        </div>
        {rows.length === 0 ? (
          <div className="empty-state">
            {extLoading ? '正在读取外挂词库包…' : '当前筛选下没有可展示的外挂预设'}
          </div>
        ) : (
          <div className="assist-card-list">
            {rows.map((item) => {
              const applied = naturalMode
                ? currentPositive.includes(formatTags(item.value))
                : hasAllTokensInPrompt(currentPositive, item.value);
              const mapped: PromptForgePreset = {
                id: String(item.id),
                name: item.name,
                cat: item.category || '外挂词库',
                tags: item.value,
                desc: item.alias || undefined,
                author: item.source || undefined,
                isNsfw: item.rating === 'r18' || item.rating === 'ecchi'
              };
              return (
                <div
                  key={`${item.libType}-${item.id}`}
                  className={`assist-card-item ${applied ? 'active' : ''}`}
                >
                  <div className="assist-card-title">
                    <span style={{ flex: 1, minWidth: 0 }}>{item.name}</span>
                    <div style={{ display: 'inline-flex', gap: 5, alignItems: 'center', flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="复制完整提示词"
                        onClick={() => {
                          void navigator.clipboard
                            .writeText(item.value)
                            .then(() => notify('已复制'))
                            .catch(() => notify('复制失败，请手动复制'));
                        }}
                      >
                        复制
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="用此预设覆盖当前正向框"
                        onClick={() => onReplacePositive(item.value, `已覆盖套用：${item.name}`)}
                      >
                        覆盖
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${applied ? 'btn-primary' : ''}`}
                        onClick={() => handleApplyOrRemovePreset(mapped)}
                        title={applied ? '再次点击可移除该预设' : '去重并套用到正向框'}
                      >
                        {applied ? '已套用' : '套用'}
                      </button>
                    </div>
                  </div>
                  <div className="assist-card-meta">
                    <span className="pill pill-cyan" style={{ fontSize: 10 }}>
                      {item.category || '外挂词库'}
                    </span>
                    {item.source && (
                      <span className="pill pill-amber" style={{ fontSize: 10 }}>
                        来源：{item.source}
                      </span>
                    )}
                    <span className="pill pill-slate" style={{ fontSize: 10 }}>
                      {item.rating}
                    </span>
                  </div>
                  {item.alias && <div className="assist-card-sub">{item.alias}</div>}
                  <div className="assist-card-tags">{item.value}</div>
                </div>
              );
            })}
          </div>
        )}
      </>
    );
  };

  const renderSourceSwitcher = () => {
    if (!hasMountedScenes) return null;
    return (
      <div className="chip-scroll-row" style={{ marginBottom: 8 }}>
        <button
          type="button"
          className={`chip-btn ${presetSource === 'local' ? 'active' : ''}`}
          onClick={() => setPresetSource('local')}
        >
          内置 & 自定义
        </button>
        <button
          type="button"
          className={`chip-btn ${presetSource === 'mounted' ? 'active' : ''}`}
          onClick={() => {
            setExtCat('');
            setExtPage(1);
            setPresetSource('mounted');
          }}
        >
          外挂词库包 ({extSceneCount})
        </button>
      </div>
    );
  };

  const renderActionBar = (extraRight?: React.ReactNode) => (
    <div className="assist-action-bar">
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          className={`btn btn-sm ${editorOpen && !editingId ? 'btn-primary' : ''}`}
          onClick={() => (editorOpen ? setEditorOpen(false) : openCreateEditor())}
        >
          <Plus size={12} /> 新建提示词
        </button>
        <button
          type="button"
          className={`btn btn-sm ${importOpen ? 'btn-primary' : ''}`}
          onClick={openImportPanel}
        >
          <Upload size={12} /> 导入文件
        </button>
        <button
          type="button"
          className={`btn btn-sm ${isMountedMode ? 'btn-primary' : ''}`}
          onClick={() => void handleMountLibraryPack()}
          title="与「工坊」共享同一套 SQLite 词库挂载（支持海量预设包流畅分页浏览）"
        >
          <Upload size={12} /> 挂载词库包 (.db)
        </button>
        {extStatus?.mounted && !hasMountedScenes && (
          <span className="pill pill-slate" style={{ fontSize: 10 }}>
            已挂载词库 ({extStatus.totalItems} 条)
          </span>
        )}
        {userPrompts.length > 0 && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void handleExportCustomPrompts()}
            title="导出自定义提示词库为 JSON 备份"
          >
            <Download size={12} /> 导出 ({userPrompts.length})
          </button>
        )}
      </div>
      {extraRight}
    </div>
  );

  const renderInlineForms = () => (
    <>
      {editorOpen && (
        <div className="assist-editor-card">
          <div className="assist-card-title">
            <span>{editingId ? '编辑自定义提示词' : '新建 / 收藏自定义提示词'}</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setEditorOpen(false);
                setEditingId(null);
              }}
            >
              <X size={11} />
            </button>
          </div>

          <div className="assist-form-grid">
            <label className="assist-form-field">
              <span>类型</span>
              <select
                className="select"
                value={draftKind}
                onChange={(e) => setDraftKind(e.target.value as UserPromptKind)}
              >
                <option value="template">提示词模板（长文 / 完整配方）</option>
                <option value="preset">词组预设（画风 / 光影 / 动作）</option>
              </select>
            </label>
            <label className="assist-form-field">
              <span>名称</span>
              <input
                className="input"
                placeholder="例如：月下古风少女"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
              />
            </label>
            <label className="assist-form-field">
              <span>分类</span>
              <input
                className="input"
                list="assist-cat-suggestions"
                placeholder="我的自定义"
                value={draftCat}
                onChange={(e) => setDraftCat(e.target.value)}
              />
              <datalist id="assist-cat-suggestions">
                {allCategorySuggestions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
            <label className="assist-form-field">
              <span>来源署名（选填）</span>
              <input
                className="input"
                placeholder="作者 / 群友昵称，留空不显示"
                value={draftAuthor}
                onChange={(e) => setDraftAuthor(e.target.value)}
              />
            </label>
          </div>

          <div className="assist-form-grid">
            <label className="assist-form-field">
              <span>画幅标注（选填）</span>
              <input
                className="input"
                placeholder="如 16:9 / 3:4 / 2:3"
                value={draftRatio}
                onChange={(e) => setDraftRatio(e.target.value)}
              />
            </label>
            <label className="assist-form-field">
              <span>简介备注（选填）</span>
              <input
                className="input"
                placeholder="适用底模 / LoRA 建议"
                value={draftDesc}
                onChange={(e) => setDraftDesc(e.target.value)}
              />
            </label>
          </div>

          <label className="assist-form-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>正向提示词 *</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setDraftTags(currentPositive)}
              >
                填入当前正向
              </button>
            </div>
            <textarea
              className="textarea"
              rows={4}
              placeholder="支持英文 Tag、自然语言或分段母题结构..."
              value={draftTags}
              onChange={(e) => setDraftTags(e.target.value)}
            />
          </label>

          <label className="assist-form-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>配套负向提示词（选填，套用时自动填入）</span>
              {currentNegative && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setDraftNegative(currentNegative)}
                >
                  填入当前负向
                </button>
              )}
            </div>
            <textarea
              className="textarea"
              rows={2}
              placeholder="选填；部分 Krea2 / MOSS 工作流可留空"
              value={draftNegative}
              onChange={(e) => setDraftNegative(e.target.value)}
            />
          </label>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={draftIsNsfw}
                onChange={(e) => setDraftIsNsfw(e.target.checked)}
              />
              归入 NSFW 专属板块
            </label>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setEditorOpen(false);
                  setEditingId(null);
                }}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleSaveCustomPrompt()}
              >
                {editingId ? '保存修改' : '保存条目'}
              </button>
            </div>
          </div>
        </div>
      )}

      {importOpen && (
        <div className="assist-editor-card">
          <div className="assist-card-title">
            <span>批量导入本地提示词文件（JSON / TXT / MD）</span>
            <button type="button" className="btn btn-sm" onClick={() => setImportOpen(false)}>
              <X size={11} />
            </button>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            支持多选 `.txt` / `.md`（自动以文件名作标题，并识别「负面提示词」分段与比例），也支持本助手导出的 `.json` 词库包。
          </div>
          <div className="assist-form-grid">
            <label className="assist-form-field">
              <span>默认导入类型</span>
              <select
                className="select"
                value={importKind}
                onChange={(e) => setImportKind(e.target.value as UserPromptKind)}
              >
                <option value="template">提示词模板</option>
                <option value="preset">词组预设</option>
              </select>
            </label>
            <label className="assist-form-field">
              <span>默认分类</span>
              <input
                className="input"
                value={importCat}
                onChange={(e) => setImportCat(e.target.value)}
                placeholder="我的自定义"
              />
            </label>
            <label className="assist-form-field">
              <span>来源署名（选填）</span>
              <input
                className="input"
                value={importAuthor}
                onChange={(e) => setImportAuthor(e.target.value)}
                placeholder="个人 / 群友昵称"
              />
            </label>
            <div className="assist-form-field" style={{ justifyContent: 'flex-end' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer', paddingBottom: 6 }}>
                <input
                  type="checkbox"
                  checked={importIsNsfw}
                  onChange={(e) => setImportIsNsfw(e.target.checked)}
                />
                归入 NSFW 板块
              </label>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            <button type="button" className="btn btn-sm" onClick={() => setImportOpen(false)}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={importing}
              onClick={() => void handleImportFiles()}
            >
              <Upload size={12} /> {importing ? '导入中...' : '选择 JSON / TXT / MD 文件（可多选）'}
            </button>
          </div>
        </div>
      )}
    </>
  );

  const renderPresetCard = (p: PromptForgePreset) => {
    const stacked = selectedPresetKeys.includes(p.name);
    const applied = naturalMode
      ? currentPositive.includes(formatTags(p.tags))
      : hasAllTokensInPrompt(currentPositive, p.tags);
    const customEntry = p.isCustom && p.id ? userPrompts.find((u) => u.id === p.id) : undefined;
    return (
      <div
        key={`${p.id || p.cat}-${p.name}`}
        className={`assist-card-item ${applied ? 'active' : ''}`}
      >
        <div className="assist-card-title">
          <span>{p.name}</span>
          <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
            {customEntry && (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => openEditEntry(customEntry)}
                  title="编辑自定义预设"
                >
                  <Pencil size={11} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleDeleteCustomPrompt(customEntry.id, customEntry.name)}
                  title="删除自定义预设"
                >
                  <Trash2 size={11} />
                </button>
              </>
            )}
            <button
              type="button"
              className={`btn btn-sm ${stacked ? 'btn-primary' : ''}`}
              onClick={() => handleTogglePreset(p.name)}
              title="加入叠加组合"
            >
              {stacked ? <Check size={11} /> : <Plus size={11} />}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${applied ? 'btn-primary' : ''}`}
              onClick={() => handleApplyOrRemovePreset(p)}
              title={applied ? '再次点击可移除该预设' : '去重并套用到正向框'}
            >
              {applied ? '已套用' : '套用'}
            </button>
          </div>
        </div>
        {(p.author || p.isCustom || p.negative || p.cat) && (
          <div className="assist-card-meta">
            <span className="pill pill-cyan" style={{ fontSize: 10 }}>
              {p.cat}
            </span>
            {p.author && (
              <span className="pill pill-amber" style={{ fontSize: 10 }}>
                来源：{p.author}
              </span>
            )}
            {p.isCustom && (
              <span className="pill pill-emerald" style={{ fontSize: 10 }}>
                自定义
              </span>
            )}
            {p.negative && (
              <span className="pill pill-slate" style={{ fontSize: 10 }}>
                含负向
              </span>
            )}
          </div>
        )}
        {p.desc && <div className="assist-card-sub">{p.desc}</div>}
        <div className="assist-card-tags">{p.tags}</div>
      </div>
    );
  };

  const renderTemplateCard = (tpl: PromptForgeTemplate) => {
    const structured = isStructuredTemplate(tpl);
    const formatted = structured ? tpl.tags : formatTags(tpl.tags);
    const isExact = currentPositive.trim() === formatted.trim();
    const isIncluded = structured
      ? currentPositive.replace(/\r\n/g, '\n').includes(tpl.tags.trim())
      : isExact ||
        (naturalMode
          ? currentPositive.includes(formatted)
          : hasAllTokensInPrompt(currentPositive, tpl.tags));
    const customEntry = tpl.isCustom ? userPrompts.find((u) => u.id === tpl.id) : undefined;

    const applyPairedNegative = () => {
      if (tpl.negative) {
        onApplyNegative(tpl.negative, true);
      }
    };

    const handlePrimaryApply = () => {
      if (structured) {
        if (isExact) {
          onReplacePositive(currentPositive, '当前已是该模板，未重复写入');
        } else {
          onReplacePositive(tpl.tags, `已套用模板：${tpl.name}${tpl.negative ? '（含负向）' : ''}`);
          applyPairedNegative();
        }
        return;
      }
      if (naturalMode) {
        const res = toggleTextBlockInPrompt(currentPositive, formatted);
        onReplacePositive(
          res.next,
          res.action === 'added' ? `已套用模板：${tpl.name}` : `已移除模板：${tpl.name}`
        );
        if (res.action === 'added') applyPairedNegative();
        return;
      }
      if (isIncluded) {
        const res = removeTokensFromPrompt(currentPositive, splitPromptTokens(tpl.tags));
        onReplacePositive(res.next, `已移除模板：${tpl.name}`);
      } else {
        const res = mergeTagsIntoPrompt(currentPositive, tpl.tags);
        onReplacePositive(res.next, `已套用模板：${tpl.name}${tpl.negative ? '（含负向）' : ''}`);
        applyPairedNegative();
      }
    };

    return (
      <div
        key={tpl.id}
        className={`assist-card-item ${isIncluded ? 'active' : ''}`}
        onClick={handlePrimaryApply}
      >
        <div className="assist-card-title">
          <span style={{ flex: 1, minWidth: 0 }}>{tpl.name}</span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
            {customEntry && (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  title="编辑此模板"
                  onClick={(e) => {
                    e.stopPropagation();
                    openEditEntry(customEntry);
                  }}
                >
                  <Pencil size={11} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  title="删除此模板"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleDeleteCustomPrompt(customEntry.id, customEntry.name);
                  }}
                >
                  <Trash2 size={11} />
                </button>
              </>
            )}
            <button
              type="button"
              className={`btn btn-sm ${isExact || isIncluded ? 'btn-primary' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                handlePrimaryApply();
              }}
            >
              {structured ? (isExact ? '已套用' : '覆盖套用') : isIncluded ? '已加入' : '套用'}
            </button>
            {structured ? (
              <button
                type="button"
                className="btn btn-sm"
                title="按段落追加或再次点击移除"
                onClick={(e) => {
                  e.stopPropagation();
                  const res = toggleTextBlockInPrompt(currentPositive, tpl.tags);
                  onReplacePositive(
                    res.next,
                    res.action === 'added' ? `已追加模板：${tpl.name}` : `已移除模板：${tpl.name}`
                  );
                  if (res.action === 'added') applyPairedNegative();
                }}
              >
                {isIncluded && !isExact ? '移除' : '追加'}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm"
                title="用此模板覆盖当前正向框"
                onClick={(e) => {
                  e.stopPropagation();
                  onReplacePositive(formatted, `已覆盖套用模板：${tpl.name}`);
                  applyPairedNegative();
                }}
              >
                覆盖
              </button>
            )}
          </div>
        </div>
        <div className="assist-card-meta">
          <span className="pill pill-cyan" style={{ fontSize: 10 }}>
            {tpl.cat || '经典配方'}
          </span>
          {tpl.author && (
            <span className="pill pill-amber" style={{ fontSize: 10 }}>
              来源：{tpl.author}
            </span>
          )}
          {tpl.ratio && (
            <span className="pill pill-slate" style={{ fontSize: 10 }}>
              {tpl.ratio}
            </span>
          )}
          {tpl.isCustom && (
            <span className="pill pill-emerald" style={{ fontSize: 10 }}>
              自定义
            </span>
          )}
          {tpl.negative && (
            <span className="pill pill-slate" style={{ fontSize: 10 }}>
              含负向
            </span>
          )}
        </div>
        {tpl.desc && <div className="assist-card-sub">{tpl.desc}</div>}
        <div className={`assist-card-tags ${structured ? 'structured' : ''}`}>{tpl.tags}</div>
      </div>
    );
  };

  const nsfwTotalCount = nsfwTemplates.length + nsfwPresets.length;

  return (
    <div className="prompt-assist-backdrop" onClick={onClose}>
      <aside className="prompt-assist-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="pane-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <BookMarked size={15} color="#ec4899" />
            Prompt Forge 词库与预设助手
          </span>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={13} /> 收起
          </button>
        </div>

        <div className="assist-toolbar">
          <div className="mode-tabs" style={{ width: '100%' }}>
            <button
              type="button"
              className={`mode-tab ${tab === 'tags' ? 'active' : ''}`}
              onClick={() => setTab('tags')}
            >
              标签 ({dataset ? sfwTagTotal : 2267})
            </button>
            <button
              type="button"
              className={`mode-tab ${tab === 'chars' ? 'active' : ''}`}
              onClick={() => setTab('chars')}
            >
              角色 ({dataset ? dataset.characters.length : 1401})
            </button>
            <button
              type="button"
              className={`mode-tab ${tab === 'presets' ? 'active' : ''}`}
              onClick={() => setTab('presets')}
            >
              预设 ({sfwPresets.length})
            </button>
            <button
              type="button"
              className={`mode-tab ${tab === 'templates' ? 'active' : ''}`}
              onClick={() => setTab('templates')}
            >
              模板 ({sfwTemplates.length})
            </button>
            <button
              type="button"
              className={`mode-tab nsfw-tab ${tab === 'nsfw' ? 'active' : ''}`}
              onClick={() => setTab('nsfw')}
              title={showNsfw ? 'NSFW 专属板块（已解锁）' : 'NSFW 专属板块（当前已锁定隐藏）'}
            >
              {showNsfw ? <Unlock size={11} /> : <Lock size={11} />} NSFW (
              {showNsfw ? nsfwTotalCount : '锁'})
            </button>
          </div>

          <div style={{ display: 'flex', gap: 6, alignItems: 'center', width: '100%' }}>
            <div className="search-box" style={{ flex: 1 }}>
              <Search size={13} color="var(--text-tertiary)" />
              <input
                className="input"
                style={{ paddingLeft: 30 }}
                placeholder="搜中文 / 英文 / 作者署名 / 拼音首字母 (如 cx / fll)..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <button
              type="button"
              className={`btn btn-sm ${naturalMode ? 'btn-primary' : ''}`}
              onClick={() => setNaturalMode((v) => !v)}
              title="切换插入格式：Danbooru 标签 / MOSS 自然语言"
            >
              {naturalMode ? '自然语言' : 'Tag 模式'}
            </button>
          </div>
        </div>

        {!dataset ? (
          <div className="empty-state">正在加载离线词库...</div>
        ) : (
          <div className="pane-scroll" style={{ padding: '10px 14px', flex: 1 }}>
            {tab === 'tags' && (
              <>
                <div className="chip-scroll-row">
                  <button
                    type="button"
                    className={`chip-btn ${catId === 'all' ? 'active' : ''}`}
                    onClick={() => setCatId('all')}
                  >
                    全部分类
                  </button>
                  {sfwTagCats.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`chip-btn ${catId === c.id ? 'active' : ''}`}
                      onClick={() => setCatId(c.id)}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginBottom: 6 }}>
                  单击加入/再次点击移除（自动去重），Shift + 单击按 1.2 权重切换
                </div>
                <div className="assist-tag-grid">
                  {sfwTagMatches.map((t) => {
                    const active = hasTokenInPrompt(currentPositive, t.en);
                    return (
                      <button
                        key={`${t.catId}-${t.en}`}
                        type="button"
                        className={`assist-tag-pill ${active ? 'active' : ''}`}
                        title={`${t.catName}: ${t.en}${active ? '（已在正向框，再次点击移除）' : ''}`}
                        onClick={(e) => {
                          const res = toggleSingleTagInPrompt(currentPositive, t.en, e.shiftKey);
                          onReplacePositive(res.next);
                        }}
                      >
                        <span className="assist-tag-zh">{t.zh || t.en}</span>
                        <span className="assist-tag-en">{t.en}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {tab === 'chars' && (
              <>
                <div className="chip-scroll-row">
                  {[
                    { id: 'all', label: `全部 (${charGroupCounts.all})` },
                    { id: 'anime', label: `番剧 (${charGroupCounts.anime})` },
                    { id: 'game', label: `游戏 (${charGroupCounts.game})` },
                    { id: 'vtuber', label: `VTuber / 歌姬 (${charGroupCounts.vtuber})` },
                    ...(charGroupCounts.other > 0
                      ? [{ id: 'other', label: `其他 (${charGroupCounts.other})` }]
                      : [])
                  ].map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className={`chip-btn ${charGroup === g.id ? 'active' : ''}`}
                      onClick={() => setCharGroup(g.id)}
                    >
                      <Users size={11} /> {g.label}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginBottom: 6 }}>
                  单击加入正向框，再次点击取消移除（自动去重，不会重复叠加）
                </div>
                <div className="assist-card-list">
                  {charMatches.map((c) => {
                    const rawFull = c.autoTags ? `${c.en}, ${c.autoTags}` : c.en;
                    const active = naturalMode
                      ? currentPositive.includes(formatTags(rawFull)) ||
                        hasTokenInPrompt(currentPositive, c.en)
                      : hasTokenInPrompt(currentPositive, c.en);
                    return (
                      <button
                        key={`${c.en}-${c.game}`}
                        type="button"
                        className={`assist-card-item ${active ? 'active' : ''}`}
                        onClick={() => handleToggleCharacter(c.en, c.zh, c.autoTags)}
                      >
                        <div className="assist-card-title">
                          <span>{c.zh || c.en}</span>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            {active && (
                              <span className="pill pill-emerald" style={{ fontSize: 10 }}>
                                <Check size={10} /> 已加入
                              </span>
                            )}
                            <span className="pill pill-violet" style={{ fontSize: 10 }}>
                              {c.game || '角色'}
                            </span>
                          </div>
                        </div>
                        <div className="assist-card-sub">{c.en}</div>
                        {c.autoTags && <div className="assist-card-tags">{c.autoTags}</div>}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {tab === 'presets' && (
              <>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '6px 10px',
                    marginBottom: 8,
                    borderRadius: 9,
                    background: 'var(--glass-well)',
                    border: '1px solid var(--border-glow)',
                    fontSize: 11.5,
                    color: 'var(--text-secondary)'
                  }}
                >
                  <span>找群友动作细节 / 结构化长文话术？它们收纳在「模板」与「NSFW」页签内</span>
                  <div style={{ display: 'inline-flex', gap: 5, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={() => {
                        setTab('templates');
                        setTemplateCat('群友精选·结构化');
                      }}
                    >
                      看群友结构化
                    </button>
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={() => {
                        setTab('templates');
                        setTemplateCat('群友精选·Tag');
                      }}
                    >
                      看群友Tag
                    </button>
                    {showNsfw && (
                      <button
                        type="button"
                        className="chip-btn"
                        onClick={() => {
                          setTab('nsfw');
                          setNsfwSubTab('templates');
                        }}
                      >
                        看 NSFW 模板
                      </button>
                    )}
                  </div>
                </div>
                {renderActionBar()}
                {renderInlineForms()}
                {renderSourceSwitcher()}
                {isMountedMode ? (
                  renderMountedScenesPanel()
                ) : (
                  <>
                    <div className="chip-scroll-row">
                      {['全部', ...sfwPresetCats].map((pc) => (
                        <button
                          key={pc}
                          type="button"
                          className={`chip-btn ${presetCat === pc ? 'active' : ''}`}
                          onClick={() => setPresetCat(pc)}
                        >
                          {pc}
                        </button>
                      ))}
                    </div>

                    {selectedPresetKeys.length > 0 && (
                      <div className="assist-stack-bar">
                        <span>已叠加 {selectedPresetKeys.length} 套预设</span>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleApplyStackedPresets(sfwPresets)}
                        >
                          <Sparkles size={11} /> 一键叠加套用
                        </button>
                      </div>
                    )}

                    <div className="assist-card-list">{sfwPresetMatches.map(renderPresetCard)}</div>
                  </>
                )}
              </>
            )}

            {tab === 'templates' && (
              <>
                {renderActionBar()}
                {renderInlineForms()}
                {renderSourceSwitcher()}
                {isMountedMode ? (
                  renderMountedScenesPanel()
                ) : (
                  <>
                    <div className="chip-scroll-row">
                      {['全部', ...sfwTemplateCats].map((tc) => (
                        <button
                          key={tc}
                          type="button"
                          className={`chip-btn ${templateCat === tc ? 'active' : ''}`}
                          onClick={() => setTemplateCat(tc)}
                        >
                          {tc}
                        </button>
                      ))}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginBottom: 6 }}>
                      结构化母题模板默认一键覆盖套用（含群友署名与配套负向自动填入），也可点「追加」
                    </div>
                    <div className="assist-card-list">{sfwTemplateMatches.map(renderTemplateCard)}</div>
                  </>
                )}
              </>
            )}

            {tab === 'nsfw' && (
              <>
                {!showNsfw ? (
                  <div className="assist-nsfw-lock">
                    <div className="assist-nsfw-lock-icon">
                      <Lock size={22} />
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>NSFW 专属板块（当前已锁定隐藏）</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                      已将 {nsfwTemplates.length} 套成人向模板（含江小皮 MOSS 35 式、群友 R18
                      配方、线条/二次元/写实/视频 NSFW）与 {nsfwTagTotal} 个成人词库标签独立收纳，避免公共界面误触。
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => onToggleShowNsfw?.(true)}
                    >
                      <Unlock size={13} /> 解锁 NSFW 板块
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="assist-action-bar">
                      <div className="chip-scroll-row" style={{ marginBottom: 0 }}>
                        <button
                          type="button"
                          className={`chip-btn ${nsfwSubTab === 'templates' ? 'active' : ''}`}
                          onClick={() => setNsfwSubTab('templates')}
                        >
                          NSFW 模板 ({nsfwTemplates.length})
                        </button>
                        <button
                          type="button"
                          className={`chip-btn ${nsfwSubTab === 'presets' ? 'active' : ''}`}
                          onClick={() => setNsfwSubTab('presets')}
                        >
                          NSFW 预设 ({nsfwPresets.length})
                        </button>
                        <button
                          type="button"
                          className={`chip-btn ${nsfwSubTab === 'tags' ? 'active' : ''}`}
                          onClick={() => setNsfwSubTab('tags')}
                        >
                          NSFW 标签 ({nsfwTagTotal})
                        </button>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onToggleShowNsfw?.(false)}
                        title="重新锁定并隐藏 NSFW 板块"
                      >
                        <Lock size={11} /> 锁定隐藏
                      </button>
                    </div>

                    {nsfwSubTab !== 'tags' && (
                      <>
                        {renderActionBar()}
                        {renderInlineForms()}
                        {renderSourceSwitcher()}
                      </>
                    )}

                    {nsfwSubTab !== 'tags' && isMountedMode ? (
                      renderMountedScenesPanel()
                    ) : nsfwSubTab === 'templates' && (
                      <>
                        <div className="chip-scroll-row">
                          {['全部', ...nsfwTemplateCats].map((tc) => (
                            <button
                              key={tc}
                              type="button"
                              className={`chip-btn ${nsfwTemplateCat === tc ? 'active' : ''}`}
                              onClick={() => setNsfwTemplateCat(tc)}
                            >
                              {tc}
                            </button>
                          ))}
                        </div>
                        <div className="assist-card-list">
                          {nsfwTemplateMatches.map(renderTemplateCard)}
                        </div>
                      </>
                    )}

                    {!(nsfwSubTab !== 'tags' && isMountedMode) && nsfwSubTab === 'presets' && (
                      <>
                        {nsfwPresetCats.length > 0 && (
                          <div className="chip-scroll-row">
                            {['全部', ...nsfwPresetCats].map((pc) => (
                              <button
                                key={pc}
                                type="button"
                                className={`chip-btn ${nsfwPresetCat === pc ? 'active' : ''}`}
                                onClick={() => setNsfwPresetCat(pc)}
                              >
                                {pc}
                              </button>
                            ))}
                          </div>
                        )}
                        {selectedPresetKeys.length > 0 && (
                          <div className="assist-stack-bar">
                            <span>已叠加 {selectedPresetKeys.length} 套预设</span>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => handleApplyStackedPresets(nsfwPresets)}
                            >
                              <Sparkles size={11} /> 一键叠加套用
                            </button>
                          </div>
                        )}
                        {nsfwPresetMatches.length === 0 ? (
                          <div className="empty-state">
                            暂无自定义 NSFW 词组预设，可点上方「新建提示词」或「导入文件」加入此处
                          </div>
                        ) : (
                          <div className="assist-card-list">
                            {nsfwPresetMatches.map(renderPresetCard)}
                          </div>
                        )}
                      </>
                    )}

                    {nsfwSubTab === 'tags' && (
                      <>
                        <div className="chip-scroll-row">
                          <button
                            type="button"
                            className={`chip-btn ${nsfwTagCatId === 'all' ? 'active' : ''}`}
                            onClick={() => setNsfwTagCatId('all')}
                          >
                            全部 NSFW 分类
                          </button>
                          {nsfwTagCats.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              className={`chip-btn ${nsfwTagCatId === c.id ? 'active' : ''}`}
                              onClick={() => setNsfwTagCatId(c.id)}
                            >
                              {c.name}
                            </button>
                          ))}
                        </div>
                        <div className="assist-tag-grid">
                          {nsfwTagMatches.map((t) => {
                            const active = hasTokenInPrompt(currentPositive, t.en);
                            return (
                              <button
                                key={`${t.catId}-${t.en}`}
                                type="button"
                                className={`assist-tag-pill ${active ? 'active' : ''}`}
                                title={`${t.catName}: ${t.en}${active ? '（已在正向框，再次点击移除）' : ''}`}
                                onClick={(e) => {
                                  const res = toggleSingleTagInPrompt(
                                    currentPositive,
                                    t.en,
                                    e.shiftKey
                                  );
                                  onReplacePositive(res.next);
                                }}
                              >
                                <span className="assist-tag-zh">{t.zh || t.en}</span>
                                <span className="assist-tag-en">{t.en}</span>
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        )}

        <div className="assist-footer">
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleConvertCurrentToNatural}
            title="把当前正向标签整理为 MOSS 自然语言草稿"
          >
            <Wand2 size={12} /> 转成自然语言
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={(e) => handleSmartNeg(e.shiftKey)}
            title="按当前正向自动推导负向词（Shift+点击=全量版）"
          >
            ↩ 智能推负向
          </button>
        </div>
      </aside>
    </div>
  );
};
