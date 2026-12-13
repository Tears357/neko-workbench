import type { GalleryMetadata, VaultArtworkItem, VaultRarity } from '../../shared/types';
import { toMediaUrl } from './ui';

const RARITY_COLORS: Record<VaultRarity, [string, string, string, string]> = {
  prism: ['#67e8f9', '#a78bfa', '#f472b6', '虹彩典藏 · PRISM'],
  gold: ['#fef08a', '#f59e0b', '#fbbf24', '鎏金珍品 · GOLD'],
  amethyst: ['#e9d5ff', '#a855f7', '#ec4899', '紫晶精选 · AMETHYST'],
  crystal: ['#e2e8f0', '#7dd3fc', '#c4b5fd', '冰晶收藏 · CRYSTAL']
};

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function exportCollectorPosterPng(
  art: VaultArtworkItem,
  meta: GalleryMetadata | null,
  canExport: () => boolean
): Promise<void> {
  if (!canExport()) throw new Error('隐私遮罩已开启');
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('无法加载藏品原图'));
    el.src = toMediaUrl(art.fullPath);
  });

  const W = 960;
  const H = 1380;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 初始化失败');

  const [c1, c2, c3, rarityLabel] = RARITY_COLORS[art.rarity] || RARITY_COLORS.prism;

  // 1. Deep cosmic crystal backdrop
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#090b1a');
  bg.addColorStop(0.5, '#131632');
  bg.addColorStop(1, '#0b0e20');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Ambient corner aurora glows
  const g1 = ctx.createRadialGradient(140, 120, 20, 140, 120, 520);
  g1.addColorStop(0, `${c1}44`);
  g1.addColorStop(1, 'transparent');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(W - 120, H - 180, 20, W - 120, H - 180, 540);
  g2.addColorStop(0, `${c3}3d`);
  g2.addColorStop(1, 'transparent');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // 2. Outer prismatic crystal frame
  const rimGrad = ctx.createLinearGradient(36, 36, W - 36, H - 36);
  rimGrad.addColorStop(0, c1);
  rimGrad.addColorStop(0.5, c2);
  rimGrad.addColorStop(1, c3);

  roundRectPath(ctx, 32, 32, W - 64, H - 64, 34);
  ctx.fillStyle = 'rgba(18, 22, 44, 0.88)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = rimGrad;
  ctx.stroke();

  // Inner delicate specular border
  roundRectPath(ctx, 44, 44, W - 88, H - 88, 26);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.stroke();

  // 3. Top Header Plaque
  ctx.fillStyle = c1;
  ctx.font = 'bold 20px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillText(`✦  ${rarityLabel}`, 72, 94);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.6)';
  ctx.font = '600 17px Consolas, monospace';
  const dimText =
    meta?.imageWidth && meta?.imageHeight
      ? `${meta.imageWidth}×${meta.imageHeight}`
      : `${img.naturalWidth}×${img.naturalHeight}`;
  const dimW = ctx.measureText(dimText).width;
  ctx.fillText(dimText, W - 72 - dimW, 94);

  // 4. Artwork Display Frame
  const fx = 68;
  const fy = 122;
  const fw = W - 136;
  const fh = 910;

  ctx.save();
  roundRectPath(ctx, fx, fy, fw, fh, 22);
  ctx.fillStyle = '#070914';
  ctx.fill();
  ctx.clip();

  // Cover-fit or contain-fit nicely with blurred-free dark mat
  const scale = Math.min(fw / img.naturalWidth, fh / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.drawImage(img, fx + (fw - dw) / 2, fy + (fh - dh) / 2, dw, dh);

  // Diagonal crystal glass sheen across top-left corner
  const sheen = ctx.createLinearGradient(fx, fy, fx + fw * 0.65, fy + fh * 0.45);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
  sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.02)');
  sheen.addColorStop(1, 'transparent');
  ctx.fillStyle = sheen;
  ctx.fillRect(fx, fy, fw, fh);
  ctx.restore();

  roundRectPath(ctx, fx, fy, fw, fh, 22);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.stroke();

  // 5. Bottom Museum Metadata Plaque
  let cy = fy + fh + 52;
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px "Segoe UI", "Microsoft YaHei", sans-serif';
  ctx.fillText(art.title.slice(0, 28), 72, cy);

  cy += 36;
  ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
  ctx.font = '19px "Segoe UI", "Microsoft YaHei", sans-serif';
  const noteLine = (art.note || `${art.subfolder ? `${art.subfolder} · ` : ''}${art.filename}`).slice(0, 48);
  ctx.fillText(noteLine, 72, cy);

  // Tech pills
  cy += 44;
  const pills: string[] = [];
  if (meta?.unet) pills.push(`UNet: ${meta.unet.replace(/\.safetensors$/i, '')}`);
  if (meta?.steps) pills.push(`${meta.steps} Steps · CFG ${meta.cfg ?? 1}`);
  if (meta?.seed !== undefined) pills.push(`Seed ${meta.seed}`);
  if (meta?.loras && meta.loras.length > 0) pills.push(`LoRA ×${meta.loras.length}`);

  let px = 72;
  ctx.font = '600 16px Consolas, "Microsoft YaHei", monospace';
  for (const text of pills.slice(0, 4)) {
    const tw = ctx.measureText(text).width + 26;
    if (px + tw > W - 72) break;
    roundRectPath(ctx, px, cy - 22, tw, 34, 17);
    ctx.fillStyle = 'rgba(139, 92, 246, 0.22)';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(165, 243, 252, 0.45)';
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.fillText(text, px + 13, cy + 1);
    px += tw + 10;
  }

  // LoRA detail line
  if (meta?.loras && meta.loras.length > 0) {
    cy += 42;
    const loraLine = meta.loras
      .slice(0, 5)
      .map((l) => `${l.lora.replace(/\.safetensors$/i, '')}(${l.strength})`)
      .join('  ·  ');
    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.font = '15px Consolas, monospace';
    ctx.fillText(loraLine.slice(0, 86), 72, cy);
  }

  // Subtle footer signature
  ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
  ctx.font = '600 14px Consolas, monospace';
  ctx.fillText('NEKO WORKBENCH · CRYSTAL VAULT EDITION', 72, H - 62);

  if (!canExport()) throw new Error('隐私遮罩已开启，已取消导出');
  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = `典藏卡_${art.title.replace(/[\\/:*?"<>|]/g, '_')}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
