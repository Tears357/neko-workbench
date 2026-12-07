export const K2_CHALK_LORA_QUARK_URL = 'https://pan.quark.cn/s/b9ee83109250';

export interface ModelDownloadLinks {
  filename: string;
  query: string;
  directUrl?: string;
  directLabel?: string;
  isQuark?: boolean;
  hfMirrorSearch: string;
  hfSearch: string;
  modelScopeSearch: string;
  civitaiGreenSearch: string;
  civitaiSearch: string;
  githubSearch: string;
}

export interface OnlineModelMatch {
  repoId: string;
  url: string;
  mirrorUrl: string;
  downloads?: number;
}

const KNOWN_OPEN_MODELS: Array<{
  pattern: RegExp;
  label: string;
  url: string;
}> = [
  {
    pattern:
      /^(?:wlop_c1-st4000|light_c1-st2000|Krea2Rella_c1-st8000|KREA_MIDJ_1|z3zz4-k2-4_c1-st5000|si_\(wooupp\)_000001000)(?:\.(?:safetensors|ckpt|pt|pth|bin))?$/i,
    label: '白垩光内置画风 LoRA 合集（夸克网盘）',
    url: K2_CHALK_LORA_QUARK_URL
  },
  {
    pattern: /^ae\.safetensors$/i,
    label: 'FLUX / Krea2 VAE (ae.safetensors)',
    url: 'https://hf-mirror.com/black-forest-labs/FLUX.1-dev/resolve/main/ae.safetensors'
  },
  {
    pattern: /^t5xxl_fp8_e4m3fn/i,
    label: 'T5-XXL FP8 Text Encoder',
    url: 'https://hf-mirror.com/comfyanonymous/flux_text_encoders/resolve/main/t5xxl_fp8_e4m3fn.safetensors'
  },
  {
    pattern: /^clip_l\.safetensors$/i,
    label: 'CLIP-L Text Encoder',
    url: 'https://hf-mirror.com/comfyanonymous/flux_text_encoders/resolve/main/clip_l.safetensors'
  },
  {
    pattern: /^qwen_2\.5_vl_7b_fp8_scaled/i,
    label: 'Qwen2.5-VL 7B FP8 Scaled',
    url: 'https://hf-mirror.com/Comfy-Org/Qwen-Image_ComfyUI/tree/main/split_files/text_encoders'
  },
  {
    pattern: /^umt5_xxl_fp8_e4m3fn_scaled/i,
    label: 'UMT5-XXL FP8 Scaled',
    url: 'https://hf-mirror.com/Comfy-Org/Wan_2.1_ComfyUI_repackaged/tree/main/split_files/text_encoders'
  },
  {
    pattern: /^wan_2\.1_vae/i,
    label: 'Wan 2.1 VAE',
    url: 'https://hf-mirror.com/Comfy-Org/Wan_2.1_ComfyUI_repackaged/tree/main/split_files/vae'
  },
  {
    pattern: /^RealESRGAN_x4plus/i,
    label: 'RealESRGAN x4plus',
    url: 'https://hf-mirror.com/uwg/upscaler/tree/main/ESRGAN'
  },
  {
    pattern: /^4x-UltraSharp/i,
    label: '4x-UltraSharp Upscaler',
    url: 'https://hf-mirror.com/lokCX/4x-Ultrasharp/tree/main'
  }
];

function cleanModelQuery(filename: string): string {
  const base = filename.split(/[\\/]/).pop() || filename;
  return base
    .replace(/\.(safetensors|ckpt|pt|pth|bin|gguf|onnx)$/i, '')
    .replace(/[_-]+(fp8|fp16|bf16|int8|e4m3fn|e5m2|scaled|q4_k_m|q5_k_m|q8_0)$/gi, '')
    .trim();
}

export function buildModelSearchLinks(filename: string): ModelDownloadLinks {
  const base = filename.split(/[\\/]/).pop() || filename;
  const query = cleanModelQuery(base) || base;
  const encoded = encodeURIComponent(query);
  const known = KNOWN_OPEN_MODELS.find((m) => m.pattern.test(base));

  return {
    filename: base,
    query,
    directUrl: known?.url,
    directLabel: known?.label,
    isQuark: Boolean(known?.url?.includes('pan.quark.cn')),
    hfMirrorSearch: `https://hf-mirror.com/models?search=${encoded}`,
    hfSearch: `https://huggingface.co/models?search=${encoded}`,
    modelScopeSearch: `https://modelscope.cn/models?name=${encoded}`,
    civitaiGreenSearch: `https://civitai.green/search/models?query=${encoded}`,
    civitaiSearch: `https://civitai.com/search/models?query=${encoded}`,
    githubSearch: `https://github.com/search?q=${encoded}&type=repositories`
  };
}

export async function queryOnlineModelLinks(filename: string): Promise<OnlineModelMatch[]> {
  const query = cleanModelQuery(filename) || filename;
  const encoded = encodeURIComponent(query);
  const endpoints = [
    `https://hf-mirror.com/api/models?search=${encoded}&sort=downloads&direction=-1&limit=3`,
    `https://huggingface.co/api/models?search=${encoded}&sort=downloads&direction=-1&limit=3`
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5000)
      });
      if (!res.ok) continue;
      const rows = (await res.json()) as Array<{ id?: string; downloads?: number }>;
      if (!Array.isArray(rows) || rows.length === 0) continue;
      return rows
        .filter((r) => Boolean(r?.id))
        .slice(0, 3)
        .map((r) => {
          const repoId = String(r.id);
          return {
            repoId,
            url: `https://huggingface.co/${repoId}`,
            mirrorUrl: `https://hf-mirror.com/${repoId}`,
            downloads: typeof r.downloads === 'number' ? r.downloads : undefined
          };
        });
    } catch {
      // try next mirror
    }
  }

  return [];
}
