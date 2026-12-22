import { app } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CustomRecipe, LoraRecipe } from '../shared/types';

const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const MAX_SHARE_PREVIEW_BYTES = 2 * 1024 * 1024;

function getRecipesPath(): string {
  return path.join(app.getPath('userData'), 'custom-recipes.json');
}

function getRecipeGroupsPath(): string {
  return path.join(app.getPath('userData'), 'recipe-groups.json');
}

export function getRecipePreviewsDir(): string {
  return path.join(app.getPath('userData'), 'recipe-previews');
}

function writeRecipes(list: CustomRecipe[]): CustomRecipe[] {
  const filePath = getRecipesPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(list, null, 2), 'utf8');
  return list;
}

function writeGroups(groups: string[]): string[] {
  const filePath = getRecipeGroupsPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(groups, null, 2), 'utf8');
  return groups;
}

function sanitizeFileStem(rawId: string): string {
  const cleaned = String(rawId || 'recipe').replace(/[^A-Za-z0-9._-]+/g, '_');
  return cleaned.slice(0, 64) || 'recipe';
}

function isManagedPreviewPath(filePath?: string): boolean {
  if (!filePath) return false;
  const resolvedFile = path.resolve(filePath).toLowerCase();
  const resolvedDir = path.resolve(getRecipePreviewsDir()).toLowerCase();
  return resolvedFile.startsWith(resolvedDir + path.sep);
}

function removeManagedPreviewFile(filePath?: string): void {
  if (!filePath || !isManagedPreviewPath(filePath)) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup failures
  }
}

function getRecipeImages(rec: LoraRecipe): string[] {
  return [...new Set([rec.previewImage, ...(rec.previewImages || [])].filter((v): v is string => !!v))];
}

function mergeGroupList(base: string[], extra: Array<string | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of [...base, ...extra]) {
    const trimmed = String(item || '').trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function listCustomRecipes(): CustomRecipe[] {
  const filePath = getRecipesPath();
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? (parsed as CustomRecipe[]) : [];
  } catch {
    return [];
  }
}

export function listRecipeGroups(): string[] {
  const filePath = getRecipeGroupsPath();
  let stored: string[] = [];
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (Array.isArray(parsed)) {
        stored = parsed.map((g) => String(g || '').trim()).filter(Boolean);
      }
    } catch {
      stored = [];
    }
  }
  const fromRecipes = listCustomRecipes().map((r) => r.group);
  return mergeGroupList(stored, fromRecipes);
}

export function saveRecipeGroups(groups: string[]): string[] {
  const normalized = mergeGroupList(groups, []);
  return writeGroups(normalized);
}

export function saveCustomRecipe(recipe: CustomRecipe): CustomRecipe[] {
  const current = listCustomRecipes();
  const normalizedGroup = String(recipe.group || '').trim() || undefined;
  const now = Date.now();
  const normalizedRecipe: CustomRecipe = {
    ...recipe,
    group: normalizedGroup,
    createdAt: recipe.createdAt || now,
    updatedAt: now
  };

  const idx = current.findIndex((r) => r.id === normalizedRecipe.id);
  const images = getRecipeImages(normalizedRecipe);
  if (images.length > 8) throw new Error('每个配方最多 8 张展示图');
  if (images.length) {
    normalizedRecipe.previewImage = images[0];
    normalizedRecipe.previewImages = images;
  }
  let next: CustomRecipe[];
  if (idx >= 0) {
    next = current.map((r, i) => (i === idx ? normalizedRecipe : r));
  } else if (normalizedRecipe.pinned) {
    next = [normalizedRecipe, ...current];
  } else {
    const firstUnpinned = current.findIndex((r) => !r.pinned);
    if (firstUnpinned < 0) {
      next = [...current, normalizedRecipe];
    } else {
      next = [
        ...current.slice(0, firstUnpinned),
        normalizedRecipe,
        ...current.slice(firstUnpinned)
      ];
    }
  }

  writeRecipes(next);
  if (normalizedGroup) {
    const currentGroups = listRecipeGroups();
    if (!currentGroups.includes(normalizedGroup)) {
      writeGroups([...currentGroups, normalizedGroup]);
    }
  }
  return next;
}

export function deleteCustomRecipe(id: string): CustomRecipe[] {
  const current = listCustomRecipes();
  const target = current.find((r) => r.id === id);
  const next = current.filter((r) => r.id !== id);
  writeRecipes(next);
  if (target) {
    getRecipeImages(target).forEach(removeManagedPreviewFile);
  }
  return next;
}

export function reorderCustomRecipes(orderedIds: string[]): CustomRecipe[] {
  const current = listCustomRecipes();
  const byId = new Map(current.map((r) => [r.id, r]));
  const seen = new Set<string>();
  const reordered: CustomRecipe[] = [];

  for (const id of orderedIds) {
    const item = byId.get(id);
    if (item && !seen.has(id)) {
      seen.add(id);
      reordered.push(item);
    }
  }
  for (const item of current) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      reordered.push(item);
    }
  }
  return writeRecipes(reordered);
}

export function renameRecipeGroup(
  oldName: string,
  newName: string
): { recipes: CustomRecipe[]; groups: string[] } {
  const oldTrim = String(oldName || '').trim();
  const newTrim = String(newName || '').trim();
  const currentRecipes = listCustomRecipes();
  const currentGroups = listRecipeGroups();

  if (!oldTrim || !newTrim || oldTrim === newTrim) {
    return { recipes: currentRecipes, groups: currentGroups };
  }

  const nextRecipes = currentRecipes.map((r) =>
    r.group === oldTrim ? { ...r, group: newTrim, updatedAt: Date.now() } : r
  );
  const nextGroups = mergeGroupList(
    currentGroups.map((g) => (g === oldTrim ? newTrim : g)),
    [newTrim]
  );

  writeRecipes(nextRecipes);
  writeGroups(nextGroups);
  return { recipes: nextRecipes, groups: nextGroups };
}

export function deleteRecipeGroup(
  groupName: string
): { recipes: CustomRecipe[]; groups: string[] } {
  const target = String(groupName || '').trim();
  const currentRecipes = listCustomRecipes();
  const currentGroups = listRecipeGroups();
  if (!target) {
    return { recipes: currentRecipes, groups: currentGroups };
  }

  const nextRecipes = currentRecipes.map((r) => {
    if (r.group !== target) return r;
    const copy = { ...r, updatedAt: Date.now() };
    delete copy.group;
    return copy;
  });
  const nextGroups = currentGroups.filter((g) => g !== target);

  writeRecipes(nextRecipes);
  writeGroups(nextGroups);
  return { recipes: nextRecipes, groups: nextGroups };
}

export function autoGroupBracketRecipes(): {
  recipes: CustomRecipe[];
  groups: string[];
  changedCount: number;
} {
  const current = listCustomRecipes();
  let changedCount = 0;
  const extractedGroups: string[] = [];

  const next = current.map((r) => {
    if (r.group && r.group.trim()) return r;
    const match = /^\s*(?:【([^【】]{1,20})】|\[([^\[\]]{1,20})\])\s*/.exec(r.name || '');
    if (!match) return r;
    const grp = String(match[1] || match[2] || '').trim();
    if (!grp) return r;
    changedCount += 1;
    extractedGroups.push(grp);
    return { ...r, group: grp, updatedAt: Date.now() };
  });

  if (changedCount > 0) {
    writeRecipes(next);
  }
  const groups = writeGroups(mergeGroupList(listRecipeGroups(), extractedGroups));
  return { recipes: next, groups, changedCount };
}

export function saveRecipePreviewBuffer(recipeId: string, buf: Buffer, ext: string): string {
  const lowerExt = ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
  const safeExt = ALLOWED_IMAGE_EXTS.has(lowerExt) ? lowerExt : '.png';
  const dir = getRecipePreviewsDir();
  fs.mkdirSync(dir, { recursive: true });
  const filename = `${sanitizeFileStem(recipeId)}-${Date.now()}-${randomUUID()}${safeExt}`;
  const targetPath = path.join(dir, filename);
  fs.writeFileSync(targetPath, buf, { flag: 'wx' });
  return targetPath;
}

function updatePreviews(id: string, action: 'add' | 'remove' | 'primary' | 'replace', target: string) {
  const list = listCustomRecipes();
  const rec = list.find(r => r.id === id);
  if (!rec) throw new Error('未找到配方');
  const old = getRecipeImages(rec);
  let images = old.filter(p => p !== target);
  let added: string | undefined;
  if (action === 'add' && !target) throw new Error('请选择展示图');
  if (action === 'add' || action === 'replace') {
    images = action === 'add' ? old.slice() : old.slice(1);
    if (target) {
      if (images.length >= 8) throw new Error('每个配方最多 8 张展示图');
      const ext = path.extname(target).toLowerCase();
      if (!ALLOWED_IMAGE_EXTS.has(ext)) throw new Error('仅支持 PNG / JPEG / WebP');
      added = saveRecipePreviewBuffer(id, fs.readFileSync(target), ext);
      if (action === 'add') images.push(added);
      else images.unshift(added);
    }
  } else {
    if (!old.includes(target)) throw new Error('未找到展示图');
    if (action === 'primary') images.unshift(target);
  }
  Object.assign(rec, { previewImage: images[0], previewImages: images, updatedAt: Date.now() });
  try {
    writeRecipes(list);
  } catch (err) {
    removeManagedPreviewFile(added);
    throw err;
  }
  old.filter(p => !images.includes(p)).forEach(removeManagedPreviewFile);
  return list;
}

export const addRecipePreviewImage = (id: string, file: string) => updatePreviews(id, 'add', file);
export const removeRecipePreviewImage = (id: string, file: string) => updatePreviews(id, 'remove', file);
export const setRecipePrimaryPreview = (id: string, file: string) => updatePreviews(id, 'primary', file);
export const setRecipePreviewImage = (id: string, file: string) => updatePreviews(id, 'replace', file);

function extToMime(ext: string): string {
  const lower = ext.toLowerCase();
  if (lower === '.jpg' || lower === '.jpeg') return 'image/jpeg';
  if (lower === '.webp') return 'image/webp';
  return 'image/png';
}

export function buildShareableRecipeJson(
  recipe: LoraRecipe | CustomRecipe,
  includePreview: boolean
): string {
  const clean: Record<string, unknown> = {
    id: recipe.id,
    name: recipe.name,
    targetFamily: recipe.targetFamily,
    baseModel: recipe.baseModel || undefined,
    description: recipe.description || '',
    group: recipe.group || undefined,
    author: recipe.author || undefined,
    tags: Array.isArray(recipe.tags) && recipe.tags.length > 0 ? recipe.tags : undefined,
    items: Array.isArray(recipe.items)
      ? recipe.items.map((it, idx) => ({
          index: idx + 1,
          lora: it.lora,
          strength: Number(it.strength)
        }))
      : [],
    samplePrompt: recipe.samplePrompt || undefined
  };

  if (includePreview && recipe.previewImage && fs.existsSync(recipe.previewImage)) {
    try {
      const stat = fs.statSync(recipe.previewImage);
      const ext = path.extname(recipe.previewImage).toLowerCase();
      if (stat.isFile() && stat.size > 0 && stat.size <= MAX_SHARE_PREVIEW_BYTES && ALLOWED_IMAGE_EXTS.has(ext)) {
        const b64 = fs.readFileSync(recipe.previewImage).toString('base64');
        clean.previewDataUrl = `data:${extToMime(ext)};base64,${b64}`;
      }
    } catch {
      // ignore preview embedding errors
    }
  }

  return JSON.stringify(clean, null, 2);
}

function decodePreviewDataUrl(dataUrl: unknown): { buf: Buffer; ext: string } | null {
  if (typeof dataUrl !== 'string') return null;
  const m = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
  if (!m) return null;
  try {
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length === 0 || buf.length > 8 * 1024 * 1024) return null;
    const rawExt = m[1].toLowerCase();
    const ext = rawExt === 'jpeg' ? '.jpg' : `.${rawExt}`;
    return { buf, ext };
  } catch {
    return null;
  }
}

export function importRecipesFromFiles(filePaths: string[]): {
  importedCount: number;
  skippedCount: number;
  recipes: CustomRecipe[];
  groups: string[];
} {
  let current = listCustomRecipes();
  let groups = listRecipeGroups();
  const existingIds = new Set(current.map((r) => r.id));
  let importedCount = 0;
  let skippedCount = 0;
  const importedItems: CustomRecipe[] = [];

  for (const fp of filePaths) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
    } catch {
      skippedCount += 1;
      continue;
    }

    let rawList: unknown[] = [];
    if (Array.isArray(parsed)) {
      rawList = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.recipes)) rawList = obj.recipes;
      else if (Array.isArray(obj.entries)) rawList = obj.entries;
      else rawList = [obj];
    }

    for (const rawItem of rawList) {
      if (!rawItem || typeof rawItem !== 'object') {
        skippedCount += 1;
        continue;
      }
      const item = rawItem as Record<string, unknown>;
      const name = String(item.name || '').trim();
      const rawItems = Array.isArray(item.items) ? item.items : null;
      if (!name || !rawItems) {
        skippedCount += 1;
        continue;
      }

      const cleanItems = rawItems
        .map((sub, idx) => {
          if (!sub || typeof sub !== 'object') return null;
          const s = sub as Record<string, unknown>;
          const lora = String(s.lora || '').trim();
          const strength = Number(s.strength);
          if (!lora) return null;
          return {
            index: Number.isFinite(Number(s.index)) ? Number(s.index) : idx + 1,
            lora,
            strength: Number.isFinite(strength) ? strength : 0.5
          };
        })
        .filter((x): x is { index: number; lora: string; strength: number } => Boolean(x));

      if (cleanItems.length === 0) {
        skippedCount += 1;
        continue;
      }

      let id = String(item.id || '').trim() || `imported-${Date.now()}-${importedCount}`;
      if (existingIds.has(id)) {
        id = `${id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      }
      existingIds.add(id);

      let previewImage: string | undefined;
      const decodedPreview = decodePreviewDataUrl(item.previewDataUrl);
      if (decodedPreview) {
        previewImage = saveRecipePreviewBuffer(id, decodedPreview.buf, decodedPreview.ext);
      }

      const group = String(item.group || '').trim() || undefined;
      if (group && !groups.includes(group)) {
        groups = [...groups, group];
      }

      const now = Date.now();
      const targetFamily = item.targetFamily === 'moss' ? 'moss' : 'krea2';
      const custom: CustomRecipe = {
        id,
        name,
        targetFamily,
        baseModel: item.baseModel ? String(item.baseModel).trim() : undefined,
        description: String(item.description || '导入配方').trim(),
        items: cleanItems,
        samplePrompt: item.samplePrompt ? String(item.samplePrompt) : undefined,
        group,
        pinned: Boolean(item.pinned),
        previewImage,
        author: item.author ? String(item.author).trim() : undefined,
        tags: Array.isArray(item.tags)
          ? item.tags.map((t) => String(t).trim()).filter(Boolean)
          : undefined,
        createdAt: now,
        updatedAt: now
      };
      importedItems.push(custom);
      importedCount += 1;
    }
  }

  if (importedItems.length > 0) {
    const pinnedNew = importedItems.filter((r) => r.pinned);
    const normalNew = importedItems.filter((r) => !r.pinned);
    const pinnedOld = current.filter((r) => r.pinned);
    const normalOld = current.filter((r) => !r.pinned);
    current = [...pinnedNew, ...pinnedOld, ...normalNew, ...normalOld];
    writeRecipes(current);
    writeGroups(groups);
  }

  return {
    importedCount,
    skippedCount,
    recipes: current,
    groups
  };
}
