import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { WorkflowPreset } from '../shared/types';

function resolveBuiltinWorkflowsDir(): string {
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, 'builtin-workflows'),
        path.resolve(__dirname, '../build/builtin-workflows')
      ]
    : [
        path.resolve(__dirname, '../build/builtin-workflows'),
        path.resolve(process.cwd(), 'build/builtin-workflows')
      ];

  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0];
}

const QWEN21_NOTICE =
  'Qwen-Image-2.1 遵循 Qwen Research License，仅限非商业研究或评估。Turbo 推荐锁定 CFG=1.0。请用自然语言描述画面，用双引号标出画面文字，勿加括号权重或逗号标签。';

const QWEN21_EDIT_NOTICE =
  'Qwen-Image-2.1 遵循 Qwen Research License，仅限非商业研究或评估。单图语义重绘请锁定 CFG=1.0；若叠加一致性 LoRA，换装/局改建议 0.50~0.70，大幅改动作或大面积去主体请保持关闭防穿模残影。';

const QWEN21_FUNCLORA_NOTICE =
  'Qwen-Image-2.1 及衍生功能 LoRA 遵循 Qwen Research License（仅限非商业研究或评估）。实测：移除/扩图推荐 0.80，换头推荐 0.85（叠一致性 0.50 可再降 56.8% 漂移），大面积移除须关闭一致性防残影，换头/换身须开图 2 并补全 head_swap: / body_swap: 前缀。';

const QWEN21_PE_NOTICE =
  'Qwen-Image-2.1 及官方 PE 权重遵循 Qwen Research License（仅限非商业研究或评估）。通过 ComfyUI 0.43.2+ 原生 TextGenerate 零插件直驱，推荐优先选用 w4a8 权重（比 int8_convrot 快 42%+），并锁定 CFG=1.0 与 8 步官方 ManualSigmas。';

const BUILTIN_SPECS: Array<Omit<WorkflowPreset, 'filePath' | 'source'> & { filename: string }> = [
  {
    id: 'builtin-k2-editorial-chalk',
    name: 'K2 白垩光标准档（猫猫工作台优化版）',
    family: 'krea2',
    baseModel: 'Krea2 / Kroma',
    category: 'txt2img',
    badge: 'K2优化版',
    description:
      '基于白垩光标准档重构优化（3:4）：移除 XB_ToolBox / ROCm 节点与嵌套子图，全链路原生 ComfyUI 节点 + 分块解码，支持自由切换底模 / CLIP / VAE。原方案：灵冻不冻 / 辞雪沐春',
    filename: 'Krea2-白垩光标准档-猫猫优化版.json'
  },
  {
    id: 'builtin-k2-editorial-graphic',
    name: 'K2 平面设计档（猫猫工作台优化版）',
    family: 'krea2',
    baseModel: 'Krea2 / Kroma',
    category: 'txt2img',
    badge: 'K2平面优化',
    description:
      '基于 K2 平面设计档重构优化（1:1）：零 XB_ToolBox / 零嵌套子图，全链路原生节点 + 分块解码，支持版面文字替换与自由切换底模 / CLIP / VAE。原方案：灵冻不冻 / 辞雪沐春',
    filename: 'Krea2-平面设计档-猫猫优化版.json'
  },
  {
    id: 'builtin-krea2-seedvr2-4k',
    name: 'Krea2 原生SeedVR2真4K',
    family: 'krea2',
    baseModel: 'Krea2 / Kroma',
    category: 'txt2img',
    badge: '零插件4K',
    description: '8G 显存零插件直出真 4K（Krea2 Turbo + 原生 SeedVR2 7B INT8 2倍超分）',
    filename: 'Krea2-原生SeedVR2-8G真4K.json'
  },
  {
    id: 'builtin-seedvr2-img2img-4k',
    name: '原生SeedVR2 本地真4K超分',
    family: 'krea2',
    baseModel: 'SeedVR2',
    category: 'img2img',
    badge: '4K超分',
    description: '本地图片导入后通过原生 SeedVR2 7B INT8 一键超分放大至真 4K',
    filename: 'SeedVR2-本地图4K超分.json'
  },
  {
    id: 'builtin-seedvr2-video-2x',
    name: '原生SeedVR2 本地视频2倍超分',
    family: 'krea2',
    baseModel: 'SeedVR2',
    category: 'video',
    badge: '视频超分',
    description: '本地视频导入后通过原生 SeedVR2 7B INT8 + 自动时序分块（8G 低显存参数）一键 2 倍超分并保留原音轨（需 ComfyUI ≥ 0.42.3）',
    filename: 'SeedVR2-本地视频2倍超分.json'
  },
  {
    id: 'builtin-acestep15-video-bgm',
    name: 'ACE-Step 1.5 视频AI配乐合成',
    family: 'generic',
    baseModel: 'ACE-Step 1.5',
    category: 'video',
    badge: 'AI配乐',
    description: '纯原生 ComfyUI 节点读取本地视频画面与帧率，使用 ACE-Step 1.5 生成定制 BGM/配乐并按视频时长裁剪回填合成 MP4（需 ComfyUI ≥ 0.42.3 及 ACE-Step 1.5 模型）',
    filename: 'ACE-Step1.5-视频AI配乐合成.json'
  },
  {
    id: 'builtin-moss-8g-lora-switch',
    name: 'MOSS 8G 多LoRA自由串联开关版',
    family: 'moss',
    baseModel: 'MOSS-Image',
    category: 'txt2img',
    badge: '多LoRA开关',
    description: '8G 显存 MOSS 高清高速主力档（4步极速/32步精修可切）+ 默认空槽多 LoRA 串联面板，支持自由添加或一键套用社区配方',
    filename: 'MOSS-8G-多LoRA自由串联开关版.json'
  },
  {
    id: 'builtin-krea2-seedvr2-lora-4k',
    name: 'Krea2 原生SeedVR2 多LoRA真4K',
    family: 'krea2',
    baseModel: 'Krea2 / Kroma',
    category: 'txt2img',
    badge: '多LoRA·4K',
    description: 'Krea2 Turbo 8步直出 + 默认空槽多 LoRA 自由串联面板 + 原生 SeedVR2 7B INT8 2倍真4K超分，支持自由叠槽或一键套用社区配方',
    filename: 'Krea2-原生SeedVR2-多LoRA自由串联4K.json'
  },
  {
    id: 'builtin-moss-8g-pose-control',
    name: 'MOSS 8G DWPose 骨骼控姿版',
    family: 'moss',
    baseModel: 'MOSS',
    category: 'edit',
    badge: '骨骼控姿',
    licenseTag: 'Apache-2.0',
    licenseNotice:
      '社区控制系列 LoRA（thedeoxen/moss-image-control）采用 Apache-2.0 协议允许商用；本预设已锁定 edit_format = ai-toolkit，请勿在提示词中出现 skeleton 字样。',
    description:
      '基于 ComfyUI 原生 TextEncodeMOSSImageEdit + DWPose（含手脸关键点）的 8G 骨骼控姿流程，免疫黑底黑斑并自带多 LoRA 自由串联空槽',
    filename: 'MOSS-8G-DWPose骨骼控姿版.json'
  },
  {
    id: 'builtin-qwen21-turbo-8g-poster',
    name: 'Qwen-Image-2.1 Turbo 中文排版与文生图',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'txt2img',
    badge: '中文排版',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_NOTICE,
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上',
    description: '原生 8 步生成春日茶屋海报。替换双引号中的「猫猫茶屋」即可更换标题，画布宽高可调。',
    filename: 'Qwen21-Turbo-8G-中文排版与文生图.json'
  },
  {
    id: 'builtin-qwen21-turbo-8g-rgba',
    name: 'Qwen-Image-2.1 Turbo 原生 RGBA 透明底',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'txt2img',
    badge: 'RGBA 透明底',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_NOTICE,
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上',
    description: '使用原生 64 通道 VAE 生成透明底玻璃茶杯 PNG。替换主体时请保留 transparent background。',
    filename: 'Qwen21-Turbo-8G-原生RGBA透明底版.json'
  },
  {
    id: 'builtin-qwen21-turbo-8g-single-edit',
    name: 'Qwen-Image-2.1 Turbo 单图指令修图与一致性',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'img2img',
    badge: '单图重绘',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上',
    description:
      '上传单张原图并用自然语言下达换装/改背景/局改指令（denoise=1 语义重绘），底部 LoRA 槽位可按需开启一致性 LoRA。',
    filename: 'Qwen21-Turbo-8G-单图指令修图与一致性.json'
  },
  {
    id: 'builtin-qwen21-turbo-8g-multi-edit',
    name: 'Qwen-Image-2.1 Turbo 多图指令融合编辑',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '多图融合',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上',
    description:
      '支持 2～4 路多图语义融合（换装/改字植入/多元素合成），图 1 决定画幅，默认开启 CPU 预取 KV 缓存加速（39.50s）。',
    filename: 'Qwen21-Turbo-8G-多图指令融合编辑.json'
  },
  {
    id: 'builtin-qwen21-turbo-8g-cutout-rgba',
    name: 'Qwen-Image-2.1 Turbo 一键透明 PNG 抠图',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '一键抠图',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_NOTICE,
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上',
    description:
      '零外挂抠图插件，借助原生 64 通道 VAE 一键移除复杂背景并直出 4 通道透明底 PNG（保留发丝与半透明材质）。',
    filename: 'Qwen21-Turbo-8G-一键透明PNG抠图.json'
  },
  {
    id: 'builtin-qwen21-turbo-8g-func-lora',
    name: 'Qwen-Image-2.1 Turbo 功能型 LoRA 多槽搭配',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '功能LoRA',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_FUNCLORA_NOTICE,
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上',
    description:
      '内置 5 槽纯 DiT LoRA 面板（CLIP 悬空零三方权重占位，免 rgthree 自动降级），支持万物移除、换头/换身（图 2 默认旁路）及组合叠加与工作台实时防呆拦截。',
    filename: 'Qwen21-Turbo-8G-功能型LoRA多槽搭配.json'
  },
  {
    id: 'builtin-qwen21-turbo-8g-outpaint-lora',
    name: 'Qwen-Image-2.1 Turbo 原生扩图画布与 LoRA',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '原生扩图',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_FUNCLORA_NOTICE,
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上',
    description:
      '集成原生 ImagePadForOutpaint 四向像素外扩与羽化控件 + 空槽 LoRA 面板；实测搭配扩图 LoRA @ 0.80 可将原图核区 MAE 由 52.99 压降至 3.33（降漂移 93.7%）。',
    filename: 'Qwen21-Turbo-8G-原生扩图画布与LoRA.json'
  },
  {
    id: 'builtin-qwen21-turbo-8g-pe-t2i',
    name: 'Qwen-Image-2.1 Turbo 原生官方 PE 自动扩写文生图',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'txt2img',
    badge: 'PE扩写',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_PE_NOTICE,
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上',
    description:
      '纯原生零插件（免 llama_cpp）直驱官方 PE-T2I w4a8 权重，支持中文或英文短句自动扩写为高细节自然语言提示词后 8 步出图。',
    filename: 'Qwen21-Turbo-8G-原生官方PE自动扩写文生图.json'
  },
  {
    id: 'builtin-qwen21-turbo-8g-pe-i2i',
    name: 'Qwen-Image-2.1 Turbo 原生官方 PE 图生图扩写',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'img2img',
    badge: '多模态PE',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_PE_NOTICE,
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上',
    description:
      '纯原生零插件加载官方 PE-I2I w4a8 多模态权重，结合参考图真实构图自动补全修改与保留细节，再自动对齐画幅完成语义重绘。',
    filename: 'Qwen21-Turbo-8G-原生官方PE图生图扩写.json'
  },
  {
    id: 'builtin-qwen21-turbo-8g-pose-ref',
    name: 'Qwen-Image-2.1 Turbo 原生双图姿势迁移',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '双图控姿',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上',
    description: '图 1 上传人物原图，图 2 上传动作照。原生双图编辑，按图 2 改写动作描述，固定种子方便对照。',
    filename: 'Qwen21-Turbo-8G-原生双图姿势迁移.json'
  },
  {
    id: 'builtin-qwen21-turbo-8g-pose-dw',
    name: 'Qwen-Image-2.1 Turbo DWPose骨架辅助控姿',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '骨架辅助',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上',
    description: '图 1 上传人物原图，图 2 上传全身动作照。需要 comfyui_controlnet_aux 和 DWPose 离线权重。骨架作图像参考，回身与遮挡需复查。',
    filename: 'Qwen21-Turbo-8G-DWPose骨架辅助控姿.json'
  },
  {
    id: 'builtin-ep29-qwen-edit',
    name: '第29期 · A_千问双图改字与元素合成',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '双图合成',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: 'Qwen-Image-2.1 仅限非商业研究或评估。',
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上，建议一次运行一项任务',
    description: '图 1 放原图，图 2 放元素。按原位逐行写清新旧文字。需要两倍超分时将结果交给本期 04。',
    filename: 'Ep29-8G-A_千问双图改字与元素合成.json'
  },
  {
    id: 'builtin-ep29-moss-krea',
    name: '第29期 · B_MOSS提线与Krea2上色',
    family: 'moss',
    baseModel: 'MOSS / Krea2',
    category: 'edit',
    badge: '提线上色',
    licenseTag: 'MOSS / Krea 2 Community License',
    licenseNotice: '使用前请阅读 Krea 2 社区许可及各模型许可。',
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上，建议一次运行一项任务',
    description: '输入 7:9 竖图，MOSS 提线后自动反相并用 Krea2 两段上色。两处上色描述请同步修改。小字建议后排版。',
    filename: 'Ep29-8G-B_MOSS提线与Krea2上色.json'
  },
  {
    id: 'builtin-ep29-color-edit',
    name: '第29期 · C_提线上色后千问改字合成',
    family: 'qwen21',
    baseModel: 'MOSS / Krea2 / Qwen-Image-2.1',
    category: 'edit',
    badge: '上色改字',
    licenseTag: 'Qwen Research License（非商用） / Krea 2 Community License',
    licenseNotice: '使用前请阅读 Krea 2 社区许可。千问部分仅限非商业研究或评估。',
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上，建议一次运行一项任务',
    description: '图 1 放 7:9 竖图，图 2 放替换元素。先提线上色再由千问改字，每段均保存，复核小字后可用 04 放大。',
    filename: 'Ep29-8G-C_提线上色后千问改字合成.json'
  },
  {
    id: 'builtin-ep29-seedvr2',
    name: '第29期 · D_独立SeedVR2两倍超分',
    family: 'krea2',
    baseModel: 'SeedVR2',
    category: 'img2img',
    badge: '两倍超分',
    licenseTag: 'Apache-2.0',
    licenseNotice: '超分不改变输入素材的授权条件。',
    hardwareAlert: 'NVIDIA 8GB 显存及以上 + 32GB 内存及以上，建议一次运行一项任务',
    description: '上传合成结果或本地图片，原生 SeedVR2 分块编解码与 LAB 校色，输出 RGB，透明底需单独保留。',
    filename: 'Ep29-8G-D_独立SeedVR2两倍超分.json'
  },
  {
    id: 'builtin-ep30-turbo',
    name: '第30期 · A_Turbo极速出图与中文海报',
    family: 'z-image',
    baseModel: 'Z-Image',
    category: 'txt2img',
    badge: '8 步出图',
    licenseTag: 'Apache-2.0',
    licenseNotice: '模型许可见本期随附文件。请自行确认输入素材和生成内容的使用权。',
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，单张运行。',
    description: '产品图默认 1024 方图。中文海报建议 896×1152，用引号写明每行文字及位置。',
    filename: 'Ep30-8G-A_Turbo极速出图与中文海报.json'
  },
  {
    id: 'builtin-ep30-gray',
    name: '第30期 · B_灰度照片一键上色',
    family: 'z-image',
    baseModel: 'Z-Image',
    category: 'img2img',
    badge: '灰度上色',
    licenseTag: 'Apache-2.0',
    licenseNotice: '模型许可见本期随附文件。请自行确认输入素材和生成内容的使用权。',
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，单张运行。',
    description: '上传一张照片，修改目标颜色。约 1 MP 自动适配画幅，强度 1.00。需在 model_patches 安装 Union 2.1 Lite 2602。',
    filename: 'Ep30-8G-B_灰度照片一键上色.json'
  },
  {
    id: 'builtin-ep30-relay',
    name: '第30期 · C_Base与Turbo两段接力',
    family: 'z-image',
    baseModel: 'Z-Image',
    category: 'txt2img',
    badge: '2+6 接力',
    licenseTag: 'Apache-2.0',
    licenseNotice: '模型许可见本期随附文件。请自行确认输入素材和生成内容的使用权。',
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，单张运行。',
    description: 'Base 跑前 2 步，Turbo 接后 6 步。第二段保持关闭加噪，换种子只需修改第一段。',
    filename: 'Ep30-8G-C_Base与Turbo两段接力.json'
  },
  {
    id: 'builtin-ep30-base',
    name: '第30期 · D_Base独立文生图',
    family: 'z-image',
    baseModel: 'Z-Image',
    category: 'txt2img',
    badge: 'Base 25 步',
    licenseTag: 'Apache-2.0',
    licenseNotice: '模型许可见本期随附文件。请自行确认输入素材和生成内容的使用权。',
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，单张运行。',
    description: '独立 Base 文生图，25 步 CFG 4。默认与 03 使用相同种子和描述，便于比较。',
    filename: 'Ep30-8G-D_Base独立文生图.json'
  },
  {
    id: 'builtin-ep31-sheet',
    name: '第31期 · A_单图一次生成三视图',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '一次出图',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，每次只运行一套。',
    description: '上传单人全身竖图，横向一次生成正面、朝左侧面和背面。留意脚部遮挡，背面设计为推测。',
    filename: 'Ep31-8G-A_单图一次生成三视图.json'
  },
  {
    id: 'builtin-ep31-split',
    name: '第31期 · B_正侧背独立生成与拼版',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '独立三视图',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，每次只运行一套。',
    description: '用同一原图分别生成正、侧、背，自动保存三张独立图及横向拼版。建议全身入镜、双脚分开。',
    filename: 'Ep31-8G-B_正侧背独立生成与拼版.json'
  },
  {
    id: 'builtin-ep31-guided',
    name: '第31期 · C_自动正面参考与双图辅助拼版',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '自动双图',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，每次只运行一套。',
    description: '只上传原图。先生成正面，再把原图和新正面一起交给侧、背分支，自动拼版。适合核对复杂衣饰。',
    filename: 'Ep31-8G-C_自动正面参考与双图辅助拼版.json'
  },
  {
    id: 'builtin-ep32-storyboard',
    name: '第32期 · A_人物图生成九宫格与九张切片',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '九宫格',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，每次只运行一套。',
    description: '上传单人全身竖图。生成雨后山间站台的九个电影镜头，同时保存整图与九张切片。',
    filename: 'Ep32-8G-A_人物图生成九宫格与九张切片.json'
  },
  {
    id: 'builtin-ep32-three-shots',
    name: '第32期 · B_九宫格三镜重绘与自动拼版',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '三镜重绘',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，每次只运行一套。',
    description: '上传 01_grid 原尺寸整图（1344×768），自动重绘第 1、5、8 镜，保存三张独立图及新版九宫格预览。',
    filename: 'Ep32-8G-B_九宫格三镜重绘与自动拼版.json'
  },
  {
    id: 'builtin-ep32-single-shot',
    name: '第32期 · C_单张切片独立重绘',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '单格重跑',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，每次只运行一套。',
    description: '上传任一 01_cell 切片（448×256），只重绘这个镜头。可修改提示词与种子，输出单张横图。',
    filename: 'Ep32-8G-C_单张切片独立重绘.json'
  },
  {
    id: 'builtin-ep34-matte',
    name: '第34期 · A_标准白底图与透明商品贴图',
    family: 'generic',
    baseModel: '无需模型',
    category: 'edit',
    badge: '白底与透明',
    licenseTag: '图像处理',
    licenseNotice: '工作流采用 Apache-2.0。请核实输入素材、字体与商标授权。',
    hardwareAlert: '原生图像处理，无需模型。',
    description: '上传 768 方形单色底 RGB 图，左上角取色。输出白底、透明 PNG 和遮罩。',
    filename: 'Ep34-8G-A_标准白底图与透明商品贴图.json'
  },
  {
    id: 'builtin-ep34-scene',
    name: '第34期 · B_ZImage空景与原商品回贴投影',
    family: 'z-image',
    baseModel: 'Z-Image',
    category: 'edit',
    badge: '空景回贴',
    licenseTag: 'Apache-2.0',
    licenseNotice: '工作流采用 Apache-2.0。请核实输入素材、字体与商标授权。',
    hardwareAlert: '建议 8 GB 显存、32 GB 内存，单张运行。',
    description: '上传 01_rgba 透明商品图，768 方图，底边 y≈648。生成空景并回贴，输出原位硬贴和投影成品。',
    filename: 'Ep34-8G-B_ZImage空景与原商品回贴投影.json'
  },
  {
    id: 'builtin-ep34-poster',
    name: '第34期 · C_透明字层叠加与海报成品合成',
    family: 'generic',
    baseModel: '无需模型',
    category: 'edit',
    badge: '透明排字',
    licenseTag: '图像处理',
    licenseNotice: '工作流采用 Apache-2.0。请核实输入素材、字体与商标授权。',
    hardwareAlert: '原生图像处理，无需模型。',
    description: '依次上传 02_scene 场景与离线工具导出的同尺寸透明字层，合成最终海报。',
    filename: 'Ep34-8G-C_透明字层叠加与海报成品合成.json'
  },
  {
    id: 'builtin-ep37-stickers',
    name: '第37期 · A_圆弧四格表情与F透明贴纸',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '四格表情',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，每次只运行一套。',
    description: '上传 7:9 单人竖图。将默认银发角色描述换成图中人物，生成四种圆弧表情、F 透明整图与四张等分切片。',
    filename: 'Ep37-8G-A_圆弧四格表情与F透明贴纸.json'
  },
  {
    id: 'builtin-ep37-alpha',
    name: '第37期 · B_已有RGBA四格图F清理与分切',
    family: 'generic',
    baseModel: '无需模型',
    category: 'edit',
    badge: '透明清理',
    licenseTag: '图像处理',
    licenseNotice: '不加载模型。若输入来自千问 2.1，请遵循原模型的非商业研究或评估许可。',
    hardwareAlert: '使用原生图像处理节点，无扩散采样。',
    description: '仅上传 1024×1024 原生 RGBA 四格 PNG。清理低透明度残留并等分四张，保留主体半透明细节。无需加载模型。',
    filename: 'Ep37-8G-B_已有RGBA四格图F清理与分切.json'
  },
  {
    id: 'builtin-ep37-matte',
    name: '第37期 · C_白底四格去背景与F透明贴纸',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '白底去背',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，每次只运行一套。',
    description: '上传白底四格图，重新生成透明背景，再执行 F 清理和四格等分。可能改变五官或手势。',
    filename: 'Ep37-8G-C_白底四格去背景与F透明贴纸.json'
  },
  {
    id: 'builtin-ep33-gray',
    name: '第33期 · A_ZImage灰度保稿上色与墨线保护',
    family: 'z-image',
    baseModel: 'Z-Image',
    category: 'edit',
    badge: '灰度保稿',
    licenseTag: 'Apache-2.0',
    licenseNotice: '请核对素材授权和 Apache-2.0 条款。',
    hardwareAlert: '建议 NVIDIA 8GB 显存、32GB 内存，每次只运行一套。',
    description: '上传 512×640 黑白原稿和同尺寸遮罩，气泡涂白，其余纯黑。强度 1.00，可降到 0.80。保存 raw 与 ink。',
    filename: 'Ep33-8G-A_ZImage灰度保稿上色与墨线保护.json'
  },
  {
    id: 'builtin-ep33-fine',
    name: '第33期 · B_Krea2精细线稿重绘与对白保护',
    family: 'krea2',
    baseModel: 'Krea 2',
    category: 'edit',
    badge: '线稿重绘',
    licenseTag: 'Krea 2 社区许可',
    licenseNotice: '商用须符合 Krea 2 社区许可第 2.3 条等要求。',
    hardwareAlert: '建议 NVIDIA 8GB 显存、32GB 内存，每次只运行一套。',
    description: '上传 512×640 黑白原稿和同尺寸遮罩，气泡涂白，其余纯黑。需要 Ostris 编辑插件，两处提示词同步改。保存 raw 与 ink。',
    filename: 'Ep33-8G-B_Krea2精细线稿重绘与对白保护.json'
  },
  {
    id: 'builtin-ep33-palette',
    name: '第33期 · C_千问双图跨页固定角色配色',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '跨页配色',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: '建议 NVIDIA 8GB 显存、32GB 内存，每次只运行一套。',
    description: '上传 512×640 黑白原稿和同尺寸遮罩，气泡涂白，其余纯黑。图 2 固定角色设定。保存 raw 与 ink。',
    filename: 'Ep33-8G-C_千问双图跨页固定角色配色.json'
  },
  {
    id: 'builtin-ep33-duo',
    name: '第33期 · D_千问三图双人绑定防串色',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '双人配色',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: '建议 NVIDIA 8GB 显存、32GB 内存，每次只运行一套。',
    description: '上传 512×640 黑白原稿和同尺寸遮罩，气泡涂白，其余纯黑。图 2 左人、图 3 右人，按位置改提示词。保存 raw 与 ink。',
    filename: 'Ep33-8G-D_千问三图双人绑定防串色.json'
  },
  {
    id: 'builtin-ep35-light',
    name: '第35期 · A_老照片轻去噪与保真两倍放大',
    family: 'generic',
    baseModel: '无需模型',
    category: 'img2img',
    badge: '保真放大',
    licenseTag: '图像处理',
    licenseNotice: '仅使用 ComfyUI 原生图像处理节点，不加载生成权重。',
    hardwareAlert: '无扩散采样，常规配置即可运行。',
    description: '轻去噪 + Lanczos 两倍放大 + 低强度锐化，人脸保真误差最低，适合珍惜原貌的老照片。',
    filename: 'Ep35-8G-A_老照片轻去噪与保真两倍放大.json'
  },
  {
    id: 'builtin-ep35-seedvr2',
    name: '第35期 · B_SeedVR2两倍细节增强与校色',
    family: 'krea2',
    baseModel: 'SeedVR2',
    category: 'img2img',
    badge: '细节增强',
    licenseTag: 'Apache-2.0',
    licenseNotice: 'SeedVR2 7B 标注 Apache-2.0；新增纹理属于推测补绘，非原始底片还原。',
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，每次只运行一套。',
    description: '原生 SeedVR2 7B 分块两倍超分 + LAB 校色。清晰度显著提升，交付前请核对五官差异。',
    filename: 'Ep35-8G-B_SeedVR2两倍细节增强与校色.json'
  },
  {
    id: 'builtin-ep35-color',
    name: '第35期 · C_ZImage灰度老照片推测上色',
    family: 'z-image',
    baseModel: 'Z-Image',
    category: 'img2img',
    badge: '推测上色',
    licenseTag: 'Apache-2.0',
    licenseNotice: 'Z-Image Turbo 与 Union 2.1 Lite 标注 Apache-2.0；上色结果为推测配色，不代表历史真实原色。',
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，每次只运行一套。',
    description: 'Union Gray 默认 0.80 人脸优先，可调至 1.00 衣色优先。仅用于灰度老照片推测配色。',
    filename: 'Ep35-8G-C_ZImage灰度老照片推测上色.json'
  },
  {
    id: 'builtin-ep35-repair',
    name: '第35期 · D_Krea2遮罩局部破损修复与硬回贴',
    family: 'krea2',
    baseModel: 'Krea 2',
    category: 'edit',
    badge: '局部修复',
    licenseTag: 'Krea 2 社区许可',
    licenseNotice: '须符合 Krea 2 社区许可条款。遮罩内为推测补绘，遮罩外逐像素硬回贴零改动。',
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，每次只运行一套。',
    description: '上传破损老照与同尺寸红通道遮罩（白区=修复），原生硬回贴确保遮罩外像素零改动。',
    filename: 'Ep35-8G-D_Krea2遮罩局部破损修复与硬回贴.json'
  },
  {
    id: 'builtin-ep36-tryon',
    name: '第36期 · A_千问双图平铺换装_默认主流程',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '平铺换装',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: '建议 NVIDIA 8GB 显存及以上、32GB 内存及以上，每次只运行一套。',
    description: '图1传人物原图，图2传净底服装平铺图。无需遮罩，支持长短袖切换、裤改裙及前景手臂/咖啡杯/包带遮挡。',
    filename: 'Ep36-8G-A_千问双图平铺换装_默认主流程.json'
  },
  {
    id: 'builtin-ep36-dwpose',
    name: '第36期 · B_DWPose骨架稳姿换装',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '骨架稳姿',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: '需安装 comfyui_controlnet_aux 及 DWPose ONNX；建议 NVIDIA 8GB 显存及以上、32GB 内存及以上。',
    description: '自动从图1人物提取 DWPose 骨架作为第三参考图，提升复杂姿态下的肩宽与比例稳定性。',
    filename: 'Ep36-8G-B_DWPose骨架稳姿换装.json'
  },
  {
    id: 'builtin-ep36-mask',
    name: '第36期 · C_同款遮罩局改换装',
    family: 'qwen21',
    baseModel: 'Qwen-Image-2.1',
    category: 'edit',
    badge: '同款局改',
    licenseTag: 'Qwen Research License（非商用）',
    licenseNotice: QWEN21_EDIT_NOTICE,
    hardwareAlert: '仅限同袖长/同剪影微改；短改长、裤改裙或前景有细包带时请改用第36期 A 主流程。',
    description: '上传人物图、平铺服装图与同尺寸红通道遮罩（白区=替换），仅适用于同剪影换印花/配色。',
    filename: 'Ep36-8G-C_同款遮罩局改换装.json'
  }
];

export function listBuiltinPresets(): WorkflowPreset[] {
  const dir = resolveBuiltinWorkflowsDir();
  if (!dir || !fs.existsSync(dir)) return [];

  const result: WorkflowPreset[] = [];
  for (const spec of BUILTIN_SPECS) {
    const filePath = path.join(dir, spec.filename);
    if (!fs.existsSync(filePath)) continue;
    const { filename: _fn, ...rest } = spec;
    result.push({
      ...rest,
      filePath,
      source: 'builtin'
    });
  }
  return result;
}
