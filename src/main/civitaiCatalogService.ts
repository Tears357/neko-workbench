import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { app } from 'electron';
import type {
  CivitaiCatalogItem,
  CivitaiCatalogMeta,
  CivitaiCatalogQueryParams,
  CivitaiCatalogQueryResult,
  HubModelCard
} from '../shared/types';

interface RawCatalogRecord {
  id: number;
  n: string;
  z?: string;
  t?: string;
  cs?: string[];
  ver?: string;
  fams?: string[];
  mk?: 'image' | 'video' | 'both' | 'audio';
  d?: number;
  l?: number;
  a?: string;
  u?: string;
  i?: string;
  i2?: string;
  x?: number;
  v?: number;
  dt?: string;
  b?: string;
}

interface RawCatalogFile {
  version: number;
  updatedAt: string;
  author: string;
  items: RawCatalogRecord[];
}

interface OnlineCacheFile {
  lastOnlineSyncAt?: string;
  items: CivitaiCatalogItem[];
}

function getOnlineCachePath(): string {
  return path.join(app.getPath('userData'), 'civitai-catalog-cache.json');
}

function resolveBuiltinCatalogPath(): string {
  const candidates = [
    path.join(process.resourcesPath || '', 'civitai-catalog.json.gz'),
    path.resolve(__dirname, '../build/civitai-catalog.json.gz'),
    path.resolve(process.cwd(), 'build/civitai-catalog.json.gz')
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return '';
}

function inferFamiliesFromBaseModel(baseModels: string[]): string[] {
  const hay = baseModels.join(' ');
  const fams: string[] = [];
  if (/krea\s*2|k2/i.test(hay)) fams.push('K2');
  if (/moss/i.test(hay)) fams.push('MOSS');
  if (/anima/i.test(hay)) fams.push('Anima');
  if (/minimax|h3/i.test(hay)) fams.push('MiniMax H3');
  return fams.length > 0 ? fams : ['在线新增'];
}

function inferMediaKindFromBase(
  families: string[],
  versionGroup: string,
  baseModels: string[]
): 'image' | 'video' | 'both' | 'audio' {
  if (/music\s*3/i.test(versionGroup)) return 'audio';
  const hay = baseModels.join(' ');
  const isVideo =
    /^MiniMax H3$/i.test(versionGroup) ||
    /\b(MiniMax H3(?!\s*Image)|Wan Video|LTXV|Hunyuan Video|CogVideo|SVD|I2V|T2V)\b/i.test(hay);
  const isImage =
    families.includes('Anima') ||
    families.includes('MOSS') ||
    families.includes('K2') ||
    /MiniMax H3 Image/i.test(versionGroup) ||
    /\b(Anima|MOSS|Krea 2|MiniMax H3 Image|Flux|SDXL|Illustrious|NoobAI|Pony|Qwen|ZImage|Chroma|SD\s*1\.5)\b/i.test(
      hay
    );
  if (isVideo && isImage) return 'both';
  if (isVideo) return 'video';
  return 'image';
}

function mapCategoryToZhType(cat: HubModelCard['category']): string {
  if (cat === 'loras') return 'LoRA';
  if (cat === 'checkpoints' || cat === 'diffusion') return '底模';
  if (cat === 'controlnet') return 'ControlNet';
  if (cat === 'vae') return 'VAE';
  if (cat === 'upscale') return '超分';
  return '其他';
}

class CivitaiCatalogService {
  private loadedBuiltin = false;
  private builtinUpdatedAt = '2026-12-06';
  private builtinAuthor = '小翼';
  private builtinItems: CivitaiCatalogItem[] = [];
  private builtinById = new Map<number, CivitaiCatalogItem>();

  private loadedOnlineCache = false;
  private lastOnlineSyncAt = '';
  private onlineCacheById = new Map<number, CivitaiCatalogItem>();

  private mergedCache: CivitaiCatalogItem[] | null = null;
  private metaCache: CivitaiCatalogMeta | null = null;

  private ensureBuiltinLoaded(): void {
    if (this.loadedBuiltin) return;
    this.loadedBuiltin = true;
    const gzPath = resolveBuiltinCatalogPath();
    if (!gzPath) return;
    try {
      const gzBuf = fs.readFileSync(gzPath);
      const parsed = JSON.parse(zlib.gunzipSync(gzBuf).toString('utf8')) as RawCatalogFile;
      this.builtinUpdatedAt = String(parsed.updatedAt || '2026-12-06');
      this.builtinAuthor = String(parsed.author || '小翼');
      const items: CivitaiCatalogItem[] = [];
      for (const r of parsed.items || []) {
        const id = Number(r.id);
        if (!Number.isFinite(id) || id <= 0) continue;
        const fams = Array.isArray(r.fams) ? r.fams.map(String) : [];
        const baseModels = String(r.b || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const item: CivitaiCatalogItem = {
          id,
          name: String(r.n || ''),
          zhName: String(r.z || ''),
          type: String(r.t || 'LoRA'),
          categories: Array.isArray(r.cs) && r.cs.length > 0 ? r.cs.map(String) : ['其他'],
          versionGroup: String(r.ver || ''),
          families: fams,
          mediaKind: r.mk || 'image',
          downloads: Number(r.d) || 0,
          likes: Number(r.l) || 0,
          author: String(r.a || ''),
          sourceUrl: String(r.u || `https://civitai.com/models/${id}`),
          previewUrl: String(r.i || ''),
          fullPreviewUrl: String(r.i2 || r.i || ''),
          isNsfw: Boolean(r.x),
          isVideoPreview: Boolean(r.v),
          date: String(r.dt || ''),
          baseModels
        };
        items.push(item);
        this.builtinById.set(id, item);
      }
      this.builtinItems = items;
    } catch {
      this.builtinItems = [];
      this.builtinById.clear();
    }
  }

  private ensureOnlineCacheLoaded(): void {
    if (this.loadedOnlineCache) return;
    this.loadedOnlineCache = true;
    const cachePath = getOnlineCachePath();
    if (!fs.existsSync(cachePath)) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8')) as OnlineCacheFile;
      this.lastOnlineSyncAt = String(parsed.lastOnlineSyncAt || '');
      for (const item of parsed.items || []) {
        if (item && Number(item.id) > 0) {
          this.onlineCacheById.set(Number(item.id), { ...item, cachedFromOnline: true });
        }
      }
    } catch {
      this.onlineCacheById.clear();
    }
  }

  private saveOnlineCache(): void {
    const cachePath = getOnlineCachePath();
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    const payload: OnlineCacheFile = {
      lastOnlineSyncAt: this.lastOnlineSyncAt || undefined,
      items: Array.from(this.onlineCacheById.values())
    };
    fs.writeFileSync(cachePath, JSON.stringify(payload), 'utf8');
  }

  private getMergedItems(): CivitaiCatalogItem[] {
    this.ensureBuiltinLoaded();
    this.ensureOnlineCacheLoaded();
    if (this.mergedCache) return this.mergedCache;

    if (this.onlineCacheById.size === 0) {
      this.mergedCache = this.builtinItems;
      return this.mergedCache;
    }

    const merged: CivitaiCatalogItem[] = [];
    const seen = new Set<number>();
    for (const item of this.builtinItems) {
      const online = this.onlineCacheById.get(item.id);
      if (online) {
        merged.push(online);
      } else {
        merged.push(item);
      }
      seen.add(item.id);
    }
    for (const [id, online] of this.onlineCacheById.entries()) {
      if (!seen.has(id)) {
        merged.push(online);
      }
    }
    this.mergedCache = merged;
    return merged;
  }

  getMeta(): CivitaiCatalogMeta {
    const all = this.getMergedItems();
    if (this.metaCache) return this.metaCache;

    let imageCount = 0;
    let videoCount = 0;
    const familyCounts: Record<string, number> = {
      K2: 0,
      MOSS: 0,
      Anima: 0,
      'Anima 2.9B': 0,
      'MiniMax H3': 0,
      'MiniMax H3 Image': 0
    };

    for (const item of all) {
      if (item.mediaKind === 'image' || item.mediaKind === 'both') imageCount += 1;
      if (item.mediaKind === 'video' || item.mediaKind === 'both') videoCount += 1;
      if (item.families.includes('K2')) familyCounts.K2 += 1;
      if (item.families.includes('MOSS')) familyCounts.MOSS += 1;
      if (item.families.includes('Anima')) familyCounts.Anima += 1;
      if (item.versionGroup === 'Anima 2.9B') familyCounts['Anima 2.9B'] += 1;
      if (item.families.includes('MiniMax H3') && item.versionGroup !== 'MiniMax H3 Image') {
        familyCounts['MiniMax H3'] += 1;
      }
      if (item.versionGroup === 'MiniMax H3 Image') {
        familyCounts['MiniMax H3 Image'] += 1;
      }
    }

    this.metaCache = {
      builtinUpdatedAt: this.builtinUpdatedAt,
      author: this.builtinAuthor,
      totalBuiltin: this.builtinItems.length,
      totalCachedOnline: this.onlineCacheById.size,
      lastOnlineSyncAt: this.lastOnlineSyncAt || undefined,
      totalMerged: all.length,
      imageCount,
      videoCount,
      familyCounts
    };
    return this.metaCache;
  }

  queryCatalog(params: CivitaiCatalogQueryParams = {}): CivitaiCatalogQueryResult {
    const all = this.getMergedItems();
    const meta = this.getMeta();
    const includeNsfw = Boolean(params.includeNsfw);
    const mediaType = params.mediaType || 'all';
    const family = params.family || 'all';
    const itemType = params.itemType || 'all';
    const selectedCats = Array.isArray(params.categories) ? params.categories.filter(Boolean) : [];
    const catMatchMode = params.catMatchMode === 'or' ? 'or' : 'and';
    const onlyCachedOnline = Boolean(params.onlyCachedOnline);
    const q = String(params.query || '').trim().toLowerCase();
    const sort = params.sort || 'downloads';
    const pageSize = Math.min(120, Math.max(12, Number(params.pageSize) || 60));
    const page = Math.max(1, Number(params.page) || 1);

    const catCounts = new Map<string, number>();
    const filtered: CivitaiCatalogItem[] = [];

    for (const item of all) {
      if (!includeNsfw && item.isNsfw) continue;
      if (onlyCachedOnline && !item.cachedFromOnline) continue;

      if (mediaType === 'image' && item.mediaKind !== 'image' && item.mediaKind !== 'both') continue;
      if (mediaType === 'video' && item.mediaKind !== 'video' && item.mediaKind !== 'both') continue;

      if (family && family !== 'all') {
        if (family === 'Anima 2.9B') {
          if (item.versionGroup !== 'Anima 2.9B') continue;
        } else if (family === 'MiniMax H3 Image') {
          if (item.versionGroup !== 'MiniMax H3 Image') continue;
        } else if (family === 'MiniMax H3') {
          if (!item.families.includes('MiniMax H3') || item.versionGroup === 'MiniMax H3 Image') continue;
        } else if (!item.families.includes(family)) {
          continue;
        }
      }

      if (itemType && itemType !== 'all' && item.type !== itemType) continue;

      if (selectedCats.length > 0) {
        const hit =
          catMatchMode === 'or'
            ? selectedCats.some((c) => item.categories.includes(c))
            : selectedCats.every((c) => item.categories.includes(c));
        if (!hit) continue;
      }

      if (q) {
        const hay = `${item.id} ${item.name} ${item.zhName} ${item.author} ${item.baseModels.join(' ')} ${(
          item.triggerWords || []
        ).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      filtered.push(item);
      for (const c of item.categories) {
        catCounts.set(c, (catCounts.get(c) || 0) + 1);
      }
    }

    if (sort === 'likes') {
      filtered.sort((a, b) => b.likes - a.likes || b.downloads - a.downloads);
    } else if (sort === 'newest') {
      filtered.sort(
        (a, b) =>
          (b.cachedAt || b.date || '').localeCompare(a.cachedAt || a.date || '') ||
          b.id - a.id
      );
    } else if (sort === 'cached_first') {
      filtered.sort(
        (a, b) =>
          Number(Boolean(b.cachedFromOnline)) - Number(Boolean(a.cachedFromOnline)) ||
          b.downloads - a.downloads
      );
    } else {
      filtered.sort((a, b) => b.downloads - a.downloads || b.likes - a.likes);
    }

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * pageSize;
    const pageItems = filtered.slice(startIdx, startIdx + pageSize);

    const availableCategories = Array.from(catCounts.entries())
      .filter(([c]) => includeNsfw || c !== '成人内容')
      .sort((a, b) => b[1] - a[1])
      .map(([c]) => c);

    return {
      items: pageItems,
      total,
      page: safePage,
      totalPages,
      hasMore: safePage < totalPages,
      meta,
      availableCategories
    };
  }

  upsertOnlineHubCards(cards: HubModelCard[]): number {
    this.ensureBuiltinLoaded();
    this.ensureOnlineCacheLoaded();
    if (!Array.isArray(cards) || cards.length === 0) return 0;

    const today = new Date().toISOString().slice(0, 10);
    let updatedCount = 0;

    for (const card of cards) {
      if (card.source !== 'civitai_green' && card.source !== 'civitai_red') continue;
      const idMatch =
        String(card.id || '').match(/(\d+)$/) ||
        String(card.sourceUrl || '').match(/\/models\/(\d+)/);
      if (!idMatch) continue;
      const numId = Number(idMatch[1]);
      if (!Number.isFinite(numId) || numId <= 0) continue;

      const existing = this.onlineCacheById.get(numId) || this.builtinById.get(numId);
      const incomingBases = String(card.baseModel || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const baseModels =
        incomingBases.length > 0 ? incomingBases : existing?.baseModels || [];
      const versionGroup =
        existing?.versionGroup ||
        (/2\.9b/i.test(`${card.name} ${baseModels.join(' ')}`)
          ? 'Anima 2.9B'
          : /minimax\s*h3\s*image/i.test(baseModels.join(' '))
            ? 'MiniMax H3 Image'
            : /minimax\s*h3/i.test(baseModels.join(' '))
              ? 'MiniMax H3'
              : '');

      const families = Array.from(
        new Set([...(existing?.families || []), ...inferFamiliesFromBaseModel(baseModels)])
      );
      const triggerWords =
        card.triggerWords && card.triggerWords.length > 0
          ? card.triggerWords
          : existing?.triggerWords;
      const categories =
        existing?.categories && existing.categories.length > 0
          ? existing.categories
          : card.tags && card.tags.length > 0
            ? card.tags.slice(0, 6)
            : ['在线同步'];
      const preview = card.previewUrl || existing?.previewUrl || '';

      const mergedItem: CivitaiCatalogItem = {
        id: numId,
        name: card.name || existing?.name || 'Unnamed',
        zhName: existing?.zhName || '',
        type: existing?.type || mapCategoryToZhType(card.category),
        categories,
        versionGroup,
        families,
        mediaKind: existing?.mediaKind || inferMediaKindFromBase(families, versionGroup, baseModels),
        downloads: Math.max(Number(card.downloads) || 0, existing?.downloads || 0),
        likes: Math.max(Number(card.likes) || 0, existing?.likes || 0),
        author: card.author || existing?.author || 'Civitai Creator',
        sourceUrl: card.sourceUrl || existing?.sourceUrl || `https://civitai.com/models/${numId}`,
        previewUrl: preview,
        fullPreviewUrl: existing?.fullPreviewUrl || preview,
        isNsfw: Boolean(card.nsfw ?? existing?.isNsfw),
        isVideoPreview:
          existing?.isVideoPreview ?? /\.(mp4|webm)(\?|$)/i.test(preview),
        date: existing?.date || today,
        baseModels,
        triggerWords,
        cachedFromOnline: true,
        cachedAt: today
      };

      this.onlineCacheById.set(numId, mergedItem);
      updatedCount += 1;
    }

    if (updatedCount > 0) {
      this.lastOnlineSyncAt = today;
      this.mergedCache = null;
      this.metaCache = null;
      this.saveOnlineCache();
    }

    return updatedCount;
  }

  clearOnlineCatalogCache(): CivitaiCatalogMeta {
    this.onlineCacheById.clear();
    this.lastOnlineSyncAt = '';
    this.mergedCache = null;
    this.metaCache = null;
    const cachePath = getOnlineCachePath();
    if (fs.existsSync(cachePath)) {
      try {
        fs.unlinkSync(cachePath);
      } catch {
        // ignore unlink errors
      }
    }
    return this.getMeta();
  }
}

export const civitaiCatalogService = new CivitaiCatalogService();
