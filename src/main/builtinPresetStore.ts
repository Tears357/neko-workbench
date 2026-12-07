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
