import fs from 'node:fs';
import path from 'node:path';
import type { ModelCategory, ModelFileItem, ModelHubSourceId, ModelScanResult } from '../shared/types';

const MODEL_EXTS = new Set(['.safetensors', '.ckpt', '.pt', '.pth', '.bin', '.gguf', '.onnx']);
const PREVIEW_EXTS = ['.png', '.jpg', '.jpeg', '.webp'];

export function inferLocalBaseModel(relativePath: string, fileName: string): string {
  const s = `${relativePath} ${fileName}`.toLowerCase();
  if (/flux|krea/.test(s)) return 'FLUX / Krea2';
  if (/moss/.test(s)) return 'MOSS';
  if (/illustrious|ilxl|\bil_/.test(s)) return 'Illustrious';
  if (/pony/.test(s)) return 'Pony';
  if (/sdxl|_xl\b|xl_/.test(s)) return 'SDXL';
  if (/wan2|wan_2|wan21|wan22/.test(s)) return 'Wan';
  if (/qwen/.test(s)) return 'Qwen';
  if (/sd1\.?5|sd15/.test(s)) return 'SD1.5';
  return '未分类';
}

interface SidecarMeta {
  baseModel?: string;
  triggerWords?: string[];
  source?: ModelHubSourceId | 'local';
  sourceUrl?: string;
  author?: string;
  license?: string;
  description?: string;
  tags?: string[];
}

function readSidecarMeta(dirPath: string, fileName: string): SidecarMeta {
  const stem = fileName.slice(0, fileName.length - path.extname(fileName).length);
  const candidates = [
    path.join(dirPath, `${stem}.neko-meta.json`),
    path.join(dirPath, `${stem}.civitai.info`),
    path.join(dirPath, `${stem}.json`)
  ];
  for (const p of candidates) {
    if (!fs.existsSync(p)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8')) as Record<string, any>;
      const trainedWords = Array.isArray(parsed.triggerWords)
        ? parsed.triggerWords.map(String)
        : Array.isArray(parsed.trainedWords)
          ? parsed.trainedWords.map(String)
          : undefined;
      return {
        baseModel: parsed.baseModel ? String(parsed.baseModel) : undefined,
        triggerWords: trainedWords,
        source: parsed.source ? (String(parsed.source) as ModelHubSourceId) : undefined,
        sourceUrl: parsed.sourceUrl ? String(parsed.sourceUrl) : undefined,
        author: parsed.author ? String(parsed.author) : undefined,
        license: parsed.license ? String(parsed.license) : undefined,
        description: parsed.description ? String(parsed.description) : undefined,
        tags: Array.isArray(parsed.tags) ? parsed.tags.map(String) : undefined
      };
    } catch {
      // ignore malformed sidecar
    }
  }
  return {};
}

function mapFolderToCategory(topFolder: string): ModelCategory {
  const f = topFolder.toLowerCase();
  if (f === 'diffusion_models' || f === 'unet' || f === 'unets') return 'diffusion';
  if (f === 'checkpoints' || f === 'checkpoint') return 'checkpoints';
  if (f === 'loras' || f === 'lora') return 'loras';
  if (f === 'text_encoders' || f === 'clip' || f === 't5') return 'text_encoders';
  if (f === 'vae' || f === 'vae_approx') return 'vae';
  if (f === 'controlnet' || f === 'controlnet_lora' || f === 'control_lora') return 'controlnet';
  if (f === 'upscale_models' || f === 'seedvr2' || f === 'rife' || f === 'frame_interpolation') {
    return 'upscale';
  }
  return 'other';
}

function findPreviewImage(dirPath: string, fileName: string): string | undefined {
  const stem = fileName.slice(0, fileName.length - path.extname(fileName).length);
  for (const ext of PREVIEW_EXTS) {
    const candidate1 = path.join(dirPath, `${stem}${ext}`);
    if (fs.existsSync(candidate1)) return candidate1;
    const candidate2 = path.join(dirPath, `${stem}.preview${ext}`);
    if (fs.existsSync(candidate2)) return candidate2;
  }
  return undefined;
}

export function scanModels(comfyUiDir: string, sharedModelsDir: string): ModelScanResult {
  const rawRoots: Array<{ label: string; path: string }> = [];
  if (sharedModelsDir) {
    rawRoots.push({ label: '共享模型库', path: path.resolve(sharedModelsDir) });
  }
  if (comfyUiDir) {
    rawRoots.push({ label: 'ComfyUI 内置模型', path: path.resolve(path.join(comfyUiDir, 'models')) });
  }

  const dedupedRoots: Array<{ label: string; path: string; exists: boolean }> = [];
  const seenRootPaths = new Set<string>();
  for (const r of rawRoots) {
    const norm = r.path.replace(/[\\/]+$/, '').toLowerCase();
    if (seenRootPaths.has(norm)) continue;
    seenRootPaths.add(norm);
    dedupedRoots.push({
      label: r.label,
      path: r.path,
      exists: fs.existsSync(r.path)
    });
  }

  const items: ModelFileItem[] = [];
  const seenFiles = new Set<string>();
  const categoryCounts: Record<string, number> = {};
  const categoryBytes: Record<string, number> = {};
  let totalBytes = 0;

  const walkDir = (
    rootPath: string,
    rootLabel: string,
    currentDir: string,
    topFolder: string,
    depth: number
  ) => {
    if (depth > 4) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const ent of entries) {
      if (ent.name.startsWith('.')) continue;
      const fullPath = path.join(currentDir, ent.name);
      if (ent.isDirectory()) {
        walkDir(rootPath, rootLabel, fullPath, topFolder || ent.name, depth + 1);
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (!MODEL_EXTS.has(ext)) continue;

        const normFull = fullPath.toLowerCase();
        if (seenFiles.has(normFull)) continue;
        seenFiles.add(normFull);

        try {
          const st = fs.statSync(fullPath);
          const category = mapFolderToCategory(topFolder);
          const relFromRoot = path.relative(rootPath, fullPath).replace(/\\/g, '/');
          const relInCat = topFolder
            ? path.relative(path.join(rootPath, topFolder), fullPath).replace(/\\/g, '/')
            : ent.name;
          const finalRel = relInCat || relFromRoot;
          const relDir = path.posix.dirname(finalRel);
          const subfolder = relDir && relDir !== '.' ? relDir : '';
          const meta = readSidecarMeta(currentDir, ent.name);
          const baseModel = meta.baseModel || inferLocalBaseModel(finalRel, ent.name);

          items.push({
            id: fullPath,
            name: ent.name,
            relativePath: finalRel,
            fullPath,
            dirPath: currentDir,
            category,
            folderName: topFolder || 'models',
            sizeBytes: st.size,
            mtimeMs: st.mtimeMs,
            previewPath: findPreviewImage(currentDir, ent.name),
            rootLabel,
            baseModel,
            triggerWords: meta.triggerWords,
            source: meta.source || 'local',
            sourceUrl: meta.sourceUrl,
            author: meta.author,
            license: meta.license,
            description: meta.description,
            tags: meta.tags,
            subfolder
          });

          totalBytes += st.size;
          categoryCounts[category] = (categoryCounts[category] || 0) + 1;
          categoryBytes[category] = (categoryBytes[category] || 0) + st.size;
        } catch {
          // ignore unreadable model file
        }
      }
    }
  };

  for (const r of dedupedRoots) {
    if (!r.exists) continue;
    walkDir(r.path, r.label, r.path, '', 0);
  }

  items.sort((a, b) => b.sizeBytes - a.sizeBytes);

  return {
    totalFiles: items.length,
    totalBytes,
    roots: dedupedRoots,
    items,
    categoryCounts,
    categoryBytes
  };
}
