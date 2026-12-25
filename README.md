# 猫猫工作台 (Neko Workbench · Zero-VRAM ComfyUI Desktop Workbench)

[![许可范围：仅限非商业使用](https://img.shields.io/badge/License-Non--Commercial-B45309)](./LICENSE)

> [!IMPORTANT]
> **开源与使用许可声明｜源码公开，仅限非商业使用**
>
> **猫猫工作台（neko-workbench）** 由 **Tears357** 创作。欢迎免费学习、使用、修改和分享。未经权利人另行书面许可，**严禁商业售卖、打包收费、付费整合包、收费培训及卖课**，也不得借会员、订阅等方式变相收费。
>
> 免费分发原版或修改版时，请保留 **Tears357** 署名、项目地址、版权声明及完整许可，按相同许可免费公开对应源码。修改版须标明改动和日期。通过网络提供修改版时，须向所有远程用户显著提供免费获取对应源码的入口。
>
> 本项目采用[自定义非商业许可](./LICENSE)，引用 GNU AGPL-3.0 的源码共享条款，未按标准 AGPL 授权。第三方内容和旧版分别适用各自随附的许可。
>
> 本次为 v1.2.6 许可更新版及后续版本（含 v1.3.0 / v1.3.1 / v1.4.0 / v1.5.0 / v1.5.1 / v1.5.2 / v1.6.0 / v1.6.1 / v1.6.2 / v1.7.0 / v1.7.1），仅限非商业使用。原版 v1.2.6 的 MIT 授权仍然有效。

一个面向 ComfyUI 创作者的轻量级、零显存占用（禁用 Chromium GPU 合成）Windows 桌面工作台，内置 **51 套开箱即用工作流**、**GitHub Releases 自动检查与更新**、**K2-Editorial 官方授权扩展一键安装与更新**、**万能工作流反射 / Subgraph 展平与悬停原生 SeedVR2 超分**、**MOSS 坐标构图画板**、**6 源模型库 + 45,023 条离线模型收录（来源：小翼）**、**离线 Prompt Forge 词库 & 自定义模板导入**、**本地反推画风解析** 以及 **内置 Agent / MCP 双模服务（HTTP + 零依赖 Stdio，20 个工具）**。

源码仓库地址：<https://github.com/Tears357/neko-workbench>

## 核心特性

1. **零显存桌面壳、本机外观同步与内置自动更新（0 MB GPU 占用）**
   - 主进程启用 `app.disableHardwareAcceleration()`，渲染层零模糊滤镜、零动态视频壁纸，把宝贵的 6G / 8G 显存完整留给 ComfyUI。
   - 内置樱紫晴空（默认浅色）、夜空星云（暗黑）、浅雾丁香、极简白、极光深海，以及 4 套零显存水晶主题（星光宇宙、黑曜棱镜、梦幻棱镜、极光水晶）；支持一键 **跟随 Windows 系统浅色 / 深色模式**、**一键同步本机桌面壁纸** 或拖入任意静态壁纸。
   - 内置**水晶收藏室（Crystal Vault）**独立页面（典藏画作、主题画集、水晶卡册、角色亚克力立牌、3D 翻转铭牌与海报导出），角色立牌支持偏好配方与人物 LoRA 双绑定，并与隐私遮罩 / 老板键完全联动。
   - 内置启动开场动画，右上角默认提供 `Skip` 跳过按钮，支持在「设置」中随时开关与调节音量。
   - **内置 GitHub Releases 自动更新**：在「设置 -> 工作台版本与 GitHub 自动更新」支持启动自动检测与一键检查更新，复用代理/加速前缀下载新版安装包或便携包并自动调起覆盖安装，并附带**一键只读环境诊断**。

2. **傻瓜式 3 步上手 & 51 套内置工作流**
   - 自动扫描本机 Comfy Desktop（`installations.json`）、官方 ComfyUI 桌面端以及常见盘符与用户目录下的便携版 / 整合包及 Python 虚拟环境。
   - 内置 51 套开箱即用预设：核心常用（`K2 白垩光标准档`、`K2 平面设计档`、`Krea2 原生SeedVR2真4K`、`原生SeedVR2 本地真4K超分`、`原生SeedVR2 本地视频2倍超分`、`ACE-Step 1.5 视频AI配乐合成`）及历期多引擎实测工作流全覆盖（全链路原生 ComfyUI 节点 + 分块解码）。
   - **顶栏全局刷新、完成提示音与作者推荐**：顶栏新增全局刷新按钮与 **`R` / `Alt+R`** 快捷键（联动重扫本地底模/LoRA 与 ComfyUI `/object_info`）；支持出图/出视频完成提示音（Web Audio 零显存合成三档音色，设置可开关/试听）；提供零网页内嵌的「作者推荐 · LightCC 光算云」纯浏览器外链推荐卡（弹性 GPU 按秒计费云端炼丹）。
   - **预览区悬停操作条、局部重绘与多图工具**：生成预览与画廊支持悬停自定义倍率（`1.0x~4.0x`）一键调用原生 SeedVR2 图片/视频超分（要求 `ComfyUI ≥ 0.42.3`）、全屏灯箱查看、PNG 原图全参数一键复现与 2–4 张多图拼图 PNG 导出；创作页内置纯 2D Canvas 局部重绘遮罩编辑器、多参考图槽位面板、LoRA 家族联动与独立去重、顶栏实时队列管理气泡及固定种子单变量批测。
   - 顶部提供「使用说明」快捷弹窗与本地 `README-使用与MCP接入说明.txt` 一键打开入口。

3. **K2-Editorial 官方授权内置集成**
   - 支持「设置 -> K2-Editorial」或缺失节点引导条中的 **GitHub 一键安装 / 检测更新并升级**、**夸克网盘备用下载**（`https://pan.quark.cn/s/bfad1553f7b9`）与 **本地 ZIP 安全解压导入**（防 Zip-Slip 路径穿越）。
   - 工作台原生内置 **「K2 长文出题」可视化选图面板**：无需切回 ComfyUI 原生画布，直接在工作台内浏览 2,432 位角色立绘、558+ 条母题缩略图与服装模板，支持 **「不使用已有角色（原创 / 从零生成）」** 纯母题原创出词、一键应用到 `K2EditorialBuilder` 节点或直接生成长文注入任意工作流提示词。
   - 预设中缺失白垩光内置 6 支画风 LoRA 时，缺模型引导条内直接提供夸克网盘直达下载链接。
   - **署名与许可证保留**（PolyForm Strict License 1.0.0，已获作者授权内置）：
     - 插件作者：**灵冻不冻 (`lingdongbudong`)** — <https://github.com/lingdongbudong/Comfyui-K2-Editorial>
     - 母题创作者：**辞雪沐春** — <https://space.bilibili.com/1522948414/dynamic>

4. **万能工作流反射、Subgraph 展平、LoRA 串联调序/收藏与独立「社区」大厅**
   - 自动展开 ComfyUI `definitions.subgraphs` 并重写外层控件覆盖与连线映射；兼容主流 **Anima / FLUX / Qwen-Image / Z-Image / SDXL / Illustrious / Pony / SD3.5 / Wan / LTX / GGUF** 等多种底模及加载器，导入或保存工作流时自动按默认底模生成对应分区（如 `Anima 文生图` / `SDXL 文生图`）。
   - **核心模型组件自由切换**：在创作页默认展开 **「核心模型与组件切换（底模 · CLIP · VAE）」** 卡片，支持对任意导入或内置工作流的 UNet 底模、融合大模型、文本编码器（含 `DualCLIPLoader` 双编码器）与 VAE 解码器直接下拉切换，并原生支持 `EmptyLatentImage` 比例/像素编辑。
   - 编译时自动将 `Lora Loader (LoraManager)`、`TriggerWord Toggle (LoraManager)`、`Power Lora Loader (rgthree)` 及上游常见的 `XB_ROCmVAEDecode` / `XB_ImageParamsMaster` / `XB_SageAttentionAccelerator` / `XB_UNetBlockSwap` 自动降级为原生 ComfyUI 节点链与 `VAEDecodeTiled`，支持在「+ 添加 LoRA」内实时多关键词搜索、侧栏切换/增删、**拖拽或箭头调整 LoRA 串联先后顺序**以及**一键收藏与视觉置顶（不篡改真实串联顺序）**。
   - **配方与独立「社区」大厅升级**：在 **「方案」** 页支持新建/重命名/删除自定义分组、一键按 `【标签】` 自动归类、自由拖拽排序与图钉置顶、绑定方案展示图（保存配方时支持直接附带当前预览图）、导入/导出可分享 `.recipe.json` 配方包；左侧独立 **「社区」** 页面直接支持浏览与脱敏分享 **ComfyUI 工作流 (`.json`)**、**LoRA 配方方案** 与 **提示词模板 / 光影 / 构图 / 画风预设**（支持一键载入创作区、存为预设、追加叠加提示词或存入本地词库），采用 GitHub 零服务器源（5 级国内镜像自动回退 + CDN 自动刷新）与自定义社区 API（Cloudflare Workers + D1 + R2）双源架构，附带本地审核台及管理员删改能力。
   - **隐私防护与零显存防遮蔽模式**：支持在「设置 → 隐私防护」开启本地成人/18+ 模型与 LoRA 独立私密板块（逻辑归类，不移动磁盘文件夹）、生成预览自动遮罩与单图临时预览（零显存纯色幕布与 CPU Canvas 像素马赛克）、创作区/画廊右键移入回收站删图以及全局 `Ctrl+Shift+H` 一键隐私模式。
   - 自动对齐 ComfyUI V3 `["COMBO", { options }]` / `ResolutionSelector` 选项（如 `3:4 (Portrait)` → `3:4 (Portrait Standard)`）、自动展开 `%date:yyyy-MM-dd%` 等输出路径占位符、补齐引擎节点缺失必填标量默认值。
   - 载入工作流与调整参数时实时比对本地模型库（支持 NFC/分隔符归一同名匹配、子目录与无扩展名推荐、工作流缺失 LoRA 自动跳过与「一键关闭缺失 LoRA」及真正生效的「忽略锁定继续」）与 `/object_info` 节点；在「模型」页提供 **自定义底模自动分类规则** 与跨盘同名文件分布检查。

5. **6 源模型中心、45,023 条离线模型收录（来源：小翼）与代理管理器**
   - 接入 `ModelScope`、`HF-Mirror`、`Hugging Face`、`Civitai`、`GitHub`，支持系统/直连/自定义代理与一键测速，下载后自动归位到对应 `models/` 子目录。
   - 内置压缩打包的 **本地模型收录**（`45,023` 条去重模型预览，分「生图类 / 视频类」，内置基准 `2026-12-06`，**来源：小翼**），与在线模型市场模块独立；日常筛选检索零网络开销，仅在点击时按需联网解析真实下载直链；在线市场查询到的模型信息也会自动增量同步至本地缓存。

6. **统一「工坊」中心（资料库 · 防冲突脑洞抽卡 · 封面分镜 · 漫画工作台）& 全局触发词 & 完整反推**
   - 左侧导航栏单一清爽入口 **「工坊」**（支持 `display: none` 常驻热缓存与 `localStorage` 持久化），融合 **`资料库`** / **`脑洞抽卡 & 构图`** / **`封面分镜`** / **`漫画工作台`** 四大子页；5 维槽位采用常显 `▾` 箭头的主题化滚轮 `SlotCombobox`，顶部采用双轨分段胶囊栏（`全部类型 / 角色特写 / 全身立绘 / 场景插画` + `全部混抽 / SFW 清新 / 擦边微露 / NSFW`，老板键强制锁定 SFW）。
   - **防肢体错乱智能抽卡引擎**：统一内置 Prompt Forge 全部 25 个分类 / 1,401 角色 / 302 预设 / 165 模板及可选扩展库；支持三套构图方案与快速标签摇一摇双模式，自动过滤主体人数/景别/双手占用与手持道具/基础服装冲突并同步防崩坏负向词。
   - **长驻 SQLite 只读 Worker & 「词库·预设」同款挂载**：支持可选挂载本地只读 `danbooru.db` 或通过扩展包 `manifest.json` 自动加载统一扩展词库与缩略图（公开版零 `.db` 分发），`meta` 预统计与分类/分页缓存实现毫秒级切换；`创作 -> 词库·预设` 与「工坊」共享同一套 `.db` 挂载入口，并附带完整资源包规范与零依赖构建脚手架 [`docs/resource-pack-spec/`](docs/resource-pack-spec/README.md)。
   - **创作页常驻「全局画风 / 光影触发词」输入框**：出图自动拼接（前置/后置切换、去重、兼容 MOSS Layout JSON `summary.caption`），从工坊/反推/漫画一键填入创作页时不会被清空。
   - **MOSS 坐标构图画板 & 完整反推 & 多图配方**：「反推」页支持 **PNG / JPEG EXIF / WebP EXIF** 多格式（ComfyUI / WebUI / NovelAI）解析与 **`Ctrl+V` 粘贴**，展示底模 / LoRA × 权重与 Civitai 搜索并支持 **一键全套复刻进创作页**；自定义配方支持最多 **8 张**多图预览相册。

7. **外部可选挂载 · Tela 裸金属视频引擎（`pi-H3 1.5` + 内联 RelayVSR x2）**
   - 在「视频」页支持以**非内置外部可选挂载**方式接入 `sfumato-ai/tela`（v0.5.26+），提供文生有声视频 (T2VA)、首帧极速 (FL2VA `pi-H3 1.5` 2/4 步 DWD)、跨比例参考 (Ref2VA 竖图/方图直出横屏 16:9) 与 `3×5s` 尾帧接力四模式，并支持内联 `RelayVSR x2` 一体化高清超分、3GB 显存/8GB 内存流式档与 ComfyUI 显存互斥保护（自动 `POST /free`）。
   - 支持拖拽/选图绑定参考图与首帧图（缩略图、分辨率与「已生效」状态回显）、创作页/画廊一键送图、零拷贝多目录模型复用与 `tela doctor --json` 体检；引擎与权重由用户按需自行挂载并独立遵循各自上游许可（Tela BSL-1.1 / MiniMax H3 Community License）。

8. **内置 Agent / MCP 接管服务**
   - 默认在 `http://127.0.0.1:18188/mcp` 提供 Streamable HTTP MCP 服务，并内置零依赖 `mcp-stdio.cjs` 桥接脚本，暴露 **20 个闭环工具**（含 `run_workflow_batch`、`compile_prompt_craft`、`compile_manga_page`、`tela_status`、`tela_generate_video` 与 `@{path}` / `@{file:///...}` / `@{data:...}` / `@{step:N}` 图片引用自动上传串联）。
   - 在「设置」页支持一键快捷接入 DeepSeek Harness (DSH)、Claude Code、Cursor 与 Claude Desktop（自动备份原配置）。

## 快速使用

- **直接安装（推荐）**：下载 [Releases 页面](https://github.com/Tears357/neko-workbench/releases) 中的 `猫猫工作台-Setup-1.7.1.exe` 安装运行（支持覆盖升级自动保留 `preset-pack` 与用户配置，后续新版可在工作台「设置」内一键检测更新）。
- **绿色便携版**：解压 `猫猫工作台-1.7.1-win-x64.zip` 后直接双击 `猫猫工作台.exe`。
- **Omarchy / Arch Linux**：下载 Linux x86_64 的 `.pacman` 安装包后运行 `sudo pacman -U ./猫猫工作台-版本号-linux-x64.pacman`。当前 Linux 包提供桌面应用安装与启动；Windows 桌面主题/壁纸同步等 Windows 专属集成在 Linux 下不可用。
- **v1.7.1** 修复 Tela 裸金属引擎选择「8 秒」时长生成后误报 `ffprobe` 核验失败的问题：将 `DURATION_FRAMES` 规范对齐至 MiniMax-H3 `17k + 5` 合法帧数网格（`{ 3: 73, 5: 124, 8: 192, 10: 243, 15: 362 }`），并放通原始输出溢出后的自动裁切链路（裁切后仍保持严格 `±0.25s` 核验）。
- **v1.6.2** 升级内置 GitHub 更新器支持单任务防重、切页进度保持、随时取消下载、断流自动 `Range` 断点续传与文件头校验；同步优化 LoRA/方案卡片手柄拖拽体验、Tela 自有模型目录 LoRA 自动聚合与混合分隔符模型路径匹配。
- **v1.6.1** 在「视频 → Tela 裸金属引擎 → LoRA 风格叠加面板」中搜索并加入兼容 H3 的本地 LoRA，按卡片调整权重、顺序和模式。引擎与权重均需自行准备。
- **历期公开工作流**：仓库内置 [`workflows/`](workflows/README.md) 目录，收录第 1–13 期共 30 套已脱敏低显存工作流（MOSS / Krea2 / MiniMax-H3 / 原生 SeedVR2 4K / Depth 控姿），拖入工作台即可直接解析参数运行。
- **社区索引**：仓库内置 [`recipes/`](recipes/README.md) 目录与 `recipes/index.json`，工作台左侧独立 **「社区」** 页面可直接拉取与分享工作流、配方方案及提示词/光影构图预设。
- **多盘模型识别**：支持自动解析 ComfyUI `extra_model_paths.yaml`（含 `ComfyUI_Share/models/...` 外置共享目录）与设置页自定义追加多盘模型路径。
- **可选外部预设扩展包**：如需加载第三方预设扩展包，可在工作台主程序同级目录放置 `preset-pack` 文件夹（含 `manifest.json`），或在「设置 -> 外部预设扩展包（可选）」中手动挂载。

## 从源码构建

需要 Node.js 20+ 与 npm：

```bash
npm install
npm run build
npm run icon
npm run dist
```

构建产物输出至 `release/` 目录。

在 Omarchy / Arch Linux 上构建原生 pacman 安装包：

```bash
npm run dist:linux
sudo pacman -U ./release/*-linux-x64.pacman
```

Linux 构建需在 Linux x86_64 环境中执行；生成的安装包位于 `release/`。

## 支持项目 & 特别鸣谢

- 如果你觉得猫猫工作台帮到了你的创作，欢迎到爱发电请作者喝杯无糖饮料：
  - ☕ **爱发电主页**：<https://ifdian.net/a/neko-workbench>
- 社区功能共建鸣谢：**星月夜**（水晶主题、水晶收藏室与效率套件）、**次元硅基猫娘**（LoRA 家族联动与面板去重方案）。
- 上游 MIT 开源致谢：[`Luxvanyu/prompt-craft`](https://github.com/Luxvanyu/prompt-craft)（构图工坊）、[`Lotus0614/ComfyUI-Prompt-Gallery`](https://github.com/Lotus0614/ComfyUI-Prompt-Gallery)（图库与词库参考）、[`Lotus0614/moss-manga-studio`](https://github.com/Lotus0614/moss-manga-studio)（MOSS 漫画工作台）、[`Lotus0614/ComfyUI-APP-MCP`](https://github.com/Lotus0614/ComfyUI-APP-MCP)（APP-Mode MCP 增强）。
- 工作台内可在「设置 -> 关于猫猫工作台」（或使用说明底部）打开关于弹窗查看版本信息、作者支持入口与「特别鸣谢」展示区（后续支持者昵称将随版本更新收录）。

## 使用许可

[猫猫工作台非商业许可全文](./LICENSE) · 原作者 **Tears357**。已按 MIT 发布的 [v1.2.5](https://github.com/Tears357/neko-workbench/blob/v1.2.5/LICENSE) 和 [原版 v1.2.6](https://github.com/Tears357/neko-workbench/blob/fe81101ebb6ef911f22cac904e66166e3a2066e0/LICENSE) 继续适用各自的 MIT 许可。

[适用范围与分发检查项](./LICENSE-CHECKLIST.md)
