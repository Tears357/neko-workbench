import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Columns, Copy, Eye, EyeOff, FileJson, Film, FolderOpen, Gem, Lock, Maximize2, RefreshCw, ScanEye, Settings, Sparkles, Trash2, Unlock, X, Zap } from 'lucide-react';
import { isPathInNsfwGallery, normalizePrivacyKey } from '../../core/privacyHelper';
import type { ComfyStatus, FullRecreatePatch, GalleryItem, GalleryMetadata, PrivacyConfig, PrivacyMaskMode, UpscaleConfig } from '../../shared/types';
import { exportGalleryCollage, type CollageEntry, type CollageLayout } from './galleryCollageExporter';
import { PrivacyMedia } from './PrivacyMedia';
import { SectionLabel, toMediaUrl } from './ui';

interface Props {
  onSendToTela: (file:string,mode:'fl2va'|'ref2va'|'upscale') => void;
  telaMounted?: boolean;
  customExportDir?: string;
  customExportMode?: 'off' | 'move' | 'copy';
  gallerySource?: 'output' | 'custom';
  onGallerySourceChange?: (next: 'output' | 'custom') => void;
  upscaleConfig?: UpscaleConfig;
  comfyStatus?: ComfyStatus;
  privacy?: PrivacyConfig;
  bossKeyActive: boolean;
  vaultedPaths?: string[];
  onToggleVaultArtwork?: (item: GalleryItem) => void;
  onUpdatePrivacy: (patch: Partial<PrivacyConfig>) => void;
  onLoadWorkflowToStudio: (filePath: string, raw: unknown) => void;
  onSendToInterrogate: (filePath: string) => void;
  onFullRecreateToStudio?: (patch: FullRecreatePatch) => void;
  onOpenSettings?: () => void;
  onUpscaleStarted?: () => void;
  onNotify: (msg: string) => void;
}

export const GalleryView: React.FC<Props> = ({
  onSendToTela,
  telaMounted = false,
  customExportDir,
  customExportMode,
  gallerySource,
  onGallerySourceChange,
  upscaleConfig,
  comfyStatus,
  privacy,
  bossKeyActive,
  vaultedPaths = [],
  onToggleVaultArtwork,
  onUpdatePrivacy,
  onLoadWorkflowToStudio,
  onSendToInterrogate,
  onFullRecreateToStudio,
  onOpenSettings,
  onUpscaleStarted,
  onNotify
}) => {
  const GALLERY_SOURCE_KEY = 'neko_gallery_source_v1';
  const [source, setSource] = useState<'output' | 'custom'>(() => {
    if (!customExportDir) return 'output';
    if (gallerySource === 'custom' || gallerySource === 'output') return gallerySource;
    try {
      const saved = localStorage.getItem(GALLERY_SOURCE_KEY);
      if (saved === 'custom' || saved === 'output') return saved;
    } catch { /* ignore */ }
    if (customExportMode && customExportMode !== 'off') return 'custom';
    return 'output';
  });
  useEffect(() => {
    if (!customExportDir) {
      if (source !== 'output') setSource('output');
      return;
    }
    if (gallerySource === 'custom' || gallerySource === 'output') {
      if (gallerySource !== source) setSource(gallerySource);
      return;
    }
    try {
      const saved = localStorage.getItem(GALLERY_SOURCE_KEY);
      if (saved === 'custom' || saved === 'output') {
        if (saved !== source) setSource(saved);
        return;
      }
    } catch { /* ignore */ }
    if (customExportMode && customExportMode !== 'off' && source !== 'custom') {
      setSource('custom');
    }
  }, [customExportDir, gallerySource, customExportMode]);
  const switchGallerySource = (next: 'output' | 'custom') => {
    setSource(next);
    try { localStorage.setItem(GALLERY_SOURCE_KEY, next); } catch { /* ignore */ }
    onGallerySourceChange?.(next);
    setSelectedSubfolder('');
    setSelectedItem(null);
    setMeta(null);
    setItems([]);
    setSubfolders([]);
  };
  const requestId = useRef(0);
  const [subfolders, setSubfolders] = useState<string[]>([]);
  const [selectedSubfolder, setSelectedSubfolder] = useState('');
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<GalleryItem | null>(null);
  const [meta, setMeta] = useState<GalleryMetadata | null>(null);

  const [collageMode, setCollageMode] = useState(false);
  const [entries, setEntries] = useState<CollageEntry[]>([]);
  const [layout, setLayout] = useState<CollageLayout>('2x1');
  const [showParams, setShowParams] = useState(true);
  const [exporting, setExporting] = useState(false);
  const pending = useRef<{ entries: CollageEntry[]; blocked?: string } | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [comparePeek, setComparePeek] = useState(false);
  const [slotA, setSlotA] = useState<GalleryItem | null>(null);
  const [slotB, setSlotB] = useState<GalleryItem | null>(null);
  const [splitPct, setSplitPct] = useState(50);
  const [compareZoom, setCompareZoom] = useState(1);
  const [comparePan, setComparePan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [compareFullscreen, setCompareFullscreen] = useState(false);
  const [upscaleScale, setUpscaleScale] = useState<number>(upscaleConfig?.defaultScale ?? 2.0);
  const [upscaling, setUpscaling] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxZoom, setLightboxZoom] = useState<1 | 1.5 | 2>(1);
  const [privacyFilter, setPrivacyFilter] = useState<'all' | 'regular' | 'private'>('all');
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    item: GalleryItem;
  } | null>(null);
  const compareRef = useRef<HTMLDivElement | null>(null);
  const compareFsRef = useRef<HTMLDivElement | null>(null);
  const dragModeRef = useRef<'split' | 'pan' | null>(null);
  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number }>({ x: 0, y: 0, origX: 0, origY: 0 });

  useEffect(() => {
    setCompareZoom(1);
    setComparePan({ x: 0, y: 0 });
  }, [slotA?.fullPath, slotB?.fullPath]);

  const setZoomClamped = (next: number) => {
    const z = Math.max(1, Math.min(5, Math.round(next * 100) / 100));
    setCompareZoom(z);
    if (z <= 1) setComparePan({ x: 0, y: 0 });
  };

  const compareZoomRef = useRef(compareZoom);
  compareZoomRef.current = compareZoom;
  const compareMaskedRef = useRef(false);

  useEffect(() => {
    if (!ctxMenu && !compareFullscreen && !lightboxOpen) return;
    const onClose = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (ctxMenu) setCtxMenu(null);
        else if (compareFullscreen) setCompareFullscreen(false);
        else if (lightboxOpen) setLightboxOpen(false);
      }
    };
    if (ctxMenu) {
      window.addEventListener('click', onClose);
      window.addEventListener('contextmenu', onClose);
    }
    window.addEventListener('keydown', onKey);
    return () => {
      if (ctxMenu) {
        window.removeEventListener('click', onClose);
        window.removeEventListener('contextmenu', onClose);
      }
      window.removeEventListener('keydown', onKey);
    };
  }, [ctxMenu, compareFullscreen, lightboxOpen]);

  useEffect(() => {
    const els = [compareRef.current, compareFsRef.current].filter(Boolean) as HTMLDivElement[];
    if (els.length === 0) return;
    const onWheel = (e: WheelEvent) => {
      if (compareMaskedRef.current) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.25 : -0.25;
      setZoomClamped(compareZoomRef.current + delta);
    };
    for (const el of els) el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      for (const el of els) el.removeEventListener('wheel', onWheel);
    };
  }, [compareMode, compareFullscreen, slotA?.fullPath, slotB?.fullPath]);

  useEffect(() => {
    if (bossKeyActive) {
      setComparePeek(false);
    }
  }, [bossKeyActive]);

  useEffect(() => {
    if (upscaleConfig?.defaultScale != null) {
      setUpscaleScale(upscaleConfig.defaultScale);
    }
  }, [upscaleConfig?.defaultScale]);

  const isComfyConnected = comfyStatus?.state === 'running' || comfyStatus?.state === 'attached';

  const handleGalleryUpscale = async () => {
    if (!selectedItem || upscaling) return;
    if (!isComfyConnected) {
      onNotify('请先启动或探测 ComfyUI 引擎后再使用一键超分');
      return;
    }
    setUpscaling(true);
    try {
      const res = await window.workbench.runUpscale({
        mediaPath: selectedItem.fullPath,
        mediaType: selectedItem.isVideo ? 'video' : 'image',
        scale: upscaleScale
      });
      if (res.node_errors && Object.keys(res.node_errors).length > 0) {
        onNotify(`超分提交存在节点警告：${JSON.stringify(res.node_errors)}`);
      } else {
        onNotify(
          `已提交${selectedItem.isVideo ? '视频' : '图片'} ×${upscaleScale} 超分任务（${
            res.mode === 'custom' ? '自定义工作流' : '原生 SeedVR2'
          }）`
        );
        onUpscaleStarted?.();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err));
    } finally {
      setUpscaling(false);
    }
  };

  const refresh = async (sub = selectedSubfolder) => {
    const id = ++requestId.current;
    const res = await window.workbench.listGallery(sub, source);
    if (id !== requestId.current) return;
    setSubfolders(res.subfolders);
    setItems(res.items);
  };

  useEffect(() => {
    void refresh(selectedSubfolder);
    const reload = () => void refresh(selectedSubfolder);
    window.addEventListener('workbench-global-refreshed', reload);
    return () => window.removeEventListener('workbench-global-refreshed', reload);
  }, [source, selectedSubfolder, customExportDir]);

  const handleSelectItem = async (item: GalleryItem) => {
    setSelectedItem(item);
    const parsedMeta = await window.workbench.readGalleryMeta(item.fullPath);
    setMeta(parsedMeta);
  };

  const handleDeleteGalleryItem = async (target: GalleryItem) => {
    const res = await window.workbench.deleteGalleryItem(target.fullPath);
    if (!res.ok) {
      onNotify(`删除失败: ${res.error || '未知错误'}`);
      return;
    }
    const idx = items.findIndex((it) => it.fullPath === target.fullPath);
    const remaining = items.filter((it) => it.fullPath !== target.fullPath);
    setItems(remaining);
    setEntries(prev => prev.filter(e => e.item.fullPath !== target.fullPath));
    if (slotA?.fullPath === target.fullPath) setSlotA(null);
    if (slotB?.fullPath === target.fullPath) setSlotB(null);
    if (selectedItem?.fullPath === target.fullPath) {
      const nextSel = remaining[idx] || remaining[idx - 1] || null;
      setSelectedItem(nextSel);
      if (nextSel) {
        void window.workbench.readGalleryMeta(nextSel.fullPath).then(setMeta).catch(() => setMeta(null));
      } else {
        setMeta(null);
      }
    }
    onNotify(`已移入系统回收站: ${target.filename}`);
  };

  const handleTriggerUpscaleForItem = async (target: GalleryItem) => {
    if (upscaling) return;
    if (!isComfyConnected) {
      onNotify('请先启动或探测 ComfyUI 引擎后再使用一键超分');
      return;
    }
    setUpscaling(true);
    try {
      const res = await window.workbench.runUpscale({
        mediaPath: target.fullPath,
        mediaType: target.isVideo ? 'video' : 'image',
        scale: upscaleScale
      });
      if (res.node_errors && Object.keys(res.node_errors).length > 0) {
        onNotify(`超分提交存在节点警告：${JSON.stringify(res.node_errors)}`);
      } else {
        onNotify(
          `已提交${target.isVideo ? '视频' : '图片'} ×${upscaleScale} 超分任务（${
            res.mode === 'custom' ? '自定义工作流' : '原生 SeedVR2'
          }）`
        );
        onUpscaleStarted?.();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err));
    } finally {
      setUpscaling(false);
    }
  };

  const nsfwVaultEnabled = Boolean(privacy?.nsfwVaultEnabled);
  const maskMode: PrivacyMaskMode = privacy?.maskMode || 'off';
  const resolvedMaskMode: 'veil' | 'mosaic' = maskMode === 'mosaic' ? 'mosaic' : 'veil';

  const visibleItems = useMemo(() => {
    if (!nsfwVaultEnabled || bossKeyActive) {
      return privacyFilter === 'private' ? [] : items;
    }
    if (privacyFilter === 'all') return items;
    return items.filter((item) => {
      const priv = isPathInNsfwGallery(item.fullPath, privacy);
      return privacyFilter === 'private' ? priv : !priv;
    });
  }, [items, privacy, privacyFilter, nsfwVaultEnabled, bossKeyActive]);

  const shouldMaskItem = (item: GalleryItem): boolean => {
    if (bossKeyActive) return true;
    if (maskMode !== 'off') return true;
    if (privacy?.autoMaskR18Outputs !== false && isPathInNsfwGallery(item.fullPath, privacy)) {
      return true;
    }
    return false;
  };

  const blockedReason = (selection: CollageEntry[]) => {
    if (bossKeyActive) return '老板键已开启，禁止导出原图拼图。';
    if (selection.some(e => shouldMaskItem(e.item))) return '所选图片受隐私遮罩保护，禁止导出原图拼图。';
    return '';
  };

  React.useLayoutEffect(() => {
    const job = pending.current;
    if (job) job.blocked ||= blockedReason(job.entries);
  });

  React.useLayoutEffect(() => () => {
    if (pending.current) pending.current.blocked = '已离开画廊，取消拼图导出。';
  }, []);

  const toggleEntry = (item: GalleryItem) => {
    if (exporting || item.isVideo) return;
    if (entries.some(e => e.item.fullPath === item.fullPath)) {
      setEntries(entries.filter(e => e.item.fullPath !== item.fullPath));
    } else if (entries.length < 4) {
      if (entries.length === 2 && layout === '2x1') setLayout('2x2');
      setEntries([...entries, { item, label: '' }]);
    } else onNotify('拼图最多选择 4 张图片');
  };

  const exportCollage = async () => {
    if (pending.current) return;
    const job = { entries, blocked: blockedReason(entries) };
    pending.current = job;
    setExporting(true);
    try {
      await exportGalleryCollage(entries, layout, showParams, () => {
        if (job.blocked) throw new Error(job.blocked);
      });
      onNotify('已生成 PNG 拼图，已请求下载');
    } catch (err) {
      onNotify(job.blocked || (err instanceof Error ? err.message : '拼图导出失败'));
    } finally {
      pending.current = null;
      setExporting(false);
    }
  };

  const handleToggleGalleryPrivate = (target: GalleryItem) => {
    const key = normalizePrivacyKey(target.fullPath);
    const cur = privacy?.nsfwGalleryPaths || [];
    const exists = cur.some((p) => normalizePrivacyKey(p) === key);
    const next = exists
      ? cur.filter((p) => normalizePrivacyKey(p) !== key)
      : [...cur, target.fullPath];
    onUpdatePrivacy({ nsfwGalleryPaths: next });
    onNotify(exists ? `已取消私密标记: ${target.filename}` : `已标记为私密防社死保护: ${target.filename}`);
  };

  const cycleMaskMode = () => {
    const next: PrivacyMaskMode =
      maskMode === 'off' ? 'veil' : maskMode === 'veil' ? 'mosaic' : 'off';
    onUpdatePrivacy({ maskMode: next });
    onNotify(
      next === 'off'
        ? '已关闭画廊防社死遮罩'
        : next === 'veil'
          ? '已开启纯色幕布防社死遮罩'
          : '已开启像素马赛克防社死遮罩'
    );
  };

  const updateSplitFromClientX = (clientX: number, targetEl?: HTMLElement | null) => {
    const el = targetEl || compareRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    setSplitPct(Math.max(0, Math.min(100, pct)));
  };

  const renderCompareViewport = (isFs: boolean, compareMasked: boolean) => {
    compareMaskedRef.current = compareMasked;
    const refObj = isFs ? compareFsRef : compareRef;
    const imgTransform = `translate(${comparePan.x}px, ${comparePan.y}px) scale(${compareZoom})`;
    return (
      <div
        ref={refObj}
        className={`compare-stage ${isFs ? 'compare-fullscreen-stage' : ''}`}
        style={{ cursor: compareMasked ? 'default' : compareZoom > 1 ? 'grab' : 'ew-resize' }}
        onPointerDown={(e) => {
          if (compareMasked) return;
          const target = e.target as HTMLElement;
          const hitDivider = Boolean(target.closest('.compare-divider'));
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          if (hitDivider || compareZoom <= 1) {
            dragModeRef.current = 'split';
            updateSplitFromClientX(e.clientX, e.currentTarget);
          } else {
            dragModeRef.current = 'pan';
            panStartRef.current = { x: e.clientX, y: e.clientY, origX: comparePan.x, origY: comparePan.y };
          }
        }}
        onPointerMove={(e) => {
          if (compareMasked || !dragModeRef.current) return;
          if (dragModeRef.current === 'split') {
            updateSplitFromClientX(e.clientX, e.currentTarget);
          } else {
            setComparePan({
              x: panStartRef.current.origX + (e.clientX - panStartRef.current.x),
              y: panStartRef.current.origY + (e.clientY - panStartRef.current.y)
            });
          }
        }}
        onPointerUp={() => {
          dragModeRef.current = null;
        }}
        onPointerCancel={() => {
          dragModeRef.current = null;
        }}
      >
        {compareMasked ? (
          <PrivacyMedia
            src={toMediaUrl(slotA!.fullPath)}
            alt="compare-masked"
            masked
            mode={resolvedMaskMode}
            forceLocked={bossKeyActive}
            allowPeek={false}
            badgeText={bossKeyActive ? '隐私模式已锁定' : 'A/B 对比已防社死遮罩'}
          />
        ) : (
          <>
            <div className="compare-layer-b">
              <img
                src={toMediaUrl(slotB!.fullPath)}
                alt="B"
                style={{ transform: imgTransform, transformOrigin: 'center center' }}
              />
            </div>
            <div className="compare-layer-a" style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}>
              <img
                src={toMediaUrl(slotA!.fullPath)}
                alt="A"
                style={{ transform: imgTransform, transformOrigin: 'center center' }}
              />
            </div>
            <div className="compare-divider" style={{ left: `${splitPct}%` }} title="拖动滑块对比 A / B">
              <div className="compare-handle">↔</div>
            </div>
          </>
        )}
        <span className="pill pill-cyan" style={{ position: 'absolute', bottom: 8, left: 8, zIndex: 4 }}>
          A: {slotA!.filename.slice(0, 18)}
        </span>
        <span className="pill pill-violet" style={{ position: 'absolute', bottom: 8, right: 8, zIndex: 4 }}>
          B: {slotB!.filename.slice(0, 18)}
        </span>
      </div>
    );
  };

  return (
    <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 410px', gap: 10, minWidth: 0, minHeight: 0 }}>
      <section className="pane">
        <div className="pane-header" style={{ flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>出图画廊</span>
            {customExportDir && (
              <>
                <select className="select" aria-label="画廊来源" style={{ width: 'auto' }} value={source}
                  onChange={(e) => switchGallerySource(e.target.value === 'custom' ? 'custom' : 'output')}>
                  <option value="output">默认输出目录</option>
                  <option value="custom">自定义存放目录</option>
                </select>
                {source === 'custom' && (
                  <span className="pill pill-emerald" style={{ fontSize: 10 }} title={`已锁定自定义目录：${customExportDir}`}>
                    <Lock size={9} /> 已锁定自定义
                  </span>
                )}
              </>
            )}
            <select
              className="select"
              style={{ paddingTop: 4, paddingBottom: 4, fontSize: 11.5 }}
              value={selectedSubfolder}
              onChange={(e) => {
                setSelectedSubfolder(e.target.value);

              }}
            >
              <option value="">全部子目录</option>
              {subfolders.map((sf) => (
                <option key={sf} value={sf}>
                  {sf}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {nsfwVaultEnabled && !bossKeyActive && (
              <div style={{ display: 'inline-flex', gap: 4 }}>
                {(
                  [
                    { id: 'all', label: '全部' },
                    { id: 'regular', label: '常规' },
                    { id: 'private', label: '私密' }
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`chip-btn ${privacyFilter === f.id ? 'active' : ''}`}
                    onClick={() => setPrivacyFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className={`btn btn-sm ${maskMode !== 'off' ? 'btn-primary' : ''}`}
              onClick={cycleMaskMode}
              title="切换零显存防社死遮罩模式（关闭 → 纯色幕布 → 像素马赛克）"
            >
              {maskMode === 'off' ? <Eye size={12} /> : <EyeOff size={12} />}
              {maskMode === 'off'
                ? '遮罩: 关'
                : maskMode === 'veil'
                  ? '遮罩: 幕布'
                  : '遮罩: 马赛克'}
            </button>
            <button
              className={`btn btn-sm ${compareMode ? 'btn-primary' : ''}`}
              disabled={exporting}
              onClick={() => { setCollageMode(false); setCompareMode((v) => !v); }}
            >
              <Columns size={12} /> {compareMode ? '退出 A/B 对比' : 'A/B 滑块对比'}
            </button>
            <button className={`btn btn-sm ${collageMode ? 'btn-primary' : ''}`} disabled={exporting}
              onClick={() => { setCompareMode(false); setCollageMode(!collageMode); }}>
              {collageMode ? '退出拼图' : '拼图对比'}
            </button>
            <button className="btn btn-sm" onClick={() => void refresh()}>
              <RefreshCw size={12} /> 刷新
            </button>
            <button
              className="btn btn-sm"
              onClick={() => {
                void (source === 'custom' && customExportDir
                  ? window.workbench.openModelFolder(customExportDir)
                  : window.workbench.openOutputFolder()).then((err) => {
                  if (err) onNotify(err);
                });
              }}
            >
              <FolderOpen size={12} /> 打开目录
            </button>
          </div>
        </div>

        <div className="pane-scroll">
          {visibleItems.length === 0 ? (
            <div style={{ color: 'var(--text-tertiary)', padding: 20 }}>暂无匹配出图文件。</div>
          ) : (
            <div className="gallery-grid">
              {visibleItems.map((item) => {
                const position = entries.findIndex(e => e.item.fullPath === item.fullPath);
                const isA = slotA?.fullPath === item.fullPath;
                const isB = slotB?.fullPath === item.fullPath;
                const itemIsPriv = isPathInNsfwGallery(item.fullPath, privacy);
                const masked = shouldMaskItem(item);
                return (
                  <div
                    key={item.fullPath}
                    className={`gallery-card ${(collageMode ? position >= 0 : selectedItem?.fullPath === item.fullPath) ? 'active' : ''}`}
                    onClick={() => collageMode ? toggleEntry(item) : void handleSelectItem(item)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const menuW = 196;
                      const menuH = 212;
                      const x = Math.min(e.clientX, window.innerWidth - menuW - 12);
                      const y = Math.min(e.clientY, window.innerHeight - menuH - 12);
                      setCtxMenu({ x: Math.max(8, x), y: Math.max(8, y), item });
                    }}
                  >
                    <div className="gallery-card-media">
                      <PrivacyMedia
                        src={toMediaUrl(item.fullPath)}
                        alt={item.filename}
                        isVideo={item.isVideo}
                        fit="cover"
                        mediaLoading="lazy"
                        masked={masked}
                        mode={resolvedMaskMode}
                        forceLocked={bossKeyActive}
                        badgeText={itemIsPriv && !bossKeyActive ? '私密成片已遮罩' : '已遮罩保护'}
                      />
                      {itemIsPriv && !bossKeyActive && (
                        <span className="privacy-private-pill" title="已标记为私密图片">
                          <Lock size={9} /> 私密
                        </span>
                      )}
                      {item.isVideo && !masked && (
                        <span
                          className="pill pill-violet"
                          style={{ position: 'absolute', top: 6, right: 6, fontSize: 10 }}
                        >
                          <Film size={10} /> 视频
                        </span>
                      )}
                    </div>
                    <div style={{ padding: '7px 9px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}
                        title={item.filename}
                      >
                        {item.filename}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 10, color: 'var(--text-tertiary)' }} className="tabular">
                          {item.subfolder || '根目录'} · {(item.sizeBytes / 1048576).toFixed(1)}M
                        </span>
                        {collageMode && !item.isVideo && (
                          <label className="collage-check" onClick={e => e.stopPropagation()}>
                            <input type="checkbox" checked={position >= 0} disabled={exporting}
                              onChange={() => toggleEntry(item)} />
                            {position >= 0 ? '#' + (position + 1) : '选择'}
                          </label>
                        )}
                        {compareMode && (
                          <div style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
                            <button
                              className={`chip-btn ${isA ? 'active' : ''}`}
                              style={{ padding: '1px 6px', fontSize: 10 }}
                              onClick={() => setSlotA(item)}
                            >
                              A
                            </button>
                            <button
                              className={`chip-btn ${isB ? 'active' : ''}`}
                              style={{ padding: '1px 6px', fontSize: 10 }}
                              onClick={() => setSlotB(item)}
                            >
                              B
                            </button>
                          </div>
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

      <section className="pane">
        <div className="pane-header">
          <span>{collageMode ? '拼图对比' : compareMode ? 'A / B 滑块对比 & 参数' : 'PNG 参数回溯'}</span>
        </div>
        <div className="pane-scroll">
          {collageMode && (
            <div className="card collage-controls">
              <div className="card-title">
                按勾选顺序排列 · 已选 {entries.length}/4
                <button className="btn btn-sm" disabled={exporting} onClick={() => setEntries([])}>清空</button>
              </div>
              <select className="select" aria-label="拼图布局" value={layout} disabled={exporting}
                onChange={e => setLayout(e.target.value as CollageLayout)}>
                <option value="2x1" disabled={entries.length > 2}>2×1 横排</option>
                <option value="2x2">2×2 网格</option>
                <option value="4x1">4×1 横排</option>
              </select>
              <label className="collage-check">
                <input type="checkbox" checked={showParams} disabled={exporting} onChange={e => setShowParams(e.target.checked)} />
                显示参数角标，标签留空时使用文件名
              </label>
              {entries.map(({ item, label }, i) => (
                <div key={item.fullPath} className="collage-check">
                  #{i + 1}
                  <input aria-label={`图片 ${i + 1} 标签`} value={label} maxLength={70} disabled={!showParams || exporting}
                    placeholder={item.filename} title={item.filename}
                    onChange={e => setEntries(entries.map((v, j) => i === j ? { ...v, label: e.target.value } : v))} />
                  <button className="btn btn-sm" disabled={exporting} aria-label="移除" onClick={() => toggleEntry(item)}><X size={12} /></button>
                </div>
              ))}
              {blockedReason(entries) && <span role="alert">{blockedReason(entries)}</span>}
              <button className="btn btn-primary" disabled={entries.length < 2 || exporting} onClick={exportCollage}>
                {exporting ? '正在生成…' : '导出 PNG 拼图'}
              </button>
            </div>
          )}
          {compareMode && (
            <div className="card">
              <SectionLabel
                title="左右滑块对比"
                right={<span className="pill pill-cyan tabular">{Math.round(splitPct)}%</span>}
              />
              {slotA && slotB ? (
                (() => {
                  const compareNeedsMask = shouldMaskItem(slotA) || shouldMaskItem(slotB);
                  const compareMasked = compareNeedsMask && (bossKeyActive || !comparePeek);
                  return (
                    <>
                      <div className="compare-toolbar">
                        <button type="button" className="chip-btn" onClick={() => setZoomClamped(compareZoom - 0.5)} title="缩小">−</button>
                        {[1, 2, 3].map((z) => (
                          <button key={z} type="button" className={`chip-btn tabular ${Math.abs(compareZoom - z) < 0.05 ? 'active' : ''}`}
                            onClick={() => setZoomClamped(z)}>{z * 100}%</button>
                        ))}
                        <button type="button" className="chip-btn" onClick={() => setZoomClamped(compareZoom + 0.5)} title="放大">＋</button>
                        <span className="pill pill-slate tabular" style={{ fontSize: 10 }}>{Math.round(compareZoom * 100)}%</span>
                        <button type="button" className="chip-btn" onClick={() => setCompareFullscreen(true)} title="打开全屏 A/B 放大对比">
                          <Maximize2 size={10} /> 全屏对比
                        </button>
                      </div>
                      {renderCompareViewport(false, compareMasked)}
                      {compareZoom > 1 && (
                        <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>
                          滚轮缩放 · 拖画面平移查看细节 · 拖中间竖线/圆点滑动 A/B 对比
                        </div>
                      )}
                      {compareNeedsMask && !bossKeyActive && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setComparePeek((v) => !v)}
                          >
                            {compareMasked ? (
                              <>
                                <Eye size={12} /> 临时查看对比
                              </>
                            ) : (
                              <>
                                <EyeOff size={12} /> 重新遮罩
                              </>
                            )}
                          </button>
                        </div>
                      )}
                      {!compareMasked && (
                        <input
                          type="range"
                          className="atelier-range"
                          min={0}
                          max={100}
                          value={splitPct}
                          style={{ '--pct': `${splitPct}%` } as React.CSSProperties}
                          onChange={(e) => setSplitPct(Number(e.target.value))}
                        />
                      )}
                      {compareFullscreen && (
                        <div className="modal-backdrop" onClick={() => setCompareFullscreen(false)}>
                          <div
                            className="modal-panel"
                            style={{ width: '92vw', maxWidth: 1400, maxHeight: '92vh', display: 'flex', flexDirection: 'column', gap: 10, padding: 14 }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="pane-header" style={{ padding: 0 }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                                <Columns size={15} /> 全屏 A / B 放大对比
                                <span className="pill pill-cyan tabular">{Math.round(splitPct)}%</span>
                                <span className="pill pill-slate tabular">{Math.round(compareZoom * 100)}%</span>
                              </span>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                {[1, 1.5, 2, 3, 4].map((z) => (
                                  <button key={z} type="button" className={`chip-btn tabular ${Math.abs(compareZoom - z) < 0.05 ? 'active' : ''}`}
                                    onClick={() => setZoomClamped(z)}>{z * 100}%</button>
                                ))}
                                <button type="button" className="btn btn-sm" onClick={() => setCompareFullscreen(false)}>
                                  <X size={13} /> 关闭
                                </button>
                              </div>
                            </div>
                            {renderCompareViewport(true, compareMasked)}
                            {!compareMasked && (
                              <input
                                type="range"
                                className="atelier-range"
                                min={0}
                                max={100}
                                value={splitPct}
                                style={{ '--pct': `${splitPct}%` } as React.CSSProperties}
                                onChange={(e) => setSplitPct(Number(e.target.value))}
                              />
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()
              ) : (
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  请在左侧卡片右下角分别点选 <strong>A</strong> 与 <strong>B</strong> 两张图即可拖动对比。
                </div>
              )}
            </div>
          )}

          {collageMode ? <div>勾选左侧 2～4 张非视频图片。未填满的格子会留空。</div> : !selectedItem ? (
            <div style={{ color: 'var(--text-tertiary)' }}>点击左侧任意 PNG 图片查看内嵌参数与工作流。</div>
          ) : (
            <>
              {!compareMode && (
                <div className="viewport-stage" style={{ minHeight: 240, flex: 'none' }}>
                  <PrivacyMedia
                    src={toMediaUrl(selectedItem.fullPath)}
                    alt={selectedItem.filename}
                    isVideo={selectedItem.isVideo}
                    fit="contain"
                    videoControls
                    videoAutoPlay
                    videoLoop
                    videoMuted
                    imgStyle={{ maxHeight: 260 }}
                    masked={shouldMaskItem(selectedItem)}
                    mode={resolvedMaskMode}
                    forceLocked={bossKeyActive}
                    badgeText="右侧预览已开启防社死遮罩"
                  />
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
                        disabled={upscaling || !isComfyConnected}
                        onClick={() => void handleGalleryUpscale()}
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
                      >
                        <Maximize2 size={11} /> 放大
                      </button>
                      {meta?.workflowJson && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onLoadWorkflowToStudio(selectedItem.fullPath, meta.workflowJson)}
                        >
                          <FileJson size={11} /> 导入参数
                        </button>
                      )}
                      {onOpenSettings && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="在设置中导入自定义图片/视频超分工作流（原生超分需 ComfyUI ≥ 0.42.3）"
                          onClick={onOpenSettings}
                        >
                          <Settings size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
              <div className="card">
                <div className="card-title">
                  <span>{selectedItem.filename}</span>
                  <button
                    className="btn btn-sm"
                    onClick={() => void window.workbench.revealGalleryFile(selectedItem.fullPath)}
                  >
                    <FolderOpen size={11} /> 定位文件
                  </button>
                </div>
                {meta?.seed !== undefined && (
                  <div style={{ fontSize: 11.5 }} className="tabular">
                    <strong>Seed:</strong> {meta.seed}
                  </div>
                )}
                {meta?.positivePrompts.map((p, idx) => (
                  <div
                    key={idx}
                    style={{
                      fontSize: 11,
                      background: 'var(--glass-well)',
                      border: '1px solid var(--border-glow)',
                      padding: 10,
                      borderRadius: 10,
                      maxHeight: 130,
                      overflowY: 'auto',
                      color: 'var(--text-secondary)'
                    }}
                  >
                    {p}
                  </div>
                ))}
                {meta?.positivePrompts && meta.positivePrompts.length > 0 && (
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      void navigator.clipboard.writeText(meta.positivePrompts.join('\n\n'));
                      onNotify('已复制原图提示词');
                    }}
                  >
                    <Copy size={12} /> 复制提示词
                  </button>
                )}
                {!selectedItem.isVideo && onToggleVaultArtwork && (
                  <button
                    className={`btn btn-sm ${
                      vaultedPaths.some((p) => normalizePrivacyKey(p) === normalizePrivacyKey(selectedItem.fullPath))
                        ? 'btn-primary'
                        : ''
                    }`}
                    onClick={() => onToggleVaultArtwork(selectedItem)}
                  >
                    <Gem size={12} />{' '}
                    {vaultedPaths.some((p) => normalizePrivacyKey(p) === normalizePrivacyKey(selectedItem.fullPath))
                      ? '已收入水晶收藏室'
                      : '收入水晶收藏室'}
                  </button>
                )}
                  {!selectedItem.isVideo && <>
                    <button className="btn btn-sm" onClick={() => onSendToTela(selectedItem.fullPath,'fl2va')}>送入 Tela 首帧 (路线 B)</button>
                    <button className="btn btn-sm" onClick={() => onSendToTela(selectedItem.fullPath,'ref2va')}>送入 Tela 参考图 (路线 A)</button>
                  </>}
                  {selectedItem.isVideo && telaMounted && (
                    <button className="btn btn-sm" onClick={() => onSendToTela(selectedItem.fullPath,'upscale')}>
                      ⚡ Tela RelayVSR 超分
                    </button>
                  )}
                {!selectedItem.isVideo && (
                  <button
                    className="btn btn-sm"
                    onClick={() => onSendToInterrogate(selectedItem.fullPath)}
                  >
                    <ScanEye size={12} /> 送去反推扒画风
                  </button>
                )}
                {!selectedItem.isVideo &&
                  onFullRecreateToStudio &&
                  meta &&
                  (meta.unet ||
                    meta.positivePrompts.length > 0 ||
                    (meta.loras && meta.loras.length > 0) ||
                    meta.seed !== undefined) && (
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        onFullRecreateToStudio({
                          label: selectedItem.filename,
                          unet: meta.unet,
                          clip: meta.clip,
                          vae: meta.vae,
                          positivePrompt: meta.positivePrompts[0],
                          negativePrompt: meta.negativePrompt,
                          seed: meta.seed,
                          steps: meta.steps,
                          cfg: meta.cfg,
                          sampler: meta.sampler,
                          scheduler: meta.scheduler,
                          width: meta.imageWidth,
                          height: meta.imageHeight,
                          loras: meta.loras
                        })
                      }
                      title="把原图的底模、CLIP、VAE、LoRA、提示词、Seed、步数、CFG 与尺寸一键填入当前创作页"
                    >
                      <Zap size={12} /> 全参数一键复现到创作页
                    </button>
                  )}
                {meta?.workflowJson && (
                  <button
                    className="btn btn-primary"
                    onClick={() => onLoadWorkflowToStudio(selectedItem.fullPath, meta.workflowJson)}
                  >
                    <FileJson size={13} /> 一键加载此图工作流到工作台
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      {ctxMenu && (
        <div
          className="gallery-context-menu"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <button
            type="button"
            className="gallery-context-item danger"
            onClick={() => {
              const target = ctxMenu.item;
              setCtxMenu(null);
              void handleDeleteGalleryItem(target);
            }}
          >
            <Trash2 size={13} /> 移入回收站删除
          </button>
          <button
            type="button"
            className="gallery-context-item"
            onClick={() => {
              const target = ctxMenu.item;
              setCtxMenu(null);
              void window.workbench.revealGalleryFile(target.fullPath);
            }}
          >
            <FolderOpen size={13} /> 打开所在目录
          </button>
          <button
            type="button"
            className="gallery-context-item"
            onClick={() => {
              const target = ctxMenu.item;
              setCtxMenu(null);
              void navigator.clipboard.writeText(target.fullPath);
              onNotify('已复制文件路径');
            }}
          >
            <Copy size={13} /> 复制文件路径
          </button>
          <button
            type="button"
            className="gallery-context-item"
            onClick={() => {
              const target = ctxMenu.item;
              setCtxMenu(null);
              handleToggleGalleryPrivate(target);
            }}
          >
            {isPathInNsfwGallery(ctxMenu.item.fullPath, privacy) ? (
              <>
                <Unlock size={13} /> 取消私密隐藏
              </>
            ) : (
              <>
                <Lock size={13} /> 标记为私密隐藏
              </>
            )}
          </button>
          <button
            type="button"
            className="gallery-context-item"
            onClick={() => {
              const target = ctxMenu.item;
              setCtxMenu(null);
              void handleTriggerUpscaleForItem(target);
            }}
          >
            <Sparkles size={13} /> 一键超分 (×{upscaleScale})
          </button>
        </div>
      )}

      {lightboxOpen && selectedItem && (
        <div className="lightbox-backdrop" onClick={() => setLightboxOpen(false)}>
          <div className="lightbox-toolbar" onClick={(e) => e.stopPropagation()}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>{selectedItem.filename}</span>
            {!selectedItem.isVideo && (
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
              <X size={12} /> 关闭
            </button>
          </div>
          <div className="lightbox-stage" onClick={(e) => e.stopPropagation()}>
            <PrivacyMedia
              src={toMediaUrl(selectedItem.fullPath)}
              alt={selectedItem.filename}
              isVideo={selectedItem.isVideo}
              fit="contain"
              videoControls
              videoAutoPlay
              videoLoop
              imgStyle={!selectedItem.isVideo ? { transform: `scale(${lightboxZoom})` } : undefined}
              masked={shouldMaskItem(selectedItem)}
              mode={resolvedMaskMode}
              forceLocked={bossKeyActive}
              badgeText="全屏防社死遮罩中"
            />
          </div>
        </div>
      )}
    </div>
  );
};
