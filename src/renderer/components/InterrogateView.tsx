import React, { useEffect, useState } from 'react';
import {
  Copy,
  Image as ImageIcon,
  Palette,
  RefreshCw,
  ScanEye,
  Sparkles,
  Trash2,
  UserCheck,
  Wand2
} from 'lucide-react';
import {
  loadInterrogateDraft,
  saveInterrogateDraft
} from '../../core/draftStore';
import type {
  ComfyStatus,
  GalleryMetadata,
  FullRecreatePatch,
  InterrogateMode,
  InterrogateResult,
  LocalInterrogatorBackend
} from '../../shared/types';
import { SectionLabel, toMediaUrl } from './ui';

function hasParams(m: GalleryMetadata) {
  return !!(m.unet || m.clip || m.vae || m.loras?.length || m.positivePrompts.length ||
    m.negativePrompt || m.seed != null || m.steps != null || m.cfg != null || m.sampler || m.scheduler);
}

function searchModel(name: string) {
  const term = name.split(/[\\/]/).pop()!.replace(/\.(safetensors|gguf|ckpt|pt)$/i, '');
  void window.workbench.openExternal('https://civitai.com/search/models?query=' + encodeURIComponent(term));
}

interface Props {
  active: boolean;
  onFullRecreateToStudio: (patch: FullRecreatePatch) => void;
  comfyStatus: ComfyStatus;
  incomingImagePath?: string | null;
  onClearIncomingImagePath?: () => void;
  onApplyPromptToStudio: (patch: {
    mode: 'replace' | 'append' | 'style';
    positive: string;
    negative?: string;
  }) => void;
  onNotify: (msg: string) => void;
}

export const InterrogateView: React.FC<Props> = ({
  active, onFullRecreateToStudio,
  comfyStatus,
  incomingImagePath,
  onClearIncomingImagePath,
  onApplyPromptToStudio,
  onNotify
}) => {
  const request = React.useRef(0);
  const [auto, setAuto] = useState(() => localStorage.getItem('interrogate.auto') === '1');
  const [waiting, setWaiting] = useState(false);
  const [initialDraft] = useState(() => loadInterrogateDraft());
  const [imagePath, setImagePath] = useState(initialDraft?.imagePath || '');
  const [pngMeta, setPngMeta] = useState<GalleryMetadata | null>(null);
  const [mode, setMode] = useState<InterrogateMode>(initialDraft?.mode || 'full');
  const [backends, setBackends] = useState<LocalInterrogatorBackend[]>([]);
  const [visionConfigured, setVisionConfigured] = useState(false);
  const [selectedBackendId, setSelectedBackendId] = useState(initialDraft?.selectedBackendId || '');
  const [selectedModel, setSelectedModel] = useState(initialDraft?.selectedModel || '');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<InterrogateResult | null>(initialDraft?.result || null);
  const [errorMsg, setErrorMsg] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  const refreshBackends = async () => {
    const info = await window.workbench.detectInterrogators();
    setBackends(info.backends);
    setVisionConfigured(info.visionConfigured);
    if (info.backends.length > 0) {
      setSelectedBackendId((prev) =>
        info.backends.some((b) => b.id === prev) || (prev === 'vision_api' && info.visionConfigured)
          ? prev
          : info.backends[0].id
      );
      setSelectedModel(info.backends[0].defaultModel || '');
    } else if (info.visionConfigured) {
      setSelectedBackendId('vision_api');
    }
  };

  useEffect(() => {
    void refreshBackends();
  }, [comfyStatus.state]);

  useEffect(() => {
    if (initialDraft?.imagePath) {
      void window.workbench
        .readGalleryMeta(initialDraft.imagePath)
        .then((meta) => {
          if (!request.current) setPngMeta(hasParams(meta) ? meta : null);
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!incomingImagePath) return;
    void loadImageFile(incomingImagePath);
    onClearIncomingImagePath?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingImagePath]);

  useEffect(() => {
    saveInterrogateDraft({
      imagePath,
      mode,
      selectedBackendId,
      selectedModel,
      result
    });
  }, [imagePath, mode, selectedBackendId, selectedModel, result]);

  const activeBackend = backends.find((b) => b.id === selectedBackendId);

  const loadImageFile = async (filePath: string) => {
    const id = ++request.current;
    setPngMeta(null);
    setWaiting(false);
    setImagePath(filePath);
    setResult(null);
    setErrorMsg('');
    try {
      const meta = await window.workbench.readGalleryMeta(filePath);
      if (id !== request.current) return;
      if (hasParams(meta)) setPngMeta(meta);
      else setWaiting(auto);
    } catch {
      if (id !== request.current) return;
      setErrorMsg("图片元数据读取失败");
    }
    onNotify(`已载入图片: ${filePath.split(/[\\/]/).pop()}`);
  };

  const handlePickImage = async () => {
    const picked = await window.workbench.pickImageFile();
    if (!picked) return;
    await loadImageFile(picked.filePath);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    const file = e.dataTransfer.files?.[0];
    if (!file) {
      setIsDragOver(false);
      return;
    }
    const p = window.workbench.getPathForFile(file);
    if (p && p.toLowerCase().endsWith('.json')) {
      setIsDragOver(false);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (p && /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(p)) {
      await loadImageFile(p);
    } else {
      onNotify(
        p
          ? '请拖入 PNG / JPG / WebP / GIF / BMP 格式的图片'
          : '未能读取拖拽文件路径，请从本地文件夹直接拖入图片'
      );
    }
  };

  const handleRun = async () => {
    if (!imagePath) {
      onNotify('请先拖入或选择一张图片');
      return;
    }
    const id = request.current;
    setWaiting(false);
    setRunning(true);
    setErrorMsg('');
    try {
      const res = await window.workbench.runInterrogate({
        imagePath,
        backendId: selectedBackendId || 'vision_api',
        mode,
        modelName: selectedModel || undefined
      });
      if (id !== request.current) return;
      setResult(res);
      onNotify(`反推完成 (${res.elapsedSec ?? 0}s)`);
    } catch (err) {
      if (id !== request.current) return;
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (active && auto && waiting && !running && (activeBackend || (visionConfigured && selectedBackendId === 'vision_api'))) {
      void handleRun();
    }
  }, [active, auto, waiting, running, activeBackend, visionConfigured, selectedBackendId]);

  useEffect(() => {
    if (!active) return;
    const paste = async (e: ClipboardEvent) => {
      if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('input,textarea'))) return;
      const file = Array.from(e.clipboardData?.files || []).find(f => f.type.startsWith('image/'));
      if (!file) return;
      e.preventDefault();
      try {
        if (file.size > 32 * 1024 * 1024) throw new Error('粘贴图片上限为 32 MiB');
        const data = new Uint8Array(await file.arrayBuffer());
        const parts: string[] = [];
        for (let i = 0; i < data.length; i += 24576) {
          parts.push(btoa(String.fromCharCode(...data.subarray(i, i + 24576))));
        }
        const { filePath } = await window.workbench.saveTempInterrogateImage({
          bytesBase64: parts.join(''), ext: file.type.split('/')[1], filename: file.name
        });
        await loadImageFile(filePath);
      } catch (err) { onNotify(String(err)); }
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [active, auto]);

  const positive = pngMeta?.positivePrompts.join('\n') || '';
  const bases = [pngMeta?.unet, ...(pngMeta?.extraBaseModels || [])].filter((v): v is string => !!v);
  const models = [...bases, pngMeta?.clip, pngMeta?.vae,
    ...(pngMeta?.loras || []).map(l => l.lora + ' ×' + l.strength)].filter(Boolean).join('\n');
  const copy = (value: string) => navigator.clipboard.writeText(value).then(() => onNotify('已复制')).catch(() => onNotify('复制失败'));
  const styleText = [
    result?.styleTags.join(', '),
    result?.styleDescription
  ]
    .filter(Boolean)
    .join('\n');

  const subjectText = [
    result?.subjectTags.join(', '),
    result?.subjectDescription
  ]
    .filter(Boolean)
    .join('\n');

  const combinedTags = [
    ...(result?.styleTags || []),
    ...(result?.subjectTags || [])
  ].join(', ');

  return (
    <div
      className="interrogate-layout"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={(e) => void handleDrop(e)}
    >
      <div className="pane" style={{ width: 420, flexShrink: 0 }}>
        <div className="pane-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <ScanEye size={15} color="#8b5cf6" />
            图生词与画风反向解析
          </span>
          <button className="btn btn-sm" onClick={() => void refreshBackends()}>
            <RefreshCw size={11} /> 探测节点
          </button>
        </div>

        <div className="pane-scroll">
          <div
            className={`interrogate-dropzone ${isDragOver ? 'is-drag-over' : ''}`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={(e) => void handleDrop(e)}
            onClick={() => void handlePickImage()}
          >
            {imagePath ? (
              <img src={toMediaUrl(imagePath)} alt="target" />
            ) : (
              <div className="empty-state">
                <ImageIcon size={34} color="#8b5cf6" />
                <div>点击、拖拽或 Ctrl+V 粘贴图片</div>
                <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                  支持 PNG / JPG / WebP · 若含原图参数会自动秒提
                </div>
              </div>
            )}
          </div>

          <label className="craft-row"><input type="checkbox" checked={auto} onChange={e => {
            setAuto(e.target.checked);
            setWaiting(false);
            localStorage.setItem('interrogate.auto', e.target.checked ? '1' : '0');
          }}/>没有元数据时自动用视觉模型反推</label>
          <SectionLabel title="反推模式" />
          <div className="mode-tabs" style={{ width: '100%' }}>
            <button
              type="button"
              className={`mode-tab ${mode === 'style' ? 'active' : ''}`}
              onClick={() => setMode('style')}
            >
              <Palette size={12} /> 只扒画风
            </button>
            <button
              type="button"
              className={`mode-tab ${mode === 'full' ? 'active' : ''}`}
              onClick={() => setMode('full')}
            >
              <Sparkles size={12} /> 完整双轨
            </button>
            <button
              type="button"
              className={`mode-tab ${mode === 'character' ? 'active' : ''}`}
              onClick={() => setMode('character')}
            >
              <UserCheck size={12} /> 角色穿搭
            </button>
          </div>

          <SectionLabel title="本机反推引擎" />
          <div className="card" style={{ gap: 8 }}>
            <div className="field">
              <label>后端节点</label>
              <select
                className="select"
                value={selectedBackendId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedBackendId(id);
                  const found = backends.find((b) => b.id === id);
                  setSelectedModel(found?.defaultModel || '');
                }}
              >
                {backends.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
                {visionConfigured && <option value="vision_api">Vision API (已配置)</option>}
                {backends.length === 0 && !visionConfigured && (
                  <option value="">未检测到运行中的反推节点</option>
                )}
              </select>
            </div>

            {activeBackend?.models && activeBackend.models.length > 0 && (
              <div className="field">
                <label>反推模型</label>
                <select
                  className="select"
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                >
                  {activeBackend.models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', padding: '10px 14px' }}
              disabled={running || (!backends.length && !visionConfigured)}
              onClick={() => void handleRun()}
            >
              <Wand2 size={14} />
              {running ? '正在本地解析中...' : '开始反向解析'}
            </button>

            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                const res = await window.workbench.freeVram();
                onNotify(res.ok ? '已清理反推模型显存' : '未连接 ComfyUI');
              }}
            >
              <Trash2 size={12} /> 清理反推显存 (/free)
            </button>

            {errorMsg && (
              <div style={{ fontSize: 11.5, color: 'var(--accent-rose)' }}>{errorMsg}</div>
            )}
          </div>
        </div>
      </div>

      <div className="pane" style={{ flex: 1 }}>
        <div className="pane-header">
          <span>双轨解析结果（画风技法 × 主体内容）</span>
          {result && (
            <span className="pill pill-emerald">
              {result.backendLabel} · {result.elapsedSec ?? 0}s
            </span>
          )}
        </div>

        <div className="pane-scroll">
          {pngMeta && (
            <div className="card meta-details">
              <div className="craft-row"><strong>生成参数来源 · 从图片元数据里挖出来的底模与 LoRA</strong>
                <span className="pill pill-violet">{pngMeta.sourceEngine}</span>
              </div>
              {bases.map(name => <div className="craft-row" key={name}>
                <span className="pill pill-cyan">底模 · {name}</span>
                <button className="btn btn-sm" onClick={() => searchModel(name)}>按名字搜 Civitai</button>
              </div>)}
              {pngMeta.modelHash && <button className="btn btn-sm" onClick={() => searchModel(pngMeta.modelHash!)}>按 hash 搜索 · {pngMeta.modelHash}</button>}
              <div className="craft-row">
                {pngMeta.clip && <span className="pill pill-violet">CLIP · {pngMeta.clip}</span>}
                {pngMeta.vae && <span className="pill pill-violet">VAE · {pngMeta.vae}</span>}
                {pngMeta.loras?.map((l,i) => <button className="btn btn-sm" key={i} onClick={() => searchModel(l.lora)}>
                  <span className="pill pill-emerald">{l.lora} ×{l.strength}</span> 搜 Civitai
                </button>)}
              </div>
              <div>{Object.entries({ Seed: pngMeta.seed, Steps: pngMeta.steps, CFG: pngMeta.cfg,
                Sampler: pngMeta.sampler, Scheduler: pngMeta.scheduler }).filter(([,v]) => v != null)
                .map(([k,v]) => k + ' ' + v).concat(pngMeta.imageWidth ? [pngMeta.imageWidth + '×' + pngMeta.imageHeight] : []).join(' · ')}</div>
              {positive && <div style={{ whiteSpace: 'pre-wrap' }}>{positive}</div>}
              {pngMeta.negativePrompt && <div style={{ whiteSpace: 'pre-wrap' }}>负向词 · {pngMeta.negativePrompt}</div>}
              <div className="craft-row">
                <button className="btn btn-sm" onClick={() => void copy(pngMeta.rawParameters || [positive, pngMeta.negativePrompt && 'Negative prompt: ' + pngMeta.negativePrompt].filter(Boolean).join('\n') || JSON.stringify(pngMeta.promptJson || pngMeta.workflowJson || pngMeta))}>复制原文</button>
                <button className="btn btn-sm" disabled={!models} onClick={() => void copy(models)}>复制底模/LoRA</button>
                <button className="btn btn-sm" disabled={!positive && !pngMeta.negativePrompt} onClick={() => onApplyPromptToStudio({ mode: 'replace', positive, negative: pngMeta.negativePrompt })}>填入提示词</button>
                <button className="btn btn-primary" onClick={() => onFullRecreateToStudio({
                  label: pngMeta.filename, positivePrompt: positive.replace(/<lora:[^>]+>/gi, '').trim(),
                  negativePrompt: pngMeta.negativePrompt, unet: pngMeta.unet, clip: pngMeta.clip,
                  vae: pngMeta.vae, seed: pngMeta.seed, steps: pngMeta.steps, cfg: pngMeta.cfg,
                  sampler: pngMeta.sampler, scheduler: pngMeta.scheduler, loras: pngMeta.loras,
                  width: pngMeta.imageWidth, height: pngMeta.imageHeight
                })}>一键全套复刻进创作页</button>
              </div>
            </div>
          )}

          {!result ? pngMeta ? null : (
            <div className="empty-state">
              <Sparkles size={34} color="#ec4899" />
              <div>选择图片后点击「开始反向解析」</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>
                本机推荐优先使用 Qwen-VL GGUF 或 PixAI Tagger Plus，自动拆分画风词与主体词
              </div>
            </div>
          ) : (
            <>
              <div className="card">
                <div className="card-title">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Palette size={14} color="#ec4899" />
                    画风与技法解析
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        void navigator.clipboard.writeText(result.styleTags.join(', ') || styleText);
                        onNotify('已复制画风词');
                      }}
                    >
                      <Copy size={11} /> 复制画风
                    </button>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        onApplyPromptToStudio({
                          mode: 'style',
                          positive: result.styleTags.join(', ') || result.styleDescription || ''
                        })
                      }
                    >
                      仅套用画风到创作
                    </button>
                  </div>
                </div>

                {result.styleTags.length > 0 && (
                  <div className="assist-tag-grid">
                    {result.styleTags.map((t) => (
                      <span key={t} className="pill pill-violet">
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                {result.styleDescription && (
                  <div style={{ fontSize: 12.5, lineHeight: 1.6 }}>{result.styleDescription}</div>
                )}
              </div>

              <div className="card">
                <div className="card-title">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <UserCheck size={14} color="#8b5cf6" />
                    主体、服装与场景内容
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        void navigator.clipboard.writeText(combinedTags || result.rawText);
                        onNotify('已复制完整结果');
                      }}
                    >
                      <Copy size={11} /> 复制全部
                    </button>
                    <button
                      className="btn btn-sm"
                      onClick={() =>
                        onApplyPromptToStudio({
                          mode: 'append',
                          positive: combinedTags || subjectText || result.rawText
                        })
                      }
                    >
                      追加到当前提示词
                    </button>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        onApplyPromptToStudio({
                          mode: 'replace',
                          positive: combinedTags || subjectText || result.rawText
                        })
                      }
                    >
                      全部填入创作
                    </button>
                  </div>
                </div>

                {result.subjectTags.length > 0 && (
                  <div className="assist-tag-grid">
                    {result.subjectTags.map((t) => (
                      <span key={t} className="pill pill-cyan">
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                {result.subjectDescription && (
                  <div style={{ fontSize: 12.5, lineHeight: 1.6 }}>{result.subjectDescription}</div>
                )}
                {!result.styleTags.length &&
                  !result.subjectTags.length &&
                  !result.styleDescription &&
                  !result.subjectDescription && (
                    <div style={{ fontSize: 12, whiteSpace: 'pre-wrap' }}>{result.rawText}</div>
                  )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
