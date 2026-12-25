export type LaunchProfile = '8g_main' | '6g_ultra';
export type BuiltinThemeBg =
  | 'starlight-cosmos'
  | 'obsidian-prism'
  | 'aurora-crystal'
  | 'dreamy-prism'
  | 'pastel-sakura'
  | 'pastel-lavender'
  | 'pastel-cloud'
  | 'nebula-dark'
  | 'aurora-dark'
  | 'charcoal-dark';
export type ThemeTone = 'light' | 'dark';
export type WorkflowCategory = 'txt2img' | 'img2img' | 'edit' | 'replace' | 'video' | 'moss';

export interface AppearanceConfig {
  fontPreset?: 'system' | 'yahei' | 'source-han' | 'harmony' | 'rounded' | 'kaiti' | 'mono' | 'custom';
  customFontFamily?: string;
  fontSize?: 12 | 13 | 14 | 15;
  mode: 'preset' | 'image';
  preset: BuiltinThemeBg;
  themeTone: ThemeTone;
  mediaPath: string;
  wallpaperTitle: string;
  dimOpacity: number;
  cardOpacity: number;
  followSystemTheme?: boolean;
  userCustomized?: boolean;
  crystalMotionEnabled?: boolean;
}

export interface SplashConfig {
  enabled: boolean;
  volume: number;
}

export interface UpscaleConfig {
  imageWorkflowPath: string;
  videoWorkflowPath: string;
  defaultScale: number;
}

export interface AppUpdateConfig {
  autoCheckOnStartup: boolean;
  repo: string;
}

export interface ComfyLiveObjectInfo {
  unetNames: string[];
  ckptNames: string[];
  clipNames?: string[];
  vaeNames?: string[];
  loraNames: string[];
  samplers: string[];
  schedulers: string[];
  resolutionAspectRatios: string[];
  resolutionMegapixels: string[];
  comfyVersion?: string;
  hasNativeSeedVR2: boolean;
  hasNativeVideoUpscale: boolean;
}

export interface SplashVideoItem {
  id: string;
  filename: string;
  url: string;
}

export type ModelHubSourceId =
  | 'modelscope'
  | 'hf_mirror'
  | 'huggingface'
  | 'civitai_green'
  | 'civitai_red'
  | 'github';

export type ProxyMode = 'system' | 'direct' | 'custom';

export interface ModelHubConfig {
  proxyMode: ProxyMode;
  proxyUrl: string;
  bypassDomestic: boolean;
  preferHfMirror: boolean;
  githubMirrorPrefix: string;
  civitaiApiKey: string;
  hfToken: string;
  modelScopeToken: string;
  githubToken: string;
  allowCivitaiNsfw: boolean;
  organizeByBaseModel: boolean;
  favoriteModelIds: string[];
}

export interface BaseModelRule {
  id: string;
  name: string;
  keywords: string[];
  enabled?: boolean;
}

export type PrivacyMaskMode = 'off' | 'veil' | 'mosaic';

export interface PrivacyConfig {
  nsfwVaultEnabled: boolean;
  maskMode: PrivacyMaskMode;
  autoMaskR18Outputs: boolean;
  nsfwModelIds: string[];
  excludedNsfwModelIds?: string[];
  nsfwGalleryPaths: string[];
}

export type CompletionSoundTone = 'chime' | 'bell' | 'soft';

export interface CompletionSoundConfig {
  enabled: boolean;
  volume: number;
  tone: CompletionSoundTone;
}

export interface DanbooruStatus {
  path: string;
  characters: number;
  artists: number;
  tags: number;
}
export interface DanbooruQuery {
  kind: 'character' | 'artist' | 'tag' | 'combo';
  query?: string;
}
export interface DanbooruEntry {
  kind: 'character' | 'artist' | 'tag';
  name: string;
  tag: string;
  series?: string;
  core?: string;
  count: number;
}

export interface TelaConfig {
  mountRoot: string;
  exePath: string;
  ffmpegDir: string;
  modelsDir: string;
  spillDir: string;
  outputDir: string;
  mode: 'serve' | 'render';
  idleUnloadSeconds: number;
  defaultVramBudget: '3gb' | '4gb' | '6gb';
  defaultRamBudgetGb: number;
  checkpointPath?: string;
  refCheckpointPath?: string;
  textEncoderPath?: string;
  dwdAdapterPath?: string;
  turboLoraPath?: string;
}

export interface TelaRequest {
  mode: 't2va' | 'fl2va' | 'ref2va' | 'relay' | 'upscale';
  prompt: string;
  inputVideo?: string;
  loras?: Array<{ path: string; weight?: number; mode?: 'branch' | 'fold' | 'ref' }>;
  firstFrame?: string;
  refImage?: string;
  preset?: 'preview' | 'default' | 'stream' | 'hd' | 'turbo';
  width?: number;
  height?: number;
  durationSec?: number;
  enableRelayVsr?: boolean;
  audioMode?: 'generate' | 'none' | 'file';
  audioPath?: string;
  audioRange?: string;
}

export interface ComfyConfig {
  tela?: TelaConfig;
  danbooruDbPath?: string;
  completionSound?: CompletionSoundConfig;
  installDir: string;
  comfyUiDir: string;
  pythonPath: string;
  sharedModelsDir: string;
  extraModelDirs?: string[];
  inputDir: string;
  outputDir: string;
  customExportDir?: string;
  customExportMode?: 'off' | 'move' | 'copy';
  gallerySource?: 'output' | 'custom';
  launchProfile: LaunchProfile;
  preferredPort: number;
  loraFamilyOverrides?: Record<string, string>;
  attentionBackend?: 'auto' | 'pytorch' | 'ck_attention';
  reserveVramGb?: number;
  extraLaunchArgs?: string;
  modelAliases?: Record<string, string>;
  privateAddonDir: string;
  minimizeToTrayOnClose: boolean;
  showNsfwPromptTags: boolean;
  showMascot: boolean;
  favoriteLoras?: string[];
  recipeHallRepo?: string;
  recipeHallApiUrl?: string;
  recipeHallToken?: string;
  baseModelRules?: BaseModelRule[];
  privacy?: PrivacyConfig;
  visionApi?: {
    enabled: boolean;
    baseUrl: string;
    apiKey: string;
    model: string;
  };
  mcpServer?: McpServerConfig;
  modelHub?: ModelHubConfig;
  appearance: AppearanceConfig;
  splash?: SplashConfig;
  upscale?: UpscaleConfig;
  appUpdate?: AppUpdateConfig;
}

export interface McpServerConfig {
  enabled: boolean;
  port: number;
}

export interface McpServerInfo {
  enabled: boolean;
  running: boolean;
  port: number;
  httpUrl: string;
  stdioCommand: string;
  stdioArgs: string[];
  stdioEnv?: Record<string, string>;
  tools: Array<{ name: string; description: string }>;
  error?: string;
}

export interface McpK2EditorialInput {
  vaultRecipe?: LoraRecipe | null;
  preferredLora?: string;
  preferredLoraStrength?: number;
  charId?: string;
  customCharacter?: string;
  motifId?: string;
  aspect?: string;
  costume?: string;
  item?: string;
  noText?: boolean;
  builtPrompt?: string;
}

export interface McpUiCommand {
  layoutSize?: [number, number];
  tab?: 'create' | 'video' | 'interrogate' | 'vault' | 'community' | 'recipes' | 'gallery' | 'models';
  presetId?: string;
  workflowPath?: string;
  positivePrompt?: string;
  negativePrompt?: string;
  promptMode?: 'replace' | 'append' | 'style';
  recipe?: LoraRecipe;
  k2Editorial?: McpK2EditorialInput;
  notice?: string;
}

export type AgentClientId = 'dsh' | 'codex' | 'grok-bot' | 'claude-code' | 'cursor' | 'claude-desktop';

export interface AgentClientStatus {
  id: AgentClientId;
  name: string;
  description: string;
  transport: 'streamable-http' | 'stdio';
  configPath: string;
  skillPath?: string;
  detected: boolean;
  installed: boolean;
  skillInstalled?: boolean;
  copyOnly?: boolean;
  manualConfigJson?: string;
  manualStdioJson?: string;
  restartHint: string;
}

export interface AgentClientInstallResult {
  ok: boolean;
  clientId: AgentClientId;
  message: string;
  backupPath?: string;
  skillPath?: string;
  status: AgentClientStatus;
}

export interface RunHistoryItem {
  id: string;
  presetName: string;
  status: 'running' | 'done' | 'error';
  startedAt: number;
  elapsedSec?: number;
  stepText?: string;
}

export interface EnvDiagnostic {
  id: string;
  title: string;
  status: 'ok' | 'warn' | 'error';
  summary: string;
  detail?: string;
  fixHint?: string;
}

export interface ComfyStatus {
  state: 'stopped' | 'starting' | 'running' | 'attached' | 'error';
  pid: number | null;
  port: number;
  baseUrl: string;
  message: string;
  queueRemaining: number;
}

export interface GpuTelemetry {
  available: boolean;
  gpuName: string;
  vramUsedMiB: number;
  vramTotalMiB: number;
  gpuUtilPct: number;
  ramUsedMiB: number;
  ramTotalMiB: number;
  timestamp: number;
}

export interface LoraCatalogEntry {
  index: number;
  lora: string;
  category: string;
  styleNote: string;
  minWeight: number;
  maxWeight: number;
  triggerWords?: string;
  warning?: string;
  exclusiveGroup?: string;
}

export interface LoraRecipeItem {
  index: number;
  lora: string;
  strength: number;
}

export interface LoraRecipe {
  id: string;
  name: string;
  targetFamily: 'krea2' | 'moss';
  baseModel?: string;
  description: string;
  items: LoraRecipeItem[];
  samplePrompt?: string;
  group?: string;
  pinned?: boolean;
  previewImage?: string;
  previewImages?: string[];
  author?: string;
  tags?: string[];
}

export interface CustomRecipe extends LoraRecipe {
  createdAt: number;
  updatedAt?: number;
  presetId?: string;
  presetName?: string;
  prompt?: string;
  notes?: string;
}

export type CommunityEntryKind = 'recipe' | 'workflow' | 'prompt';

export interface OnlineRecipeHallEntry extends LoraRecipe {
  entryKind?: CommunityEntryKind;
  previewUrl?: string;
  sourceUrl?: string;
  publishedAt?: string;
  workflowHint?: string;
  workflowUrl?: string;
  workflowJson?: Record<string, unknown>;
  workflowCategory?: WorkflowCategory;
  requiredModels?: string[];
  nodeCount?: number;
  promptKind?: UserPromptKind;
  promptCategory?: string;
  negativePrompt?: string;
  aspectRatio?: string;
  likes?: number;
  downloads?: number;
  nsfw?: boolean;
}

export interface OnlineRecipeHallResult {
  ok: boolean;
  repo: string;
  sourceUrl: string;
  entries: OnlineRecipeHallEntry[];
  fetchedAt: number;
  fromCache?: boolean;
  notPublishedYet?: boolean;
  message?: string;
  sourceMode?: 'api' | 'github';
  mirrorUsed?: string;
}

export interface RecipeHallSubmissionPayload {
  entryKind?: CommunityEntryKind;
  name: string;
  targetFamily: 'krea2' | 'moss';
  baseModel?: string;
  description: string;
  items: LoraRecipeItem[];
  samplePrompt?: string;
  group?: string;
  author: string;
  tags?: string[];
  workflowHint?: string;
  workflowJson?: Record<string, unknown>;
  workflowCategory?: WorkflowCategory;
  requiredModels?: string[];
  nodeCount?: number;
  promptKind?: UserPromptKind;
  promptCategory?: string;
  negativePrompt?: string;
  aspectRatio?: string;
  nsfw?: boolean;
  previewImagePath?: string;
  previewUrl?: string;
}

export interface PreparedCommunityWorkflow {
  sanitizedWorkflow: Record<string, unknown>;
  report: SanitizeReport;
  requiredModels: string[];
  nodeCount: number;
  baseModel?: string;
  category?: WorkflowCategory;
  positivePrompt?: string;
  negativePrompt?: string;
}

export interface RecipeHallSubmitResult {
  ok: boolean;
  mode: 'api' | 'github-issue-api' | 'github-issue-browser';
  issueUrl?: string;
  entryId?: string;
  message: string;
}

export interface PendingHallSubmission {
  id: string;
  issueNumber?: number;
  title: string;
  issueUrl?: string;
  submittedBy: string;
  createdAt: string;
  sourceMode: 'github' | 'api';
  entry: OnlineRecipeHallEntry | null;
  parseError?: string;
}

export interface RecipeImportResult {
  canceled: boolean;
  importedCount: number;
  skippedCount: number;
  recipes: CustomRecipe[];
  groups: string[];
}

export interface WorkflowPreset {
  id: string;
  name: string;
  family: 'krea2' | 'moss' | 'h3' | 'generic' | string;
  baseModel?: string;
  defaultModelFile?: string;
  category?: WorkflowCategory;
  tags?: string[];
  badge: string;
  description: string;
  filePath: string;
  source: 'core' | 'builtin' | 'private' | 'imported';
  notes?: string[];
  loraCatalogId?: string;
  readonly licenseTag?: string;
  readonly licenseNotice?: string;
  readonly hardwareAlert?: string;
}

export interface PowerLoraSlot {
  index: number;
  on: boolean;
  lora: string;
  strength: number;
  strengthTwo: number | null;
}

export interface SaveTempMaskPngPayload {
  dataUrl: string;
  sourceName?: string;
}

export interface SavedTempMaskPng {
  filePath: string;
  filename: string;
  dataUrl: string;
}

export type EditableControl =
  | {
      kind: 'prompt';
      nodeId: string;
      title: string;
      isNegative: boolean;
      text: string;
      isTemplate?: boolean;
      field?: 'text' | 'value' | 'prompt' | 'negative_prompt';
    }
  | {
      kind: 'seed';
      nodeId: string;
      title: string;
      field: 'noise_seed' | 'seed';
      seed: number;
      controlAfterGenerate: string;
    }
  | {
      kind: 'video';
      nodeId: string;
      title: string;
      filename: string;
      nodeType?: 'VHS_LoadVideo' | 'LoadVideo';
      field?: 'video' | 'file';
    }
  | {
      kind: 'model';
      nodeId: string;
      title: string;
      nodeType: string;
      modelName: string;
      weightDtype?: string;
      fieldName?: string;
      modelBucket?: 'diffusion' | 'checkpoints' | 'text_encoders' | 'vae';
      secondaryFieldName?: string;
      secondaryModelName?: string;
      clipType?: string;
    }
  | {
      kind: 'dimensions';
      nodeId: string;
      title: string;
      width: number;
      height: number;
      batchSize: number;
    }
  | {
      kind: 'resolution';
      nodeId: string;
      title: string;
      aspectRatio: string;
      megapixels: string;
      divisibleBy: string;
      aspectOptions?: string[];
      megapixelOptions?: string[];
    }
  | {
      kind: 'sampler';
      nodeId: string;
      title: string;
      seed: number;
      controlAfterGenerate: string;
      steps: number;
      cfg: number;
      samplerName: string;
      scheduler: string;
      denoise: number;
      passLabel?: string;
      groupTitle?: string;
    }
  | {
      kind: 'boolean';
      nodeId: string;
      title: string;
      value: boolean;
    }
  | {
      kind: 'number';
      nodeId: string;
      title: string;
      field: string;
      value: number;
      min: number;
      max: number;
      step: number;
      extraFields?: Record<string, string>;
    }
  | {
      kind: 'image';
      nodeId: string;
      title: string;
      filename: string;
      optional?: boolean;
      defaultDisabled?: boolean;
      refSlotIndex?: number;
    }
  | {
      kind: 'save_prefix';
      nodeId: string;
      title: string;
      prefix: string;
    }
  | {
      kind: 'lora_panel';
      nodeId: string;
      title: string;
      slots: PowerLoraSlot[];
      loaderKind?: 'rgthree' | 'lora_manager';
    }
  | {
      kind: 'lora_single';
      nodeId: string;
      title: string;
      nodeType: 'LoraLoader' | 'LoraLoaderModelOnly';
      loraName: string;
      strengthModel: number;
      strengthClip?: number;
    }
  | {
      kind: 'pose_studio';
      nodeId: string;
      title: string;
      capturedImage: string;
      viewWidth?: number;
      viewHeight?: number;
      poseSummary?: string;
    }
  | {
      kind: 'dynamic_node';
      nodeId: string;
      nodeType: string;
      title: string;
      groupTitle?: string;
      stage: DynamicNodeStage;
      fields: DynamicWidgetField[];
    };

export type DynamicNodeStage =
  | 'input'
  | 'prompt'
  | 'model'
  | 'sampling'
  | 'control'
  | 'post'
  | 'other';

export interface DynamicWidgetField {
  name: string;
  label: string;
  widgetIndex: number;
  valueType: 'COMBO' | 'INT' | 'FLOAT' | 'BOOLEAN' | 'STRING';
  value: string | number | boolean;
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  multiline?: boolean;
}

export type InterrogateMode = 'full' | 'style' | 'character';

export interface LocalInterrogatorBackend {
  id: string;
  nodeType: string;
  label: string;
  kind: 'tagger' | 'vlm';
  supportsStyleSplit: boolean;
  supportsCustomPrompt: boolean;
  defaultModel?: string;
  models?: string[];
}

export interface InterrogateResult {
  source: 'png_meta' | 'comfy_local' | 'vision_api';
  backendLabel: string;
  rawText: string;
  styleTags: string[];
  subjectTags: string[];
  styleDescription?: string;
  subjectDescription?: string;
  negativePrompt?: string;
  elapsedSec?: number;
}

export type PresetCoverMap = Record<string, string>;

export interface WorkflowOverrides {
  loraPanels?: Record<string, PowerLoraSlot[]>;
  [nodeId: string]: Record<string, any> | undefined;
}

export interface OutputImageRef {
  filename: string;
  subfolder: string;
  type: string;
  url: string;
  fullPath?: string;
}

export interface GenerationEvent {
  type: 'status' | 'executing' | 'progress' | 'preview' | 'executed' | 'error' | 'completed';
  promptId?: string;
  nodeId?: string | null;
  nodeTitle?: string;
  value?: number;
  max?: number;
  dataUrl?: string;
  images?: OutputImageRef[];
  error?: string;
  elapsedSec?: number;
  peakVramMiB?: number;
  interrupted?: boolean;
}

export interface GalleryItem {
  filename: string;
  subfolder: string;
  fullPath: string;
  sizeBytes: number;
  mtimeMs: number;
  ext: string;
  isVideo?: boolean;
  hasPromptMeta: boolean;
  hasWorkflowMeta: boolean;
}

export type ModelCategory =
  | 'diffusion'
  | 'checkpoints'
  | 'loras'
  | 'text_encoders'
  | 'vae'
  | 'controlnet'
  | 'upscale'
  | 'other';

export interface ModelFileItem {
  id: string;
  name: string;
  relativePath: string;
  fullPath: string;
  dirPath: string;
  category: ModelCategory;
  folderName: string;
  sizeBytes: number;
  mtimeMs: number;
  previewPath?: string;
  rootLabel: string;
  baseModel?: string;
  matchedRuleName?: string;
  sameNameCount?: number;
  sameNamePaths?: string[];
  triggerWords?: string[];
  source?: ModelHubSourceId | 'local';
  sourceUrl?: string;
  author?: string;
  license?: string;
  description?: string;
  tags?: string[];
  subfolder?: string;
  autoDetectedNsfw?: boolean;
}

export interface HubModelFileOption {
  id: string;
  name: string;
  sizeBytes?: number;
  downloadUrl: string;
  sha256?: string;
  format?: string;
}

export interface HubModelCard {
  id: string;
  source: ModelHubSourceId;
  name: string;
  author: string;
  category: ModelCategory;
  baseModel?: string;
  description: string;
  previewUrl?: string;
  sourceUrl: string;
  downloads?: number;
  likes?: number;
  triggerWords: string[];
  tags: string[];
  license?: string;
  nsfw?: boolean;
  files: HubModelFileOption[];
}

export interface HubSearchParams {
  source: ModelHubSourceId;
  query: string;
  category?: 'all' | ModelCategory;
  baseModel?: string;
  sort?: 'hot' | 'downloads' | 'newest';
  page?: number;
  includeNsfw?: boolean;
}

export interface HubSearchResult {
  source: ModelHubSourceId;
  items: HubModelCard[];
  hasMore: boolean;
  error?: string;
}

export interface HubConnectivityItem {
  source: ModelHubSourceId;
  name: string;
  host: string;
  proxyNeed: 'direct' | 'recommended' | 'required';
  proxyHint: string;
  usesProxy: boolean;
  ok: boolean;
  statusCode?: number;
  latencyMs?: number;
  error?: string;
}

export interface ModelDownloadTask {
  id: string;
  filename: string;
  source: ModelHubSourceId;
  category: ModelCategory;
  destDir: string;
  destPath: string;
  url: string;
  totalBytes: number;
  receivedBytes: number;
  speedBytesPerSec: number;
  status: 'queued' | 'downloading' | 'completed' | 'error' | 'canceled';
  error?: string;
  startedAt: number;
}

export interface ModelScanResult {
  totalFiles: number;
  totalBytes: number;
  roots: Array<{ label: string; path: string; exists: boolean }>;
  items: ModelFileItem[];
  categoryCounts: Record<string, number>;
  categoryBytes: Record<string, number>;
}

export interface WorkflowModelDep {
  nodeId: string;
  nodeTitle: string;
  nodeType: string;
  category: ModelCategory;
  filename: string;
  active: boolean;
}

export interface WorkflowDepCheckItem extends WorkflowModelDep {
  found: boolean;
  matchedPath?: string;
  suggestedMatch?: string;
}

export interface SanitizeReport {
  removedPrivateLoras: string[];
  scrubbedPathCount: number;
  warnings: string[];
  modelChecklistMarkdown: string;
}

export interface GalleryMetadata {
  sourceEngine?: string;
  rawParameters?: string;
  modelHash?: string;
  extraBaseModels?: string[];
  filename: string;
  promptJson: Record<string, unknown> | null;
  workflowJson: Record<string, unknown> | null;
  positivePrompts: string[];
  negativePrompt?: string;
  seed?: number;
  imageWidth?: number;
  imageHeight?: number;
  unet?: string;
  clip?: string;
  vae?: string;
  steps?: number;
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  loras?: Array<{ lora: string; strength: number }>;
  k2Char?: string;
  k2Motif?: string;
}

export type LibraryItemType = 'all' | 'character' | 'artist' | 'tag' | 'outfit' | 'pose' | 'lighting' | 'stage' | 'style' | 'prompt_scene';
export interface LibraryStatus {
  mounted: boolean;
  mode: 'unified_db' | 'danbooru_db' | 'builtin_only';
  path?: string;
  mediaDir?: string;
  totalItems: number;
  typeCounts: Record<string, number>;
  ratingCounts: Record<string, number>;
  error?: string;
}
export interface LibraryCategory { name: string; count: number; libType?: string }
export interface LibraryItem {
  id: number | string;
  libType: string;
  category: string;
  name: string;
  value: string;
  alias?: string;
  series?: string;
  rating: 'sfw' | 'ecchi' | 'r18' | 'r18g';
  thumbUrl?: string;
  popularity?: number;
  source: string;
}
export interface LibraryQueryParams {
  includeStage?: boolean;
  libType?: LibraryItemType;
  category?: string;
  categoryFilter?: string;
  query?: string;
  matchMode?: 'fuzzy' | 'exact';
  allowEcchi?: boolean;
  allowR18?: boolean;
  allowR18G?: boolean;
  page?: number;
  pageSize?: number;
}
export interface LibraryQueryResult { items: LibraryItem[]; total: number; page: number; pageSize: number }

export interface PrivateAddonState {
  privateLibraryDbPath?: string;
  privateLibraryMediaDir?: string;
  loaded: boolean;
  dir: string;
  name: string;
  version: string;
  presets: WorkflowPreset[];
  loraCatalogs: Record<string, LoraCatalogEntry[]>;
  recipes: LoraRecipe[];
  danbooruDbPath?: string;
  error?: string;
}

export interface LogEntry {
  id: number;
  stream: 'stdout' | 'stderr' | 'system';
  text: string;
  timestamp: number;
}

export interface K2PluginStatus {
  installed: boolean;
  version: string;
  installDir: string;
  comfyUiDir: string;
  hasComfyDir: boolean;
  githubRepoUrl: string;
  quarkFallbackUrl: string;
}

export interface K2PluginInstallProgress {
  stage: 'idle' | 'downloading' | 'extracting' | 'done' | 'error';
  percent: number;
  message: string;
  receivedBytes?: number;
  totalBytes?: number;
  extractedFiles?: number;
  totalFiles?: number;
}

export interface K2PluginInstallResult {
  ok: boolean;
  message: string;
  status: K2PluginStatus;
  needsRestart: boolean;
  canceled?: boolean;
}

export interface MissingWorkflowNode {
  nodeType: string;
  count: number;
  titles: string[];
  isK2Editorial: boolean;
}

export interface WorkflowNodeCheckResult {
  connected: boolean;
  missingNodes: MissingWorkflowNode[];
}

export interface K2MotifItem {
  id: string;
  title: string;
  zh: string;
  branch: string;
  branchZh: string;
  aspect: string;
  aspectZh: string;
  ratio: string;
  words: number;
  paras: number;
  thumb: string;
  tags: string[];
}

export interface K2CharacterItem {
  id: string;
  zh: string;
  workEn: string;
  workZh: string;
  thumb: string;
  pop: number;
  local?: boolean;
}

export interface K2WorkItem {
  id: string;
  en: string;
  zh: string;
  count: number;
}

export interface K2CostumeTemplate {
  id: string;
  zh: string;
  desc: string;
}

export interface K2CharOutfitItem {
  id: string;
  zh: string;
}

export interface K2CatalogResponse {
  installed: boolean;
  version: string;
  totalMotifs: number;
  totalChars: number;
  motifs: K2MotifItem[];
  branches: Array<{ id: string; zh: string }>;
  aspects: string[];
  costumeTemplates: K2CostumeTemplate[];
  works: K2WorkItem[];
}

export interface K2CharQueryResponse {
  total: number;
  offset: number;
  items: K2CharacterItem[];
}

export interface K2BuildPromptParams {
  charId: string;
  customCharacter?: string;
  motifId: string;
  aspect: string;
  costume: string;
  item?: string;
  noText?: boolean;
  displayText?: string;
}

export interface K2BuildPromptResult {
  ok: boolean;
  text: string;
  words?: number;
  paras?: number;
  error?: string;
}

export type UserPromptKind = 'preset' | 'template';

export interface UserPromptEntry {
  id: string;
  kind: UserPromptKind;
  name: string;
  cat: string;
  tags: string;
  negative?: string;
  desc?: string;
  ratio?: string;
  author?: string;
  isNsfw?: boolean;
  format?: 'tags' | 'structured';
  createdAt: string;
  updatedAt: string;
}

export interface UserPromptImportResult {
  canceled: boolean;
  entries: UserPromptEntry[];
  importedCount: number;
  skippedDuplicates: number;
  errors: string[];
}

export interface K2GitHubUpdateInfo {
  ok: boolean;
  hasUpdate: boolean;
  localVersion: string;
  remoteVersion: string;
  localSha?: string;
  remoteSha?: string;
  remoteDate?: string;
  remoteMessage?: string;
  error?: string;
}

export type CivitaiCatalogMediaFilter = 'all' | 'image' | 'video';

export interface CivitaiCatalogItem {
  id: number;
  name: string;
  zhName: string;
  type: string;
  categories: string[];
  versionGroup: string;
  families: string[];
  mediaKind: 'image' | 'video' | 'both' | 'audio';
  downloads: number;
  likes: number;
  author: string;
  sourceUrl: string;
  previewUrl: string;
  fullPreviewUrl: string;
  isNsfw: boolean;
  isVideoPreview: boolean;
  date: string;
  baseModels: string[];
  triggerWords?: string[];
  cachedFromOnline?: boolean;
  cachedAt?: string;
}

export interface CivitaiCatalogMeta {
  builtinUpdatedAt: string;
  author: string;
  totalBuiltin: number;
  totalCachedOnline: number;
  lastOnlineSyncAt?: string;
  totalMerged: number;
  imageCount: number;
  videoCount: number;
  familyCounts: Record<string, number>;
}

export interface CivitaiCatalogQueryParams {
  mediaType?: CivitaiCatalogMediaFilter;
  family?: string;
  itemType?: string;
  categories?: string[];
  catMatchMode?: 'and' | 'or';
  query?: string;
  sort?: 'downloads' | 'likes' | 'newest' | 'cached_first';
  includeNsfw?: boolean;
  onlyCachedOnline?: boolean;
  page?: number;
  pageSize?: number;
}

export interface CivitaiCatalogQueryResult {
  items: CivitaiCatalogItem[];
  total: number;
  page: number;
  totalPages: number;
  hasMore: boolean;
  meta: CivitaiCatalogMeta;
  availableCategories: string[];
}

export interface AppUpdateAsset {
  name: string;
  downloadUrl: string;
  sizeBytes: number;
  kind: 'setup' | 'zip' | 'other';
}

export interface AppUpdateInfo {
  ok: boolean;
  hasUpdate: boolean;
  notPublishedYet?: boolean;
  currentVersion: string;
  latestVersion: string;
  repo: string;
  releaseUrl: string;
  releaseName?: string;
  releaseNotes?: string;
  publishedAt?: string;
  setupAsset?: AppUpdateAsset;
  zipAsset?: AppUpdateAsset;
  error?: string;
}

export interface AppUpdateProgress {
  stage: 'checking' | 'downloading' | 'launching' | 'done' | 'error' | 'canceled';
  percent: number;
  message: string;
  receivedBytes?: number;
  totalBytes?: number;
  speedBytesPerSec?: number;
  filePath?: string;
  taskId?: string;
  seq?: number;
  attempt?: number;
  maxAttempts?: number;
}

export interface AppUpdateLiveState {
  downloading: boolean;
  progress: AppUpdateProgress | null;
}

export interface AppUpdateDownloadResult {
  ok: boolean;
  filePath?: string;
  launched?: boolean;
  message: string;
}

export type VaultRarity = 'prism' | 'gold' | 'amethyst' | 'crystal';
export type VaultLighting = 'aurora' | 'warm-gold' | 'sakura-star' | 'emerald-mist';

export interface VaultArtworkItem {
  id: string;
  fullPath: string;
  filename: string;
  subfolder?: string;
  title: string;
  note: string;
  rarity: VaultRarity;
  pinned?: boolean;
  addedAt: number;
}

export interface VaultCharacterItem {
  id: string;
  charId: string;
  name: string;
  work?: string;
  thumb?: string;
  customPrompt?: string;
  accent?: string;
  preferredRecipeId?: string;
  preferredCostume?: string;
  preferredLora?: string;
  preferredLoraStrength?: number;
  addedAt: number;
}

export interface ComfyQueueJobSummary {
  promptId: string;
  number: number;
  state: 'running' | 'pending';
  label: string;
}

export interface ComfyQueueSnapshot {
  connected: boolean;
  running: ComfyQueueJobSummary[];
  pending: ComfyQueueJobSummary[];
}

export interface FullRecreatePatch {
  negativePrompt?: string;
  label?: string;
  unet?: string;
  clip?: string;
  vae?: string;
  positivePrompt?: string;
  seed?: number;
  steps?: number;
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  width?: number;
  height?: number;
  loras?: Array<{ lora: string; strength: number }>;
}

export interface BatchCharacterJobInput {
  presetId: string;
  motifId: string;
  aspect?: string;
  seed?: number;
  recipe?: LoraRecipe | null;
  characters: Array<{
    charId: string;
    name: string;
    preferredLora?: string;
    preferredLoraStrength?: number;
    costume?: string;
    recipe?: LoraRecipe | null;
  }>;
}

export interface VaultAlbumItem {
  id: string;
  name: string;
  subtitle?: string;
  accent: string;
  artworkIds: string[];
  createdAt: number;
}

export interface CollectionVaultData {
  lighting: VaultLighting;
  sparklesEnabled?: boolean;
  artworks: VaultArtworkItem[];
  characters: VaultCharacterItem[];
  featuredLoras: string[];
  albums?: VaultAlbumItem[];
}

/** Apply one character binding after the recipe, preserving unrelated slots. */
export function bindCharacterLora(
  slots: PowerLoraSlot[], filename: string, weight = 0.75, manager = false
): PowerLoraSlot[] {
  const clean = filename.trim();
  if (!clean) return slots;
  const key = (name: string) => name.trim().replace(/\\/g, '/').toLowerCase()
    .replace(/\.(safetensors|ckpt|pt|pth|bin)$/i, '');
  const target = key(clean);
  const matches = (name: string) => {
    const other = key(name);
    return target === other || ((manager || !target.includes('/') || !other.includes('/')) &&
      target.split('/').pop() === other.split('/').pop());
  };
  const strength = Number.isFinite(weight) ? Math.min(2, Math.max(0, weight)) : 0.75;
  const lora = manager ? (clean.split(/[\\/]/).pop() || clean).replace(/\.(safetensors|ckpt|pt|pth|bin)$/i, '') : clean;
  const patch = { lora, on: true, strength, strengthTwo: manager ? strength : null };
  let found = false;
  const result: PowerLoraSlot[] = [];
  for (const slot of slots) {
    if (!matches(slot.lora)) result.push(slot);
    else if (!found) {
      result.push({ ...slot, ...patch });
      found = true;
    }
  }
  if (!found) result.push({ ...patch, index: slots.reduce((n, s) => Math.max(n, s.index), 0) + 1 });
  return result;
}
