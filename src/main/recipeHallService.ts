import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ComfyConfig,
  CustomRecipe,
  OnlineRecipeHallEntry,
  OnlineRecipeHallResult
} from '../shared/types';
import { normalizeRepoSlug } from './appUpdater';
import type { ModelHubService } from './modelHubService';
import {
  listRecipeGroups,
  saveCustomRecipe,
  saveRecipePreviewBuffer
} from './recipeStore';

const CACHE_TTL_MS = 15 * 60 * 1000;

function getHallCachePath(): string {
  return path.join(app.getPath('userData'), 'recipe-hall-cache.json');
}

function readHallCache(repo: string): OnlineRecipeHallResult | null {
  const cachePath = getHallCachePath();
  if (!fs.existsSync(cachePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8')) as OnlineRecipeHallResult;
    if (parsed && parsed.repo === repo && Array.isArray(parsed.entries)) {
      return parsed;
    }
  } catch {
    // ignore malformed cache
  }
  return null;
}

function writeHallCache(result: OnlineRecipeHallResult): void {
  const cachePath = getHallCachePath();
  try {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify(result, null, 2), 'utf8');
  } catch {
    // ignore cache write failure
  }
}

function resolveRawHallAssetUrl(repo: string, rawUrl?: string): string | undefined {
  const s = String(rawUrl || '').trim();
  if (!s) return undefined;
  if (/^https?:\/\//i.test(s)) return s;
  const rel = s.replace(/^\/+/, '');
  return `https://raw.githubusercontent.com/${repo}/main/${rel}`;
}

function normalizeHallEntries(repo: string, rawPayload: unknown): OnlineRecipeHallEntry[] {
  let rawList: unknown[] = [];
  if (Array.isArray(rawPayload)) {
    rawList = rawPayload;
  } else if (rawPayload && typeof rawPayload === 'object') {
    const obj = rawPayload as Record<string, unknown>;
    if (Array.isArray(obj.entries)) rawList = obj.entries;
    else if (Array.isArray(obj.recipes)) rawList = obj.recipes;
  }

  const out: OnlineRecipeHallEntry[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const raw = rawList[i];
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const name = String(item.name || '').trim();
    const rawItems = Array.isArray(item.items) ? item.items : [];
    if (!name || rawItems.length === 0) continue;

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

    if (cleanItems.length === 0) continue;

    const previewUrl = resolveRawHallAssetUrl(
      repo,
      (item.previewUrl as string | undefined) || (item.previewImage as string | undefined)
    );

    out.push({
      id: String(item.id || `hall-${i + 1}`).trim(),
      name,
      targetFamily: item.targetFamily === 'moss' ? 'moss' : 'krea2',
      baseModel: item.baseModel ? String(item.baseModel).trim() : undefined,
      description: String(item.description || '').trim(),
      items: cleanItems,
      samplePrompt: item.samplePrompt ? String(item.samplePrompt) : undefined,
      group: item.group ? String(item.group).trim() : undefined,
      author: item.author ? String(item.author).trim() : undefined,
      tags: Array.isArray(item.tags)
        ? item.tags.map((t) => String(t).trim()).filter(Boolean)
        : undefined,
      previewUrl,
      previewImage: previewUrl,
      sourceUrl: item.sourceUrl ? String(item.sourceUrl).trim() : undefined,
      publishedAt: item.publishedAt ? String(item.publishedAt).trim() : undefined,
      workflowHint: item.workflowHint ? String(item.workflowHint).trim() : undefined
    });
  }
  return out;
}

export async function fetchOnlineRecipeHall(
  config: ComfyConfig,
  modelHubService: ModelHubService,
  repoOverride?: string,
  forceRefresh = false
): Promise<OnlineRecipeHallResult> {
  const repo = normalizeRepoSlug(
    repoOverride || config.recipeHallRepo || config.appUpdate?.repo
  );
  const directUrl = `https://raw.githubusercontent.com/${repo}/main/recipes/index.json`;
  const cached = readHallCache(repo);

  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { ...cached, fromCache: true };
  }

  const mirror = (config.modelHub?.githubMirrorPrefix || '').trim().replace(/\/+$/, '');
  const candidateUrls = mirror ? [`${mirror}/${directUrl}`, directUrl] : [directUrl];

  let lastError = '';
  for (const url of candidateUrls) {
    try {
      const res = await modelHubService.hubFetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'NekoWorkbench/1.1.0'
        },
        timeoutMs: 12000
      });
      if (res.status === 404) {
        return {
          ok: true,
          repo,
          sourceUrl: directUrl,
          entries: [],
          fetchedAt: Date.now(),
          notPublishedYet: true,
          message: `仓库 ${repo} 尚未发布 recipes/index.json`
        };
      }
      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
        continue;
      }
      const text = await res.text();
      const parsed = JSON.parse(text) as unknown;
      const entries = normalizeHallEntries(repo, parsed);
      const result: OnlineRecipeHallResult = {
        ok: true,
        repo,
        sourceUrl: directUrl,
        entries,
        fetchedAt: Date.now(),
        fromCache: false
      };
      writeHallCache(result);
      return result;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  if (cached) {
    return {
      ...cached,
      fromCache: true,
      message: `在线拉取失败（${lastError || '网络异常'}），已显示本地缓存`
    };
  }

  return {
    ok: false,
    repo,
    sourceUrl: directUrl,
    entries: [],
    fetchedAt: Date.now(),
    message: lastError || '连接社区方案大厅失败，请检查代理或 GitHub 加速配置'
  };
}

function guessExtFromContentType(contentType: string, fallbackUrl?: string): string {
  const lower = (contentType || '').toLowerCase();
  if (lower.includes('jpeg') || lower.includes('jpg')) return '.jpg';
  if (lower.includes('webp')) return '.webp';
  if (lower.includes('png')) return '.png';
  const m = /\.(png|jpg|jpeg|webp)(?:[?#]|$)/i.exec(fallbackUrl || '');
  if (m) return `.${m[1].toLowerCase()}`;
  return '.png';
}

export async function installHallRecipe(
  entry: OnlineRecipeHallEntry,
  targetGroup: string | undefined,
  modelHubService: ModelHubService
): Promise<{ recipes: CustomRecipe[]; groups: string[]; saved: CustomRecipe }> {
  const now = Date.now();
  const id = `hall-${entry.id || now}-${now.toString(36)}`;
  let previewImage: string | undefined;

  if (entry.previewUrl) {
    try {
      const img = await modelHubService.fetchHubImage(entry.previewUrl);
      if (img.status >= 200 && img.status < 300 && img.body.length > 0) {
        const ext = guessExtFromContentType(img.contentType, entry.previewUrl);
        previewImage = saveRecipePreviewBuffer(id, img.body, ext);
      }
    } catch {
      // Do not block installation when preview fetch fails
    }
  }

  const saved: CustomRecipe = {
    id,
    name: entry.name,
    targetFamily: entry.targetFamily,
    baseModel: entry.baseModel,
    description: entry.description,
    items: entry.items.map((it, idx) => ({
      index: idx + 1,
      lora: it.lora,
      strength: it.strength
    })),
    samplePrompt: entry.samplePrompt,
    group: String(targetGroup ?? entry.group ?? '').trim() || undefined,
    author: entry.author,
    tags: entry.tags,
    previewImage,
    createdAt: now,
    updatedAt: now
  };

  const recipes = saveCustomRecipe(saved);
  const groups = listRecipeGroups();
  return { recipes, groups, saved };
}
