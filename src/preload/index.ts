// 猫猫工作台 · Tears357 · 仅限非商业使用，分发及修改条件见项目根目录 LICENSE。
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { ModelDownloadLinks, OnlineModelMatch } from '../core/modelLookup';
import type {
  AgentClientId,
  AgentClientInstallResult,
  AgentClientStatus,
  AppUpdateDownloadResult,
  AppUpdateInfo,
  AppUpdateLiveState,
  AppUpdateProgress,
  BatchCharacterJobInput,
  CivitaiCatalogMeta,
  CivitaiCatalogQueryParams,
  CivitaiCatalogQueryResult,
  CollectionVaultData,
  ComfyConfig,
  ComfyLiveObjectInfo,
  ComfyQueueSnapshot,
  ComfyStatus,
  EnvDiagnostic,
  CustomRecipe,
  EditableControl,
  GalleryItem,
  GalleryMetadata,
  GenerationEvent,
  GpuTelemetry,
  HubConnectivityItem,
  HubModelCard,
  HubModelFileOption,
  HubSearchParams,
  HubSearchResult,
  DanbooruQuery, DanbooruStatus, DanbooruEntry,
  InterrogateMode,
  InterrogateResult,
  K2BuildPromptParams,
  K2BuildPromptResult,
  K2CatalogResponse,
  K2CharOutfitItem,
  K2CharQueryResponse,
  K2GitHubUpdateInfo,
  K2PluginInstallProgress,
  K2PluginInstallResult,
  K2PluginStatus,
  LocalInterrogatorBackend,
  LogEntry,
  LoraRecipe,
  McpServerInfo,
  McpUiCommand,
  ModelCategory,
  ModelDownloadTask,
  ModelHubConfig,
  ModelScanResult,
  OnlineRecipeHallEntry,
  OnlineRecipeHallResult,
  PendingHallSubmission,
  PreparedCommunityWorkflow,
  PresetCoverMap,
  PrivateAddonState,
  LibraryCategory, LibraryStatus, LibraryQueryParams, LibraryQueryResult, LibraryItem,
  RecipeHallSubmissionPayload,
  RecipeHallSubmitResult,
  RecipeImportResult,
  SanitizeReport,
  SaveTempMaskPngPayload,
  SavedTempMaskPng,
  SplashVideoItem,
  ThemeTone,
  UserPromptEntry,
  UserPromptImportResult,
  UserPromptKind,
  VaultRarity,
  WorkflowCategory,
  WorkflowDepCheckItem,
  WorkflowNodeCheckResult,
  WorkflowOverrides,
  WorkflowPreset
} from '../shared/types';

export interface LoadedWorkflowResponse {
  filePath: string;
  raw: unknown;
  controls: EditableControl[];
}

import type { TelaRequest } from '../shared/types';
import type { TelaManager, discoverTelaMountLayout, listTelaLoras } from '../main/telaManager';

const workbenchApi = {
  telaInstall: (kind: 'exe'|'directory'|'zip'|'online'): Promise<ReturnType<typeof discoverTelaMountLayout> | null> =>
    ipcRenderer.invoke('tela:install',kind),
  telaBuild: (): Promise<string> => ipcRenderer.invoke('tela:build'),
  telaStatus: (): ReturnType<TelaManager['status']> => ipcRenderer.invoke('tela:status'),
  telaListLoras: (): Promise<ReturnType<typeof listTelaLoras>> => ipcRenderer.invoke('tela:listLoras'),
  telaPickAudio: (): Promise<string | null> => ipcRenderer.invoke('tela:pickAudio'),
  telaPickVideo: (): Promise<string | null> => ipcRenderer.invoke('tela:pickVideo'),
  telaGenerate: (req: TelaRequest, video?: string): ReturnType<TelaManager['generate']> => ipcRenderer.invoke('tela:generate',req,video),
  telaMuxAudio: (req: Parameters<TelaManager['muxAudio']>[0]): ReturnType<TelaManager['muxAudio']> => ipcRenderer.invoke('tela:muxAudio', req),
  telaFree: (): Promise<void> => ipcRenderer.invoke('tela:free'),
  telaCancel: (): Promise<void> => ipcRenderer.invoke('tela:cancel'),
  onTelaProgress: (fn: (message: string) => void) => {
    const listener = (_: unknown,message: string) => fn(message);
    ipcRenderer.on('tela:progress',listener);
    return () => { ipcRenderer.removeListener('tela:progress',listener); };
  },
  getPathForFile: (file: File): string => {
    try {
      const resolved = webUtils.getPathForFile(file);
      if (resolved) return resolved;
    } catch {
      // fallback for non-Electron environments
    }
    return (file as unknown as { path?: string }).path || '';
  },
  getConfig: (): Promise<ComfyConfig> => ipcRenderer.invoke('config:get'),
  saveConfig: (next: ComfyConfig): Promise<ComfyConfig> => ipcRenderer.invoke('config:save', next),
  redetectConfig: (): Promise<ComfyConfig> => ipcRenderer.invoke('config:redetect'),
  pickDirectory: (title?: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:pickDir', title),
  pickExtraModelYaml: (): Promise<string | null> =>
    ipcRenderer.invoke('dialog:pickExtraModelYaml'),

  getAddon: (): Promise<PrivateAddonState> => ipcRenderer.invoke('addon:get'),
  getLibraryStatus: (): Promise<LibraryStatus> => ipcRenderer.invoke('library:status'),
  getLibraryCategories: (params?: LibraryQueryParams): Promise<LibraryCategory[]> => ipcRenderer.invoke('library:categories', params),
  queryLibrary: (params?: LibraryQueryParams): Promise<LibraryQueryResult> => ipcRenderer.invoke('library:query', params),
  randomLibrary: (params?: LibraryQueryParams): Promise<LibraryItem[]> => ipcRenderer.invoke('library:random', params),
  importLibraryPack: (): Promise<LibraryStatus | null> => ipcRenderer.invoke('library:importPack'),
  pickAddonDir: (): Promise<PrivateAddonState | null> => ipcRenderer.invoke('addon:pickDir'),
  clearAddonDir: (): Promise<PrivateAddonState> => ipcRenderer.invoke('addon:clear'),
  openExternal: (url: string): Promise<boolean> => ipcRenderer.invoke('shell:openExternal', url),
  lookupModelOnline: (
    filename: string
  ): Promise<{ links: ModelDownloadLinks; matches: OnlineModelMatch[] }> =>
    ipcRenderer.invoke('models:lookupOnline', filename),

  diagnoseEnv: (): Promise<EnvDiagnostic[]> => ipcRenderer.invoke('system:diagnoseEnv'),
  getComfyStatus: (): Promise<ComfyStatus> => ipcRenderer.invoke('comfy:status'),
  getComfyLogs: (): Promise<LogEntry[]> => ipcRenderer.invoke('comfy:logs'),
  clearComfyLogs: (): Promise<boolean> => ipcRenderer.invoke('comfy:clearLogs'),
  startComfy: (): Promise<ComfyStatus> => ipcRenderer.invoke('comfy:start'),
  stopComfy: (): Promise<ComfyStatus> => ipcRenderer.invoke('comfy:stop'),
  attachComfy: (): Promise<ComfyStatus> => ipcRenderer.invoke('comfy:attach'),
  freeVram: (): Promise<{ ok: boolean; statusCode: number }> => ipcRenderer.invoke('comfy:free'),
  interruptComfy: (): Promise<boolean> => ipcRenderer.invoke('comfy:interrupt'),
  openNativeComfy: (): Promise<void> => ipcRenderer.invoke('comfy:openNative'),

  getTelemetry: (): Promise<GpuTelemetry> => ipcRenderer.invoke('telemetry:get'),

  loadWorkflowFile: (filePath: string): Promise<LoadedWorkflowResponse> =>
    ipcRenderer.invoke('workflow:loadFile', filePath),
  pickWorkflowFile: (): Promise<LoadedWorkflowResponse | null> =>
    ipcRenderer.invoke('workflow:pickFile'),
  pickWorkflowFiles: (): Promise<string[]> =>
    ipcRenderer.invoke('workflow:pickFiles'),
  reparseWorkflowControls: (rawWorkflow: unknown): Promise<EditableControl[]> =>
    ipcRenderer.invoke('workflow:reparseControls', rawWorkflow),
  pickImageFile: (): Promise<{ filePath: string; filename: string; dataUrl: string } | null> =>
    ipcRenderer.invoke('workflow:pickImage'),
  uploadImage: (
    localFilePath: string
  ): Promise<{ name: string; subfolder: string; type: string }> =>
    ipcRenderer.invoke('workflow:uploadImage', localFilePath),
  queueWorkflow: (payload: {
    rawWorkflow: unknown;
    overrides: WorkflowOverrides;
    skipMissingLoras?: boolean;
  }): Promise<{
    prompt_id: string;
    number: number;
    node_errors?: Record<string, unknown>;
    skippedLoras?: string[];
  }> => ipcRenderer.invoke('workflow:queue', payload),

  listGallery: (
    subfolder = '', source: 'output' | 'custom' = 'output'
  ): Promise<{ subfolders: string[]; items: GalleryItem[] }> =>
    ipcRenderer.invoke('gallery:list', subfolder, source),
  readGalleryMeta: (filePath: string): Promise<GalleryMetadata> =>
    ipcRenderer.invoke('gallery:readMeta', filePath),
  readImageDataUrl: (filePath: string): Promise<string> =>
    ipcRenderer.invoke('gallery:readImageDataUrl', filePath),
  readGalleryImageDataUrl: (filePath: string): Promise<string> =>
    ipcRenderer.invoke('gallery:readImageDataUrl', filePath),
  saveTempMaskPng: (payload: SaveTempMaskPngPayload): Promise<SavedTempMaskPng> =>
    ipcRenderer.invoke('files:saveTempMaskPng', payload),
  openOutputFolder: (): Promise<string> => ipcRenderer.invoke('gallery:openFolder'),
  revealGalleryFile: (filePath: string): Promise<boolean> =>
    ipcRenderer.invoke('gallery:revealFile', filePath),
  deleteGalleryItem: (filePath: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('gallery:deleteItem', filePath),

  setTitleBarTheme: (tone: ThemeTone): Promise<boolean> =>
    ipcRenderer.invoke('window:setTitleBarTheme', tone),

  pickVideoFile: (): Promise<{ filePath: string; filename: string } | null> =>
    ipcRenderer.invoke('workflow:pickVideo'),
  exportWorkflowJson: (payload: {
    rawWorkflow: unknown;
    overrides: WorkflowOverrides;
    suggestedName?: string;
  }): Promise<{ canceled: boolean; filePath?: string }> =>
    ipcRenderer.invoke('workflow:exportJson', payload),
  exportSanitizedWorkflow: (payload: {
    rawWorkflow: unknown;
    overrides: WorkflowOverrides;
    suggestedName?: string;
  }): Promise<{
    canceled: boolean;
    filePath?: string;
    checklistPath?: string;
    report: SanitizeReport;
  }> => ipcRenderer.invoke('workflow:exportSanitized', payload),
  prepareCommunityWorkflow: (payload: {
    rawWorkflow: unknown;
    overrides?: WorkflowOverrides;
  }): Promise<PreparedCommunityWorkflow> =>
    ipcRenderer.invoke('workflow:prepareCommunityShare', payload),
  checkWorkflowDeps: (
    rawWorkflow: unknown,
    overrides?: WorkflowOverrides
  ): Promise<WorkflowDepCheckItem[]> =>
    ipcRenderer.invoke('workflow:checkDeps', rawWorkflow, overrides),

  scanModels: (): Promise<ModelScanResult> => ipcRenderer.invoke('models:scan'),
  openModelFolder: (dirPath: string): Promise<string> =>
    ipcRenderer.invoke('models:openFolder', dirPath),
  revealModelFile: (filePath: string): Promise<boolean> =>
    ipcRenderer.invoke('models:revealFile', filePath),
  hubSearch: (params: HubSearchParams): Promise<HubSearchResult> =>
    ipcRenderer.invoke('models:hubSearch', params),
  hubResolveFiles: (card: HubModelCard): Promise<HubModelFileOption[]> =>
    ipcRenderer.invoke('models:hubResolveFiles', card),
  hubTestConnectivity: (overrideCfg?: Partial<ModelHubConfig>): Promise<HubConnectivityItem[]> =>
    ipcRenderer.invoke('models:hubTestConnectivity', overrideCfg),
  hubResolveDest: (payload: {
    category: ModelCategory;
    baseModel?: string;
    customSubfolder?: string;
    destRootOverride?: string;
    filename?: string;
  }): Promise<{ destDir: string; destPath: string }> =>
    ipcRenderer.invoke('models:hubResolveDest', payload),
  hubDownload: (payload: {
    card: HubModelCard;
    file: HubModelFileOption;
    category: ModelCategory;
    customSubfolder?: string;
    destRootOverride?: string;
  }): Promise<ModelDownloadTask> => ipcRenderer.invoke('models:hubDownload', payload),
  hubCancelDownload: (taskId: string): Promise<boolean> =>
    ipcRenderer.invoke('models:hubCancelDownload', taskId),
  hubListDownloads: (): Promise<ModelDownloadTask[]> =>
    ipcRenderer.invoke('models:hubListDownloads'),
  getCivitaiCatalogMeta: (): Promise<CivitaiCatalogMeta> => ipcRenderer.invoke('catalog:getMeta'),
  queryCivitaiCatalog: (params: CivitaiCatalogQueryParams): Promise<CivitaiCatalogQueryResult> =>
    ipcRenderer.invoke('catalog:query', params),
  clearCivitaiOnlineCache: (): Promise<CivitaiCatalogMeta> =>
    ipcRenderer.invoke('catalog:clearOnlineCache'),
  enrichLocalModelByHash: (fullPath: string): Promise<{
    found: boolean;
    message: string;
    triggerWords?: string[];
    baseModel?: string;
    sourceUrl?: string;
  }> => ipcRenderer.invoke('models:enrichLocalByHash', fullPath),

  listCustomRecipes: (): Promise<CustomRecipe[]> => ipcRenderer.invoke('recipes:listCustom'),
  saveCustomRecipe: (recipe: CustomRecipe): Promise<CustomRecipe[]> =>
    ipcRenderer.invoke('recipes:saveCustom', recipe),
  deleteCustomRecipe: (id: string): Promise<CustomRecipe[]> =>
    ipcRenderer.invoke('recipes:deleteCustom', id),
  listRecipeGroups: (): Promise<string[]> => ipcRenderer.invoke('recipes:listGroups'),
  saveRecipeGroups: (groups: string[]): Promise<string[]> =>
    ipcRenderer.invoke('recipes:saveGroups', groups),
  renameRecipeGroup: (
    oldName: string,
    newName: string
  ): Promise<{ recipes: CustomRecipe[]; groups: string[] }> =>
    ipcRenderer.invoke('recipes:renameGroup', oldName, newName),
  deleteRecipeGroup: (
    groupName: string
  ): Promise<{ recipes: CustomRecipe[]; groups: string[] }> =>
    ipcRenderer.invoke('recipes:deleteGroup', groupName),
  reorderCustomRecipes: (orderedIds: string[]): Promise<CustomRecipe[]> =>
    ipcRenderer.invoke('recipes:reorder', orderedIds),
  autoGroupBracketRecipes: (): Promise<{
    recipes: CustomRecipe[];
    groups: string[];
    changedCount: number;
  }> => ipcRenderer.invoke('recipes:autoGroup'),
  saveTempInterrogateImage: (payload: { bytesBase64: string; ext?: string; filename?: string }): Promise<{ filePath: string }> =>
    ipcRenderer.invoke('files:saveTempInterrogateImage', payload),
  pickDanbooruDb: (): Promise<DanbooruStatus | null> => ipcRenderer.invoke('danbooru:pickDb'),
  getDanbooruDbStatus: (): Promise<DanbooruStatus | null> => ipcRenderer.invoke('danbooru:status'),
  searchDanbooruDb: (params: DanbooruQuery): Promise<DanbooruEntry[]> => ipcRenderer.invoke('danbooru:search', params),
  rollDanbooruGacha: (params: DanbooruQuery): Promise<DanbooruEntry[]> => ipcRenderer.invoke('danbooru:random', params),
  addRecipePreviewImage: (id: string, file: string): Promise<CustomRecipe[]> => ipcRenderer.invoke('recipes:addPreviewImage', id, file),
  removeRecipePreviewImage: (id: string, file: string): Promise<CustomRecipe[]> => ipcRenderer.invoke('recipes:removePreviewImage', id, file),
  setRecipePrimaryPreview: (id: string, file: string): Promise<CustomRecipe[]> => ipcRenderer.invoke('recipes:setPrimaryPreview', id, file),
  pickRecipePreviewImage: (): Promise<string | null> =>
    ipcRenderer.invoke('recipes:pickPreviewImage'),
  setRecipePreviewImage: (recipeId: string, sourceImagePath: string): Promise<CustomRecipe[]> =>
    ipcRenderer.invoke('recipes:setPreviewImage', recipeId, sourceImagePath),
  importRecipesFromFiles: (): Promise<RecipeImportResult> =>
    ipcRenderer.invoke('recipes:importFiles'),
  exportShareableRecipeJson: (payload: {
    recipe: LoraRecipe | CustomRecipe;
    includePreview: boolean;
  }): Promise<{ canceled: boolean; filePath?: string }> =>
    ipcRenderer.invoke('recipes:exportShareJson', payload),
  fetchOnlineRecipeHall: (
    repoOverride?: string,
    forceRefresh?: boolean,
    apiUrlOverride?: string
  ): Promise<OnlineRecipeHallResult> =>
    ipcRenderer.invoke('recipes:fetchHall', repoOverride, forceRefresh, apiUrlOverride),
  installHallRecipe: (
    entry: OnlineRecipeHallEntry,
    targetGroup?: string
  ): Promise<{ recipes: CustomRecipe[]; groups: string[]; saved: CustomRecipe }> =>
    ipcRenderer.invoke('recipes:installHallEntry', entry, targetGroup),
  loadHallWorkflow: (
    entry: OnlineRecipeHallEntry,
    repoOverride?: string,
    apiUrlOverride?: string
  ): Promise<{
    ok: boolean;
    rawWorkflow?: Record<string, unknown>;
    mirrorUsed?: string;
    message?: string;
  }> => ipcRenderer.invoke('recipes:loadHallWorkflow', entry, repoOverride, apiUrlOverride),
  submitHallRecipe: (
    payload: RecipeHallSubmissionPayload,
    repoOverride?: string,
    apiUrlOverride?: string
  ): Promise<RecipeHallSubmitResult> =>
    ipcRenderer.invoke('recipes:submitHall', payload, repoOverride, apiUrlOverride),
  likeHallRecipe: (
    entryId: string,
    apiUrlOverride?: string
  ): Promise<{ ok: boolean; liked: boolean; likes?: number; message?: string }> =>
    ipcRenderer.invoke('recipes:likeHall', entryId, apiUrlOverride),
  listPendingHallSubmissions: (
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
  }> =>
    ipcRenderer.invoke('recipes:listPendingHall', repoOverride, apiUrlOverride, tokenOverride),
  approveHallSubmission: (
    target: { id: string; issueNumber?: number; sourceMode: 'github' | 'api' },
    repoOverride?: string,
    apiUrlOverride?: string,
    tokenOverride?: string
  ): Promise<{ ok: boolean; directPublished?: boolean; message: string }> =>
    ipcRenderer.invoke('recipes:approveHall', target, repoOverride, apiUrlOverride, tokenOverride),
  rejectHallSubmission: (
    target: { id: string; issueNumber?: number; sourceMode: 'github' | 'api'; reason?: string },
    repoOverride?: string,
    apiUrlOverride?: string,
    tokenOverride?: string
  ): Promise<{ ok: boolean; message: string }> =>
    ipcRenderer.invoke('recipes:rejectHall', target, repoOverride, apiUrlOverride, tokenOverride),
  checkHallAdminPermission: (
    repoOverride?: string,
    apiUrlOverride?: string,
    tokenOverride?: string
  ): Promise<{ canModerate: boolean; canDirectPublish: boolean; roleHint: string }> =>
    ipcRenderer.invoke('recipes:checkHallAdmin', repoOverride, apiUrlOverride, tokenOverride),
  deleteHallRecipe: (
    entryId: string,
    repoOverride?: string,
    apiUrlOverride?: string,
    tokenOverride?: string
  ): Promise<{ ok: boolean; message: string }> =>
    ipcRenderer.invoke('recipes:deleteHall', entryId, repoOverride, apiUrlOverride, tokenOverride),
  setHallRecipePreview: (
    entryId: string,
    imagePath: string,
    repoOverride?: string,
    apiUrlOverride?: string,
    tokenOverride?: string
  ): Promise<{ ok: boolean; previewUrl?: string; message: string }> =>
    ipcRenderer.invoke(
      'recipes:setHallPreview',
      entryId,
      imagePath,
      repoOverride,
      apiUrlOverride,
      tokenOverride
    ),
  exportRecipe: (payload: {
    name: string;
    content: string;
    ext: 'json' | 'md';
  }): Promise<{ canceled: boolean; filePath?: string }> =>
    ipcRenderer.invoke('recipes:export', payload),

  getComfyObjectInfo: (): Promise<ComfyLiveObjectInfo | null> =>
    ipcRenderer.invoke('comfy:objectInfo'),

  pickUpscaleWorkflow: (): Promise<{ filePath: string; filename: string } | null> =>
    ipcRenderer.invoke('upscale:pickWorkflow'),
  runUpscale: (payload: {
    mediaPath: string;
    mediaType: 'image' | 'video';
    scale: number;
  }): Promise<{
    prompt_id: string;
    number: number;
    node_errors?: Record<string, unknown>;
    mode: string;
  }> => ipcRenderer.invoke('upscale:run', payload),

  detectInterrogators: (): Promise<{
    connected: boolean;
    backends: LocalInterrogatorBackend[];
    visionConfigured: boolean;
  }> => ipcRenderer.invoke('interrogate:detectBackends'),
  runInterrogate: (payload: {
    imagePath: string;
    backendId: string;
    mode: InterrogateMode;
    modelName?: string;
  }): Promise<InterrogateResult> => ipcRenderer.invoke('interrogate:run', payload),

  listPresetCovers: (): Promise<PresetCoverMap> => ipcRenderer.invoke('presets:listCovers'),
  setPresetCover: (presetId: string, imagePath: string): Promise<PresetCoverMap> =>
    ipcRenderer.invoke('presets:setCover', presetId, imagePath),
  resolvePresetSidecarCover: (workflowPath: string): Promise<string> =>
    ipcRenderer.invoke('presets:resolveSidecar', workflowPath),

  listBuiltinPresets: (): Promise<WorkflowPreset[]> => ipcRenderer.invoke('presets:listBuiltin'),
  getSplashStartupInfo: (): Promise<{ suppress: boolean; videos: SplashVideoItem[] }> =>
    ipcRenderer.invoke('splash:getStartupInfo'),
  checkMissingNodes: (rawWorkflow: unknown): Promise<WorkflowNodeCheckResult> =>
    ipcRenderer.invoke('workflow:checkMissingNodes', rawWorkflow),
  refreshComfyObjectInfo: (): Promise<boolean> => ipcRenderer.invoke('comfy:refreshObjectInfo'),
  getK2PluginStatus: (): Promise<K2PluginStatus> => ipcRenderer.invoke('plugins:getK2Status'),
  checkK2Update: (): Promise<K2GitHubUpdateInfo> => ipcRenderer.invoke('plugins:checkK2Update'),
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('appUpdate:getVersion'),
  checkAppUpdate: (): Promise<AppUpdateInfo> => ipcRenderer.invoke('appUpdate:check'),
  getAppUpdateProgress: (): Promise<AppUpdateLiveState> =>
    ipcRenderer.invoke('appUpdate:getProgress'),
  cancelAppUpdate: (): Promise<boolean> => ipcRenderer.invoke('appUpdate:cancel'),
  downloadAppUpdate: (
    assetUrl: string,
    assetName: string,
    expectedSizeBytes?: number
  ): Promise<AppUpdateDownloadResult> =>
    ipcRenderer.invoke('appUpdate:download', assetUrl, assetName, expectedSizeBytes),
  openAppReleases: (url?: string): Promise<void> =>
    ipcRenderer.invoke('appUpdate:openReleases', url),
  onAppUpdateProgress: (cb: (progress: AppUpdateProgress) => void) => {
    const handler = (_e: unknown, data: AppUpdateProgress) => cb(data);
    ipcRenderer.on('appUpdate:progress', handler);
    return () => ipcRenderer.removeListener('appUpdate:progress', handler);
  },
  installK2FromGitHub: (): Promise<K2PluginInstallResult> =>
    ipcRenderer.invoke('plugins:installK2FromGitHub'),
  importK2FromZip: (): Promise<K2PluginInstallResult> => ipcRenderer.invoke('plugins:importK2FromZip'),
  openK2PluginFolder: (): Promise<string> => ipcRenderer.invoke('plugins:openK2Folder'),
  getK2Catalog: (): Promise<K2CatalogResponse> => ipcRenderer.invoke('k2:getCatalog'),
  queryK2Chars: (params: {
    q?: string;
    work?: string;
    offset?: number;
    limit?: number;
  }): Promise<K2CharQueryResponse> => ipcRenderer.invoke('k2:queryChars', params),
  getK2CharOutfits: (charId: string): Promise<K2CharOutfitItem[]> =>
    ipcRenderer.invoke('k2:getCharOutfits', charId),
  buildK2Prompt: (params: K2BuildPromptParams): Promise<K2BuildPromptResult> =>
    ipcRenderer.invoke('k2:buildPrompt', params),
  onK2InstallProgress: (cb: (progress: K2PluginInstallProgress) => void) => {
    const handler = (_e: unknown, data: K2PluginInstallProgress) => cb(data);
    ipcRenderer.on('plugins:installProgress', handler);
    return () => ipcRenderer.removeListener('plugins:installProgress', handler);
  },

  listUserPresets: (): Promise<WorkflowPreset[]> => ipcRenderer.invoke('presets:listUser'),
  saveUserPreset: (input: {
    name: string;
    category: WorkflowCategory;
    badge?: string;
    description?: string;
    baseModel?: string;
    rawWorkflow: unknown;
  }): Promise<WorkflowPreset[]> => ipcRenderer.invoke('presets:saveUser', input),
  deleteUserPreset: (id: string): Promise<WorkflowPreset[]> =>
    ipcRenderer.invoke('presets:deleteUser', id),
  getRecentImported: (): Promise<
    Array<{
      filePath: string;
      name: string;
      openedAt: number;
      baseModel?: string;
      category?: WorkflowCategory;
    }>
  > => ipcRenderer.invoke('presets:getRecentImported'),
  saveRecentImported: (
    items: Array<{
      filePath: string;
      name: string;
      openedAt: number;
      baseModel?: string;
      category?: WorkflowCategory;
    }>
  ): Promise<
    Array<{
      filePath: string;
      name: string;
      openedAt: number;
      baseModel?: string;
      category?: WorkflowCategory;
    }>
  > => ipcRenderer.invoke('presets:saveRecentImported', items),

  listUserPrompts: (): Promise<UserPromptEntry[]> => ipcRenderer.invoke('prompts:listUser'),
  saveUserPrompt: (
    input: Omit<UserPromptEntry, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<UserPromptEntry[]> => ipcRenderer.invoke('prompts:saveUser', input),
  deleteUserPrompt: (id: string): Promise<UserPromptEntry[]> =>
    ipcRenderer.invoke('prompts:deleteUser', id),
  importUserPrompts: (defaults: {
    kind: UserPromptKind;
    cat?: string;
    author?: string;
    isNsfw?: boolean;
  }): Promise<UserPromptImportResult> => ipcRenderer.invoke('prompts:importFiles', defaults),
  exportUserPrompts: (): Promise<{ canceled: boolean; filePath?: string; count: number }> =>
    ipcRenderer.invoke('prompts:exportJson'),

  getMcpInfo: (): Promise<McpServerInfo> => ipcRenderer.invoke('mcp:getInfo'),
  detectMcpClients: (): Promise<AgentClientStatus[]> => ipcRenderer.invoke('mcp:detectClients'),
  installMcpClient: (clientId: AgentClientId): Promise<AgentClientInstallResult> =>
    ipcRenderer.invoke('mcp:installClient', clientId),
  uninstallMcpClient: (clientId: AgentClientId): Promise<AgentClientInstallResult> =>
    ipcRenderer.invoke('mcp:uninstallClient', clientId),
  syncActiveWorkflow: (
    snapshot: {
      preset: WorkflowPreset | null;
      rawWorkflow: unknown;
      overrides: WorkflowOverrides;
    } | null
  ): Promise<boolean> => ipcRenderer.invoke('mcp:syncActiveWorkflow', snapshot),

  pickBackgroundMedia: (): Promise<{
    filePath: string;
    title: string;
  } | null> => ipcRenderer.invoke('appearance:pickMedia'),
  getSystemTheme: (): Promise<ThemeTone> => ipcRenderer.invoke('appearance:getSystemTheme'),
  getSystemWallpaper: (): Promise<{ filePath: string; title: string } | null> =>
    ipcRenderer.invoke('appearance:getSystemWallpaper'),
  openReadmeFile: (): Promise<boolean> => ipcRenderer.invoke('help:openReadme'),
  getVault: (): Promise<CollectionVaultData> => ipcRenderer.invoke('vault:get'),
  saveVault: (next: CollectionVaultData): Promise<CollectionVaultData> =>
    ipcRenderer.invoke('vault:save', next),
  toggleVaultArtwork: (input: {
    fullPath: string;
    filename?: string;
    subfolder?: string;
    title?: string;
    note?: string;
    rarity?: VaultRarity;
  }): Promise<{ added: boolean; vault: CollectionVaultData }> =>
    ipcRenderer.invoke('vault:toggleArtwork', input),
  updateVaultArtwork: (
    id: string,
    patch: { title?: string; note?: string; rarity?: VaultRarity; pinned?: boolean }
  ): Promise<CollectionVaultData> => ipcRenderer.invoke('vault:updateArtwork', id, patch),
  toggleVaultCharacter: (input: {
    charId: string;
    name: string;
    work?: string;
    thumb?: string;
    customPrompt?: string;
    accent?: string;
  }): Promise<{ added: boolean; vault: CollectionVaultData }> =>
    ipcRenderer.invoke('vault:toggleCharacter', input),
  toggleVaultFeaturedLora: (loraName: string): Promise<CollectionVaultData> =>
    ipcRenderer.invoke('vault:toggleFeaturedLora', loraName),
  refreshComfyNodes: (): Promise<{ ok: boolean; nodeCount: number; loraCount: number; unetCount: number; message: string }> =>
    ipcRenderer.invoke('comfy:refreshNodes'),
  getComfyQueue: (): Promise<ComfyQueueSnapshot> => ipcRenderer.invoke('comfy:getQueue'),
  deleteComfyQueueItem: (promptId: string): Promise<boolean> =>
    ipcRenderer.invoke('comfy:deleteQueueItem', promptId),
  clearComfyQueue: (): Promise<boolean> => ipcRenderer.invoke('comfy:clearQueue'),
  setModelAlias: (sourceName: string, targetName: string): Promise<ComfyConfig> =>
    ipcRenderer.invoke('config:setModelAlias', sourceName, targetName),
  removeModelAlias: (sourceKey: string): Promise<ComfyConfig> =>
    ipcRenderer.invoke('config:removeModelAlias', sourceKey),
  batchGenerateVaultCharacters: (
    input: BatchCharacterJobInput
  ): Promise<{ queuedCount: number; promptIds: string[] }> =>
    ipcRenderer.invoke('vault:batchGenerateCharacters', input),
  openMascotWindow: (): Promise<boolean> => ipcRenderer.invoke('mascot:open'),
  closeMascotWindow: (): Promise<boolean> => ipcRenderer.invoke('mascot:close'),
  focusMainWindow: (): Promise<boolean> => ipcRenderer.invoke('mascot:focusMain'),
  getMascotState: (): Promise<{
    comfyStatus: ComfyStatus;
    isGenerating: boolean;
    telemetry: GpuTelemetry;
    themeTone: ThemeTone;
  }> => ipcRenderer.invoke('mascot:getState'),
  onMascotPopoutChanged: (cb: (poppedOut: boolean) => void) => {
    const handler = (_e: unknown, poppedOut: boolean) => cb(Boolean(poppedOut));
    ipcRenderer.on('mascot:popoutChanged', handler);
    return () => ipcRenderer.removeListener('mascot:popoutChanged', handler);
  },
  onMascotThemeChanged: (cb: (tone: ThemeTone) => void) => {
    const handler = (_e: unknown, tone: ThemeTone) => cb(tone);
    ipcRenderer.on('mascot:themeChanged', handler);
    return () => ipcRenderer.removeListener('mascot:themeChanged', handler);
  },
  onSystemThemeChanged: (cb: (tone: ThemeTone) => void) => {
    const handler = (_e: unknown, tone: ThemeTone) => cb(tone);
    ipcRenderer.on('appearance:systemThemeChanged', handler);
    return () => ipcRenderer.removeListener('appearance:systemThemeChanged', handler);
  },

  onMcpUiCommand: (cb: (cmd: McpUiCommand) => void) => {
    const handler = (_e: unknown, data: McpUiCommand) => cb(data);
    ipcRenderer.on('mcp:uiCommand', handler);
    return () => ipcRenderer.removeListener('mcp:uiCommand', handler);
  },

  onComfyStatus: (cb: (status: ComfyStatus) => void) => {
    const handler = (_e: unknown, data: ComfyStatus) => cb(data);
    ipcRenderer.on('comfy:status', handler);
    return () => ipcRenderer.removeListener('comfy:status', handler);
  },
  onComfyLog: (cb: (entry: LogEntry) => void) => {
    const handler = (_e: unknown, data: LogEntry) => cb(data);
    ipcRenderer.on('comfy:log', handler);
    return () => ipcRenderer.removeListener('comfy:log', handler);
  },
  onTelemetry: (cb: (telemetry: GpuTelemetry) => void) => {
    const handler = (_e: unknown, data: GpuTelemetry) => cb(data);
    ipcRenderer.on('telemetry:update', handler);
    return () => ipcRenderer.removeListener('telemetry:update', handler);
  },
  onGenerationEvent: (cb: (event: GenerationEvent) => void) => {
    const handler = (_e: unknown, data: GenerationEvent) => cb(data);
    ipcRenderer.on('generation:event', handler);
    return () => ipcRenderer.removeListener('generation:event', handler);
  },
  onModelDownloadUpdate: (cb: (task: ModelDownloadTask) => void) => {
    const handler = (_e: unknown, data: ModelDownloadTask) => cb(data);
    ipcRenderer.on('models:downloadProgress', handler);
    return () => {
      ipcRenderer.removeListener('models:downloadProgress', handler);
    };
  }
};

contextBridge.exposeInMainWorld('workbench', workbenchApi);

export type WorkbenchApi = typeof workbenchApi;
