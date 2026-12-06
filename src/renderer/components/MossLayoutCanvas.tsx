import React, { useRef, useState } from 'react';
import { Copy, Image as ImageIcon, LayoutGrid, Trash2, X } from 'lucide-react';
import {
  buildMossLayoutPromptJson,
  clampPct,
  type MossBoxKind,
  type MossLayoutBox
} from '../../core/mossLayout';
import { PrecisionSlider, ToggleSwitch, toMediaUrl } from './ui';

interface Props {
  enabled: boolean;
  onToggleEnabled: (next: boolean) => void;
  onClose: () => void;
  boxes: MossLayoutBox[];
  onChangeBoxes: (next: MossLayoutBox[]) => void;
  width: number;
  height: number;
  summaryCaption: string;
  onNotify: (msg: string) => void;
}

const BOX_COLORS = ['#f59e0b', '#ec4899', '#8b5cf6', '#0ea5e9', '#10b981', '#f97316'];

const KIND_LABELS: Record<MossBoxKind, string> = {
  object: '物体',
  character: '角色',
  text: '文字'
};

type DragSession =
  | { mode: 'create'; id: string; startX: number; startY: number }
  | { mode: 'move'; id: string; startX: number; startY: number; orig: MossLayoutBox }
  | { mode: 'resize'; id: string; startX: number; startY: number; orig: MossLayoutBox };

export const MossLayoutCanvas: React.FC<Props> = ({
  enabled,
  onToggleEnabled,
  onClose,
  boxes,
  onChangeBoxes,
  width,
  height,
  summaryCaption,
  onNotify
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [bgImageUrl, setBgImageUrl] = useState('');
  const [bgOpacity, setBgOpacity] = useState(0.45);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragSession | null>(null);

  const toPctPoint = (clientX: number, clientY: number): { x: number; y: number } => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: clampPct(((clientX - rect.left) / rect.width) * 100),
      y: clampPct(((clientY - rect.top) / rect.height) * 100)
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const pt = toPctPoint(e.clientX, e.clientY);
    const id = `box-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newBox: MossLayoutBox = {
      id,
      kind: 'object',
      x1: pt.x,
      y1: pt.y,
      x2: clampPct(pt.x + 2),
      y2: clampPct(pt.y + 2),
      caption: ''
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedId(id);
    setDrag({ mode: 'create', id, startX: pt.x, startY: pt.y });
    onChangeBoxes([...boxes, newBox]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const pt = toPctPoint(e.clientX, e.clientY);
    onChangeBoxes(
      boxes.map((b) => {
        if (b.id !== drag.id) return b;
        if (drag.mode === 'create') {
          return {
            ...b,
            x1: clampPct(Math.min(drag.startX, pt.x)),
            y1: clampPct(Math.min(drag.startY, pt.y)),
            x2: clampPct(Math.max(drag.startX, pt.x)),
            y2: clampPct(Math.max(drag.startY, pt.y))
          };
        }
        if (drag.mode === 'move') {
          const w = drag.orig.x2 - drag.orig.x1;
          const h = drag.orig.y2 - drag.orig.y1;
          const dx = pt.x - drag.startX;
          const dy = pt.y - drag.startY;
          const nx1 = Math.max(0, Math.min(100 - w, drag.orig.x1 + dx));
          const ny1 = Math.max(0, Math.min(100 - h, drag.orig.y1 + dy));
          return {
            ...b,
            x1: clampPct(nx1),
            y1: clampPct(ny1),
            x2: clampPct(nx1 + w),
            y2: clampPct(ny1 + h)
          };
        }
        return {
          ...b,
          x2: clampPct(Math.max(drag.orig.x1 + 2, pt.x)),
          y2: clampPct(Math.max(drag.orig.y1 + 2, pt.y))
        };
      })
    );
  };

  const handlePointerUp = () => {
    if (!drag) return;
    if (drag.mode === 'create') {
      const created = boxes.find((b) => b.id === drag.id);
      if (created && (created.x2 - created.x1 < 2 || created.y2 - created.y1 < 2)) {
        onChangeBoxes(boxes.filter((b) => b.id !== drag.id));
      }
    }
    setDrag(null);
  };

  const updateBox = (id: string, patch: Partial<MossLayoutBox>) => {
    onChangeBoxes(boxes.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const removeBox = (id: string) => {
    onChangeBoxes(boxes.filter((b) => b.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const aspectRatio = `${Math.max(256, width)} / ${Math.max(256, height)}`;

  return (
    <div className="card moss-layout-card">
      <div className="card-title" style={{ flexWrap: 'wrap', gap: 8 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <LayoutGrid size={14} color="#f59e0b" />
          MOSS 坐标构图画板
          <span className="pill pill-cyan tabular">
            {width} × {height}
          </span>
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>启用坐标构图</span>
          <ToggleSwitch
            checked={enabled}
            label="启用 MOSS 坐标构图"
            onChange={onToggleEnabled}
          />
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={11} /> 收起
          </button>
        </div>
      </div>

      <div className="moss-layout-toolbar">
        <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
          空白处拖出框 · 框内拖动移位 · 右下角拉大小
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={async () => {
              const picked = await window.workbench.pickImageFile();
              if (picked) setBgImageUrl(picked.dataUrl);
            }}
          >
            <ImageIcon size={11} /> 导入底图
          </button>
          {bgImageUrl && (
            <>
              <div style={{ width: 92 }}>
                <PrecisionSlider
                  value={bgOpacity}
                  min={0.1}
                  max={1}
                  step={0.05}
                  showNumberInput={false}
                  onChange={setBgOpacity}
                />
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setBgImageUrl('')}
                title="移除底图"
              >
                <X size={11} />
              </button>
            </>
          )}
          <span className="pill pill-slate tabular">{boxes.length} 个元素</span>
          {boxes.length > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onChangeBoxes([]);
                setSelectedId(null);
              }}
            >
              <Trash2 size={11} /> 清空
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            disabled={boxes.length === 0}
            onClick={() => {
              const json = buildMossLayoutPromptJson(summaryCaption, boxes, width, height);
              void navigator.clipboard.writeText(json);
              onNotify('已复制 MOSS Layout JSON');
            }}
          >
            <Copy size={11} /> 复制 JSON
          </button>
        </div>
      </div>

      <div className="moss-layout-grid">
        <div
          className="moss-canvas-wrap"
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }}
          onDrop={(e) => {
            const file = e.dataTransfer.files?.[0];
            if (!file) return;
            const p = window.workbench.getPathForFile(file);
            if (p && /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(p)) {
              e.preventDefault();
              e.stopPropagation();
              setBgImageUrl(toMediaUrl(p));
              onNotify(`已导入底图: ${p.split(/[\\/]/).pop()}`);
            }
          }}
        >
          <div
            ref={stageRef}
            className="moss-canvas-stage"
            style={{ aspectRatio }}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          >
            {bgImageUrl && (
              <img
                src={bgImageUrl}
                alt="layout-bg"
                className="moss-canvas-bg"
                style={{ opacity: bgOpacity }}
                draggable={false}
              />
            )}
            <div className="moss-canvas-crosshair-x" />
            <div className="moss-canvas-crosshair-y" />

            {boxes.map((box, idx) => {
              const color = BOX_COLORS[idx % BOX_COLORS.length];
              const isSelected = selectedId === box.id;
              return (
                <div
                  key={box.id}
                  className={`moss-box ${isSelected ? 'is-selected' : ''}`}
                  style={{
                    left: `${box.x1}%`,
                    top: `${box.y1}%`,
                    width: `${Math.max(1, box.x2 - box.x1)}%`,
                    height: `${Math.max(1, box.y2 - box.y1)}%`,
                    borderColor: color,
                    background: `${color}20`
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const pt = toPctPoint(e.clientX, e.clientY);
                    setSelectedId(box.id);
                    setDrag({
                      mode: 'move',
                      id: box.id,
                      startX: pt.x,
                      startY: pt.y,
                      orig: box
                    });
                    stageRef.current?.setPointerCapture(e.pointerId);
                  }}
                >
                  <span className="moss-box-badge" style={{ background: color }}>
                    {idx + 1} · {KIND_LABELS[box.kind]}
                  </span>
                  <span className="moss-box-caption">
                    {box.caption.trim() || '(空)'}
                  </span>
                  <div
                    className="moss-box-handle"
                    style={{ borderColor: `transparent ${color} ${color} transparent` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const pt = toPctPoint(e.clientX, e.clientY);
                      setSelectedId(box.id);
                      setDrag({
                        mode: 'resize',
                        id: box.id,
                        startX: pt.x,
                        startY: pt.y,
                        orig: box
                      });
                      stageRef.current?.setPointerCapture(e.pointerId);
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="moss-element-list">
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
            元素列表
          </div>
          {boxes.length === 0 ? (
            <div
              className="card-soft"
              style={{ fontSize: 11.5, color: 'var(--text-tertiary)', textAlign: 'center', padding: 18 }}
            >
              在左侧网格画布上按住鼠标拖动即可框选区域（支持物体 / 角色 / 文字坐标定位）。
            </div>
          ) : (
            boxes.map((box, idx) => {
              const color = BOX_COLORS[idx % BOX_COLORS.length];
              return (
                <div
                  key={box.id}
                  className="moss-element-item"
                  style={{ borderColor: selectedId === box.id ? color : undefined }}
                  onClick={() => setSelectedId(box.id)}
                >
                  <div className="moss-element-head">
                    <span className="moss-element-num" style={{ background: color }}>
                      {idx + 1}
                    </span>
                    <select
                      className="select moss-kind-select"
                      value={box.kind}
                      onChange={(e) => updateBox(box.id, { kind: e.target.value as MossBoxKind })}
                    >
                      <option value="object">物体</option>
                      <option value="character">角色</option>
                      <option value="text">文字</option>
                    </select>
                    <div className="moss-coord-inputs">
                      <input
                        type="number"
                        className="moss-coord-input tabular"
                        step={0.1}
                        min={0}
                        max={100}
                        title="X1 (%)"
                        value={box.x1}
                        onChange={(e) => updateBox(box.id, { x1: clampPct(Number(e.target.value)) })}
                      />
                      <input
                        type="number"
                        className="moss-coord-input tabular"
                        step={0.1}
                        min={0}
                        max={100}
                        title="Y1 (%)"
                        value={box.y1}
                        onChange={(e) => updateBox(box.id, { y1: clampPct(Number(e.target.value)) })}
                      />
                      <input
                        type="number"
                        className="moss-coord-input tabular"
                        step={0.1}
                        min={0}
                        max={100}
                        title="X2 (%)"
                        value={box.x2}
                        onChange={(e) => updateBox(box.id, { x2: clampPct(Number(e.target.value)) })}
                      />
                      <input
                        type="number"
                        className="moss-coord-input tabular"
                        step={0.1}
                        min={0}
                        max={100}
                        title="Y2 (%)"
                        value={box.y2}
                        onChange={(e) => updateBox(box.id, { y2: clampPct(Number(e.target.value)) })}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '4px 7px' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeBox(box.id);
                      }}
                    >
                      删
                    </button>
                  </div>

                  <textarea
                    className="textarea"
                    rows={2}
                    placeholder="这一块画什么（例如：一位黑发少女手持长剑，红梅背景）"
                    value={box.caption}
                    onChange={(e) => updateBox(box.id, { caption: e.target.value })}
                  />

                  {box.kind === 'text' && (
                    <input
                      className="input"
                      placeholder="需要渲染在画面中的文字内容（可选，默认同描述）"
                      value={box.text ?? ''}
                      onChange={(e) => updateBox(box.id, { text: e.target.value })}
                    />
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
