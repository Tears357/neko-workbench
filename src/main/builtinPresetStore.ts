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
    name: 'K2 白垩光标准档 (3:4)',
    family: 'krea2',
    category: 'txt2img',
    badge: 'K2白垩光',
    description:
      'Krea2 白垩光标准预设（3:4 竖图），内置 K2-Editorial 母题与角色服装装配。作者：灵冻不冻 / 辞雪沐春',
    filename: 'Krea2-白垩光标准档-1128.json'
  },
  {
    id: 'builtin-k2-editorial-graphic',
    name: 'K2 平面设计档 (1:1)',
    family: 'krea2',
    category: 'txt2img',
    badge: 'K2平面',
    description:
      'Krea2 平面海报与专辑设计预设（1:1 方图），支持 K2-Editorial 版面文字替换。作者：灵冻不冻 / 辞雪沐春',
    filename: 'Krea2-平面设计档-1128.json'
  },
  {
    id: 'builtin-krea2-seedvr2-4k',
    name: 'Krea2 原生SeedVR2真4K',
    family: 'krea2',
    category: 'txt2img',
    badge: '零插件4K',
    description: '8G 显存零插件直出真 4K（Krea2 Turbo + 原生 SeedVR2 7B INT8 2倍超分）',
    filename: 'Krea2-原生SeedVR2-8G真4K.json'
  },
  {
    id: 'builtin-seedvr2-img2img-4k',
    name: '原生SeedVR2 本地真4K超分',
    family: 'krea2',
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
