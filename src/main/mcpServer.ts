import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileMangaPage } from '../core/mangaStudioEngine';
import {
  compileMossCoverLayoutJson, compileNineSegmentCoverPrompt, layouts, presets,
  rollRandomPromptCraft, themes, type CoverState
} from '../core/promptCraftData';
import {
  getHistory,
  getObjectInfo,
  getQueue,
  queuePrompt,
  uploadImage
} from '../core/comfyClient';
import {
  buildMossNaturalCaption,
  generateSmartNegative,
  isStructuredTemplate,
  mergeTagsIntoPrompt,
  searchForgeCharacters,
  searchForgeTags,
  type PromptForgeDataset
} from '../core/promptForgeEngine';
import {
  compileLiteGraphToApiPrompt,
  extractEditableControls,
  extractWorkflowModelDeps,
  matchModelFilename
} from '../core/workflowCompiler';
import type {
  ComfyConfig,
  ComfyStatus,
  GenerationEvent,
  GpuTelemetry,
  InterrogateMode,
  InterrogateResult,
  LoraCatalogEntry,
  LoraRecipe,
  McpK2EditorialInput,
  McpServerInfo,
  McpUiCommand,
  PowerLoraSlot,
  PrivateAddonState,
  WorkflowOverrides,
  WorkflowPreset
} from '../shared/types';
import { getCurrentAppVersion } from './appUpdater';
import type { ComfyManager } from './comfyManager';
import { listBuiltinPresets } from './builtinPresetStore';
import { readGalleryMetadata, scanGallery } from './galleryScanner';
import {
  buildK2Prompt,
  getK2Catalog,
  getK2CharOutfits,
  queryK2Chars
} from './k2EditorialService';
import { scanModels } from './modelScanner';
import { listCustomRecipes, saveCustomRecipe } from './recipeStore';
import { listUserPresets } from './userPresetStore';
import { listUserPrompts } from './userPromptStore';

export interface ActiveWorkflowSnapshot {
  preset: WorkflowPreset | null;
  rawWorkflow: unknown;
  overrides: WorkflowOverrides;
}

import type { TelaManager } from './telaManager';
export interface McpServerHooks {
  telaManager: TelaManager;
  getConfig: () => ComfyConfig;
  getAddon: () => PrivateAddonState;
  getComfyManager: () => ComfyManager;
  getTelemetry: () => GpuTelemetry;
  getActiveSnapshot: () => ActiveWorkflowSnapshot | null;
  getClientId: () => string;
  ensureWebSocket: (port: number) => void;
  onPromptQueued?: (promptId: string, nodeTitles: Record<string, string>) => void;
  subscribeGenerationEvents?: (listener: (ev: GenerationEvent) => void) => () => void;
  runInterrogate: (payload: {
    imagePath: string;
    backendId?: string;
    mode: InterrogateMode;
    modelName?: string;
  }) => Promise<InterrogateResult>;
  sendUiCommand: (cmd: McpUiCommand) => void;
  getStdioCommandInfo: (port: number) => {
    command: string;
    args: string[];
    env: Record<string, string>;
  };
}

interface McpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const MCP_TOOLS: McpToolDef[] = [
  {name:'tela_status',description:'Inspect the optional Tela engine and its local models.',inputSchema:{type:'object',properties:{}}},
  {name:'tela_generate_video',description:'Generate a 5s H3 video. Supply a local image path or @{step:N} inside run_workflow_batch.',
    inputSchema:{type:'object',required:['mode','prompt'],properties:{
      mode:{enum:['t2va','fl2va','ref2va']},prompt:{type:'string'},firstFrame:{type:'string'},refImage:{type:'string'},
      loras:{type:'array',items:{type:'object',required:['path'],properties:{
        path:{type:'string',description:'Local .safetensors LoRA file path'},
        weight:{type:'number',default:0.8},mode:{type:'string',enum:['branch','fold','ref'],default:'branch'}
      }}},
      enableRelayVsr:{type:'boolean'},preset:{enum:['preview','default','stream','hd','turbo']},
      audioMode:{enum:['generate','none','file']},audioPath:{type:'string'},audioRange:{type:'string'},
      width:{type:'integer'},height:{type:'integer'}
    }}},
  {
    name: 'run_workflow_batch',
    description: 'Run generate_image tasks sequentially. In params (including overrides), use @{step:0} for a prior completed image, @{absolute path}, @{file:///...} or @{data:image/png;base64,...}. Use wait=true for dependencies.',
    inputSchema: {
      type: 'object', required: ['tasks'], properties: {
        tasks: { type: 'array', minItems: 1, items: {
          type: 'object', properties: {
            tool: { enum: ['generate_image','tela_generate_video'] },
            presetId: { type: 'string' }, prompt: { type: 'string' }, negativePrompt: { type: 'string' },
            params: { type: 'object', description: 'generate_image arguments, including imagePath or node overrides' },
            wait: { type: 'boolean', default: true }
          }
        } }
      }
    }
  },
  {
    name: 'compile_prompt_craft',
    description: 'Compile a nine-segment English cover prompt or MOSS Layout JSON. Explicit fields override randomized values.',
    inputSchema: { type: 'object', properties: {
      layoutId: { type: 'string', enum: layouts.map(l => l.id) },
      theme: { type: 'integer', minimum: 0, maximum: themes.length - 1 },
      character: { type: 'string' }, title: { type: 'string' }, sound: { type: 'string' },
      format: { type: 'string', enum: ['prompt','layoutJson'] },
      gacha: { type: 'boolean' }, applyToUi: { type: 'boolean' }
    } }
  },
  {
    name: 'compile_manga_page',
    description: 'Compile a manga page with top-left [x1,y1,x2,y2] boxes into MOSS Layout JSON, diagnostics and stats.',
    inputSchema: { type: 'object', required: ['page'], properties: {
      page: { type: 'object', required: ['id','title','size','style','vertical','items'], properties: {
        id: { type: 'string' }, title: { type: 'string' }, style: { enum: ['mono','color','sketch','real'] },
        size: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'integer' } },
        vertical: { type: 'boolean' }, items: { type: 'array', items: {
          type: 'object', required: ['id','type','bbox'], properties: {
            id: { type: 'string' }, type: { enum: ['panel','bubble','character','native'] },
            bbox: { type: 'array', minItems: 4, maxItems: 4, items: { type: 'number' } },
            desc: { type: 'string' }, text: { type: 'string' }, ref: { type: 'string' },
            label: { type: 'string' }, caption: { type: 'string' }
          }
        } }
      } }, project: { type: 'object' }, applyToUi: { type: 'boolean' }
    } }
  },
  {
    name: 'workbench_status',
    description:
      'Get current workbench status, ComfyUI engine state/port, GPU VRAM & RAM telemetry, loaded presets count, active UI workflow, and output directory.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'comfy_control',
    description:
      'Control the local ComfyUI backend: start managed process, stop, attach to running instance, interrupt current generation, or free VRAM (/free).',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['start', 'stop', 'attach', 'interrupt', 'free_vram'],
          description: 'Control action to perform on ComfyUI'
        }
      },
      required: ['action']
    }
  },
  {
    name: 'list_presets',
    description:
      'List available workflow presets (user-saved local presets and any mounted external preset pack).',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: 'Optional category filter: txt2img, img2img, edit, replace, video, moss'
        },
        query: {
          type: 'string',
          description: 'Optional keyword search on preset name, badge, or description'
        }
      }
    }
  },
  {
    name: 'inspect_workflow',
    description:
      'Parse a workflow preset, local .json file, or the currently active UI workflow into structured editable controls (prompts, models, samplers, dynamic nodes) and check missing local models.',
    inputSchema: {
      type: 'object',
      properties: {
        presetId: { type: 'string', description: 'Preset ID from list_presets' },
        workflowPath: { type: 'string', description: 'Absolute path to a ComfyUI workflow .json file' }
      }
    }
  },
  {
    name: 'generate_image',
    description:
      'Queue a ComfyUI generation using a preset, workflowPath, or the active UI workflow with optional template/prompt/LoRA/sampler/resolution/image/video overrides. Supports direct LoRA stack debugging (by filename, keyword, or catalog #index), template composition, trigger-word injection, and live UI sync.',
    inputSchema: {
      type: 'object',
      properties: {
        presetId: { type: 'string' },
        workflowPath: { type: 'string' },
        templateId: { type: 'string', description: 'Template ID or name from search_prompt_forge(kind="templates")' },
        templateMode: {
          type: 'string',
          enum: ['replace', 'prepend', 'append'],
          description: 'How to combine templateId with positivePrompt (default: prepend when both given)'
        },
        positivePrompt: { type: 'string' },
        negativePrompt: { type: 'string' },
        recipeId: { type: 'string', description: 'Optional LoRA recipe ID from list_loras_and_recipes' },
        loras: {
          type: 'array',
          description: 'Optional LoRA overrides (matched by exact path, filename, keyword, or catalog #index)',
          items: {
            type: 'object',
            properties: {
              lora: { type: 'string' },
              strength: { type: 'number' },
              on: { type: 'boolean' },
              strengthClip: { type: 'number' }
            },
            required: ['lora']
          }
        },
        loraMode: {
          type: 'string',
          enum: ['merge', 'replace'],
          description: 'merge updates/adds LoRAs while keeping other enabled slots; replace disables unlisted slots (default merge)'
        },
        autoTriggerWords: {
          type: 'boolean',
          description: 'Append catalog trigger words for active LoRAs into the positive prompt (default false)'
        },
        steps: { type: 'number' },
        cfg: { type: 'number' },
        seed: { type: 'number', description: 'Use -1 for random seed' },
        width: { type: 'number' },
        height: { type: 'number' },
        aspectRatio: { type: 'string' },
        samplerName: { type: 'string' },
        scheduler: { type: 'string' },
        imagePath: { type: 'string', description: 'Local image file path to upload for img2img/edit' },
        videoPath: { type: 'string', description: 'Local video file path for video workflows' },
        overrides: { type: 'object', description: 'Raw nodeId -> field override map' },
        k2Editorial: {
          type: 'object',
          description: 'Optional K2-Editorial prompt parameters (character, motif, aspect, costume, item, noText) to assemble authentic long prompt via Comfyui-K2-Editorial.',
          properties: {
            charId: { type: 'string', description: 'Character ID (e.g. miku) or "__custom__" for original character' },
            customCharacter: { type: 'string', description: 'Original character appearance description when charId is "__custom__"' },
            motifId: { type: 'string', description: 'Motif ID from k2_search_editorial(kind="motifs")' },
            aspect: { type: 'string', description: 'Aspect ratio such as "3:4", "1:1", "16:9"' },
            costume: { type: 'string', description: '"auto", "keep", or costume template ID' },
            item: { type: 'string', description: 'Optional outfit item like "char:<outfit_id>" or "lib:<id>"' },
            noText: { type: 'boolean', description: 'Whether to suppress English text in poster/scene' }
          }
        },
        syncToUi: {
          type: 'boolean',
          description: 'Push applied prompt and LoRA stack to the visible desktop UI (default false)'
        },
        wait: { type: 'boolean', description: 'Wait for completion and return output paths (default true)' },
        timeoutSec: { type: 'number', description: 'Wait timeout in seconds (default 300)' }
      }
    }
  },
  {
    name: 'interrogate_image',
    description:
      'Reverse-engineer prompts and art style from a local image using PNG embedded metadata plus local ComfyUI tagger/VLM nodes (QwenVL / PixAITaggerPlus / WD14) or configured Vision API.',
    inputSchema: {
      type: 'object',
      properties: {
        imagePath: { type: 'string', description: 'Absolute path to local PNG/JPG/WebP image' },
        mode: { type: 'string', enum: ['full', 'style', 'character'] },
        backendId: { type: 'string', description: 'Optional backend node ID or vision_api' },
        modelName: { type: 'string', description: 'Optional model override for the backend node' }
      },
      required: ['imagePath']
    }
  },
  {
    name: 'search_prompt_forge',
    description:
      'Search the offline Prompt Forge database (2,742 tags, 1,401 characters, 299 presets, 33 structured/classic templates) with Pinyin support, or generate smart negative prompts / MOSS natural captions.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['tags', 'characters', 'presets', 'templates', 'smart_negative', 'moss_caption']
        },
        query: { type: 'string' },
        category: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        positivePrompt: { type: 'string' },
        includeNsfw: { type: 'boolean' },
        limit: { type: 'number' }
      }
    }
  },
  {
    name: 'list_models',
    description: 'Scan local ComfyUI models and shared model directories.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: 'Optional filter: diffusion, checkpoints, loras, text_encoders, vae, controlnet, upscale, other'
        },
        query: { type: 'string' },
        limit: { type: 'number' }
      }
    }
  },
  {
    name: 'list_gallery',
    description: 'List recent generated outputs in ComfyUI output directory, or read PNG/workflow metadata from a specific file.',
    inputSchema: {
      type: 'object',
      properties: {
        subfolder: { type: 'string' },
        limit: { type: 'number' },
        readMetaPath: { type: 'string', description: 'If set, reads embedded prompt & workflow metadata of this image' }
      }
    }
  },
  {
    name: 'ui_push_state',
    description:
      'Push a tab switch, preset/workflow load, prompt/template update, LoRA recipe, or toast notification directly to the visible desktop UI.',
    inputSchema: {
      type: 'object',
      properties: {
        tab: { type: 'string', enum: ['create', 'video', 'interrogate', 'gallery', 'models'] },
        presetId: { type: 'string' },
        workflowPath: { type: 'string' },
        templateId: { type: 'string' },
        positivePrompt: { type: 'string' },
        negativePrompt: { type: 'string' },
        promptMode: { type: 'string', enum: ['replace', 'append', 'style'] },
        recipeId: { type: 'string' },
        k2Editorial: {
          type: 'object',
          description: 'Optional K2-Editorial parameters to apply to K2EditorialBuilder node or positive prompt box',
          properties: {
            charId: { type: 'string' },
            customCharacter: { type: 'string' },
            motifId: { type: 'string' },
            aspect: { type: 'string' },
            costume: { type: 'string' },
            item: { type: 'string' },
            noText: { type: 'boolean' }
          }
        },
        loras: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              lora: { type: 'string' },
              strength: { type: 'number' },
              on: { type: 'boolean' }
            },
            required: ['lora']
          }
        },
        notice: { type: 'string' }
      }
    }
  },
  {
    name: 'list_loras_and_recipes',
    description:
      'List available LoRA catalogs (index, weights, trigger words, warnings, exclusive groups), built-in/custom LoRA recipes, and optionally scanned local LoRA files.',
    inputSchema: {
      type: 'object',
      properties: {
        family: { type: 'string', description: 'Optional filter: krea2, moss, generic' },
        category: { type: 'string', description: 'Optional category keyword filter' },
        query: { type: 'string', description: 'Optional keyword search on name, filename, styleNote, or triggerWords' },
        includeLocalFiles: { type: 'boolean', description: 'Include scanned local .safetensors LoRA files (default false)' },
        limit: { type: 'number', description: 'Max items per section (default 100)' }
      }
    }
  },
  {
    name: 'save_lora_recipe',
    description:
      'Save a tested LoRA stack + sample prompt as a reusable custom recipe in the workbench.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        targetFamily: { type: 'string', enum: ['krea2', 'moss', 'generic'] },
        description: { type: 'string' },
        baseModel: { type: 'string' },
        samplePrompt: { type: 'string' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              index: { type: 'number' },
              lora: { type: 'string' },
              strength: { type: 'number' }
            },
            required: ['lora', 'strength']
          }
        }
      },
      required: ['name', 'items']
    }
  },
  {
    name: 'get_generation_status',
    description:
      'Check ComfyUI queue state and history/outputs for a promptId (or inspect active/stale queue items). Ideal for polling wait=false jobs or recovering after client timeout without re-queuing.',
    inputSchema: {
      type: 'object',
      properties: {
        promptId: {
          type: 'string',
          description: 'Optional promptId returned by generate_image'
        }
      }
    }
  },
  {
    name: 'k2_search_editorial',
    description:
      'Search Comfyui-K2-Editorial catalog: characters (2,432+), works, motifs (558+ across scene/poster/short branches), costume templates, or character official outfits.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['catalog', 'characters', 'motifs', 'outfits'],
          description: 'Query target: catalog summary+branches+costumeTemplates, characters, motifs, or outfits for charId'
        },
        query: { type: 'string', description: 'Keyword filter on id/zh/name/tags/work' },
        work: { type: 'string', description: 'Filter characters by work/series name' },
        branch: { type: 'string', description: 'Filter motifs by branch (e.g. scene, poster, short)' },
        charId: { type: 'string', description: 'Character ID required when kind="outfits"' },
        limit: { type: 'number', description: 'Max results to return (default 40)' }
      }
    }
  },
  {
    name: 'k2_build_prompt',
    description:
      'Assemble an authentic Comfyui-K2-Editorial long prompt from charId (or "__custom__" original character), motifId, aspect, costume, item, and optionally push it to the desktop UI.',
    inputSchema: {
      type: 'object',
      properties: {
        charId: { type: 'string', description: 'Character ID (e.g. miku) or "__custom__"' },
        customCharacter: { type: 'string', description: 'Optional original character description when charId is "__custom__"' },
        motifId: { type: 'string', description: 'Motif ID from k2_search_editorial(kind="motifs")' },
        aspect: { type: 'string', description: 'Aspect ratio (default "3:4")' },
        costume: { type: 'string', description: '"auto", "keep", or template ID' },
        item: { type: 'string', description: 'Optional "char:<id>" or "lib:<id>" outfit item' },
        noText: { type: 'boolean', description: 'Suppress English text in output' },
        applyToUi: { type: 'boolean', description: 'Push assembled K2 params & prompt to the desktop UI (default false)' },
        presetId: { type: 'string', description: 'Optional presetId to switch to when applyToUi is true' }
      },
      required: ['motifId']
    }
  }
];

function readJsonBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > 8 * 1024 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  body: unknown,
  extraHeaders?: Record<string, string>
): void {
  const json = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id',
    'Access-Control-Expose-Headers': 'Mcp-Session-Id',
    ...extraHeaders
  });
  res.end(json);
}

const WORKBENCH_MCP_INSTRUCTIONS = [
  '猫猫工作台 MCP 闭环调试说明：',
  '1) 先调 workbench_status 与 list_presets 确认 ComfyUI 状态和可用工作流；未启动时先调 comfy_control(action="start" 或 "attach")。',
  '2) 调 list_loras_and_recipes 查看各 LoRA 编号/权重范围/触发词/互斥组及已有配方，调 search_prompt_forge 获取词库与母题模板；使用 K2 出题时调 k2_search_editorial 与 k2_build_prompt 选角色和母题。',
  '3) 调 inspect_workflow 检查节点结构与缺失模型，再用 generate_image(presetId, k2Editorial, templateId, positivePrompt, loras, loraMode, seed, syncToUi) 出图；每次调试建议固定 seed 并只改一个变量。',
  '4) 若客户端超时或跑 4K/视频长任务，推荐传入 wait=false 并随后调用 get_generation_status(promptId) 查看队列进度与输出文件，切勿重复排队同一任务。',
  '5) 出图后用视觉能力查看 outputs[0].fullPath 或调 interrogate_image 复盘，满意后调 save_lora_recipe 沉淀为自定义配方。'
].join('\n');

export class WorkbenchMcpServer {
  private server: http.Server | null = null;
  private currentPort = 18188;
  private running = false;
  private lastError = '';
  private cachedDataset: PromptForgeDataset | null = null;
  private sessionId = crypto.randomUUID();

  constructor(private hooks: McpServerHooks) {}

  async start(port: number): Promise<void> {
    await this.stop();
    this.currentPort = port;
    this.lastError = '';

    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });
    this.server.requestTimeout = 0;
    this.server.timeout = 0;
    this.server.keepAliveTimeout = 65000;
    this.server.headersTimeout = 65000;

    await new Promise<void>((resolve) => {
      if (!this.server) return resolve();
      this.server.once('error', (err) => {
        this.running = false;
        this.lastError = err instanceof Error ? err.message : String(err);
        resolve();
      });
      this.server.listen(port, '127.0.0.1', () => {
        this.running = true;
        this.lastError = '';
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    if (!this.server) {
      this.running = false;
      return;
    }
    const srv = this.server;
    this.server = null;
    this.running = false;
    await new Promise<void>((resolve) => {
      srv.close(() => resolve());
    });
  }

  getInfo(): McpServerInfo {
    const cfg = this.hooks.getConfig();
    const port = this.running ? this.currentPort : Number(cfg.mcpServer?.port) || 18188;
    const stdio = this.hooks.getStdioCommandInfo(port);
    return {
      enabled: cfg.mcpServer?.enabled !== false,
      running: this.running,
      port,
      httpUrl: `http://127.0.0.1:${port}/mcp`,
      stdioCommand: stdio.command,
      stdioArgs: stdio.args,
      stdioEnv: stdio.env,
      tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
      error: this.lastError || undefined
    };
  }

  private getAllPresets(): WorkflowPreset[] {
    const userPresets = listUserPresets();
    const builtinPresets = listBuiltinPresets();
    const addon = this.hooks.getAddon();
    const merged = [...userPresets, ...builtinPresets, ...(addon.loaded ? addon.presets : [])];
    const seen = new Set<string>();
    return merged.filter((p) => {
      if (seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
  }

  private loadPromptForgeDataset(): PromptForgeDataset {
    if (this.cachedDataset) return this.cachedDataset;
    const candidates = [
      path.join(__dirname, 'promptForgeData.json'),
      path.resolve(__dirname, '../src/renderer/data/promptForgeData.json'),
      path.resolve(process.cwd(), 'src/renderer/data/promptForgeData.json')
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        this.cachedDataset = JSON.parse(fs.readFileSync(p, 'utf8')) as PromptForgeDataset;
        return this.cachedDataset;
      }
    }
    throw new Error('Prompt Forge offline dataset not found');
  }

  private getFlattenedLoraCatalog(): Array<LoraCatalogEntry & { catalogId: string }> {
    const addon = this.hooks.getAddon();
    if (!addon.loaded || !addon.loraCatalogs) return [];
    const list: Array<LoraCatalogEntry & { catalogId: string }> = [];
    for (const [catalogId, entries] of Object.entries(addon.loraCatalogs)) {
      for (const entry of entries || []) {
        list.push({ ...entry, catalogId });
      }
    }
    return list;
  }

  private getAllRecipes(): LoraRecipe[] {
    const addon = this.hooks.getAddon();
    const custom = listCustomRecipes();
    const priv = addon.loaded ? addon.recipes : [];
    return [...custom, ...priv];
  }

  private resolveTemplateText(templateQuery: string): { id: string; name: string; tags: string; structured: boolean } | null {
    const q = templateQuery.trim().toLowerCase();
    if (!q) return null;
    const dataset = this.loadPromptForgeDataset();
    const tpl =
      dataset.templates.find((t) => t.id.toLowerCase() === q || t.name.toLowerCase() === q) ||
      dataset.templates.find((t) => t.name.toLowerCase().includes(q) || t.id.toLowerCase().includes(q));
    if (!tpl) return null;
    return {
      id: tpl.id,
      name: tpl.name,
      tags: tpl.tags,
      structured: isStructuredTemplate(tpl)
    };
  }

  private resolveLoraName(
    query: string,
    existingSlots: PowerLoraSlot[],
    catalogEntries: Array<LoraCatalogEntry & { catalogId: string }>,
    localLoraFiles: string[]
  ): { lora: string; catalogEntry?: LoraCatalogEntry & { catalogId: string } } {
    const raw = String(query || '').trim();
    const norm = raw.replace(/\\/g, '/').toLowerCase();

    const indexMatch = raw.match(/^#?(\d+)$/);
    if (indexMatch) {
      const idxNum = Number(indexMatch[1]);
      const byIdx = catalogEntries.find((e) => e.index === idxNum);
      if (byIdx) return { lora: byIdx.lora, catalogEntry: byIdx };
    }

    const matchInCatalog = (resolvedName: string) => {
      const rn = resolvedName.replace(/\\/g, '/').toLowerCase();
      const rb = path.posix.basename(rn);
      return catalogEntries.find((e) => {
        const en = e.lora.replace(/\\/g, '/').toLowerCase();
        return en === rn || path.posix.basename(en) === rb;
      });
    };

    for (const s of existingSlots) {
      const sn = s.lora.replace(/\\/g, '/').toLowerCase();
      if (sn === norm || path.posix.basename(sn) === norm) {
        return { lora: s.lora, catalogEntry: matchInCatalog(s.lora) };
      }
    }

    const catExact = catalogEntries.find((e) => {
      const en = e.lora.replace(/\\/g, '/').toLowerCase();
      return en === norm || path.posix.basename(en) === norm;
    });
    if (catExact) return { lora: catExact.lora, catalogEntry: catExact };

    const localExact = localLoraFiles.find((f) => {
      const fn = f.replace(/\\/g, '/').toLowerCase();
      return fn === norm || path.posix.basename(fn) === norm;
    });
    if (localExact) return { lora: localExact, catalogEntry: matchInCatalog(localExact) };

    const catFuzzy = catalogEntries.find((e) =>
      `${e.lora} ${e.styleNote} ${e.triggerWords || ''}`.toLowerCase().includes(norm)
    );
    if (catFuzzy) return { lora: catFuzzy.lora, catalogEntry: catFuzzy };

    const slotFuzzy = existingSlots.find((s) => s.lora.toLowerCase().includes(norm));
    if (slotFuzzy) return { lora: slotFuzzy.lora, catalogEntry: matchInCatalog(slotFuzzy.lora) };

    const localFuzzy = localLoraFiles.find((f) => f.toLowerCase().includes(norm));
    if (localFuzzy) return { lora: localFuzzy, catalogEntry: matchInCatalog(localFuzzy) };

    return { lora: raw };
  }

  private resolveWorkflowInput(args: { presetId?: string; workflowPath?: string }): {
    rawWorkflow: unknown;
    preset: WorkflowPreset | null;
    baseOverrides: WorkflowOverrides;
  } {
    if (args.workflowPath) {
      if (!fs.existsSync(args.workflowPath)) {
        throw new Error(`Workflow file not found: ${args.workflowPath}`);
      }
      return {
        rawWorkflow: JSON.parse(fs.readFileSync(args.workflowPath, 'utf8')),
        preset: null,
        baseOverrides: {}
      };
    }

    if (args.presetId) {
      const preset = this.getAllPresets().find((p) => p.id === args.presetId);
      if (!preset) {
        throw new Error(`Preset not found: ${args.presetId}`);
      }
      if (!fs.existsSync(preset.filePath)) {
        throw new Error(`Preset workflow file missing: ${preset.filePath}`);
      }
      return {
        rawWorkflow: JSON.parse(fs.readFileSync(preset.filePath, 'utf8')),
        preset,
        baseOverrides: {}
      };
    }

    const active = this.hooks.getActiveSnapshot();
    if (active?.rawWorkflow) {
      return {
        rawWorkflow: active.rawWorkflow,
        preset: active.preset,
        baseOverrides: JSON.parse(JSON.stringify(active.overrides || {})) as WorkflowOverrides
      };
    }

    const firstPreset = this.getAllPresets()[0];
    if (firstPreset && fs.existsSync(firstPreset.filePath)) {
      return {
        rawWorkflow: JSON.parse(fs.readFileSync(firstPreset.filePath, 'utf8')),
        preset: firstPreset,
        baseOverrides: {}
      };
    }

    throw new Error('No active workflow in UI and no presetId or workflowPath provided');
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id',
        'Access-Control-Expose-Headers': 'Mcp-Session-Id'
      });
      res.end();
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${this.currentPort}`);

    if (req.method === 'GET' && reqUrl.pathname === '/health') {
      const comfyStatus = this.hooks.getComfyManager().getStatus();
      sendJson(res, 200, {
        ok: true,
        app: '猫猫工作台',
        version: getCurrentAppVersion(),
        mcpUrl: `http://127.0.0.1:${this.currentPort}/mcp`,
        comfyStatus,
        presetCount: this.getAllPresets().length
      });
      return;
    }

    if (reqUrl.pathname === '/mcp' || reqUrl.pathname === '/') {
      if (req.method === 'GET') {
        res.writeHead(405, {
          Allow: 'POST, DELETE, OPTIONS',
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'application/json; charset=utf-8'
        });
        res.end(JSON.stringify({ error: 'Method Not Allowed. Use POST /mcp for JSON-RPC requests.' }));
        return;
      }
      if (req.method === 'DELETE') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Mcp-Session-Id': this.sessionId
        });
        res.end();
        return;
      }
    }

    if (req.method !== 'POST' || (reqUrl.pathname !== '/mcp' && reqUrl.pathname !== '/')) {
      sendJson(res, 404, { error: 'Not found. Use GET /health or POST /mcp' });
      return;
    }

    let body: any;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32700,
          message: err instanceof Error ? err.message : 'Invalid JSON'
        }
      });
      return;
    }

    const id = body?.id ?? null;
    const method = String(body?.method || '');

    if (method === 'notifications/initialized' || id === undefined || id === null) {
      if (method.startsWith('notifications/')) {
        res.writeHead(202, { 'Access-Control-Allow-Origin': '*' });
        res.end();
        return;
      }
    }

    try {
      if (method === 'initialize') {
        const reqVersion = String(body?.params?.protocolVersion || '2025-03-26');
        const protocolVersion =
          reqVersion === '2024-11-05' || reqVersion === '2025-03-26' || reqVersion === '2025-06-18'
            ? reqVersion
            : '2025-03-26';
        sendJson(
          res,
          200,
          {
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion,
              capabilities: {
                tools: {}
              },
              serverInfo: {
                name: 'neko-workbench',
                version: getCurrentAppVersion()
              },
              instructions: WORKBENCH_MCP_INSTRUCTIONS
            }
          },
          { 'Mcp-Session-Id': this.sessionId }
        );
        return;
      }

      if (method === 'ping') {
        sendJson(res, 200, { jsonrpc: '2.0', id, result: {} });
        return;
      }

      if (method === 'tools/list') {
        sendJson(res, 200, {
          jsonrpc: '2.0',
          id,
          result: {
            tools: MCP_TOOLS
          }
        });
        return;
      }

      if (method === 'tools/call') {
        const toolName = String(body?.params?.name || '');
        const toolArgs = (body?.params?.arguments || {}) as Record<string, any>;
        try {
          const data = await this.callTool(toolName, toolArgs);
          sendJson(res, 200, {
            jsonrpc: '2.0',
            id,
            result: {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(data, null, 2)
                }
              ]
            }
          });
        } catch (err) {
          sendJson(res, 200, {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [
                {
                  type: 'text',
                  text: err instanceof Error ? err.message : String(err)
                }
              ]
            }
          });
        }
        return;
      }

      sendJson(res, 200, {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32601,
          message: `Method not found: ${method}`
        }
      });
    } catch (err) {
      sendJson(res, 500, {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : String(err)
        }
      });
    }
  }

  private extractOutputsFromHistoryEntry(
    entry: any,
    outputDir: string
  ): Array<{ filename: string; subfolder: string; type: string; fullPath?: string }> {
    const outputs: Array<{ filename: string; subfolder: string; type: string; fullPath?: string }> = [];
    for (const outNode of Object.values(entry?.outputs || {}) as any[]) {
      for (const key of ['images', 'gifs', 'videos']) {
        if (!Array.isArray(outNode?.[key])) continue;
        for (const item of outNode[key]) {
          if (!item?.filename) continue;
          const fullPath =
            outputDir && (item.type || 'output') === 'output'
              ? path.join(outputDir, item.subfolder || '', item.filename)
              : undefined;
          outputs.push({
            filename: item.filename,
            subfolder: item.subfolder || '',
            type: item.type || 'output',
            fullPath
          });
        }
      }
    }
    return outputs;
  }

  private async inspectComfyQueueAndHistory(
    port: number,
    outputDir: string,
    promptId?: string
  ): Promise<{
    queueRunning: string[];
    queuePending: string[];
    staleRunningPromptIds: string[];
    effectiveQueueRemaining: number;
    state?: 'completed' | 'error' | 'running' | 'pending' | 'not_found';
    outputs?: Array<{ filename: string; subfolder: string; type: string; fullPath?: string }>;
    statusMessages?: unknown;
  }> {
    const [qRes, targetHist] = await Promise.all([
      getQueue(port).catch(() => null),
      promptId ? getHistory(port, promptId).catch(() => null) : Promise.resolve(null)
    ]);

    const extractIds = (rows: any[]): string[] =>
      rows
        .map((row) => (Array.isArray(row) && typeof row[1] === 'string' ? row[1] : ''))
        .filter(Boolean);

    const queueRunning = qRes ? extractIds(qRes.queue_running) : [];
    const queuePending = qRes ? extractIds(qRes.queue_pending) : [];

    const staleRunningPromptIds: string[] = [];
    if (queueRunning.length > 0) {
      const checks = await Promise.all(
        queueRunning.slice(0, 5).map(async (pid) => {
          const hist =
            pid === promptId && targetHist
              ? targetHist
              : await getHistory(port, pid).catch(() => null);
          const entry = hist?.[pid];
          const done = Boolean(
            entry && (entry.status?.completed || entry.status?.status_str === 'success')
          );
          return done ? pid : '';
        })
      );
      for (const pid of checks) {
        if (pid) staleRunningPromptIds.push(pid);
      }
    }

    const staleSet = new Set(staleRunningPromptIds);
    const activeRunningCount = queueRunning.filter((id) => !staleSet.has(id)).length;
    const effectiveQueueRemaining = activeRunningCount + queuePending.length;

    const mgr = this.hooks.getComfyManager();
    if (typeof (mgr as any).setQueueRemaining === 'function') {
      mgr.setQueueRemaining(effectiveQueueRemaining);
    }

    if (!promptId) {
      return {
        queueRunning,
        queuePending,
        staleRunningPromptIds,
        effectiveQueueRemaining
      };
    }

    const entry = targetHist?.[promptId];
    if (entry) {
      const outputs = this.extractOutputsFromHistoryEntry(entry, outputDir);
      const isErr = entry.status?.status_str === 'error';
      const isDone = Boolean(
        entry.status?.completed || entry.status?.status_str === 'success' || outputs.length > 0
      );
      return {
        queueRunning,
        queuePending,
        staleRunningPromptIds,
        effectiveQueueRemaining,
        state: isErr ? 'error' : isDone ? 'completed' : 'running',
        outputs,
        statusMessages: entry.status?.messages
      };
    }

    const state = queueRunning.includes(promptId) && !staleSet.has(promptId)
      ? 'running'
      : queuePending.includes(promptId)
        ? 'pending'
        : 'not_found';

    return {
      queueRunning,
      queuePending,
      staleRunningPromptIds,
      effectiveQueueRemaining,
      state,
      outputs: []
    };
  }

  // Batch image references adapted from https://github.com/Lotus0614/ComfyUI-APP-MCP (MIT License).
  private async resolveImageRefInput(refValue: string, stepOutputs?: Array<string[]>): Promise<string> {
    const ref = /^@\{(.+)\}$/.exec(refValue)?.[1];
    if (!ref) return refValue;
    const step = /^step:(\d+)$/.exec(ref);
    if (step) {
      const image = stepOutputs?.[Number(step[1])]?.[0];
      if (!image) throw new Error('No completed image for ' + ref);
      return image;
    }
    const data = /^data:image\/(png|jpeg|webp);base64,([a-z0-9+/]+=*)$/i.exec(ref);
    const local = /^file:\/\/\//i.test(ref) ? fileURLToPath(ref) : ref;
    if (!data && !path.isAbsolute(local)) return refValue;
    const st = this.hooks.getComfyManager().getStatus();
    if (st.state !== 'running' && st.state !== 'attached') throw new Error('ComfyUI is not running');
    if (!data) {
      if (!/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(local) || /^[\\/]{2}/.test(local))
        throw new Error('Expected a local image file');
      const uploaded = await uploadImage(st.port, local);
      return path.posix.join(uploaded.subfolder || '', uploaded.name);
    }
    const form = new FormData();
    const bytes = new Uint8Array(Buffer.from(data[2], 'base64'));
    form.append('image', new Blob([bytes], { type: 'image/' + data[1] }), crypto.randomUUID() + '.' + data[1]);
    const response = await fetch('http://127.0.0.1:' + st.port + '/upload/image', {
      method: 'POST', body: form, signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error('ComfyUI image upload failed: ' + response.status);
    const uploaded = await response.json() as { name: string; subfolder?: string };
    return path.posix.join(uploaded.subfolder || '', uploaded.name);
  }

  private async callTool(name: string, args: Record<string, any>): Promise<unknown> {
    const cfg = this.hooks.getConfig();
    const mgr = this.hooks.getComfyManager();

    switch (name) {
      case 'tela_status': return this.hooks.telaManager.status();
      case 'tela_generate_video': return this.hooks.telaManager.generate({
        mode:args.mode, prompt:args.prompt, firstFrame:args.firstFrame, refImage:args.refImage, loras:args.loras,
        preset:args.preset, enableRelayVsr:args.enableRelayVsr, width:args.width,height:args.height,
        audioMode:args.audioMode, audioPath:args.audioPath, audioRange:args.audioRange
      });
      case 'compile_manga_page': {
        const result = compileMangaPage(args.page, args.project);
        if (args.applyToUi) await this.callTool('ui_push_state', {
          tab: 'create', positivePrompt: result.json, promptMode: 'replace', layoutSize: args.page.size
        });
        return result;
      }
      case 'compile_prompt_craft': {
        const base = args.gacha ? rollRandomPromptCraft() : {
          ...Object.fromEntries(Object.entries(presets).map(([key,values]) => [key,values[1]])),
          layoutId: layouts[0].id, theme: 0, character: 'a traveler in a navy coat', title: 'Daybreak'
        } as CoverState;
        const theme = args.theme ?? base.theme;
        const layoutId = args.layoutId ?? base.layoutId;
        if (!Number.isInteger(theme) || !themes[theme] || !layouts.some(l => l.id === layoutId))
          throw new Error('Unknown cover theme or layoutId');
        const state: CoverState = { ...base, theme, layoutId, character: args.character ?? base.character,
          title: args.title ?? base.title, sound: args.sound ?? themes[theme][3] };
        const layout = args.format === 'layoutJson';
        const output = layout ? compileMossCoverLayoutJson(state) : compileNineSegmentCoverPrompt(state);
        if (args.applyToUi) await this.callTool('ui_push_state', {
          tab: 'create', positivePrompt: output, promptMode: 'replace', layoutSize: layout ? [1024,1536] : undefined
        });
        return layout ? { layoutJson: output, state } : { prompt: output, state };
      }
      case 'run_workflow_batch': {
        if (!Array.isArray(args.tasks) || !args.tasks.length) throw new Error('Expected a nonempty tasks array');
        const results: unknown[] = [];
        const outputs: string[][] = [];
        const outputPaths: (string | undefined)[] = [];
        const resolve = async (value: unknown): Promise<unknown> => {
          if (typeof value === 'string') {
            const step = /^@\{step:(\d+)\}$/.exec(value);
            if (step) {
              const index = Number(step[1]);
              const file = outputPaths[index];
              // LoadImage reads the input directory. Stage each referenced output once.
              if (file && fs.existsSync(file)) {
                outputs[index][0] = await this.resolveImageRefInput('@{' + file + '}');
                outputPaths[index] = undefined;
              }
            }
            return this.resolveImageRefInput(value, outputs);
          }
          if (Array.isArray(value)) return Promise.all(value.map(resolve));
          if (!value || typeof value !== 'object') return value;
          const entries: [string,unknown][] = [];
          for (const [key,child] of Object.entries(value)) entries.push([key, await resolve(child)]);
          return Object.fromEntries(entries);
        };
        for (const task of args.tasks) {
          const index = results.length;
          outputs[index] = [];
          try {
            if (task.tool === 'tela_generate_video') {
              const video = {...task.params, prompt:task.prompt ?? task.params?.prompt};
              for (const field of ['firstFrame','refImage']) {
                const value = video[field];
                if (typeof value === 'string' && value.startsWith('@{step:'))
                  video[field] = await this.resolveImageRefInput(value,outputPaths.map(p => p ? [p] : []));
              }
              results.push(await this.callTool(task.tool,video));
              continue;
            }
            const params = await resolve(task.params ?? {}) as Record<string,unknown>;
            if (params.imagePath !== task.params?.imagePath) {
              params.uploadedImage = params.imagePath;
              delete params.imagePath;
            }
            const result = await this.callTool('generate_image', {
              ...params, presetId: task.presetId ?? params.presetId, positivePrompt: task.prompt ?? params.positivePrompt,
              negativePrompt: task.negativePrompt ?? params.negativePrompt, wait: task.wait ?? params.wait ?? true
            }) as { outputs?: { filename: string; subfolder?: string; fullPath?: string }[] };
            const images = result.outputs?.filter(o => /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(o.filename)) ?? [];
            outputs[index] = images.map(o => path.posix.join(o.subfolder || '', o.filename));
            outputPaths[index] = images[0]?.fullPath;
            results.push(result);
          } catch (error) {
            results.push({ completed: false, error: error instanceof Error ? error.message : String(error) });
          }
        }
        return { results };
      }
      case 'workbench_status': {
        const comfyStatus: ComfyStatus = mgr.getStatus();
        const telemetry = this.hooks.getTelemetry();
        const addon = this.hooks.getAddon();
        const active = this.hooks.getActiveSnapshot();
        const presets = this.getAllPresets();
        let queueInfo: {
          queueRunning: string[];
          queuePending: string[];
          staleRunningPromptIds: string[];
          effectiveQueueRemaining: number;
        } | null = null;
        if (comfyStatus.state === 'running' || comfyStatus.state === 'attached') {
          queueInfo = await this.inspectComfyQueueAndHistory(comfyStatus.port, cfg.outputDir).catch(
            () => null
          );
        }
        return {
          app: '猫猫工作台',
          version: getCurrentAppVersion(),
          mcpUrl: `http://127.0.0.1:${this.currentPort}/mcp`,
          addonLoaded: addon.loaded,
          addonName: addon.name || null,
          presetCount: presets.length,
          comfyStatus: queueInfo
            ? { ...comfyStatus, queueRemaining: queueInfo.effectiveQueueRemaining }
            : comfyStatus,
          ...(queueInfo
            ? {
                queueRunning: queueInfo.queueRunning,
                queuePending: queueInfo.queuePending,
                staleRunningPromptIds: queueInfo.staleRunningPromptIds
              }
            : {}),
          telemetry,
          activeUiWorkflow: active?.preset
            ? { id: active.preset.id, name: active.preset.name, category: active.preset.category }
            : active?.rawWorkflow
              ? { id: 'imported', name: 'Active UI Workflow' }
              : null,
          dirs: {
            outputDir: cfg.outputDir,
            inputDir: cfg.inputDir,
            comfyUiDir: cfg.comfyUiDir
          }
        };
      }

      case 'comfy_control': {
        const action = String(args.action || '');
        if (action === 'start') return { status: await mgr.start(cfg) };
        if (action === 'stop') return { status: await mgr.stop() };
        if (action === 'attach') return { status: await mgr.attachIfRunning(cfg.preferredPort) };
        if (action === 'interrupt') return { ok: await mgr.interruptCurrent() };
        if (action === 'free_vram') return await mgr.freeVram();
        throw new Error(`Unknown comfy_control action: ${action}`);
      }

      case 'list_presets': {
        const cat = args.category ? String(args.category).toLowerCase() : '';
        const q = args.query ? String(args.query).toLowerCase() : '';
        const items = this.getAllPresets().filter((p) => {
          if (cat && (p.category || '').toLowerCase() !== cat) return false;
          if (q) {
            const hay = `${p.id} ${p.name} ${p.badge} ${p.description}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
        return {
          count: items.length,
          presets: items.map((p) => ({
            id: p.id,
            name: p.name,
            family: p.family,
            category: p.category || 'txt2img',
            badge: p.badge,
            description: p.description,
            source: p.source
          }))
        };
      }

      case 'inspect_workflow': {
        const { rawWorkflow, preset } = this.resolveWorkflowInput({
          presetId: args.presetId ? String(args.presetId) : undefined,
          workflowPath: args.workflowPath ? String(args.workflowPath) : undefined
        });
        const st = mgr.getStatus();
        const connected = st.state === 'running' || st.state === 'attached';
        const objectInfo = connected ? await getObjectInfo(st.port).catch(() => null) : null;
        const controls = extractEditableControls(rawWorkflow, objectInfo);
        const deps = extractWorkflowModelDeps(rawWorkflow);
        const scanned = scanModels(
          cfg.comfyUiDir,
          cfg.sharedModelsDir,
          cfg.extraModelDirs || [],
          cfg.baseModelRules || []
        );
        const candidates = scanned.items.flatMap((m) => [
          m.relativePath.replace(/\\/g, '/'),
          m.name
        ]);
        const missingModels = deps
          .filter((d) => !matchModelFilename(d.filename, candidates).matched)
          .map((d) => ({ nodeTitle: d.nodeTitle, category: d.category, filename: d.filename }));

        return {
          preset: preset ? { id: preset.id, name: preset.name, category: preset.category } : null,
          controlCount: controls.length,
          controls,
          missingModels
        };
      }

      case 'generate_image': {
        const st = mgr.getStatus();
        if (st.state !== 'running' && st.state !== 'attached') {
          throw new Error('ComfyUI is not running. Call comfy_control(action="start" or "attach") first.');
        }

        const { rawWorkflow, preset, baseOverrides } = this.resolveWorkflowInput({
          presetId: args.presetId ? String(args.presetId) : undefined,
          workflowPath: args.workflowPath ? String(args.workflowPath) : undefined
        });
        const objectInfo = await getObjectInfo(st.port);
        const controls = extractEditableControls(rawWorkflow, objectInfo);
        const mergedOverrides: WorkflowOverrides = {
          ...baseOverrides,
          ...((args.overrides as WorkflowOverrides) || {}),
          loraPanels: { ...(baseOverrides.loraPanels || {}) }
        };

        const setField = (nodeId: string, field: string, value: unknown) => {
          mergedOverrides[nodeId] = { ...(mergedOverrides[nodeId] || {}), [field]: value };
        };

        // 1. Resolve k2Editorial + templateId + positivePrompt
        let finalPositive: string | undefined =
          typeof args.positivePrompt === 'string' ? args.positivePrompt : undefined;
        let resolvedK2Info: {
          charId: string;
          motifId: string;
          aspect: string;
          costume: string;
          item: string;
          noText: boolean;
          text: string;
          appliedToK2Node: boolean;
        } | null = null;
        let k2UiPatch: McpK2EditorialInput | undefined;

        if (args.k2Editorial && typeof args.k2Editorial === 'object') {
          const ke = args.k2Editorial as Record<string, unknown>;
          const motifId = String(ke.motifId || '').trim();
          if (!motifId) {
            throw new Error('k2Editorial.motifId is required');
          }
          const rawCharId = String(ke.charId || 'miku').trim() || 'miku';
          const customCharacter = ke.customCharacter ? String(ke.customCharacter).trim() : '';
          const aspect = String(ke.aspect || '3:4').trim() || '3:4';
          const costume = String(ke.costume || 'auto').trim() || 'auto';
          const item = String(ke.item || '').trim();
          const noText = Boolean(ke.noText);

          const built = await buildK2Prompt(cfg, st.port, {
            charId: rawCharId,
            customCharacter: customCharacter || undefined,
            motifId,
            aspect,
            costume,
            item,
            noText
          });
          if (!built.ok || !built.text) {
            throw new Error(`K2 prompt build failed: ${built.error || 'unknown error'}`);
          }

          const k2NodeCtrl = controls.find(
            (c): c is Extract<typeof c, { kind: 'dynamic_node' }> =>
              c.kind === 'dynamic_node' && c.nodeType === 'K2EditorialBuilder'
          );
          const isNoChar = rawCharId === '__custom__' || rawCharId === 'none';
          const costumeNode =
            costume === 'keep'
              ? '保持母题原样'
              : costume !== 'auto'
                ? costume
                : '自动（跟随母题）';

          if (k2NodeCtrl) {
            setField(k2NodeCtrl.nodeId, '角色', isNoChar ? 'miku' : rawCharId);
            setField(k2NodeCtrl.nodeId, '母题', motifId);
            setField(k2NodeCtrl.nodeId, '画幅', aspect);
            setField(k2NodeCtrl.nodeId, '服装', costumeNode);
            setField(k2NodeCtrl.nodeId, '单品', item);
            setField(k2NodeCtrl.nodeId, '画面不显示英文', noText);
            setField(k2NodeCtrl.nodeId, '覆盖提示词', isNoChar ? built.text : '');
            setField(k2NodeCtrl.nodeId, '每次重随机', false);
          } else if (finalPositive === undefined) {
            finalPositive = built.text;
          }

          k2UiPatch = {
            charId: rawCharId,
            customCharacter: customCharacter || undefined,
            motifId,
            aspect,
            costume,
            item,
            noText,
            builtPrompt: built.text
          };
          resolvedK2Info = {
            charId: rawCharId,
            motifId,
            aspect,
            costume,
            item,
            noText,
            text: built.text,
            appliedToK2Node: Boolean(k2NodeCtrl)
          };
        }

        let resolvedTemplateMeta: { id: string; name: string } | null = null;
        if (typeof args.templateId === 'string' && args.templateId.trim()) {
          const tpl = this.resolveTemplateText(args.templateId);
          if (!tpl) {
            throw new Error(`Template not found: ${args.templateId}`);
          }
          resolvedTemplateMeta = { id: tpl.id, name: tpl.name };
          const tplMode = String(args.templateMode || 'prepend');
          if (!finalPositive || !finalPositive.trim() || tplMode === 'replace') {
            finalPositive = finalPositive && tplMode === 'replace' ? finalPositive : tpl.tags;
          } else if (tplMode === 'append') {
            finalPositive = tpl.structured
              ? `${finalPositive.trim()}\n\n${tpl.tags}`
              : mergeTagsIntoPrompt(finalPositive, tpl.tags).next;
          } else {
            finalPositive = tpl.structured
              ? `${tpl.tags}\n\n${finalPositive.trim()}`
              : mergeTagsIntoPrompt(tpl.tags, finalPositive).next;
          }
        }

        // 2. Resolve LoRA recipe / explicit LoRAs
        const catalogEntries = this.getFlattenedLoraCatalog();
        const loraRequests: Array<{ lora: string; strength?: number; on?: boolean; strengthClip?: number }> = [];
        if (typeof args.recipeId === 'string' && args.recipeId.trim()) {
          const rQuery = args.recipeId.trim().toLowerCase();
          const rec = this.getAllRecipes().find(
            (r) => r.id.toLowerCase() === rQuery || r.name.toLowerCase() === rQuery
          );
          if (!rec) {
            throw new Error(`LoRA recipe not found: ${args.recipeId}`);
          }
          for (const it of rec.items) {
            loraRequests.push({ lora: it.lora, strength: it.strength, on: true });
          }
        }
        if (Array.isArray(args.loras)) {
          for (const item of args.loras) {
            if (item && typeof item.lora === 'string' && item.lora.trim()) {
              loraRequests.push({
                lora: item.lora.trim(),
                strength: typeof item.strength === 'number' ? item.strength : undefined,
                on: item.on !== undefined ? Boolean(item.on) : true,
                strengthClip: typeof item.strengthClip === 'number' ? item.strengthClip : undefined
              });
            }
          }
        }

        const loraPanels = controls.filter(
          (c): c is Extract<typeof c, { kind: 'lora_panel' }> => c.kind === 'lora_panel'
        );
        const appliedLoras: Array<{ lora: string; strength: number; on: boolean }> = [];
        const collectedTriggerWords: string[] = [];

        if (loraRequests.length > 0) {
          const scannedModels = scanModels(
            cfg.comfyUiDir,
            cfg.sharedModelsDir,
            cfg.extraModelDirs || [],
            cfg.baseModelRules || []
          );
          const localLoraFiles = scannedModels.items
            .filter((m) => m.category === 'loras')
            .map((m) => m.relativePath);
          const loraMode = args.loraMode === 'replace' ? 'replace' : 'merge';

          if (loraPanels.length > 0) {
            const panel = loraPanels[0];
            const currentSlots: PowerLoraSlot[] = (
              mergedOverrides.loraPanels?.[panel.nodeId] || panel.slots
            ).map((s) => ({ ...s }));
            const nextSlots: PowerLoraSlot[] =
              loraMode === 'replace'
                ? currentSlots.map((s) => ({ ...s, on: false }))
                : currentSlots;

            for (const reqItem of loraRequests) {
              const resolved = this.resolveLoraName(
                reqItem.lora,
                nextSlots,
                catalogEntries,
                localLoraFiles
              );
              const targetNorm = resolved.lora.replace(/\\/g, '/').toLowerCase();
              const targetBase = path.posix.basename(targetNorm);
              const existingIdx = nextSlots.findIndex((s) => {
                const sn = s.lora.replace(/\\/g, '/').toLowerCase();
                return sn === targetNorm || path.posix.basename(sn) === targetBase;
              });
              const defaultStrength =
                reqItem.strength ??
                (resolved.catalogEntry
                  ? Number(((resolved.catalogEntry.minWeight + resolved.catalogEntry.maxWeight) / 2).toFixed(2))
                  : 0.8);
              const isOn = reqItem.on !== false;
              if (existingIdx >= 0) {
                nextSlots[existingIdx] = {
                  ...nextSlots[existingIdx],
                  on: isOn,
                  strength: reqItem.strength ?? nextSlots[existingIdx].strength,
                  ...(reqItem.strengthClip !== undefined ? { strengthTwo: reqItem.strengthClip } : {})
                };
              } else {
                nextSlots.push({
                  index: nextSlots.length + 1,
                  on: isOn,
                  lora: resolved.lora,
                  strength: defaultStrength,
                  strengthTwo: reqItem.strengthClip ?? null
                });
              }
            }

            mergedOverrides.loraPanels![panel.nodeId] = nextSlots;
            for (const s of nextSlots) {
              if (s.on) {
                appliedLoras.push({ lora: s.lora, strength: s.strength, on: true });
                const catMatch = catalogEntries.find(
                  (e) =>
                    e.lora.replace(/\\/g, '/').toLowerCase() === s.lora.replace(/\\/g, '/').toLowerCase()
                );
                if (catMatch?.triggerWords) {
                  collectedTriggerWords.push(catMatch.triggerWords);
                }
              }
            }
          } else {
            const singleLoraNodes = controls.filter(
              (c): c is Extract<typeof c, { kind: 'dynamic_node' }> =>
                c.kind === 'dynamic_node' &&
                (c.nodeType === 'LoraLoaderModelOnly' || c.nodeType === 'LoraLoader')
            );
            loraRequests.forEach((reqItem, idx) => {
              const targetNode = singleLoraNodes[idx];
              if (!targetNode) return;
              const resolved = this.resolveLoraName(reqItem.lora, [], catalogEntries, localLoraFiles);
              const strength = reqItem.on === false ? 0 : (reqItem.strength ?? 0.8);
              setField(targetNode.nodeId, 'lora_name', resolved.lora);
              setField(targetNode.nodeId, 'strength_model', strength);
              if (targetNode.nodeType === 'LoraLoader') {
                setField(targetNode.nodeId, 'strength_clip', reqItem.strengthClip ?? strength);
              }
              if (strength !== 0) {
                appliedLoras.push({ lora: resolved.lora, strength, on: true });
                if (resolved.catalogEntry?.triggerWords) {
                  collectedTriggerWords.push(resolved.catalogEntry.triggerWords);
                }
              }
            });
          }
        } else if (loraPanels.length > 0) {
          for (const s of loraPanels[0].slots) {
            if (s.on) appliedLoras.push({ lora: s.lora, strength: s.strength, on: true });
          }
        }

        // 3. Positive prompt + optional autoTriggerWords
        const posCtrl = controls.find((c) => c.kind === 'prompt' && !c.isNegative && !c.isTemplate);
        let effectivePositive =
          finalPositive !== undefined
            ? finalPositive
            : posCtrl && posCtrl.kind === 'prompt'
              ? String(mergedOverrides[posCtrl.nodeId]?.[posCtrl.field || 'text'] ?? posCtrl.text ?? '')
              : '';
        if (args.autoTriggerWords && collectedTriggerWords.length > 0) {
          effectivePositive = mergeTagsIntoPrompt(
            effectivePositive,
            collectedTriggerWords.join(', ')
          ).next;
        }
        if ((finalPositive !== undefined || args.autoTriggerWords) && posCtrl && posCtrl.kind === 'prompt') {
          setField(posCtrl.nodeId, posCtrl.field || 'text', effectivePositive);
        }

        if (typeof args.negativePrompt === 'string') {
          const negCtrl = controls.find((c) => c.kind === 'prompt' && c.isNegative);
          if (negCtrl && negCtrl.kind === 'prompt') {
            setField(negCtrl.nodeId, negCtrl.field || 'text', args.negativePrompt);
          }
        }

        // 4. Sampler, seed, and resolution overrides
        const sampler = controls.find((c) => c.kind === 'sampler');
        if (sampler) {
          if (typeof args.steps === 'number') setField(sampler.nodeId, 'steps', args.steps);
          if (typeof args.cfg === 'number') setField(sampler.nodeId, 'cfg', args.cfg);
          if (typeof args.samplerName === 'string' && args.samplerName) {
            setField(sampler.nodeId, 'sampler_name', args.samplerName);
          }
          if (typeof args.scheduler === 'string' && args.scheduler) {
            setField(sampler.nodeId, 'scheduler', args.scheduler);
          }
        }
        if (typeof args.seed === 'number') {
          const seedCtrl = controls.find((c) => c.kind === 'seed');
          if (sampler) setField(sampler.nodeId, 'seed', args.seed);
          if (seedCtrl && seedCtrl.kind === 'seed') setField(seedCtrl.nodeId, seedCtrl.field, args.seed);
        }
        const resCtrl = controls.find(
          (c): c is Extract<typeof c, { kind: 'resolution' }> => c.kind === 'resolution'
        );
        if (resCtrl && typeof args.aspectRatio === 'string' && args.aspectRatio) {
          setField(resCtrl.nodeId, 'aspect_ratio', args.aspectRatio);
        }
        if (typeof args.width === 'number') {
          const wCtrl = controls.find((c) => c.kind === 'number' && c.field === 'width');
          if (wCtrl && wCtrl.kind === 'number') setField(wCtrl.nodeId, 'width', args.width);
        }
        if (typeof args.height === 'number') {
          const hCtrl = controls.find((c) => c.kind === 'number' && c.field === 'height');
          if (hCtrl && hCtrl.kind === 'number') setField(hCtrl.nodeId, 'height', args.height);
        }

        if (typeof args.uploadedImage === 'string' && args.uploadedImage) {
          const imgCtrl = controls.find(c => c.kind === 'image');
          if (!imgCtrl) throw new Error('Workflow has no image input');
          setField(imgCtrl.nodeId, 'image', args.uploadedImage);
        } else if (typeof args.imagePath === 'string' && args.imagePath) {
          if (!fs.existsSync(args.imagePath)) {
            throw new Error(`Input image not found: ${args.imagePath}`);
          }
          const imgCtrl = controls.find((c) => c.kind === 'image');
          if (imgCtrl) {
            const uploaded = await uploadImage(st.port, args.imagePath);
            setField(
              imgCtrl.nodeId,
              'image',
              uploaded.subfolder ? `${uploaded.subfolder}/${uploaded.name}` : uploaded.name
            );
          }
        }
        if (typeof args.videoPath === 'string' && args.videoPath) {
          const vidCtrl = controls.find((c) => c.kind === 'video');
          if (vidCtrl) setField(vidCtrl.nodeId, 'video', args.videoPath);
        }

        if (args.syncToUi) {
          const uiRecipe: LoraRecipe | undefined =
            appliedLoras.length > 0
              ? {
                  id: `mcp_debug_${Date.now()}`,
                  name: 'MCP 调试方案',
                  targetFamily: preset?.family === 'moss' ? 'moss' : 'krea2',
                  description: '由 Agent MCP 调试同步',
                  items: appliedLoras.map((l, idx) => ({
                    index: idx + 1,
                    lora: l.lora,
                    strength: l.strength
                  }))
                }
              : undefined;
          this.hooks.sendUiCommand({
            tab: preset?.category === 'video' ? 'video' : 'create',
            presetId: preset?.id,
            positivePrompt: resolvedK2Info?.appliedToK2Node ? undefined : effectivePositive || undefined,
            negativePrompt: typeof args.negativePrompt === 'string' ? args.negativePrompt : undefined,
            promptMode: 'replace',
            recipe: uiRecipe,
            k2Editorial: k2UiPatch,
            notice: 'Agent 已同步调试参数到工作台'
          });
        }

        this.hooks.ensureWebSocket(st.port);
        const skippedLoras: string[] = [];
        const apiPrompt = compileLiteGraphToApiPrompt(rawWorkflow, objectInfo, mergedOverrides, {
          skipMissingLoras: true,
          skippedLorasOut: skippedLoras
        });
        const nodeTitles: Record<string, string> = {};
        for (const [id, node] of Object.entries(apiPrompt)) {
          nodeTitles[id] = node._meta?.title || node.class_type;
        }

        let wsDone = false;
        let wsError: string | null = null;
        let expectedPromptId: string | null = null;
        const unsubscribe = this.hooks.subscribeGenerationEvents
          ? this.hooks.subscribeGenerationEvents((ev) => {
              if (expectedPromptId && ev.promptId && ev.promptId !== expectedPromptId) return;
              if (ev.type === 'completed' || (ev.type === 'executing' && ev.nodeId === null)) {
                wsDone = true;
              } else if (ev.type === 'error') {
                wsError = ev.error || 'ComfyUI execution error';
              }
            })
          : null;

        try {
          const startedAt = Date.now();
          const queued = await this.hooks.telaManager.withComfy(() => queuePrompt(st.port, apiPrompt, this.hooks.getClientId()));
          const promptId = queued.prompt_id;
          expectedPromptId = promptId;
          this.hooks.onPromptQueued?.(promptId, nodeTitles);

          const debugSummary = {
            presetId: preset?.id || null,
            template: resolvedTemplateMeta,
            skippedLoras,
            k2Editorial: resolvedK2Info
              ? {
                  charId: resolvedK2Info.charId,
                  motifId: resolvedK2Info.motifId,
                  aspect: resolvedK2Info.aspect,
                  appliedToK2Node: resolvedK2Info.appliedToK2Node,
                  promptLength: resolvedK2Info.text.length,
                  builtPrompt: resolvedK2Info.text
                }
              : null,
            appliedPrompt: effectivePositive,
            appliedNegative: typeof args.negativePrompt === 'string' ? args.negativePrompt : undefined,
            appliedLoras,
            triggerWords: collectedTriggerWords,
            appliedSampler: sampler && sampler.kind === 'sampler'
              ? {
                  steps: args.steps ?? sampler.steps,
                  cfg: args.cfg ?? sampler.cfg,
                  samplerName: args.samplerName ?? sampler.samplerName,
                  scheduler: args.scheduler ?? sampler.scheduler
                }
              : null
          };

          if (args.wait === false) {
            return {
              queued: true,
              promptId,
              number: queued.number,
              nodeErrors: queued.node_errors || null,
              ...debugSummary
            };
          }

          const timeoutMs = Math.max(10, Number(args.timeoutSec) || 300) * 1000;
          const deadline = Date.now() + timeoutMs;
          let lastQueueCheckAt = 0;

          while (Date.now() < deadline) {
            await new Promise((r) => setTimeout(r, 800));
            if (wsError) {
              throw new Error(wsError);
            }
            const hist = await getHistory(st.port, promptId).catch(() => null);
            const entry = hist?.[promptId];
            if (entry?.status?.status_str === 'error') {
              throw new Error(`ComfyUI execution error for prompt ${promptId}`);
            }
            const hasDoneStatus = Boolean(
              entry &&
                (entry.status?.completed ||
                  entry.status?.status_str === 'success' ||
                  (entry.outputs && Object.keys(entry.outputs).length > 0))
            );
            if (hasDoneStatus) {
              const outputs = this.extractOutputsFromHistoryEntry(entry, cfg.outputDir);
              return {
                completed: true,
                promptId,
                elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
                outputs,
                ...debugSummary
              };
            }

            if (wsDone) {
              for (let retry = 0; retry < 3; retry++) {
                await new Promise((r) => setTimeout(r, 500));
                const h2 = await getHistory(st.port, promptId).catch(() => null);
                const e2 = h2?.[promptId];
                if (e2) {
                  const outputs = this.extractOutputsFromHistoryEntry(e2, cfg.outputDir);
                  return {
                    completed: true,
                    promptId,
                    elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
                    outputs,
                    ...debugSummary
                  };
                }
              }
              return {
                completed: true,
                promptId,
                elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
                outputs: [],
                cachedNote: 'Execution finished via WebSocket completion signal',
                ...debugSummary
              };
            }

            const now = Date.now();
            if (now - startedAt > 5000 && now - lastQueueCheckAt > 4000) {
              lastQueueCheckAt = now;
              const qInfo = await this.inspectComfyQueueAndHistory(st.port, cfg.outputDir, promptId).catch(
                () => null
              );
              if (qInfo?.state === 'completed') {
                return {
                  completed: true,
                  promptId,
                  elapsedSec: Number(((now - startedAt) / 1000).toFixed(1)),
                  outputs: qInfo.outputs || [],
                  ...debugSummary
                };
              }
              if (qInfo?.state === 'not_found') {
                await new Promise((r) => setTimeout(r, 1500));
                const h3 = await getHistory(st.port, promptId).catch(() => null);
                const e3 = h3?.[promptId];
                if (e3) {
                  const outputs = this.extractOutputsFromHistoryEntry(e3, cfg.outputDir);
                  return {
                    completed: true,
                    promptId,
                    elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
                    outputs,
                    ...debugSummary
                  };
                }
                return {
                  completed: false,
                  state: 'not_in_queue',
                  promptId,
                  elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
                  hint: 'Prompt is no longer in ComfyUI queue. Call get_generation_status(promptId) or check list_gallery.',
                  ...debugSummary
                };
              }
            }
          }

          return {
            completed: false,
            timedOut: true,
            promptId,
            elapsedSec: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
            hint: 'Task may still be running in ComfyUI. Call get_generation_status(promptId) to inspect progress/outputs without re-queuing.',
            ...debugSummary
          };
        } finally {
          unsubscribe?.();
        }
      }

      case 'interrogate_image': {
        const imagePath = String(args.imagePath || '');
        if (!imagePath || !fs.existsSync(imagePath)) {
          throw new Error(`Image file not found: ${imagePath}`);
        }
        const meta = readGalleryMetadata(imagePath);
        const mode: InterrogateMode =
          args.mode === 'style' || args.mode === 'character' ? args.mode : 'full';
        let interrogateResult: InterrogateResult | null = null;
        let interrogateError: string | null = null;
        try {
          interrogateResult = await this.hooks.runInterrogate({
            imagePath,
            backendId: args.backendId ? String(args.backendId) : undefined,
            mode,
            modelName: args.modelName ? String(args.modelName) : undefined
          });
        } catch (err) {
          interrogateError = err instanceof Error ? err.message : String(err);
        }
        return {
          imagePath,
          pngMetadata: {
            positivePrompts: meta.positivePrompts,
            seed: meta.seed,
            hasWorkflow: Boolean(meta.workflowJson)
          },
          interrogateResult,
          interrogateError
        };
      }

      case 'search_prompt_forge': {
        const dataset = this.loadPromptForgeDataset();
        const kind = String(args.kind || 'tags');
        const query = String(args.query || '');
        const showNsfw =
          args.includeNsfw !== undefined ? Boolean(args.includeNsfw) : Boolean(cfg.showNsfwPromptTags);
        const limit = Math.min(200, Math.max(1, Number(args.limit) || 30));

        if (kind === 'characters') {
          return { characters: searchForgeCharacters(dataset, query, 'all', limit) };
        }
        if (kind === 'presets') {
          const q = query.trim().toLowerCase();
          const customPresets = listUserPrompts()
            .filter((u) => u.kind === 'preset')
            .map((u) => ({
              id: u.id,
              name: u.name,
              cat: u.cat,
              tags: u.tags,
              negative: u.negative,
              desc: u.desc,
              author: u.author,
              isNsfw: u.isNsfw,
              isCustom: true
            }));
          const presets = [...customPresets, ...dataset.presets]
            .filter((p) => {
              if (!showNsfw && (p.isNsfw || /nsfw|成人|r18/i.test(`${p.cat} ${p.name}`))) {
                return false;
              }
              if (!q) return true;
              return `${p.name} ${p.cat} ${p.tags} ${p.desc || ''} ${p.author || ''}`
                .toLowerCase()
                .includes(q);
            })
            .slice(0, limit);
          return { presets };
        }
        if (kind === 'templates') {
          const q = query.trim().toLowerCase();
          const catFilter = String(args.category || '').trim().toLowerCase();
          const customTemplates = listUserPrompts()
            .filter((u) => u.kind === 'template')
            .map((u) => ({
              id: u.id,
              name: u.name,
              cat: u.cat,
              tags: u.tags,
              negative: u.negative,
              desc: u.desc || '',
              ratio: u.ratio,
              format: u.format,
              author: u.author,
              isNsfw: u.isNsfw,
              isCustom: true
            }));
          const templates = [...customTemplates, ...(dataset.templates || [])]
            .filter((t) => {
              if (!showNsfw && (t.isNsfw || /nsfw|成人|r18/i.test(`${t.cat || ''} ${t.name}`))) {
                return false;
              }
              const tCat = (t.cat || '经典配方').toLowerCase();
              if (catFilter && catFilter !== 'all' && catFilter !== '全部' && tCat !== catFilter) {
                return false;
              }
              if (!q) return true;
              return `${t.id} ${t.name} ${t.cat || ''} ${t.desc} ${t.tags} ${t.author || ''}`
                .toLowerCase()
                .includes(q);
            })
            .slice(0, limit);
          return { templates };
        }
        if (kind === 'smart_negative') {
          const pos = String(args.positivePrompt || (Array.isArray(args.tags) ? args.tags.join(', ') : query));
          return { negativePrompt: generateSmartNegative(pos, dataset, false) };
        }
        if (kind === 'moss_caption') {
          const tagsList = Array.isArray(args.tags)
            ? args.tags.map(String)
            : query.split(/[,，\n]+/).map((s) => s.trim()).filter(Boolean);
          return { caption: buildMossNaturalCaption(tagsList, dataset, 'general') };
        }
        return { tags: searchForgeTags(dataset, query, 'all', showNsfw, limit) };
      }

      case 'list_models': {
        const res = scanModels(
          cfg.comfyUiDir,
          cfg.sharedModelsDir,
          cfg.extraModelDirs || [],
          cfg.baseModelRules || []
        );
        const cat = args.category ? String(args.category).toLowerCase() : '';
        const q = args.query ? String(args.query).toLowerCase() : '';
        const limit = Math.min(300, Math.max(1, Number(args.limit) || 60));
        const filtered = res.items
          .filter((m) => {
            if (cat && m.category.toLowerCase() !== cat) return false;
            if (q && !`${m.name} ${m.relativePath}`.toLowerCase().includes(q)) return false;
            return true;
          })
          .slice(0, limit)
          .map((m) => ({
            name: m.name,
            relativePath: m.relativePath,
            category: m.category,
            sizeMB: Number((m.sizeBytes / (1024 * 1024)).toFixed(1))
          }));
        return {
          totalFiles: res.totalFiles,
          categoryCounts: res.categoryCounts,
          items: filtered
        };
      }

      case 'list_gallery': {
        if (args.readMetaPath) {
          return readGalleryMetadata(String(args.readMetaPath));
        }
        const limit = Math.min(200, Math.max(1, Number(args.limit) || 30));
        const res = scanGallery(cfg.outputDir, String(args.subfolder || ''), limit);
        return res;
      }

      case 'ui_push_state': {
        let positivePrompt = typeof args.positivePrompt === 'string' ? args.positivePrompt : undefined;
        if (!positivePrompt && typeof args.templateId === 'string' && args.templateId.trim()) {
          const tpl = this.resolveTemplateText(args.templateId);
          if (tpl) positivePrompt = tpl.tags;
        }

        let recipe: LoraRecipe | undefined;
        if (typeof args.recipeId === 'string' && args.recipeId.trim()) {
          const rq = args.recipeId.trim().toLowerCase();
          recipe = this.getAllRecipes().find(
            (r) => r.id.toLowerCase() === rq || r.name.toLowerCase() === rq
          );
        } else if (Array.isArray(args.loras) && args.loras.length > 0) {
          const catalogEntries = this.getFlattenedLoraCatalog();
          const scannedModels = scanModels(
            cfg.comfyUiDir,
            cfg.sharedModelsDir,
            cfg.extraModelDirs || [],
            cfg.baseModelRules || []
          );
          const localLoraFiles = scannedModels.items
            .filter((m) => m.category === 'loras')
            .map((m) => m.relativePath);
          recipe = {
            id: `mcp_ui_${Date.now()}`,
            name: 'Agent 推送方案',
            targetFamily: 'krea2',
            description: '由 Agent MCP 推送到界面',
            items: args.loras
              .filter((x: any) => x && typeof x.lora === 'string' && x.on !== false)
              .map((x: any, idx: number) => {
                const resolved = this.resolveLoraName(x.lora, [], catalogEntries, localLoraFiles);
                return {
                  index: idx + 1,
                  lora: resolved.lora,
                  strength: typeof x.strength === 'number' ? x.strength : 0.8
                };
              })
          };
        }

        let k2EditorialCmd: McpK2EditorialInput | undefined;
        if (args.k2Editorial && typeof args.k2Editorial === 'object') {
          const ke = args.k2Editorial as Record<string, unknown>;
          const motifId = String(ke.motifId || '').trim();
          const rawCharId = String(ke.charId || 'miku').trim() || 'miku';
          const customCharacter = ke.customCharacter ? String(ke.customCharacter).trim() : '';
          const aspect = String(ke.aspect || '3:4').trim() || '3:4';
          const costume = String(ke.costume || 'auto').trim() || 'auto';
          const item = String(ke.item || '').trim();
          const noText = Boolean(ke.noText);
          let builtPrompt = '';
          if (motifId) {
            const st = mgr.getStatus();
            const port = st.state === 'running' || st.state === 'attached' ? st.port : 0;
            const built = await buildK2Prompt(cfg, port, {
              charId: rawCharId,
              customCharacter: customCharacter || undefined,
              motifId,
              aspect,
              costume,
              item,
              noText
            });
            if (built.ok && built.text) {
              builtPrompt = built.text;
            }
          }
          k2EditorialCmd = {
            charId: rawCharId,
            customCharacter: customCharacter || undefined,
            motifId: motifId || undefined,
            aspect,
            costume,
            item: item || undefined,
            noText,
            builtPrompt: builtPrompt || undefined
          };
        }

        const cmd: McpUiCommand = {
          tab: args.tab,
          layoutSize: args.layoutSize,
          presetId: args.presetId,
          workflowPath: args.workflowPath,
          positivePrompt,
          negativePrompt: args.negativePrompt,
          promptMode: args.promptMode,
          recipe,
          k2Editorial: k2EditorialCmd,
          notice: args.notice
        };
        this.hooks.sendUiCommand(cmd);
        return { ok: true, pushed: cmd };
      }

      case 'list_loras_and_recipes': {
        const fam = args.family ? String(args.family).toLowerCase() : '';
        const cat = args.category ? String(args.category).toLowerCase() : '';
        const q = args.query ? String(args.query).toLowerCase() : '';
        const limit = Math.min(300, Math.max(1, Number(args.limit) || 100));

        const catalog = this.getFlattenedLoraCatalog()
          .filter((e) => {
            if (fam && !e.catalogId.toLowerCase().includes(fam)) return false;
            if (cat && !e.category.toLowerCase().includes(cat)) return false;
            if (q && !`${e.index} ${e.lora} ${e.category} ${e.styleNote} ${e.triggerWords || ''}`.toLowerCase().includes(q)) {
              return false;
            }
            return true;
          })
          .slice(0, limit);

        const recipes = this.getAllRecipes()
          .filter((r) => {
            if (fam && r.targetFamily.toLowerCase() !== fam) return false;
            if (q && !`${r.id} ${r.name} ${r.description} ${r.samplePrompt || ''}`.toLowerCase().includes(q)) {
              return false;
            }
            return true;
          })
          .slice(0, limit);

        let localLoraFiles: string[] | undefined;
        if (args.includeLocalFiles) {
          const scanned = scanModels(
            cfg.comfyUiDir,
            cfg.sharedModelsDir,
            cfg.extraModelDirs || [],
            cfg.baseModelRules || []
          );
          localLoraFiles = scanned.items
            .filter((m) => m.category === 'loras')
            .filter((m) => !q || `${m.name} ${m.relativePath}`.toLowerCase().includes(q))
            .slice(0, limit)
            .map((m) => m.relativePath);
        }

        return {
          catalogCount: catalog.length,
          catalog,
          recipeCount: recipes.length,
          recipes,
          ...(localLoraFiles ? { localLoraFiles } : {})
        };
      }

      case 'save_lora_recipe': {
        const name = String(args.name || '').trim();
        if (!name) {
          throw new Error('Recipe name is required');
        }
        const itemsRaw = Array.isArray(args.items) ? args.items : [];
        if (itemsRaw.length === 0) {
          throw new Error('At least one LoRA item is required');
        }
        const targetFamily =
          args.targetFamily === 'moss' || args.targetFamily === 'generic'
            ? args.targetFamily
            : 'krea2';
        const saved = saveCustomRecipe({
          id: `custom_mcp_${Date.now()}`,
          name,
          targetFamily,
          description: String(args.description || 'Agent MCP 调试沉淀配方'),
          baseModel: args.baseModel ? String(args.baseModel) : undefined,
          samplePrompt: args.samplePrompt ? String(args.samplePrompt) : undefined,
          createdAt: Date.now(),
          items: itemsRaw.map((it: any, idx: number) => ({
            index: typeof it.index === 'number' ? it.index : idx + 1,
            lora: String(it.lora || '').trim(),
            strength: typeof it.strength === 'number' ? it.strength : 0.8
          }))
        });
        return { ok: true, recipe: saved };
      }

      case 'get_generation_status': {
        const st = mgr.getStatus();
        if (st.state !== 'running' && st.state !== 'attached') {
          throw new Error('ComfyUI is not running. Call comfy_control(action="start" or "attach") first.');
        }
        const promptId = typeof args.promptId === 'string' && args.promptId.trim() ? args.promptId.trim() : undefined;
        const info = await this.inspectComfyQueueAndHistory(st.port, cfg.outputDir, promptId);
        return {
          promptId: promptId || null,
          ...info
        };
      }

      case 'k2_search_editorial': {
        const kind = String(args.kind || 'catalog');
        const q = String(args.query || '').trim().toLowerCase();
        const limit = Math.min(120, Math.max(1, Number(args.limit) || 40));

        if (kind === 'characters') {
          return queryK2Chars(cfg, {
            q: args.query ? String(args.query) : undefined,
            work: args.work ? String(args.work) : undefined,
            offset: 0,
            limit
          });
        }
        if (kind === 'outfits') {
          const charId = String(args.charId || '').trim();
          if (!charId) throw new Error('charId is required when kind="outfits"');
          return {
            charId,
            outfits: getK2CharOutfits(cfg, charId)
          };
        }

        const cat = getK2Catalog(cfg);
        if (!cat.installed) {
          return {
            installed: false,
            error: 'Comfyui-K2-Editorial plugin is not installed'
          };
        }
        if (kind === 'motifs') {
          const branch = String(args.branch || '').trim().toLowerCase();
          const filtered = cat.motifs.filter((m) => {
            if (branch && m.branch.toLowerCase() !== branch) return false;
            if (q && !`${m.id} ${m.title} ${m.zh} ${m.tags.join(' ')}`.toLowerCase().includes(q)) {
              return false;
            }
            return true;
          });
          return {
            totalMatched: filtered.length,
            branches: cat.branches,
            aspects: cat.aspects,
            motifs: filtered.slice(0, limit).map(({ thumb: _thumb, ...rest }) => rest)
          };
        }

        return {
          installed: true,
          version: cat.version,
          totalMotifs: cat.totalMotifs,
          totalChars: cat.totalChars,
          branches: cat.branches,
          aspects: cat.aspects,
          costumeTemplates: cat.costumeTemplates,
          works: cat.works.slice(0, limit)
        };
      }

      case 'k2_build_prompt': {
        const motifId = String(args.motifId || '').trim();
        if (!motifId) throw new Error('motifId is required');
        const charId = String(args.charId || 'miku').trim() || 'miku';
        const customCharacter = args.customCharacter ? String(args.customCharacter).trim() : undefined;
        const aspect = String(args.aspect || '3:4').trim() || '3:4';
        const costume = String(args.costume || 'auto').trim() || 'auto';
        const item = String(args.item || '').trim();
        const noText = Boolean(args.noText);

        const st = mgr.getStatus();
        const port = st.state === 'running' || st.state === 'attached' ? st.port : 0;
        const built = await buildK2Prompt(cfg, port, {
          charId,
          customCharacter,
          motifId,
          aspect,
          costume,
          item,
          noText
        });
        if (!built.ok || !built.text) {
          throw new Error(built.error || 'Failed to build K2 prompt');
        }
        if (args.applyToUi) {
          this.hooks.sendUiCommand({
            tab: 'create',
            presetId: args.presetId ? String(args.presetId) : undefined,
            k2Editorial: {
              charId,
              customCharacter,
              motifId,
              aspect,
              costume,
              item: item || undefined,
              noText,
              builtPrompt: built.text
            },
            notice: `已将 K2 出题 (${charId} × ${motifId}) 推送到工作台`
          });
        }
        return built;
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  }
}
