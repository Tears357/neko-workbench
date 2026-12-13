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

export function readPngDimensions(filePath: string): { width?: number; height?: number } {
  if (!filePath.toLowerCase().endsWith('.png') || !fs.existsSync(filePath)) return {};
  try {
    const fd = fs.openSync(filePath, 'r');
    const head = Buffer.alloc(24);
    try {
      if (fs.readSync(fd, head, 0, 24, 0) !== 24) return {};
    } finally {
      fs.closeSync(fd);
    }
    if (head.subarray(0, 8).equals(PNG_SIG) && head.toString('ascii', 12, 16) === 'IHDR') {
      return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
    }
  } catch {
    // ignore
  }
  return {};
}

function resolveGraphString(
  graph: Record<string, any>,
  val: unknown,
  depth = 0
): string {
  if (depth > 8 || val == null) return '';
  if (typeof val === 'string') return val.trim();
  if (Array.isArray(val) && val.length >= 1) {
    const refId = String(val[0]);
    const node = graph[refId];
    if (!node || typeof node !== 'object') return '';
    const cls = String(node.class_type || '');
    const inp = node.inputs || {};
    if (cls === 'ConditioningZeroOut') return '';
    if (cls === 'StringConcatenate') {
      const a = resolveGraphString(graph, inp.string_a, depth + 1);
      const b = resolveGraphString(graph, inp.string_b, depth + 1);
      const delim = typeof inp.delimiter === 'string' ? inp.delimiter : ' ';
      return [a, b].filter(Boolean).join(delim).trim();
    }
    if (cls === 'K2EditorialBuilder') {
      const override = typeof inp['覆盖提示词'] === 'string' ? inp['覆盖提示词'].trim() : '';
      if (override) return override;
      const charPart = inp['角色'] ? `角色: ${inp['角色']}` : '';
      const motifPart = inp['母题'] ? `母题: ${inp['母题']}` : '';
      return [charPart, motifPart].filter(Boolean).join(' · ');
    }
    for (const key of ['text', 'value', 'string', 'prompt', 'conditioning', 'conditioning_1']) {
      if (inp[key] !== undefined) {
        const s = resolveGraphString(graph, inp[key], depth + 1);
        if (s) return s;
      }
    }
  }
  return '';
}

function resolveGraphNumber(
  graph: Record<string, any>,
  val: unknown,
  depth = 0
): number | undefined {
  if (depth > 6 || val == null) return undefined;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) {
    return Number(val);
  }
  if (Array.isArray(val) && val.length >= 1) {
    const node = graph[String(val[0])];
    if (node && typeof node === 'object' && node.inputs) {
      for (const key of ['value', 'seed', 'noise_seed', 'int']) {
        if (node.inputs[key] !== undefined) {
          const n = resolveGraphNumber(graph, node.inputs[key], depth + 1);
          if (n !== undefined) return n;
        }
      }
    }
  }
  return undefined;
}

export function readGalleryMetadata(filePath: string): GalleryMetadata {
  const chunks = parsePngTextChunks(filePath);
  const dims = readPngDimensions(filePath);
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

  let negativePrompt: string | undefined;
  const positivePrompts: string[] = [];
  const seenPrompts = new Set<string>();
  const pushPrompt = (txt: string) => {
    const clean = txt.trim();
    if (!clean || clean === negativePrompt || seenPrompts.has(clean)) return;
    seenPrompts.add(clean);
    positivePrompts.push(clean);
  };

  let seed: number | undefined;
  let unet: string | undefined;
  let clip: string | undefined;
  let vae: string | undefined;
  let steps: number | undefined;
  let cfg: number | undefined;
  let sampler: string | undefined;
  let scheduler: string | undefined;
  let k2Char: string | undefined;
  let k2Motif: string | undefined;
  const loras: Array<{ lora: string; strength: number }> = [];

  if (promptJson && typeof promptJson === 'object') {
    const samplerNode = Object.values(promptJson).find((node) =>
      String(node?.class_type || '').includes('KSampler') && node.inputs?.positive);
    if (samplerNode) {
      negativePrompt = resolveGraphString(promptJson, samplerNode.inputs.negative);
      pushPrompt(resolveGraphString(promptJson, samplerNode.inputs.positive));
    }
    for (const node of Object.values(promptJson)) {
      if (!node || typeof node !== 'object') continue;
      const cls = String(node.class_type || '');
      const inp = node.inputs || {};

      if (cls === 'CLIPTextEncode') {
        const resolved = resolveGraphString(promptJson, inp.text);
        if (resolved) pushPrompt(resolved);
      } else if (cls === 'PrimitiveStringMultiline' && typeof inp.value === 'string' && inp.value.trim().length > 12) {
        pushPrompt(inp.value);
      } else if (/unetloader/i.test(cls) && typeof inp.unet_name === 'string' && !unet) {
        unet = inp.unet_name;
      } else if (cls === 'CheckpointLoaderSimple' && typeof inp.ckpt_name === 'string' && !unet) {
        unet = inp.ckpt_name;
      } else if (/cliploader/i.test(cls) && typeof inp.clip_name === 'string' && !clip) {
        clip = inp.clip_name;
      } else if (cls === 'VAELoader' && typeof inp.vae_name === 'string' && !vae) {
        vae = inp.vae_name;
      } else if (cls === 'LoraLoader' || cls === 'LoraLoaderModelOnly') {
        if (typeof inp.lora_name === 'string' && inp.lora_name.trim()) {
          const str = resolveGraphNumber(promptJson, inp.strength_model) ?? 1;
          loras.push({ lora: inp.lora_name.trim(), strength: str });
        }
      } else if (cls === 'K2EditorialBuilder') {
        if (typeof inp['角色'] === 'string' && inp['角色']) k2Char = inp['角色'];
        if (typeof inp['母题'] === 'string' && inp['母题']) k2Motif = inp['母题'];
        if (typeof inp['覆盖提示词'] === 'string' && inp['覆盖提示词'].trim()) {
          pushPrompt(inp['覆盖提示词']);
        }
      } else if (cls.includes('KSampler')) {
        if (seed === undefined) seed = resolveGraphNumber(promptJson, inp.seed ?? inp.noise_seed);
        if (steps === undefined) steps = resolveGraphNumber(promptJson, inp.steps);
        if (cfg === undefined) cfg = resolveGraphNumber(promptJson, inp.cfg);
        if (!sampler && typeof inp.sampler_name === 'string') sampler = inp.sampler_name;
        if (!scheduler && typeof inp.scheduler === 'string') scheduler = inp.scheduler;
      }
    }
  }

  return {
    filename: path.basename(filePath),
    promptJson,
    workflowJson,
    positivePrompts,
    negativePrompt,
    seed,
    imageWidth: dims.width,
    imageHeight: dims.height,
    unet,
    clip,
    vae,
    steps,
    cfg,
    sampler,
    scheduler,
    loras: promptJson ? loras : undefined,
    k2Char,
    k2Motif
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
