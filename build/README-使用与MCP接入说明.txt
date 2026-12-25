猫猫工作台 v1.7.0 · 使用与 Agent MCP 接入说明

原作者 Tears357 · 仅限非商业使用。许可全文见程序同级目录 LICENSE.txt 或「关于猫猫工作台」。
严禁售卖、打包收费、付费整合及收费培训卖课。免费分发须保留署名、附上许可并依相同许可公开对应源码。
原版 v1.2.6 及更早版本已授予的 MIT 权利不受影响。对应源码见同批发布的「猫猫工作台-v1.7.0-GitHub源码包.zip」。
GitHub 源码仓库：https://github.com/Tears357/neko-workbench

1. 快速上手（全功能二合一标准版）
- v1.7.0 新增：Arch Linux / Omarchy `dist:linux` pacman 打包支持；工作流多选与多文件拖拽批量导入（「最近导入」扩容至 200 条）；社区工作流「MOSS 七槽·复刻原图 16:9 真4K」；设置页「网络与代理节点设置」与模型页直达；MCP 一键接入 OpenAI Codex 与 Grok Bot Desktop 直连 JSON 复制；内置「原生SeedVR2 本地视频2倍超分」与「ACE-Step 1.5 视频AI配乐合成」工作流预设；Tela 三档音频控制、独立 RelayVSR x2 视频超分、无损音轨替换与全模式耗时显示；工坊资料库大库性能优化与精确搜索；全局 LoRA 下拉搜索；画廊 A/B 放大平移与自定义目录锁定；MOSS/Anima 跨家族误报修复、K2 选角缩略图与多项 UI 修复。
- v1.6.2 升级内置 GitHub 更新器支持单任务防重、切页进度保持、取消下载、断流自动 Range 断点续传与镜像回退，同时优化 LoRA/方案卡片手柄拖拽与 Tela 自有模型目录 LoRA 扫描。
- v1.6.1 在「视频 → Tela 裸金属引擎 → LoRA 风格叠加面板」中点击「添加 LoRA」，输入关键词并回车加入。可逐支开关、调权、排序或更换模型。请使用兼容 H3 的本地 .safetensors 文件。MCP 工具 tela_generate_video 的 loras 数组每项填写 path，weight 默认 0.8，mode 可用 branch（默认）、fold 或 ref。
- 首次启动会自动扫描本机 Comfy Desktop、官方 ComfyUI 桌面版以及常见盘符中的便携版 / 整合包目录；支持自动解析 extra_model_paths.yaml（含多盘共享目录）；如需手动指定，请在「设置」中填写 ComfyUI 主目录与额外模型目录。
- 内置 51 套开箱即用工作流（含 K2 白垩光/平面设计、Krea2 原生SeedVR2真4K、原生SeedVR2 本地图片/视频超分、ACE-Step 1.5 视频AI配乐合成及历期多引擎实测工作流，全链路纯原生节点 + 分块解码，支持自由切换底模 / CLIP / VAE）。
- 支持直接将 ComfyUI 工作流 .json 拖入窗口自动反射参数模块，支持核心底模 / Checkpoint / CLIP / VAE 与空潜空间尺寸直接切换，内置 LoRA 面板切换/增删、拖拽或箭头调整 LoRA 串联先后顺序、LoRA 收藏与视觉置顶、`LoraManager` / `rgthree` / `XB_*` 节点编译自动兼容降级、`ResolutionSelector` V3 选项自动对齐，并支持 `%date:...%` 输出路径占位符自动展开；常用配置可点击「存为预设」长期保存在本地。
- 独立「社区」与本地方案库：左侧独立「社区」页面支持分享与一键拉取脱敏 ComfyUI 工作流（.json）、LoRA 配方方案以及提示词模板/光影构图风格预设（一键载入创作区、存为预设、追加叠加提示词或存进本地词库），支持 GitHub 零服务器源（5 级国内镜像自动回退 + Issue 审核自动入库）与自定义社区 API 双源切换，附带本地审核台；在「方案」页支持新建/重命名/删除自定义分组、一键按【标签】归类、自由拖拽前置与图钉置顶、绑定展示图及导入/导出 `.recipe.json` 配方包。
- R18 私密模型板块与防社死遮罩（红C站模式）：可在「设置 → 隐私防护」开启本地 R18 模型与 LoRA 私密板块（纯逻辑隔离，不改动磁盘文件夹，自动识别 nsfw/r18 目录）；支持零显存纯色幕布与 CPU Canvas 像素马赛克两种防社死遮罩、R18 成片自动标记隐藏、创作区与画廊均支持右键菜单移入回收站删除/私密标记，以及顶栏「隐私模式」（快捷键 `Ctrl+Shift+H`）一键全身隐身。
- 预览视口悬停操作条：生图结果与画廊卡片支持悬停调出操作条，可自定义倍率（1.0x~4.0x）一键触发原生 SeedVR2 图片/视频超分（需 ComfyUI ≥ 0.42.3）、全屏灯箱查看或一键导入该图工作流参数；可在「设置」导入自定义超分工作流。
- 导入工作流时会自动比对本地模型库（支持子目录与无扩展名模糊匹配推荐）与自定义节点，缺少必需模型或自定义节点时会锁定出图按钮并给出检索下载或插件一键安装引导；点击「刷新模型」同步刷新本地目录与引擎节点缓存。
- 支持直接拖拽 PNG / JPG / WebP 图片到「反推」页面或参考图卡片，自动提取 PNG 原图元数据或调用本机反推节点（QwenVL / PixAITaggerPlus / WD14）。
- 新增功能亮点（v1.3.0 / v1.3.1）：新增「收藏室」页面（典藏画作 / 主题画集 / 水晶卡册 / 角色立牌）与 4 套零显存水晶主题；支持 LoRA 家族联动筛选与面板独立去重、PNG 原图全参数一键复现、顶栏实时队列管理、固定种子单变量批测、纯 2D Canvas 局部重绘遮罩编辑器、多参考图槽位、画廊 2-4 图对比拼图导出以及设置页一键只读环境诊断；v1.3.1 进一步加固收藏档原子写入、4K 遮罩单通道撤销内存上限与批测预处理复用。

2. 工作台内置 GitHub 自动更新
- 工作台已在「设置 -> 工作台版本与 GitHub 自动更新」内置版本检测与更新下载器（默认仓库 Tears357/neko-workbench）。
- 开启「启动时自动检查 GitHub 新版本」后，每次启动会自动比对 GitHub Releases；检测到新版本时顶部栏会弹出「新版本」按钮，点击进入设置即可一键下载新版安装包（自动启动覆盖安装并保留本地配置）或便携压缩包，全程复用模型库里的代理与 GitHub 加速前缀。

3. K2-Editorial 插件如何安装、更新与启用
- 安装、检测更新与导入：在「设置 -> K2-Editorial 官方授权内置扩展」或工作流缺节点引导条中，支持：
  1) GitHub 一键远程安装与一键检查/覆盖更新（复用设置中的代理与 GitHub 加速前缀）；
  2) 夸克网盘备用下载（https://pan.quark.cn/s/bfad1553f7b9）；
  3) 本地 ZIP 一键导入（自动安全解压至 ComfyUI/custom_nodes/Comfyui-K2-Editorial）。
- 如何启用（无需手动开关插件）：
  1) 只要状态显示「已安装」即已就绪；若是新安装或更新，请重启一次 ComfyUI 引擎加载 K2EditorialBuilder 节点。
  2) 回到「创作」页，选中内置的「K2 白垩光标准档（猫猫工作台优化版）」或「K2 平面设计档（猫猫工作台优化版）」，点击「打开 K2 可视化选图面板（选角色 · 选母题）」（或在任意工作流提示词右上角点「K2 长文出题」），即可在工作台内直接浏览 2,432 位角色立绘与 558+ 条母题缩略图并一键应用或生成长提示词，全程无需切回 ComfyUI 原生画布。
- 授权与署名保留（PolyForm Strict License 1.0.0，已获作者授权内置）：
  - 插件作者：灵冻不冻 (lingdongbudong) — https://github.com/lingdongbudong/Comfyui-K2-Editorial
  - 母题创作者：辞雪沐春 — https://space.bilibili.com/1522948414/dynamic

4. 外观同步与启动开场动画
- 点击顶部「主题背景」可开启「跟随 Windows 系统浅色 / 深色模式」，也可点击「一键同步本机桌面壁纸」沿用你的 Windows 桌面壁纸（零显存开销）。
- 启动开场动画：每次启动默认播放精选开场动画，右上角提供 Skip 跳过按钮（或按 Esc 跳过）；可在「设置 -> 外观、背景壁纸与窗口行为」随时关闭动画或调节音量。
- 点击顶部「使用说明」按钮可随时查看内置图文指南并一键打开本文档；在「设置 -> 关于猫猫工作台」可查看版本协议、外部浏览器爱发电支持入口与「特别鸣谢」名单。

5. 模型库、本地模型收录与在线同步缓存
- 左侧「模型」页提供本地与共享模型库扫描，并接入 ModelScope、HF 镜像、Hugging Face、Civitai 与 GitHub 下载源及本地代理一键测速。
- 内置离线「本地模型收录」（来源：小翼，内置基准 2026-12-06），按「生图类 / 视频类」分类收录 45,023 条模型预览，平时检索不占用下载带宽，点击「联网解析下载文件」才按需拉取文件直链；同时每次在「在线模型市场」实时查询 Civitai 的结果也会自动增量同步进本地缓存，下次可直接离线查阅。

6. 词库助手（Prompt Forge）与自定义提示词管理
- 内置 2,742 标签、1,401 位角色（按番剧/游戏/VTuber 精细分类）、302 套预设与 165 套高质量社区/精选模板（保留对应群友来源署名）。
- 支持创作面板正向框「+ 存为提示词」一键收藏，并在词库抽屉内支持新建/编辑/删除、.json / .txt / .md 多选批量导入与 JSON 导出。

7. 挂载外部预设扩展包（可选）
- 本软件内置全部核心功能（万能工作流反射、MOSS 坐标构图画板、词库、反推、MCP、模型与画廊）。
- 如需挂载包含 manifest.json 的外部预设扩展包，可将其命名为 preset-pack 放在主程序同级目录，或在「设置 -> 外部预设扩展包（可选）」中手动选择。

8. Agent / MCP 接管接入说明
- 工作台启动后默认在本地回环地址开启 MCP HTTP 服务：http://127.0.0.1:18188/mcp（可在「设置 -> Agent / MCP 接管服务」修改端口或关闭）。
- 支持 HTTP 直连与零依赖 Stdio 桥接（内置 mcp-stdio.cjs）。在工作台「设置」页可一键接入 DeepSeek Harness (DSH)、OpenAI Codex (CLI / Desktop)、Claude Code、Cursor、Claude Desktop，并提供 Grok Bot Desktop 直连 JSON 一键复制（也可点击「复制 HTTP MCP 配置」「复制 Stdio MCP 配置」或「复制 DSH YAML 配置」）。
- 内置 20 个工具：workbench_status, comfy_control, list_presets, inspect_workflow, generate_image, get_generation_status, interrogate_image, search_prompt_forge, list_models, list_gallery, ui_push_state, list_loras_and_recipes, save_lora_recipe, k2_search_editorial, k2_build_prompt, run_workflow_batch, compile_prompt_craft, compile_manga_page, tela_status, tela_generate_video。
