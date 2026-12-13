import type { GalleryItem, GalleryMetadata } from '../../shared/types';

export type CollageLayout = '2x1' | '2x2' | '4x1';
export interface CollageEntry {
  item: GalleryItem;
  label: string;
}

function caption(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, entry: CollageEntry, meta?: GalleryMetadata) {
  const name = (value: string) => value.split(/[\\/]/).pop()?.replace(/\.safetensors$/i, '');
  const loras = meta?.loras?.slice(0, 2).map(l => `${name(l.lora)} × ${l.strength}`).join('  /  ');
  const lines = [
    entry.label.trim() || entry.item.filename,
    loras || (meta?.unet ? name(meta.unet) : '底模未知'),
    `Seed ${meta?.seed ?? '—'}    Steps ${meta?.steps ?? '—'}    CFG ${meta?.cfg ?? '—'}`
  ];
  ctx.fillStyle = '#111522';
  ctx.fillRect(x, y, width, 156);
  lines.forEach((line, i) => {
    ctx.fillStyle = i === 1 ? '#a8e9ff' : '#ffffff';
    ctx.font = i === 0 ? 'bold 36px sans-serif' : '30px sans-serif';
    ctx.fillText(line || '—', x + 24, y + 44 + i * 45, width - 48);
  });
}

export async function exportGalleryCollage(
  entries: CollageEntry[], layout: CollageLayout, showParams: boolean, checkPrivacy: () => void
) {
  checkPrivacy();
  const columns = layout === '4x1' ? 4 : 2;
  const rows = layout === '2x2' ? 2 : 1;
  if (entries.length < 2 || entries.length > columns * rows || entries.some(e => e.item.isVideo)) {
    throw new Error('请选择 2～4 张图片，并确保布局能容纳全部图片。');
  }

  const canvas = document.createElement('canvas');
  try {
    // Size all cells from the first photo, preserving each image's aspect ratio.
    let width = 0;
    let height = 0;
    for (const [i, entry] of entries.entries()) {
      checkPrivacy();
      const meta = await window.workbench.readGalleryMeta(entry.item.fullPath).catch(() => undefined);
      checkPrivacy();
      const img = new Image();
      img.src = await window.workbench.readImageDataUrl(entry.item.fullPath);
      await img.decode();
      checkPrivacy();
      if (!i) {
        const ratio = img.naturalWidth / img.naturalHeight;
        width = Math.max(960, Math.round(2048 * Math.min(1, ratio)));
        height = Math.round(2048 / Math.max(1, ratio));
        canvas.width = width * columns;
        canvas.height = (height + (showParams ? 156 : 0)) * rows;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('无法创建拼图画布');
      if (!i) {
        ctx.fillStyle = '#090c14';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingQuality = 'high';
      }
      const x = (i % columns) * width;
      const y = Math.floor(i / columns) * (canvas.height / rows);
      const scale = Math.min(width / img.naturalWidth, height / img.naturalHeight);
      const w = img.naturalWidth * scale;
      const h = img.naturalHeight * scale;
      ctx.drawImage(img, x + (width - w) / 2, y + (height - h) / 2, w, h);
      if (showParams) caption(ctx, x, y + height, width, entry, meta);
    }
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    checkPrivacy();
    if (!blob) throw new Error('PNG 编码失败');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `拼图对比-${Date.now()}.png`;
    try { link.click(); } finally { setTimeout(() => URL.revokeObjectURL(link.href), 30000); }
  } finally {
    canvas.width = canvas.height = 0;
  }
}
