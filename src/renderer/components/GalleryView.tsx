import React, { useEffect, useRef, useState } from 'react';
import { Columns, Copy, FileJson, Film, FolderOpen, Maximize2, RefreshCw, ScanEye, Settings, Sparkles, X } from 'lucide-react';
import type { ComfyStatus, GalleryItem, GalleryMetadata, UpscaleConfig } from '../../shared/types';
import { SectionLabel, toMediaUrl } from './ui';

interface Props {
  upscaleConfig?: UpscaleConfig;
  comfyStatus?: ComfyStatus;
  onLoadWorkflowToStudio: (filePath: string, raw: unknown) => void;
  onSendToInterrogate: (filePath: string) => void;
  onOpenSettings?: () => void;
  onUpscaleStarted?: () => void;
  onNotify: (msg: string) => void;
}

export const GalleryView: React.FC<Props> = ({
  upscaleConfig,
  comfyStatus,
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
  const [slotA, setSlotA] = useState<GalleryItem | null>(null);
  const [slotB, setSlotB] = useState<GalleryItem | null>(null);
  const [splitPct, setSplitPct] = useState(50);
  const [upscaleScale, setUpscaleScale] = useState<number>(upscaleConfig?.defaultScale ?? 2.0);
  const [upscaling, setUpscaling] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxZoom, setLightboxZoom] = useState<1 | 1.5 | 2>(1);
  const compareRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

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
          <div style={{ display: 'flex', gap: 6 }}>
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
          {items.length === 0 ? (
            <div style={{ color: 'var(--text-tertiary)', padding: 20 }}>暂无匹配出图文件。</div>
          ) : (
            <div className="gallery-grid">
              {items.map((item) => {
                const isA = slotA?.fullPath === item.fullPath;
                const isB = slotB?.fullPath === item.fullPath;
                return (
                  <div
                    key={item.fullPath}
                    className={`gallery-card ${selectedItem?.fullPath === item.fullPath ? 'active' : ''}`}
                    onClick={() => void handleSelectItem(item)}
                  >
                    <div className="gallery-card-media">
                      {item.isVideo ? (
                        <>
                          <video src={toMediaUrl(item.fullPath)} muted playsInline preload="metadata" />
                          <span
                            className="pill pill-violet"
                            style={{ position: 'absolute', top: 6, right: 6, fontSize: 10 }}
                          >
                            <Film size={10} /> 视频
                          </span>
                        </>
                      ) : (
                        <img src={toMediaUrl(item.fullPath)} alt={item.filename} loading="lazy" />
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
                <>
                  <div
                    ref={compareRef}
                    className="compare-stage"
                    onPointerDown={(e) => {
                      draggingRef.current = true;
                      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                      updateSplitFromClientX(e.clientX);
                    }}
                    onPointerMove={(e) => {
                      if (draggingRef.current) updateSplitFromClientX(e.clientX);
                    }}
                    onPointerUp={() => {
                      draggingRef.current = false;
                    }}
                  >
                    <img src={toMediaUrl(slotB.fullPath)} alt="B" />
                    <img
                      src={toMediaUrl(slotA.fullPath)}
                      alt="A"
                      style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                    />
                    <div className="compare-divider" style={{ left: `${splitPct}%` }}>
                      <div className="compare-handle">↔</div>
                    </div>
                    <span
                      className="pill pill-cyan"
                      style={{ position: 'absolute', bottom: 8, left: 8 }}
                    >
                      A: {slotA.filename.slice(0, 18)}
                    </span>
                    <span
                      className="pill pill-violet"
                      style={{ position: 'absolute', bottom: 8, right: 8 }}
                    >
                      B: {slotB.filename.slice(0, 18)}
                    </span>
                  </div>
                  <input
                    type="range"
                    className="atelier-range"
                    min={0}
                    max={100}
                    value={splitPct}
                    style={{ '--pct': `${splitPct}%` } as React.CSSProperties}
                    onChange={(e) => setSplitPct(Number(e.target.value))}
                  />
                </>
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
                  {selectedItem.isVideo ? (
                    <video
                      src={toMediaUrl(selectedItem.fullPath)}
                      controls
                      autoPlay
                      loop
                      muted
                      style={{ maxHeight: 260 }}
                    />
                  ) : (
                    <img
                      src={toMediaUrl(selectedItem.fullPath)}
                      alt={selectedItem.filename}
                      style={{ maxHeight: 260 }}
                    />
                  )}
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
            {selectedItem.isVideo ? (
              <video src={toMediaUrl(selectedItem.fullPath)} controls autoPlay loop />
            ) : (
              <img
                src={toMediaUrl(selectedItem.fullPath)}
                alt={selectedItem.filename}
                style={{ transform: `scale(${lightboxZoom})` }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
