import { app, clipboard, nativeImage, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  ComfyConfig,
  CommunityEntryKind,
  CustomRecipe,
  OnlineRecipeHallEntry,
  OnlineRecipeHallResult,
  PendingHallSubmission,
  RecipeHallSubmissionPayload,
  RecipeHallSubmitResult,
  UserPromptKind,
  WorkflowCategory
} from '../shared/types';
import { getCurrentAppVersion, normalizeRepoSlug } from './appUpdater';
import type { ModelHubService } from './modelHubService';
import {
  listRecipeGroups,
  saveCustomRecipe,
  saveRecipePreviewBuffer
} from './recipeStore';

const CACHE_TTL_MS = 3 * 60 * 1000;
const MAX_UPLOAD_PREVIEW_BYTES = 1.5 * 1024 * 1024;

async function purgeJsDelivrHallCache(
  modelHubService: ModelHubService,
  repo: string,
  relPath = 'recipes/index.json'
): Promise<void> {
  const cleanRel = relPath.replace(/^\/+/, '');
  try {
    await modelHubService.hubFetch(
      `https://purge.jsdelivr.net/gh/${repo}@main/${cleanRel}`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
        },
        timeoutMs: 6000
      }
    );
  } catch {
    // Best-effort CDN purge
  }
}

function getHallCachePath(): string {
  return path.join(app.getPath('userData'), 'recipe-hall-cache.json');
}

function getHallLikesPath(): string {
  return path.join(app.getPath('userData'), 'recipe-hall-likes.json');
}

function readLocalLikedIds(): Set<string> {
  const filePath = getHallLikesPath();
  if (!fs.existsSync(filePath)) return new Set();
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (Array.isArray(parsed)) {
      return new Set(parsed.map((v) => String(v || '').trim()).filter(Boolean));
    }
  } catch {
    // ignore malformed likes cache
  }
  return new Set();
}

function writeLocalLikedIds(ids: Set<string>): void {
  const filePath = getHallLikesPath();
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(Array.from(ids), null, 2), 'utf8');
  } catch {
    // ignore cache write failure
  }
}

function readHallCache(cacheKey: string): OnlineRecipeHallResult | null {
  const cachePath = getHallCachePath();
  if (!fs.existsSync(cachePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8')) as OnlineRecipeHallResult & {
      cacheKey?: string;
    };
    const keyMatches = parsed.cacheKey ? parsed.cacheKey === cacheKey : parsed.repo === cacheKey;
    if (parsed && keyMatches && Array.isArray(parsed.entries)) {
      return parsed;
    }
  } catch {
    // ignore malformed cache
  }
  return null;
}

function writeHallCache(cacheKey: string, result: OnlineRecipeHallResult): void {
  const cachePath = getHallCachePath();
  try {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify({ ...result, cacheKey }, null, 2), 'utf8');
  } catch {
    // ignore cache write failure
  }
}

function clearHallCache(): void {
  const cachePath = getHallCachePath();
  try {
    if (fs.existsSync(cachePath)) fs.unlinkSync(cachePath);
  } catch {
    // ignore cache delete failure
  }
}

function resolveRawHallAssetUrl(
  repoOrApi: string,
  rawUrl?: string,
  mode: 'github' | 'api' = 'github'
): string | undefined {
  const s = String(rawUrl || '').trim();
  if (!s) return undefined;
  if (/^https?:\/\//i.test(s)) return s;
  const rel = s.replace(/^\/+/, '');
  if (mode === 'api') {
    const base = repoOrApi.replace(/\/+$/, '');
    return `${base}/${rel}`;
  }
  return `https://raw.githubusercontent.com/${repoOrApi}/main/${rel}`;
}

const VALID_WORKFLOW_CATEGORIES = new Set<WorkflowCategory>([
  'txt2img',
  'img2img',
  'edit',
  'replace',
  'video',
  'moss'
]);

function normalizeWorkflowCategory(raw: unknown): WorkflowCategory | undefined {
  const s = String(raw || '').trim() as WorkflowCategory;
  return VALID_WORKFLOW_CATEGORIES.has(s) ? s : undefined;
}

function normalizeEntryKind(
  item: Record<string, unknown>,
  hasWorkflowSource: boolean
): CommunityEntryKind {
  if (item.entryKind === 'workflow' || hasWorkflowSource) return 'workflow';
  if (item.entryKind === 'prompt') return 'prompt';
  return 'recipe';
}

function normalizeHallEntries(
  repoOrApi: string,
  rawPayload: unknown,
  mode: 'github' | 'api' = 'github'
): OnlineRecipeHallEntry[] {
  let rawList: unknown[] = [];
  if (Array.isArray(rawPayload)) {
    rawList = rawPayload;
  } else if (rawPayload && typeof rawPayload === 'object') {
    const obj = rawPayload as Record<string, unknown>;
    if (Array.isArray(obj.entries)) rawList = obj.entries;
    else if (Array.isArray(obj.recipes)) rawList = obj.recipes;
  }

  const localLiked = readLocalLikedIds();
  const out: OnlineRecipeHallEntry[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const raw = rawList[i];
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const name = String(item.name || '').trim();
    if (!name) continue;

    const rawItems = Array.isArray(item.items) ? item.items : [];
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

    const workflowJson =
      item.workflowJson && typeof item.workflowJson === 'object' && !Array.isArray(item.workflowJson)
        ? (item.workflowJson as Record<string, unknown>)
        : undefined;
    const workflowUrl = resolveRawHallAssetUrl(
      repoOrApi,
      item.workflowUrl ? String(item.workflowUrl) : undefined,
      mode
    );
    const entryKind = normalizeEntryKind(item, Boolean(workflowUrl || workflowJson));
    const samplePrompt = item.samplePrompt
      ? String(item.samplePrompt)
      : item.prompt
        ? String(item.prompt)
        : undefined;

    if (entryKind === 'recipe' && cleanItems.length === 0) continue;
    if (entryKind === 'workflow' && !workflowUrl && !workflowJson) continue;
    if (entryKind === 'prompt' && (!samplePrompt || !samplePrompt.trim())) continue;

    const id = String(item.id || `hall-${i + 1}`).trim();
    const previewUrl = resolveRawHallAssetUrl(
      repoOrApi,
      (item.previewUrl as string | undefined) || (item.previewImage as string | undefined),
      mode
    );
    const rawLikes = Number(item.likes);
    const likes =
      Number.isFinite(rawLikes) && rawLikes >= 0
        ? rawLikes + (mode === 'github' && localLiked.has(id) ? 1 : 0)
        : mode === 'github' && localLiked.has(id)
          ? 1
          : 0;
    const rawDownloads = Number(item.downloads);
    const tags = Array.isArray(item.tags)
      ? item.tags.map((t) => String(t).trim()).filter(Boolean)
      : undefined;
    const nsfw =
      Boolean(item.nsfw) ||
      Boolean(tags?.some((t) => /^(nsfw|r18|r-18|18\+)$/i.test(t)));
    const requiredModels = Array.isArray(item.requiredModels)
      ? item.requiredModels.map((m) => String(m).trim()).filter(Boolean)
      : undefined;
    const nodeCount = Number(item.nodeCount);
    const promptKind: UserPromptKind | undefined =
      item.promptKind === 'preset' || item.promptKind === 'template'
        ? (item.promptKind as UserPromptKind)
        : entryKind === 'prompt'
          ? 'preset'
          : undefined;

    out.push({
      id,
      entryKind,
      name,
      targetFamily: item.targetFamily === 'moss' ? 'moss' : 'krea2',
      baseModel: item.baseModel ? String(item.baseModel).trim() : undefined,
      description: String(item.description || '').trim(),
      items: cleanItems,
      samplePrompt,
      group: item.group ? String(item.group).trim() : undefined,
      author: item.author ? String(item.author).trim() : undefined,
      tags,
      previewUrl,
      previewImage: previewUrl,
      sourceUrl: item.sourceUrl ? String(item.sourceUrl).trim() : undefined,
      publishedAt: item.publishedAt ? String(item.publishedAt).trim() : undefined,
      workflowHint: item.workflowHint ? String(item.workflowHint).trim() : undefined,
      workflowUrl,
      workflowJson,
      workflowCategory: normalizeWorkflowCategory(item.workflowCategory),
      requiredModels,
      nodeCount: Number.isFinite(nodeCount) && nodeCount > 0 ? nodeCount : undefined,
      promptKind,
      promptCategory: item.promptCategory ? String(item.promptCategory).trim() : undefined,
      negativePrompt: item.negativePrompt ? String(item.negativePrompt) : undefined,
      aspectRatio: item.aspectRatio ? String(item.aspectRatio).trim() : undefined,
      likes,
      downloads: Number.isFinite(rawDownloads) && rawDownloads >= 0 ? rawDownloads : undefined,
      nsfw
    });
  }
  return out;
}

export async function fetchOnlineRecipeHall(
  config: ComfyConfig,
  modelHubService: ModelHubService,
  repoOverride?: string,
  forceRefresh = false,
  apiUrlOverride?: string
): Promise<OnlineRecipeHallResult> {
  const apiUrl = String(
    apiUrlOverride !== undefined ? apiUrlOverride : config.recipeHallApiUrl || ''
  )
    .trim()
    .replace(/\/+$/, '');

  if (apiUrl) {
    const cacheKey = `api:${apiUrl}`;
    const cached = readHallCache(cacheKey);
    const endpoint = `${apiUrl}/api/recipes`;
    if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      return { ...cached, fromCache: true };
    }
    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
      };
      if (config.recipeHallToken) {
        headers.Authorization = `Bearer ${config.recipeHallToken}`;
      }
      const res = await modelHubService.hubFetch(endpoint, { headers, timeoutMs: 12000 });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const parsed = JSON.parse(await res.text()) as unknown;
      const entries = normalizeHallEntries(apiUrl, parsed, 'api');
      const result: OnlineRecipeHallResult = {
        ok: true,
        repo: apiUrl,
        sourceUrl: endpoint,
        entries,
        fetchedAt: Date.now(),
        fromCache: false,
        sourceMode: 'api',
        mirrorUsed: '自定义社区 API'
      };
      writeHallCache(cacheKey, result);
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (cached) {
        return {
          ...cached,
          fromCache: true,
          message: `自定义社区 API 拉取失败（${msg}），已显示本地缓存`
        };
      }
      return {
        ok: false,
        repo: apiUrl,
        sourceUrl: endpoint,
        entries: [],
        fetchedAt: Date.now(),
        sourceMode: 'api',
        message: `连接自定义社区 API 失败: ${msg}`
      };
    }
  }

  const repo = normalizeRepoSlug(
    repoOverride || config.recipeHallRepo || config.appUpdate?.repo
  );
  const directUrl = `https://raw.githubusercontent.com/${repo}/main/recipes/index.json`;
  const ghfastUrl = `https://ghfast.top/${directUrl}`;
  const ghProxyUrl = `https://gh-proxy.com/${directUrl}`;
  const fastlyJsdelivrUrl = `https://fastly.jsdelivr.net/gh/${repo}@main/recipes/index.json`;
  const jsdelivrUrl = `https://cdn.jsdelivr.net/gh/${repo}@main/recipes/index.json`;
  const cached = readHallCache(repo);
  const token = String(config.recipeHallToken || config.modelHub?.githubToken || '').trim();

  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { ...cached, fromCache: true };
  }

  if (forceRefresh && token) {
    try {
      const apiHeaders: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
      };
      const apiRes = await modelHubService.hubFetch(
        `https://api.github.com/repos/${repo}/contents/recipes/index.json`,
        { headers: apiHeaders, timeoutMs: 12000 }
      );
      if (apiRes.ok) {
        const contentsObj = JSON.parse(await apiRes.text()) as { content?: string };
        const decodedText = Buffer.from(
          String(contentsObj.content || '').replace(/\s+/g, ''),
          'base64'
        ).toString('utf8');
        const parsed = JSON.parse(decodedText) as unknown;
        const entries = normalizeHallEntries(repo, parsed, 'github');
        const result: OnlineRecipeHallResult = {
          ok: true,
          repo,
          sourceUrl: directUrl,
          entries,
          fetchedAt: Date.now(),
          fromCache: false,
          sourceMode: 'github',
          mirrorUsed: 'GitHub API 实时'
        };
        writeHallCache(repo, result);
        return result;
      }
    } catch {
      // Fall back to CDN / raw mirrors below
    }
  }

  const mirror = (config.modelHub?.githubMirrorPrefix || '').trim().replace(/\/+$/, '');
  const candidates: Array<{ url: string; label: string }> = [];
  const seenUrls = new Set<string>();
  const addCandidate = (url: string, label: string) => {
    if (!url || seenUrls.has(url)) return;
    seenUrls.add(url);
    candidates.push({ url, label });
  };

  if (mirror) addCandidate(`${mirror}/${directUrl}`, '自定义加速');
  addCandidate(ghfastUrl, 'ghfast');
  addCandidate(ghProxyUrl, 'gh-proxy');
  addCandidate(fastlyJsdelivrUrl, 'jsDelivr Fastly');
  addCandidate(jsdelivrUrl, 'jsDelivr CDN');
  addCandidate(directUrl, 'GitHub Raw');

  let lastError = '';
  let saw404Only = true;
  for (const cand of candidates) {
    try {
      const res = await modelHubService.hubFetch(cand.url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
        },
        timeoutMs: 6500
      });
      if (res.status === 404) {
        lastError = 'HTTP 404';
        continue;
      }
      saw404Only = false;
      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
        continue;
      }
      const parsed = JSON.parse(await res.text()) as unknown;
      const entries = normalizeHallEntries(repo, parsed, 'github');
      const result: OnlineRecipeHallResult = {
        ok: true,
        repo,
        sourceUrl: directUrl,
        entries,
        fetchedAt: Date.now(),
        fromCache: false,
        sourceMode: 'github',
        mirrorUsed: cand.label
      };
      writeHallCache(repo, result);
      return result;
    } catch (err) {
      saw404Only = false;
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  if (saw404Only) {
    return {
      ok: true,
      repo,
      sourceUrl: directUrl,
      entries: [],
      fetchedAt: Date.now(),
      notPublishedYet: true,
      sourceMode: 'github',
      message: `仓库 ${repo} 尚未发布 recipes/index.json`
    };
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
    sourceMode: 'github',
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

function buildPreviewCandidateUrls(rawUrl: string): string[] {
  const out: string[] = [];
  const rawGh = /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/i.exec(
    rawUrl
  );
  if (rawGh) {
    const [, owner, repo, branch, relPath] = rawGh;
    out.push(`https://ghfast.top/${rawUrl}`);
    out.push(`https://gh-proxy.com/${rawUrl}`);
    out.push(`https://fastly.jsdelivr.net/gh/${owner}/${repo}@${branch}/${relPath}`);
    out.push(`https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}/${relPath}`);
  }
  out.push(rawUrl);
  return Array.from(new Set(out));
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
    const urls = buildPreviewCandidateUrls(entry.previewUrl);
    for (const imgUrl of urls) {
      try {
        const img = await modelHubService.fetchHubImage(imgUrl);
        if (img.status >= 200 && img.status < 300 && img.body.length > 0) {
          const ext = guessExtFromContentType(img.contentType, imgUrl);
          previewImage = saveRecipePreviewBuffer(id, img.body, ext);
          break;
        }
      } catch {
        // try next fallback preview mirror
      }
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

function stripAbsolutePathPrefix(rawPath: string): string {
  const normalized = String(rawPath || '').replace(/\\/g, '/').trim();
  if (!normalized) return '';
  const winDrive = /^[A-Za-z]:\//.test(normalized);
  const uncPath = normalized.startsWith('//');
  const unixAbs = normalized.startsWith('/');
  if (!winDrive && !uncPath && !unixAbs) {
    return normalized.replace(/^\.\/+/, '');
  }
  const parts = normalized.split('/').filter(Boolean);
  return parts[parts.length - 1] || '';
}

function buildWorkflowCandidateUrls(
  rawUrl: string,
  githubMirrorPrefix?: string
): Array<{ url: string; label: string }> {
  const out: Array<{ url: string; label: string }> = [];
  const seen = new Set<string>();
  const add = (url: string, label: string) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    out.push({ url, label });
  };
  const mirror = String(githubMirrorPrefix || '').trim().replace(/\/+$/, '');
  const rawGh = /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/i.exec(
    rawUrl
  );
  if (rawGh) {
    const [, owner, repo, branch, relPath] = rawGh;
    if (mirror) add(`${mirror}/${rawUrl}`, '自定义加速');
    add(`https://ghfast.top/${rawUrl}`, 'ghfast');
    add(`https://gh-proxy.com/${rawUrl}`, 'gh-proxy');
    add(`https://fastly.jsdelivr.net/gh/${owner}/${repo}@${branch}/${relPath}`, 'jsDelivr Fastly');
    add(`https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}/${relPath}`, 'jsDelivr CDN');
  }
  add(rawUrl, '直连');
  return out;
}

export async function fetchHallWorkflowJson(
  config: ComfyConfig,
  modelHubService: ModelHubService,
  entry: OnlineRecipeHallEntry,
  repoOverride?: string,
  apiUrlOverride?: string
): Promise<{
  ok: boolean;
  rawWorkflow?: Record<string, unknown>;
  mirrorUsed?: string;
  message?: string;
}> {
  if (entry.workflowJson && typeof entry.workflowJson === 'object' && !Array.isArray(entry.workflowJson)) {
    return { ok: true, rawWorkflow: entry.workflowJson, mirrorUsed: '内嵌 JSON' };
  }

  const rawUrl = String(entry.workflowUrl || '').trim();
  if (!rawUrl) {
    return { ok: false, message: '该社区工作流未附带有效的 JSON 文件地址' };
  }

  const apiUrl = String(
    apiUrlOverride !== undefined ? apiUrlOverride : config.recipeHallApiUrl || ''
  )
    .trim()
    .replace(/\/+$/, '');
  const repo = normalizeRepoSlug(
    repoOverride || config.recipeHallRepo || config.appUpdate?.repo
  );
  const resolvedUrl = resolveRawHallAssetUrl(apiUrl || repo, rawUrl, apiUrl ? 'api' : 'github');
  if (!resolvedUrl) {
    return { ok: false, message: '无法解析工作流下载地址' };
  }

  const candidates = buildWorkflowCandidateUrls(resolvedUrl, config.modelHub?.githubMirrorPrefix);
  let lastError = '';
  for (const cand of candidates) {
    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
      };
      if (apiUrl && config.recipeHallToken) {
        headers.Authorization = `Bearer ${config.recipeHallToken}`;
      }
      const res = await modelHubService.hubFetch(cand.url, {
        headers,
        timeoutMs: 6500
      });
      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
        continue;
      }
      const parsed = JSON.parse(await res.text()) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        lastError = '返回内容不是有效 ComfyUI 工作流 JSON 对象';
        continue;
      }
      return {
        ok: true,
        rawWorkflow: parsed as Record<string, unknown>,
        mirrorUsed: cand.label
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    ok: false,
    message: lastError || '下载社区工作流失败，请检查代理或网络镜像'
  };
}

function sanitizeSubmissionPayload(payload: RecipeHallSubmissionPayload) {
  const now = Date.now();
  const entryKind: CommunityEntryKind =
    payload.entryKind === 'workflow' || payload.entryKind === 'prompt'
      ? payload.entryKind
      : 'recipe';
  const idPrefix =
    entryKind === 'workflow' ? 'wf' : entryKind === 'prompt' ? 'prompt' : 'community';
  const id = `${idPrefix}-${now.toString(36)}`;
  const cleanItems = (payload.items || [])
    .map((it, idx) => ({
      index: idx + 1,
      lora: stripAbsolutePathPrefix(it.lora),
      strength: Number.isFinite(Number(it.strength)) ? Number(it.strength) : 0.5
    }))
    .filter((it) => Boolean(it.lora));

  const tags = Array.from(
    new Set(
      [
        ...(payload.tags || []).map((t) => String(t || '').trim()).filter(Boolean),
        ...(payload.nsfw ? ['NSFW'] : [])
      ].filter(Boolean)
    )
  );

  const requiredModels = Array.isArray(payload.requiredModels)
    ? Array.from(
        new Set(
          payload.requiredModels.map((m) => stripAbsolutePathPrefix(m)).filter(Boolean)
        )
      )
    : undefined;

  const rawPreviewUrl = String(payload.previewUrl || '').trim();
  const cleanWorkflowJson =
    payload.workflowJson && typeof payload.workflowJson === 'object' && !Array.isArray(payload.workflowJson)
      ? payload.workflowJson
      : undefined;
  const nodeCount = Number(payload.nodeCount);

  return {
    id,
    entryKind,
    name: String(payload.name || '').trim() || '未命名社区分享',
    targetFamily: payload.targetFamily === 'moss' ? ('moss' as const) : ('krea2' as const),
    baseModel: payload.baseModel ? stripAbsolutePathPrefix(payload.baseModel) : undefined,
    description: String(payload.description || '').trim(),
    items: cleanItems,
    samplePrompt: payload.samplePrompt ? String(payload.samplePrompt).trim() : undefined,
    group:
      String(payload.group || '').trim() ||
      (entryKind === 'workflow'
        ? '工作流分享'
        : entryKind === 'prompt'
          ? String(payload.promptCategory || '').trim() || '提示词分享'
          : '社区投稿'),
    author: String(payload.author || '').trim() || '匿名猫友',
    tags: tags.length > 0 ? tags : undefined,
    previewUrl: /^https?:\/\//i.test(rawPreviewUrl) ? rawPreviewUrl : undefined,
    workflowHint: payload.workflowHint ? String(payload.workflowHint).trim() : undefined,
    workflowUrl: undefined as string | undefined,
    workflowJson: cleanWorkflowJson,
    workflowCategory: normalizeWorkflowCategory(payload.workflowCategory),
    requiredModels: requiredModels && requiredModels.length > 0 ? requiredModels : undefined,
    nodeCount: Number.isFinite(nodeCount) && nodeCount > 0 ? nodeCount : undefined,
    promptKind:
      entryKind === 'prompt'
        ? payload.promptKind === 'template'
          ? ('template' as const)
          : ('preset' as const)
        : undefined,
    promptCategory: payload.promptCategory ? String(payload.promptCategory).trim() : undefined,
    negativePrompt: payload.negativePrompt ? String(payload.negativePrompt).trim() : undefined,
    aspectRatio: payload.aspectRatio ? String(payload.aspectRatio).trim() : undefined,
    nsfw: Boolean(payload.nsfw),
    publishedAt: new Date(now).toISOString().slice(0, 10)
  };
}

function preparePreviewImageBuffer(filePath?: string): {
  buffer?: Buffer;
  ext?: string;
  mime?: string;
  error?: string;
} {
  const p = String(filePath || '').trim();
  if (!p || !fs.existsSync(p)) return {};
  try {
    const ext = path.extname(p).toLowerCase();
    const st = fs.statSync(p);
    if (ext === '.webp' && st.size <= 500 * 1024) {
      return {
        buffer: fs.readFileSync(p),
        ext: '.webp',
        mime: 'image/webp'
      };
    }

    const img = nativeImage.createFromPath(p);
    if (!img.isEmpty()) {
      const sz = img.getSize();
      const resized =
        sz.width > 1280 || sz.height > 1280
          ? sz.width >= sz.height
            ? img.resize({ width: 1280, quality: 'good' })
            : img.resize({ height: 1280, quality: 'good' })
          : img;
      const jpg = resized.toJPEG(86);
      if (jpg.length > 0 && jpg.length <= MAX_UPLOAD_PREVIEW_BYTES) {
        return { buffer: jpg, ext: '.jpg', mime: 'image/jpeg' };
      }
      const jpgCompact = resized.toJPEG(72);
      if (jpgCompact.length > 0 && jpgCompact.length <= MAX_UPLOAD_PREVIEW_BYTES) {
        return { buffer: jpgCompact, ext: '.jpg', mime: 'image/jpeg' };
      }
    }

    if (st.size <= 2 * 1024 * 1024) {
      const mime =
        ext === '.jpg' || ext === '.jpeg'
          ? 'image/jpeg'
          : ext === '.webp'
            ? 'image/webp'
            : 'image/png';
      return {
        buffer: fs.readFileSync(p),
        ext: ext || '.png',
        mime
      };
    }
    return {
      error: `展示图体积过大（${(st.size / 1048576).toFixed(2)} MiB）或格式不受支持`
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

async function uploadGitHubPreviewImage(
  modelHubService: ModelHubService,
  repo: string,
  ghHeaders: Record<string, string>,
  recipeId: string,
  buffer: Buffer,
  ext: string
): Promise<{ relPath?: string; error?: string }> {
  const safeId =
    recipeId
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 56) || 'recipe';
  const ver = Date.now().toString(36).slice(-5);
  const relPath = `recipes/previews/${safeId}-${ver}${ext}`;
  let existingSha = '';
  try {
    const checkRes = await modelHubService.hubFetch(
      `https://api.github.com/repos/${repo}/contents/${relPath}`,
      { headers: ghHeaders, timeoutMs: 10000 }
    );
    if (checkRes.ok) {
      const info = JSON.parse(await checkRes.text()) as { sha?: string };
      existingSha = String(info.sha || '');
    }
  } catch {
    // 404 or transient check error treated as new file
  }

  const putBody: Record<string, unknown> = {
    message: `recipes: update preview for ${safeId}`,
    content: buffer.toString('base64')
  };
  if (existingSha) putBody.sha = existingSha;

  const putRes = await modelHubService.hubFetch(
    `https://api.github.com/repos/${repo}/contents/${relPath}`,
    {
      method: 'PUT',
      headers: ghHeaders,
      body: JSON.stringify(putBody),
      timeoutMs: 18000
    }
  );
  if (!putRes.ok) {
    return { error: `上传展示图失败: HTTP ${putRes.status}` };
  }
  await purgeJsDelivrHallCache(modelHubService, repo, relPath);
  return { relPath };
}

async function deleteGitHubRepoFileIfExists(
  modelHubService: ModelHubService,
  repo: string,
  ghHeaders: Record<string, string>,
  relPath: string,
  commitMessage: string
): Promise<void> {
  const cleanRel = String(relPath || '').replace(/^\/+/, '').trim();
  if (!cleanRel || /^https?:\/\//i.test(cleanRel)) return;
  try {
    const getRes = await modelHubService.hubFetch(
      `https://api.github.com/repos/${repo}/contents/${cleanRel}`,
      { headers: ghHeaders, timeoutMs: 8000 }
    );
    if (!getRes.ok) return;
    const info = JSON.parse(await getRes.text()) as { sha?: string };
    const sha = String(info.sha || '');
    if (!sha) return;
    await modelHubService.hubFetch(
      `https://api.github.com/repos/${repo}/contents/${cleanRel}`,
      {
        method: 'DELETE',
        headers: ghHeaders,
        body: JSON.stringify({ message: commitMessage, sha }),
        timeoutMs: 8000
      }
    );
  } catch {
    // Best-effort old file cleanup
  }
}

async function uploadGitHubWorkflowJson(
  modelHubService: ModelHubService,
  repo: string,
  ghHeaders: Record<string, string>,
  entryId: string,
  workflowObj: Record<string, unknown>
): Promise<{ relPath?: string; error?: string }> {
  const safeId =
    entryId
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 56) || 'workflow';
  const relPath = `recipes/workflows/${safeId}.json`;
  const jsonText = `${JSON.stringify(workflowObj, null, 2)}\n`;
  let existingSha = '';
  try {
    const checkRes = await modelHubService.hubFetch(
      `https://api.github.com/repos/${repo}/contents/${relPath}`,
      { headers: ghHeaders, timeoutMs: 10000 }
    );
    if (checkRes.ok) {
      const info = JSON.parse(await checkRes.text()) as { sha?: string };
      existingSha = String(info.sha || '');
    }
  } catch {
    // treat 404 or transient lookup failure as new file
  }

  const putBody: Record<string, unknown> = {
    message: `recipes: upload workflow ${safeId}`,
    content: Buffer.from(jsonText, 'utf8').toString('base64')
  };
  if (existingSha) putBody.sha = existingSha;

  const putRes = await modelHubService.hubFetch(
    `https://api.github.com/repos/${repo}/contents/${relPath}`,
    {
      method: 'PUT',
      headers: ghHeaders,
      body: JSON.stringify(putBody),
      timeoutMs: 20000
    }
  );
  if (!putRes.ok) {
    return { error: `上传工作流文件失败: HTTP ${putRes.status}` };
  }
  await purgeJsDelivrHallCache(modelHubService, repo, relPath);
  return { relPath };
}

function saveLocalWorkflowSubmissionFile(
  entryName: string,
  workflowObj: Record<string, unknown>
): string {
  const safeName =
    String(entryName || 'workflow')
      .replace(/[<>:"/\\|?*]+/g, '_')
      .trim()
      .slice(0, 48) || 'community_workflow';
  const baseDir = fs.existsSync(app.getPath('downloads'))
    ? app.getPath('downloads')
    : os.tmpdir();
  const outPath = path.join(baseDir, `${safeName}_community_workflow.json`);
  fs.writeFileSync(outPath, `${JSON.stringify(workflowObj, null, 2)}\n`, 'utf8');
  return outPath;
}

export async function submitHallRecipe(
  config: ComfyConfig,
  modelHubService: ModelHubService,
  payload: RecipeHallSubmissionPayload,
  repoOverride?: string,
  apiUrlOverride?: string
): Promise<RecipeHallSubmitResult> {
  const sanitized = sanitizeSubmissionPayload(payload);
  if (sanitized.entryKind === 'recipe' && sanitized.items.length === 0) {
    return {
      ok: false,
      mode: 'github-issue-browser',
      message: '配方方案至少需要包含 1 支有效 LoRA 才能投稿'
    };
  }
  if (sanitized.entryKind === 'workflow' && !sanitized.workflowJson) {
    return {
      ok: false,
      mode: 'github-issue-browser',
      message: '请先载入或选择一个有效的 ComfyUI 工作流 (.json) 再分享'
    };
  }
  if (sanitized.entryKind === 'prompt' && !sanitized.samplePrompt) {
    return {
      ok: false,
      mode: 'github-issue-browser',
      message: '请填写正向提示词或风格预设内容再分享'
    };
  }

  const apiUrl = String(
    apiUrlOverride !== undefined ? apiUrlOverride : config.recipeHallApiUrl || ''
  )
    .trim()
    .replace(/\/+$/, '');

  // Mode 1: Custom Community API (direct upload, no GitHub account required)
  if (apiUrl) {
    const prepared = preparePreviewImageBuffer(payload.previewImagePath);
    const previewDataUrl = prepared.buffer
      ? `data:${prepared.mime};base64,${prepared.buffer.toString('base64')}`
      : undefined;
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
      };
      if (config.recipeHallToken) {
        headers.Authorization = `Bearer ${config.recipeHallToken}`;
      }
      const res = await modelHubService.hubFetch(`${apiUrl}/api/recipes`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...sanitized,
          previewDataUrl
        }),
        timeoutMs: 25000
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        return {
          ok: false,
          mode: 'api',
          message: `投稿失败 HTTP ${res.status}${text ? `: ${text.slice(0, 140)}` : ''}`
        };
      }
      clearHallCache();
      let entryId = sanitized.id;
      try {
        const body = JSON.parse(await res.text()) as { id?: string; message?: string };
        if (body.id) entryId = body.id;
      } catch {
        // ignore non-json response body
      }
      return {
        ok: true,
        mode: 'api',
        entryId,
        message: prepared.error
          ? `分享内容已直传至社区大厅（${prepared.error}）`
          : '已成功发布到社区大厅，刷新即可看到！'
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'api',
        message: `连接社区 API 投稿失败: ${err instanceof Error ? err.message : String(err)}`
      };
    }
  }

  // Mode 2 & 3: GitHub Issue submission (via Token API or zero-config browser prefill)
  const repo = normalizeRepoSlug(
    repoOverride || config.recipeHallRepo || config.appUpdate?.repo
  );
  const token = String(config.recipeHallToken || config.modelHub?.githubToken || '').trim();
  let embeddedPreviewUrl = sanitized.previewUrl || '';

  if (token) {
    try {
      const perm = await checkGitHubRepoPermissions(modelHubService, repo, token);
      if (perm.canDirectPublish) {
        const ghHeaders: Record<string, string> = {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
        };
        if (payload.previewImagePath) {
          const prepared = preparePreviewImageBuffer(payload.previewImagePath);
          if (prepared.buffer && prepared.ext) {
            const uploaded = await uploadGitHubPreviewImage(
              modelHubService,
              repo,
              ghHeaders,
              sanitized.id,
              prepared.buffer,
              prepared.ext
            );
            if (uploaded.relPath) {
              sanitized.previewUrl = uploaded.relPath;
              embeddedPreviewUrl = `https://raw.githubusercontent.com/${repo}/main/${uploaded.relPath}`;
            }
          }
        }
        if (sanitized.entryKind === 'workflow' && sanitized.workflowJson) {
          const uploadedWf = await uploadGitHubWorkflowJson(
            modelHubService,
            repo,
            ghHeaders,
            sanitized.id,
            sanitized.workflowJson
          );
          if (uploadedWf.relPath) {
            sanitized.workflowUrl = uploadedWf.relPath;
            sanitized.workflowJson = undefined;
          }
        }
      }
    } catch {
      // Ignore direct asset upload failure on submission
    }
  }

  const issuePrefix =
    sanitized.entryKind === 'workflow'
      ? '[Workflow Submission]'
      : sanitized.entryKind === 'prompt'
        ? '[Prompt Submission]'
        : '[Recipe Submission]';
  const kindLabel =
    sanitized.entryKind === 'workflow'
      ? '工作流 (.json)'
      : sanitized.entryKind === 'prompt'
        ? '提示词 / 风格预设'
        : 'LoRA 配方方案';

  const issuePayloadObj: Record<string, unknown> = { ...sanitized };
  if (sanitized.entryKind !== 'workflow' || !issuePayloadObj.workflowJson) {
    delete issuePayloadObj.workflowJson;
  }
  const fullJsonText = JSON.stringify(issuePayloadObj, null, 2);

  const buildIssueBodyText = (jsonStr: string, extraWorkflowHint = '') =>
    [
      '<!-- neko-recipe-submission-v1 -->',
      `> 类型：\`${kindLabel}\` | 作者：\`${sanitized.author}\` | 系列：\`${sanitized.targetFamily.toUpperCase()}\` | 分组：\`${sanitized.group}\`${sanitized.nsfw ? ' | 标记：`NSFW / R18`' : ''}`,
      '',
      '### 展示图（GitHub Issue 页面投稿请直接把本地图片拖到此处或 Ctrl+V 粘贴，无需手动改链接）',
      embeddedPreviewUrl ? `![${sanitized.name}](${embeddedPreviewUrl})` : '',
      extraWorkflowHint,
      '',
      '### 脱敏社区分享 JSON（工作台自动生成，请勿修改代码块结构）',
      '```json',
      jsonStr,
      '```'
    ]
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n');

  const issueBody = buildIssueBodyText(fullJsonText);

  if (token) {
    try {
      const res = await modelHubService.hubFetch(
        `https://api.github.com/repos/${repo}/issues`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
          },
          body: JSON.stringify({
            title: `${issuePrefix} ${sanitized.name}`,
            body: issueBody,
            labels: ['recipe-submission']
          }),
          timeoutMs: 18000
        }
      );
      if (res.ok) {
        const data = JSON.parse(await res.text()) as { html_url?: string };
        return {
          ok: true,
          mode: 'github-issue-api',
          issueUrl: data.html_url,
          entryId: sanitized.id,
          message: '已通过 GitHub API 创建社区投稿 Issue，仓库审核入库后即可在「社区」看到！'
        };
      }
    } catch {
      // Fallback to browser prefill below
    }
  }

  // Browser prefill with safe URL length limit (~5200 encoded chars)
  let savedWorkflowPath = '';
  let urlBody = issueBody;
  let bodyTruncated = false;

  if (sanitized.entryKind === 'workflow' && sanitized.workflowJson) {
    const metaOnlyObj = { ...issuePayloadObj };
    delete metaOnlyObj.workflowJson;
    const candidateWithFullWf = buildIssueBodyText(fullJsonText);
    if (encodeURIComponent(candidateWithFullWf).length > 5200) {
      savedWorkflowPath = saveLocalWorkflowSubmissionFile(sanitized.name, sanitized.workflowJson);
      urlBody = buildIssueBodyText(
        JSON.stringify(metaOnlyObj, null, 2),
        '\n### 工作流文件（请把工作台刚刚导出到下载目录的 `_community_workflow.json` 直接拖到此处附件区）'
      );
      bodyTruncated = true;
    }
  } else if (encodeURIComponent(urlBody).length > 5200 && sanitized.samplePrompt) {
    bodyTruncated = true;
    const trimmedObj = {
      ...issuePayloadObj,
      samplePrompt: `${sanitized.samplePrompt.slice(0, 180)}...(truncated in URL, full JSON copied to clipboard)`
    };
    urlBody = buildIssueBodyText(JSON.stringify(trimmedObj, null, 2));
  }

  let copiedImage = false;
  if (
    !bodyTruncated &&
    !embeddedPreviewUrl &&
    payload.previewImagePath &&
    fs.existsSync(payload.previewImagePath)
  ) {
    try {
      const localImg = nativeImage.createFromPath(payload.previewImagePath);
      if (!localImg.isEmpty()) {
        clipboard.writeImage(localImg);
        copiedImage = true;
      }
    } catch {
      copiedImage = false;
    }
  }
  if (!copiedImage && !savedWorkflowPath) {
    clipboard.writeText(fullJsonText);
  }

  const issueUrl =
    `https://github.com/${repo}/issues/new?` +
    `title=${encodeURIComponent(`${issuePrefix} ${sanitized.name}`)}` +
    `&labels=${encodeURIComponent('recipe-submission')}` +
    `&body=${encodeURIComponent(urlBody)}`;

  await shell.openExternal(issueUrl);
  if (savedWorkflowPath) {
    shell.showItemInFolder(savedWorkflowPath);
    return {
      ok: true,
      mode: 'github-issue-browser',
      issueUrl,
      entryId: sanitized.id,
      message: `已打开 GitHub 投稿页并自动导出脱敏工作流到：${savedWorkflowPath}（拖入 Issue 编辑框附件区后点 Submit 即可）`
    };
  }
  return {
    ok: true,
    mode: 'github-issue-browser',
    issueUrl,
    entryId: sanitized.id,
    message: copiedImage
      ? '已打开 GitHub 投稿页并把所选展示图复制到剪贴板：在正文「展示图」下方按 Ctrl+V 粘贴图片后点 Submit 即可！'
      : '已打开 GitHub 投稿页面并复制完整脱敏 JSON，拖入一张成片截图后点 Submit 即可！'
  };
}

export async function likeHallRecipe(
  config: ComfyConfig,
  modelHubService: ModelHubService,
  entryId: string,
  apiUrlOverride?: string
): Promise<{ ok: boolean; liked: boolean; likes?: number; message?: string }> {
  const cleanId = String(entryId || '').trim();
  if (!cleanId) return { ok: false, liked: false, message: '无效方案 ID' };

  const apiUrl = String(
    apiUrlOverride !== undefined ? apiUrlOverride : config.recipeHallApiUrl || ''
  )
    .trim()
    .replace(/\/+$/, '');

  if (apiUrl) {
    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
      };
      if (config.recipeHallToken) {
        headers.Authorization = `Bearer ${config.recipeHallToken}`;
      }
      const res = await modelHubService.hubFetch(
        `${apiUrl}/api/recipes/${encodeURIComponent(cleanId)}/like`,
        { method: 'POST', headers, timeoutMs: 8000 }
      );
      if (!res.ok) return { ok: false, liked: false, message: `HTTP ${res.status}` };
      const body = JSON.parse(await res.text()) as { likes?: number };
      clearHallCache();
      return { ok: true, liked: true, likes: body.likes };
    } catch (err) {
      return {
        ok: false,
        liked: false,
        message: err instanceof Error ? err.message : String(err)
      };
    }
  }

  const liked = readLocalLikedIds();
  const nextLiked = !liked.has(cleanId);
  if (nextLiked) liked.add(cleanId);
  else liked.delete(cleanId);
  writeLocalLikedIds(liked);
  return { ok: true, liked: nextLiked };
}

function parseIssueRecipeEntry(
  issueBody: string,
  issueUrl: string,
  issueAuthor: string,
  issueCreatedAt: string,
  fallbackId: string
): { entry: OnlineRecipeHallEntry | null; parseError?: string } {
  const blocks = [...issueBody.matchAll(/```json\s*([\s\S]*?)\s*```/gi)];
  const wfLinkMatch =
    /\[[^\]]*\.json[^\]]*\]\((https?:\/\/[^\s)]+)\)/i.exec(issueBody) ||
    /(https:\/\/github\.com\/user-attachments\/files\/[^\s)]+\.json)/i.exec(issueBody);
  let lastValidationError: string | undefined;

  for (const m of blocks) {
    try {
      const raw = JSON.parse(m[1]) as Record<string, unknown>;
      if (!raw || typeof raw !== 'object') continue;
      const rawItems = Array.isArray(raw.items) ? raw.items : [];
      const items = rawItems
        .map((it, idx) => {
          if (!it || typeof it !== 'object') return null;
          const obj = it as Record<string, unknown>;
          const lora = stripAbsolutePathPrefix(String(obj.lora || ''));
          if (!lora) return null;
          const strength = Number(obj.strength);
          return {
            index: Number.isFinite(Number(obj.index)) ? Number(obj.index) : idx + 1,
            lora,
            strength: Number.isFinite(strength) ? strength : 0.5
          };
        })
        .filter((x): x is { index: number; lora: string; strength: number } => Boolean(x));

      const workflowJson =
        raw.workflowJson && typeof raw.workflowJson === 'object' && !Array.isArray(raw.workflowJson)
          ? (raw.workflowJson as Record<string, unknown>)
          : undefined;
      const workflowUrl =
        (raw.workflowUrl ? String(raw.workflowUrl).trim() : undefined) ||
        (wfLinkMatch ? wfLinkMatch[1] : undefined);
      const entryKind = normalizeEntryKind(raw, Boolean(workflowUrl || workflowJson));
      const samplePrompt = raw.samplePrompt
        ? String(raw.samplePrompt).trim()
        : raw.prompt
          ? String(raw.prompt).trim()
          : undefined;

      if (entryKind === 'recipe' && items.length === 0) {
        lastValidationError = '配方投稿 JSON 中缺少有效的 LoRA items 列表';
        continue;
      }
      if (entryKind === 'workflow' && !workflowUrl && !workflowJson) {
        lastValidationError = '工作流投稿缺少 .json 附件链接或内嵌 workflowJson';
        continue;
      }
      if (entryKind === 'prompt' && !samplePrompt) {
        lastValidationError = '提示词投稿缺少有效的 samplePrompt 内容';
        continue;
      }

      const mdImg = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/i.exec(issueBody);
      const htmlImg = /<img[^>]+src=["'](https?:\/\/[^"']+)["']/i.exec(issueBody);
      const previewUrl =
        mdImg?.[1] ||
        htmlImg?.[1] ||
        (raw.previewUrl ? String(raw.previewUrl).trim() : undefined);

      const tags = Array.isArray(raw.tags)
        ? raw.tags.map((t) => String(t || '').trim()).filter(Boolean)
        : undefined;
      const requiredModels = Array.isArray(raw.requiredModels)
        ? raw.requiredModels.map((x) => stripAbsolutePathPrefix(String(x || ''))).filter(Boolean)
        : undefined;
      const nodeCount = Number(raw.nodeCount);

      return {
        entry: {
          id: String(raw.id || fallbackId).trim(),
          entryKind,
          name: String(raw.name || '未命名投稿').trim(),
          targetFamily: raw.targetFamily === 'moss' ? 'moss' : 'krea2',
          baseModel: raw.baseModel ? stripAbsolutePathPrefix(String(raw.baseModel)) : undefined,
          description: String(raw.description || '').trim(),
          items,
          samplePrompt,
          group: raw.group ? String(raw.group).trim() : '社区投稿',
          author: String(raw.author || issueAuthor || '社区猫友').trim(),
          tags,
          previewUrl,
          previewImage: previewUrl,
          sourceUrl: issueUrl || undefined,
          publishedAt: issueCreatedAt ? issueCreatedAt.slice(0, 10) : undefined,
          workflowHint: raw.workflowHint ? String(raw.workflowHint).trim() : undefined,
          workflowUrl,
          workflowJson,
          workflowCategory: normalizeWorkflowCategory(raw.workflowCategory),
          requiredModels: requiredModels && requiredModels.length > 0 ? requiredModels : undefined,
          nodeCount: Number.isFinite(nodeCount) && nodeCount > 0 ? nodeCount : undefined,
          promptKind:
            entryKind === 'prompt'
              ? raw.promptKind === 'template'
                ? 'template'
                : 'preset'
              : undefined,
          promptCategory: raw.promptCategory ? String(raw.promptCategory).trim() : undefined,
          negativePrompt: raw.negativePrompt ? String(raw.negativePrompt).trim() : undefined,
          aspectRatio: raw.aspectRatio ? String(raw.aspectRatio).trim() : undefined,
          nsfw: Boolean(raw.nsfw) || Boolean(tags?.some((t) => /^(nsfw|r18|r-18|18\+)$/i.test(t)))
        }
      };
    } catch {
      // try next code block
    }
  }
  return {
    entry: null,
    parseError: lastValidationError || '未找到有效的 ```json``` 社区分享代码块'
  };
}

async function checkGitHubRepoPermissions(
  modelHubService: ModelHubService,
  repo: string,
  token: string
): Promise<{ canModerate: boolean; canDirectPublish: boolean; roleHint: string }> {
  if (!token) {
    return {
      canModerate: false,
      canDirectPublish: false,
      roleHint: '未配置管理员 Token（仅只读预览；审核权限由 GitHub 服务器强制校验，其他用户无法操作）'
    };
  }
  try {
    const res = await modelHubService.hubFetch(`https://api.github.com/repos/${repo}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
      },
      timeoutMs: 10000
    });
    if (!res.ok) {
      return {
        canModerate: false,
        canDirectPublish: false,
        roleHint: `Token 权限校验失败（HTTP ${res.status}），当前仅只读预览`
      };
    }
    const data = JSON.parse(await res.text()) as {
      permissions?: { admin?: boolean; maintain?: boolean; push?: boolean; triage?: boolean };
    };
    const p = data.permissions || {};
    const canDirectPublish = Boolean(p.admin || p.maintain || p.push);
    const canModerate = Boolean(canDirectPublish || p.triage);
    if (canDirectPublish) {
      return {
        canModerate: true,
        canDirectPublish: true,
        roleHint: '已通过 GitHub 仓库管理员鉴权（支持一键直接入库/关闭）'
      };
    }
    if (canModerate) {
      return {
        canModerate: true,
        canDirectPublish: false,
        roleHint: '已通过协作者鉴权（可打标签审核，需仓库部署 Action 自动合并）'
      };
    }
    return {
      canModerate: false,
      canDirectPublish: false,
      roleHint: '当前 Token 无此仓库写入权限（仅只读预览，无法执行通过或拒绝）'
    };
  } catch {
    return {
      canModerate: false,
      canDirectPublish: false,
      roleHint: '无法连接 GitHub 校验 Token 权限（当前锁定为只读预览）'
    };
  }
}

function isRecipeSubmissionIssue(
  iss: Record<string, unknown>,
  parsedEntry: OnlineRecipeHallEntry | null
): boolean {
  if (iss.pull_request) return false;
  const labels = (Array.isArray(iss.labels) ? iss.labels : [])
    .map((lb) =>
      typeof lb === 'string'
        ? lb.trim().toLowerCase()
        : String((lb as Record<string, unknown>)?.name || '')
            .trim()
            .toLowerCase()
    )
    .filter(Boolean);
  if (labels.includes('approved')) return false;
  if (labels.includes('recipe-submission') || labels.includes('community-submission')) return true;
  if (/^\s*\[(?:Recipe|Workflow|Prompt) Submission\]/i.test(String(iss.title || ''))) return true;
  if (
    String(iss.body || '').includes('neko-recipe-submission-v1') ||
    String(iss.body || '').includes('neko-community-submission-v1')
  ) {
    return true;
  }
  return parsedEntry !== null;
}

export async function fetchPendingHallSubmissions(
  config: ComfyConfig,
  modelHubService: ModelHubService,
  repoOverride?: string,
  apiUrlOverride?: string,
  tokenOverride?: string
): Promise<{
  ok: boolean;
  items: PendingHallSubmission[];
  canModerate?: boolean;
  canDirectPublish?: boolean;
  viewerRoleHint?: string;
  message?: string;
}> {
  const apiUrl = String(
    apiUrlOverride !== undefined ? apiUrlOverride : config.recipeHallApiUrl || ''
  )
    .trim()
    .replace(/\/+$/, '');
  const token = String(
    tokenOverride !== undefined
      ? tokenOverride
      : config.recipeHallToken || config.modelHub?.githubToken || ''
  ).trim();

  if (apiUrl) {
    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await modelHubService.hubFetch(`${apiUrl}/api/admin/pending`, {
        headers,
        timeoutMs: 12000
      });
      if (!res.ok) {
        return {
          ok: false,
          items: [],
          canModerate: false,
          canDirectPublish: false,
          viewerRoleHint:
            res.status === 401 || res.status === 403
              ? '管理员 Token 无效或后端未配置 ADMIN_TOKEN'
              : undefined,
          message: `拉取待审核列表失败: HTTP ${res.status}`
        };
      }
      const parsed = JSON.parse(await res.text()) as { entries?: unknown[] };
      const normalized = normalizeHallEntries(apiUrl, parsed, 'api');
      return {
        ok: true,
        canModerate: true,
        canDirectPublish: true,
        viewerRoleHint: '管理员 Token 已通过自定义 API 验证',
        items: normalized.map((entry) => ({
          id: entry.id,
          title: entry.name,
          submittedBy: entry.author || '匿名猫友',
          createdAt: entry.publishedAt || '',
          sourceMode: 'api',
          entry
        }))
      };
    } catch (err) {
      return {
        ok: false,
        items: [],
        canModerate: false,
        message: err instanceof Error ? err.message : String(err)
      };
    }
  }

  const repo = normalizeRepoSlug(
    repoOverride || config.recipeHallRepo || config.appUpdate?.repo
  );
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const [res, perm] = await Promise.all([
      modelHubService.hubFetch(
        `https://api.github.com/repos/${repo}/issues?state=open&per_page=50`,
        { headers, timeoutMs: 12000 }
      ),
      checkGitHubRepoPermissions(modelHubService, repo, token)
    ]);
    if (!res.ok) {
      return {
        ok: false,
        items: [],
        canModerate: perm.canModerate,
        canDirectPublish: perm.canDirectPublish,
        viewerRoleHint: perm.roleHint,
        message: `GitHub 待审列表拉取失败: HTTP ${res.status}`
      };
    }
    const rawIssues = JSON.parse(await res.text()) as Array<Record<string, unknown>>;
    const items: PendingHallSubmission[] = [];
    for (const iss of Array.isArray(rawIssues) ? rawIssues : []) {
      if (iss.pull_request) continue;
      const num = Number(iss.number || 0);
      const userObj = (iss.user || {}) as Record<string, unknown>;
      const submittedBy = String(userObj.login || 'GitHub User');
      const createdAt = String(iss.created_at || '');
      const issueUrl = String(iss.html_url || '');
      const parsed = parseIssueRecipeEntry(
        String(iss.body || ''),
        issueUrl,
        submittedBy,
        createdAt,
        `issue-${num || Date.now()}`
      );
      if (!isRecipeSubmissionIssue(iss, parsed.entry)) continue;
      items.push({
        id: `issue-${num || iss.id || Date.now()}`,
        issueNumber: num || undefined,
        title: String(iss.title || `Issue #${num}`),
        issueUrl,
        submittedBy,
        createdAt: createdAt.slice(0, 10),
        sourceMode: 'github',
        entry: parsed.entry,
        parseError: parsed.parseError
      });
    }
    return {
      ok: true,
      items,
      canModerate: perm.canModerate,
      canDirectPublish: perm.canDirectPublish,
      viewerRoleHint: perm.roleHint
    };
  } catch (err) {
    return {
      ok: false,
      items: [],
      canModerate: false,
      message: err instanceof Error ? err.message : String(err)
    };
  }
}

export async function approveHallSubmission(
  config: ComfyConfig,
  modelHubService: ModelHubService,
  target: { id: string; issueNumber?: number; sourceMode: 'github' | 'api' },
  repoOverride?: string,
  apiUrlOverride?: string,
  tokenOverride?: string
): Promise<{ ok: boolean; directPublished?: boolean; message: string }> {
  const apiUrl = String(
    apiUrlOverride !== undefined ? apiUrlOverride : config.recipeHallApiUrl || ''
  )
    .trim()
    .replace(/\/+$/, '');
  const token = String(
    tokenOverride !== undefined
      ? tokenOverride
      : config.recipeHallToken || config.modelHub?.githubToken || ''
  ).trim();

  if (target.sourceMode === 'api' && apiUrl) {
    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await modelHubService.hubFetch(
        `${apiUrl}/api/admin/recipes/${encodeURIComponent(target.id)}/approve`,
        { method: 'POST', headers, timeoutMs: 12000 }
      );
      if (!res.ok) return { ok: false, message: `审核通过失败: HTTP ${res.status}` };
      clearHallCache();
      return { ok: true, directPublished: true, message: '已审核通过并发布到社区大厅！' };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  if (!target.issueNumber) {
    return { ok: false, message: '缺少 GitHub Issue 编号，无法执行审核' };
  }
  if (!token) {
    return {
      ok: false,
      message: '请先在上方「鉴权 Token」填入有仓库写入权限的 GitHub PAT，才能在本地一键通过审核！'
    };
  }

  const repo = normalizeRepoSlug(
    repoOverride || config.recipeHallRepo || config.appUpdate?.repo
  );
  const ghHeaders: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
  };

  try {
    const perm = await checkGitHubRepoPermissions(modelHubService, repo, token);
    if (!perm.canModerate) {
      return {
        ok: false,
        message: '权限不足：当前 GitHub Token 无仓库维护/写入权限，无法审核通过。'
      };
    }

    let workflowExists = false;
    try {
      const wfRes = await modelHubService.hubFetch(
        `https://api.github.com/repos/${repo}/contents/.github/workflows/recipe-hall-publish.yml`,
        { headers: ghHeaders, timeoutMs: 10000 }
      );
      workflowExists = wfRes.ok;
    } catch {
      workflowExists = false;
    }

    if (workflowExists) {
      const res = await modelHubService.hubFetch(
        `https://api.github.com/repos/${repo}/issues/${target.issueNumber}/labels`,
        {
          method: 'POST',
          headers: ghHeaders,
          body: JSON.stringify({ labels: ['approved'] }),
          timeoutMs: 12000
        }
      );
      if (!res.ok) {
        return { ok: false, message: `添加 approved 标签失败: HTTP ${res.status}` };
      }
      clearHallCache();
      return {
        ok: true,
        directPublished: false,
        message: `已为 Issue #${target.issueNumber} 打上 approved 标签，GitHub Action 将在数十秒内自动合并入库！`
      };
    }

    if (!perm.canDirectPublish) {
      return {
        ok: false,
        message:
          '当前仓库尚未部署自动入库 Action，且此 Token 仅具 Triage 权限无法直接写入 recipes/index.json。'
      };
    }

    const issueRes = await modelHubService.hubFetch(
      `https://api.github.com/repos/${repo}/issues/${target.issueNumber}`,
      { headers: ghHeaders, timeoutMs: 12000 }
    );
    if (!issueRes.ok) {
      return { ok: false, message: `读取 Issue #${target.issueNumber} 失败: HTTP ${issueRes.status}` };
    }
    const issData = JSON.parse(await issueRes.text()) as Record<string, unknown>;
    const issUser = (issData.user || {}) as Record<string, unknown>;
    const parsed = parseIssueRecipeEntry(
      String(issData.body || ''),
      String(issData.html_url || ''),
      String(issUser.login || '社区猫友'),
      String(issData.created_at || ''),
      `issue-${target.issueNumber}`
    );
    if (!parsed.entry) {
      return { ok: false, message: parsed.parseError || '无法解析投稿 JSON' };
    }

    const rawEntry = parsed.entry;
    const cleanIdBase = String(rawEntry.id || `issue-${target.issueNumber}`)
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
    const recipeId = cleanIdBase || `issue-${target.issueNumber}`;
    const publishedAt = new Date().toISOString().slice(0, 10);

    let finalPreviewUrl = rawEntry.previewUrl;
    if (finalPreviewUrl && /^https?:\/\//i.test(finalPreviewUrl)) {
      try {
        const fetchedImg = await modelHubService.fetchHubImage(finalPreviewUrl);
        if (
          fetchedImg.status >= 200 &&
          fetchedImg.status < 300 &&
          fetchedImg.body.length > 0 &&
          fetchedImg.body.length <= 8 * 1024 * 1024
        ) {
          let finalBuf = fetchedImg.body;
          let finalExt = guessExtFromContentType(fetchedImg.contentType, finalPreviewUrl);
          const decodedImg = nativeImage.createFromBuffer(fetchedImg.body);
          if (!decodedImg.isEmpty()) {
            const sz = decodedImg.getSize();
            const resized =
              sz.width > 1280 || sz.height > 1280
                ? sz.width >= sz.height
                  ? decodedImg.resize({ width: 1280, quality: 'good' })
                  : decodedImg.resize({ height: 1280, quality: 'good' })
                : decodedImg;
            const jpg = resized.toJPEG(86);
            if (jpg.length > 0 && jpg.length <= MAX_UPLOAD_PREVIEW_BYTES) {
              finalBuf = jpg;
              finalExt = '.jpg';
            }
          }
          const uploaded = await uploadGitHubPreviewImage(
            modelHubService,
            repo,
            ghHeaders,
            recipeId,
            finalBuf,
            finalExt
          );
          if (uploaded.relPath) {
            finalPreviewUrl = uploaded.relPath;
          }
        }
      } catch {
        // Keep original previewUrl on mirror failure
      }
    }

    let finalWorkflowUrl = rawEntry.workflowUrl;
    if (rawEntry.entryKind === 'workflow') {
      let workflowObj = rawEntry.workflowJson;
      if (!workflowObj && finalWorkflowUrl && /^https?:\/\//i.test(finalWorkflowUrl)) {
        try {
          const wfRes = await modelHubService.hubFetch(finalWorkflowUrl, {
            headers: {
              Accept: 'application/json',
              'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
            },
            timeoutMs: 15000
          });
          if (wfRes.ok) {
            const parsedWf = JSON.parse(await wfRes.text()) as unknown;
            if (parsedWf && typeof parsedWf === 'object' && !Array.isArray(parsedWf)) {
              workflowObj = parsedWf as Record<string, unknown>;
            }
          }
        } catch {
          // keep external workflowUrl if fetch fails
        }
      }
      if (workflowObj) {
        const uploadedWf = await uploadGitHubWorkflowJson(
          modelHubService,
          repo,
          ghHeaders,
          recipeId,
          workflowObj
        );
        if (uploadedWf.relPath) {
          finalWorkflowUrl = uploadedWf.relPath;
        }
      }
    }

    const cleanEntry: Record<string, unknown> = {
      id: recipeId,
      ...(rawEntry.entryKind && rawEntry.entryKind !== 'recipe'
        ? { entryKind: rawEntry.entryKind }
        : {}),
      name: rawEntry.name,
      targetFamily: rawEntry.targetFamily,
      group: rawEntry.group || '社区投稿',
      author: rawEntry.author || '社区猫友',
      ...(rawEntry.baseModel ? { baseModel: rawEntry.baseModel } : {}),
      description: rawEntry.description || '',
      ...(finalPreviewUrl ? { previewUrl: finalPreviewUrl } : {}),
      ...(finalWorkflowUrl ? { workflowUrl: finalWorkflowUrl } : {}),
      ...(rawEntry.workflowCategory ? { workflowCategory: rawEntry.workflowCategory } : {}),
      ...(rawEntry.requiredModels && rawEntry.requiredModels.length > 0
        ? { requiredModels: rawEntry.requiredModels }
        : {}),
      ...(rawEntry.nodeCount ? { nodeCount: rawEntry.nodeCount } : {}),
      ...(rawEntry.promptKind ? { promptKind: rawEntry.promptKind } : {}),
      ...(rawEntry.promptCategory ? { promptCategory: rawEntry.promptCategory } : {}),
      ...(rawEntry.negativePrompt ? { negativePrompt: rawEntry.negativePrompt } : {}),
      ...(rawEntry.aspectRatio ? { aspectRatio: rawEntry.aspectRatio } : {}),
      ...(rawEntry.tags && rawEntry.tags.length > 0 ? { tags: rawEntry.tags } : {}),
      items: rawEntry.items,
      ...(rawEntry.samplePrompt ? { samplePrompt: rawEntry.samplePrompt } : {}),
      ...(rawEntry.workflowHint ? { workflowHint: rawEntry.workflowHint } : {}),
      ...(rawEntry.nsfw ? { nsfw: true } : {}),
      ...(rawEntry.sourceUrl ? { sourceUrl: rawEntry.sourceUrl } : {}),
      publishedAt
    };

    let existingSha = '';
    let indexObj: { version: number; updatedAt: string; entries: Array<Record<string, unknown>> } = {
      version: 1,
      updatedAt: publishedAt,
      entries: []
    };

    const idxRes = await modelHubService.hubFetch(
      `https://api.github.com/repos/${repo}/contents/recipes/index.json`,
      { headers: ghHeaders, timeoutMs: 12000 }
    );
    if (idxRes.ok) {
      const contentsObj = JSON.parse(await idxRes.text()) as { sha?: string; content?: string };
      existingSha = String(contentsObj.sha || '');
      if (contentsObj.content) {
        try {
          const decoded = Buffer.from(
            contentsObj.content.replace(/\s+/g, ''),
            'base64'
          ).toString('utf8');
          const parsedIndex = JSON.parse(decoded) as Record<string, unknown>;
          if (parsedIndex && typeof parsedIndex === 'object') {
            indexObj = {
              version: Number(parsedIndex.version) || 1,
              updatedAt: publishedAt,
              entries: Array.isArray(parsedIndex.entries)
                ? (parsedIndex.entries as Array<Record<string, unknown>>)
                : []
            };
          }
        } catch {
          // keep fresh structure if existing JSON malformed
        }
      }
    } else if (idxRes.status !== 404) {
      return { ok: false, message: `读取仓库 recipes/index.json 失败: HTTP ${idxRes.status}` };
    }

    indexObj.entries = [
      cleanEntry,
      ...indexObj.entries.filter((e) => e && String(e.id || '') !== recipeId)
    ];
    indexObj.updatedAt = publishedAt;

    const putBody: Record<string, unknown> = {
      message: `recipes: publish #${target.issueNumber} (${recipeId})`,
      content: Buffer.from(`${JSON.stringify(indexObj, null, 2)}\n`, 'utf8').toString('base64')
    };
    if (existingSha) putBody.sha = existingSha;

    const putRes = await modelHubService.hubFetch(
      `https://api.github.com/repos/${repo}/contents/recipes/index.json`,
      {
        method: 'PUT',
        headers: ghHeaders,
        body: JSON.stringify(putBody),
        timeoutMs: 15000
      }
    );
    if (!putRes.ok) {
      return { ok: false, message: `写入 recipes/index.json 失败: HTTP ${putRes.status}` };
    }

    // Best-effort label, comment, and close issue
    await modelHubService
      .hubFetch(`https://api.github.com/repos/${repo}/issues/${target.issueNumber}/labels`, {
        method: 'POST',
        headers: ghHeaders,
        body: JSON.stringify({ labels: ['approved'] }),
        timeoutMs: 8000
      })
      .catch(() => {});
    await modelHubService
      .hubFetch(`https://api.github.com/repos/${repo}/issues/${target.issueNumber}/comments`, {
        method: 'POST',
        headers: ghHeaders,
        body: JSON.stringify({
          body: `已通过本地审核台直接入库至 \`recipes/index.json\`（ID: \`${recipeId}\`），在猫猫工作台刷新「社区方案大厅」即可拉取！感谢分享。`
        }),
        timeoutMs: 8000
      })
      .catch(() => {});
    await modelHubService
      .hubFetch(`https://api.github.com/repos/${repo}/issues/${target.issueNumber}`, {
        method: 'PATCH',
        headers: ghHeaders,
        body: JSON.stringify({ state: 'closed' }),
        timeoutMs: 8000
      })
      .catch(() => {});

    await purgeJsDelivrHallCache(modelHubService, repo);
    clearHallCache();
    return {
      ok: true,
      directPublished: true,
      message: `已直接将 Issue #${target.issueNumber}（${rawEntry.name}）写入仓库 recipes/index.json 并刷新 CDN 缓存！`
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export async function rejectHallSubmission(
  config: ComfyConfig,
  modelHubService: ModelHubService,
  target: { id: string; issueNumber?: number; sourceMode: 'github' | 'api'; reason?: string },
  repoOverride?: string,
  apiUrlOverride?: string,
  tokenOverride?: string
): Promise<{ ok: boolean; message: string }> {
  const apiUrl = String(
    apiUrlOverride !== undefined ? apiUrlOverride : config.recipeHallApiUrl || ''
  )
    .trim()
    .replace(/\/+$/, '');
  const token = String(
    tokenOverride !== undefined
      ? tokenOverride
      : config.recipeHallToken || config.modelHub?.githubToken || ''
  ).trim();

  if (target.sourceMode === 'api' && apiUrl) {
    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await modelHubService.hubFetch(
        `${apiUrl}/api/admin/recipes/${encodeURIComponent(target.id)}/reject`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ reason: target.reason || '' }),
          timeoutMs: 12000
        }
      );
      if (!res.ok) return { ok: false, message: `拒绝操作失败: HTTP ${res.status}` };
      clearHallCache();
      return { ok: true, message: '已拒绝并下架该社区投稿' };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  if (!target.issueNumber) {
    return { ok: false, message: '缺少 GitHub Issue 编号' };
  }
  if (!token) {
    return {
      ok: false,
      message: '请先在上方「鉴权 Token」填入 GitHub PAT，才能在本地关闭拒绝投稿！'
    };
  }

  const repo = normalizeRepoSlug(
    repoOverride || config.recipeHallRepo || config.appUpdate?.repo
  );
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
  };
  try {
    if (target.reason && target.reason.trim()) {
      await modelHubService.hubFetch(
        `https://api.github.com/repos/${repo}/issues/${target.issueNumber}/comments`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ body: `审核未通过：${target.reason.trim()}` }),
          timeoutMs: 10000
        }
      );
    }
    const res = await modelHubService.hubFetch(
      `https://api.github.com/repos/${repo}/issues/${target.issueNumber}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ state: 'closed' }),
        timeoutMs: 12000
      }
    );
    if (!res.ok) return { ok: false, message: `关闭 Issue 失败: HTTP ${res.status}` };
    return { ok: true, message: `已关闭拒绝投稿 Issue #${target.issueNumber}` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export async function checkHallAdminPermission(
  config: ComfyConfig,
  modelHubService: ModelHubService,
  repoOverride?: string,
  apiUrlOverride?: string,
  tokenOverride?: string
): Promise<{ canModerate: boolean; canDirectPublish: boolean; roleHint: string }> {
  const apiUrl = String(
    apiUrlOverride !== undefined ? apiUrlOverride : config.recipeHallApiUrl || ''
  )
    .trim()
    .replace(/\/+$/, '');
  const token = String(
    tokenOverride !== undefined
      ? tokenOverride
      : config.recipeHallToken || config.modelHub?.githubToken || ''
  ).trim();

  if (!token) {
    return { canModerate: false, canDirectPublish: false, roleHint: '' };
  }

  if (apiUrl) {
    try {
      const res = await modelHubService.hubFetch(`${apiUrl}/api/admin/pending`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
        },
        timeoutMs: 10000
      });
      return res.ok
        ? { canModerate: true, canDirectPublish: true, roleHint: '管理员 Token 已通过自定义 API 验证' }
        : {
            canModerate: false,
            canDirectPublish: false,
            roleHint: `管理员 Token 校验失败 (HTTP ${res.status})`
          };
    } catch {
      return {
        canModerate: false,
        canDirectPublish: false,
        roleHint: '无法连接自定义 API 校验管理员权限'
      };
    }
  }

  const repo = normalizeRepoSlug(
    repoOverride || config.recipeHallRepo || config.appUpdate?.repo
  );
  return checkGitHubRepoPermissions(modelHubService, repo, token);
}

export async function deleteHallRecipe(
  config: ComfyConfig,
  modelHubService: ModelHubService,
  entryId: string,
  repoOverride?: string,
  apiUrlOverride?: string,
  tokenOverride?: string
): Promise<{ ok: boolean; message: string }> {
  const cleanId = String(entryId || '').trim();
  if (!cleanId) return { ok: false, message: '无效的方案 ID' };

  const apiUrl = String(
    apiUrlOverride !== undefined ? apiUrlOverride : config.recipeHallApiUrl || ''
  )
    .trim()
    .replace(/\/+$/, '');
  const token = String(
    tokenOverride !== undefined
      ? tokenOverride
      : config.recipeHallToken || config.modelHub?.githubToken || ''
  ).trim();

  if (!token) {
    return { ok: false, message: '请先在「鉴权 Token」填入仓库管理员 Token 后再删除大厅方案' };
  }

  if (apiUrl) {
    try {
      const res = await modelHubService.hubFetch(
        `${apiUrl}/api/admin/recipes/${encodeURIComponent(cleanId)}/delete`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
            'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
          },
          timeoutMs: 12000
        }
      );
      if (!res.ok) return { ok: false, message: `下架删除失败: HTTP ${res.status}` };
      clearHallCache();
      return { ok: true, message: '已从社区大厅删除该方案！' };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  const repo = normalizeRepoSlug(
    repoOverride || config.recipeHallRepo || config.appUpdate?.repo
  );
  const perm = await checkGitHubRepoPermissions(modelHubService, repo, token);
  if (!perm.canDirectPublish) {
    return { ok: false, message: '权限不足：仅持有仓库写入权限 PAT 的管理员可删除大厅方案。' };
  }

  const ghHeaders: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
  };

  try {
    const idxRes = await modelHubService.hubFetch(
      `https://api.github.com/repos/${repo}/contents/recipes/index.json`,
      { headers: ghHeaders, timeoutMs: 12000 }
    );
    if (!idxRes.ok) {
      return { ok: false, message: `读取仓库 recipes/index.json 失败: HTTP ${idxRes.status}` };
    }
    const contentsObj = JSON.parse(await idxRes.text()) as { sha?: string; content?: string };
    const sha = String(contentsObj.sha || '');
    const decoded = Buffer.from(
      String(contentsObj.content || '').replace(/\s+/g, ''),
      'base64'
    ).toString('utf8');
    const parsedIndex = JSON.parse(decoded) as Record<string, unknown>;
    const existingEntries = Array.isArray(parsedIndex?.entries)
      ? (parsedIndex.entries as Array<Record<string, unknown>>)
      : [];
    const targetEntry = existingEntries.find((e) => e && String(e.id || '') === cleanId);
    const nextEntries = existingEntries.filter((e) => e && String(e.id || '') !== cleanId);
    if (nextEntries.length === existingEntries.length) {
      return { ok: false, message: `未在仓库 recipes/index.json 中找到方案 ${cleanId}` };
    }

    const updatedAt = new Date().toISOString().slice(0, 10);
    const nextIndexObj = {
      version: Number(parsedIndex?.version) || 1,
      updatedAt,
      entries: nextEntries
    };

    const putRes = await modelHubService.hubFetch(
      `https://api.github.com/repos/${repo}/contents/recipes/index.json`,
      {
        method: 'PUT',
        headers: ghHeaders,
        body: JSON.stringify({
          message: `recipes: remove ${cleanId}`,
          content: Buffer.from(`${JSON.stringify(nextIndexObj, null, 2)}\n`, 'utf8').toString(
            'base64'
          ),
          sha
        }),
        timeoutMs: 15000
      }
    );
    if (!putRes.ok) {
      return { ok: false, message: `提交删除到 recipes/index.json 失败: HTTP ${putRes.status}` };
    }

    const oldPreviewRel = String(targetEntry?.previewUrl || '').trim();
    if (oldPreviewRel.startsWith('recipes/previews/')) {
      await deleteGitHubRepoFileIfExists(
        modelHubService,
        repo,
        ghHeaders,
        oldPreviewRel,
        `recipes: remove preview for ${cleanId}`
      );
    }
    const oldWorkflowRel = String(targetEntry?.workflowUrl || '').trim();
    if (oldWorkflowRel.startsWith('recipes/workflows/')) {
      await deleteGitHubRepoFileIfExists(
        modelHubService,
        repo,
        ghHeaders,
        oldWorkflowRel,
        `recipes: remove workflow for ${cleanId}`
      );
    }

    await purgeJsDelivrHallCache(modelHubService, repo);
    clearHallCache();
    return {
      ok: true,
      message: `已从社区方案大厅删除该方案，并已通知 CDN 刷新缓存！`
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export async function setHallRecipePreview(
  config: ComfyConfig,
  modelHubService: ModelHubService,
  entryId: string,
  imagePath: string,
  repoOverride?: string,
  apiUrlOverride?: string,
  tokenOverride?: string
): Promise<{ ok: boolean; previewUrl?: string; message: string }> {
  const cleanId = String(entryId || '').trim();
  if (!cleanId) return { ok: false, message: '无效的方案 ID' };

  const prepared = preparePreviewImageBuffer(imagePath);
  if (!prepared.buffer || !prepared.ext || !prepared.mime) {
    return { ok: false, message: prepared.error || '未能读取选中的展示图文件' };
  }

  const apiUrl = String(
    apiUrlOverride !== undefined ? apiUrlOverride : config.recipeHallApiUrl || ''
  )
    .trim()
    .replace(/\/+$/, '');
  const token = String(
    tokenOverride !== undefined
      ? tokenOverride
      : config.recipeHallToken || config.modelHub?.githubToken || ''
  ).trim();

  if (!token) {
    return { ok: false, message: '请先在「鉴权 Token」填入管理员 Token 后再更新展示图' };
  }

  if (apiUrl) {
    try {
      const previewDataUrl = `data:${prepared.mime};base64,${prepared.buffer.toString('base64')}`;
      const res = await modelHubService.hubFetch(
        `${apiUrl}/api/admin/recipes/${encodeURIComponent(cleanId)}/preview`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
          },
          body: JSON.stringify({ previewDataUrl }),
          timeoutMs: 18000
        }
      );
      if (!res.ok) return { ok: false, message: `上传展示图失败: HTTP ${res.status}` };
      const body = JSON.parse(await res.text()) as { previewUrl?: string };
      clearHallCache();
      return { ok: true, previewUrl: body.previewUrl, message: '已为该社区方案更新展示图！' };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  const repo = normalizeRepoSlug(
    repoOverride || config.recipeHallRepo || config.appUpdate?.repo
  );
  const perm = await checkGitHubRepoPermissions(modelHubService, repo, token);
  if (!perm.canDirectPublish) {
    return { ok: false, message: '权限不足：仅持有仓库写入权限 PAT 的管理员可修改展示图。' };
  }

  const ghHeaders: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': `NekoWorkbench/${getCurrentAppVersion()}`
  };

  try {
    const uploaded = await uploadGitHubPreviewImage(
      modelHubService,
      repo,
      ghHeaders,
      cleanId,
      prepared.buffer,
      prepared.ext
    );
    if (!uploaded.relPath) {
      return { ok: false, message: uploaded.error || '上传展示图失败' };
    }

    const idxRes = await modelHubService.hubFetch(
      `https://api.github.com/repos/${repo}/contents/recipes/index.json`,
      { headers: ghHeaders, timeoutMs: 12000 }
    );
    if (!idxRes.ok) {
      return { ok: false, message: `读取仓库 recipes/index.json 失败: HTTP ${idxRes.status}` };
    }
    const contentsObj = JSON.parse(await idxRes.text()) as { sha?: string; content?: string };
    const sha = String(contentsObj.sha || '');
    const decoded = Buffer.from(
      String(contentsObj.content || '').replace(/\s+/g, ''),
      'base64'
    ).toString('utf8');
    const parsedIndex = JSON.parse(decoded) as Record<string, unknown>;
    const existingEntries = Array.isArray(parsedIndex?.entries)
      ? (parsedIndex.entries as Array<Record<string, unknown>>)
      : [];

    let found = false;
    let oldPreviewRel = '';
    const nextEntries = existingEntries.map((e) => {
      if (e && String(e.id || '') === cleanId) {
        found = true;
        oldPreviewRel = String(e.previewUrl || '').trim();
        return { ...e, previewUrl: uploaded.relPath };
      }
      return e;
    });
    if (!found) {
      return { ok: false, message: `未在仓库 recipes/index.json 中找到方案 ${cleanId}` };
    }

    const updatedAt = new Date().toISOString().slice(0, 10);
    const nextIndexObj = {
      version: Number(parsedIndex?.version) || 1,
      updatedAt,
      entries: nextEntries
    };

    const putRes = await modelHubService.hubFetch(
      `https://api.github.com/repos/${repo}/contents/recipes/index.json`,
      {
        method: 'PUT',
        headers: ghHeaders,
        body: JSON.stringify({
          message: `recipes: set preview for ${cleanId}`,
          content: Buffer.from(`${JSON.stringify(nextIndexObj, null, 2)}\n`, 'utf8').toString(
            'base64'
          ),
          sha
        }),
        timeoutMs: 15000
      }
    );
    if (!putRes.ok) {
      return { ok: false, message: `写入 recipes/index.json 失败: HTTP ${putRes.status}` };
    }

    if (
      oldPreviewRel &&
      oldPreviewRel.startsWith('recipes/previews/') &&
      oldPreviewRel !== uploaded.relPath
    ) {
      await deleteGitHubRepoFileIfExists(
        modelHubService,
        repo,
        ghHeaders,
        oldPreviewRel,
        `recipes: cleanup old preview for ${cleanId}`
      );
    }

    await purgeJsDelivrHallCache(modelHubService, repo, 'recipes/index.json');
    clearHallCache();
    return {
      ok: true,
      previewUrl: resolveRawHallAssetUrl(repo, uploaded.relPath, 'github'),
      message: '已为该社区方案更新展示图并刷新 CDN 缓存！'
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}
