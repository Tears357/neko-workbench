import { session } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ComfyConfig,
  HubConnectivityItem,
  HubModelCard,
  HubModelFileOption,
  HubSearchParams,
  HubSearchResult,
  ModelCategory,
  ModelDownloadTask,
  ModelHubConfig,
  ModelHubSourceId
} from '../shared/types';
import { DEFAULT_MODEL_HUB } from './configStore';
import { getCurrentAppVersion } from './appUpdater';
import { civitaiCatalogService } from './civitaiCatalogService';
import { resolveEffectiveModelsRoot } from './modelScanner';

const MODEL_WEIGHT_EXT_RE = /\.(safetensors|ckpt|pt|pth|bin|gguf|onnx)$/i;
const DOMESTIC_BYPASS_HOSTS = new Set(['modelscope.cn', 'hf-mirror.com']);
const DOMESTIC_BYPASS_RULES =
  'localhost,127.0.0.1,::1,modelscope.cn,*.modelscope.cn,hf-mirror.com,*.hf-mirror.com';

const IMAGE_ALLOWLIST_HOSTS = [
  'civitai.com',
  'civitai.green',
  'huggingface.co',
  'hf-mirror.com',
  'modelscope.cn',
  'aliyuncs.com',
  'githubusercontent.com',
  'github.com',
  'jsdelivr.net',
  'ghfast.top',
  'gh-proxy.com',
  'workers.dev'
];

export interface HubSourceMeta {
  source: ModelHubSourceId;
  name: string;
  host: string;
  probeUrl: string;
  proxyNeed: 'direct' | 'recommended' | 'required';
  proxyHint: string;
}

export const HUB_SOURCE_LIST: HubSourceMeta[] = [
  {
    source: 'modelscope',
    name: '魔搭 ModelScope',
    host: 'modelscope.cn',
    probeUrl: 'https://modelscope.cn/api/v1/models?PageSize=1&PageNumber=1',
    proxyNeed: 'direct',
    proxyHint: '国内直连免代理，推荐开启“国内站点直连分流”。'
  },
  {
    source: 'hf_mirror',
    name: 'HF 国内镜像',
    host: 'hf-mirror.com',
    probeUrl: 'https://hf-mirror.com/api/models?limit=1',
    proxyNeed: 'direct',
    proxyHint: '国内高速直连免代理，适合下载开源底座、VAE 与 Text Encoder。'
  },
  {
    source: 'huggingface',
    name: 'Hugging Face',
    host: 'huggingface.co',
    probeUrl: 'https://huggingface.co/api/models?limit=1',
    proxyNeed: 'recommended',
    proxyHint: '海外主站，国内建议开启本地代理；下载门控模型需填 HF Token。'
  },
  {
    source: 'civitai_green',
    name: 'Civitai 绿站 (SFW)',
    host: 'civitai.green',
    probeUrl: 'https://civitai.green/api/v1/models?limit=1&nsfw=false',
    proxyNeed: 'recommended',
    proxyHint: '绿色全年龄过滤站点，国内通常需代理；可选填 Civitai API Key。'
  },
  {
    source: 'civitai_red',
    name: 'Civitai 主站 (全量)',
    host: 'civitai.com',
    probeUrl: 'https://civitai.com/api/v1/models?limit=1&nsfw=false',
    proxyNeed: 'required',
    proxyHint: '海外主站，国内一般需代理；受限模型下载需填个人 Civitai API Key。'
  },
  {
    source: 'github',
    name: 'GitHub 仓库 / Releases',
    host: 'api.github.com',
    probeUrl: 'https://api.github.com/rate_limit',
    proxyNeed: 'recommended',
    proxyHint: '搜索仓库与 Release 附件；国内建议代理或填加速前缀（如 gh-proxy）。'
  }
];

export function normalizeProxyUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'http://127.0.0.1:7890';
  if (/^(http|https|socks4|socks5):\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

export function buildElectronProxyRules(hubCfg?: Partial<ModelHubConfig>): {
  mode: 'system' | 'direct' | 'fixed_servers';
  proxyRules?: string;
  proxyBypassRules?: string;
} {
  const mode = hubCfg?.proxyMode || 'system';
  if (mode === 'direct') {
    return { mode: 'direct' };
  }
  const bypass = hubCfg?.bypassDomestic !== false ? DOMESTIC_BYPASS_RULES : 'localhost,127.0.0.1,::1';
  if (mode === 'custom') {
    return {
      mode: 'fixed_servers',
      proxyRules: normalizeProxyUrl(hubCfg?.proxyUrl || ''),
      proxyBypassRules: bypass
    };
  }
  return {
    mode: 'system',
    proxyBypassRules: bypass
  };
}

export function mapCategoryToModelFolder(category: ModelCategory): string {
  switch (category) {
    case 'loras':
      return 'loras';
    case 'diffusion':
      return 'diffusion_models';
    case 'checkpoints':
      return 'checkpoints';
    case 'vae':
      return 'vae';
    case 'text_encoders':
      return 'text_encoders';
    case 'controlnet':
      return 'controlnet';
    case 'upscale':
      return 'upscale_models';
    default:
      return 'embeddings';
  }
}

function sanitizeSubpathSegment(seg: string): string {
  return seg
    .replace(/[<>:"|?*]/g, '_')
    .replace(/\.\.+/g, '')
    .replace(/^[\\/]+|[\\/]+$/g, '')
    .trim();
}

export function resolveModelDestDir(
  config: ComfyConfig,
  category: ModelCategory,
  baseModel?: string,
  customSubfolder?: string,
  destRootOverride?: string
): string {
  const modelsRoot = destRootOverride && destRootOverride === config.tela?.modelsDir
    ? destRootOverride : config.sharedModelsDir
    ? resolveEffectiveModelsRoot(config.sharedModelsDir)
    : config.comfyUiDir
      ? path.resolve(path.join(config.comfyUiDir, 'models'))
      : '';
  if (!modelsRoot) {
    throw new Error('未配置 ComfyUI 模型根目录，请先在“设置”页核对路径');
  }
  const topFolder = mapCategoryToModelFolder(category);
  const parts = [modelsRoot, topFolder];

  const cleanCustom = (customSubfolder || '')
    .split(/[\\/]/)
    .map(sanitizeSubpathSegment)
    .filter(Boolean);
  if (cleanCustom.length > 0) {
    parts.push(...cleanCustom);
  } else if (category === 'loras' && config.modelHub?.organizeByBaseModel && baseModel) {
    const cleanBase = sanitizeSubpathSegment(baseModel);
    if (cleanBase && cleanBase !== '未分类') {
      parts.push(cleanBase);
    }
  }
  return path.join(...parts);
}

function isDomesticHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    for (const d of DOMESTIC_BYPASS_HOSTS) {
      if (host === d || host.endsWith(`.${d}`)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function isPrivateOrLoopbackHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === 'localhost' || h === '::1' || h === '[::1]') return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  const m172 = /^172\.(\d+)\./.exec(h);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function isAllowedImageHost(rawUrl: string, extraHosts: string[] = []): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (isPrivateOrLoopbackHost(host)) return false;
    if (IMAGE_ALLOWLIST_HOSTS.some((d) => host === d || host.endsWith(`.${d}`))) {
      return true;
    }
    if (parsed.protocol === 'https:') {
      return extraHosts.some((d) => host === d || host.endsWith(`.${d}`));
    }
    return false;
  } catch {
    return false;
  }
}

function mapCivitaiTypeToCategory(typeStr?: string): ModelCategory {
  const t = String(typeStr || '').toLowerCase();
  if (t === 'lora' || t === 'locon' || t === 'dora') return 'loras';
  if (t === 'checkpoint') return 'checkpoints';
  if (t === 'vae') return 'vae';
  if (t === 'controlnet') return 'controlnet';
  if (t === 'upscaler') return 'upscale';
  return 'other';
}

function mapCategoryToCivitaiType(cat?: 'all' | ModelCategory): string | undefined {
  if (!cat || cat === 'all') return undefined;
  if (cat === 'loras') return 'LORA';
  if (cat === 'checkpoints' || cat === 'diffusion') return 'Checkpoint';
  if (cat === 'vae') return 'VAE';
  if (cat === 'controlnet') return 'Controlnet';
  if (cat === 'upscale') return 'Upscaler';
  return undefined;
}

function inferCategoryFromTagsOrName(tags: string[], name: string): ModelCategory {
  const joined = `${name} ${tags.join(' ')}`.toLowerCase();
  if (/\blora\b|locon|dora/.test(joined)) return 'loras';
  if (/controlnet|dwpose|depth|canny/.test(joined)) return 'controlnet';
  if (/\bvae\b/.test(joined)) return 'vae';
  if (/text-encoder|t5xxl|clip_l|umt5/.test(joined)) return 'text_encoders';
  if (/upscal|esrgan|seedvr|rife/.test(joined)) return 'upscale';
  if (/flux|krea|moss|sdxl|diffusion|checkpoint|wan2|qwen-image/.test(joined)) return 'diffusion';
  return 'checkpoints';
}

function inferBaseModelText(text: string): string | undefined {
  const s = text.toLowerCase();
  if (/flux|krea/.test(s)) return 'FLUX / Krea2';
  if (/moss/.test(s)) return 'MOSS';
  if (/illustrious/.test(s)) return 'Illustrious';
  if (/pony/.test(s)) return 'Pony';
  if (/sdxl|xl\b/.test(s)) return 'SDXL';
  if (/wan2|wan_2|wan-ai/.test(s)) return 'Wan';
  if (/qwen/.test(s)) return 'Qwen';
  if (/sd1\.?5|v1-5/.test(s)) return 'SD1.5';
  return undefined;
}

export class ModelHubService {
  private proxyPartition = 'persist:neko-model-hub-proxy';
  private directPartition = 'neko-model-hub-direct';
  private proxyReady = false;
  private tasks = new Map<string, ModelDownloadTask>();
  private abortControllers = new Map<string, AbortController>();
  private getConfigFn: () => ComfyConfig;
  private onTaskUpdateFn: (task: ModelDownloadTask) => void;
  private onDownloadCompleteFn: (task: ModelDownloadTask) => void;

  constructor(opts: {
    getConfig: () => ComfyConfig;
    onTaskUpdate: (task: ModelDownloadTask) => void;
    onDownloadComplete: (task: ModelDownloadTask) => void;
  }) {
    this.getConfigFn = opts.getConfig;
    this.onTaskUpdateFn = opts.onTaskUpdate;
    this.onDownloadCompleteFn = opts.onDownloadComplete;
  }

  private getHubCfg(): ModelHubConfig {
    return this.getConfigFn().modelHub || DEFAULT_MODEL_HUB;
  }

  async applyProxyConfig(overrideCfg?: Partial<ModelHubConfig>): Promise<void> {
    const cfg = overrideCfg ? { ...this.getHubCfg(), ...overrideCfg } : this.getHubCfg();
    const proxySess = session.fromPartition(this.proxyPartition);
    const directSess = session.fromPartition(this.directPartition);
    await Promise.all([
      proxySess.setProxy(buildElectronProxyRules(cfg)),
      directSess.setProxy({ mode: 'direct' })
    ]);
    this.proxyReady = true;
  }

  private async getSessionForUrl(rawUrl: string, overrideCfg?: Partial<ModelHubConfig>) {
    if (!this.proxyReady) {
      await this.applyProxyConfig(overrideCfg);
    }
    const cfg = overrideCfg ? { ...this.getHubCfg(), ...overrideCfg } : this.getHubCfg();
    if (cfg.bypassDomestic && isDomesticHost(rawUrl)) {
      return session.fromPartition(this.directPartition);
    }
    return session.fromPartition(this.proxyPartition);
  }

  async hubFetch(
    rawUrl: string,
    init: RequestInit & { timeoutMs?: number } = {},
    overrideCfg?: Partial<ModelHubConfig>
  ): Promise<Response> {
    const sess = await this.getSessionForUrl(rawUrl, overrideCfg);
    const { timeoutMs = 15000, signal, ...rest } = init;
    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(), timeoutMs);
    const combinedSignal = signal
      ? AbortSignal.any([signal, timeoutController.signal])
      : timeoutController.signal;

    try {
      const headers = new Headers(rest.headers || {});
      if (!headers.has('User-Agent')) {
        headers.set('User-Agent', `NekoWorkbench/${getCurrentAppVersion()}`);
      }
      return await sess.fetch(rawUrl, {
        ...rest,
        headers,
        signal: combinedSignal
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async testConnectivity(overrideCfg?: Partial<ModelHubConfig>): Promise<HubConnectivityItem[]> {
    await this.applyProxyConfig(overrideCfg);
    const cfg = overrideCfg ? { ...this.getHubCfg(), ...overrideCfg } : this.getHubCfg();

    return Promise.all(
      HUB_SOURCE_LIST.map(async (meta): Promise<HubConnectivityItem> => {
        const started = Date.now();
        const usesProxy = !(cfg.bypassDomestic && isDomesticHost(meta.probeUrl)) && cfg.proxyMode !== 'direct';
        try {
          const headers: Record<string, string> = { Accept: 'application/json' };
          if (meta.source === 'github' && cfg.githubToken) {
            headers.Authorization = `Bearer ${cfg.githubToken}`;
          }
          const res = await this.hubFetch(
            meta.probeUrl,
            { headers, timeoutMs: 7000 },
            overrideCfg
          );
          return {
            source: meta.source,
            name: meta.name,
            host: meta.host,
            proxyNeed: meta.proxyNeed,
            proxyHint: meta.proxyHint,
            usesProxy,
            ok: res.ok || res.status === 401 || res.status === 403,
            statusCode: res.status,
            latencyMs: Date.now() - started
          };
        } catch (err) {
          return {
            source: meta.source,
            name: meta.name,
            host: meta.host,
            proxyNeed: meta.proxyNeed,
            proxyHint: meta.proxyHint,
            usesProxy,
            ok: false,
            latencyMs: Date.now() - started,
            error: err instanceof Error ? err.message : String(err)
          };
        }
      })
    );
  }

  async searchHub(params: HubSearchParams): Promise<HubSearchResult> {
    const cfg = this.getHubCfg();
    try {
      if (params.source === 'civitai_green' || params.source === 'civitai_red') {
        return await this.searchCivitai(params, cfg);
      }
      if (params.source === 'huggingface' || params.source === 'hf_mirror') {
        return await this.searchHuggingFace(params, cfg);
      }
      if (params.source === 'modelscope') {
        return await this.searchModelScope(params, cfg);
      }
      return await this.searchGitHub(params, cfg);
    } catch (err) {
      return {
        source: params.source,
        items: [],
        hasMore: false,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }

  private async searchCivitai(params: HubSearchParams, cfg: ModelHubConfig): Promise<HubSearchResult> {
    const host = params.source === 'civitai_green' ? 'https://civitai.green' : 'https://civitai.com';
    const allowNsfw =
      params.source === 'civitai_red' && Boolean(cfg.allowCivitaiNsfw) && Boolean(params.includeNsfw);
    const qs = new URLSearchParams();
    qs.set('limit', '24');
    qs.set('page', String(Math.max(1, params.page || 1)));
    qs.set('nsfw', allowNsfw ? 'true' : 'false');

    const sortMap = {
      hot: 'Highest Rated',
      downloads: 'Most Downloaded',
      newest: 'Newest'
    };
    qs.set('sort', sortMap[params.sort || 'hot']);

    const queryText = [params.query.trim(), params.baseModel && params.baseModel !== 'all' ? params.baseModel : '']
      .filter(Boolean)
      .join(' ')
      .trim();
    if (queryText) qs.set('query', queryText);

    const cType = mapCategoryToCivitaiType(params.category);
    if (cType) qs.set('types', cType);

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (cfg.civitaiApiKey) {
      headers.Authorization = `Bearer ${cfg.civitaiApiKey}`;
    }

    const res = await this.hubFetch(`${host}/api/v1/models?${qs.toString()}`, {
      headers,
      timeoutMs: 15000
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} (${host})`);
    }
    const data = (await res.json()) as { items?: Array<Record<string, any>>; metadata?: { nextPage?: string } };
    const rows = Array.isArray(data.items) ? data.items : [];

    const items: HubModelCard[] = rows.map((m) => {
      const ver = Array.isArray(m.modelVersions) ? m.modelVersions[0] : undefined;
      const images = Array.isArray(ver?.images) ? ver.images : [];
      const previewImg = images.find((img: any) => !img?.nsfw || allowNsfw) || images[0];
      const filesRaw = Array.isArray(ver?.files) ? ver.files : [];
      const files: HubModelFileOption[] = filesRaw
        .filter((f: any) => f?.downloadUrl)
        .map((f: any) => ({
          id: String(f.id || f.name),
          name: String(f.name || `${m.name}.safetensors`),
          sizeBytes: typeof f.sizeKB === 'number' ? Math.round(f.sizeKB * 1024) : undefined,
          downloadUrl: String(f.downloadUrl),
          sha256: f.hashes?.SHA256 ? String(f.hashes.SHA256) : undefined,
          format: f.metadata?.format ? String(f.metadata.format) : undefined
        }));

      return {
        id: `${params.source}:${m.id}`,
        source: params.source,
        name: String(m.name || 'Unnamed'),
        author: String(m.creator?.username || 'Civitai Creator'),
        category: mapCivitaiTypeToCategory(m.type),
        baseModel: ver?.baseModel ? String(ver.baseModel) : undefined,
        description: String(m.description || '').replace(/<[^>]+>/g, ' ').trim().slice(0, 220),
        previewUrl: previewImg?.url ? String(previewImg.url) : undefined,
        sourceUrl: `${host}/models/${m.id}`,
        downloads: typeof m.stats?.downloadCount === 'number' ? m.stats.downloadCount : undefined,
        likes: typeof m.stats?.thumbsUpCount === 'number' ? m.stats.thumbsUpCount : undefined,
        triggerWords: Array.isArray(ver?.trainedWords) ? ver.trainedWords.map(String) : [],
        tags: Array.isArray(m.tags) ? m.tags.slice(0, 8).map(String) : [],
        license: m.allowCommercialUse ? `Civitai (${String(m.allowCommercialUse)})` : 'Civitai License',
        nsfw: Boolean(m.nsfw),
        files
      };
    });

    try {
      civitaiCatalogService.upsertOnlineHubCards(items);
    } catch {
      // ignore catalog cache sync failures
    }

    return {
      source: params.source,
      items,
      hasMore: Boolean(data.metadata?.nextPage)
    };
  }

  private async searchHuggingFace(params: HubSearchParams, cfg: ModelHubConfig): Promise<HubSearchResult> {
    const baseHost = params.source === 'hf_mirror' ? 'https://hf-mirror.com' : 'https://huggingface.co';
    const catHint =
      !params.query.trim() && params.category && params.category !== 'all'
        ? params.category === 'loras'
          ? 'lora'
          : params.category
        : !params.query.trim()
          ? 'comfyui safetensors'
          : '';
    const q = [params.query.trim(), params.baseModel && params.baseModel !== 'all' ? params.baseModel : '', catHint]
      .filter(Boolean)
      .join(' ')
      .trim();

    const sortKey = params.sort === 'newest' ? 'lastModified' : params.sort === 'hot' ? 'likes' : 'downloads';
    const qs = new URLSearchParams({
      search: q,
      sort: sortKey,
      direction: '-1',
      limit: '24',
      full: 'true'
    });
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (cfg.hfToken) {
      headers.Authorization = `Bearer ${cfg.hfToken}`;
    }

    const res = await this.hubFetch(`${baseHost}/api/models?${qs.toString()}`, {
      headers,
      timeoutMs: 14000
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} (${baseHost})`);
    }
    const rows = (await res.json()) as Array<Record<string, any>>;
    const items: HubModelCard[] = (Array.isArray(rows) ? rows : []).map((r) => {
      const repoId = String(r.id || r.modelId || '');
      const tags: string[] = Array.isArray(r.tags) ? r.tags.map(String) : [];
      const siblings: Array<{ rfilename?: string }> = Array.isArray(r.siblings) ? r.siblings : [];
      const files: HubModelFileOption[] = siblings
        .filter((s) => s.rfilename && MODEL_WEIGHT_EXT_RE.test(s.rfilename))
        .slice(0, 30)
        .map((s) => {
          const rf = String(s.rfilename);
          return {
            id: rf,
            name: path.posix.basename(rf),
            downloadUrl: `${baseHost}/${repoId}/resolve/main/${rf}`
          };
        });
      const licenseTag = tags.find((t) => t.startsWith('license:'));

      return {
        id: `${params.source}:${repoId}`,
        source: params.source,
        name: repoId.split('/').pop() || repoId,
        author: repoId.split('/')[0] || 'HuggingFace',
        category: inferCategoryFromTagsOrName(tags, repoId),
        baseModel: inferBaseModelText(`${repoId} ${tags.join(' ')}`),
        description: `${repoId} · ${tags.slice(0, 5).join(', ')}`,
        sourceUrl: `${baseHost}/${repoId}`,
        downloads: typeof r.downloads === 'number' ? r.downloads : undefined,
        likes: typeof r.likes === 'number' ? r.likes : undefined,
        triggerWords: [],
        tags: tags.slice(0, 8),
        license: licenseTag ? licenseTag.replace('license:', '') : undefined,
        files
      };
    });

    return {
      source: params.source,
      items,
      hasMore: items.length >= 24
    };
  }

  private async searchModelScope(params: HubSearchParams, cfg: ModelHubConfig): Promise<HubSearchResult> {
    const page = Math.max(1, params.page || 1);
    const queryText =
      [params.query.trim(), params.baseModel && params.baseModel !== 'all' ? params.baseModel : '']
        .filter(Boolean)
        .join(' ')
        .trim() || (params.category === 'loras' ? 'lora' : 'flux');

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    };
    if (cfg.modelScopeToken) {
      headers.Authorization = `Bearer ${cfg.modelScopeToken}`;
    }

    const qs = new URLSearchParams({
      PageSize: '24',
      PageNumber: String(page),
      Name: queryText,
      SortBy: params.sort === 'newest' ? 'GmtModified' : 'Downloads'
    });
    const res = await this.hubFetch(`https://modelscope.cn/api/v1/models?${qs.toString()}`, {
      headers,
      timeoutMs: 14000
    });
    if (!res.ok) {
      throw new Error(`ModelScope HTTP ${res.status}`);
    }
    const json = (await res.json()) as { Data?: { Models?: Array<Record<string, any>>; TotalCount?: number } };
    const rows = Array.isArray(json.Data?.Models) ? json.Data.Models : [];

    const items: HubModelCard[] = rows.map((m) => {
      const owner = String(m.Path || m.CreatedBy || 'ModelScope');
      const name = String(m.Name || m.ChineseName || 'Model');
      const repoId = `${owner}/${m.Name}`;
      const tags: string[] = Array.isArray(m.Tags) ? m.Tags.map(String) : [];
      return {
        id: `modelscope:${repoId}`,
        source: 'modelscope',
        name: String(m.ChineseName || m.Name || repoId),
        author: owner,
        category: inferCategoryFromTagsOrName(tags, `${name} ${m.Description || ''}`),
        baseModel: inferBaseModelText(`${name} ${tags.join(' ')}`),
        description: String(m.Description || '').slice(0, 220),
        previewUrl: m.Avatar ? String(m.Avatar) : undefined,
        sourceUrl: `https://modelscope.cn/models/${repoId}`,
        downloads: typeof m.Downloads === 'number' ? m.Downloads : undefined,
        likes: typeof m.Stars === 'number' ? m.Stars : undefined,
        triggerWords: [],
        tags: tags.slice(0, 8),
        license: m.License ? String(m.License) : undefined,
        files: []
      };
    });

    return {
      source: 'modelscope',
      items,
      hasMore: items.length >= 24
    };
  }

  private async searchGitHub(params: HubSearchParams, cfg: ModelHubConfig): Promise<HubSearchResult> {
    const q = [
      params.query.trim() || 'comfyui model lora',
      params.baseModel && params.baseModel !== 'all' ? params.baseModel : ''
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
    const sort = params.sort === 'newest' ? 'updated' : 'stars';
    const qs = new URLSearchParams({
      q,
      sort,
      order: 'desc',
      per_page: '20',
      page: String(Math.max(1, params.page || 1))
    });
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json'
    };
    if (cfg.githubToken) {
      headers.Authorization = `Bearer ${cfg.githubToken}`;
    }

    const res = await this.hubFetch(`https://api.github.com/search/repositories?${qs.toString()}`, {
      headers,
      timeoutMs: 14000
    });
    if (!res.ok) {
      throw new Error(`GitHub HTTP ${res.status}`);
    }
    const json = (await res.json()) as { items?: Array<Record<string, any>> };
    const rows = Array.isArray(json.items) ? json.items : [];

    const items: HubModelCard[] = rows.map((repo) => {
      const fullName = String(repo.full_name || repo.name);
      const topics: string[] = Array.isArray(repo.topics) ? repo.topics.map(String) : [];
      return {
        id: `github:${fullName}`,
        source: 'github',
        name: String(repo.name || fullName),
        author: String(repo.owner?.login || 'GitHub'),
        category: inferCategoryFromTagsOrName(topics, `${fullName} ${repo.description || ''}`),
        baseModel: inferBaseModelText(`${fullName} ${repo.description || ''} ${topics.join(' ')}`),
        description: String(repo.description || '').slice(0, 220),
        previewUrl: repo.owner?.avatar_url ? String(repo.owner.avatar_url) : undefined,
        sourceUrl: String(repo.html_url || `https://github.com/${fullName}`),
        likes: typeof repo.stargazers_count === 'number' ? repo.stargazers_count : undefined,
        triggerWords: [],
        tags: topics.slice(0, 8),
        license: repo.license?.spdx_id ? String(repo.license.spdx_id) : undefined,
        files: []
      };
    });

    return {
      source: 'github',
      items,
      hasMore: items.length >= 20
    };
  }

  async resolveFiles(card: HubModelCard): Promise<HubModelFileOption[]> {
    if (card.files && card.files.length > 0) return card.files;
    const cfg = this.getHubCfg();

    if (card.source === 'huggingface' || card.source === 'hf_mirror') {
      const repoId = card.id.replace(/^(huggingface|hf_mirror):/, '');
      const baseHost =
        card.source === 'hf_mirror' || cfg.preferHfMirror
          ? 'https://hf-mirror.com'
          : 'https://huggingface.co';
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (cfg.hfToken) headers.Authorization = `Bearer ${cfg.hfToken}`;
      const res = await this.hubFetch(`${baseHost}/api/models/${repoId}`, {
        headers,
        timeoutMs: 12000
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { siblings?: Array<{ rfilename?: string; size?: number }> };
      return (data.siblings || [])
        .filter((s) => s.rfilename && MODEL_WEIGHT_EXT_RE.test(s.rfilename))
        .map((s) => {
          const rf = String(s.rfilename);
          return {
            id: rf,
            name: path.posix.basename(rf),
            sizeBytes: typeof s.size === 'number' ? s.size : undefined,
            downloadUrl: `${baseHost}/${repoId}/resolve/main/${rf}`
          };
        });
    }

    if (card.source === 'modelscope') {
      const repoId = card.id.replace(/^modelscope:/, '');
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (cfg.modelScopeToken) headers.Authorization = `Bearer ${cfg.modelScopeToken}`;
      const res = await this.hubFetch(
        `https://modelscope.cn/api/v1/models/${repoId}/repo/files?Revision=master&Recursive=True`,
        { headers, timeoutMs: 12000 }
      );
      if (!res.ok) return [];
      const json = (await res.json()) as { Data?: { Files?: Array<{ Path?: string; Size?: number }> } };
      const files = Array.isArray(json.Data?.Files) ? json.Data.Files : [];
      return files
        .filter((f) => f.Path && MODEL_WEIGHT_EXT_RE.test(f.Path))
        .map((f) => {
          const p = String(f.Path);
          return {
            id: p,
            name: path.posix.basename(p),
            sizeBytes: typeof f.Size === 'number' ? f.Size : undefined,
            downloadUrl: `https://modelscope.cn/models/${repoId}/resolve/master/${p}`
          };
        });
    }

    if (card.source === 'civitai_green' || card.source === 'civitai_red') {
      const idMatch =
        String(card.id || '').match(/(\d+)$/) ||
        String(card.sourceUrl || '').match(/\/models\/(\d+)/);
      if (!idMatch) return [];
      const host = card.source === 'civitai_green' ? 'https://civitai.green' : 'https://civitai.com';
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (cfg.civitaiApiKey) headers.Authorization = `Bearer ${cfg.civitaiApiKey}`;
      const res = await this.hubFetch(`${host}/api/v1/models/${idMatch[1]}`, {
        headers,
        timeoutMs: 14000
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { modelVersions?: Array<Record<string, any>> };
      const versions = Array.isArray(data.modelVersions) ? data.modelVersions : [];
      const opts: HubModelFileOption[] = [];
      const firstWords = Array.isArray(versions[0]?.trainedWords)
        ? versions[0].trainedWords.map(String)
        : [];
      for (const ver of versions.slice(0, 3)) {
        const verName = ver?.name ? `[${String(ver.name)}] ` : '';
        for (const f of Array.isArray(ver?.files) ? ver.files : []) {
          if (!f?.downloadUrl) continue;
          opts.push({
            id: String(f.id || f.name),
            name: `${verName}${String(f.name || card.name)}`,
            sizeBytes: typeof f.sizeKB === 'number' ? Math.round(f.sizeKB * 1024) : undefined,
            downloadUrl: String(f.downloadUrl),
            sha256: f.hashes?.SHA256 ? String(f.hashes.SHA256) : undefined,
            format: f.metadata?.format ? String(f.metadata.format) : undefined
          });
        }
      }
      if (firstWords.length > 0) {
        try {
          civitaiCatalogService.upsertOnlineHubCards([{ ...card, triggerWords: firstWords }]);
        } catch {
          // ignore cache sync errors
        }
      }
      return opts;
    }

    if (card.source === 'github') {
      const fullName = card.id.replace(/^github:/, '');
      const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
      if (cfg.githubToken) headers.Authorization = `Bearer ${cfg.githubToken}`;
      const res = await this.hubFetch(`https://api.github.com/repos/${fullName}/releases?per_page=3`, {
        headers,
        timeoutMs: 12000
      });
      if (!res.ok) return [];
      const releases = (await res.json()) as Array<{ assets?: Array<Record<string, any>> }>;
      const opts: HubModelFileOption[] = [];
      for (const rel of releases || []) {
        for (const asset of rel.assets || []) {
          const rawDl = String(asset.browser_download_url || '');
          if (!rawDl) continue;
          const prefix = cfg.githubMirrorPrefix.trim().replace(/\/+$/, '');
          const finalUrl = prefix ? `${prefix}/${rawDl}` : rawDl;
          opts.push({
            id: String(asset.id || asset.name),
            name: String(asset.name),
            sizeBytes: typeof asset.size === 'number' ? asset.size : undefined,
            downloadUrl: finalUrl
          });
        }
      }
      return opts;
    }

    return [];
  }

  listDownloads(): ModelDownloadTask[] {
    return Array.from(this.tasks.values()).sort((a, b) => b.startedAt - a.startedAt);
  }

  cancelDownload(taskId: string): boolean {
    const ctrl = this.abortControllers.get(taskId);
    if (ctrl) {
      ctrl.abort();
      this.abortControllers.delete(taskId);
    }
    const task = this.tasks.get(taskId);
    if (task && task.status === 'downloading') {
      task.status = 'canceled';
      this.onTaskUpdateFn({ ...task });
      return true;
    }
    return false;
  }

  async startDownload(payload: {
    card: HubModelCard;
    file: HubModelFileOption;
    category: ModelCategory;
    customSubfolder?: string;
    destRootOverride?: string;
  }): Promise<ModelDownloadTask> {
    const config = this.getConfigFn();
    const cfg = config.modelHub || DEFAULT_MODEL_HUB;
    const destDir = resolveModelDestDir(
      config,
      payload.category,
      payload.card.baseModel,
      payload.customSubfolder, payload.destRootOverride
    );
    fs.mkdirSync(destDir, { recursive: true });

    const cleanName = sanitizeSubpathSegment(path.basename(payload.file.name)) || 'model.safetensors';
    const destPath = path.join(destDir, cleanName);
    const partPath = `${destPath}.neko-part`;
    const taskId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const task: ModelDownloadTask = {
      id: taskId,
      filename: cleanName,
      source: payload.card.source,
      category: payload.category,
      destDir,
      destPath,
      url: payload.file.downloadUrl,
      totalBytes: payload.file.sizeBytes || 0,
      receivedBytes: 0,
      speedBytesPerSec: 0,
      status: 'downloading',
      startedAt: Date.now()
    };
    this.tasks.set(taskId, task);
    this.onTaskUpdateFn({ ...task });

    const controller = new AbortController();
    this.abortControllers.set(taskId, controller);

    void this.runDownloadStream(task, partPath, payload.card, cfg, controller);
    return { ...task };
  }

  private async runDownloadStream(
    task: ModelDownloadTask,
    partPath: string,
    card: HubModelCard,
    cfg: ModelHubConfig,
    controller: AbortController
  ): Promise<void> {
    try {
      let targetUrl = task.url;
      const headers: Record<string, string> = {};
      if (
        (card.source === 'huggingface' || card.source === 'hf_mirror') &&
        cfg.hfToken
      ) {
        headers.Authorization = `Bearer ${cfg.hfToken}`;
      } else if (card.source === 'github' && cfg.githubToken) {
        headers.Authorization = `Bearer ${cfg.githubToken}`;
      } else if (card.source === 'modelscope' && cfg.modelScopeToken) {
        headers.Authorization = `Bearer ${cfg.modelScopeToken}`;
      } else if (
        (card.source === 'civitai_green' || card.source === 'civitai_red') &&
        cfg.civitaiApiKey
      ) {
        const sep = targetUrl.includes('?') ? '&' : '?';
        targetUrl = `${targetUrl}${sep}token=${encodeURIComponent(cfg.civitaiApiKey)}`;
      }

      const streamController = new AbortController();
      const onUserAbort = () => streamController.abort();
      controller.signal.addEventListener('abort', onUserAbort, { once: true });
      let ws: fs.WriteStream | null = null;
      let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
      let streamError: Error | null = null;

      try {
        const res = await this.hubFetch(targetUrl, {
          headers,
          signal: streamController.signal,
          timeoutMs: 60000
        });
        if (!res.ok || !res.body) {
          throw new Error(`下载失败 HTTP ${res.status}`);
        }

        const contentLen = Number(res.headers.get('content-length') || '0');
        if (contentLen > 0) task.totalBytes = contentLen;

        ws = fs.createWriteStream(partPath);
        ws.on('error', (err) => {
          streamError = err instanceof Error ? err : new Error(String(err));
        });
        reader = res.body.getReader();
        let lastEmit = Date.now();
        let lastBytes = 0;

        while (true) {
          if (streamError) throw streamError;
          let stalled = false;
          const stallTimer = setTimeout(() => {
            stalled = true;
            streamController.abort();
          }, 45000);
          let readRes: ReadableStreamReadResult<Uint8Array>;
          try {
            readRes = await reader.read();
          } catch (readErr) {
            if (stalled && !controller.signal.aborted) {
              throw new Error('模型下载流 45 秒无数据响应（连接已卡顿）');
            }
            throw readErr;
          } finally {
            clearTimeout(stallTimer);
          }

          if (readRes.done) break;
          if (readRes.value) {
            const buf = Buffer.from(readRes.value);
            if (streamError) throw streamError;
            if (!ws.write(buf)) {
              await new Promise<void>((resolve, reject) => {
                const stream = ws!;
                const onDrain = () => {
                  cleanup();
                  resolve();
                };
                const onErr = (err: Error) => {
                  cleanup();
                  reject(err);
                };
                const onClose = () => {
                  cleanup();
                  reject(streamError || new Error('写入模型文件流意外关闭'));
                };
                const cleanup = () => {
                  stream.off('drain', onDrain);
                  stream.off('error', onErr);
                  stream.off('close', onClose);
                };
                stream.once('drain', onDrain);
                stream.once('error', onErr);
                stream.once('close', onClose);
              });
            }
            task.receivedBytes += buf.byteLength;
            const now = Date.now();
            if (now - lastEmit >= 250) {
              const dt = (now - lastEmit) / 1000;
              task.speedBytesPerSec = dt > 0 ? Math.round((task.receivedBytes - lastBytes) / dt) : 0;
              lastEmit = now;
              lastBytes = task.receivedBytes;
              this.onTaskUpdateFn({ ...task });
            }
          }
        }

        await new Promise<void>((resolve, reject) => {
          const stream = ws!;
          const onClose = () => {
            stream.off('error', onErr);
            if (streamError) reject(streamError);
            else resolve();
          };
          const onErr = (err: Error) => {
            stream.off('close', onClose);
            reject(err);
          };
          stream.once('close', onClose);
          stream.once('error', onErr);
          stream.end();
        });
        ws = null;
      } catch (innerErr) {
        try {
          await reader?.cancel();
        } catch {
          // ignore
        }
        if (ws && !ws.closed && !ws.destroyed) {
          await new Promise<void>((resolve) => {
            const stream = ws!;
            const done = () => {
              stream.off('close', done);
              stream.off('error', done);
              resolve();
            };
            stream.once('close', done);
            stream.once('error', done);
            stream.destroy();
          });
        }
        throw innerErr;
      } finally {
        controller.signal.removeEventListener('abort', onUserAbort);
      }

      if (fs.existsSync(task.destPath)) {
        fs.unlinkSync(task.destPath);
      }
      fs.renameSync(partPath, task.destPath);

      await this.saveSidecarMetadata(task.destPath, card, cfg);

      task.status = 'completed';
      task.speedBytesPerSec = 0;
      if (!task.totalBytes) task.totalBytes = task.receivedBytes;
      this.onTaskUpdateFn({ ...task });
      this.onDownloadCompleteFn({ ...task });
    } catch (err) {
      if (fs.existsSync(partPath)) {
        try {
          fs.unlinkSync(partPath);
        } catch {
          // ignore
        }
      }
      if (controller.signal.aborted) {
        task.status = 'canceled';
      } else {
        task.status = 'error';
        task.error = err instanceof Error ? err.message : String(err);
      }
      task.speedBytesPerSec = 0;
      this.onTaskUpdateFn({ ...task });
    } finally {
      this.abortControllers.delete(task.id);
    }
  }

  private async saveSidecarMetadata(
    destPath: string,
    card: Partial<HubModelCard>,
    cfg: ModelHubConfig
  ): Promise<void> {
    const extLen = path.extname(destPath).length;
    const stemPath = destPath.slice(0, destPath.length - extLen);
    const metaPath = `${stemPath}.neko-meta.json`;
    const metaObj = {
      name: card.name,
      source: card.source,
      sourceUrl: card.sourceUrl,
      author: card.author,
      baseModel: card.baseModel,
      triggerWords: card.triggerWords || [],
      tags: card.tags || [],
      license: card.license,
      description: card.description,
      updatedAt: new Date().toISOString()
    };
    try {
      fs.writeFileSync(metaPath, JSON.stringify(metaObj, null, 2), 'utf8');
    } catch {
      // ignore metadata write error
    }

    if (card.previewUrl && isAllowedImageHost(card.previewUrl)) {
      try {
        const imgRes = await this.hubFetch(card.previewUrl, { timeoutMs: 10000 }, cfg);
        if (imgRes.ok) {
          const buf = Buffer.from(await imgRes.arrayBuffer());
          fs.writeFileSync(`${stemPath}.preview.jpg`, buf);
        }
      } catch {
        // preview image is best-effort
      }
    }
  }

  async enrichLocalModelByHash(fullPath: string): Promise<{
    found: boolean;
    message: string;
    triggerWords?: string[];
    baseModel?: string;
    sourceUrl?: string;
  }> {
    if (!fullPath || !fs.existsSync(fullPath)) {
      throw new Error('本地模型文件不存在');
    }
    const sha256 = await new Promise<string>((resolve, reject) => {
      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(fullPath);
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('end', () => resolve(hash.digest('hex')));
      stream.on('error', reject);
    });

    const cfg = this.getHubCfg();
    const hosts = ['https://civitai.green', 'https://civitai.com'];
    for (const host of hosts) {
      try {
        const res = await this.hubFetch(`${host}/api/v1/model-versions/by-hash/${sha256}`, {
          headers: { Accept: 'application/json' },
          timeoutMs: 10000
        });
        if (!res.ok) continue;
        const ver = (await res.json()) as Record<string, any>;
        const images = Array.isArray(ver.images) ? ver.images : [];
        const previewImg = images.find((img: any) => !img?.nsfw) || images[0];
        const triggerWords = Array.isArray(ver.trainedWords) ? ver.trainedWords.map(String) : [];
        const baseModel = ver.baseModel ? String(ver.baseModel) : undefined;
        const sourceUrl = ver.modelId ? `${host}/models/${ver.modelId}` : undefined;

        await this.saveSidecarMetadata(
          fullPath,
          {
            name: ver.model?.name ? String(ver.model.name) : path.basename(fullPath),
            source: host.includes('green') ? 'civitai_green' : 'civitai_red',
            sourceUrl,
            baseModel,
            triggerWords,
            previewUrl: previewImg?.url ? String(previewImg.url) : undefined
          },
          cfg
        );
        return {
          found: true,
          message: `已匹配到元数据与触发词 (${triggerWords.length} 个)`,
          triggerWords,
          baseModel,
          sourceUrl
        };
      } catch {
        // try next host
      }
    }

    return {
      found: false,
      message: '未在 Civitai 绿站/主站匹配到该模型哈希（可能是自训练或国内专有模型）'
    };
  }

  async fetchHubImage(rawUrl: string): Promise<{
    status: number;
    contentType: string;
    body: Buffer;
  }> {
    const cfg = this.getConfigFn();
    const extraHosts: string[] = [];
    for (const urlStr of [cfg.recipeHallApiUrl, cfg.modelHub?.githubMirrorPrefix]) {
      if (!urlStr) continue;
      try {
        const u = new URL(urlStr.trim());
        if (u.hostname) extraHosts.push(u.hostname.toLowerCase());
      } catch {
        // ignore invalid user URL
      }
    }
    if (!isAllowedImageHost(rawUrl, extraHosts)) {
      return { status: 403, contentType: 'text/plain', body: Buffer.from('Disallowed host') };
    }
    const res = await this.hubFetch(rawUrl, { timeoutMs: 10000 });
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const body = Buffer.from(await res.arrayBuffer());
    return { status: res.status, contentType, body };
  }
}
