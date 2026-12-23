import { app, nativeTheme } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppearanceConfig,
  AppUpdateConfig,
  BaseModelRule,
  TelaConfig,
  ComfyConfig,
  CompletionSoundConfig,
  ModelHubConfig,
  PrivacyConfig,
  PrivacyMaskMode,
  ProxyMode,
  SplashConfig,
  ThemeTone,
  UpscaleConfig
} from '../shared/types';
import { DEFAULT_APP_UPDATE_REPO, normalizeRepoSlug } from './appUpdater';

export const DEFAULT_MODEL_HUB: ModelHubConfig = {
  proxyMode: 'system',
  proxyUrl: 'http://127.0.0.1:7890',
  bypassDomestic: true,
  preferHfMirror: true,
  githubMirrorPrefix: '',
  civitaiApiKey: '',
  hfToken: '',
  modelScopeToken: '',
  githubToken: '',
  allowCivitaiNsfw: false,
  organizeByBaseModel: false,
  favoriteModelIds: []
};

export function normalizeModelHubConfig(raw?: Partial<ModelHubConfig>): ModelHubConfig {
  const proxyMode: ProxyMode =
    raw?.proxyMode === 'direct' || raw?.proxyMode === 'custom' ? raw.proxyMode : 'system';
  return {
    proxyMode,
    proxyUrl: String(raw?.proxyUrl || DEFAULT_MODEL_HUB.proxyUrl).trim(),
    bypassDomestic: raw?.bypassDomestic !== undefined ? Boolean(raw.bypassDomestic) : true,
    preferHfMirror: raw?.preferHfMirror !== undefined ? Boolean(raw.preferHfMirror) : true,
    githubMirrorPrefix: String(raw?.githubMirrorPrefix || '').trim(),
    civitaiApiKey: String(raw?.civitaiApiKey || '').trim(),
    hfToken: String(raw?.hfToken || '').trim(),
    modelScopeToken: String(raw?.modelScopeToken || '').trim(),
    githubToken: String(raw?.githubToken || '').trim(),
    allowCivitaiNsfw: Boolean(raw?.allowCivitaiNsfw),
    organizeByBaseModel: Boolean(raw?.organizeByBaseModel),
    favoriteModelIds: Array.isArray(raw?.favoriteModelIds)
      ? raw.favoriteModelIds.map((id) => String(id)).filter(Boolean)
      : []
  };
}

const DEFAULT_COMPLETION_SOUND: CompletionSoundConfig = {
  enabled: true,
  volume: 0.45,
  tone: 'chime'
};

function normalizeCompletionSound(raw?: Partial<CompletionSoundConfig>): CompletionSoundConfig {
  const volume = raw?.volume;
  const tone = raw?.tone;
  return {
    enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULT_COMPLETION_SOUND.enabled,
    volume: typeof volume === 'number' && Number.isFinite(volume)
      ? Math.max(0, Math.min(1, volume)) : DEFAULT_COMPLETION_SOUND.volume,
    tone: tone === 'bell' || tone === 'soft' || tone === 'chime' ? tone : DEFAULT_COMPLETION_SOUND.tone
  };
}

const DEFAULT_APPEARANCE: AppearanceConfig = {
  fontPreset: 'system',
  customFontFamily: '',
  fontSize: 13,
  mode: 'preset',
  preset: 'pastel-sakura',
  themeTone: 'light',
  mediaPath: '',
  wallpaperTitle: '樱紫晴空',
  dimOpacity: 0.28,
  cardOpacity: 0.86,
  followSystemTheme: false,
  crystalMotionEnabled: false,
  userCustomized: false
};

export const DEFAULT_SPLASH: SplashConfig = {
  enabled: true,
  volume: 0.35
};

export const DEFAULT_UPSCALE: UpscaleConfig = {
  imageWorkflowPath: '',
  videoWorkflowPath: '',
  defaultScale: 2.0
};

export const DEFAULT_APP_UPDATE: AppUpdateConfig = {
  autoCheckOnStartup: true,
  repo: DEFAULT_APP_UPDATE_REPO
};

export const DEFAULT_PRIVACY: PrivacyConfig = {
  nsfwVaultEnabled: false,
  maskMode: 'off',
  autoMaskR18Outputs: true,
  nsfwModelIds: [],
  excludedNsfwModelIds: [],
  nsfwGalleryPaths: []
};

function normalizeModelAliases(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const cleanK = String(k || '').trim();
    const cleanV = String(v || '').trim();
    if (cleanK && cleanV) out[cleanK] = cleanV;
  }
  return out;
}

function normalizeAttentionBackend(v: unknown): 'auto' | 'pytorch' | 'ck_attention' {
  if (v === 'pytorch' || v === 'ck_attention') return v;
  return 'auto';
}

function dedupeStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item || '').trim();
    if (!clean) continue;
    const norm = clean.replace(/\\/g, '/').toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push(clean);
  }
  return out;
}

export function normalizePrivacyConfig(raw?: Partial<PrivacyConfig>): PrivacyConfig {
  const maskMode: PrivacyMaskMode =
    raw?.maskMode === 'veil' || raw?.maskMode === 'mosaic' ? raw.maskMode : 'off';
  return {
    nsfwVaultEnabled: Boolean(raw?.nsfwVaultEnabled),
    maskMode,
    autoMaskR18Outputs:
      raw?.autoMaskR18Outputs !== undefined ? Boolean(raw.autoMaskR18Outputs) : true,
    nsfwModelIds: dedupeStringList(raw?.nsfwModelIds),
    excludedNsfwModelIds: dedupeStringList(raw?.excludedNsfwModelIds),
    nsfwGalleryPaths: dedupeStringList(raw?.nsfwGalleryPaths)
  };
}

export function normalizeAppUpdateConfig(raw?: Partial<AppUpdateConfig>): AppUpdateConfig {
  return {
    autoCheckOnStartup: raw?.autoCheckOnStartup !== undefined ? Boolean(raw.autoCheckOnStartup) : true,
    repo: normalizeRepoSlug(raw?.repo)
  };
}

export function normalizeUpscaleConfig(raw?: Partial<UpscaleConfig>): UpscaleConfig {
  const rawScale = Number(raw?.defaultScale);
  const defaultScale = Number.isFinite(rawScale)
    ? Math.round(Math.max(1.0, Math.min(4.0, rawScale)) * 100) / 100
    : DEFAULT_UPSCALE.defaultScale;
  return {
    imageWorkflowPath: String(raw?.imageWorkflowPath || '').trim(),
    videoWorkflowPath: String(raw?.videoWorkflowPath || '').trim(),
    defaultScale
  };
}

export function normalizeSplashConfig(raw?: Partial<SplashConfig>): SplashConfig {
  const rawVol = raw?.volume;
  const parsedVol =
    rawVol !== undefined && Number.isFinite(Number(rawVol))
      ? Math.round(Math.max(0, Math.min(1, Number(rawVol))) * 100) / 100
      : DEFAULT_SPLASH.volume;
  return {
    enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : DEFAULT_SPLASH.enabled,
    volume: parsedVol
  };
}

const VALID_PRESETS = new Set([
  'starlight-cosmos',
  'aurora-crystal',
  'obsidian-prism',
  'dreamy-prism',
  'pastel-sakura',
  'pastel-lavender',
  'pastel-cloud',
  'nebula-dark',
  'aurora-dark',
  'charcoal-dark'
]);

function isDarkBgPreset(preset: string): boolean {
  return (
    preset === 'starlight-cosmos' ||
    preset === 'obsidian-prism' ||
    preset === 'dreamy-prism' ||
    preset === 'nebula-dark' ||
    preset === 'aurora-dark' ||
    preset === 'charcoal-dark'
  );
}

function normalizeAppearance(
  raw?: Partial<AppearanceConfig> & { mode?: string; blurPx?: unknown }
): AppearanceConfig {
  if (!raw) return { ...DEFAULT_APPEARANCE };
  if (String(raw.mode) === 'video') {
    return { ...DEFAULT_APPEARANCE };
  }
  const isLegacyDefault =
    raw.mode === 'preset' &&
    !raw.userCustomized &&
    (!raw.preset || !VALID_PRESETS.has(raw.preset));
  if (isLegacyDefault) {
    return { ...DEFAULT_APPEARANCE };
  }

  const followSystemTheme = Boolean(raw.followSystemTheme);
  let preset = raw.preset && VALID_PRESETS.has(raw.preset) ? raw.preset : 'pastel-sakura';
  let inferredTone: ThemeTone =
    raw.themeTone === 'dark' || raw.themeTone === 'light'
      ? raw.themeTone
      : isDarkBgPreset(preset)
        ? 'dark'
        : 'light';

  if (followSystemTheme) {
    const sysTone: ThemeTone = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
    inferredTone = sysTone;
    if (raw.mode !== 'image') {
      const presetIsDark = isDarkBgPreset(preset);
      if (sysTone === 'dark' && !presetIsDark) {
        preset = 'nebula-dark';
      } else if (sysTone === 'light' && presetIsDark) {
        preset = 'pastel-sakura';
      }
    }
  }

  return {
    fontPreset: typeof raw.fontPreset === 'string' &&
      ['system', 'yahei', 'source-han', 'harmony', 'rounded', 'kaiti', 'mono', 'custom'].includes(raw.fontPreset)
      ? raw.fontPreset : 'system',
    customFontFamily: typeof raw.customFontFamily === 'string'
      ? raw.customFontFamily.replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 80) : '',
    fontSize: raw.fontSize && [12, 13, 14, 15].includes(raw.fontSize) ? raw.fontSize : 13,
    mode: raw.mode === 'image' ? 'image' : 'preset',
    preset,
    themeTone: inferredTone,
    mediaPath: String(raw.mediaPath || ''),
    wallpaperTitle: String(raw.wallpaperTitle || DEFAULT_APPEARANCE.wallpaperTitle),
    dimOpacity:
      raw.dimOpacity !== undefined && Number.isFinite(Number(raw.dimOpacity))
        ? Number(raw.dimOpacity)
        : DEFAULT_APPEARANCE.dimOpacity,
    cardOpacity:
      raw.cardOpacity !== undefined && Number.isFinite(Number(raw.cardOpacity))
        ? Number(raw.cardOpacity)
        : DEFAULT_APPEARANCE.cardOpacity,
    followSystemTheme,
    userCustomized: Boolean(raw.userCustomized),
    crystalMotionEnabled: raw.crystalMotionEnabled === true
  };
}

let legacyUserDataMigrated = false;

function rewriteLegacyUserPresetPaths(
  metaPath: string,
  legacyDir: string,
  currentUserData: string
): void {
  try {
    if (!fs.existsSync(metaPath)) return;
    const raw = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (!Array.isArray(raw)) return;
    const oldRoot = path.resolve(legacyDir);
    const next = raw.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const fp = String((item as { filePath?: unknown }).filePath || '').trim();
      if (!fp) return item;
      const resolvedFp = path.resolve(fp);
      if (resolvedFp.toLowerCase().startsWith((oldRoot + path.sep).toLowerCase())) {
        const rel = path.relative(oldRoot, resolvedFp);
        return { ...item, filePath: path.join(currentUserData, rel) };
      }
      return item;
    });
    fs.writeFileSync(metaPath, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // ignore rewrite failures
  }
}

function migrateLegacyUserDataIfNeeded(): void {
  if (legacyUserDataMigrated) return;
  legacyUserDataMigrated = true;

  try {
    const currentUserData = app.getPath('userData');
    const targetCfg = path.join(currentUserData, 'workbench-config.json');
    if (fs.existsSync(targetCfg)) return;

    const roamingRoot = path.dirname(currentUserData);
    const currentName = path.basename(currentUserData);
    if (!fs.existsSync(roamingRoot)) return;

    const entries = fs.readdirSync(roamingRoot, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      if (ent.name === currentName) continue;
      if (!ent.name.endsWith('-neko-workbench')) continue;

      const legacyDir = path.join(roamingRoot, ent.name);
      const legacyCfg = path.join(legacyDir, 'workbench-config.json');
      if (!fs.existsSync(legacyCfg)) continue;

      fs.mkdirSync(currentUserData, { recursive: true });
      for (const file of [
        'workbench-config.json',
        'custom-recipes.json',
        'recipe-groups.json',
        'preset-covers.json',
        'user-presets.json',
        'user-prompt-library.json',
        'recent-imported.json'
      ]) {
        const srcFile = path.join(legacyDir, file);
        const dstFile = path.join(currentUserData, file);
        if (fs.existsSync(srcFile) && !fs.existsSync(dstFile)) {
          fs.copyFileSync(srcFile, dstFile);
        }
      }
      for (const folder of ['user-workflows', 'user-presets', 'recipe-previews']) {
        const srcSubDir = path.join(legacyDir, folder);
        const dstSubDir = path.join(currentUserData, folder);
        if (fs.existsSync(srcSubDir) && !fs.existsSync(dstSubDir)) {
          fs.cpSync(srcSubDir, dstSubDir, { recursive: true });
        }
      }
      rewriteLegacyUserPresetPaths(
        path.join(currentUserData, 'user-presets.json'),
        legacyDir,
        currentUserData
      );
      break;
    }
  } catch {
    // ignore migration failures
  }
}

function getConfigPath(): string {
  return path.join(app.getPath('userData'), 'workbench-config.json');
}

function resolvePythonInDir(comfyUiDir: string): string {
  const parent = path.dirname(comfyUiDir);
  const candidates = [
    path.join(comfyUiDir, '.venv', 'Scripts', 'python.exe'),
    path.join(parent, '.venv', 'Scripts', 'python.exe'),
    path.join(parent, 'python_embeded', 'python.exe'),
    path.join(comfyUiDir, 'python', 'python.exe'),
    path.join(comfyUiDir, 'venv', 'Scripts', 'python.exe'),
    path.join(parent, 'python', 'python.exe')
  ];
  for (const py of candidates) {
    if (fs.existsSync(py)) return py;
  }
  return 'python';
}

function buildDetectedFromComfyDir(comfyUiDir: string, installDir?: string): Partial<ComfyConfig> {
  const resolvedInstall = installDir || path.dirname(comfyUiDir);
  return {
    installDir: resolvedInstall,
    comfyUiDir,
    pythonPath: resolvePythonInDir(comfyUiDir),
    sharedModelsDir: '',
    inputDir: path.join(comfyUiDir, 'input'),
    outputDir: path.join(comfyUiDir, 'output')
  };
}

export function detectComfyDesktop(): Partial<ComfyConfig> {
  const appData = process.env.APPDATA || '';

  // 1. Comfy Desktop (installations.json + settings.json)
  if (appData) {
    const desktopDir = path.join(appData, 'Comfy Desktop');
    const instPath = path.join(desktopDir, 'installations.json');
    const settingsPath = path.join(desktopDir, 'settings.json');

    if (fs.existsSync(instPath)) {
      try {
        const raw = fs.readFileSync(instPath, 'utf8');
        const parsed = JSON.parse(raw);
        const items = Array.isArray(parsed) ? parsed : [parsed];

        for (const item of items) {
          if (!item || item.sourceId === 'cloud' || !item.installPath) continue;
          const installDir = String(item.installPath);
          const comfyUiDir = path.join(installDir, 'ComfyUI');
          if (!fs.existsSync(path.join(comfyUiDir, 'main.py'))) continue;

          const base = buildDetectedFromComfyDir(comfyUiDir, installDir);
          let sharedModelsDir = '';
          let inputDir = base.inputDir || path.join(comfyUiDir, 'input');
          let outputDir = base.outputDir || path.join(comfyUiDir, 'output');

          if (item.useSharedModels && fs.existsSync(settingsPath)) {
            try {
              const s = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
              if (s.inputDir && fs.existsSync(String(s.inputDir))) {
                inputDir = String(s.inputDir);
              }
              if (s.outputDir && fs.existsSync(String(s.outputDir))) {
                outputDir = String(s.outputDir);
              }
              const ownModels = path.join(comfyUiDir, 'models').replace(/[\\/]+$/, '');
              if (Array.isArray(s.modelsDirs)) {
                for (const md of s.modelsDirs) {
                  if (!md) continue;
                  const clean = String(md).replace(/[\\/]+$/, '');
                  if (clean !== ownModels && fs.existsSync(clean)) {
                    sharedModelsDir = clean;
                    break;
                  }
                }
              }
            } catch {
              // ignore malformed settings.json
            }
          }

          return { ...base, sharedModelsDir, inputDir, outputDir };
        }
      } catch {
        // continue to fallback checks
      }
    }

    // 2. Official ComfyUI Electron Desktop (%APPDATA%\ComfyUI\config.json)
    const officialCfgPath = path.join(appData, 'ComfyUI', 'config.json');
    if (fs.existsSync(officialCfgPath)) {
      try {
        const cfg = JSON.parse(fs.readFileSync(officialCfgPath, 'utf8')) as { basePath?: string };
        if (cfg.basePath) {
          const base = String(cfg.basePath);
          const candidates = [path.join(base, 'ComfyUI'), base];
          for (const c of candidates) {
            if (fs.existsSync(path.join(c, 'main.py'))) {
              return buildDetectedFromComfyDir(c, base);
            }
          }
        }
      } catch {
        // ignore
      }
    }
  }

  // 3. Common portable / aki / standalone ComfyUI folders across existing drives
  const roots: string[] = [];
  if (process.env.USERPROFILE) roots.push(process.env.USERPROFILE);
  for (const letter of ['C', 'D', 'E', 'F', 'G']) {
    const driveRoot = `${letter}:\\`;
    if (fs.existsSync(driveRoot)) roots.push(driveRoot);
  }

  for (const root of roots) {
    const directCandidates = [
      path.join(root, 'ComfyUI_windows_portable', 'ComfyUI'),
      path.join(root, 'ComfyUI'),
      path.join(root, 'AI', 'ComfyUI'),
      path.join(root, 'SD', 'ComfyUI')
    ];
    for (const c of directCandidates) {
      if (fs.existsSync(path.join(c, 'main.py'))) {
        return buildDetectedFromComfyDir(c);
      }
    }

    try {
      const entries = fs.readdirSync(root, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        if (!/^ComfyUI/i.test(ent.name)) continue;
        const dirPath = path.join(root, ent.name);
        if (fs.existsSync(path.join(dirPath, 'main.py'))) {
          return buildDetectedFromComfyDir(dirPath);
        }
        const nested = path.join(dirPath, 'ComfyUI');
        if (fs.existsSync(path.join(nested, 'main.py'))) {
          return buildDetectedFromComfyDir(nested, dirPath);
        }
      }
    } catch {
      // ignore permission errors on drive roots
    }
  }

  return {};
}

function getPresetPackBackupDir(): string {
  return path.join(app.getPath('userData'), 'preset-pack-backup');
}

function copyDirRecursiveSafe(src: string, dest: string): boolean {
  try {
    if (!fs.existsSync(src)) return false;
    fs.mkdirSync(dest, { recursive: true });
    for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
      const s = path.join(src, ent.name);
      const d = path.join(dest, ent.name);
      if (ent.isDirectory()) {
        copyDirRecursiveSafe(s, d);
      } else if (ent.isFile()) {
        fs.copyFileSync(s, d);
      }
    }
    return true;
  } catch {
    return false;
  }
}

function syncPresetPackBackup(dirPath: string): void {
  try {
    if (!dirPath || !fs.existsSync(path.join(dirPath, 'manifest.json'))) return;
    const backupDir = getPresetPackBackupDir();
    if (path.resolve(dirPath).toLowerCase() === path.resolve(backupDir).toLowerCase()) return;
    copyDirRecursiveSafe(dirPath, backupDir);
  } catch {
    // non-fatal backup sync
  }
}

export function resolvePrivateAddonDir(savedDir?: string): string {
  if (process.env.NEKO_WORKBENCH_PUBLIC_MODE === '1') {
    return '';
  }

  const envDir = process.env.NEKO_WORKBENCH_ADDON_DIR || process.env.NEKO_WORKBENCH_PRIVATE_ADDON;
  if (envDir && fs.existsSync(path.join(envDir, 'manifest.json'))) {
    syncPresetPackBackup(envDir);
    return envDir;
  }

  if (savedDir && fs.existsSync(path.join(savedDir, 'manifest.json'))) {
    syncPresetPackBackup(savedDir);
    return savedDir;
  }

  const userDataPack = path.join(app.getPath('userData'), 'preset-pack');
  if (fs.existsSync(path.join(userDataPack, 'manifest.json'))) {
    syncPresetPackBackup(userDataPack);
    return userDataPack;
  }

  if (app.isPackaged) {
    const packagedPack = path.join(path.dirname(process.execPath), 'preset-pack');
    if (fs.existsSync(path.join(packagedPack, 'manifest.json'))) {
      syncPresetPackBackup(packagedPack);
      return packagedPack;
    }

    const backupDir = getPresetPackBackupDir();
    if (fs.existsSync(path.join(backupDir, 'manifest.json'))) {
      if (copyDirRecursiveSafe(backupDir, packagedPack) && fs.existsSync(path.join(packagedPack, 'manifest.json'))) {
        return packagedPack;
      }
      return backupDir;
    }
  }

  return '';
}

function applyDerivedComfyPaths(cfg: ComfyConfig): ComfyConfig {
  const dir = typeof cfg.customExportDir === 'string' ? cfg.customExportDir.trim() : '';
  const customExportDir = path.isAbsolute(dir) ? path.normalize(dir) : '';
  cfg = {
    ...cfg, customExportDir,
    customExportMode: customExportDir && (cfg.customExportMode === 'move' || cfg.customExportMode === 'copy')
      ? cfg.customExportMode : 'off'
  };
  const comfyDir = String(cfg.comfyUiDir || '').trim();
  if (!comfyDir) return cfg;
  return {
    ...cfg,
    installDir: String(cfg.installDir || '').trim() || path.dirname(comfyDir),
    outputDir: String(cfg.outputDir || '').trim() || path.join(comfyDir, 'output'),
    inputDir: String(cfg.inputDir || '').trim() || path.join(comfyDir, 'input')
  };
}

function normalizeExtraModelDirs(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const trimmed = String(item || '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function normalizeFavoriteLoras(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const normalized = String(item || '')
      .replace(/\\/g, '/')
      .trim()
      .toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out;
}

export function normalizeBaseModelRules(raw: unknown): BaseModelRule[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: BaseModelRule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<BaseModelRule>;
    const name = String(obj.name || '').trim();
    if (!name) continue;
    const rawKeywords = Array.isArray(obj.keywords)
      ? obj.keywords
      : typeof (obj as { keywords?: unknown }).keywords === 'string'
        ? String((obj as { keywords?: unknown }).keywords).split(/[,，\n]/)
        : [];
    const keywords: string[] = [];
    const kwSeen = new Set<string>();
    for (const k of rawKeywords) {
      const clean = String(k || '').trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (kwSeen.has(lower)) continue;
      kwSeen.add(lower);
      keywords.push(clean);
    }
    if (keywords.length === 0) continue;
    let id = String(obj.id || '').trim() || `rule-${out.length + 1}`;
    if (seen.has(id)) id = `${id}-${out.length + 1}`;
    seen.add(id);
    out.push({
      id,
      name,
      keywords,
      enabled: obj.enabled !== false
    });
  }
  return out;
}

export function loadConfig(): ComfyConfig {
  migrateLegacyUserDataIfNeeded();
  const detected = detectComfyDesktop();
  const defaults: ComfyConfig = {
    installDir: detected.installDir || '',
    comfyUiDir: detected.comfyUiDir || '',
    danbooruDbPath: '',
    pythonPath: detected.pythonPath || '',
    sharedModelsDir: detected.sharedModelsDir || '',
    extraModelDirs: [],
    inputDir: detected.inputDir || '',
    outputDir: detected.outputDir || '',
    customExportDir: '',
    customExportMode: 'off',
    launchProfile: '8g_main',
    preferredPort: 8188,
    privateAddonDir: '',
    minimizeToTrayOnClose: false,
    showNsfwPromptTags: false,
    showMascot: true,
    favoriteLoras: [],
    recipeHallRepo: '',
    recipeHallApiUrl: '',
    recipeHallToken: '',
    baseModelRules: [],
    privacy: { ...DEFAULT_PRIVACY },
    visionApi: {
      enabled: false,
      baseUrl: '',
      apiKey: '',
      model: ''
    },
    mcpServer: {
      enabled: true,
      port: 18188
    },
    tela: normalizeTela(),
    modelHub: { ...DEFAULT_MODEL_HUB },
    appearance: { ...DEFAULT_APPEARANCE },
    completionSound: { ...DEFAULT_COMPLETION_SOUND },
    splash: { ...DEFAULT_SPLASH },
    upscale: { ...DEFAULT_UPSCALE },
    appUpdate: { ...DEFAULT_APP_UPDATE }
  };

  const configPath = getConfigPath();
  let saved: Partial<ComfyConfig> = {};
  if (fs.existsSync(configPath)) {
    try {
      saved = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    } catch {
      saved = {};
    }
  }

  const savedComfyValid = Boolean(
    saved.comfyUiDir && fs.existsSync(path.join(saved.comfyUiDir, 'main.py'))
  );

  const merged: ComfyConfig = {
    installDir: (savedComfyValid ? saved.installDir : '') || defaults.installDir,
    comfyUiDir: (savedComfyValid ? saved.comfyUiDir : '') || defaults.comfyUiDir,
    danbooruDbPath: saved.danbooruDbPath || '',
    pythonPath: (savedComfyValid ? saved.pythonPath : '') || defaults.pythonPath,
    sharedModelsDir: (savedComfyValid ? saved.sharedModelsDir : '') || defaults.sharedModelsDir,
    extraModelDirs: normalizeExtraModelDirs(saved.extraModelDirs),
    customExportDir: saved.customExportDir,
    customExportMode: saved.customExportMode,
    inputDir: (savedComfyValid ? saved.inputDir : '') || defaults.inputDir,
    outputDir: (savedComfyValid ? saved.outputDir : '') || defaults.outputDir,
    launchProfile: saved.launchProfile === '6g_ultra' ? '6g_ultra' : '8g_main',
    preferredPort: Number(saved.preferredPort) || 8188,
    loraFamilyOverrides: normalizeModelAliases(saved.loraFamilyOverrides),
    attentionBackend: normalizeAttentionBackend(saved.attentionBackend),
    reserveVramGb: Number.isFinite(Number(saved.reserveVramGb)) ? Math.max(0, Number(saved.reserveVramGb)) : 0,
    extraLaunchArgs: String(saved.extraLaunchArgs || '').trim(),
    modelAliases: normalizeModelAliases(saved.modelAliases),
    privateAddonDir: resolvePrivateAddonDir(saved.privateAddonDir),
    minimizeToTrayOnClose: Boolean(saved.minimizeToTrayOnClose),
    showNsfwPromptTags: Boolean(saved.showNsfwPromptTags),
    showMascot: saved.showMascot !== undefined ? Boolean(saved.showMascot) : true,
    favoriteLoras: normalizeFavoriteLoras(saved.favoriteLoras),
    recipeHallRepo: String(saved.recipeHallRepo || '').trim(),
    recipeHallApiUrl: String(saved.recipeHallApiUrl || '').trim(),
    recipeHallToken: String(saved.recipeHallToken || '').trim(),
    baseModelRules: normalizeBaseModelRules(saved.baseModelRules),
    privacy: normalizePrivacyConfig(saved.privacy),
    visionApi: {
      enabled: Boolean(saved.visionApi?.enabled),
      baseUrl: String(saved.visionApi?.baseUrl || ''),
      apiKey: String(saved.visionApi?.apiKey || ''),
      model: String(saved.visionApi?.model || '')
    },
    mcpServer: {
      enabled: saved.mcpServer?.enabled !== undefined ? Boolean(saved.mcpServer.enabled) : true,
      port: Number(saved.mcpServer?.port) > 0 ? Number(saved.mcpServer?.port) : 18188
    },
    tela: normalizeTela(saved.tela),
    modelHub: normalizeModelHubConfig(saved.modelHub),
    appearance: normalizeAppearance(saved.appearance),
    completionSound: normalizeCompletionSound(saved.completionSound),
    splash: normalizeSplashConfig(saved.splash),
    upscale: normalizeUpscaleConfig(saved.upscale),
    appUpdate: normalizeAppUpdateConfig(saved.appUpdate)
  };

  return applyDerivedComfyPaths(merged);
}

export function saveConfig(next: ComfyConfig): ComfyConfig {
  const configPath = getConfigPath();
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  const normalized: ComfyConfig = applyDerivedComfyPaths({
    ...next,
    attentionBackend: normalizeAttentionBackend(next.attentionBackend),
    reserveVramGb: Number.isFinite(Number(next.reserveVramGb)) ? Math.max(0, Number(next.reserveVramGb)) : 0,
    extraLaunchArgs: String(next.extraLaunchArgs || '').trim(),
    loraFamilyOverrides: normalizeModelAliases(next.loraFamilyOverrides),
    modelAliases: normalizeModelAliases(next.modelAliases),
    extraModelDirs: normalizeExtraModelDirs(next.extraModelDirs),
    privateAddonDir: resolvePrivateAddonDir(next.privateAddonDir),
    showNsfwPromptTags: Boolean(next.showNsfwPromptTags),
    showMascot: next.showMascot !== undefined ? Boolean(next.showMascot) : true,
    favoriteLoras: normalizeFavoriteLoras(next.favoriteLoras),
    recipeHallRepo: String(next.recipeHallRepo || '').trim(),
    recipeHallApiUrl: String(next.recipeHallApiUrl || '').trim(),
    recipeHallToken: String(next.recipeHallToken || '').trim(),
    baseModelRules: normalizeBaseModelRules(next.baseModelRules),
    privacy: normalizePrivacyConfig(next.privacy),
    visionApi: {
      enabled: Boolean(next.visionApi?.enabled),
      baseUrl: String(next.visionApi?.baseUrl || '').trim(),
      apiKey: String(next.visionApi?.apiKey || '').trim(),
      model: String(next.visionApi?.model || '').trim()
    },
    mcpServer: {
      enabled: next.mcpServer?.enabled !== undefined ? Boolean(next.mcpServer.enabled) : true,
      port:
        Number(next.mcpServer?.port) >= 1024 && Number(next.mcpServer?.port) <= 65535
          ? Math.floor(Number(next.mcpServer?.port))
          : 18188
    },
    tela: normalizeTela(next.tela),
    modelHub: normalizeModelHubConfig(next.modelHub),
    appearance: normalizeAppearance(next.appearance),
    completionSound: normalizeCompletionSound(next.completionSound),
    splash: normalizeSplashConfig(next.splash),
    upscale: normalizeUpscaleConfig(next.upscale),
    appUpdate: normalizeAppUpdateConfig(next.appUpdate)
  });
  fs.writeFileSync(configPath, JSON.stringify(normalized, null, 2), 'utf8');
  return normalized;
}

function normalizeTela(value?: Partial<TelaConfig>): TelaConfig {
  return {
    mountRoot: '', exePath: '', ffmpegDir: '', modelsDir: '', spillDir: '', outputDir: '',
    ...value, mode: value?.mode === 'render' ? 'render' : 'serve',
    idleUnloadSeconds: value?.idleUnloadSeconds ?? 120,
    defaultVramBudget: value?.defaultVramBudget ?? '4gb',
    defaultRamBudgetGb: value?.defaultRamBudgetGb ?? 18
  };
}
