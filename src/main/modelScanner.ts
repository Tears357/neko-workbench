import fs from 'node:fs';
import path from 'node:path';
import type {
  BaseModelRule,
  ModelCategory,
  ModelFileItem,
  ModelHubSourceId,
  ModelScanResult
} from '../shared/types';
import { classifyBaseModelName, matchCustomBaseModelRule } from '../core/baseModelClassifier';
import { detectNsfwPathHint } from '../core/privacyHelper';

const MODEL_EXTS = new Set(['.safetensors', '.ckpt', '.pt', '.pth', '.bin', '.gguf', '.onnx']);
const PREVIEW_EXTS = ['.png', '.jpg', '.jpeg', '.webp'];

const STANDARD_MODEL_SUBDIRS = new Set([
  'checkpoints',
  'checkpoint',
  'ckpt',
  'diffusion_models',
  'diffusion',
  'unet',
  'unets',
  'loras',
  'lora',
  'lora_models',
  'text_encoders',
  'text_encoder',
  'clip',
  'clip_encoders',
  't5',
  'vae',
  'vae_approx',
  'controlnet',
  'controlnet_lora',
  'control_lora',
  'upscale_models',
  'seedvr2',
  'rife',
  'frame_interpolation',
  'clip_vision',
  'embeddings',
  'style_models',
  'audio_encoders',
  'model_patches',
  'latent_upscale_models'
]);

/**
 * Resolve the actual ComfyUI models directory for a configured root.
 * If the user picked an outer folder (e.g. `E:\ComfyUI_Share`) whose `models/`
 * child holds standard ComfyUI subfolders (`diffusion_models`, `loras`, ...),
 * unwrap automatically to `<dir>/models`.
 */
export function resolveEffectiveModelsRoot(dirPath: string): string {
  const trimmed = String(dirPath || '').trim();
  if (!trimmed) return '';
  const resolved = path.resolve(trimmed);
  if (!fs.existsSync(resolved)) return resolved;

  try {
    const entries = fs.readdirSync(resolved, { withFileTypes: true });
    const hasDirectStandardDir = entries.some(
      (e) => e.isDirectory() && STANDARD_MODEL_SUBDIRS.has(e.name.toLowerCase())
    );
    if (hasDirectStandardDir) return resolved;

    const nestedModels = path.join(resolved, 'models');
    if (fs.existsSync(nestedModels)) {
      const nestedEntries = fs.readdirSync(nestedModels, { withFileTypes: true });
      const hasNestedStandardDir = nestedEntries.some(
        (e) => e.isDirectory() && STANDARD_MODEL_SUBDIRS.has(e.name.toLowerCase())
      );
      if (hasNestedStandardDir) return nestedModels;
    }
  } catch {
    // fallback to original resolved path
  }
  return resolved;
}

export interface ExtraYamlMappedDir {
  section: string;
  key: string;
  dirPath: string;
  yamlFilePath: string;
}

function stripYamlCommentAndQuotes(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (
    (s.startsWith('"') && s.endsWith('"') && s.length >= 2) ||
    (s.startsWith("'") && s.endsWith("'") && s.length >= 2)
  ) {
    return s.slice(1, -1).trim();
  }
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(s[i - 1]))) {
      return stripYamlCommentAndQuotes(s.slice(0, i));
    }
  }
  return s;
}

/**
 * Lightweight parser for ComfyUI `extra_model_paths.yaml` / `extra_models_config.yaml`.
 * Supports `base_path`, `is_default`, single-line paths, multi-line `|` blocks, and `- item` lists.
 */
export function parseExtraModelPathsYaml(yamlFilePath: string): {
  basePaths: Array<{ section: string; basePath: string }>;
  mappedDirs: ExtraYamlMappedDir[];
} {
  const basePaths: Array<{ section: string; basePath: string }> = [];
  const mappedDirs: ExtraYamlMappedDir[] = [];
  if (!yamlFilePath || !fs.existsSync(yamlFilePath)) {
    return { basePaths, mappedDirs };
  }

  let content = '';
  try {
    content = fs.readFileSync(yamlFilePath, 'utf8');
  } catch {
    return { basePaths, mappedDirs };
  }

  interface SectionAcc {
    name: string;
    basePath: string;
    entries: Array<{ key: string; val: string }>;
  }

  const sections: SectionAcc[] = [];
  let currentSection: SectionAcc | null = null;
  let multilineKey: string | null = null;
  let multilineIndent = 0;

  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const noBom = rawLine.replace(/^\uFEFF/, '');
    const trimmed = noBom.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const indentMatch = noBom.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1].length : 0;

    if (multilineKey && currentSection) {
      if (indent > multilineIndent) {
        const cleaned = stripYamlCommentAndQuotes(trimmed.replace(/^-\s+/, ''));
        if (cleaned) {
          currentSection.entries.push({ key: multilineKey, val: cleaned });
        }
        continue;
      }
      multilineKey = null;
    }

    if (indent === 0) {
      const secMatch = trimmed.match(/^([^:#]+?)\s*:\s*(?:#.*)?$/);
      if (secMatch) {
        currentSection = {
          name: secMatch[1].trim(),
          basePath: '',
          entries: []
        };
        sections.push(currentSection);
      }
      continue;
    }

    if (!currentSection) continue;

    const listItemMatch = trimmed.match(/^-\s+(.+)$/);
    if (listItemMatch && multilineKey) {
      const cleaned = stripYamlCommentAndQuotes(listItemMatch[1]);
      if (cleaned) {
        currentSection.entries.push({ key: multilineKey, val: cleaned });
      }
      continue;
    }

    const kvMatch = noBom.match(/^\s+([A-Za-z0-9_.-]+)\s*:\s*(.*)$/);
    if (!kvMatch) continue;
    const key = kvMatch[1].trim();
    const rawVal = kvMatch[2].trim();

    if (key.toLowerCase() === 'is_default') continue;

    if (rawVal === '|' || rawVal === '|-' || rawVal === '>' || rawVal === '') {
      multilineKey = key;
      multilineIndent = indent;
      continue;
    }

    const cleanedVal = stripYamlCommentAndQuotes(rawVal);
    if (!cleanedVal) continue;

    if (key.toLowerCase() === 'base_path') {
      currentSection.basePath = cleanedVal;
    } else {
      currentSection.entries.push({ key, val: cleanedVal });
    }
  }

  const yamlDir = path.dirname(path.resolve(yamlFilePath));
  const seenMapped = new Set<string>();

  for (const sec of sections) {
    const resolvedBase = sec.basePath
      ? path.isAbsolute(sec.basePath)
        ? path.resolve(sec.basePath)
        : path.resolve(yamlDir, sec.basePath)
      : yamlDir;

    if (sec.basePath) {
      basePaths.push({ section: sec.name, basePath: resolvedBase });
    }

    for (const ent of sec.entries) {
      const normalizedRel = ent.val.replace(/\//g, path.sep);
      const targetDir = path.isAbsolute(normalizedRel)
        ? path.resolve(normalizedRel)
        : path.resolve(resolvedBase, normalizedRel);
      const dedupeKey = `${ent.key.toLowerCase()}::${targetDir.toLowerCase()}`;
      if (seenMapped.has(dedupeKey)) continue;
      seenMapped.add(dedupeKey);
      mappedDirs.push({
        section: sec.name,
        key: ent.key,
        dirPath: targetDir,
        yamlFilePath: path.resolve(yamlFilePath)
      });
    }
  }

  return { basePaths, mappedDirs };
}

export function discoverExtraModelYamlFiles(
  comfyUiDir: string,
  extraModelDirs: string[] = []
): string[] {
  const candidates: string[] = [];
  if (comfyUiDir) {
    candidates.push(path.join(comfyUiDir, 'extra_model_paths.yaml'));
    candidates.push(path.join(comfyUiDir, 'extra_models_config.yaml'));
    const parentDir = path.dirname(comfyUiDir);
    if (parentDir && parentDir !== comfyUiDir) {
      candidates.push(path.join(parentDir, 'extra_model_paths.yaml'));
      candidates.push(path.join(parentDir, 'extra_models_config.yaml'));
    }
  }
  const appData = process.env.APPDATA || '';
  if (appData) {
    candidates.push(path.join(appData, 'ComfyUI', 'extra_models_config.yaml'));
    candidates.push(path.join(appData, 'ComfyUI', 'extra_model_paths.yaml'));
  }
  for (const item of extraModelDirs) {
    const trimmed = String(item || '').trim();
    if (!trimmed) continue;
    if (/\.(ya?ml)$/i.test(trimmed)) {
      candidates.push(trimmed);
    } else if (fs.existsSync(trimmed)) {
      try {
        if (fs.statSync(trimmed).isFile() && /\.(ya?ml)$/i.test(trimmed)) {
          candidates.push(trimmed);
        }
      } catch {
        // ignore stat error
      }
    }
  }

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    if (!c) continue;
    const resolved = path.resolve(c);
    const norm = resolved.toLowerCase();
    if (seen.has(norm)) continue;
    if (!fs.existsSync(resolved)) continue;
    seen.add(norm);
    unique.push(resolved);
  }
  return unique;
}

export function inferLocalBaseModel(
  relativePath: string,
  fileName: string,
  customRules: BaseModelRule[] = []
): string {
  return classifyBaseModelName(`${relativePath} ${fileName}`, customRules).baseModel;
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

function parseTriggerTextFile(filePath: string): string[] {
  try {
    const raw = fs.readFileSync(filePath, 'utf8').trim();
    if (!raw) return [];
    const tokens = raw
      .split(/[\r\n,，]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0 && t.length <= 160);
    return Array.from(new Set(tokens)).slice(0, 16);
  } catch {
    return [];
  }
}

function countModelFilesInDir(dirPath: string): number {
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    let count = 0;
    for (const ent of entries) {
      if (ent.isFile() && MODEL_EXTS.has(path.extname(ent.name).toLowerCase())) {
        count += 1;
        if (count > 1) return count;
      }
    }
    return count;
  } catch {
    return 0;
  }
}

function readSidecarMeta(dirPath: string, fileName: string, singleModelInDir: boolean): SidecarMeta {
  const stem = fileName.slice(0, fileName.length - path.extname(fileName).length);
  const candidates = [
    path.join(dirPath, `${stem}.neko-meta.json`),
    path.join(dirPath, `${stem}.civitai.info`),
    path.join(dirPath, `${stem}.json`)
  ];
  let out: SidecarMeta = {};
  for (const p of candidates) {
    if (!fs.existsSync(p)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8')) as Record<string, any>;
      const trainedWords = Array.isArray(parsed.triggerWords)
        ? parsed.triggerWords.map(String)
        : Array.isArray(parsed.trainedWords)
          ? parsed.trainedWords.map(String)
          : undefined;
      out = {
        baseModel: parsed.baseModel ? String(parsed.baseModel) : undefined,
        triggerWords: trainedWords,
        source: parsed.source ? (String(parsed.source) as ModelHubSourceId) : undefined,
        sourceUrl: parsed.sourceUrl ? String(parsed.sourceUrl) : undefined,
        author: parsed.author ? String(parsed.author) : undefined,
        license: parsed.license ? String(parsed.license) : undefined,
        description: parsed.description ? String(parsed.description) : undefined,
        tags: Array.isArray(parsed.tags) ? parsed.tags.map(String) : undefined
      };
      break;
    } catch {
      // ignore malformed sidecar
    }
  }

  if (!out.triggerWords || out.triggerWords.length === 0) {
    const txtCandidates = [path.join(dirPath, `${stem}.txt`)];
    if (singleModelInDir) {
      txtCandidates.push(
        path.join(dirPath, 'trigger.txt'),
        path.join(dirPath, 'trigger word.txt'),
        path.join(dirPath, 'trigger words.txt'),
        path.join(dirPath, '触发词.txt'),
        path.join(dirPath, '提示词.txt')
      );
    }
    for (const tp of txtCandidates) {
      if (!fs.existsSync(tp)) continue;
      const words = parseTriggerTextFile(tp);
      if (words.length > 0) {
        out.triggerWords = words;
        break;
      }
    }
  }

  return out;
}

function mapFolderToCategory(topFolder: string): ModelCategory {
  const f = topFolder.toLowerCase();
  if (f === 'diffusion_models' || f === 'diffusion' || f === 'unet' || f === 'unets') {
    return 'diffusion';
  }
  if (f === 'checkpoints' || f === 'checkpoint' || f === 'ckpt') return 'checkpoints';
  if (f === 'loras' || f === 'lora' || f === 'lora_models') return 'loras';
  if (f === 'text_encoders' || f === 'text_encoder' || f === 'clip' || f === 'clip_encoders' || f === 't5') {
    return 'text_encoders';
  }
  if (f === 'vae' || f === 'vae_approx') return 'vae';
  if (f === 'controlnet' || f === 'controlnet_lora' || f === 'control_lora') return 'controlnet';
  if (
    f === 'upscale_models' ||
    f === 'seedvr2' ||
    f === 'rife' ||
    f === 'frame_interpolation' ||
    f === 'latent_upscale_models'
  ) {
    return 'upscale';
  }
  return 'other';
}

function findPreviewImage(dirPath: string, fileName: string, singleModelInDir: boolean): string | undefined {
  const stem = fileName.slice(0, fileName.length - path.extname(fileName).length);
  for (const ext of PREVIEW_EXTS) {
    const candidate1 = path.join(dirPath, `${stem}${ext}`);
    if (fs.existsSync(candidate1)) return candidate1;
    const candidate2 = path.join(dirPath, `${stem}.preview${ext}`);
    if (fs.existsSync(candidate2)) return candidate2;
  }
  if (singleModelInDir) {
    for (const base of ['preview', 'preview_1', 'cover']) {
      for (const ext of PREVIEW_EXTS) {
        const cand = path.join(dirPath, `${base}${ext}`);
        if (fs.existsSync(cand)) return cand;
      }
    }
  }
  return undefined;
}

export function scanModels(
  comfyUiDir: string,
  sharedModelsDir: string,
  extraModelDirs: string[] = [],
  customRules: BaseModelRule[] = []
): ModelScanResult {
  const rawRoots: Array<{ label: string; path: string }> = [];
  if (sharedModelsDir) {
    rawRoots.push({
      label: '共享模型库',
      path: resolveEffectiveModelsRoot(sharedModelsDir)
    });
  }

  for (const extra of extraModelDirs) {
    const trimmed = String(extra || '').trim();
    if (!trimmed || /\.(ya?ml)$/i.test(trimmed)) continue;
    rawRoots.push({
      label: '扩展模型目录',
      path: resolveEffectiveModelsRoot(trimmed)
    });
  }

  if (comfyUiDir) {
    rawRoots.push({
      label: 'ComfyUI 内置模型',
      path: path.resolve(path.join(comfyUiDir, 'models'))
    });
  }

  const yamlFiles = discoverExtraModelYamlFiles(comfyUiDir, extraModelDirs);
  const yamlMappedDirs: ExtraYamlMappedDir[] = [];
  for (const yf of yamlFiles) {
    const parsed = parseExtraModelPathsYaml(yf);
    for (const bp of parsed.basePaths) {
      rawRoots.push({
        label: `extra_model_paths (${bp.section})`,
        path: resolveEffectiveModelsRoot(bp.basePath)
      });
    }
    for (const md of parsed.mappedDirs) {
      yamlMappedDirs.push(md);
    }
  }

  const dedupedRoots: Array<{ label: string; path: string; exists: boolean }> = [];
  const seenRootPaths = new Set<string>();
  for (const r of rawRoots) {
    if (!r.path) continue;
    const norm = r.path.replace(/[\\/]+$/, '').toLowerCase();
    if (seenRootPaths.has(norm)) continue;
    seenRootPaths.add(norm);
    dedupedRoots.push({
      label: r.label,
      path: r.path,
      exists: fs.existsSync(r.path)
    });
  }

  // Also expose YAML mapped directories that have no base_path root already listed
  for (const md of yamlMappedDirs) {
    const norm = md.dirPath.replace(/[\\/]+$/, '').toLowerCase();
    const coveredByRoot = dedupedRoots.some((r) => {
      const rn = r.path.replace(/[\\/]+$/, '').toLowerCase();
      return norm === rn || norm.startsWith(`${rn}${path.sep}`);
    });
    if (!coveredByRoot && !seenRootPaths.has(norm)) {
      seenRootPaths.add(norm);
      dedupedRoots.push({
        label: `YAML (${md.section}:${md.key})`,
        path: md.dirPath,
        exists: fs.existsSync(md.dirPath)
      });
    }
  }

  const items: ModelFileItem[] = [];
  const seenFiles = new Set<string>();
  const categoryCounts: Record<string, number> = {};
  const categoryBytes: Record<string, number> = {};
  let totalBytes = 0;

  const registerModelFile = (
    fullPath: string,
    currentDir: string,
    fileName: string,
    finalRel: string,
    topFolder: string,
    rootLabel: string
  ) => {
    const normFull = fullPath.toLowerCase();
    if (seenFiles.has(normFull)) return;
    seenFiles.add(normFull);

    try {
      const st = fs.statSync(fullPath);
      const category = mapFolderToCategory(topFolder);
      const cleanRel = finalRel || fileName;
      const relDir = path.posix.dirname(cleanRel);
      const subfolder = relDir && relDir !== '.' ? relDir : '';
      const singleModelInDir = countModelFilesInDir(currentDir) === 1;
      const meta = readSidecarMeta(currentDir, fileName, singleModelInDir);
      const customRuleHit = matchCustomBaseModelRule(
        `${cleanRel} ${fileName} ${fullPath}`,
        customRules
      );
      let baseModel = '';
      let matchedRuleName: string | undefined;
      if (customRuleHit) {
        baseModel = customRuleHit.name.trim();
        matchedRuleName = baseModel;
      } else if (meta.baseModel && meta.baseModel !== '未分类') {
        baseModel = meta.baseModel;
      } else {
        baseModel = classifyBaseModelName(`${cleanRel} ${fileName}`, []).baseModel;
      }

      const hasNsfwTag = Array.isArray(meta.tags)
        ? meta.tags.some((t) => detectNsfwPathHint(String(t || '')))
        : false;
      const autoDetectedNsfw =
        detectNsfwPathHint(cleanRel) || detectNsfwPathHint(subfolder) || hasNsfwTag;

      items.push({
        id: fullPath,
        name: fileName,
        relativePath: cleanRel,
        fullPath,
        dirPath: currentDir,
        category,
        folderName: topFolder || 'models',
        sizeBytes: st.size,
        mtimeMs: st.mtimeMs,
        previewPath: findPreviewImage(currentDir, fileName, singleModelInDir),
        rootLabel,
        baseModel,
        matchedRuleName,
        triggerWords: meta.triggerWords,
        source: meta.source || 'local',
        sourceUrl: meta.sourceUrl,
        author: meta.author,
        license: meta.license,
        description: meta.description,
        tags: meta.tags,
        subfolder,
        autoDetectedNsfw
      });

      totalBytes += st.size;
      categoryCounts[category] = (categoryCounts[category] || 0) + 1;
      categoryBytes[category] = (categoryBytes[category] || 0) + st.size;
    } catch {
      // ignore unreadable model file
    }
  };

  const walkDir = (
    rootPath: string,
    rootLabel: string,
    currentDir: string,
    topFolder: string,
    depth: number,
    fixedCategoryRoot: boolean
  ) => {
    if (depth > 8) return;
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
        walkDir(
          rootPath,
          rootLabel,
          fullPath,
          fixedCategoryRoot ? topFolder : topFolder || ent.name,
          depth + 1,
          fixedCategoryRoot
        );
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (!MODEL_EXTS.has(ext)) continue;

        const relFromRoot = path.relative(rootPath, fullPath).replace(/\\/g, '/');
        const finalRel = fixedCategoryRoot
          ? relFromRoot
          : topFolder
            ? path.relative(path.join(rootPath, topFolder), fullPath).replace(/\\/g, '/')
            : ent.name;

        registerModelFile(fullPath, currentDir, ent.name, finalRel || relFromRoot, topFolder, rootLabel);
      }
    }
  };

  // Scan YAML category-mapped directories first so explicit category keys (e.g. diffusion_models -> E:/Share/models/diffusion_models) take exact category precedence.
  for (const md of yamlMappedDirs) {
    if (!fs.existsSync(md.dirPath)) continue;
    walkDir(
      md.dirPath,
      `extra_model_paths (${md.section})`,
      md.dirPath,
      md.key,
      0,
      true
    );
  }

  for (const r of dedupedRoots) {
    if (!r.exists) continue;
    walkDir(r.path, r.label, r.path, '', 0, false);
  }

  items.sort((a, b) => b.sizeBytes - a.sizeBytes);

  const byFilename = new Map<string, string[]>();
  for (const item of items) {
    const key = item.name.toLowerCase();
    const arr = byFilename.get(key) || [];
    arr.push(item.fullPath);
    byFilename.set(key, arr);
  }
  for (const item of items) {
    const matches = byFilename.get(item.name.toLowerCase());
    if (matches && matches.length > 1) {
      item.sameNameCount = matches.length;
      item.sameNamePaths = matches;
    }
  }

  return {
    totalFiles: items.length,
    totalBytes,
    roots: dedupedRoots,
    items,
    categoryCounts,
    categoryBytes
  };
}
