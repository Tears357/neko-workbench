# 历期公开低显存 ComfyUI 工作流合集（第 1–37 期，共 75 套）

本目录收录「猫猫工作台」开源作者历期视频公开的 **75 套已脱敏低显存 ComfyUI 工作流（`.json`）**，涵盖 **6G / 8G 显存优化**、**MOSS-Image / Krea2 / MiniMax-H3 / Z-Image** 生图与视频编辑、**原生 SeedVR2 真 4K 超分**、**3D 人偶与 Depth / Pose 控姿**、**Qwen-Image-2.1 中文排版、透明底、单图修图、多图融合、一键抠图、功能型 LoRA 多槽/扩图、原生官方 PE 自动扩写、双图姿势迁移、多模型接力、单图角色三视图、九宫格电影分镜、黑白漫画上色与跨页配色、商品白底图与场景摄影、老照片修复上色放大、换装与服装平铺图上身、四格表情 RGBA 透明贴纸** 等常用场景。

> **使用方式**：打开 **猫猫工作台**，直接把任意 `.json` 文件拖进创作窗口，工作台会自动展平子图、提取提示词/模型/采样器/LoRA 卡片并生成清晰参数表单；若有缺模型也会自动检查提示并匹配多盘/YAML 模型目录。

| 期数 / 分组 | 目录 | 数量 | 核心亮点与适用场景 |
| :--- | :--- | :---: | :--- |
| 第 01 期 | `01_MOSS_8G_口碑提速版/` | 3 | 主力口碑提速版（高速 / 极致画质 / 多 LoRA 自由串联开关版，支持 MOSS 坐标构图） |
| 第 02 期 | `02_MOSS_6G_极限降压救砖版/` | 1 | 6G 显存 + 16G 内存极限降压救砖分支 |
| 第 05 期 | `05_MiniMaxH3_8G_双图编辑极速版/` | 2 | MiniMax-H3 8G 双图编辑（全自动看图版 / 极简手写词版） |
| 第 06 期 | `06_MiniMaxH3_8G_视频稳跑与联动版/` | 3 | 8G 视频稳跑救砖、MOSS 首帧联动 H3、首尾帧图生视频 |
| 第 07 期 | `07_Krea2_8G_概念原画与BA画风极速版/` | 3 | Krea2 Turbo 8G 纯原画、BA 二次元画风、万能参考图吸画风 |
| 第 08 期 | `08_Krea2_MOSS_8G_像素域接力真4K/` | 3 | Krea2 + MOSS 接力真 4K、本地图片 87 秒真 4K 精修、SeedVR2 纯像素超分 |
| 第 09 期 | `09_MiniMaxH3_8G_视频换人与换背景/` | 2 | 8G 参考图 / 纯文字视频换人与换背景 |
| 第 10 期 | `10_Krea2_原生SeedVR2_8G百秒真4K/` | 4 | 零第三方放大插件，ComfyUI 原生 SeedVR2 8G 百秒真 4K 直出、超分与多 LoRA 自由串联版 |
| 第 11 期 | `11_Krea2_原生双阶段精修_3D手办与光影真4K/` | 2 | PVC 3D 手办质感 & 2.5D 逆光树影双阶段真 4K 直出 |
| 第 13 期 | `13_Krea2_8G_3D人偶与深度控姿_真4K全能版/` | 4 | 参考图 Depth 深度控姿、3D 人偶手调、文生 DWPose 骨架图、Pose 实验分支 |
| 第 22 期 | `22_MOSS_8G_骨骼动作与7种控制系列/` | 1 | MOSS SFT 原生 DWPose 骨骼控姿（手脸关键点 + `ai-toolkit` 格式 + 多 LoRA 空槽） |
| 第 23 期 | [23_Qwen21_8G_原生文生图_中文排版与透明底/](./23_Qwen21_8G_原生文生图_中文排版与透明底/) | 2 | Qwen-Image-2.1 Turbo 原生 8 步文生图，双引号中文排版与 64 通道 VAE 透明底 PNG |
| 第 24 期 | [24_Qwen21_8G_单图指令修图与一致性控制/](./24_Qwen21_8G_单图指令修图与一致性控制/) | 1 | Qwen-Image-2.1 Turbo 原生单图 `denoise=1` 语义修图与一致性 LoRA 边界实测（含空槽 BYPASS 与非商用声明） |
| 第 25 期 | [25_Qwen21_8G_多图指令编辑与一键透明PNG抠图/](./25_Qwen21_8G_多图指令编辑与一键透明PNG抠图/) | 2 | Qwen-Image-2.1 Turbo 原生 2～4 路多图融合（`cpu` 预取 KV 缓存加速）与 64 通道 VAE 一键透明 PNG 抠图 |
| 第 26 期 | [26_Qwen21_8G_功能型LoRA多槽搭配与扩图/](./26_Qwen21_8G_功能型LoRA多槽搭配与扩图/) | 2 | Qwen-Image-2.1 Turbo 纯 DiT 功能型 LoRA 空槽多槽（移除/换头/换身/一致性）与原生 `ImagePadForOutpaint` 扩图画布 |
| 第 27 期 | [27_Qwen21_8G_原生官方PE自动扩写与多模态修图/](./27_Qwen21_8G_原生官方PE自动扩写与多模态修图/) | 2 | ComfyUI 原生 `TextGenerate` 零插件直驱官方 PE-T2I / PE-I2I `w4a8` 自动扩写（中英文短句扩千字描述 + 看图改图） |
| 第 28 期 | [28_Qwen21_8G_双图姿势迁移与DWPose骨架辅助/](./28_Qwen21_8G_双图姿势迁移与DWPose骨架辅助/) | 2 | Qwen-Image-2.1 Turbo 双图语义姿势迁移（原生动作照双图参考 / DWPose 彩色骨架辅助） |
| 第 29 期 | [29_多模型接力_8G_线稿上色与SeedVR2超分/](./29_多模型接力_8G_线稿上色与SeedVR2超分/) | 4 | 千问 2.1 双图改字换物、MOSS 提线接 Krea2 两段上色、上色后再改字及独立 SeedVR2 2 倍超分 |
| 第 30 期 | [30_ZImage_8G_极速出图与灰度上色及Base接力/](./30_ZImage_8G_极速出图与灰度上色及Base接力/) | 4 | Z-Image 原生零插件：Turbo 8 步极速出图与中文海报、Union Lite 2602 灰度上色、Base 2 + Turbo 6 接力与 Base 25 步 |
| 第 31 期 | [31_Qwen21_8G_单图角色三视图与双图辅助/](./31_Qwen21_8G_单图角色三视图与双图辅助/) | 3 | Qwen-Image-2.1 单图一次生成三视图、正侧背独立生成与拼版、自动正面参考双图辅助拼版 |
| 第 32 期 | [32_Qwen21_8G_九宫格电影分镜与单格重绘/](./32_Qwen21_8G_九宫格电影分镜与单格重绘/) | 3 | Qwen-Image-2.1 单图九宫格与九张切片、重点三镜自动重绘拼版、单张切片独立重绘 |
| 第 33 期 | [33_多引擎_8G_黑白漫画上色与跨页配色/](./33_多引擎_8G_黑白漫画上色与跨页配色/) | 4 | 灰度保稿、精细线稿重绘、双图跨页、三图双人，均附墨线与对白保护 |
| 第 34 期 | [34_Apache20_8G_商品白底图与场景摄影商用/](./34_Apache20_8G_商品白底图与场景摄影商用/) | 3 | 单色底抠图、Z-Image 空景回贴与双层投影、透明字层合成 |
| 第 35 期 | [35_多引擎_8G_老照片修复上色与放大/](./35_多引擎_8G_老照片修复上色与放大/) | 4 | 轻去噪保真放大、SeedVR2 两倍细节增强、Z-Image 灰度推测上色、Krea 2 遮罩局修硬回贴 |
| 第 36 期 | [36_Qwen21_8G_换装与服装平铺图上身/](./36_Qwen21_8G_换装与服装平铺图上身/) | 3 | Qwen-Image-2.1 双图平铺换装（含可选一致性空槽）、DWPose 骨架稳姿换装、同款遮罩局改换装 |
| 第 37 期 | [37_Qwen21_8G_四格表情与RGBA透明贴纸/](./37_Qwen21_8G_四格表情与RGBA透明贴纸/) | 3 | Qwen-Image-2.1 第二版圆弧四格表情与 F 清理透明贴纸、已有 RGBA 清理分切、白底四格去背重绘 |
| 额外 01 | `额外01_MOSS_8G_特调模型与8步LoRA专版/` | 2 | MOSS 特调底模 + 8 步 DMD2 / LoRA 极速分支 |
| 额外 02 | `额外02_MOSS_8G_MiaoMiao双特调底模专版/` | 3 | MiaoMiao Harem 1.1 / RealSkin 1.0 / 40 步 Spectrum 极致画质 |

## 第 23 期使用说明

Qwen-Image-2.1 遵循 Qwen Research License，仅限非商业研究或评估。推荐配置为 NVIDIA 8GB 显存及以上 + 32GB 内存及以上。请使用含 `TextEncodeQwenImage21` 和 `QwenImage21Cache` 的 ComfyUI，无需额外插件。

配套模型请放在以下位置。

- `ComfyUI/models/diffusion_models/qwen_image_2.1_turbo_int8_convrot.safetensors`
- `ComfyUI/models/text_encoders/qwen3vl_8b_w4a8.safetensors`
- `ComfyUI/models/vae/qwen_image_2.1_vae_bf16.safetensors`

两版均使用 Euler 和 8 步 ManualSigmas。请保持 **CFG=1.0**，负面提示词留空，用自然语言直接描述目标画面，勿加括号权重或逗号标签。可在空潜空间画布上修改宽高，LoRA 与预览默认旁路。

- **中文排版与文生图** 使用 896 × 1152 画布。替换 `"猫猫茶屋"` 中的文字，并描述文字的位置、颜色和字体。
- **原生 RGBA 透明底版** 使用 1024 × 1024 画布。替换玻璃茶杯时保留 `transparent background`，在支持透明通道的查看器中检查保存的 PNG。

## 第 24 期使用说明

第 24 期单图指令修图沿用上方相同的 3 个 Qwen-Image-2.1 基础权重，遵循 **Qwen Research License（仅限非商业用途）**：

- 保持 **CFG=1.0**、自然语言整句下达修改与保留要求（切勿加标签和权重符号）。
- `TextEncodeQwenImage21` 输出 `latent` 已直接对齐输入原图宽高比；`LoraLoaderModelOnly` 默认 `mode: 4`（Bypass，**零第三方权重搬运**）。
- 若需在换装、改材质或调光影时压低背景漂移，可按社区索引自备 `Consistency LoRA` 放入 `ComfyUI/models/loras/`，推荐强度 **`0.50 ~ 0.70`**；**大幅修改人物动作/朝向或移除大型主体时请保持关闭**，防止肢体穿模或残影。

## 第 25 期使用说明

第 25 期同样沿用上方 3 个 Qwen-Image-2.1 基础权重，零额外第三方插件，遵循 **Qwen Research License（仅限非商业用途）**：

- **多图指令融合编辑**：内置 4 路参考槽位（`图 1` 决定输出画幅，`图 3 / 图 4` 默认 `mode: 4` Bypass，可在 **猫猫工作台** 内按需启用/上传）；默认将 `QwenImage21Cache` 设为 `cpu / default`（实测 4 图融合耗时由 `141.60s` 降至 `39.50s`，提速 `3.58x`）。
- **一键透明 PNG 抠图**：单图输入直接由原生 64 通道 VAE 写出 4 通道 `RGBA` PNG，保持 **CFG=1.0** 并建议附带 `无白边，无贴纸描边，边缘干净自然，transparent background`。

## 第 26 期使用说明

第 26 期沿用上方相同的 3 个 Qwen-Image-2.1 基础权重，遵循 **Qwen Research License（仅限非商业用途）**，工作流采用全关闭空槽占位（**零第三方权重搬运**），在 **猫猫工作台** 内免装 `rgthree-comfy` 亦可自动降级为原生 `LoraLoaderModelOnly`：

- **功能型 LoRA 多槽搭配**：实测 `万物移除Remove_GH` 推荐 `0.80`（且移除大面积物体时关闭一致性 LoRA 防残影）；`bfs_head_v1.1` 推荐 `0.85~1.00`（可叠 `一致性 0.50` 压低服装/背景漂移），换头/换身须开启图 2 并在提示词句首加上 `head_swap:` 或 `body_swap:`。
- **原生扩图画布**：集成 `ImagePadForOutpaint` 四向外扩与羽化调节；强烈建议在槽 1 启用扩图 LoRA（实测 `0.80` 可将原图核区 MAE 由 `52.99` 压降至 `3.33`）。

## 第 27 期使用说明

第 27 期沿用上方相同的 3 个 Qwen-Image-2.1 基础权重，并新增官方 PE 权重（放入 `ComfyUI/models/text_encoders/`），**100% 纯原生零插件运行**，遵循 **Qwen Research License（仅限非商业用途）**：

- **文生图自动扩写**：由原生 `TextGenerate` 加载 `qwen3.5_9b_qwen_image_2.1_pe_t2i_w4a8.safetensors`，支持中文或英文短句一键扩写；生图端仍保持 `qwen3vl_8b_w4a8.safetensors`。
- **多模态图生图扩写**：加载 `qwen3.5_9b_qwen_image_2.1_pe_i2i_w4a8.safetensors` 并接入 `LoadImage`，自动看懂原图构图并重写修图指令，同时锁定 **CFG=1.0** 与 8 步官方 `ManualSigmas`。

## 第 28 期使用说明

第 28 期沿用上方 3 个 Qwen-Image-2.1 基础权重，遵循 **Qwen Research License（仅限非商业研究或评估）**。建议配置 NVIDIA 8GB 显存及以上 + 32GB 内存及以上，`ComfyUI 0.43.2`，默认 CPU/default 缓存、CFG=1.0、Euler 与官方 8 步 `ManualSigmas`：

- **01 原生双图姿势迁移**：纯原生零插件，图 1 上传人物原图（决定输出画幅），图 2 上传单人动作参考照。
- **02 DWPose 骨架辅助控姿**：额外需要 `comfyui_controlnet_aux` 插件，以及置于 `ComfyUI/custom_nodes/comfyui_controlnet_aux/ckpts/yzd-v/DWPose/` 的 `yolox_l.onnx` 和 `dw-ll_ucoco_384.onnx`。输入普通动作照即可自动提取彩色骨架作为第二参考图。

## 第 29 期使用说明

第 29 期为多模型接力，实测环境 `ComfyUI 0.43.2`、NVIDIA 8GB 显存及以上 + 32GB 内存及以上，需安装 **`ComfyUI-Easy-Use`**（使用 `easy cleanGpuUsed` 在阶段切换时释放占用）。涉及模型请按需放在 `ComfyUI/models/` 下对应子目录：

- **Qwen-Image-2.1（01、03）**：`diffusion_models/qwen_image_2.1_turbo_int8_convrot.safetensors`、`text_encoders/qwen3vl_8b_w4a8.safetensors`、`vae/qwen_image_2.1_vae_bf16.safetensors`（遵循 **Qwen Research License**，仅限非商业研究或评估）。
- **MOSS-Image（02、03）**：`diffusion_models/moss_image_sft_int8_convrot.safetensors`、`text_encoders/qwen3.5_9b_w4a8_gptq.safetensors`、`vae/flux2-vae.safetensors`、`loras/moss_image_edit_lora_rank_64_bf16.safetensors`、`loras/moss_image_sft_4_steps_lora_v2_600_avg_rank_72_bf16.safetensors`（遵循 **Apache-2.0**）。
- **Krea 2（02、03）**：`diffusion_models/krea2_turbo_int8_convrot.safetensors`、`text_encoders/qwen3vl_4b_fp8_scaled.safetensors`、`vae/qwen_image_vae.safetensors`、`loras/krea2_lineart_edit_v1.safetensors`（使用前请阅读并遵守 **Krea 2** 社区许可）。
- **SeedVR2（04 及可选两倍超分）**：`diffusion_models/seedvr2_7b_int8_convrot.safetensors`、`vae/ema_vae_fp16.safetensors`（遵循 **Apache-2.0**）。
- **使用顺序**：已有成图改字换物用 `01`；提线转水彩上色用 `02`；提线上色后再改字合成用 `03`；只做两倍超分用 `04`（`01`～`03` 内置的 SeedVR2 超分组默认旁路）。

## 第 30 期使用说明

第 30 期为 **Z-Image** 系列，实测环境 `ComfyUI 0.43.2` **纯原生零插件**，遵循 **Apache-2.0** 许可。建议配置 NVIDIA 8GB 显存及以上 + 32GB 内存及以上：

- **基础三件套**：`ComfyUI/models/diffusion_models/z_image_turbo_int8_convrot.safetensors`、`ComfyUI/models/text_encoders/qwen_3_4b_fp8_mixed.safetensors`、`ComfyUI/models/vae/ae.safetensors`。
- **灰度上色与 Base 接力扩展权重**：`ComfyUI/models/model_patches/Z-Image-Turbo-Fun-Controlnet-Union-2.1-lite-2602-8steps.safetensors`、`ComfyUI/models/diffusion_models/z_image_int8_convrot.safetensors`。
- **4 套工作流**：`01` Turbo 8 步极速出图与中文海报（CFG=1.0）、`02` 灰度照片一键上色（约 1 MP 自动适配画幅，强度 1.00）、`03` Base 2 步（CFG=4.0）接 Turbo 6 步（关闭加噪）两段接力、`04` 独立 Base 25 步文生图对照。

## 第 31 期使用说明

第 31 期沿用上方 3 个 Qwen-Image-2.1 基础权重，`ComfyUI 0.43.2` **纯原生零插件**，遵循 **Qwen Research License（仅限非商业研究或评估）**。三套工作流均只需上传一张全身竖图，默认 CFG=1.0、Euler 8 步、CPU/default 参考缓存：

- `01` 单图一次生成横向三视图（1440×736）；
- `02` 用同一原图分别生成正、侧、背三张独立图并自动横向拼版（2688×1152）；
- `03` 自动先出正面，再将原图与新正面双图送入侧、背分支并拼版。

## 第 32 期使用说明

第 32 期沿用上方 3 个 Qwen-Image-2.1 基础权重，`ComfyUI 0.43.2` **纯原生零插件**，遵循 **Qwen Research License（仅限非商业研究或评估）**。默认 CFG=1.0、Euler 8 步、CPU/default 参考缓存：

- `01` 单张人物全身竖图生成 1344×768 九宫格电影分镜及 9 张 448×256 切片；
- `02` 上传 `01` 生成的原尺寸整图，自动重绘第 1、5、8 镜并拼出新版九宫格预览（1260×720）；
- `03` 上传任意单张 448×256 切片单独重绘。

## 第 33 期使用说明

使用 ComfyUI 0.43.2，建议 8 GB 显存、32 GB 内存，一次运行一套。原稿请用 512 × 640 的黑白 RGB PNG。另上传同尺寸黑白遮罩，白色覆盖气泡边框、白底和全部文字，外部纯黑。没有对白时上传纯黑图。不要把原稿当遮罩，也不要把遮罩接入参考图。两份输出在 `Ep33_Manga/release33/`，raw 为直出，ink 贴回原稿灰度 ≤16 的暗部与白色遮罩范围。人物换位时先核对重影。

- 01 灰度保稿。Union 2.1 Lite 2602 默认 1.00，可调至 0.80。Apache-2.0 商用候选，另核对素材授权。
- 02 精细重绘。需要 ComfyUI-Krea2-Ostris-Edit。线稿 LoRA 0.85，反相后分块编码，Ostris 文本节点不接 VAE。前八步带线稿，后两步用底模。两处英文提示词要一起改。遵守 Krea 2 社区许可。
- 03 双图跨页。图 1 换页，图 2 固定同一角色彩色设定。
- 04 三图双人。图 2 绑定左侧长发角色，图 3 绑定右侧短发角色。换人时同步改图序、方位与颜色。03、04 均用 CPU/default 缓存和八步噪声序列，参考图建议 384 × 384，按 Qwen Research License 仅供非商业研究或评估。

## 第 34 期使用说明

ComfyUI 0.43.2 原生节点，零插件。先准备 768 × 768、均匀单色底、无投影的 RGB PNG，商品底边放在 y≈648，顶部留出 130 像素。逐套替换 example.png，输出在 `Ep34_Product/release34/`。

- 01 无需模型。左上角取色，按 RGB 三通道绝对差之和抠图，输出 01_mask、01_rgba、01_white。先检查镂空、细线和浅色边缘。底色残留可提高 0.12 阈值，商品缺损则降低。近色、渐变背景和真实透明玻璃需另做遮罩。
- 02 仅加载 Z-Image Turbo 三件套，建议 8 GB 显存、32 GB 内存，8 步、CFG 1、单张。上传 01_rgba，得到 02_empty 空景、02_flat 硬贴、02_scene 双层投影与微羽化。改种子或空景提示词可换背景。若商品底边移动 Δy，底部截取与两层投影的 y 坐标也要同量移动，避免悬空。
- 03 无需模型。用随包 HTML 在 Edge 或 Chrome 打开 02_scene，修改主副标题、规格和字号，检查留白后导出透明字层。第一处上传原场景，第二处上传同尺寸透明字层，得到 03_poster。也可在工具内直接导出海报。安全线不参与导出，溢出检测不识别商品位置，须自行核对遮挡。

工作流和工具按 Apache-2.0 提供。模型来源见 Notice.txt。使用者需自行核实商品、字体、商标、文案和成品用途的授权。

02 的模型相对 models 目录为 `vae/ae.safetensors`、`text_encoders/qwen_3_4b_fp8_mixed.safetensors`、`diffusion_models/z_image_turbo_int8_convrot.safetensors`。本目录只收录 JSON，离线工具与许可见第 34 期公开源或夸克核心层。

## 第 35 期使用说明

全部 4 套为 `ComfyUI 0.43.2` 纯原生零插件工作流，输出保存在 `Ep35_OldPhoto/release35/`，不含任何非商业受限模型（如 `Qwen-Image-2.1`）。请按对应上游许可使用：

- **01 轻去噪与保真两倍放大（零权重）**：`ImageBlur(1, 0.85)` → `Lanczos 2×` → `ImageSharpen(α 0.35)`，人脸保真误差最低。
- **02 SeedVR2 两倍细节增强与校色（Apache-2.0）**：需 `diffusion_models/seedvr2_7b_int8_convrot.safetensors` 与 `vae/ema_vae_fp16.safetensors`；新增纹理属于「推测补绘」。
- **03 Z-Image 灰度老照片推测上色（Apache-2.0）**：沿用 Z-Image 三件套加 `model_patches/Z-Image-Turbo-Fun-Controlnet-Union-2.1-lite-2602-8steps.safetensors`；默认强度 `0.80`（人脸优先），可调至 `1.00`（衣色优先），属于「推测配色」。
- **04 Krea 2 遮罩局部破损修复与硬回贴（Krea 2 社区许可）**：需 `diffusion_models/krea2_turbo_int8_convrot.safetensors`、`text_encoders/qwen3vl_4b_fp8_scaled.safetensors` 与 `vae/qwen_image_vae.safetensors`；上传同尺寸红通道遮罩（白区=修复），通过原生 `ImageCompositeMasked` 硬回贴确保遮罩外像素零改动。

## 第 36 期使用说明

第 36 期沿用上方 3 个 Qwen-Image-2.1 基础权重，遵循 **Qwen Research License（仅限非商业研究或评估）**。默认 CFG=1.0、Euler 8 步、CPU/default 缓存：

- **01 双图平铺换装（默认主流程 · 零插件）**：图 1 上传人物原图，图 2 上传净底服装平铺图；无需遮罩，支持长短袖切换、裤改裙及前景手臂/咖啡杯/包带遮挡。内置默认旁路的 `LoraLoaderModelOnly` 空槽（可按需启用一致性权重 `0.70`）。
- **02 DWPose 骨架稳姿换装（进阶）**：需 `comfyui_controlnet_aux` 及 DWPose 离线 ONNX（`yolox_l.onnx`、`dw-ll_ucoco_384.onnx`），自动从图 1 提取骨架作为第三参考图，提升肩宽与比例稳定性。
- **03 同款遮罩局改换装（专项辅助 · 零插件）**：**仅限同袖长/同剪影微改**（短改长、裤改裙或前景有细包带时请改用 `01`）。

## 第 37 期使用说明

第 37 期 `01`、`03` 沿用上方 3 个 Qwen-Image-2.1 基础权重，遵循 **Qwen Research License（仅限非商业研究或评估）**；`02` 仅使用 `ComfyUI 0.43.2` 原生图像处理节点，无需加载模型（若输入来自 Qwen-Image-2.1，仍须遵循原模型许可）。全部纯原生零插件：

- **01 圆弧四格表情与 F 透明贴纸**：单张 7:9 竖图直出原生 RGBA 四格、F 清理整图与 4 张切片（换角色时请替换提示词中的人物与服装描述）；
- **02 已有 RGBA 四格图 F 清理与分切**：无采样清理低透明度残留并切分，无法处理白底图；
- **03 白底四格去背景与 F 透明贴纸**：重新生成透明背景并执行 F 清理，五官或手势可能变化。
- **居中导出提示**：工作流内为 `512×512` 固定等分切片；如需自动寻找全透明缝隙并居中导出，请配合公开分包随附的离线 HTML 工具使用。

---

- 全部工作流均为纯 `.json` 流程文件，**不包含任何模型权重或个人隐私路径**。
- 下载配套模型可使用工作台内置的 **「模型 -> 在线模型市场」**（聚合魔搭 / HF 国内镜像 / Hugging Face / Civitai 绿站 / GitHub）或配置已有共享模型目录（支持 `extra_model_paths.yaml` 自动识别）。
