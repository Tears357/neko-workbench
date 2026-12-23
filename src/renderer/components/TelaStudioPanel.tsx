import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Film,
  FolderOpen,
  ImagePlus,
  Play,
  Repeat,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Zap
} from 'lucide-react';
import type { ComfyConfig, TelaConfig, TelaRequest } from '../../shared/types';
import { PrivacyMedia } from './PrivacyMedia';
import { playCompletionSound, toMediaUrl } from './ui';

type Source = { mode: 'fl2va' | 'ref2va'; path: string };
type MountProps = { config: ComfyConfig; saved: (c: ComfyConfig) => void };
const api = window.workbench;
const fields = {
  mountRoot: '挂载根目录',
  exePath: 'tela.exe',
  ffmpegDir: 'FFmpeg 工具目录（空值使用 PATH）',
  modelsDir: '模型目录',
  spillDir: 'SSD 缓存目录',
  outputDir: '视频输出目录',
  checkpointPath: 'FL2VA 底模',
  refCheckpointPath: 'Ref2VA 底模',
  textEncoderPath: '文本编码器',
  dwdAdapterPath: 'DWD 适配器',
  turboLoraPath: 'Turbo LoRA'
};

export function TelaMount({ config, saved, settings = false }: MountProps & { settings?: boolean }) {
  const [draft, setDraft] = useState(config.tela);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  useEffect(() => setDraft(config.tela), [config.tela]);
  async function save(tela?: TelaConfig) {
    const next = await api.saveConfig({ ...await api.getConfig(), tela });
    saved(next);
    setMessage('已保存 Tela 设置');
  }
  async function action(fn: () => Promise<void>) {
    setLoading(true);
    setMessage('处理中…');
    try { await fn(); } catch (e) { setMessage(String(e)); }
    finally { setLoading(false); }
  }
  function mount(kind: Parameters<typeof api.telaInstall>[0]) {
    void action(async () => {
      if (kind === 'online') setMessage('按驱动推荐 ' + await api.telaBuild() + '，正在准备 Release 下载与 SHA256 校验');
      const layout = await api.telaInstall(kind);
      if (layout && draft) await save({ ...draft, ...layout });
      else setMessage('');
    });
  }
  return <section className="card tela-stack" style={settings ? undefined : { padding: 18 }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
      <strong style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <Zap size={16} color="#7c3aed" /> Tela · 外部可选挂载
      </strong>
      <span className="pill pill-slate">BSL-1.1 / MiniMax-H3</span>
    </div>
    <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
      工作台不附带引擎或权重。Tela 遵循 BSL-1.1，pi-H3 / MiniMax-H3 遵循 MiniMax-H3 Community License。请仅挂载可信来源。
    </span>
    <div className="tela-row">
      {(['directory', 'exe', 'zip', 'online'] as const).map((kind, i) =>
        <button className={i === 0 ? 'btn btn-primary btn-sm' : 'btn btn-sm'} key={kind} disabled={loading} onClick={() => mount(kind)}>
          {['一键选择挂载目录', '指认 tela.exe', '导入本地 ZIP', '从 GitHub Release 下载'][i]}
        </button>)}
    </div>
    {settings && draft && <>
      <details><summary>路径与模型覆盖 · 留空自动匹配模型</summary>
        {Object.entries(fields).map(([key, label]) => <label className="tela-field" key={key}>
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{label}</span>
          <input className="input" value={String(draft[key as keyof TelaConfig] || '')}
            onChange={e => setDraft({ ...draft, [key]: e.target.value })} />
        </label>)}
      </details>
      <div className="tela-row">
        <select className="input" style={{ width: 'auto' }} value={draft.mode}
          onChange={e => setDraft({ ...draft, mode: e.target.value as TelaConfig['mode'] })}>
          <option value="serve">按需服务 · 自动回退</option>
          <option value="render">仅 CLI</option>
        </select>
        <button className="btn btn-sm" disabled={loading} onClick={() => void action(() => save(draft))}>保存 Tela 设置</button>
        <button className="btn btn-sm" disabled={loading || !config.tela?.exePath} onClick={() => void action(async () =>
          setMessage(JSON.stringify((await api.telaStatus()).doctor, null, 2)))}>tela doctor 体检</button>
        <button className="btn btn-sm" disabled={loading} onClick={() => void action(async () => {
          await api.telaFree(); setMessage('Tela 显存已释放或服务未运行');
        })}>释放显存 /free</button>
        {config.tela?.exePath && <button className="btn btn-sm" disabled={loading} onClick={() => void action(async () => {
          await api.telaFree(); await api.telaCancel(); await save(undefined);
        })}>解除挂载</button>}
      </div>
    </>}
    {message && <output>{message}</output>}
  </section>;
}

const MODE_OPTIONS: Array<{ id: TelaRequest['mode']; label: string }> = [
  { id: 't2va', label: '文生视频 (T2VA)' },
  { id: 'fl2va', label: '首帧极速 (路线 B)' },
  { id: 'ref2va', label: '跨比例参考 (路线 A)' },
  { id: 'relay', label: '尾帧接力 (3×5s)' }
];

const PRESET_CARDS: Array<{
  id: 'preview' | 'default' | 'stream' | 'hd';
  title: string;
  desc: string;
}> = [
  { id: 'preview', title: '⚡ 极速预览', desc: '2 步 DWD · 4GB / 18GB · 3s 约 33~37s' },
  { id: 'default', title: '⭐ 8G 默认主力', desc: '4 步 DWD · 4GB / 18GB · 3~5s 稳妥甜点' },
  { id: 'stream', title: '🛡️ 低内存流式', desc: '4 步 DWD · 3GB / 8GB · 16G 内存友好' },
  { id: 'hd', title: '🎬 高清内联超分', desc: '4 步 + RelayVSR x2 · 3GB · 近 1080p' }
];

const align = (n: number) => Math.max(256, Math.ceil(n / 32) * 32);

export function TelaStudioPanel({ config, saved, source, active, locked }: MountProps & {
  source?: Source; active: boolean; locked: boolean;
}) {
  const [mode, setMode] = useState<TelaRequest['mode']>('t2va');
  const [preset, setPreset] = useState<'preview' | 'default' | 'stream' | 'hd' | 'turbo'>('default');
  const [image, setImage] = useState('');
  const [imageDims, setImageDims] = useState<[number, number] | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [size, setSize] = useState<[number, number]>([864, 480]);
  const [durationSec, setDurationSec] = useState(5);
  const [upscale, setUpscale] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [parts, setParts] = useState(['', '', '', '', '']);
  const [status, setStatus] = useState('');
  const [errorText, setErrorText] = useState('');
  const [busy, setBusy] = useState(false);
  const [video, setVideo] = useState('');
  const [videoMeta, setVideoMeta] = useState('');

  useEffect(() => {
    if (source) {
      setMode(source.mode);
      setImage(source.path);
      setImageDims(null);
    }
  }, [source]);
  useEffect(() => api.onTelaProgress((msg) => {
    setStatus(msg);
  }), []);

  if (!config.tela?.exePath) {
    return <div className="tela-mount-wrap"><TelaMount config={config} saved={saved} /></div>;
  }

  const [globalText, subject, shots, speech, sound] = parts;
  const storyboard = shots.split('\n').filter(Boolean);
  const structured = [
    'subject_definitions: <Subject 1> ' + (mode === 'ref2va' ? '<Picture 1> ' : '') + subject,
    'summary: ' + globalText,
    'retention_analysis: <Subject 1> (throughout ' + (storyboard.map((_, i) => '[Shot ' + (i + 1) + ']').join(', ') || '[Shot 1]') + ')',
    'detailed_description: ' + storyboard.map((line, i) => '[Shot ' + (i + 1) + '] ' + line).join('\n') + (speech ? ' “' + speech + '”' : ''),
    'overall_soundscape: ' + sound,
    'non_diegetic_music: N/A'
  ].join('\n\n');

  const aligned: [number, number] = [align(size[0]), align(size[1])];
  const outWidth = upscale ? aligned[0] * 2 : aligned[0];
  const outHeight = upscale ? aligned[1] * 2 : aligned[1];
  const effectiveSec = mode === 'relay' ? 15 : durationSec;
  const progressMatch = status.match(/(\d{1,3})\s*%/);
  const progressPct = progressMatch ? Math.min(100, Math.max(0, Number(progressMatch[1]))) : (busy ? 8 : 0);
  const privacyMasked = locked || (config.privacy?.maskMode ?? 'off') !== 'off';
  const privacyMode = config.privacy?.maskMode || 'veil';
  const needsImage = mode === 'fl2va' || mode === 'ref2va';
  const canGenerate = Boolean(prompt.trim()) && (!needsImage || Boolean(image));
  const refBadgeText = mode === 'ref2va'
    ? '已生效 · 将作为 --ref 跨比例参考图直出目标画幅'
    : mode === 'fl2va'
      ? '已生效 · 将作为 --first-frame 首帧像素输入'
      : '已生效 · 接力第 1 段将从此图启动';

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const p = api.getPathForFile(file);
    if (p && /\.(png|jpe?g|webp|bmp)$/i.test(p)) {
      setImage(p);
      setImageDims(null);
    }
  }

  async function generate(continueFrom?: string) {
    setBusy(true);
    setErrorText('');
    setStatus('准备提交到 Tela 引擎…');
    try {
      const result = await api.telaGenerate({
        mode: continueFrom ? 'fl2va' : mode,
        firstFrame: image || undefined,
        refImage: image || undefined,
        prompt,
        preset,
        width: aligned[0],
        height: aligned[1],
        durationSec: mode === 'relay' && !continueFrom ? 5 : durationSec,
        enableRelayVsr: upscale
      }, continueFrom);
      setVideo(result.videoPath);
      const summary = `${result.width}×${result.height} · ${result.fps} fps · ${result.duration.toFixed(2)} s · 音视频已核验`;
      setVideoMeta(summary);
      setStatus(summary);
      const s = config.completionSound;
      if (s?.enabled !== false) playCompletionSound(s?.tone, s?.volume);
    } catch (e) {
      const msg = String(e).replace(/^Error:\s*/i, '');
      setErrorText(msg);
      setStatus('生成未完成');
    } finally {
      setBusy(false);
    }
  }

  async function freeVram() {
    try {
      await api.telaFree();
      setStatus('Tela 显存已释放（/free）');
    } catch (e) {
      setErrorText(String(e));
    }
  }

  return <div className="tela-workspace">
    {/* 左侧：独立滚动参数区 + 固定底部操作栏 */}
    <section className="card tela-control-pane">
      <div className="pane-header">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Zap size={15} color="#7c3aed" />
          pi-H3 1.5 · 有声视频
        </span>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void freeVram()}>
          释放显存
        </button>
      </div>

      <div className="tela-scroll-body">
        {/* 模式切换 */}
        <div className="tela-section">
          <div className="tela-section-title">生成模式</div>
          <div className="tela-mode-grid">
            {MODE_OPTIONS.map(opt => (
              <button type="button" key={opt.id} className="tela-seg-btn" aria-pressed={mode === opt.id}
                onClick={() => setMode(opt.id)}>
                {opt.id === 'relay' ? <Repeat size={13} /> : opt.id === 't2va' ? <Sparkles size={13} /> : <ImagePlus size={13} />}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 图片参考 / 首帧可视化预览卡片 */}
        {mode !== 't2va' && (
          <div className="tela-section">
            <div className="tela-section-title">
              <span>{mode === 'ref2va' ? '参考图（跨比例重绘构图）' : mode === 'fl2va' ? '首帧图（锁死第 0 帧）' : '接力起始首帧（可选）'}</span>
              {mode === 'ref2va' && <span className="pill pill-cyan">自动 8 步 Ref2VA</span>}
            </div>
            <div
              className={`tela-ref-card ${image ? 'filled' : ''} ${dragOver ? 'dragover' : ''}`}
              onDragOver={e => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
            >
              {image ? (
                <div className="tela-ref-preview-row">
                  <div className="tela-ref-thumb">
                    {privacyMasked ? (
                      <PrivacyMedia
                        src={toMediaUrl(image)}
                        masked={privacyMasked}
                        forceLocked={locked}
                        mode={privacyMode}
                        alt="Tela 参考图"
                      />
                    ) : (
                      <img
                        src={toMediaUrl(image)}
                        alt="Tela 参考图"
                        onLoad={e => {
                          const el = e.currentTarget;
                          if (el.naturalWidth && el.naturalHeight) setImageDims([el.naturalWidth, el.naturalHeight]);
                        }}
                      />
                    )}
                  </div>
                  <div className="tela-ref-meta">
                    <div className="tela-ref-name" title={image}>{image.split(/[\\/]/).pop()}</div>
                    <div className="tela-ref-badge">
                      <CheckCircle2 size={13} />
                      <span>{refBadgeText}</span>
                    </div>
                    {imageDims && (
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                        原图尺寸 {imageDims[0]}×{imageDims[1]} → 目标 {aligned[0]}×{aligned[1]}
                      </div>
                    )}
                    <div className="tela-row" style={{ marginTop: 2 }}>
                      <button type="button" className="btn btn-sm" onClick={async () => {
                        const picked = await api.pickImageFile();
                        if (picked) { setImage(picked.filePath); setImageDims(null); }
                      }}>更换</button>
                      <button type="button" className="btn btn-sm" onClick={() => { setImage(''); setImageDims(null); }}>
                        <Trash2 size={12} /> 清除
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="tela-ref-empty">
                  <ImagePlus size={20} color="#7c3aed" />
                  <span>{mode === 'relay' ? '拖入图片作为第 1 段首帧，或留空直接文生启动' : '点击选择或直接拖入 PNG / JPG / WebP 图片'}</span>
                  <button type="button" className="btn btn-sm" onClick={async () => {
                    const picked = await api.pickImageFile();
                    if (picked) { setImage(picked.filePath); setImageDims(null); }
                  }}>
                    {mode === 'ref2va' ? '选择参考图' : '选择首帧图'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 预设档位卡片 */}
        <div className="tela-section">
          <div className="tela-section-title">
            <span>性能与显存档位</span>
            {mode === 'ref2va' && <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Ref2VA 走 8 步 Turbo</span>}
          </div>
          <div className="tela-preset-grid">
            {PRESET_CARDS.map(card => (
              <button type="button" key={card.id}
                className={`tela-preset-card ${preset === card.id ? 'active' : ''}`}
                onClick={() => {
                  setPreset(card.id);
                  setUpscale(card.id === 'hd');
                }}>
                <strong>{card.title}</strong>
                <span>{card.desc}</span>
              </button>
            ))}
          </div>
          {preset === 'stream' && (
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 5 }}>
              <ShieldCheck size={13} color="#059669" />
              16G 内存友好：建议将 spill 目录与系统虚拟内存放在 NVMe SSD。
            </div>
          )}
          <label className="tela-toggle-card">
            <span>
              <strong>生成内联 RelayVSR x2 高清超分</strong>
              <span style={{ display: 'block', fontSize: 11, color: 'var(--text-secondary)' }}>
                输出 {aligned[0]}×{aligned[1]} → {upscale ? `${aligned[0] * 2}×${aligned[1] * 2}` : '关闭（原始尺寸）'}
              </span>
            </span>
            <input type="checkbox" checked={upscale} onChange={e => setUpscale(e.target.checked)} />
          </label>
          {mode !== 'ref2va' && (
            <label className="tela-toggle-card">
              <span>
                <strong>使用 Turbo 8 步 LoRA（替代 pi-H3 DWD）</strong>
              </span>
              <input type="checkbox" checked={preset === 'turbo'}
                onChange={e => setPreset(e.target.checked ? 'turbo' : 'default')} />
            </label>
          )}
        </div>

        {/* 分辨率与时长 */}
        <div className="tela-section">
          <div className="tela-section-title">
            <span>画面尺寸与时长</span>
            <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>自动 32 倍数对齐</span>
          </div>
          <div className="tela-row">
            {([[864, 480, '16:9'], [480, 832, '9:16'], [1280, 736, '准 720p']] as Array<[number, number, string]>).map(([w, h, tag]) => (
              <button type="button" className="tela-chip" key={tag}
                aria-pressed={size[0] === w && size[1] === h}
                onClick={() => setSize([w, h])}>
                {tag} · {w}×{h}
              </button>
            ))}
          </div>
          <div className="tela-row">
            {size.map((n, i) => (
              <label key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
                <span>{i ? '高' : '宽'}</span>
                <input className="input" type="number" min={256} step={32} value={n || ''}
                  onBlur={() => setSize(aligned)}
                  onChange={e => setSize(i ? [size[0], Number(e.target.value)] : [Number(e.target.value), size[1]])} />
              </label>
            ))}
            {size.some((n, i) => n !== aligned[i]) && (
              <span style={{ fontSize: 11, color: '#d97706' }}>将对齐至 {aligned.join('×')}</span>
            )}
          </div>
          <div className="tela-row">
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>时长</span>
            {[3, 5, 8, 15].map(sec => (
              <button type="button" key={sec} className="tela-chip" disabled={mode === 'relay'}
                aria-pressed={mode !== 'relay' && durationSec === sec}
                onClick={() => setDurationSec(sec)}>
                {sec} 秒
              </button>
            ))}
            {mode === 'relay' && <span className="pill pill-cyan">接力固定 3×5s</span>}
          </div>
        </div>

        {/* 提示词与结构化生成器 */}
        <div className="tela-section">
          <div className="tela-section-title">
            <span>提示词（推荐结构化长描述 + 音效）</span>
            <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{prompt.length} 字</span>
          </div>
          <details className="tela-builder">
            <summary>MiniMax-H3 结构化提示词生成器（展开填空）</summary>
            <div className="tela-builder-fields">
              {['全局设定（画风/镜头质感）', '场景主体（人物外貌/服装/环境）', '秒级分镜（每行一镜，如 At 00:02.000, ...）', '台词口播（可选）', '声音设计（环境音/动作声/配乐）'].map((label, i) => (
                <textarea key={i} className="input" rows={2} placeholder={label} value={parts[i]}
                  onChange={e => setParts(parts.map((v, j) => i === j ? e.target.value : v))} />
              ))}
              <button type="button" className="btn btn-sm" onClick={() => setPrompt(structured)}>
                拼接并填入提示词
              </button>
            </div>
          </details>
          <textarea className="input" rows={5} placeholder="描述画面、镜头运动、人物动作与同步声音设计…"
            value={prompt} onChange={e => setPrompt(e.target.value)} />
        </div>
      </div>

      {/* 固定底部操作栏（永远不被裁切） */}
      <div className="tela-action-bar">
        <span className="tela-action-meta">
          {mode === 'ref2va' ? 'Ref2VA 8步' : preset === 'preview' ? 'DWD 2步' : preset === 'turbo' ? 'Turbo 8步' : 'DWD 4步'}
          {' · '}{outWidth}×{outHeight}{' · '}{effectiveSec}s
        </span>
        {busy ? (
          <button type="button" className="btn" onClick={() => void api.telaCancel()}>
            <Square size={13} /> 取消生成
          </button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={!canGenerate}
            title={!prompt.trim() ? '请先填写提示词' : needsImage && !image ? '请先选择参考图或首帧' : undefined}
            onClick={() => void generate()}>
            <Play size={14} /> 生成 {effectiveSec} 秒有声视频
          </button>
        )}
      </div>
    </section>

    {/* 右侧：成片预览、进度与诊断区 */}
    <section className="card tela-preview-pane">
      <div className="pane-header">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Film size={15} color="#7c3aed" />
          成片预览
        </span>
        <div className="tela-row">
          {videoMeta && <span className="pill pill-emerald">{videoMeta}</span>}
          {video && (
            <button type="button" className="btn btn-sm" onClick={() => void api.revealGalleryFile(video)}>
              <FolderOpen size={13} /> 定位成片
            </button>
          )}
        </div>
      </div>

      <div className="tela-stage">
        {busy && (
          <div className="tela-progress-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 600 }}>
              <span>{status || '正在推理中…'}</span>
              <span className="tabular">{progressPct}%</span>
            </div>
            <div className="tela-progress-track">
              <div className="tela-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              {mode === 'ref2va' ? 'Ref2VA 跨比例模式' : mode === 'fl2va' ? 'FL2VA 首帧模式' : mode === 'relay' ? '尾帧接力模式' : 'T2VA 文生模式'}
              {' · '}目标 {outWidth}×{outHeight} · {effectiveSec}s{upscale ? ' · 内联 RelayVSR x2' : ''}
            </span>
          </div>
        )}

        {errorText && (
          <div className="tela-alert-error">
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#dc2626' }}>
              <AlertCircle size={15} /> 生成失败（诊断信息）
            </strong>
            <pre>{errorText}</pre>
          </div>
        )}

        {video && active ? (
          <>
            <div className="tela-preview">
              <PrivacyMedia isVideo videoControls videoMuted={false} src={toMediaUrl(video)}
                masked={privacyMasked} forceLocked={locked} mode={privacyMode} />
            </div>
            <div className="tela-row">
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void generate(video)}>
                <Repeat size={13} /> 以此尾帧续写下一段 (5s)
              </button>
              <button type="button" className="btn btn-sm" onClick={() => void api.revealGalleryFile(video)}>
                <FolderOpen size={13} /> 打开所在目录
              </button>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void freeVram()}>
                释放显存 /free
              </button>
            </div>
          </>
        ) : (
          <div className="tela-empty-stage">
            {image && mode !== 't2va' ? (
              <>
                <span className="tela-ref-badge">
                  <CheckCircle2 size={14} />
                  当前已绑定输入图：{image.split(/[\\/]/).pop()}
                  {imageDims ? `（${imageDims[0]}×${imageDims[1]}）` : ''}
                </span>
                <div className="tela-bound-preview">
                  <PrivacyMedia src={toMediaUrl(image)} masked={privacyMasked} forceLocked={locked} mode={privacyMode} alt="已绑定参考图预览" />
                </div>
                <span style={{ fontSize: 12 }}>
                  {mode === 'ref2va'
                    ? '点击左下角生成后，将作为跨比例参考图（--ref）重绘出目标尺寸视频。'
                    : '点击左下角生成后，将锁定此图作为第 0 帧（--first-frame）启动生成。'}
                </span>
              </>
            ) : (
              <>
                <Film size={28} color="#8b5cf6" />
                <span>{status || '填写左侧提示词并点击「生成有声视频」，成片将在此自动核验音画后播放。'}</span>
                <span style={{ fontSize: 11.5 }}>提示：支持按 Ctrl+Shift+H 零显存遮罩隐私预览</span>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  </div>;
}
