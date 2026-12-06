import fs from 'node:fs';
import path from 'node:path';
import type {
  InterrogateMode,
  InterrogateResult,
  LocalInterrogatorBackend
} from '../shared/types';
import { classifyTagsByRole, type PromptForgeDataset } from './promptForgeEngine';
import type { ApiPrompt } from './workflowCompiler';

const TEXT_SINK_PRIORITY = [
  'PreviewAny',
  'ShowText|pysssss',
  'easy showAnything',
  'Display Any (rgthree)'
];

export function findTextSinkNode(objectInfo: Record<string, any> | null): string | null {
  if (!objectInfo) return null;
  for (const name of TEXT_SINK_PRIORITY) {
    if (objectInfo[name]) return name;
  }
  return null;
}

export function detectLocalInterrogators(
  objectInfo: Record<string, any> | null
): LocalInterrogatorBackend[] {
  if (!objectInfo) return [];
  const found: LocalInterrogatorBackend[] = [];

  const getModels = (nodeType: string, key = 'model_name'): string[] => {
    const raw = objectInfo[nodeType]?.input?.required?.[key]?.[0];
    return Array.isArray(raw) ? raw.map((x) => String(x)) : [];
  };

  if (objectInfo['AILab_QwenVL_GGUF']) {
    const models = getModels('AILab_QwenVL_GGUF', 'model_name');
    found.push({
      id: 'qwen_vl_gguf',
      nodeType: 'AILab_QwenVL_GGUF',
      label: 'Qwen-VL GGUF (本地视觉语言 · 画风/主体双轨)',
      kind: 'vlm',
      supportsStyleSplit: true,
      supportsCustomPrompt: true,
      defaultModel: models[0],
      models
    });
  }

  if (objectInfo['AILab_QwenVL']) {
    const models = getModels('AILab_QwenVL', 'model_name');
    found.push({
      id: 'qwen_vl',
      nodeType: 'AILab_QwenVL',
      label: 'Qwen-VL (本地多模态 · 画风/主体双轨)',
      kind: 'vlm',
      supportsStyleSplit: true,
      supportsCustomPrompt: true,
      defaultModel: models[0],
      models
    });
  }

  if (objectInfo['PixAITaggerPlus']) {
    const models = getModels('PixAITaggerPlus', 'model');
    found.push({
      id: 'pixai_tagger_plus',
      nodeType: 'PixAITaggerPlus',
      label: 'PixAI Tagger Plus (二次元精准打标 · 原生画风拆分)',
      kind: 'tagger',
      supportsStyleSplit: true,
      supportsCustomPrompt: false,
      defaultModel: models[0],
      models
    });
  }

  if (objectInfo['WD14TaggerPlus']) {
    const models = getModels('WD14TaggerPlus', 'model');
    found.push({
      id: 'wd14_tagger_plus',
      nodeType: 'WD14TaggerPlus',
      label: 'WD14 Tagger Plus (Danbooru 打标)',
      kind: 'tagger',
      supportsStyleSplit: false,
      supportsCustomPrompt: false,
      defaultModel: models[0],
      models
    });
  }

  if (objectInfo['WD14Tagger|pysssss']) {
    const models = getModels('WD14Tagger|pysssss', 'model');
    found.push({
      id: 'wd14_pysssss',
      nodeType: 'WD14Tagger|pysssss',
      label: 'WD14 Tagger (pysssss)',
      kind: 'tagger',
      supportsStyleSplit: false,
      supportsCustomPrompt: false,
      defaultModel: models[0],
      models
    });
  }

  for (const [nodeType, label] of [
    ['LayerUtility: JoyCaption2', 'JoyCaption2 (本地自然语言反推)'],
    ['JoyCaption', 'JoyCaption (本地自然语言反推)'],
    ['Florence2Run', 'Florence2 (本地视觉反推)']
  ] as const) {
    if (objectInfo[nodeType]) {
      found.push({
        id: nodeType.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
        nodeType,
        label,
        kind: 'vlm',
        supportsStyleSplit: false,
        supportsCustomPrompt: false
      });
    }
  }

  return found;
}

function buildDefaultsFromSchema(
  nodeType: string,
  objectInfo: Record<string, any> | null
): Record<string, unknown> {
  const inputs: Record<string, unknown> = {};
  const required = objectInfo?.[nodeType]?.input?.required;
  if (!required || typeof required !== 'object') return inputs;

  for (const [name, rawSpec] of Object.entries<any>(required)) {
    if (!Array.isArray(rawSpec) || rawSpec.length === 0) continue;
    const typeOrOptions = rawSpec[0];
    const meta = (rawSpec[1] && typeof rawSpec[1] === 'object' ? rawSpec[1] : {}) as Record<
      string,
      unknown
    >;

    if (Array.isArray(typeOrOptions)) {
      inputs[name] = meta.default !== undefined ? meta.default : typeOrOptions[0];
      continue;
    }
    if (typeOrOptions === 'IMAGE' || typeOrOptions === 'MASK' || typeOrOptions === 'VIDEO') {
      continue;
    }
    if (meta.default !== undefined) {
      inputs[name] = meta.default;
    } else if (typeOrOptions === 'INT' || typeOrOptions === 'FLOAT') {
      inputs[name] = typeof meta.min === 'number' ? meta.min : 0;
    } else if (typeOrOptions === 'BOOLEAN') {
      inputs[name] = false;
    } else if (typeOrOptions === 'STRING') {
      inputs[name] = '';
    }
  }
  return inputs;
}

function getVlmInstruction(mode: InterrogateMode): string {
  if (mode === 'style') {
    return (
      'Analyze ONLY the visual art style, rendering technique, linework, coloring/shading, ' +
      'lighting atmosphere, color palette, lens/camera angle, and composition of this image. ' +
      'Ignore specific character identities. Return valid JSON ONLY with keys: ' +
      '{"style_tags": ["danbooru_style_tag", ...], "style_description": "concise Chinese and English description of art style and lighting"}.'
    );
  }
  if (mode === 'character') {
    return (
      'Analyze ONLY the character appearance, hair color/style, eye color, expression, outfit, ' +
      'accessories, pose, and background setting. Return valid JSON ONLY with keys: ' +
      '{"subject_tags": ["danbooru_tag", ...], "subject_description": "concise description of character, outfit, pose and scene"}.'
    );
  }
  return (
    'Analyze this image in two separate tracks: (1) visual art style, brushwork, shading, lighting, palette, composition; ' +
    '(2) character appearance, outfit, pose, and scene. Return valid JSON ONLY with keys: ' +
    '{"style_tags": ["..."], "style_description": "...", "subject_tags": ["..."], "subject_description": "..."}.'
  );
}

export function buildInterrogateApiPrompt(
  backend: LocalInterrogatorBackend,
  uploadedImageName: string,
  mode: InterrogateMode,
  objectInfo: Record<string, any> | null,
  selectedModel?: string
): ApiPrompt {
  const prompt: ApiPrompt = {
    '1': {
      class_type: 'LoadImage',
      inputs: {
        image: uploadedImageName,
        upload: 'image'
      },
      _meta: { title: 'LoadImage' }
    }
  };

  const defaults = buildDefaultsFromSchema(backend.nodeType, objectInfo);
  const nodeInputs: Record<string, unknown> = { ...defaults };

  const required = objectInfo?.[backend.nodeType]?.input?.required || {};
  const optional = objectInfo?.[backend.nodeType]?.input?.optional || {};
  const allDefs = { ...required, ...optional };

  for (const [key, spec] of Object.entries<any>(allDefs)) {
    if (Array.isArray(spec) && spec[0] === 'IMAGE') {
      if (key === 'image' || key === 'images') {
        nodeInputs[key] = ['1', 0];
      }
    }
  }
  if (!('image' in nodeInputs) && !('images' in nodeInputs)) {
    nodeInputs.image = ['1', 0];
  }

  if (selectedModel) {
    if ('model_name' in nodeInputs) nodeInputs.model_name = selectedModel;
    else if ('model' in nodeInputs) nodeInputs.model = selectedModel;
  }

  if (backend.supportsCustomPrompt) {
    nodeInputs.custom_prompt = getVlmInstruction(mode);
    if ('keep_model_loaded' in nodeInputs) {
      nodeInputs.keep_model_loaded = false;
    }
  }

  prompt['2'] = {
    class_type: backend.nodeType,
    inputs: nodeInputs,
    _meta: { title: backend.label }
  };

  const sinkType = findTextSinkNode(objectInfo) || 'PreviewAny';
  const makeSink = (slotIndex: number, title: string) => {
    const inputs: Record<string, unknown> = {};
    if (sinkType === 'PreviewAny') {
      inputs.source = ['2', slotIndex];
    } else if (sinkType === 'ShowText|pysssss') {
      inputs.text = ['2', slotIndex];
    } else if (sinkType === 'easy showAnything') {
      inputs.anything = ['2', slotIndex];
    } else {
      inputs.input = ['2', slotIndex];
    }
    return {
      class_type: sinkType,
      inputs,
      _meta: { title }
    };
  };

  if (backend.nodeType === 'PixAITaggerPlus') {
    // 0: tags_string, 1: character_tags, 3: general_tags, 4: artist-style_tags
    prompt['3'] = makeSink(0, 'tags_string');
    prompt['4'] = makeSink(1, 'character_tags');
    prompt['5'] = makeSink(3, 'general_tags');
    prompt['6'] = makeSink(4, 'artist_style_tags');
  } else if (backend.nodeType !== 'WD14Tagger|pysssss') {
    prompt['3'] = makeSink(0, 'interrogate_output');
  }

  return prompt;
}

function tryExtractJson(text: string): Record<string, any> | null {
  const trimmed = text.trim();
  const blockMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = blockMatch ? blockMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace < 0 || lastBrace <= firstBrace) return null;
  try {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  } catch {
    return null;
  }
}

function splitTagString(raw: string): string[] {
  return raw
    .split(/[,，\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function collectOutputStrings(nodeOutput: any): string[] {
  if (!nodeOutput || typeof nodeOutput !== 'object') return [];
  const collected: string[] = [];
  for (const key of ['tags', 'text', 'string', 'result']) {
    const val = nodeOutput[key];
    if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string' && item.trim()) collected.push(item.trim());
      }
    } else if (typeof val === 'string' && val.trim()) {
      collected.push(val.trim());
    }
  }
  return collected;
}

export function parseInterrogatorHistoryOutput(
  historyEntry: Record<string, any>,
  backend: LocalInterrogatorBackend,
  mode: InterrogateMode,
  dataset?: PromptForgeDataset | null,
  elapsedSec?: number
): InterrogateResult {
  const outputs = (historyEntry?.outputs || {}) as Record<string, any>;

  if (backend.nodeType === 'PixAITaggerPlus') {
    const allTags = collectOutputStrings(outputs['3']).join(', ');
    const charTags = collectOutputStrings(outputs['4']).join(', ');
    const genTags = collectOutputStrings(outputs['5']).join(', ');
    const styleRaw = collectOutputStrings(outputs['6']).join(', ');

    const styleFromSplit = splitTagString(styleRaw);
    const classifiedGen = classifyTagsByRole(splitTagString(genTags), dataset);
    const mergedStyle = Array.from(new Set([...styleFromSplit, ...classifiedGen.styleTags]));
    const mergedSubject = Array.from(
      new Set([...splitTagString(charTags), ...classifiedGen.subjectTags])
    );

    return {
      source: 'comfy_local',
      backendLabel: backend.label,
      rawText: allTags || [...mergedStyle, ...mergedSubject].join(', '),
      styleTags: mode === 'character' ? [] : mergedStyle,
      subjectTags: mode === 'style' ? [] : mergedSubject,
      elapsedSec
    };
  }

  const allStrings: string[] = [];
  for (const out of Object.values(outputs)) {
    allStrings.push(...collectOutputStrings(out));
  }
  const rawText = allStrings.join('\n').trim();
  const parsedJson = tryExtractJson(rawText);

  if (parsedJson) {
    const styleTags = Array.isArray(parsedJson.style_tags)
      ? parsedJson.style_tags.map((x: unknown) => String(x).trim()).filter(Boolean)
      : [];
    const subjectTags = Array.isArray(parsedJson.subject_tags)
      ? parsedJson.subject_tags.map((x: unknown) => String(x).trim()).filter(Boolean)
      : [];
    return {
      source: 'comfy_local',
      backendLabel: backend.label,
      rawText,
      styleTags,
      subjectTags,
      styleDescription: parsedJson.style_description
        ? String(parsedJson.style_description)
        : undefined,
      subjectDescription: parsedJson.subject_description
        ? String(parsedJson.subject_description)
        : undefined,
      elapsedSec
    };
  }

  const tokens = splitTagString(rawText);
  if (tokens.length >= 3 && !rawText.includes('. ')) {
    const { styleTags, subjectTags } = classifyTagsByRole(tokens, dataset);
    return {
      source: 'comfy_local',
      backendLabel: backend.label,
      rawText,
      styleTags: mode === 'character' ? [] : styleTags,
      subjectTags: mode === 'style' ? [] : subjectTags,
      elapsedSec
    };
  }

  return {
    source: 'comfy_local',
    backendLabel: backend.label,
    rawText,
    styleTags: [],
    subjectTags: [],
    styleDescription: mode === 'style' ? rawText : undefined,
    subjectDescription: mode !== 'style' ? rawText : undefined,
    elapsedSec
  };
}

export async function runVisionApiInterrogate(
  imageFilePath: string,
  mode: InterrogateMode,
  visionCfg: { baseUrl: string; apiKey: string; model: string }
): Promise<InterrogateResult> {
  const started = Date.now();
  const ext = path.extname(imageFilePath).toLowerCase();
  const mime =
    ext === '.jpg' || ext === '.jpeg'
      ? 'image/jpeg'
      : ext === '.webp'
        ? 'image/webp'
        : 'image/png';
  const base64 = fs.readFileSync(imageFilePath).toString('base64');
  const dataUrl = `data:${mime};base64,${base64}`;

  const base = visionCfg.baseUrl.replace(/\/+$/, '');
  const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
  const model = visionCfg.model || 'gpt-4o-mini';

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${visionCfg.apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 900,
      messages: [
        { role: 'system', content: getVlmInstruction(mode) },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Analyze this image and return the requested JSON.' },
            { type: 'image_url', image_url: { url: dataUrl } }
          ]
        }
      ]
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Vision API failed (${res.status}): ${errText.slice(0, 240)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = String(json.choices?.[0]?.message?.content || '').trim();
  const parsed = tryExtractJson(content);
  const elapsedSec = Number(((Date.now() - started) / 1000).toFixed(1));

  if (parsed) {
    return {
      source: 'vision_api',
      backendLabel: `Vision API (${model})`,
      rawText: content,
      styleTags: Array.isArray(parsed.style_tags)
        ? parsed.style_tags.map((x: unknown) => String(x).trim()).filter(Boolean)
        : [],
      subjectTags: Array.isArray(parsed.subject_tags)
        ? parsed.subject_tags.map((x: unknown) => String(x).trim()).filter(Boolean)
        : [],
      styleDescription: parsed.style_description ? String(parsed.style_description) : undefined,
      subjectDescription: parsed.subject_description
        ? String(parsed.subject_description)
        : undefined,
      elapsedSec
    };
  }

  return {
    source: 'vision_api',
    backendLabel: `Vision API (${model})`,
    rawText: content,
    styleTags: [],
    subjectTags: [],
    styleDescription: mode === 'style' ? content : undefined,
    subjectDescription: mode !== 'style' ? content : undefined,
    elapsedSec
  };
}
