# Changelog

## v1.7.1（2026-12-25）
- **修复 Tela 裸金属引擎选择「8 秒」时长生成成片后误报 `ffprobe` 核验失败的问题（`telaManager.ts`, `test-tela-guardrails.mjs`）**：
  - 将 `DURATION_FRAMES` 规范对齐至 MiniMax-H3 24fps 潜空间合法帧数网格 `17k + 5`（`{ 3: 73, 5: 124, 8: 192, 10: 243, 15: 362 }`），并将非常规秒数兜底公式统一为 `computeDwdSinglePassWindowFrames(sec * 24)`，根治请求 8 秒（原 `193` 帧）被引擎向上补齐到 `209` 帧（`8.708s`）引发的误报。
  - 为 `verifyMedia` 新增可选上限溢出容差 `maxOverflowSec`（默认仍维持严格 `0.25s`），在 `TelaManager.generate()` 原始输出初检阶段允许一个 H3 潜空间步长内的合法向上取整，使既有 FFmpeg 自动裁切分支恢复可达；裁切后与接力成品核验继续保持严格 `±0.25s`。
  - 补齐 `durationToFrames` 网格对齐与 `verifyMedia` 溢出边界回归单元测试（`18/18` 通过）。

## v1.7.0（2026-12-25）
- **创作页工作流多选导入与「最近导入」扩容至 200 条（对应 PR #7，`index.ts`, `preload/index.ts`, `draftStore.ts`, `userPresetStore.ts`, `StudioView.tsx`, `styles.css`）**：
  - 新增 `workflow:pickFiles` IPC 支持一次多选导入多个 ComfyUI `.json` 工作流，批量仅登记路径并只解析打开最后一个文件，避免多次同步扫盘阻塞主进程；原 `workflow:pickFile` 单选接口原样保留给社区投稿页。
  - 双端 `MAX_RECENT_IMPORTED` 由 `12` 同步扩容至 `200`，并为 `.recent-imported-section .preset-strip` 增加 `max-height: 132px; overflow-y: auto;` 内部滚动限高保护。
- **社区大厅收录「MOSS 七槽·复刻原图 16:9 真4K」工作流（对应 PR #13 社区内容，`recipes/`）**：
  - 新增社区工作流文件、预览图与 `recipes/index.json` 条目（保留现有 `scripts/merge-recipe-issue.mjs` 三分流逻辑不回退）。
- **Tela 视频工作室三档音频控制与接力中断保底提示（`types.ts`, `telaManager.ts`, `index.ts`, `preload/index.ts`, `mcpServer.ts`, `TelaStudioPanel.tsx`）**：
  - 开放 Tela 原生 `--audio` 三档模式：**静音直出（`none`，界面默认推荐，省显存/提速并避开低步数音频杂音）**、**原生生成（`generate`）** 与 **外挂本地音频（`file`，可选截取秒段）**，同步适配 `verifyMedia` 与 `concatRelayClips` 静音拼接，并在 MCP `tela_generate_video` 暴露可选 `audioMode` / `audioPath` / `audioRange` 参数。
  - `3×5s` 尾帧接力中途失败或取消时，在报错信息中附带已完成并落盘的前序片段路径，方便直接定位查看。
- **工坊资料库性能优化与「模糊包含 / 精确指定」双模式搜索（`unifiedLibraryService.ts`, `CreativeHubView.tsx`, `types.ts`）**：
  - 修复挂载大型 SQLite `.db`（~50 万条）时一次渲染 12,071 个分类按钮及 `libType='all'` 全表排序导致的 3～5 秒卡顿：分类列表按 `(type, rating)` 内存缓存并限幅返回前 `150` 项（支持分类名实时过滤），拆解分类与分页请求避免翻页重复拉分类，`libType='all'` 浅分页改走按 `lib_type` 索引 Top-K 归并（实测 `3.3 ms` vs `291.3 ms`，提速 `88.9x`），并缓存 `meta` 状态统计。
  - 新增「模糊包含（空格多关键词）/ 精确指定（完整名称 / Tag / 别名 / 系列）」双模式搜索开关。
- **全局 LoRA 与长下拉框搜索升级（新增 `SearchableSelect.tsx`，接入 `StudioView.tsx`, `DynamicNodeModules.tsx`, `BatchSweepModal.tsx`, `VaultCharactersTab.tsx`）**：
  - 为 MOSS 加速节点 / 单 LoRA 节点（`LoraLoader` / `LoraLoaderModelOnly`）、LoRA 串联面板卡片内切换下拉、核心模型/底模/CLIP/VAE、缺失模型替换、自适应扩展节点长列表、批测页及收藏室角色绑定 LoRA 全面接入多关键词即时搜索。
- **画廊 A/B 滑块对比支持放大平移与全屏对比，并修复自定义目录锁定（`GalleryView.tsx`, `App.tsx`, `types.ts`, `styles.css`）**：
  - A/B 对比视图新增滚轮与快捷按钮 `100%～500%` 缩放、放大态拖图平移（拖中间分割线随时调对比位置，裁剪严格与分割线像素对齐）及全屏 A/B 对比弹窗。
  - 新增 `gallerySource` 配置项与 `localStorage` 双重持久化，切页/重启稳定锁定自定义存放目录并显示「已锁定自定义」状态标识。
- **收藏室角色立牌与 K2 选角缩略图修复（`VaultCharactersTab.tsx`, `k2EditorialService.ts`, `crystal-evolution.css`）**：
  - 补齐缺失的 `.standee-select-check` 与 `.vault-batch-bar` 样式，修正立牌舞台溢出裁剪与人像顶部居中对齐（`object-position: center top`），为失效缩略图提供水晶首字头像回退显示。
  - 修复 `resolveK2ThumbPath()` 未回退检索 `thumbs/anima/` 导致部分角色（如荧、银狼、云璃、流萤、火花等）在选角弹窗中 404 破图的问题，弹窗卡片同步接入 `StandeeThumb` 兜底组件。
- **界面布局与网络代理入口优化（`App.tsx`, `SettingsView.tsx`, `ModelsView.tsx`, `styles.css`）**：
  - 「设置」页顶部新增交互式「网络与代理节点设置」卡片，支持一键切换系统代理/直连/自定义节点（Clash/Mihomo/v2rayN）及国内分流开关，并与「模型 → 代理节点与下载队列」双向同步、一键直达测速。
  - 移除顶栏 `.topbar-stop` 负边距并调整响应式断点，避免「原生画布」按钮被「停止」按钮裁切遮挡；修复壁纸路径失效时左上角显示 `background` 破图文字；为模型页右侧详情栏增加底部留白，避免按钮被右下角「猫猫助手」挂件遮挡。
- **MCP 一键接入新增 OpenAI Codex 与 Grok Bot Desktop（`mcpClientInstaller.ts`, `SettingsView.tsx`, `GuideModal.tsx`, `types.ts`）**：
  - 新增 OpenAI Codex（自动备份并写入 `~/.codex/config.toml` + 安装闭环调试技能 `~/.codex/skills/neko-workbench/SKILL.md`）。
  - 新增 Grok Bot Desktop 适配卡片：提供预置 `executionTarget: "desktop"` 的 HTTP 直连 JSON 与 Stdio JSON 一键复制（不篡改 `~/.grokbot/settings.json`）。
- **ComfyUI 原生视频超分修复与内置预设（`index.ts`, `builtinPresetStore.ts`, `build/builtin-workflows/SeedVR2-本地视频2倍超分.json`）**：
  - `upscale:run` 视频超分优先通过 `/upload/image` 上传至当前 ComfyUI 实际 `input` 目录（避免多实例路径不一致报 `Value not in list`），并将视频时序分块调整为 `temporal_size: 16 / temporal_overlap: 4` 与 `SeedVR2TemporalChunk temporal_overlap: 1` 适配 8G 显存。
  - 新增内置预设「原生SeedVR2 本地视频2倍超分」（零第三方插件，自动保留原音轨）。
- **Tela 独立 RelayVSR x2 视频超分与全模式耗时显示（`telaManager.ts`, `TelaStudioPanel.tsx`, `GalleryView.tsx`, `App.tsx`, `index.ts`, `preload/index.ts`, `types.ts`）**：
  - 新增 Tela「独立超分 (RelayVSR)」模式与 `tela:pickVideo` 文件选择接口，画廊视频详情页新增「⚡ Tela RelayVSR 超分」直达按钮；自动探测 RelayVSR 主模型与 Flash VAE，并在输出静音时无损回填源视频音轨。
  - 全模式（生成 / 接力 / 独立超分）补齐运行中实时计时（`已耗时 MM:SS`）与完成耗时胶囊（`⏱ 耗时 ...`）。
- **Linux `pacman` 打包支持与多文件拖拽批量导入（对应 PR #8，`package.json`, `README.md`, `App.tsx`, `StudioView.tsx`）**：
  - 新增 `npm run dist:linux` 构建脚本与 `pacman` 目标配置（保持项目自定义非商业许可不变）。
  - 支持直接拖拽多个工作流 `.json` 进入窗口批量收录至「最近导入」（仅解析打开最后一个文件并即时刷新芯片栏）。
- **视频 AI 配乐内置预设与 Tela 无损替换配乐（`build/builtin-workflows/ACE-Step1.5-视频AI配乐合成.json`, `builtinPresetStore.ts`, `workflowCompiler.ts`, `telaManager.ts`, `TelaStudioPanel.tsx`）**：
  - 新增内置原生节点预设「ACE-Step 1.5 视频AI配乐合成」（零第三方插件，按视频时长自动裁剪对齐）。
  - 新增 `tela:muxAudio` 接口与成片栏「替换配乐」按钮，基于 `-c:v copy` 毫秒级无损回填本地音频。
- **修复跨家族底模/LoRA 误报与阻止提交问题（`baseModelClassifier.ts`, `StudioView.tsx`）**：
  - 优先按目录归属（如 `MOSS\` / `moss_pool\`）与扫描元数据 `baseModel` 判定模型家族，修正 `_moss_` / `AnimaStyle_MOSS_Base` / `moss_anima_pure_text_slider` 等命名被正则误判为 `anima` 的问题。
  - 将跨家族提示调整为非阻塞琥珀色警告（「疑似跨家族混搭，仅供参考，不阻止提交」），并保留「一键回滚至工作流默认底模/CLIP」按钮。

## v1.6.2（2026-12-24）
- **内置 GitHub 更新器稳定性重构 (`appUpdater.ts`, `index.ts`, `preload/index.ts`, `types.ts`, `App.tsx`, `SettingsView.tsx`)**：
  - 新增单任务并发锁、切页活态进度恢复与「取消下载」按钮，彻底解决切页后重复触发导致双流竞争与进度条来回跳动的问题。
  - 为更新进度附加 `taskId` 与严格递增 `seq`，采用节流单调递增推送并展示已下/总大小与实时网速；设置页进度条改为平滑线性更新。
  - 新增 25 秒流卡顿超时看门狗、最多 4 次重试、HTTP `Range` (`206 Partial Content`) 断点续传与镜像失败自动回退直连；拦截镜像返回的 `text/html` 等异常页，校验截断长度与 `.exe`（`MZ`）/ `.zip`（`PK`）文件头。
  - 加固 `WriteStream` 错误监听、背压清理与 Windows `EBUSY` 安全关闭/重命名；升级备份新增 `collection-vault.json`，旧安装包自动清理同时兼容 `猫猫工作台-Setup-*` 与 `neko-workbench-Setup-*`。
- **K2-Editorial、模型库与 Tela 下载流加固 (`pluginInstaller.ts`, `modelHubService.ts`, `telaInstaller.ts`)**：
  - K2-Editorial GitHub 更新补齐单任务并发锁、节流单调进度、25 秒卡顿重试、镜像回退与 ZIP 魔数校验。
  - 模型库大文件下载补齐 `WriteStream` `drain` 背压等待、常驻错误监听与 45 秒卡顿超时；Tela 在线挂载补齐 30 秒卡顿超时与失败后临时 `Tela-xxxxxx` 目录清理。
- **创作页 LoRA 串联卡片与方案卡片拖拽体验修复 (`StudioView.tsx`, `RecipesView.tsx`, `styles.css`)**：
  - 将 `draggable` 与拖拽事件从整张卡片容器收束至左侧 `⋮⋮` 手柄（`.recipe-drag-handle`）并保留整卡拖拽缩略预览，同时对卡片内交互控件禁用 `-webkit-user-drag`，彻底修复权重滑块无法拖动与下拉框焦点被抢占的问题（对应 PR #5）。
- **Windows 子目录模型路径混合分隔符 COMBO 匹配加固 (`workflowCompiler.ts`)**：
  - `resolveMatchingComboOption()` 同时尝试 `\` 与 `/` 两种分隔符变体（含大小写不敏感匹配），确保混合分隔符 COMBO 列表精确回填 ComfyUI 原字符串（对应 Issue #6），并新增自动化回归测试 `scripts/test-app-updater.mjs`。
- **Tela 视频 LoRA 面板增强与兜底修复 (`telaManager.ts`, `TelaStudioPanel.tsx`)**：
  - 新增 `tela:listLoras` IPC，自动扫描 Tela 自身 `modelsDir`（含 `loras/` 子目录）并与 ComfyUI 模型库按路径去重合并；修复非法权重输入产生 `NaN` 与 `TelaMount` 空 `draft` 防御，并统一界面兜底版本号至 `1.6.2`。

## v1.6.1（2026-12-23）
- 在「视频 → Tela 裸金属引擎」新增 LoRA 风格叠加面板。搜索本地模型，按回车加入，逐支切换、调权、排序或收藏。面板使用完整的工作区高度。
- `tela_generate_video` 支持可选 `loras` 数组。默认权重 0.8、模式 `branch`，也可用 `fold` 或 `ref`。不选 LoRA 时保留原有生成参数。

## v1.6.0
- **外部可选挂载 · Tela v0.5.26 裸金属视频引擎与 `pi-H3 1.5` 极速视频工作室 (`telaManager.ts`, `telaInstaller.ts`, `TelaStudioPanel.tsx`, `styles.css`, `App.tsx`)**:
  - 在「视频」页新增 **「ComfyUI 视频工作流 / Tela 裸金属引擎」** 顶部双切入口，支持外部可选挂载 Tela v0.5.26（零 Python、单二进制 CUDA 引擎，按需拉起 `tela serve --start-free --idle-unload-seconds` 并在启动前静默向 ComfyUI 发送 `POST /free` 实现显存互斥保护，支持取消任务与 Windows 进程树强杀清理）。
  - **四大生成模式与双图生视频路线**：内置 **文生有声视频 (T2VA)**、**首帧极速 (FL2VA 路线 B，INT8 混合底模 + `pi-H3 1.5` 2 步 / 4 步 DWD)**、**跨比例参考 (Ref2VA 路线 A，竖图/方图直出横屏 16:9，8 步 Ref2VA Turbo)** 与 **尾帧接力 (`3×5s` 15 秒长视频流水线)**；内置 2×2 显存/内存预设卡（含 `3GB 显存 / 8GB 内存 + NVMe Spill` 极限流式档）、`3 / 5 / 8 / 15 秒` 时长切换、内联 **RelayVSR x2** 一体化高清超分开关与 MiniMax-H3 结构化提示词生成器。
  - **零重复多目录模型复用与可视化绑定**：自动对本机多套 `models/` 根目录按 H3 音视频 VAE 完整度择优传递 `COMFYUI_MODELS`（`selectComfyModelsRoot`），零拷贝复用 ComfyUI 现有底模/VAE 并优先调用 4-bit 文本编码器 (`w4a8`)；支持拖拽/选图绑定参考图或首帧图，实时显示缩略图、原图分辨率、绿色「已生效」状态徽章及右侧空闲大图回显；优化左右双栏独立滚动与吸底生成栏。
  - **三合一安装挂载、环境诊断与生态闭环 (`SettingsView.tsx`, `envDiagnostics.ts`, `modelHubService.ts`, `GalleryView.tsx`, `StudioView.tsx`, `mcpServer.ts`, `AboutModal.tsx`, `LICENSE-CHECKLIST.md`)**:
    - 支持 6 源/代理下载官方 Release、防 Zip-Slip 本地 ZIP 导入、指认本地已有 `tela.exe` 与 `tela doctor --json` 只读环境体检；支持从创作页/画廊一键送入 Tela 首帧或跨比例参考、接入完成提示音与 `Ctrl+Shift+H` 零显存隐私遮罩。
    - MCP 服务扩展至 **20 个闭环工具**（新增 `tela_status` 与 `tela_generate_video`）；工作台与 `LICENSE-CHECKLIST.md` 明确标注 Tela（BSL-1.1 / BUSL-1.1）与 `pi-H3 1.5`（MiniMax H3 Community License Agreement）均为外部可选挂载组件，发行包不包含引擎与权重文件。

## v1.5.2
- **脑洞抽卡角色抽取与主体自动多样化修复 (`smartGachaEngine.ts`, `CreativeHubView.tsx`)**:
  - 修复 `ecchi` / `r18` / `1boy` / `couple` 档位下跳过真实角色抽取仅填充 `adult woman` 的问题，内置角色库同步带入外观特征词。
  - 成年锚点词独立归入 `subject_anchor` 槽位，不挤占「角色 / 身份」槽位；`subjectLock: 'auto'` 动态抽取 `1girl` / `2girls` / `couple` / `1boy` 并保持与实际抽取角色性别一致。
  - `resolveTagConflicts` 保护角色主身份词不被景别/姿态规则误删；`⚡ 快速再摇一次`（`quick`）同步回填未锁定槽位；热缓存升级至 `neko_hub_cache_v2` 自动清理旧版残留锁定；`permitted()` 补充 `alias` / `series` 安全校验。
- **NSFW 下拉框置顶与外挂资料库直通 (`CreativeHubView.tsx`)**:
  - `SlotCombobox` 展示上限扩充至 `320` 并为 `r18` 词条增加 `[NSFW]` 标识；`nsfw` / `mixed` / `ecchi` 档位下优先置顶对应评级词条（全部 117 条 `NSFW·姿势动作` 与 116 条 `NSFW·服装` 即开即见）。
  - 细化 `Lookup` 锁定搜索框文案；资料库「工作台预设/模板」在已挂载含 `prompt_scene` 的外部库时自动直连 SQLite 只读分页查询。
- **「词库·预设」同款 `.db` 词库包挂载与 JSON 导入增强 (`PromptAssistDrawer.tsx`, `StudioView.tsx`, `App.tsx`, `userPromptStore.ts`)**:
  - 在「预设 / 模板 / NSFW 预设 / NSFW 模板」操作栏新增 **`挂载词库包 (.db)`** 按钮，与「工坊」共享同一套 SQLite 只读挂载，支持 `内置 & 自定义` / `外挂词库包 (N)` 切换、分类筛选、防抖搜索、页码跳转与一键套用 / 覆盖 / 复制。
  - JSON 预设导入新增兼容 `value` 字段、`rating` 自动推断 `isNsfw` 与 `{ items }` / `{ data }` 容器，并增设单文件 `2,000` 条防卡顿上限提示。
- **标准词库资源包规范与零依赖构建脚手架 (`docs/resource-pack-spec/`)**:
  - 新增完整 SQLite `.db` 与 JSON 预设包制作规范、全年龄示例 JSON 与零依赖 Python `build_sample_db.py` 构建脚本（公开仓库保持零 `.db`）。

## v1.5.1
- **统一「工坊」全页板块与热缓存常驻 (`CreativeHubView.tsx`, `App.tsx`, `StudioView.tsx`, `MangaStudioView.tsx`)**:
  - 将原分散的「资料库 / 抽卡 / 构图工坊 / 漫画工作台」整合为左侧单一清爽入口 **「工坊」**，内含 4 个顶部子分页：**`资料库`** / **`脑洞抽卡 & 构图`** / **`封面分镜`** / **`漫画工作台`**。
  - 与创作页、反推页保持一致的 `display: none` 常驻热缓存挂载，并同步 `localStorage` 持久化上次槽位、分级、构图与方案，切换页面再返回内容原封不动。
- **防肢体错乱智能抽卡引擎 & 双轨分段胶囊栏 (`smartGachaEngine.ts`, `CreativeHubView.tsx`, `styles.css`)**:
  - 统一接入工作台内置 Prompt Forge 全部 25 个分类、1,401 角色、302 预设、165 模板及外部/扩展库词条；支持 **三套差异化构图方案** 与 **快速标签摇一摇** 双模式。
  - 内置防冲突净化过滤器：锁死主体人数与性别、景别与身体部位一致、单一机位与核心姿态、双手占用与手持武器道具互斥、单一基础服装防混搭，自动同步防崩坏负向词（水彩/厚涂自动保留笔触）。
  - 顶部统一为双轨分段胶囊栏（`全部类型 / 角色特写 / 全身立绘 / 场景插画` + `全部混抽 / SFW 清新 / 擦边微露 / NSFW`，老板键强制锁定 SFW）；可选暗黑战损 `R18G` 收纳于右侧设置勾选栏。
  - 公开版 `promptForgeData.json` 扩充 40 条去重策展词条（舞台/光影/姿势/衣装/构图/暗黑战损氛围）。
- **自定义主题滚轮下拉框 (`CreativeHubView.tsx`, `styles.css`)**:
  - 彻底移除原生 `<datalist>`，全部 5 个维度槽位升级为常显 `▾` 箭头、同主题配色、独立 `overflow-y: auto` + `overscroll-behavior: contain` 的自定义 `SlotCombobox`，鼠标无需悬停即可识别可选，滚轮丝滑滑动不与背景割裂。
- **长驻 Python SQLite 只读 Worker 与零卡顿词库检索 (`unifiedLibraryService.ts`, `addonLoader.ts`, `index.ts`, `preload/index.ts`)**:
  - 由单次 `execFile` 升级为长驻复用 Python SQLite 只读 Worker（`?mode=ro`、`PRAGMA query_only=ON`、`trusted_schema=OFF`），配合 `meta` 预统计、分类与分页内存缓存、索引直查及 `220ms` 搜索防抖；实测 49.5 万条扩展库 `status` 热读 `0.3ms`、分页查询 `0.5~1.9ms`。
  - 扩展包 `manifest.json` 新增 `privateLibraryDbFile` 与 `privateLibraryMediaDir` 自动挂载支持（公开版保持零 `.db` 分发）。
- **创作页常驻「全局画风 / 光影触发词」输入框 (`StudioView.tsx`, `styles.css`)**:
  - 正面提示词上方新增常驻触发词卡片（`localStorage` 持久化），支持出图自动拼接、前置/后置切换、自动去重及 MOSS Layout JSON `summary.caption` 安全注入；从工坊/反推/漫画一键填入创作页时绝不清空。

## v1.5.0
- **完整图片反推 / 元数据解析升级 (`galleryScanner.ts`, `InterrogateView.tsx`, `index.ts`)**:
  - 支持 **PNG / JPEG EXIF / WebP EXIF** 多格式与 **ComfyUI**（含 `Power Lora Loader (rgthree)`、`Lora Loader (LoraManager)`、UI `workflow` 回退）、**WebUI A1111/Forge**、**NovelAI** 元数据读取；支持 **`Ctrl+V` 直接粘贴剪贴板图片**。
  - 完整展示底模 / CLIP / VAE / **LoRA × 权重** / 采样参数 / 尺寸，提供按名称或 Hash 搜索 Civitai、复制原文、复制底模与 LoRA、无元数据时自动 VLM 回退开关及 **「一键全套复刻进创作页」**。
- **自定义配方多图预览相册 (`recipeStore.ts`, `RecipesView.tsx`, `types.ts`)**:
  - 每条自建配方支持最多 **8 张**受管预览图轮播、缩略图切换、追加、删除与设为封面，完全向后兼容原有 `previewImage` 字段。
- **原生 MIT 构图工坊 & 可选离线 Danbooru 词库抽卡 (`promptCraftData.ts`, `PromptCraftModal.tsx`, `danbooruDbService.ts`, `addonLoader.ts`)**:
  - 原生适配 **`Luxvanyu/prompt-craft` (MIT)**：L1–L8 封面骨架与 SVG 线框预览、12 套题材道具/拟声词、9 段式英文 Prompt 编译、MOSS `abs_centralized` `yxyx` Layout JSON 编译与一键随机抽卡。
  - 支持可选挂载本地只读 `danbooru.db`（通过 ComfyUI Python 内置 `sqlite3` `mode=ro` 只读查询，零额外依赖、零数据库内置分发），提供中/日/英角色、画师与标签检索及随机抽卡；扩展包 `manifest.json` 支持 `danbooruDbFile` 自动发现挂载。
  - 左侧导航栏新增 **「工坊」** 直达按钮，创作页提示词栏并排显示 **「构图工坊」** 与 **「Danbooru 抽卡」** 双按钮。
- **原生 MIT MOSS 漫画工作台与默认锁定分镜指南 (`mangaStudioEngine.ts`, `MangaStudioView.tsx`, `App.tsx`, `styles.css`)**:
  - 原生适配 **`Lotus0614/moss-manga-studio` (MIT)**：左侧导航栏新增 **「漫画」** 独立页面，支持多页项目管理、JSON 导入导出、角色表、4 套起手分镜模板、16px 网格拖拽移动/缩放 SVG 画布、实时编译校验与 **「一键填入创作页（MOSS Layout）」**。
  - 分镜参考面板内置通用分镜技巧，并将 **「成人向漫画分镜指南 (R18)」** 设为**默认锁定隐藏**（与内置提示词库一致：点击按钮自主解锁，开启老板键隐私模式强制重锁）。
- **原生 MIT `ComfyUI-APP-MCP` 增强 (`mcpServer.ts`, `AboutModal.tsx`)**:
  - 新增 `@{path}` / `@{file:///...}` / `@{data:...}` / `@{step:N}` 图片引用自动上传与串联解析。
  - 新增 3 个 MCP 工具：`run_workflow_batch`、`compile_prompt_craft`、`compile_manga_page`。
  - 「关于」页完整标注 4 项 MIT 上游开源致谢：`Luxvanyu/prompt-craft`、`Lotus0614/ComfyUI-Prompt-Gallery`、`Lotus0614/moss-manga-studio`、`Lotus0614/ComfyUI-APP-MCP`。

## v1.4.0
- **全局刷新、LoRA 隐私可见性与模型冲突防呆 (`index.ts`, `preload/index.ts`, `App.tsx`, `StudioView.tsx`, `QueuePopover.tsx`, `SettingsView.tsx`)**:
  - 顶栏新增全局刷新按钮与 **`R` / `Alt+R`** 快捷键（输入框聚焦时自动屏蔽裸 `R`），一次联动重扫本地模型库、热刷新 ComfyUI `/object_info` 并刷新画廊与依赖检查，新加底模或 LoRA 无需重启引擎。
  - LoRA 节点卡片与 `+ 添加 LoRA` 面板新增含敏感词 LoRA 的隐藏数量提示与一键「开启私密库显示」按钮（老板键隐私模式下自动隐藏），单 LoRA 过滤器升级支持空格多关键词与 `[R18]` 标识。
  - 配方套用先匹配本地底模，遇不兼容残留底模或 CLIP 覆盖自动回滚至工作流原生默认值；模型卡片与生成前展示跨家族警告及一键回滚按钮，并在提交前拦截硬性 UNet ↔ CLIP 家族冲突。
- **界面体验、成品存放路径与模型收录页码跳转 (`styles.css`, `ui.tsx`, `SettingsView.tsx`, `StudioView.tsx`, `GalleryView.tsx`, `ModelsView.tsx`)**:
  - 外观弹窗与设置页新增 8 种字体预设（含本地自定义字体名）与 `12 / 13 / 14 / 15px` 四档字号切换，附带实时预览与持久化。
  - 新增 `180ms` 零显存轻量页面切换淡入动画（适配 `prefers-reduced-motion`），保持创作页与反推页挂载状态不丢失。
  - 新增快捷成品存放目录（`customExportDir` / `customExportMode`），支持移动省空间、复制双份或恢复默认，归档时防重名并校验文件大小，画廊支持双目录快捷切换且预览无缝衔接。
  - 本地模型收录上下双分页栏与在线搜库新增输入页码直接跳转、`首页` / `末页` 快捷按钮、回车提交、页码夹紧与翻页自动回顶。
  - 新增出图 / 出视频完成提示音（Web Audio API 零显存合成三档音色：`星铃和弦` / `水晶风铃` / `轻柔提示`，设置页可开关、调音量与试听，按任务 ID 去重，报错或中断不误响）。
  - 优化启动引擎后的顶栏响应式布局（收紧间距、上调次要文字折叠断点并将红色「停止」按钮独立于滚动区），确保常见分辨率与缩放下按钮完整显示。
  - 新增「作者推荐项目 · LightCC 光算云」原生推荐卡与侧栏底部轻量「云炼丹」弹窗（官方创作者邀请外链，纯调用系统默认浏览器打开，零 `<webview>` / 零 `<iframe>`）。
- **多引擎工作流预设与编译器扩展 (`workflowCompiler.ts`, `builtinPresetStore.ts`, `baseModelClassifier.ts`, `qwen21Guardrails.ts`, `MultiRefSlotsPanel.tsx`)**:
  - 内置工作流扩展至 49 套，涵盖 Qwen-Image-2.1 文生图 / RGBA / 单图多图修图 / 功能型 LoRA / 扩图 / 原生 PE 扩写 / 姿势迁移 / 三视图 / 九宫格分镜 / 换装 / 四格透明贴纸、Z-Image 极速出图与灰度上色接力、MOSS 骨骼控姿与多 LoRA 串联、多模型接力上色改字、商品白底图与老照片修复等。
  - 编译器支持 `TextEncodeQwenImage21` V3 Autogrow、`TextGenerate` 原生 PE、`ModelPatchLoader` 依赖识别及 Qwen 2.1 防呆提醒。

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
