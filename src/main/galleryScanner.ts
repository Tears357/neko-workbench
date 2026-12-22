import { inflateSync } from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import type { GalleryItem, GalleryMetadata } from '../shared/types';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const MEDIA_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.mp4', '.webm']);
const VIDEO_EXTS = new Set(['.mp4', '.webm']);

export function parsePngTextChunks(filePath: string): Record<string, string> {
  const result: Record<string, string> = Object.create(null);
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

    if (type === 'zTXt') {
      const data = buf.subarray(dataStart, dataEnd);
      const nul = data.indexOf(0);
      if (nul > 0 && data[nul + 1] === 0) result[data.toString('latin1', 0, nul)] = inflateText(data.subarray(nul + 2));
    } else if (type === 'tEXt') {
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
        if (compressed <= 1) {
          let cursor = nul1 + 3;
          const nul2 = chunk.indexOf(0, cursor);
          if (nul2 >= 0) {
            cursor = nul2 + 1;
            const nul3 = chunk.indexOf(0, cursor);
            if (nul3 >= 0) {
              const val = compressed ? inflateText(chunk.subarray(nul3 + 1)) : chunk.subarray(nul3 + 1).toString('utf8');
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

function inflateText(bytes: Buffer): string {
  try { return inflateSync(bytes, { maxOutputLength: 16 * 1024 * 1024 }).toString('utf8'); }
  catch { return ''; }
}

function parseExif(data: Buffer, record: (text: string) => void) {
  const t = data.toString('ascii', 0, 6) === 'Exif\0\0' ? data.subarray(6) : data;
  const little = t.toString('ascii', 0, 2) === 'II';
  const u16 = (p: number) => little ? t.readUInt16LE(p) : t.readUInt16BE(p);
  const u32 = (p: number) => little ? t.readUInt32LE(p) : t.readUInt32BE(p);
  if (t.length < 8 || u16(2) !== 42) return;
  const visit = (start: number, nested = false) => {
    if (start + 2 > t.length) return;
    const end = Math.min(t.length, start + 2 + 12 * u16(start));
    for (let i = start + 2; i + 12 <= end; i += 12) {
      const tag = u16(i);
      if (tag === 0x8769 && !nested) visit(u32(i + 8), true);
      if (![0x9286, 0x010e, 0x010f, 0x0110, 0x0131].includes(tag)) continue;
      const n = u32(i + 4);
      const p = n <= 4 ? i + 8 : u32(i + 8);
      if (!n || p + n > t.length) continue;
      let b = t.subarray(p, p + n);
      const header = b.toString('ascii', 0, 8);
      if (/^(UNICODE\0|ASCII\0\0\0|\0{8})/.test(header)) b = b.subarray(8);
      if (header === 'UNICODE\0') {
        const bom = b.toString('hex', 0, 2);
        const le = bom === 'fffe' || (bom !== 'feff' && (b[1] === 0 || (b[0] !== 0 && little)));
        record(new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(b));
      } else record(b.toString('utf8'));
    }
  };
  visit(u32(4));
}

function readOtherImage(file: string, chunks: Record<string, string>) {
  const dims: { width?: number; height?: number } = {};
  if (!/\.(jpe?g|webp)$/i.test(file) || !fs.existsSync(file)) return dims;
  const buf = fs.readFileSync(file);
  const record = (raw: string) => {
    const text = raw.replace(/\0+$/g, '').trim();
    const prefix = /^(prompt|workflow|parameters|Comment|Source|Software)\s*:\s*/i.exec(text);
    if (prefix && (prefix[1].toLowerCase() !== 'prompt' || text.slice(prefix[0].length).startsWith('{'))) {
      const key = ['prompt','workflow','parameters','Comment','Source','Software'].find(k => k.toLowerCase() === prefix[1].toLowerCase())!;
      chunks[key] = text.slice(prefix[0].length);
    } else if (/Steps:\s*\d+/i.test(text)) chunks.parameters = text;
    else if (text.startsWith('{')) {
      try {
        const value = JSON.parse(text);
        if (value.nodes) chunks.workflow = text;
        else if ('uc' in value || 'scale' in value) chunks.Comment = text;
        else if (value.prompt || value.workflow) {
          for (const k of ['prompt','workflow']) if (value[k])
            chunks[k] = typeof value[k] === 'string' ? value[k] : JSON.stringify(value[k]);
        } else chunks.prompt = text;
      } catch { /* unrelated comment */ }
    } else if (/^NovelAI/i.test(text)) chunks.Source = text;
  };
  if (buf[0] === 255 && buf[1] === 216) {
    let i = 2;
    while (i + 4 <= buf.length && buf[i++] === 255) {
      while (buf[i] === 255) i++;
      const marker = buf[i++];
      if (marker === 0xda || marker === 0xd9 || i + 2 > buf.length) break;
      const size = buf.readUInt16BE(i);
      if (size < 2 || i + size > buf.length) break;
      const data = buf.subarray(i + 2, i + size);
      if (marker === 0xe1 && data.toString('ascii', 0, 6) === 'Exif\0\0') parseExif(data, record);
      if (marker === 0xfe) record(data.toString('utf8'));
      if ((marker === 0xc0 || marker === 0xc2) && data.length >= 5) {
        dims.height = data.readUInt16BE(1);
        dims.width = data.readUInt16BE(3);
      }
      i += size;
    }
  } else if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    for (let i = 12; i + 8 <= buf.length;) {
      const type = buf.toString('ascii', i, i + 4);
      const n = buf.readUInt32LE(i + 4);
      if (i + 8 + n > buf.length) break;
      const data = buf.subarray(i + 8, i + 8 + n);
      if (type === 'EXIF') parseExif(data, record);
      if (type === 'VP8X' && n >= 10) {
        dims.width = 1 + data.readUIntLE(4, 3);
        dims.height = 1 + data.readUIntLE(7, 3);
      } else if (!dims.width && type === 'VP8L' && n >= 5) {
        const bits = data.readUInt32LE(1);
        dims.width = 1 + (bits & 16383);
        dims.height = 1 + ((bits >>> 14) & 16383);
      } else if (!dims.width && type === 'VP8 ' && n >= 10) {
        dims.width = data.readUInt16LE(6) & 16383;
        dims.height = data.readUInt16LE(8) & 16383;
      }
      i += 8 + n + (n & 1);
    }
  }
  return dims;
}

function workflowGraph(workflow: any): Record<string, any> | null {
  if (!Array.isArray(workflow?.nodes)) return null;
  const graph: Record<string, any> = Object.create(null);
  const links = new Map<any, any>();
  if (Array.isArray(workflow.links)) for (const l of workflow.links) {
    if (Array.isArray(l)) links.set(l[0], [l[1], l[2]]);
    else if (l) links.set(l.id, [l.origin_id, l.origin_slot]);
  }
  for (const node of workflow.nodes) {
    if (!node?.type || node.mode === 4 || node.mode === 2) continue;
    const cls = String(node.type);
    const w = Array.isArray(node.widgets_values) ? node.widgets_values : [];
    const inputs: Record<string, any> = Object.create(null);
    if (!w.length && node.widgets_values && !Array.isArray(node.widgets_values)) Object.assign(inputs, node.widgets_values);
    if (/KSampler/.test(cls)) {
      const i = cls.includes('Advanced') ? 1 : 0;
      const s = i + (typeof w[i + 1] === 'string' ? 2 : 1);
      Object.assign(inputs, { seed: w[i], steps: w[s], cfg: w[s+1], sampler_name: w[s+2], scheduler: w[s+3] });
    } else if (/Power Lora Loader/.test(cls)) w.forEach((v: any, i: number) => inputs['lora_' + i] = v);
    else if (/LoraManager/.test(cls)) inputs.loras = w.flatMap((v: any) => v?.__value__ ?? v?.loras?.__value__ ?? v?.loras ?? v);
    else if (/^LoraLoader/.test(cls)) Object.assign(inputs, { lora_name: w[0], strength_model: w[1] });
    else if (/unetloader|diffusionmodelloader|checkpointloader/i.test(cls)) inputs.unet_name = w[0];
    else if (/cliploader/i.test(cls)) Object.assign(inputs, { clip_name: w[0], clip_name2: cls === 'DualCLIPLoader' ? w[1] : undefined });
    else if (cls === 'VAELoader') inputs.vae_name = w[0];
    else if (cls === 'K2EditorialBuilder') Object.assign(inputs, { 角色: w[2], 母题: w[3], 覆盖提示词: w[7] });
    else if (cls === 'PrimitiveStringMultiline') inputs.value = w[0];
    else inputs.text = w[0];
    if (Array.isArray(node.inputs)) for (const port of node.inputs) {
      if (port && links.has(port.link)) inputs[port.name] = links.get(port.link);
    }
    graph[node.id ?? Object.keys(graph).length] = { class_type: cls, inputs, _meta: { title: node.title } };
  }
  return graph;
}

export function readGalleryMetadata(filePath: string): GalleryMetadata {
  const chunks = parsePngTextChunks(filePath);
  const dims = /\.png$/i.test(filePath) ? readPngDimensions(filePath) : readOtherImage(filePath, chunks);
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

  const extraBaseModels: string[] = [];
  const graph = promptJson && Object.keys(promptJson).length ? promptJson : workflowGraph(workflowJson);
  let sourceEngine = graph ? 'ComfyUI 元数据' : undefined;
  let modelHash: string | undefined;
  const addLora = (name: unknown, value: unknown) => {
    if (typeof name !== 'string' || !name.trim() || name === 'None') return;
    loras.push({ lora: name.trim(), strength: resolveGraphNumber(graph || {}, value) ?? 1 });
  };
  if (!graph && chunks.parameters) {
    sourceEngine = 'WebUI (A1111/Forge)';
    const raw = chunks.parameters;
    const index = raw.search(/(?:^|\n)\s*Steps:\s*\d+/i);
    const [pos, neg] = (index < 0 ? raw : raw.slice(0, index)).split(/Negative prompt:\s*/i);
    negativePrompt = neg?.trim();
    pushPrompt(pos);
    for (const match of pos.matchAll(/<lora:([^:>]+):([+-]?(?:\d+\.?\d*|\.\d+))[^>]*>/gi)) {
      if (!loras.some(l => l.lora === match[1].trim())) addLora(match[1], match[2]);
    }
    const params = new Map<string, string>();
    for (const field of raw.slice(Math.max(0, index)).trim().split(/,\s*/)) {
      const i = field.indexOf(':');
      if (i > 0) params.set(field.slice(0, i).trim().toLowerCase(), field.slice(i + 1).trim());
    }
    seed = resolveGraphNumber({}, params.get('seed'));
    steps = resolveGraphNumber({}, params.get('steps'));
    cfg = resolveGraphNumber({}, params.get('cfg scale'));
    sampler = params.get('sampler');
    scheduler = params.get('schedule type') || params.get('scheduler');
    unet = params.get('model');
    modelHash = params.get('model hash');
    const size = params.get('size')?.match(/(\d+)\s*[x×]\s*(\d+)/i);
    if (size) [dims.width, dims.height] = [+size[1], +size[2]];
  } else if (!graph && chunks.Comment) {
    try {
      const n = JSON.parse(chunks.Comment);
      const src = chunks.Source || '';
      if (/novelai/i.test((chunks.Software || '') + src) || (n.prompt && 'uc' in n)) {
        sourceEngine = 'NovelAI 元数据';
        pushPrompt(String(n.prompt || chunks.Description || ''));
        negativePrompt = typeof n.uc === 'string' ? n.uc : undefined;
        seed = resolveGraphNumber({}, n.seed);
        steps = resolveGraphNumber({}, n.steps);
        cfg = resolveGraphNumber({}, n.scale);
        sampler = typeof n.sampler === 'string' ? n.sampler : undefined;
        dims.width = resolveGraphNumber({}, n.width) ?? dims.width;
        dims.height = resolveGraphNumber({}, n.height) ?? dims.height;
        unet = 'NovelAI Diffusion ' + (/furry|4f3d2a/i.test(src) ? 'Furry' :
          /v4|diffusion 4|37442fca|ca1c1eab/i.test(src) || n.v4_prompt ? 'V4' : 'V3');
      }
    } catch { /* Non-generation comments are common. */ }
  }

  if (graph && typeof graph === 'object') {
    const samplerNode = Object.values(graph).find((node) =>
      String(node?.class_type || '').includes('KSampler') && node.inputs?.positive);
    if (samplerNode) {
      negativePrompt = resolveGraphString(graph, samplerNode.inputs.negative);
      pushPrompt(resolveGraphString(graph, samplerNode.inputs.positive));
    }
    for (const node of Object.values(graph)) {
      if (!node || typeof node !== 'object') continue;
      const cls = String(node.class_type || '');
      const inp = node.inputs || {};

      if (/^(CLIPTextEncode|TextEncodeMOSSImageEdit|TextEncodeQwenImage21|TextEncodeKrea2OstrisEdit|PrimitiveStringMultiline)$/.test(cls)) {
        const resolved = resolveGraphString(graph, inp.text ?? inp.prompt ?? inp.value ?? inp.instruction);
        if (/negative|负向|反向/i.test(node._meta?.title || '')) negativePrompt ||= resolved;
        else pushPrompt(resolved);
      } else if (/unetloader|diffusionmodelloader|checkpointloader/i.test(cls)) {
        const name = inp.unet_name ?? inp.ckpt_name ?? inp.model_name ?? inp.diffusion_model;
        if (typeof name === 'string' && name) {
          if (!unet) unet = name;
          else if (name !== unet && !extraBaseModels.includes(name)) extraBaseModels.push(name);
        }
      } else if (/cliploader/i.test(cls)) {
        clip ||= [inp.clip_name || inp.clip_name1, inp.clip_name2].filter(v => typeof v === 'string').join(' + ');
      } else if (cls === 'VAELoader' && typeof inp.vae_name === 'string') {
        vae ||= inp.vae_name;
      } else if (cls === 'LoraLoader' || cls === 'LoraLoaderModelOnly') {
        addLora(inp.lora_name, inp.strength_model ?? inp.strength);
      } else if (cls === 'Power Lora Loader (rgthree)') {
        for (const key of Object.keys(inp)) {
          const l = inp[key];
          if (key.startsWith('lora_') && l && l.on !== false) addLora(l.lora, l.strength);
        }
      } else if (cls === 'Lora Loader (LoraManager)') {
        const list = inp.loras?.__value__ ?? inp.loras;
        if (Array.isArray(list)) for (const l of list) if (l && l.active !== false) addLora(l.name, l.strength);
      } else if (cls === 'K2EditorialBuilder') {
        if (typeof inp['角色'] === 'string' && inp['角色']) k2Char = inp['角色'];
        if (typeof inp['母题'] === 'string' && inp['母题']) k2Motif = inp['母题'];
        if (typeof inp['覆盖提示词'] === 'string' && inp['覆盖提示词'].trim()) {
          pushPrompt(inp['覆盖提示词']);
        } else {
          pushPrompt([k2Char && '角色: ' + k2Char, k2Motif && '母题: ' + k2Motif].filter(Boolean).join(' · '));
        }
      } else if (cls.includes('KSampler')) {
        if (seed === undefined) seed = resolveGraphNumber(graph, inp.seed ?? inp.noise_seed);
        if (steps === undefined) steps = resolveGraphNumber(graph, inp.steps);
        if (cfg === undefined) cfg = resolveGraphNumber(graph, inp.cfg);
        if (!sampler && typeof inp.sampler_name === 'string') sampler = inp.sampler_name;
        if (!scheduler && typeof inp.scheduler === 'string') scheduler = inp.scheduler;
      }
    }
  }

  return {
    filename: path.basename(filePath),
    sourceEngine, modelHash, extraBaseModels,
    rawParameters: chunks.parameters || chunks.Comment,
    promptJson,
    workflowJson,
    positivePrompts: positivePrompts.filter(p => p !== negativePrompt),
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
    loras: sourceEngine ? loras : undefined,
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
