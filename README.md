# 猫猫工作台 (Neko Workbench · Zero-VRAM ComfyUI Desktop Workbench)

一个面向 ComfyUI 创作者的轻量级、零显存占用（禁用 Chromium GPU 合成）Windows 桌面工作台，内置 **4 套开箱即用工作流**、**GitHub Releases 自动检查与更新**、**K2-Editorial 官方授权扩展一键安装与更新**、**万能工作流反射 / Subgraph 展平与悬停原生 SeedVR2 超分**、**MOSS 坐标构图画板**、**6 源模型库 + 45,023 条离线模型收录（来源：小翼）**、**离线 Prompt Forge 词库 & 自定义模板导入**、**本地反推画风解析** 以及 **内置 Agent / MCP 双模服务（HTTP + 零依赖 Stdio）**。

开源仓库地址：<https://github.com/Tears357/neko-workbench>

## 核心特性

1. **零显存桌面壳、本机外观同步与内置自动更新（0 MB GPU 占用）**
   - 主进程启用 `app.disableHardwareAcceleration()`，渲染层零模糊滤镜、零动态视频壁纸，把宝贵的 6G / 8G 显存完整留给 ComfyUI。
   - 内置樱紫晴空（默认浅色）、夜空星云（暗黑）、浅雾丁香、极简白、极光深海 5 套主题；支持一键 **跟随 Windows 系统浅色 / 深色模式**、**一键同步本机桌面壁纸** 或拖入任意静态壁纸。
   - 内置启动开场动画，右上角默认提供 `Skip` 跳过按钮，支持在「设置」中随时开关与调节音量。
   - **内置 GitHub Releases 自动更新**：在「设置 -> 工作台版本与 GitHub 自动更新」支持启动自动检测与一键检查更新，复用代理/加速前缀下载新版安装包或便携包并自动调起覆盖安装。

2. **傻瓜式 3 步上手 & 4 套内置初始工作流**
   - 自动扫描本机 Comfy Desktop（`installations.json`）、官方 ComfyUI 桌面端以及常见盘符与用户目录下的便携版 / 整合包及 Python 虚拟环境。
   - 内置 4 套开箱即用预设：`K2 白垩光标准档 (3:4)`、`K2 平面设计档 (1:1)`、`Krea2 原生SeedVR2真4K`、`原生SeedVR2 本地真4K超分`。
   - **预览区悬停操作条 & 一键超分**：生成预览与画廊支持悬停自定义倍率（`1.0x~4.0x`）一键调用原生 SeedVR2 图片/视频超分（要求 `ComfyUI ≥ 0.42.3`）、全屏灯箱查看及参数导入，并可在「设置」导入自定义超分工作流 `.json`。
   - 顶部提供「使用说明」快捷弹窗与本地 `README-使用与MCP接入说明.txt` 一键打开入口。

3. **K2-Editorial 官方授权内置集成**
   - 支持「设置 -> K2-Editorial」或缺失节点引导条中的 **GitHub 一键安装 / 检测更新并升级**、**夸克网盘备用下载**（`https://pan.quark.cn/s/bfad1553f7b9`）与 **本地 ZIP 安全解压导入**（防 Zip-Slip 路径穿越）。
   - 工作台原生内置 **「K2 长文出题」可视化选图面板**：无需切回 ComfyUI 原生画布，直接在工作台内浏览 2,432 位角色立绘、558+ 条母题缩略图与服装模板，支持一键应用到 `K2EditorialBuilder` 节点或直接生成长文注入任意工作流提示词。
   - **署名与许可证保留**（PolyForm Strict License 1.0.0，已获作者授权内置）：
     - 插件作者：**灵冻不冻 (`lingdongbudong`)** — <https://github.com/lingdongbudong/Comfyui-K2-Editorial>
     - 母题创作者：**辞雪沐春** — <https://space.bilibili.com/1522948414/dynamic>

4. **万能工作流反射、Subgraph 展平、LoRA 面板与安全编译校验**
   - 自动展开 ComfyUI `definitions.subgraphs` 并重写外层控件覆盖与连线映射；编译时将 `Lora Loader (LoraManager)`、`TriggerWord Toggle (LoraManager)`、`Power Lora Loader (rgthree)` 自动降级为原生 `LoraLoader` / `LoraLoaderModelOnly` 链及触发词内联，并支持直接在侧栏切换或增删 LoRA。
   - 自动对齐 ComfyUI V3 `["COMBO", { options }]` / `ResolutionSelector` 选项（如 `3:4 (Portrait)` → `3:4 (Portrait Standard)`）、自动展开 `%date:yyyy-MM-dd%` 等输出路径占位符、补齐引擎节点缺失必填标量默认值。
   - 载入工作流与点击「刷新模型」时自动比对本地模型库（支持去扩展名与子目录模糊匹配）与 `/object_info` 节点；缺失模型或节点时锁定出图并给出检索或安装引导。

5. **6 源模型中心、45,023 条离线模型收录（来源：小翼）与代理管理器**
   - 接入 `ModelScope`、`HF-Mirror`、`Hugging Face`、`Civitai`、`GitHub`，支持系统/直连/自定义代理与一键测速，下载后自动归位到对应 `models/` 子目录。
   - 内置压缩打包的 **本地模型收录**（`45,023` 条去重模型预览，分「生图类 / 视频类」，内置基准 `2026-12-06`，**来源：小翼**），与在线模型市场模块独立；日常筛选检索零网络开销，仅在点击时按需联网解析真实下载直链；在线市场查询到的模型信息也会自动增量同步至本地缓存。

6. **MOSS 坐标构图画板 · Prompt Forge 词库 · 本地反推**
   - 针对 MOSS-Image 工作流提供可视化网格框选画板，自动导出官方 `abs_centralized` `yxyx` JSON 坐标。
   - Prompt Forge 内置 2,742 标签、1,401 角色（分番剧 / 游戏 / VTuber）、302 套预设与 165 套精选模板（含社区投稿署名与严格隔离的分级管理），并支持「+ 存为提示词」与多文件（`.json`/`.txt`/`.md`）批量导入导出；「反推」页支持 0ms 提取 PNG 元数据及本机 `QwenVL` / `PixAITaggerPlus` / `WD14Tagger` 节点。

7. **内置 Agent / MCP 接管服务**
   - 默认在 `http://127.0.0.1:18188/mcp` 提供 Streamable HTTP MCP 服务，并内置零依赖 `mcp-stdio.cjs` 桥接脚本，暴露 13 个闭环工具。
   - 在「设置」页支持一键快捷接入 DeepSeek Harness (DSH)、Claude Code、Cursor 与 Claude Desktop（自动备份原配置）。

## 快速使用

- **直接安装（推荐）**：下载 [Releases 页面](https://github.com/Tears357/neko-workbench/releases) 中的 `猫猫工作台-Setup-1.0.1.exe` 安装运行（支持覆盖升级并保留用户配置，后续新版可在工作台「设置」内一键检测更新）。
- **绿色便携版**：解压 `猫猫工作台-1.0.1-win-x64.zip` 后直接双击 `猫猫工作台.exe`。
- **历期公开工作流**：仓库内置 [`workflows/`](workflows/README.md) 目录，收录第 1–13 期共 30 套已脱敏低显存工作流（MOSS / Krea2 / MiniMax-H3 / 原生 SeedVR2 4K / Depth 控姿），拖入工作台即可直接解析参数运行。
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

## 开源协议

[MIT License](LICENSE)
