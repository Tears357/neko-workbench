import { inferModelFamilyKey } from './baseModelClassifier';

export interface Qwen21LoraEntry {
  name: string;
  strength: number;
  on?: boolean;
  family?: string;
}

export interface Qwen21GuardrailInput {
  cfg: number;
  activeMultiRefCount: number;
  resolution: number;
  cacheDevice: string;
  cacheDtype: string;
  loras: Qwen21LoraEntry[];
  positivePrompt: string;
  workflowNodeTypes: string[];
  workflowBaseModel?: string;
  promptNodeId?: string;
}

export interface Qwen21GuardrailQuickFix {
  kind: 'prepend_prefix';
  nodeId?: string;
  prefix: 'head_swap: ' | 'body_swap: ';
}

export interface Qwen21GuardrailNotice {
  id: string;
  severity: 'warning' | 'info';
  title: string;
  message: string;
  quickFix?: Qwen21GuardrailQuickFix;
}

const CONSISTENCY_RE = /consistency|一致|无偏移/i;
const REMOVE_RE = /remove|移除/i;
const HEAD_RE = /bfs_head|head_swap|换头/i;
const BODY_RE = /bfs_body_swap|body_swap|换身/i;
const OUTPAINT_RE = /扩图|outpaint/i;
const CROSS_GEN_RE = /edit[-_]?2511|qwen[-_]?image[-_]?20b|\b20b\b/i;

export function evaluateQwen21Guardrails(input: Qwen21GuardrailInput): Qwen21GuardrailNotice[] {
  const notices: Qwen21GuardrailNotice[] = [];
  const enabled = (input.loras || []).filter((lora) => lora.on !== false && Number(lora.strength) > 0 && String(lora.name).trim());
  const consistency = enabled.filter((lora) => CONSISTENCY_RE.test(lora.name));
  const maxConsistency = consistency.reduce((max, lora) => Math.max(max, Number(lora.strength) || 0), 0);
  const hasRemove = enabled.some((lora) => REMOVE_RE.test(lora.name));
  const hasHead = enabled.some((lora) => HEAD_RE.test(lora.name));
  const hasBody = enabled.some((lora) => BODY_RE.test(lora.name));
  const nodeTypes = (input.workflowNodeTypes || []).map(String);

  if (nodeTypes.includes('TextGenerate')) {
    notices.push({
      id: 'pe_native_runtime',
      severity: 'info',
      title: '原生零插件 PE 自动扩写提示',
      message:
        '已启用原生零插件 PE 自动扩写（9B 扩写阶段在 8GB 显存约需 68～85s，推荐优先选用 w4a8 权重，避免 int8_convrot 耗时多增 ~42%，且生图采样保持 CFG=1.0 + 8 步官方 ManualSigmas）。'
    });
  }
  if (Number.isFinite(input.cfg) && input.cfg > 1.05) {
    notices.push({ id: 'cfg_high', severity: 'warning', title: 'CFG 过高警告', message: `当前 CFG=${input.cfg}，建议锁定 CFG=1.0。调高会导致耗时翻倍并使阴影生硬过饱和。` });
  }
  if (input.activeMultiRefCount >= 3 && Number.isFinite(input.resolution) && input.resolution >= 1024 && input.cacheDevice === 'auto' && input.cacheDtype === 'default') {
    notices.push({ id: 'multi_ref_vram', severity: 'info', title: '多图 8GB 显存友好提示', message: `当前启用 ${input.activeMultiRefCount} 路参考图且 resolution=${input.resolution}，QwenImage21Cache 为 auto+default。建议切换 device=cpu，或设 resolution=0 配合 0.25MP。` });
  }
  if (maxConsistency > 0.85) {
    notices.push({ id: 'consistency_high', severity: 'warning', title: '一致性强度偏高', message: `当前一致性 LoRA 强度 ${maxConsistency.toFixed(2)} > 0.85，可能过度锁定原图。` });
  } else if (maxConsistency > 0) {
    notices.push({ id: 'consistency_boundary', severity: 'info', title: '一致性边界提示', message: `已启用一致性 LoRA（${maxConsistency.toFixed(2)}），大幅修改主体时建议关闭以避免残影。` });
  }
  if (hasRemove && consistency.length > 0) {
    notices.push({ id: 'remove_consistency_conflict', severity: 'warning', title: '移除与一致性互斥预警', message: '移除 LoRA 与一致性 LoRA 同时开启，易导致被移除前景回现幽灵残影，建议关闭一致性 LoRA。' });
  }
  if (hasHead || hasBody) {
    const prefix = hasHead ? 'head_swap: ' : 'body_swap: ';
    const label = hasHead ? '换头' : '换身';
    if (input.activeMultiRefCount < 2) {
      notices.push({ id: `${hasHead ? 'head' : 'body'}_refs`, severity: 'warning', title: `${label}参考图不足`, message: '需要两个有效参考图槽位。<image1> 为底图，<image2> 为替换来源，请开启并填入图 2。' });
    }
    if (!new RegExp(`^\\s*${prefix.trim()}\\s*`, 'i').test(String(input.positivePrompt || ''))) {
      notices.push({ id: `${hasHead ? 'head' : 'body'}_prefix`, severity: 'warning', title: `${label}触发前缀缺失`, message: `正向提示词应以 ${prefix.trim()} 开头。`, quickFix: { kind: 'prepend_prefix', nodeId: input.promptNodeId, prefix } });
    }
  }
  if (enabled.some((lora) => OUTPAINT_RE.test(lora.name)) && !nodeTypes.some((type) => /ImagePadForOutpaint|ImagePad/i.test(type))) {
    notices.push({ id: 'outpaint_canvas', severity: 'info', title: '扩图画布提示', message: '当前工作流没有 ImagePadForOutpaint / ImagePad，建议搭配扩图画布工作流使用。' });
  }
  const base = String(input.workflowBaseModel || 'Qwen-Image-2.1');
  const crossFamily = enabled.some((lora) => {
    const family = String(lora.family || inferModelFamilyKey(lora.name));
    return CROSS_GEN_RE.test(lora.name) || (family !== 'unknown' && family !== 'generic' && family !== 'qwen21');
  });
  if (crossFamily && /qwen[-_ ]?image[-_ ]?2\.1/i.test(base)) {
    notices.push({ id: 'cross_generation', severity: 'warning', title: '跨代 / 异家族 LoRA 混挂警报', message: 'Qwen-Image-2.1 工作流严禁混挂其它家族或 20B / Edit-2511 LoRA。' });
  }
  return notices;
}

export function prependQwen21TriggerPrefix(prompt: string, prefix: Qwen21GuardrailQuickFix['prefix']): string {
  const text = String(prompt || '');
  if (new RegExp(`^\\s*${prefix.trim()}\\s*`, 'i').test(text)) return text;
  return `${prefix}${text.replace(/^\s+/, '')}`;
}
