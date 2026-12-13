# Changelog

## v1.3.1
- **批测预处理与多参考图交互修复 (`StudioView.tsx`, `BatchSweepModal.tsx`, `MultiRefSlotsPanel.tsx`)**:
  - 固定种子单变量批测复用普通生成的参考图/局部重绘遮罩上传与 MOSS 坐标布局注入预处理，再锁定种子逐项入队。
  - 两个参考图槽位仅持有默认图时禁用无效互换并提示原因；替换普通参考图或切换复用同节点 ID 的预设时自动清除旧遮罩标记。
- **局部重绘遮罩内存优化与重试修复 (`InpaintMaskModal.tsx`)**:
  - 撤销/重做历史由全画布 RGBA 快照改为单通道 `Uint8Array` + 缓冲区复用，并设置 `64 MiB` 总字节上限，大幅降低 4K 画布内存占用。
  - 拆离底图加载错误与保存失败状态，保存出错时保留画布并支持原地重试。
- **收藏档安全写入、驱动探测与路径匹配加固 (`collectionVaultStore.ts`, `index.ts`, `comfyManager.ts`, `workflowCompiler.ts`)**:
  - 收藏档仅在文件不存在时初始化建库，读取或解析失败时保留原档并拒绝覆写；正常保存改用同目录临时文件、`fsyncSync` 刷盘与原子替换。
  - 自动注意力后端仅在明确识别 NVIDIA 驱动 `>= 570` 时附加 `--use-ck-attention`，探测失败不缓存并记录系统日志，下次启动重新探测；Windows 跨子目录同名模型仅在候选唯一时自动回退。

## v1.3.0
- **水晶收藏室（Crystal Vault）与 4 套零显存水晶主题 (`VaultView.tsx`, `crystal-evolution.css`, `collectionVaultStore.ts`, `vaultPosterExporter.ts`, `CrystalCard.tsx`)**:
  - 新增「收藏室」独立顶栏页面，拆分为**典藏画作、主题画集、水晶卡册、角色亚克力立牌**四大分页，支持 3D 翻转藏品配方铭牌赏析、展厅轮播巡礼与高清典藏海报 PNG 导出。
  - 角色立牌支持「偏好配方 + 人物 LoRA（默认权重 0.75，支持去重与模型别名对齐）」双绑定，可单角色带入或批量一键出图。
  - 新增 4 套零显存水晶主题（**星光宇宙 / 黑曜棱镜 / 梦幻棱镜 / 极光水晶**）与默认关闭的独立「水晶高级动效」开关，严格保持渲染层零 `backdrop-filter` / `filter: blur` 与主进程 GPU 硬件加速禁用。
  - 收藏室与海报导出完整接入 `PrivacyMedia` 与老板键隐私保护（遮罩开启时禁止导出原图海报）。
- **创作效率与 LoRA / 队列 / 批测套件 (`StudioView.tsx`, `QueuePopover.tsx`, `BatchSweepModal.tsx`, `baseModelClassifier.ts`, `SettingsView.tsx`)**:
  - **LoRA 家族联动筛选与面板独立去重**：文件名优先识别底模家族并支持手动修改持久化（`loraFamilyOverrides`），增加搜索过滤、当前面板已选条目去重、隐藏数量提示及全选空态引导。
  - **PNG 原图全参数一键复现**：增强 PNG 递归节点图解析与 IHDR 原图尺寸读取，一键自动回填正负提示词、底模 / CLIP / VAE、LoRA 列表与采样参数。
  - **顶栏实时队列管理气泡**：顶栏随时查看运行中与排队中任务，支持中断当前任务、取消单条等待任务与一键清空等待队列。
  - **固定种子单变量批测弹窗**：锁定 Seed，支持单个 LoRA 权重阶梯对比与多配方批量对照出图。
  - **模型智能别名映射与引擎启动参数配置**：支持模型别名映射并兼容 Windows COMBO 路径分隔符；设置页新增注意力后端、显存预留与带引号扩展启动参数图形化配置，以及一键节点缓存热刷新。
- **原生局部重绘遮罩、多参考图槽位、多图拼图与一键环境诊断 (`InpaintMaskModal.tsx`, `MultiRefSlotsPanel.tsx`, `galleryCollageExporter.ts`, `EnvDiagnosticsModal.tsx`)**:
  - **原生局部重绘涂抹编辑器**：创作页内嵌纯 2D Canvas 涂抹弹窗（画笔/橡皮擦、20 步撤销重做、反选与清空），支持 ComfyUI `LoadImage` RGBA 透明通道遮罩与黑白遮罩双模式导出。
  - **多参考图槽位面板**：当工作流存在 `>= 2` 个图像输入节点时自动切换为 `图 1 ~ 图 N` 多槽位面板，支持拖拽/选图、左右换位、独立「已绘遮罩」标记及 8GB 显存分辨率提醒。
  - **画廊多图对比拼图导出**：保留原有 A/B 滑动对比的同时，新增 2–4 张多图拼图 PNG 导出（支持 `2×1` / `2×2` / `4×1` 布局与底部参数铭牌，并接入隐私锁定防护）。
  - **一键只读环境诊断**：设置页新增只读环境检查弹窗（显卡驱动、Python/ComfyUI、本地端口连通、关键目录与缺失节点检测），支持一键复制脱敏诊断报告。
- **兼容性修复、窗口避让与社区鸣谢 (`workflowCompiler.ts`, `comfyManager.ts`, `k2EditorialService.ts`, `AboutModal.tsx`, `styles.css`)**:
  - 修复 Windows 子目录模型/LoRA 路径斜杠导致的 `Value not in list` 编译报错（Issue #6），包含 `Lora Loader (LoraManager)` 堆栈节点分支兼容与节点缓存自动刷新重试。
  - 修复 NVIDIA 驱动低于 570 时错误附加 `--use-ck-attention` 的启动参数问题（带缓存检测）。
  - 修复 `K2-Editorial` 角色缩略图双目录（`thumbs/` 与 `thumbs/anima/`）解析异常，以及主题色块预览宽度显示问题。
  - 修复 Windows 无边框窗口下 `Prompt Forge` 抽屉右上角「收起」按钮与系统窗口控制按钮（最小化/最大化/关闭）重叠的问题，并为队列气泡、弹窗、灯箱与展厅巡礼补充顶栏安全避让边距。
  - 在「关于猫猫工作台」新增社区功能共建鸣谢（`星月夜`、`次元硅基猫娘`）。

## v1.2.6
- **Standalone Community Tab (`CommunityView.tsx`), Workflows & Prompt Presets Sharing (`recipeHallService.ts`, `cloudflare-worker/`)**:
  - Promoted the buried Recipe Hall sub-tab into a dedicated top-level **「社区」** navigation tab (`CommunityView.tsx`), supporting 3 content types in one unified feed and submission modal: **ComfyUI Workflows (`.json`)** (auto-sanitized via `workflow:prepareCommunityShare`, one-click load into Studio or save as preset), **LoRA Recipes**, and **Prompt Templates / Lighting / Composition / Style Presets** (one-click append, replace, copy, or save to local Prompt Forge library).
  - Updated Cloudflare Worker R2/D1 template and GitHub Action (`merge-recipe-issue.mjs`, `recipe-hall-publish.yml`) to archive and serve community `.json` workflows alongside previews without requiring schema migration.
- **About Modal (`AboutModal.tsx`)**:
  - Added a clean **「关于猫猫工作台」** dialog accessible from Settings and the Usage Guide modal (zero main-UI or startup interruption), featuring a lightweight external-browser support link (`https://ifdian.net/a/neko-workbench`, zero embedded WebView) and a reserved **「特别鸣谢」** supporter & contributor showcase.
- **Non-Commercial License Addendum & Offline Viewer (`LICENSE`, `LICENSE-CHECKLIST.md`, `AboutModal.tsx`)**:
  - Added the **Neko Workbench Non-Commercial Addendum v1.0 (`LICENSE` / packaged `LICENSE.txt`)** restricting commercial resale, paid bundles, paid memberships, and paid courses while keeping source open under share-alike terms and preserving MIT grants for original `v1.2.6` and `v1.2.5` releases.
  - Added an expandable offline full-text license viewer inside **「关于猫猫工作台」** so desktop users can inspect the complete terms without network access.
- **Community Auto-Publish Script & Parser Fixes (`scripts/merge-recipe-issue.mjs`, `recipeHallService.ts`)**:
  - Fixed issue parsing and automatic publishing support for community `.json` workflows and prompt template submissions, and refined parser error diagnostics in the automated publish pipeline.

## v1.2.5
- **NSIS Installer Fix (`build/installer.nsh`), Image Mirror Allowlist (`modelHubService.ts`) & Multi-Mirror Recipe Hall (`recipeHallService.ts`)**:
  - Replaced numeric relative jumps over `nsExec::ExecToLog` in `build/installer.nsh` with pure `LogicLib` `${If} ${FileExists}` and native recursive `CopyFiles /SILENT`, resolving `Installer corrupted: invalid opcode` on setup launch.
  - Added `jsdelivr.net`, `ghfast.top`, `gh-proxy.com`, `workers.dev`, and user-configured `recipeHallApiUrl` / `githubMirrorPrefix` HTTPS hosts to `IMAGE_ALLOWLIST_HOSTS` so preview images load reliably through China-accessible mirrors without HTTP 403 rejections.
  - Hardened Community Hall fetching (`ghfast -> gh-proxy -> fastly.jsdelivr.net -> cdn.jsdelivr.net -> GitHub Raw`) with 6.5s per-mirror timeout and added an explicit retry UI when all mirrors fail.

## v1.2.4
- **Community Recipe Hall Instant Sync, Admin Moderation & Cover Previews (`recipeHallService.ts`, `RecipesView.tsx`, `cloudflare-worker/`)**:
  - Prioritized `ghfast -> GitHub Raw -> jsDelivr` fallback order, shortened hall cache TTL to 3 minutes, avoided unauthenticated GitHub REST rate limits during routine refreshes, and added automatic `purge.jsdelivr.net` cache invalidation when recipes or cover images are published, updated, or removed.
  - Added GitHub repo permission verification (`checkHallAdminPermission`), admin-only visibility gating for the Local Review Desk, and direct GitHub Contents API publishing fallback when Actions are not yet deployed, plus fail-closed `ADMIN_TOKEN` protection in the Cloudflare Worker backend template.
  - Added admin-only Hall deletion (`deleteHallRecipe`) and universal cover preview upload/replacement (`setHallRecipePreview`) for both official starter and third-party recipes using versioned filenames, 1280px JPEG compression, multi-mirror `neko-media://hub-img/` loading, clipboard image prefill for browser submissions, and optimistic UI state updates.

## v1.2.0 – v1.2.3
- **Dual-Source Community Hall & Privacy Vault**: Added zero-server GitHub + Cloudflare Workers (D1 + R2) dual-source Community Recipe Hall, local issue review & trial workflow, Privacy Mode (`Ctrl+Shift+H`), zero-VRAM solid veil / CPU pixel-mosaic masking (`PrivacyMedia` with `fit="contain"|"cover"`), and right-click Recycle Bin deletion in Studio previews.
- **Upgrade & Robustness Fixes**: Added NSIS `preset-pack` preservation (`build/installer.nsh`) and `userData/preset-pack-backup`, responsive topbar with persistent version badge, flexible `Comfyui-K2-Editorial` directory detection, and automatic skipping for missing optional LoRAs at queue time.

## v1.1.1
- **Dynamic Versioning, Charcoal Dark Theme & Workflow Persistence**: Unified dynamic `app.getVersion()` reporting, transparent `titleBarOverlay`, low-glare `charcoal-dark` theme, full `userData` backup/migration across upgrades, model family cross-contamination guard + local model swapper, and native MCP K2-Editorial prompt assembly tools.

## v1.1.0
- **Recipe Library Upgrade (Custom Groups, Drag-and-Drop Reorder, Cover Previews & Community Recipe Hall)**: Added persistent custom recipe groups (`recipe-groups.json`) with create/rename/delete and one-click `【tag】` auto-grouping, HTML5 drag-and-drop reordering plus pin/move-to-front actions, managed preview cover images (`userData/recipe-previews/`), recipe editor modal, shareable `.recipe.json` import/export (stripping local paths and optionally embedding preview data), and a new **Community Recipe Hall** tab pulling `recipes/index.json` from GitHub with local LoRA availability indicators.
- **LoRA Chain Order Control, Search-to-Add & Favorite Pinning**: Added drag-and-drop handles and left/right arrow controls on Studio LoRA cards to directly adjust true execution chain order (`overrides.loraPanels` + compiler `LoraLoader` chain), a multi-keyword search box inside `+ Add LoRA`, persistent LoRA favorites (`favoriteLoras`) with a "Favorites Only" filter and favorite-first dropdown sorting, plus an explicit "Favorites Priority View" toggle that keeps visual pinning separate from actual execution order unless dragged in chain order mode.
- **Multi-Base-Model Auto Partitions & Custom Classification Rules**: Expanded workflow/model scanner compatibility to Anima, FLUX, Qwen-Image, Z-Image, SDXL, Illustrious, Pony, NoobAI, SD3.5, SD1.5, Wan, LTX-Video, Hunyuan, SeedVR2, GGUF, and Nunchaku loaders; importing or saving workflows automatically creates dynamic task+base-model partitions (e.g., `Anima 文生图`, `SDXL 文生图`). Added NFC + separator-normalized same-name model matching, same-directory trigger `.txt` / preview detection, duplicate filename tracking across drives, and user-configurable keyword/regex classification rules (`baseModelRules`) in the Model Hub.
- **K2-Editorial No-Character / Original-Character Mode, Missing-LoRA Auto-Skip & Quark Direct Link**: Added a top-pinned `不使用已有角色（原创）` mode in `K2EditorialModal` with optional original character description so users can compose with motifs from scratch without forcing a franchise character. Fixed `忽略锁定继续` and dependency rechecking so missing LoRAs never block image generation (auto-skipped at queue time with one-click disable & local swap controls), and bound `https://pan.quark.cn/s/b9ee83109250` as the built-in download link for the 6 K2 chalk style LoRAs.
- **Optimized Built-in Chalk Workflows (`白垩光（猫猫工作台优化版）`), `XB_*` Compiler Lowering & Core Model Switcher**: Rebuilt `Krea2-白垩光标准档-猫猫优化版.json` and `Krea2-平面设计档-猫猫优化版.json` into flat, clean pure-core graphs (`UNETLoader` + `CLIPLoader` + `VAELoader` + `Power Lora Loader (rgthree)` + `K2EditorialBuilder` + `EmptyLatentImage` + `KSampler` + `VAEDecodeTiled`), eliminating `XB_ToolBox` ROCm locks, nested subgraphs, bypassed pass-2 junk, and stray personal character LoRAs while preserving full **灵冻不冻 / 辞雪沐春** attribution. Added automatic compile-time lowering for `XB_ROCmVAEDecode` → `VAEDecodeTiled`, `XB_ImageParamsMaster`, `XB_SageAttentionAccelerator`, and `XB_UNetBlockSwap` so external `1128`/`1207` Chalk workflows also run smoothly. Surfaced UNet / Checkpoint / CLIP (`DualCLIPLoader`) / VAE selectors and `EmptyLatentImage` aspect presets prominently in Studio.
- **Docs & Issue Template Cleanup**: Synced `build/README-使用与MCP接入说明.txt` to `v1.1.0` and updated version placeholder in `.github/ISSUE_TEMPLATE/bug_report.md`.

## v1.0.1
- **Automatic `extra_model_paths.yaml` & Multi-Drive Model Scanning**: Automatically discovers and parses `extra_model_paths.yaml` / `extra_models_config.yaml` (from `<ComfyUI>/extra_model_paths.yaml`, parent install dir, `%APPDATA%/ComfyUI/extra_models_config.yaml`, and user-added YAML paths), preserves exact category-mapped subfolders (e.g., `models/diffusion_models/Krea-2/...`), automatically unwraps outer `models/` folders when configuring shared directories, and cross-checks live ComfyUI `/object_info` model lists so externally mounted models never trigger false missing-model locks. Added Settings UI directory/YAML pickers plus an optional manual lock override toggle in Studio.
- **UI, Icon & Desktop Pet Refinements**: Added topbar divider spacing, multi-size embedded `.exe` / NSIS installer / tray icons with proper `VersionInfo`, detachable always-on-top interactive desktop mascot window (`NekoMascot`), and GitHub Releases web-page fallback when REST API returns HTTP 403.
- **Public Low-VRAM Workflows Archive (`workflows/`)**: Added 30 desensitized public low-VRAM workflows across Episodes 1–13 under `workflows/`, ready to drag-and-drop into the workbench.

## v1.0.0 (First Official Open-Source Release)
- **Built-in GitHub Releases Auto-Updater (`Tears357/neko-workbench`)**: Added `src/main/appUpdater.ts`, `appUpdate:*` IPC channels, Settings version/update card, and silent startup update check with topbar notification pill, reusing user-configured proxy and GitHub mirror prefixes to download setup `.exe` or portable `.zip` assets directly.
- **Zero-VRAM Electron Desktop Shell & Local Appearance Sync**: Hardware acceleration disabled (`app.disableHardwareAcceleration()`), zero CSS blur/video overhead, 5 built-in themes + solid opaque NSFW veils + static wallpaper support, Windows system Light/Dark theme sync, one-click Windows desktop wallpaper sync, and legacy userData config auto-migration.
- **Startup Splash & Built-in Usage Guide**: Added curated startup splash video (`splash_01.mp4`) with top-right `Skip` button, toggle and volume slider in Settings, plus an in-app Usage Guide modal and refreshed `README-使用与MCP接入说明.txt`.
- **4 Built-in Starter Workflows & Native In-Workbench K2-Editorial Visual Picker**: Bundled `Krea2-白垩光标准档-1128.json`, `Krea2-平面设计档-1128.json`, `Krea2-原生SeedVR2-8G真4K.json`, and `SeedVR2-本地图4K超分.json` under `build/builtin-workflows/`; added `pluginInstaller.ts` for GitHub one-click install, GitHub update check/upgrade, Quark fallback, and Zip-Slip-safe local ZIP import with **灵冻不冻 (`lingdongbudong`)** and **辞雪沐春** attribution; built `K2EditorialModal` + `k2EditorialService.ts` so users can browse 2,432 characters and 558+ motifs visually inside the workbench without leaving for native ComfyUI canvas.
- **Subgraph Flattening, Custom Node Lowering & Hover SeedVR2 Upscale**: Implemented deterministic `flattenSubgraphs`, compile-time lowering for `Lora Loader (LoraManager)`, `TriggerWord Toggle (LoraManager)`, and `Power Lora Loader (rgthree)` to native `LoraLoader` / `LoraLoaderModelOnly` chains, V3 `COMBO` / `ResolutionSelector` option auto-alignment, `%date:...%` placeholder expansion, missing required scalar default filling, normalized model path matching (`suggestedMatch`), synced model + `/object_info` refresh, derived ComfyUI path fallbacks, interactive LoRA switcher cards, and viewport hover actions for one-click native SeedVR2 image/video upscaling (`ComfyUI ≥ 0.42.3`).
- **6-Source Model Hub, 45,023-Item Offline Catalog (小翼) & Proxy Manager**: Integrated ModelScope, HF-Mirror, Hugging Face, Civitai, and GitHub search/download with proxy latency tester and automatic model-directory routing; bundled compressed `civitai-catalog.json.gz` (baseline `2026-12-06`, Image/Video split, attribution: 小翼) separate from live search while auto-syncing live search results into a persistent local cache.
- **MOSS Coordinate Layout Canvas, Expanded Prompt Forge & Local Interrogation**: Interactive `abs_centralized` `yxyx` grid canvas, 2,742 tags / 1,401 categorized characters (`anime` / `game` / `vtuber`) / 302 presets / 165 templates (with community author attribution, strict separation, and batch `.json`/`.txt`/`.md` custom prompt import/export), and 0ms PNG metadata / local VLM interrogation.
- **Built-in Agent MCP Server (13 Tools)**: Streamable HTTP (`http://127.0.0.1:18188/mcp`) + zero-dependency `mcp-stdio.cjs` bridge with one-click installer for DeepSeek Harness (DSH), Claude Code, Cursor, and Claude Desktop.
