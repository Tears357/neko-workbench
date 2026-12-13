import React, { useState } from 'react';
import { Image as ImageIcon, Monitor, RotateCcw, Sparkles, X } from 'lucide-react';
import type { AppearanceConfig, BuiltinThemeBg, ThemeTone } from '../../shared/types';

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
