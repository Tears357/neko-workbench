import fs from 'node:fs';
import path from 'node:path';
import type { GalleryItem, GalleryMetadata } from '../shared/types';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const MEDIA_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.mp4', '.webm']);
const VIDEO_EXTS = new Set(['.mp4', '.webm']);

export function parsePngTextChunks(filePath: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!filePath.toLowerCase().endsWith('.png') || !fs.existsSync(filePath)) {
    return result;
  }

  let buf: Buffer;
  try {
    buf = fs.readFileSync(filePath);
  } catch {
    return result;
  }

  if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    return result;
  }

  let offset = 8;
  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > buf.length) break;

    if (type === 'tEXt') {
      const chunk = buf.subarray(dataStart, dataEnd);
      const nul = chunk.indexOf(0);
      if (nul > 0) {
        const key = chunk.subarray(0, nul).toString('latin1');
        const val = chunk.subarray(nul + 1).toString('utf8');
        result[key] = val;
      }
    } else if (type === 'iTXt') {
      const chunk = buf.subarray(dataStart, dataEnd);
      const nul1 = chunk.indexOf(0);
      if (nul1 > 0 && nul1 + 3 < chunk.length) {
        const key = chunk.subarray(0, nul1).toString('utf8');
        const compressed = chunk[nul1 + 1];
        if (compressed === 0) {
          let cursor = nul1 + 3;
          const nul2 = chunk.indexOf(0, cursor);
          if (nul2 >= 0) {
            cursor = nul2 + 1;
            const nul3 = chunk.indexOf(0, cursor);
            if (nul3 >= 0) {
              const val = chunk.subarray(nul3 + 1).toString('utf8');
              result[key] = val;
            }
          }
        }
      }
    } else if (type === 'IDAT' || type === 'IEND') {
      if (type === 'IEND') break;
    }

    offset = dataEnd + 4;
  }

  return result;
}

export function scanGallery(
  outputDir: string,
  subfolderFilter = '',
  limit = 90
): { subfolders: string[]; items: GalleryItem[] } {
  if (!outputDir || !fs.existsSync(outputDir)) {
    return { subfolders: [], items: [] };
  }

  const subfolders = new Set<string>();
  const collected: GalleryItem[] = [];

  const walk = (dir: string, rel: string, depth: number) => {
    if (depth > 2) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const ent of entries) {
      const fullPath = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        const sub = rel ? `${rel}/${ent.name}` : ent.name;
        subfolders.add(sub);
        walk(fullPath, sub, depth + 1);
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (!MEDIA_EXTS.has(ext)) continue;
        if (subfolderFilter && rel !== subfolderFilter) continue;
        try {
          const st = fs.statSync(fullPath);
          const isVideo = VIDEO_EXTS.has(ext);
          collected.push({
            filename: ent.name,
            subfolder: rel,
            fullPath,
            sizeBytes: st.size,
            mtimeMs: st.mtimeMs,
            ext,
            isVideo,
            hasPromptMeta: ext === '.png',
            hasWorkflowMeta: ext === '.png'
          });
        } catch {
          // ignore unreadable file
        }
      }
    }
  };

  walk(outputDir, '', 0);
  collected.sort((a, b) => b.mtimeMs - a.mtimeMs);

  return {
    subfolders: Array.from(subfolders).sort((a, b) => a.localeCompare(b)),
    items: collected.slice(0, limit)
  };
}

export function readGalleryMetadata(filePath: string): GalleryMetadata {
  const chunks = parsePngTextChunks(filePath);
  let promptJson: Record<string, any> | null = null;
  let workflowJson: Record<string, any> | null = null;

  if (chunks.prompt) {
    try {
      promptJson = JSON.parse(chunks.prompt);
    } catch {
      promptJson = null;
    }
  }
  if (chunks.workflow) {
    try {
      workflowJson = JSON.parse(chunks.workflow);
    } catch {
      workflowJson = null;
    }
  }

  const positivePrompts: string[] = [];
  let seed: number | undefined;

  if (promptJson && typeof promptJson === 'object') {
    for (const node of Object.values(promptJson)) {
      if (!node || typeof node !== 'object') continue;
      if (node.class_type === 'CLIPTextEncode' && typeof node.inputs?.text === 'string') {
        const txt = node.inputs.text.trim();
        if (txt) positivePrompts.push(txt);
      }
      if (node.class_type === 'KSampler' && node.inputs?.seed != null && seed === undefined) {
        seed = Number(node.inputs.seed);
      }
    }
  }

  return {
    filename: path.basename(filePath),
    promptJson,
    workflowJson,
    positivePrompts,
    seed
  };
}

export function readImageAsDataUrl(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === '.jpg' || ext === '.jpeg'
      ? 'image/jpeg'
      : ext === '.webp'
        ? 'image/webp'
        : 'image/png';
  const buf = fs.readFileSync(filePath);
  return `data:${mime};base64,${buf.toString('base64')}`;
}
