import type { EditableControl, WorkflowOverrides } from '../shared/types';

export type MossBoxKind = 'object' | 'character' | 'text';

export interface MossLayoutBox {
  id: string;
  kind: MossBoxKind;
  /** Left edge in percentage (0..100) */
  x1: number;
  /** Top edge in percentage (0..100) */
  y1: number;
  /** Right edge in percentage (0..100) */
  x2: number;
  /** Bottom edge in percentage (0..100) */
  y2: number;
  caption: string;
  text?: string;
}

export function clampPct(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Number(Math.max(0, Math.min(100, v)).toFixed(1));
}

export function normalizeBox(box: MossLayoutBox): MossLayoutBox {
  const x1 = clampPct(Math.min(box.x1, box.x2));
  const x2 = clampPct(Math.max(box.x1, box.x2));
  const y1 = clampPct(Math.min(box.y1, box.y2));
  const y2 = clampPct(Math.max(box.y1, box.y2));
  return {
    ...box,
    x1,
    y1,
    x2: Math.max(x2, clampPct(x1 + 1)),
    y2: Math.max(y2, clampPct(y1 + 1))
  };
}

export function inferCanvasResolution(
  controls: EditableControl[],
  overrides: WorkflowOverrides
): { width: number; height: number } {
  const resCtrl = controls.find((c) => c.kind === 'resolution');
  if (resCtrl && resCtrl.kind === 'resolution') {
    const ov = overrides[resCtrl.nodeId] || {};
    const ratioStr = String(ov.aspect_ratio ?? resCtrl.aspectRatio ?? '1:1');
    const mp = Math.max(0.25, Number(ov.megapixels ?? resCtrl.megapixels ?? '1.0') || 1.0);
    const div = Math.max(8, Number(ov.divisible_by ?? resCtrl.divisibleBy ?? '16') || 16);
    const m = ratioStr.match(/(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)/);
    const rw = m ? Number(m[1]) : 1;
    const rh = m ? Number(m[2]) : 1;
    const targetPixels = mp * 1024 * 1024;
    const rawH = Math.sqrt((targetPixels * rh) / Math.max(0.01, rw));
    const rawW = (rawH * rw) / Math.max(0.01, rh);
    const width = Math.max(div, Math.round(rawW / div) * div);
    const height = Math.max(div, Math.round(rawH / div) * div);
    return { width, height };
  }

  const dimCtrl = controls.find((c) => c.kind === 'dimensions');
  if (dimCtrl && dimCtrl.kind === 'dimensions') {
    const ov = overrides[dimCtrl.nodeId] || {};
    const width = Math.max(256, Math.round(Number(ov.width ?? dimCtrl.width) || 1024));
    const height = Math.max(256, Math.round(Number(ov.height ?? dimCtrl.height) || 1024));
    return { width, height };
  }

  let width = 1024;
  let height = 1024;
  for (const c of controls) {
    if (c.kind === 'number') {
      const val = Number(overrides[c.nodeId]?.[c.field] ?? c.value);
      if (/^width$/i.test(c.field) && val >= 256) width = Math.round(val);
      if (/^height$/i.test(c.field) && val >= 256) height = Math.round(val);
    }
  }
  return { width, height };
}

/**
 * Converts percentage bounding boxes (0..100%) into MOSS-Image's official
 * `abs_centralized` `yxyx` JSON layout string, matching ComfyUI's `MOSSImageLayoutPrompt`.
 */
export function buildMossLayoutPromptJson(
  summaryCaption: string,
  boxes: MossLayoutBox[],
  width: number,
  height: number
): string {
  const cleanSummary = String(summaryCaption || '').trim();
  if (!boxes || boxes.length === 0) return cleanSummary;

  const halfW = Math.floor(width / 2);
  const halfH = Math.floor(height / 2);

  const items = boxes.map((raw) => {
    const b = normalizeBox(raw);
    const y0 = b.y1 * 10;
    const x0 = b.x1 * 10;
    const y1 = b.y2 * 10;
    const x1 = b.x2 * 10;

    const bbox = [
      Math.floor(Number(((y0 * height) / 1000).toFixed(9))) - halfH,
      Math.floor(Number(((x0 * width) / 1000).toFixed(9))) - halfW,
      Math.ceil(Number(((y1 * height) / 1000).toFixed(9))) - halfH,
      Math.ceil(Number(((x1 * width) / 1000).toFixed(9))) - halfW
    ];

    const item: Record<string, unknown> = {
      label: b.kind,
      caption: b.caption.trim()
    };
    if (b.kind === 'text') {
      item.text = (b.text ?? b.caption).trim();
    }
    item.bbox = bbox;
    return item;
  });

  return JSON.stringify({
    summary: { caption: cleanSummary },
    items,
    bbox_coord_space: 'abs_centralized',
    bbox_format: 'yxyx'
  });
}
