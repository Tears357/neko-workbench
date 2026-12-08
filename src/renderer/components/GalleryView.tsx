import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Columns, Copy, Eye, EyeOff, FileJson, Film, FolderOpen, Lock, Maximize2, RefreshCw, ScanEye, Settings, Sparkles, Trash2, Unlock, X } from 'lucide-react';
import { isPathInNsfwGallery, normalizePrivacyKey } from '../../core/privacyHelper';
import type { ComfyStatus, GalleryItem, GalleryMetadata, PrivacyConfig, PrivacyMaskMode, UpscaleConfig } from '../../shared/types';
import { PrivacyMedia } from './PrivacyMedia';
import { SectionLabel, toMediaUrl } from './ui';

interface Props {
  upscaleConfig?: UpscaleConfig;
  comfyStatus?: ComfyStatus;
  privacy?: PrivacyConfig;
  bossKeyActive: boolean;
  onUpdatePrivacy: (patch: Partial<PrivacyConfig>) => void;
  onLoadWorkflowToStudio: (filePath: string, raw: unknown) => void;
  onSendToInterrogate: (filePath: string) => void;
  onOpenSettings?: () => void;
  onUpscaleStarted?: () => void;
  onNotify: (msg: string) => void;
}

export const GalleryView: React.FC<Props> = ({
  upscaleConfig,
  comfyStatus,
  privacy,
  bossKeyActive,
  onUpdatePrivacy,
  onLoadWorkflowToStudio,
  onSendToInterrogate,
  onOpenSettings,
  onUpscaleStarted,
  onNotify
}) => {
  const [subfolders, setSubfolders] = useState<string[]>([]);
  const [selectedSubfolder, setSelectedSubfolder] = useState('');
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<GalleryItem | null>(null);
  const [meta, setMeta] = useState<GalleryMetadata | null>(null);

  const [compareMode, setCompareMode] = useState(false);
  const [comparePeek, setComparePeek] = useState(false);
  const [slotA, setSlotA] = useState<GalleryItem | null>(null);
  const [slotB, setSlotB] = useState<GalleryItem | null>(null);
  const [splitPct, setSplitPct] = useState(50);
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
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!ctxMenu) return;
    const onClose = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null);
    };
    window.addEventListener('click', onClose);
    window.addEventListener('contextmenu', onClose);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', onClose);
      window.removeEventListener('contextmenu', onClose);
      window.removeEventListener('keydown', onKey);
    };
  }, [ctxMenu]);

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
    const res = await window.workbench.listGallery(sub);
    setSubfolders(res.subfolders);
    setItems(res.items);
  };

  useEffect(() => {
    void refresh('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const updateSplitFromClientX = (clientX: number) => {
    if (!compareRef.current) return;
    const rect = compareRef.current.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    setSplitPct(Math.max(0, Math.min(100, pct)));
  };

  return (
    <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 410px', gap: 10, minWidth: 0, minHeight: 0 }}>
      <section className="pane">
        <div className="pane-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>出图画廊</span>
            <select
              className="select"
              style={{ paddingTop: 4, paddingBottom: 4, fontSize: 11.5 }}
              value={selectedSubfolder}
              onChange={(e) => {
                setSelectedSubfolder(e.target.value);
                void refresh(e.target.value);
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
              onClick={() => setCompareMode((v) => !v)}
            >
              <Columns size={12} /> {compareMode ? '退出 A/B 对比' : 'A/B 滑块对比'}
            </button>
            <button className="btn btn-sm" onClick={() => void refresh()}>
              <RefreshCw size={12} /> 刷新
            </button>
            <button
              className="btn btn-sm"
              onClick={() => {
                void window.workbench.openOutputFolder().then((err) => {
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
                const isA = slotA?.fullPath === item.fullPath;
                const isB = slotB?.fullPath === item.fullPath;
                const itemIsPriv = isPathInNsfwGallery(item.fullPath, privacy);
                const masked = shouldMaskItem(item);
                return (
                  <div
                    key={item.fullPath}
                    className={`gallery-card ${selectedItem?.fullPath === item.fullPath ? 'active' : ''}`}
                    onClick={() => void handleSelectItem(item)}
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
          <span>{compareMode ? 'A / B 滑块对比 & 参数' : 'PNG 参数回溯'}</span>
        </div>
        <div className="pane-scroll">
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
                      <div
                        ref={compareRef}
                        className="compare-stage"
                        onPointerDown={(e) => {
                          if (compareMasked) return;
                          draggingRef.current = true;
                          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                          updateSplitFromClientX(e.clientX);
                        }}
                        onPointerMove={(e) => {
                          if (!compareMasked && draggingRef.current) {
                            updateSplitFromClientX(e.clientX);
                          }
                        }}
                        onPointerUp={() => {
                          draggingRef.current = false;
                        }}
                      >
                        {compareMasked ? (
                          <PrivacyMedia
                            src={toMediaUrl(slotA.fullPath)}
                            alt="compare-masked"
                            masked
                            mode={resolvedMaskMode}
                            forceLocked={bossKeyActive}
                            allowPeek={false}
                            badgeText={bossKeyActive ? '隐私模式已锁定' : 'A/B 对比已防社死遮罩'}
                          />
                        ) : (
                          <>
                            <img src={toMediaUrl(slotB.fullPath)} alt="B" />
                            <img
                              src={toMediaUrl(slotA.fullPath)}
                              alt="A"
                              style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                            />
                            <div className="compare-divider" style={{ left: `${splitPct}%` }}>
                              <div className="compare-handle">↔</div>
                            </div>
                          </>
                        )}
                        <span
                          className="pill pill-cyan"
                          style={{ position: 'absolute', bottom: 8, left: 8, zIndex: 4 }}
                        >
                          A: {slotA.filename.slice(0, 18)}
                        </span>
                        <span
                          className="pill pill-violet"
                          style={{ position: 'absolute', bottom: 8, right: 8, zIndex: 4 }}
                        >
                          B: {slotB.filename.slice(0, 18)}
                        </span>
                      </div>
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

          {!selectedItem ? (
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
                {!selectedItem.isVideo && (
                  <button
                    className="btn btn-sm"
                    onClick={() => onSendToInterrogate(selectedItem.fullPath)}
                  >
                    <ScanEye size={12} /> 送去反推扒画风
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
