import { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser, Redo2, RotateCw, Undo2, X } from 'lucide-react';

type MaskMode = 'rgba' | 'bw';

interface Props {
  sourcePath: string;
  previewUrl: string;
  sourceName?: string;
  onClose: () => void;
  onApplied: (saved: { filePath: string; filename: string; dataUrl: string }) => void;
}

const MAX_HISTORY = 20;
const MAX_HISTORY_BYTES = 64 * 1024 * 1024;

export function InpaintMaskModal({ sourcePath, previewUrl, sourceName, onClose, onApplied }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const baseImgRef = useRef<HTMLImageElement | null>(null);
  const maskRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const historyRef = useRef<Uint8Array[]>([]);
  const historyIndex = useRef(-1);
  const drawing = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const [brushSize, setBrushSize] = useState(40);
  const [eraser, setEraser] = useState(false);
  const [mode, setMode] = useState<MaskMode>('rgba');
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  const paintPreview = useCallback(() => {
    const canvas = canvasRef.current;
    const baseImg = baseImgRef.current;
    const mask = maskRef.current;
    const overlay = overlayRef.current;
    if (!canvas || !baseImg || !mask || !overlay) return;

    const ctx = canvas.getContext('2d');
    const octx = overlay.getContext('2d');
    if (!ctx || !octx) return;

    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(baseImg, 0, 0, width, height);

    octx.clearRect(0, 0, width, height);
    octx.globalCompositeOperation = 'source-over';
    octx.drawImage(mask, 0, 0, width, height);
    octx.globalCompositeOperation = 'source-in';
    octx.fillStyle = 'rgba(244, 76, 96, 0.48)';
    octx.fillRect(0, 0, width, height);
    octx.globalCompositeOperation = 'source-over';

    ctx.drawImage(overlay, 0, 0, width, height);
  }, []);

  const pushHistory = useCallback(() => {
    const mask = maskRef.current;
    const ctx = mask?.getContext('2d');
    if (!mask || !ctx) return;
    const pixels = mask.width * mask.height;
    const capacity = Math.min(MAX_HISTORY, Math.floor(MAX_HISTORY_BYTES / pixels));
    if (!capacity) return; // 单帧已超预算时只保留当前画布，不分配超限历史。
    const rgba = ctx.getImageData(0, 0, mask.width, mask.height).data;
    const history = historyRef.current;
    const redo = history[historyIndex.current + 1];
    history.length = historyIndex.current + 1;
    // 优先复用被丢弃的重做帧，或滚动复用最旧的一帧。
    const alpha = redo ?? (history.length >= capacity ? history.shift()! : new Uint8Array(pixels));
    for (let i = 0; i < pixels; i++) alpha[i] = rgba[i * 4 + 3];
    history.push(alpha);
    historyIndex.current = history.length - 1;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    setSaveError(null);
    const load = async () => {
      const img = new Image();
      let loaded = false;

      if (previewUrl && previewUrl.startsWith('data:')) {
        try {
          img.src = previewUrl;
          await img.decode();
          loaded = true;
        } catch {
          loaded = false;
        }
      }

      if (!loaded && sourcePath) {
        try {
          img.src = await window.workbench.readGalleryImageDataUrl(sourcePath);
          await img.decode();
          loaded = true;
        } catch {
          loaded = false;
        }
      }

      if (!loaded && previewUrl) {
        try {
          img.src = previewUrl;
          await img.decode();
          loaded = true;
        } catch {
          loaded = false;
        }
      }

      if (cancelled) return;
      if (!loaded || !img.naturalWidth || !img.naturalHeight) {
        setLoadError('无法解码原图到遮罩画板，请确认本地图片路径有效');
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;

      const mask = document.createElement('canvas');
      mask.width = canvas.width;
      mask.height = canvas.height;

      const overlay = document.createElement('canvas');
      overlay.width = canvas.width;
      overlay.height = canvas.height;

      baseImgRef.current = img;
      maskRef.current = mask;
      overlayRef.current = overlay;
      historyRef.current = [];
      historyIndex.current = -1;

      setDimensions({ width: canvas.width, height: canvas.height });
      pushHistory();
      paintPreview();
    };
    void load();
    return () => {
      cancelled = true;
      historyRef.current = [];
      historyIndex.current = -1;
      maskRef.current = null;
      overlayRef.current = null;
      baseImgRef.current = null;
    };
  }, [paintPreview, previewUrl, pushHistory, sourcePath]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / Math.max(1, rect.width),
      y: ((e.clientY - rect.top) * canvas.height) / Math.max(1, rect.height)
    };
  };

  const draw = (e: React.PointerEvent<HTMLCanvasElement>, isStart = false) => {
    const mask = maskRef.current;
    const ctx = mask?.getContext('2d');
    if (!mask || !ctx) return;

    const p = point(e);
    const prev = isStart ? null : lastPointRef.current;

    ctx.save();
    ctx.globalCompositeOperation = eraser ? 'destination-out' : 'source-over';
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = brushSize;

    if (prev) {
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, brushSize / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    lastPointRef.current = p;
    paintPreview();
  };

  const finishStroke = () => {
    if (!drawing.current) return;
    drawing.current = false;
    lastPointRef.current = null;
    pushHistory();
  };

  const undoRedo = (direction: -1 | 1) => {
    const next = historyIndex.current + direction;
    if (next < 0 || next >= historyRef.current.length) return;
    historyIndex.current = next;
    const mask = maskRef.current;
    const ctx = mask?.getContext('2d');
    if (!mask || !ctx) return;
    const alpha = historyRef.current[next];
    const frame = ctx.createImageData(mask.width, mask.height);
    frame.data.fill(255);
    for (let i = 0; i < alpha.length; i++) frame.data[i * 4 + 3] = alpha[i];
    ctx.putImageData(frame, 0, 0);
    paintPreview();
  };

  const clear = () => {
    const mask = maskRef.current;
    const ctx = mask?.getContext('2d');
    if (!mask || !ctx) return;
    ctx.clearRect(0, 0, mask.width, mask.height);
    pushHistory();
    paintPreview();
  };

  const invert = () => {
    const mask = maskRef.current;
    const ctx = mask?.getContext('2d');
    if (!mask || !ctx) return;
    const data = ctx.getImageData(0, 0, mask.width, mask.height);
    for (let i = 3; i < data.data.length; i += 4) {
      data.data[i] = data.data[i] > 0 ? 0 : 255;
    }
    ctx.putImageData(data, 0, 0);
    pushHistory();
    paintPreview();
  };

  const apply = async () => {
    const canvas = canvasRef.current;
    const baseImg = baseImgRef.current;
    const mask = maskRef.current;
    if (!canvas || !baseImg || !mask) return;
    setSaveError(null);
    setBusy(true);
    try {
      const out = document.createElement('canvas');
      out.width = canvas.width;
      out.height = canvas.height;
      const ctx = out.getContext('2d');
      const mctx = mask.getContext('2d');
      if (!ctx || !mctx) throw new Error('无法创建遮罩导出画布');

      const m = mctx.getImageData(0, 0, out.width, out.height);
      if (mode === 'rgba') {
        ctx.drawImage(baseImg, 0, 0, out.width, out.height);
        const base = ctx.getImageData(0, 0, out.width, out.height);
        for (let i = 3; i < base.data.length; i += 4) {
          base.data[i] = m.data[i] > 0 ? 0 : 255;
        }
        ctx.putImageData(base, 0, 0);
      } else {
        for (let i = 0; i < m.data.length; i += 4) {
          const white = m.data[i + 3] > 0 ? 255 : 0;
          m.data[i] = white;
          m.data[i + 1] = white;
          m.data[i + 2] = white;
          m.data[i + 3] = 255;
        }
        ctx.putImageData(m, 0, 0);
      }

      const saved = await window.workbench.saveTempMaskPng({
        dataUrl: out.toDataURL('image/png'),
        sourceName: sourceName || 'mask'
      });
      if (maskRef.current === mask) onApplied(saved);
    } catch (err) {
      if (maskRef.current === mask) {
        setSaveError(err instanceof Error && err.message ? err.message : '导出遮罩失败');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel inpaint-modal">
        <div className="inpaint-header">
          <div>
            <strong>涂抹遮罩</strong>
            <span className="pill pill-slate">
              {dimensions.width} × {dimensions.height} · 1:1
            </span>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div className="inpaint-stage">
          {loadError ? (
            <div style={{ color: '#f87171', fontSize: 12.5, padding: 16, textAlign: 'center' }}>
              {loadError}
            </div>
          ) : (
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => {
                drawing.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                draw(e, true);
              }}
              onPointerMove={(e) => {
                if (drawing.current) draw(e, false);
              }}
              onPointerUp={finishStroke}
              onPointerCancel={finishStroke}
            />
          )}
        </div>

        <div className="inpaint-tools">
          <label>
            笔刷 {brushSize}px
            <input
              type="range"
              min="8"
              max="120"
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
            />
          </label>
          <button
            type="button"
            className={`btn btn-sm ${eraser ? 'btn-primary' : ''}`}
            onClick={() => setEraser((v) => !v)}
          >
            <Eraser size={13} /> 橡皮擦
          </button>
          <button type="button" className="btn btn-sm" onClick={() => undoRedo(-1)}>
            <Undo2 size={13} /> 撤销
          </button>
          <button type="button" className="btn btn-sm" onClick={() => undoRedo(1)}>
            <Redo2 size={13} /> 重做
          </button>
          <button type="button" className="btn btn-sm" onClick={clear}>
            清空
          </button>
          <button type="button" className="btn btn-sm" onClick={invert}>
            <RotateCw size={13} /> 反转
          </button>
        </div>

        <div className="inpaint-footer">
          {saveError && (
            <span role="alert" style={{ flexBasis: '100%', color: '#f87171', overflowWrap: 'anywhere' }}>
              {saveError}，请重试
            </span>
          )}
          <label>
            <input
              type="radio"
              checked={mode === 'rgba'}
              onChange={() => setMode('rgba')}
            />{' '}
            ComfyUI 底图 + Alpha 遮罩
          </label>
          <label>
            <input
              type="radio"
              checked={mode === 'bw'}
              onChange={() => setMode('bw')}
            />{' '}
            纯黑白遮罩（白=重绘）
          </label>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !dimensions.width || Boolean(loadError)}
            onClick={() => void apply()}
          >
            {busy ? '导出中...' : '应用到当前槽位'}
          </button>
        </div>
      </div>
    </div>
  );
}
