import React, { useState } from 'react';
import { Copy, ExternalLink, Image as ImageIcon, Monitor, RotateCcw, Sparkles, X } from 'lucide-react';
import type { AppearanceConfig, BuiltinThemeBg, CompletionSoundTone, ThemeTone } from '../../shared/types';

export function playCompletionSound(tone: CompletionSoundTone = 'chime', volume = 0.45): void {
  try {
    if (!Number.isFinite(volume) || volume <= 0) return;
    const context = new AudioContext();
    window.setTimeout(() => {
      try {
        if (context.state !== 'closed') void context.close().catch(() => {});
      } catch {
        // 音频设备可能已经断开。
      }
    }, 820);
    if (context.state === 'suspended') void context.resume().catch(() => {});
    const start = context.currentTime + 0.01;
    const note = (hz: number, delay: number, duration: number, level: number) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const at = start + delay;
      oscillator.type = 'sine';
      oscillator.frequency.value = hz;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(Math.min(1, volume) * level, at + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.00001, at + duration);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + duration + 0.01);
    };
    if (tone === 'bell') {
      [880, 1318.51].forEach((hz, index) => {
        note(hz, index * 0.15, 0.6, 0.19);
        note(hz * 2.01, index * 0.15, 0.28, 0.04);
      });
    } else if (tone === 'soft') {
      note(698.46, 0, 0.32, 0.15);
      note(880, 0.13, 0.36, 0.13);
    } else {
      [1046.5, 1318.51, 1567.98].forEach((hz, index) => note(hz, index * 0.11, 0.53, 0.17));
    }
  } catch {
    // 无音频设备或禁止播放时，保持生成流程正常。
  }
}

export const LIGHTCC_INVITE_URL = 'https://lightcc.cloud/login?invitationCode=yS28V7VS137150';

export const AuthorRecommendedCard: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  React.useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const openInvite = async () => {
    setError('');
    const opened = await window.workbench.openExternal(LIGHTCC_INVITE_URL).catch(() => false);
    if (!opened) setError('无法打开系统浏览器，请复制邀请链接。');
  };
  const copyInvite = async () => {
    setError('');
    try {
      await navigator.clipboard.writeText(LIGHTCC_INVITE_URL);
      setCopied(true);
    } catch {
      setError('复制失败，请手动复制 ' + LIGHTCC_INVITE_URL);
    }
  };

  return (
    <section className={'card author-recommendation' + (compact ? ' compact' : '')}>
      <h3>作者推荐项目 · LightCC 光算云（云端低价炼丹与弹性 GPU 算力）</h3>
      <div className="compact-actions">
        <span className="pill pill-violet">作者官方创作者邀请链接</span>
        <span className="pill pill-emerald">自愿使用</span>
        <span className="pill pill-cyan">浏览器外链打开</span>
      </div>
      <ul>
        <li><strong>超低价云端炼丹 / LoRA 微调</strong> · 弹性 GPU 算力按秒计费、用完即释放，低显存设备也能低成本在云端训练专属画风 / 角色 LoRA。</li>
        <li><strong>开箱即用 AI 镜像</strong> · 内置秋叶炼丹炉（lora-scripts）、ai-Toolkit、kohya_ss 及 ComfyUI / SD WebUI 预置环境，免繁琐配置。</li>
        <li><strong>灵活开发支持</strong> · 支持 Jupyter Notebook、Web SSH 终端与弹性算力 API。</li>
      </ul>
      <small>说明：此为作者官方创作者入驻邀请链接，点击将调用系统默认浏览器打开，工作台绝不内嵌第三方网页，保持 0 MB 显存消耗。</small>
      <div className="compact-actions">
        <button type="button" className="btn btn-primary btn-sm" onClick={openInvite}>
          <ExternalLink size={13} /> 前往 LightCC 光算云注册体验
        </button>
        <button type="button" className="btn btn-sm" onClick={copyInvite} aria-live="polite">
          <Copy size={13} /> {copied ? '已复制链接' : '复制邀请链接'}
        </button>
      </div>
      {error && <small role="alert" style={{ userSelect: 'text', overflowWrap: 'anywhere' }}>{error}</small>}
    </section>
  );
};

export const AuthorRecommendedModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const panel = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const dialog = panel.current;
    if (!dialog || !open) return;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={panel} className="modal-panel recommendation-dialog" aria-label="作者推荐项目"
      onCancel={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pane-header">
        <span><Sparkles size={14} /> 作者推荐项目</span>
        <button type="button" className="btn btn-sm" onClick={onClose}><X size={13} /> 关闭</button>
      </div>
      <div className="pane-scroll" style={{ padding: 14 }}>
        <AuthorRecommendedCard />
      </div>
    </dialog>
  );
};

export const BrandMark: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    style={{ flexShrink: 0 }}
  >
    <defs>
      <linearGradient id="nekoCrestGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#8b5cf6" />
        <stop offset="55%" stopColor="#ec4899" />
        <stop offset="100%" stopColor="#f472b6" />
      </linearGradient>
    </defs>
    <path
      d="M4.5 9.5L5.8 4.2L9.8 6.8C10.5 6.6 11.2 6.5 12 6.5C12.8 6.5 13.5 6.6 14.2 6.8L18.2 4.2L19.5 9.5C20.4 10.7 21 12.2 21 13.8C21 17.8 17 20.5 12 20.5C7 20.5 3 17.8 3 13.8C3 12.2 3.6 10.7 4.5 9.5Z"
      stroke="url(#nekoCrestGrad)"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <path
      d="M12 10.2L13 12.5L15.3 13.5L13 14.5L12 16.8L11 14.5L8.7 13.5L11 12.5L12 10.2Z"
      fill="url(#nekoCrestGrad)"
    />
  </svg>
);

export const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
}> = ({ checked, onChange, disabled, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    className={`atelier-switch ${checked ? 'is-on' : ''}`}
    onClick={() => !disabled && onChange(!checked)}
  >
    <span className="atelier-switch-thumb" />
  </button>
);

export const PrecisionSlider: React.FC<{
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (next: number) => void;
  disabled?: boolean;
  showNumberInput?: boolean;
}> = ({ value, min, max, step = 0.05, onChange, disabled, showNumberInput = true }) => {
  const safeSpan = max - min > 0 ? max - min : 1;
  const pct = Math.max(0, Math.min(100, ((value - min) / safeSpan) * 100));

  return (
    <div className="precision-slider-wrap">
      <input
        type="range"
        className="atelier-range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ '--pct': `${pct}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {showNumberInput && (
        <input
          type="number"
          className="atelier-num-input tabular"
          step={step}
          value={Number(value.toFixed(2))}
          disabled={disabled}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (!Number.isNaN(v)) onChange(v);
          }}
        />
      )}
    </div>
  );
};

export const SectionLabel: React.FC<{
  title: string;
  right?: React.ReactNode;
}> = ({ title, right }) => (
  <div className="section-label">
    <span>{title}</span>
    {right && <div>{right}</div>}
  </div>
);

export const Toast: React.FC<{ message: string }> = ({ message }) => {
  if (!message) return null;
  return <div className="toast-banner">{message}</div>;
};

export function toMediaUrl(filePath: string): string {
  return `neko-media://file/?path=${encodeURIComponent(filePath)}`;
}

const PRESET_SWATCHES: Array<{
  id: BuiltinThemeBg;
  name: string;
  tone: ThemeTone;
  gradient: string;
}> = [
  {
    id: 'starlight-cosmos',
    name: '深空星海 (闪烁星空)',
    tone: 'dark',
    gradient: 'radial-gradient(circle at 25% 30%, #e0f2fe 0%, transparent 12%), radial-gradient(circle at 72% 45%, #fde68a 0%, transparent 10%), linear-gradient(135deg, #040717 0%, #0d163a 48%, #1e1348 82%, #071b30 100%)'
  },
  {
    id: 'obsidian-prism',
    name: '黑曜星晶 (3D水晶暗色)',
    tone: 'dark',
    gradient: 'linear-gradient(135deg, #0b0d24 0%, #3b1d68 42%, #0c4a6e 76%, #831843 100%)'
  },
  {
    id: 'dreamy-prism',
    name: '星梦琉璃 (霓虹极光幻彩)',
    tone: 'dark',
    gradient: 'linear-gradient(135deg, #1b0e36 0%, #701a75 38%, #1d4ed8 72%, #06b6d4 100%)'
  },
  {
    id: 'aurora-crystal',
    name: '极光冰晶 (通透亮色水晶)',
    tone: 'light',
    gradient: 'linear-gradient(135deg, #cffafe 0%, #ddd6fe 48%, #fbcfe8 100%)'
  },
  {
    id: 'pastel-sakura',
    name: '樱紫晴空 (默认)',
    tone: 'light',
    gradient: 'linear-gradient(135deg, #d7e8ff 0%, #e4dcfa 48%, #f8d8e8 100%)'
  },
  {
    id: 'pastel-lavender',
    name: '浅雾丁香',
    tone: 'light',
    gradient: 'linear-gradient(135deg, #efe7ff 0%, #f5e6fb 52%, #fde4f1 100%)'
  },
  {
    id: 'pastel-cloud',
    name: '绘世极简白',
    tone: 'light',
    gradient: 'linear-gradient(135deg, #f7f8fc 0%, #f4f2fa 55%, #faf4f8 100%)'
  },
  {
    id: 'nebula-dark',
    name: '夜空星云',
    tone: 'dark',
    gradient: 'linear-gradient(135deg, #16142e 0%, #2a1d48 52%, #3a1839 100%)'
  },
  {
    id: 'aurora-dark',
    name: '极光深海',
    tone: 'dark',
    gradient: 'linear-gradient(135deg, #0d192b 0%, #172748 52%, #14363c 100%)'
  },
  {
    id: 'charcoal-dark',
    name: '静谧炭灰 (护眼低饱和)',
    tone: 'dark',
    gradient: 'linear-gradient(135deg, #18191c 0%, #202226 52%, #282b30 100%)'
  }
];

const fonts = {
  system: ['系统默认', ''],
  yahei: ['微软雅黑', '"Microsoft YaHei UI", "Microsoft YaHei"'],
  'source-han': ['思源黑体', '"Source Han Sans SC", "Noto Sans CJK SC"'],
  harmony: ['鸿蒙黑体', '"HarmonyOS Sans SC"'],
  rounded: ['圆体', '"YouYuan", "Yuanti SC"'],
  kaiti: ['楷体', '"KaiTi", "STKaiti"'],
  mono: ['等宽', '"Cascadia Mono", Consolas, monospace'],
  custom: ['自定义', '']
};

export function appFontFamily(appearance: AppearanceConfig) {
  const preset = appearance.fontPreset || 'system';
  const local = appearance.customFontFamily?.replace(/[^\p{L}\p{N} ._-]/gu, '').trim();
  const family = preset === 'custom' && local ? '"' + local + '"' : fonts[preset]?.[1];
  return (family ? family + ', ' : '') + '"Segoe UI Variable", "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif';
}

export const FontSettings: React.FC<{
  appearance: AppearanceConfig;
  onChange: (next: AppearanceConfig) => void;
}> = ({ appearance, onChange }) => {
  const update = (patch: Partial<AppearanceConfig>) =>
    onChange({ ...appearance, ...patch, userCustomized: true });
  return (
    <div className="card-soft field">
      <strong>界面字体与字号</strong>
      <div className="compact-actions">
        <select className="select" aria-label="界面字体" style={{ width: 'auto' }}
          value={appearance.fontPreset || 'system'}
          onChange={(e) => update({ fontPreset: e.target.value as AppearanceConfig['fontPreset'] })}>
          {Object.entries(fonts).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
        </select>
        {([12, 13, 14, 15] as const).map((size) => (
          <button key={size} type="button" aria-pressed={(appearance.fontSize || 13) === size}
            className={'btn btn-sm' + ((appearance.fontSize || 13) === size ? ' btn-primary' : '')}
            onClick={() => update({ fontSize: size })}>{size}px</button>
        ))}
        <button type="button" className="btn btn-sm" onClick={() =>
          update({ fontPreset: 'system', customFontFamily: '', fontSize: 13 })}>恢复默认</button>
      </div>
      {appearance.fontPreset === 'custom' && (
        <input className="input" maxLength={80} placeholder="本机已安装的字体名称"
          value={appearance.customFontFamily || ''}
          onChange={(e) => update({ customFontFamily: e.target.value })} />
      )}
      <div style={{ fontFamily: appFontFamily(appearance), fontSize: appearance.fontSize || 13 }}>
        字体预览 · 猫猫工作台 Aa 0123456789
      </div>
    </div>
  );
};

export const AppearanceModal: React.FC<{
  open: boolean;
  appearance: AppearanceConfig;
  onChange: (next: AppearanceConfig) => void;
  onClose: () => void;
}> = ({ open, appearance, onChange, onClose }) => {
  const [syncMsg, setSyncMsg] = useState('');
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="pane-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Sparkles size={15} color="#ec4899" />
            主题配色与静态背景设置
          </span>
          <button className="btn btn-sm" onClick={onClose}>
            <X size={13} /> 关闭
          </button>
        </div>

        <div className="pane-scroll" style={{ padding: 16 }}>
          <FontSettings appearance={appearance} onChange={onChange} />
          <div
            style={{
              fontSize: 11.5,
              color: 'var(--text-secondary)',
              padding: '8px 11px',
              borderRadius: 10,
              background: 'var(--glass-well)',
              border: '1px solid var(--border-glow)'
            }}
          >
            水晶动效默认关闭。开启后，深空星海会显示闪烁星光和流星，收藏室卡片会跟随鼠标轻微倾斜。
          </div>
          <div className="switch-row">
            <span>水晶动效</span>
            <ToggleSwitch checked={appearance.crystalMotionEnabled === true} label="水晶动效"
              onChange={(next) => onChange({ ...appearance, crystalMotionEnabled: next, userCustomized: true })} />
          </div>

          <SectionLabel title="跟随本机系统外观与壁纸" />
          <div className="card" style={{ gap: 10 }}>
            <div className="switch-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 12 }}>跟随 Windows 系统浅色 / 深色模式</div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  开启后自动同步当前 Windows 系统的浅色或深色主题
                </div>
              </div>
              <ToggleSwitch
                checked={Boolean(appearance.followSystemTheme)}
                label="跟随系统主题"
                onChange={async (next) => {
                  if (next) {
                    const sysTone = await window.workbench.getSystemTheme();
                    const isDarkPreset =
                      appearance.preset === 'starlight-cosmos' ||
                      appearance.preset === 'obsidian-prism' ||
                      appearance.preset === 'dreamy-prism' ||
                      appearance.preset === 'nebula-dark' ||
                      appearance.preset === 'aurora-dark' ||
                      appearance.preset === 'charcoal-dark';
                    let nextPreset = appearance.preset;
                    if (appearance.mode !== 'image') {
                      if (sysTone === 'dark' && !isDarkPreset) nextPreset = 'nebula-dark';
                      if (sysTone === 'light' && isDarkPreset) nextPreset = 'pastel-sakura';
                    }
                    onChange({
                      ...appearance,
                      followSystemTheme: true,
                      themeTone: sysTone,
                      preset: nextPreset,
                      cardOpacity: sysTone === 'dark' ? 0.88 : 0.86,
                      userCustomized: true
                    });
                  } else {
                    onChange({
                      ...appearance,
                      followSystemTheme: false,
                      userCustomized: true
                    });
                  }
                }}
              />
            </div>
            <div className="switch-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 12 }}>同步本机 Windows 桌面壁纸</div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  一键读取当前 Windows 桌面背景图片作为静态背景（零显存占用）
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {syncMsg && <span className="pill pill-cyan">{syncMsg}</span>}
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={async () => {
                    const wp = await window.workbench.getSystemWallpaper();
                    if (!wp) {
                      setSyncMsg('未检测到本机桌面壁纸文件');
                      setTimeout(() => setSyncMsg(''), 2500);
                      return;
                    }
                    setSyncMsg('已同步本机壁纸');
                    setTimeout(() => setSyncMsg(''), 2200);
                    onChange({
                      ...appearance,
                      mode: 'image',
                      mediaPath: wp.filePath,
                      wallpaperTitle: wp.title,
                      userCustomized: true
                    });
                  }}
                >
                  <Monitor size={12} /> 一键同步本机桌面壁纸
                </button>
              </div>
            </div>
          </div>

          <SectionLabel title="内置氛围主题（零开销即时切换）" />
          <div className="theme-swatch-grid">
            {PRESET_SWATCHES.map((p) => {
              const active = appearance.mode === 'preset' && appearance.preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`theme-swatch-card ${active ? 'active' : ''}`}
                  onClick={() =>
                    onChange({
                      ...appearance,
                      mode: 'preset',
                      preset: p.id,
                      themeTone: p.tone,
                      mediaPath: '',
                      wallpaperTitle: p.name,
                      cardOpacity:
                        p.id === 'starlight-cosmos'
                          ? 0.84
                          : p.id === 'obsidian-prism' || p.id === 'dreamy-prism'
                            ? 0.9
                            : p.id === 'aurora-crystal'
                              ? 0.88
                              : p.tone === 'light'
                                ? 0.86
                                : 0.88,
                      userCustomized: true
                    })
                  }
                >
                  <div className="theme-swatch-preview" style={{ background: p.gradient }} />
                  <span>{p.name}</span>
                </button>
              );
            })}
          </div>

          <SectionLabel
            title="自定义静态图片背景"
            right={
              <div style={{ display: 'flex', gap: 6 }}>
                {appearance.mode === 'image' && (
                  <button
                    className="btn btn-sm"
                    onClick={() =>
                      onChange({
                        ...appearance,
                        mode: 'preset',
                        preset: 'pastel-sakura',
                        themeTone: 'light',
                        mediaPath: '',
                        wallpaperTitle: '樱紫晴空',
                        userCustomized: true
                      })
                    }
                  >
                    <RotateCcw size={11} /> 恢复默认
                  </button>
                )}
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    const picked = await window.workbench.pickBackgroundMedia();
                    if (!picked) return;
                    onChange({
                      ...appearance,
                      mode: 'image',
                      mediaPath: picked.filePath,
                      wallpaperTitle: picked.title,
                      userCustomized: true
                    });
                  }}
                >
                  <ImageIcon size={12} /> 选择本地图片
                </button>
              </div>
            }
          />
          <div
            className="card"
            style={{ fontSize: 11.5, color: 'var(--text-secondary)', padding: '10px 12px' }}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
            }}
            onDrop={(e) => {
              const file = e.dataTransfer.files?.[0];
              if (!file) return;
              const p = window.workbench.getPathForFile(file);
              if (p && p.toLowerCase().endsWith('.json')) return;
              e.preventDefault();
              e.stopPropagation();
              if (p && /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(p)) {
                onChange({
                  ...appearance,
                  mode: 'image',
                  mediaPath: p,
                  wallpaperTitle: p.split(/[\\/]/).pop() || p,
                  userCustomized: true
                });
              }
            }}
          >
            当前背景: {appearance.mode === 'image' && appearance.mediaPath ? appearance.wallpaperTitle || appearance.mediaPath : appearance.wallpaperTitle || '樱紫晴空'}
            <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
              支持将本地图片直接拖拽到此处设为静态壁纸
            </span>
          </div>

          <SectionLabel title="卡片与文字调节" />
          <div className="card" style={{ gap: 10 }}>
            <div className="switch-row">
              <span style={{ fontWeight: 600, fontSize: 12 }}>卡片与文字色系（适配亮/暗壁纸）</span>
              <div className="mode-tabs">
                <button
                  type="button"
                  className={`mode-tab ${appearance.themeTone === 'light' ? 'active' : ''}`}
                  onClick={() =>
                    onChange({ ...appearance, themeTone: 'light', userCustomized: true })
                  }
                >
                  浅色卡片
                </button>
                <button
                  type="button"
                  className={`mode-tab ${appearance.themeTone === 'dark' ? 'active' : ''}`}
                  onClick={() =>
                    onChange({ ...appearance, themeTone: 'dark', userCustomized: true })
                  }
                >
                  深色卡片
                </button>
              </div>
            </div>

            {appearance.mode === 'image' && (
              <div className="field">
                <label>背景柔光遮罩 ({Math.round(appearance.dimOpacity * 100)}%)</label>
                <PrecisionSlider
                  value={appearance.dimOpacity}
                  min={0.08}
                  max={0.85}
                  step={0.02}
                  onChange={(v) =>
                    onChange({ ...appearance, dimOpacity: v, userCustomized: true })
                  }
                />
              </div>
            )}

            <div className="field">
              <label>卡片不透明度 ({Math.round(appearance.cardOpacity * 100)}%)</label>
              <PrecisionSlider
                value={appearance.cardOpacity}
                min={0.55}
                max={0.96}
                step={0.02}
                onChange={(v) => onChange({ ...appearance, cardOpacity: v, userCustomized: true })}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
