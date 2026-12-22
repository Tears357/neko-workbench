import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type { UserPromptEntry, UserPromptImportResult, UserPromptKind } from '../shared/types';

function getUserPromptsPath(): string {
  return path.join(app.getPath('userData'), 'user-prompt-library.json');
}

function cleanText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim();
}

function normalizeDedupKey(kind: UserPromptKind, tags: string): string {
  return `${kind}::${cleanText(tags).replace(/\s+/g, ' ').toLowerCase()}`;
}

function detectFormat(tags: string, explicit?: 'tags' | 'structured'): 'tags' | 'structured' {
  if (explicit === 'tags' || explicit === 'structured') return explicit;
  return /【|\n/.test(tags) ? 'structured' : 'tags';
}

function detectAspectRatio(text: string): string {
  const head = cleanText(text).slice(0, 140);
  const m = head.match(/\b(16:9|9:16|3:4|4:3|2:3|3:2|1:1|21:9)\b/);
  return m ? m[1] : '';
}

function writePromptList(entries: UserPromptEntry[]): void {
  const filePath = getUserPromptsPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(entries, null, 2), 'utf8');
}

export function listUserPrompts(): UserPromptEntry[] {
  const filePath = getUserPromptsPath();
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return (parsed as UserPromptEntry[]).filter(
      (item) => item && typeof item.id === 'string' && typeof item.tags === 'string' && item.tags.trim().length > 0
    );
  } catch {
    return [];
  }
}

export interface SaveUserPromptInput {
  id?: string;
  kind: UserPromptKind;
  name: string;
  cat?: string;
  tags: string;
  negative?: string;
  desc?: string;
  ratio?: string;
  author?: string;
  isNsfw?: boolean;
  format?: 'tags' | 'structured';
}

export function saveUserPrompt(input: SaveUserPromptInput): UserPromptEntry[] {
  const cleanTags = cleanText(input.tags);
  if (!cleanTags) return listUserPrompts();

  const now = new Date().toISOString();
  const kind: UserPromptKind = input.kind === 'preset' ? 'preset' : 'template';
  const cleanName = cleanText(input.name) || '未命名提示词';
  const cleanCat = cleanText(input.cat) || '我的自定义';
  const cleanNeg = cleanText(input.negative);
  const cleanDesc = cleanText(input.desc);
  const cleanRatio = cleanText(input.ratio);
  const cleanAuthor = cleanText(input.author);
  const format = detectFormat(cleanTags, input.format);

  const current = listUserPrompts();
  const existingIdx = input.id ? current.findIndex((item) => item.id === input.id) : -1;

  if (existingIdx >= 0) {
    const prev = current[existingIdx];
    const updated: UserPromptEntry = {
      ...prev,
      kind,
      name: cleanName,
      cat: cleanCat,
      tags: cleanTags,
      negative: cleanNeg || undefined,
      desc: cleanDesc || undefined,
      ratio: cleanRatio || undefined,
      author: cleanAuthor || undefined,
      isNsfw: Boolean(input.isNsfw),
      format,
      updatedAt: now
    };
    const next = [...current];
    next[existingIdx] = updated;
    writePromptList(next);
    return next;
  }

  const id = `custom-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const created: UserPromptEntry = {
    id,
    kind,
    name: cleanName,
    cat: cleanCat,
    tags: cleanTags,
    negative: cleanNeg || undefined,
    desc: cleanDesc || undefined,
    ratio: cleanRatio || undefined,
    author: cleanAuthor || undefined,
    isNsfw: Boolean(input.isNsfw),
    format,
    createdAt: now,
    updatedAt: now
  };
  const next = [created, ...current];
  writePromptList(next);
  return next;
}

export function deleteUserPrompt(id: string): UserPromptEntry[] {
  const current = listUserPrompts();
  const next = current.filter((item) => item.id !== id);
  writePromptList(next);
  return next;
}

export interface ImportUserPromptDefaults {
  kind: UserPromptKind;
  cat?: string;
  author?: string;
  isNsfw?: boolean;
}

export function parsePromptTextFile(
  filePath: string,
  defaults: ImportUserPromptDefaults
): SaveUserPromptInput | null {
  const raw = cleanText(fs.readFileSync(filePath, 'utf8'));
  if (!raw) return null;

  let pos = raw;
  let neg = '';
  const negMatch = raw.match(/\n(?:【(?:可选)?负面提示词】|负面(?:提示词)?(?:（[^）]*）)?[：:]?)\s*\n([\s\S]*)$/);
  if (negMatch && typeof negMatch.index === 'number') {
    pos = raw.slice(0, negMatch.index).trim();
    neg = negMatch[1].trim();
  }
  if (!pos) return null;

  const baseName = path.basename(filePath, path.extname(filePath)).trim() || '导入提示词';
  const kind: UserPromptKind = defaults.kind === 'preset' ? 'preset' : 'template';

  return {
    kind,
    name: baseName,
    cat: cleanText(defaults.cat) || '我的自定义',
    tags: pos,
    negative: neg || undefined,
    ratio: kind === 'template' ? detectAspectRatio(pos) || undefined : undefined,
    author: cleanText(defaults.author) || undefined,
    isNsfw: Boolean(defaults.isNsfw),
    format: detectFormat(pos)
  };
}

function normalizeJsonCandidate(
  obj: Record<string, unknown>,
  defaults: ImportUserPromptDefaults,
  forcedKind?: UserPromptKind
): SaveUserPromptInput | null {
  const tags = cleanText(obj.tags ?? obj.prompt ?? obj.positive ?? obj.text ?? obj.value);
  if (!tags) return null;
  const kind: UserPromptKind =
    forcedKind || (obj.kind === 'preset' || obj.kind === 'template' ? obj.kind : defaults.kind);
  const name = cleanText(obj.name ?? obj.title) || '导入提示词';
  const cat = cleanText(obj.cat ?? obj.category) || cleanText(defaults.cat) || '我的自定义';
  const neg = cleanText(obj.negative ?? obj.neg ?? obj.negativePrompt);
  const desc = cleanText(obj.desc ?? obj.description);
  const ratio = cleanText(obj.ratio) || (kind === 'template' ? detectAspectRatio(tags) : '');
  const author = cleanText(obj.author) || cleanText(defaults.author);
  const ratingLower = typeof obj.rating === 'string' ? obj.rating.trim().toLowerCase() : '';
  const isNsfw =
    typeof obj.isNsfw === 'boolean'
      ? obj.isNsfw
      : ratingLower === 'r18' || ratingLower === 'nsfw'
        ? true
        : Boolean(defaults.isNsfw);
  const format = detectFormat(
    tags,
    obj.format === 'tags' || obj.format === 'structured' ? obj.format : undefined
  );

  return {
    kind,
    name,
    cat,
    tags,
    negative: neg || undefined,
    desc: desc || undefined,
    ratio: ratio || undefined,
    author: author || undefined,
    isNsfw,
    format
  };
}

const MAX_JSON_IMPORT_ITEMS = 2000;

export function importUserPromptsFromFiles(
  filePaths: string[],
  defaults: ImportUserPromptDefaults
): Omit<UserPromptImportResult, 'canceled'> {
  const existing = listUserPrompts();
  const seenKeys = new Set(existing.map((e) => normalizeDedupKey(e.kind, e.tags)));
  const candidates: SaveUserPromptInput[] = [];
  const errors: string[] = [];
  let skippedDuplicates = 0;

  const pushCandidate = (cand: SaveUserPromptInput | null) => {
    if (!cand || !cand.tags) return;
    const key = normalizeDedupKey(cand.kind, cand.tags);
    if (seenKeys.has(key)) {
      skippedDuplicates += 1;
      return;
    }
    seenKeys.add(key);
    candidates.push(cand);
  };

  for (const fp of filePaths) {
    try {
      const ext = path.extname(fp).toLowerCase();
      if (ext === '.json') {
        const rawJson = cleanText(fs.readFileSync(fp, 'utf8'));
        const parsed = JSON.parse(rawJson) as unknown;
        const batch: SaveUserPromptInput[] = [];
        const collect = (
          list: unknown[],
          forcedKind?: UserPromptKind
        ) => {
          for (const item of list) {
            if (item && typeof item === 'object') {
              const cand = normalizeJsonCandidate(item as Record<string, unknown>, defaults, forcedKind);
              if (cand) batch.push(cand);
            }
          }
        };
        if (Array.isArray(parsed)) {
          collect(parsed);
        } else if (parsed && typeof parsed === 'object') {
          const rec = parsed as Record<string, unknown>;
          let handledContainer = false;
          if (Array.isArray(rec.entries)) {
            handledContainer = true;
            collect(rec.entries);
          }
          if (Array.isArray(rec.presets)) {
            handledContainer = true;
            collect(rec.presets, 'preset');
          }
          if (Array.isArray(rec.templates)) {
            handledContainer = true;
            collect(rec.templates, 'template');
          }
          if (Array.isArray(rec.items)) {
            handledContainer = true;
            collect(rec.items);
          }
          if (Array.isArray(rec.data)) {
            handledContainer = true;
            collect(rec.data);
          }
          if (!handledContainer) {
            const single = normalizeJsonCandidate(rec, defaults);
            if (single) batch.push(single);
          }
        }
        if (batch.length > MAX_JSON_IMPORT_ITEMS) {
          errors.push(
            `${path.basename(fp)}: 包含 ${batch.length} 条（超过单次 JSON 导入上限 ${MAX_JSON_IMPORT_ITEMS} 条），为防止界面卡顿，请打包为 SQLite .db 后使用「挂载词库包 (.db)」`
          );
        } else {
          for (const cand of batch) pushCandidate(cand);
        }
      } else {
        const cand = parsePromptTextFile(fp, defaults);
        if (cand) {
          pushCandidate(cand);
        }
      }
    } catch (err) {
      errors.push(`${path.basename(fp)}: ${(err as Error).message}`);
    }
  }

  const now = new Date().toISOString();
  const createdEntries: UserPromptEntry[] = candidates.map((c) => ({
    id: `custom-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    kind: c.kind,
    name: c.name,
    cat: c.cat || '我的自定义',
    tags: c.tags,
    negative: c.negative,
    desc: c.desc,
    ratio: c.ratio,
    author: c.author,
    isNsfw: Boolean(c.isNsfw),
    format: detectFormat(c.tags, c.format),
    createdAt: now,
    updatedAt: now
  }));

  const next = [...createdEntries, ...existing];
  if (createdEntries.length > 0) {
    writePromptList(next);
  }

  return {
    entries: next,
    importedCount: createdEntries.length,
    skippedDuplicates,
    errors
  };
}

export function exportUserPromptsJson(targetPath: string, entries: UserPromptEntry[]): void {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    entries
  };
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, JSON.stringify(payload, null, 2), 'utf8');
}
