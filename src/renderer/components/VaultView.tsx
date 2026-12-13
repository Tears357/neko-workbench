import React, { useState, useEffect, useMemo, useRef, useLayoutEffect } from 'react';
import { Award, Image as ImageIcon, ChevronLeft, ChevronRight, Copy, Crown, Download, FileJson, FolderHeart, Gem, Layers, Pause, Pin, Play, Presentation, RotateCw, ScanEye, Sparkles, UserRound, Wand2, X, Zap } from 'lucide-react';
import type { CollectionVaultData, CustomRecipe, FullRecreatePatch, GalleryMetadata, LoraRecipe, ModelScanResult, VaultArtworkItem, VaultLighting, VaultRarity } from '../../shared/types';
import { toMediaUrl } from './ui';
import { exportCollectorPosterPng } from './vaultPosterExporter';

import { isModelInNsfwVault, isPathInNsfwGallery } from '../../core/privacyHelper';
import type { PrivacyConfig, VaultCharacterItem } from '../../shared/types';
import { PrivacyMedia } from './PrivacyMedia';
import { CrystalMotionContext } from './CrystalCard';
import { VaultArtworksTab } from './vault/VaultArtworksTab';
import { VaultAlbumsTab } from './vault/VaultAlbumsTab';
import { VaultCardsTab } from './vault/VaultCardsTab';
import { VaultCharactersTab } from './vault/VaultCharactersTab';

export type VaultMedia = (path: string, alt: string, fit?: 'cover' | 'contain', thumbnail?: boolean) => React.ReactNode;

export interface VaultProps {
  privacyModeActive: boolean;
  privacyConfig?: PrivacyConfig;
  crystalMotionEnabled: boolean;
  vault: CollectionVaultData;
  customRecipes: CustomRecipe[];
  modelScan: ModelScanResult | null;
  onVaultChanged: (next: CollectionVaultData) => void;
  onApplyRecipeToStudio: (recipe: LoraRecipe) => void;
  onLoadWorkflowToStudio: (filePath: string, raw: unknown) => void;
  onSendToInterrogate: (filePath: string) => void;
  onApplyK2CharToStudio: (character: VaultCharacterItem, preferredRecipe?: LoraRecipe | null) => void;
  onFullRecreateToStudio?: (patch: FullRecreatePatch) => void;
  onNotify: (msg: string) => void;
}

const RARITY_META: Record<VaultRarity, { label: string; cls: string }> = {
  prism: { label: '虹彩典藏', cls: 'r-prism' },
  gold: { label: '鎏金珍品', cls: 'r-gold' },
  amethyst: { label: '紫晶精选', cls: 'r-amethyst' },
  crystal: { label: '冰晶收藏', cls: 'r-crystal' }
};

const STAR_SEEDS = [
  { left: '7%', top: '18%', sz: 11, dur: '3.2s', delay: '0s', color: '#a5f3fc' },
  { left: '22%', top: '68%', sz: 8, dur: '4.1s', delay: '0.8s', color: '#e9d5ff' },
  { left: '41%', top: '22%', sz: 12, dur: '3.8s', delay: '1.5s', color: '#fbcfe8' },
  { left: '63%', top: '76%', sz: 9, dur: '4.5s', delay: '0.4s', color: '#fde68a' },
  { left: '78%', top: '26%', sz: 13, dur: '3.4s', delay: '1.1s', color: '#a5f3fc' },
  { left: '91%', top: '64%', sz: 10, dur: '4.0s', delay: '1.9s', color: '#f9a8d4' }
];

const StarlightLayer: React.FC<{ enabled: boolean }> = ({ enabled }) => {
  if (!enabled) return null;
  return (
    <div className="vault-star-field" aria-hidden="true">
      {STAR_SEEDS.map((s, idx) => (
        <span
          key={idx}
          className="vault-star"
          style={{
            left: s.left,
            top: s.top,
            ['--sz' as string]: `${s.sz}px`,
            ['--dur' as string]: s.dur,
            ['--delay' as string]: s.delay,
            ['--star-color' as string]: s.color
          }}
        />
      ))}
    </div>
  );
};

function getCollectorRank(score: number): { level: number; title: string; pct: number; nextTarget: number } {
  if (score >= 25) return { level: 4, title: '星辉馆长', pct: 100, nextTarget: 25 };
  if (score >= 14) return { level: 3, title: '棱镜策展人', pct: Math.round(((score - 14) / 11) * 100), nextTarget: 25 };
  if (score >= 6) return { level: 2, title: '冰晶收藏家', pct: Math.round(((score - 6) / 8) * 100), nextTarget: 14 };
  return { level: 1, title: '见习策展人', pct: Math.round((score / 6) * 100), nextTarget: 6 };
}

export const VaultView: React.FC<VaultProps> = ({
  privacyModeActive, privacyConfig, crystalMotionEnabled,
  vault,
  customRecipes,
  modelScan,
  onVaultChanged,
  onApplyRecipeToStudio,
  onLoadWorkflowToStudio,
  onSendToInterrogate,
  onApplyK2CharToStudio,
  onFullRecreateToStudio,
  onNotify
}) => {
  const [cabinet, setCabinet] = useState<'artworks' | 'albums' | 'styles' | 'characters'>('artworks');
  const [exportingPoster, setExportingPoster] = useState(false);

  const [tourListOverride, setTourListOverride] = useState<VaultArtworkItem[] | null>(null);

  // 3D Flip Inspection Modal
  const [inspectArt, setInspectArt] = useState<VaultArtworkItem | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [inspectMeta, setInspectMeta] = useState<GalleryMetadata | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNote, setEditNote] = useState('');

  // Exhibition Tour (全屏巡礼模式)
  const [tourOpen, setTourOpen] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);
  const [tourPlaying, setTourPlaying] = useState(true);

  const masked = (path: string) => privacyModeActive ||
    (privacyConfig?.maskMode ?? 'off') !== 'off' ||
    (privacyConfig?.autoMaskR18Outputs !== false && isPathInNsfwGallery(path, privacyConfig));
  const renderMedia: VaultMedia = (path, alt, fit = 'cover', thumbnail = false) => {
    const locked = masked(path);
    return (
      <PrivacyMedia key={path} src={thumbnail ? path : toMediaUrl(path)} alt={alt}
        masked={locked} forceLocked={locked} allowPeek={false}
        mode={privacyModeActive ? 'veil' : privacyConfig?.maskMode === 'mosaic' ? 'mosaic' : 'veil'}
        compact={fit === 'cover'} fit={fit} mediaLoading={fit === 'cover' ? 'lazy' : 'eager'} />
    );
  };
  const inspectLocked = !inspectArt || masked(inspectArt.fullPath);
  const exportAllowed = useRef(false);
  useLayoutEffect(() => {
    exportAllowed.current = !inspectLocked;
    return () => { exportAllowed.current = false; };
  }, [inspectLocked, inspectArt]);

  const startTour = (list: VaultArtworkItem[], index: number) => {
    setTourListOverride(list);
    setTourIndex(index);
    setTourPlaying(true);
    setTourOpen(true);
  };
  const shared = { vault, onVaultChanged, onNotify };
  const visibleScan = useMemo(() => {
    if (!modelScan || (privacyConfig?.nsfwVaultEnabled && !privacyModeActive)) return modelScan;
    return { ...modelScan, items: modelScan.items.filter((m) => !isModelInNsfwVault(m, privacyConfig)) };
  }, [modelScan, privacyConfig, privacyModeActive]);
  const sortedArtworks = useMemo(() => {
    return [...vault.artworks].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return (b.addedAt || 0) - (a.addedAt || 0);
    });
  }, [vault.artworks]);

  const sparklesOn = crystalMotionEnabled && vault.sparklesEnabled !== false;
  const albums = vault.albums || [];
  const effectiveTourList = tourListOverride && tourListOverride.length > 0 ? tourListOverride : sortedArtworks;

  // Exhibition tour autoplay & keyboard navigation
  useEffect(() => {
    if (!tourOpen || effectiveTourList.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTourOpen(false);
      if (e.key === 'ArrowRight') setTourIndex((i) => (i + 1) % effectiveTourList.length);
      if (e.key === 'ArrowLeft') setTourIndex((i) => (i - 1 + effectiveTourList.length) % effectiveTourList.length);
      if (e.key === ' ') {
        e.preventDefault();
        setTourPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    const timer =
      tourPlaying && effectiveTourList.length > 1
        ? window.setInterval(() => {
            setTourIndex((i) => (i + 1) % effectiveTourList.length);
          }, 5500)
        : null;
    return () => {
      window.removeEventListener('keydown', onKey);
      if (timer) window.clearInterval(timer);
    };
  }, [tourOpen, tourPlaying, effectiveTourList.length]);

  const collectorScore =
    vault.artworks.length * 2 + vault.characters.length + vault.featuredLoras.length + customRecipes.length;
  const rank = getCollectorRank(collectorScore);

  const handleSetLighting = async (lighting: VaultLighting) => {
    const next = await window.workbench.saveVault({ ...vault, lighting });
    onVaultChanged(next);
  };

  const handleOpenInspect = async (art: VaultArtworkItem) => {
    setInspectArt(art);
    setFlipped(false);
    setEditTitle(art.title);
    setEditNote(art.note);
    setInspectMeta(null);
    try {
      const m = await window.workbench.readGalleryMeta(art.fullPath);
      setInspectMeta(m);
    } catch {
      setInspectMeta(null);
    }
  };

  const handleSaveArtworkEdit = async (patch?: Partial<Pick<VaultArtworkItem, 'rarity' | 'pinned'>>) => {
    if (!inspectArt) return;
    const nextVault = await window.workbench.updateVaultArtwork(inspectArt.id, {
      title: editTitle.trim() || inspectArt.title,
      note: editNote,
      ...patch
    });
    onVaultChanged(nextVault);
    const updated = nextVault.artworks.find((a) => a.id === inspectArt.id) || null;
    setInspectArt(updated);
    onNotify('藏品铭牌已更新');
  };

  const handleToggleSparkles = async () => {
    const next = await window.workbench.saveVault({ ...vault, sparklesEnabled: !sparklesOn });
    onVaultChanged(next);
  };

  const handleExportPoster = async () => {
    if (!inspectArt || inspectLocked || exportingPoster) return;
    setExportingPoster(true);
    try {
      await exportCollectorPosterPng(inspectArt, inspectMeta, () => exportAllowed.current);
      onNotify(`已导出水晶典藏海报卡：典藏卡_${inspectArt.title}.png`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导出海报卡失败');
    } finally {
      setExportingPoster(false);
    }
  };

  const tourArt = effectiveTourList[tourIndex % Math.max(1, effectiveTourList.length)];

  return (
    <CrystalMotionContext.Provider value={crystalMotionEnabled}>
    <div className="vault-root" data-lighting={vault.lighting}>
      {/* Top Crystal Hall Banner */}
      <div className="vault-banner crystal-surface">
        <StarlightLayer enabled={sparklesOn} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, position: 'relative', zIndex: 1 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'linear-gradient(135deg, rgba(56,189,248,0.34), rgba(139,92,246,0.4), rgba(236,72,153,0.32))',
              border: '1px solid rgba(255,255,255,0.42)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.55)'
            }}
          >
            <Gem size={22} color="#e0f2fe" />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, letterSpacing: '0.02em' }}>
                水晶收藏室 · Crystal Vault
              </h2>
              <span className="vault-rank-pill" title={`收藏积分 ${collectorScore} / 下一等级 ${rank.nextTarget}`}>
                <Award size={12} color="#fbbf24" />
                <strong>Lv.{rank.level} {rank.title}</strong>
                <span className="vault-rank-bar">
                  <span className="vault-rank-fill" style={{ width: `${Math.max(12, rank.pct)}%`, display: 'block' }} />
                </span>
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 3 }}>
              典藏画作 {vault.artworks.length} · 配方 {customRecipes.length} · 鎏金 LoRA {vault.featuredLoras.length} · 角色立牌 {vault.characters.length}
            </div>
          </div>
        </div>

        {/* Cabinet Switcher, Exhibition Tour & 4 Spotlight Moods */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', position: 'relative', zIndex: 1 }}>
          <div style={{ display: 'inline-flex', gap: 4, padding: 3, borderRadius: 11, background: 'var(--glass-well)', border: '1px solid var(--border-glow)' }}>
            <button
              type="button"
              className={`btn btn-sm ${cabinet === 'artworks' ? 'btn-primary' : ''}`}
              onClick={() => setCabinet('artworks')}
            >
              <ImageIcon size={12} /> 典藏画作
            </button>
            <button
              type="button"
              className={`btn btn-sm ${cabinet === 'albums' ? 'btn-primary' : ''}`}
              onClick={() => setCabinet('albums')}
            >
              <FolderHeart size={12} /> 主题画集 ({albums.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${cabinet === 'styles' ? 'btn-primary' : ''}`}
              onClick={() => setCabinet('styles')}
            >
              <Layers size={12} /> 水晶卡册
            </button>
            <button
              type="button"
              className={`btn btn-sm ${cabinet === 'characters' ? 'btn-primary' : ''}`}
              onClick={() => setCabinet('characters')}
            >
              <UserRound size={12} /> 角色立牌
            </button>
          </div>

          <button
            type="button"
            className={`btn btn-sm ${sparklesOn ? 'btn-primary' : ''}`}
            disabled={!crystalMotionEnabled}
            onClick={() => void handleToggleSparkles()}
            title={crystalMotionEnabled ? "开关展厅十字星芒微光" : "请先在外观设置中开启水晶动效"}
          >
            <Sparkles size={12} /> 星芒
          </button>

          {sortedArtworks.length > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setTourListOverride(null);
                setTourIndex(0);
                setTourPlaying(true);
                setTourOpen(true);
              }}
              title="进入沉浸式暗房轮播画框模式"
            >
              <Presentation size={12} color="#38bdf8" /> 展厅巡礼
            </button>
          )}

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {(
              [
                { id: 'aurora', label: '极光', dot: '#38bdf8' },
                { id: 'warm-gold', label: '暖金', dot: '#fbbf24' },
                { id: 'sakura-star', label: '樱星', dot: '#f472b6' },
                { id: 'emerald-mist', label: '翡翠', dot: '#34d399' }
              ] as const
            ).map((l) => (
              <button
                key={l.id}
                type="button"
                className={`chip-btn ${vault.lighting === l.id ? 'active' : ''}`}
                onClick={() => void handleSetLighting(l.id)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: l.dot }} />
                {l.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Scrollable Cabinet Area */}
      <div className="vault-cabinet-body">
        {cabinet === 'artworks' && (
          <VaultArtworksTab {...shared} sortedArtworks={sortedArtworks} startTour={startTour}
            renderMedia={renderMedia} rarityMeta={RARITY_META} handleOpenInspect={handleOpenInspect}
            stars={<StarlightLayer enabled={sparklesOn} />} />
        )}
        {cabinet === 'albums' && (
          <VaultAlbumsTab {...shared} sortedArtworks={sortedArtworks} startTour={startTour} renderMedia={renderMedia} />
        )}
        {cabinet === 'styles' && (
          <VaultCardsTab {...shared} customRecipes={customRecipes} modelScan={visibleScan}
            onApplyRecipeToStudio={onApplyRecipeToStudio} />
        )}
        {cabinet === 'characters' && (
          <VaultCharactersTab {...shared} customRecipes={customRecipes} modelScan={visibleScan}
            renderMedia={renderMedia} onApplyK2CharToStudio={onApplyK2CharToStudio} />
        )}
      </div>

      {/* ================= 3D FLIP INSPECTION PEDESTAL MODAL ================= */}
      {inspectArt && (
        <div
          className="modal-backdrop"
          style={{ background: 'rgba(5, 6, 15, 0.84)' }}
          onClick={() => setInspectArt(null)}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 24,
              maxWidth: 920,
              width: '92vw',
              justifyContent: 'center',
              flexWrap: 'wrap'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="vault-flip-scene">
              <div className={`vault-flip-inner ${flipped ? 'is-flipped' : ''}`}>
                <div className="vault-flip-face vault-flip-front" onClick={() => setFlipped(true)} style={{ cursor: 'pointer' }} title="点击 3D 翻转查看背面配方与元数据">
                  {renderMedia(inspectArt.fullPath, inspectArt.title, 'contain')}
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 12,
                      right: 12,
                      padding: '5px 10px',
                      borderRadius: 999,
                      background: 'rgba(10, 12, 26, 0.82)',
                      border: '1px solid rgba(255,255,255,0.32)',
                      color: '#f8fafc',
                      fontSize: 11,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5
                    }}
                  >
                    <RotateCw size={12} /> 点击翻转看配方
                  </div>
                </div>

                <div className="vault-flip-face vault-flip-back">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontWeight: 700, fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Gem size={14} color="#38bdf8" /> 藏品配方铭牌
                    </span>
                    <button type="button" className="btn btn-sm" onClick={() => setFlipped(false)}>
                      <RotateCw size={11} /> 翻回画面
                    </button>
                  </div>

                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                    文件：{inspectArt.filename}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, fontSize: 10.5 }}>
                    {inspectMeta?.imageWidth && inspectMeta?.imageHeight && (
                      <span className="pill pill-cyan">{inspectMeta.imageWidth}×{inspectMeta.imageHeight}</span>
                    )}
                    {inspectMeta?.steps !== undefined && (
                      <span className="pill pill-violet">{inspectMeta.steps}步 · CFG {inspectMeta.cfg ?? 1}</span>
                    )}
                    {inspectMeta?.sampler && (
                      <span className="pill pill-emerald">{inspectMeta.sampler}{inspectMeta.scheduler ? ` / ${inspectMeta.scheduler}` : ''}</span>
                    )}
                    {inspectMeta?.seed !== undefined && (
                      <span className="pill pill-amber">Seed {inspectMeta.seed}</span>
                    )}
                  </div>

                  {(inspectMeta?.unet || inspectMeta?.clip || inspectMeta?.vae) && (
                    <div
                      style={{
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: 'var(--glass-well)',
                        border: '1px solid var(--border-glow)',
                        fontSize: 10.5,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3,
                        fontFamily: 'monospace'
                      }}
                    >
                      {inspectMeta.unet && <div><span style={{ color: 'var(--text-tertiary)' }}>UNet:</span> {inspectMeta.unet}</div>}
                      {inspectMeta.clip && <div><span style={{ color: 'var(--text-tertiary)' }}>CLIP:</span> {inspectMeta.clip}</div>}
                      {inspectMeta.vae && <div><span style={{ color: 'var(--text-tertiary)' }}>VAE :</span> {inspectMeta.vae}</div>}
                    </div>
                  )}

                  {inspectMeta?.loras && inspectMeta.loras.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)' }}>
                        LoRA 组合（{inspectMeta.loras.length} 支）
                      </span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {inspectMeta.loras.map((l, i) => (
                          <span key={`${l.lora}_${i}`} className="pill pill-violet" style={{ fontSize: 10 }}>
                            {l.lora.replace(/\.safetensors$/i, '')} · {l.strength}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {inspectMeta?.positivePrompts && inspectMeta.positivePrompts.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)' }}>正向提示词</span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '2px 7px', fontSize: 10 }}
                          onClick={() => {
                            void navigator.clipboard.writeText(inspectMeta.positivePrompts.join('\n\n'));
                            onNotify('已复制藏品完整提示词');
                          }}
                        >
                          <Copy size={10} /> 复制
                        </button>
                      </div>
                      <div
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          background: 'var(--glass-well)',
                          border: '1px solid var(--border-glow)',
                          fontSize: 11,
                          lineHeight: 1.55,
                          maxHeight: 150,
                          overflowY: 'auto',
                          whiteSpace: 'pre-wrap'
                        }}
                      >
                        {inspectMeta.positivePrompts.join('\n\n')}
                      </div>
                    </div>
                  ) : (
                    !inspectMeta?.unet && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>
                        该图片未内嵌 ComfyUI 生成元数据，可点下方「送去反推」解析画风。
                      </div>
                    )
                  )}

                  <div style={{ marginTop: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {onFullRecreateToStudio &&
                      inspectMeta &&
                      (inspectMeta.unet ||
                        inspectMeta.positivePrompts.length > 0 ||
                        (inspectMeta.loras && inspectMeta.loras.length > 0) ||
                        inspectMeta.seed !== undefined) && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ width: '100%', justifyContent: 'center' }}
                          onClick={() => {
                            onFullRecreateToStudio({
                              label: inspectArt.title,
                              unet: inspectMeta.unet,
                              clip: inspectMeta.clip,
                              vae: inspectMeta.vae,
                              positivePrompt: inspectMeta.positivePrompts[0],
                              negativePrompt: inspectMeta.negativePrompt,
                              seed: inspectMeta.seed,
                              steps: inspectMeta.steps,
                              cfg: inspectMeta.cfg,
                              sampler: inspectMeta.sampler,
                              scheduler: inspectMeta.scheduler,
                              width: inspectMeta.imageWidth,
                              height: inspectMeta.imageHeight,
                              loras: inspectMeta.loras
                            });
                            setInspectArt(null);
                          }}
                          title="一键把底模、CLIP、VAE、LoRA、提示词、Seed、步数、CFG 与分辨率全部带入创作页"
                        >
                          <Zap size={12} /> 全参数一键复现到创作页
                        </button>
                      )}
                    {inspectMeta?.loras && inspectMeta.loras.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ flex: 1, justifyContent: 'center' }}
                        onClick={() => {
                          onApplyRecipeToStudio({
                            id: `vault_art_${inspectArt.id}`,
                            name: `${inspectArt.title} · 同款LoRA`,
                            targetFamily: 'krea2',
                            baseModel: inspectMeta.unet,
                            description: '从藏品 PNG 元数据提取的同款 LoRA 组合',
                            samplePrompt: inspectMeta.positivePrompts[0] || '',
                            items: inspectMeta.loras!.map((l, idx) => ({
                              index: idx + 1,
                              lora: l.lora,
                              strength: l.strength
                            }))
                          });
                          setInspectArt(null);
                          onNotify(`已将「${inspectArt.title}」的 ${inspectMeta.loras!.length} 支同款 LoRA 装备到创作页`);
                        }}
                      >
                        <Wand2 size={12} /> 装备同款 LoRA ({inspectMeta.loras.length})
                      </button>
                    )}
                    {inspectMeta?.workflowJson && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          onLoadWorkflowToStudio(inspectArt.fullPath, inspectMeta.workflowJson);
                          setInspectArt(null);
                          onNotify('已把藏品完整工作流带入创作页');
                        }}
                      >
                        <FileJson size={12} /> 复现工作流
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={inspectLocked}
                      onClick={() => {
                        onSendToInterrogate(inspectArt.fullPath);
                        setInspectArt(null);
                      }}
                    >
                      <ScanEye size={12} /> 送去反推
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="modal-panel" style={{ width: 320, maxHeight: '72vh', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 700, fontSize: 14 }}>典藏赏析台</span>
                <button type="button" className="btn btn-sm" onClick={() => setInspectArt(null)}>
                  <X size={13} />
                </button>
              </div>

              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ justifyContent: 'center' }}
                onClick={() => setFlipped((f) => !f)}
              >
                <RotateCw size={12} /> {flipped ? '翻转回正面画面' : '3D 翻转查看背面配方'}
              </button>

              <button
                type="button"
                className="btn btn-sm"
                style={{ justifyContent: 'center' }}
                disabled={exportingPoster || inspectLocked}
                onClick={() => void handleExportPoster()}
                title="把作品 + 水晶相框 + 铭牌 + LoRA 配方合成高清海报卡 PNG"
              >
                <Download size={12} color="#38bdf8" /> {exportingPoster ? '正在合成典藏卡…' : '✨ 导出水晶典藏海报卡 PNG'}
              </button>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 11, color: 'var(--text-secondary)' }}>藏品标题</label>
                <input className="input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 11, color: 'var(--text-secondary)' }}>收藏手记 / 展签说明</label>
                <textarea
                  className="textarea"
                  rows={3}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="记下这张图的灵感、调参心得或画风特点..."
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 11, color: 'var(--text-secondary)' }}>水晶画框等级</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  {(['prism', 'gold', 'amethyst', 'crystal'] as VaultRarity[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={`chip-btn ${inspectArt.rarity === r ? 'active' : ''}`}
                      onClick={() => void handleSaveArtworkEdit({ rarity: r })}
                    >
                      {RARITY_META[r].label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => void handleSaveArtworkEdit()}
                >
                  保存铭牌
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${inspectArt.pinned ? 'btn-primary' : ''}`}
                  onClick={() => void handleSaveArtworkEdit({ pinned: !inspectArt.pinned })}
                >
                  <Pin size={12} /> {inspectArt.pinned ? '已镇馆' : '设镇馆'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= FULLSCREEN EXHIBITION TOUR OVERLAY ================= */}
      {tourOpen && tourArt && (
        <div className="vault-tour-backdrop" onClick={() => setTourOpen(false)}>
          <div className="vault-tour-frame" onClick={(e) => e.stopPropagation()}>
            <div className="vault-corner-tl" />
            <div className="vault-corner-br" />
            {renderMedia(tourArt.fullPath, tourArt.title, 'contain')}
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              padding: '10px 18px',
              borderRadius: 999,
              background: 'rgba(18, 21, 38, 0.94)',
              border: '1px solid rgba(165, 243, 252, 0.36)',
              color: '#f8fafc',
              flexWrap: 'wrap',
              justifyContent: 'center'
            }}
          >
            <span className={`vault-rarity-badge ${RARITY_META[tourArt.rarity].cls}`}>
              <Crown size={10} /> {RARITY_META[tourArt.rarity].label}
            </span>
            <strong style={{ fontSize: 13 }}>{tourArt.title}</strong>
            {tourArt.note && (
              <span style={{ fontSize: 11.5, color: '#94a3b8', maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {tourArt.note}
              </span>
            )}
            <span style={{ fontSize: 11, color: '#64748b', fontFamily: 'monospace' }}>
              {(tourIndex % effectiveTourList.length) + 1} / {effectiveTourList.length}
            </span>

            <div style={{ display: 'inline-flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setTourIndex((i) => (i - 1 + effectiveTourList.length) % effectiveTourList.length)}
              >
                <ChevronLeft size={13} />
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setTourPlaying((p) => !p)}>
                {tourPlaying ? <Pause size={12} /> : <Play size={12} />}
                {tourPlaying ? '暂停' : '轮播'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setTourIndex((i) => (i + 1) % effectiveTourList.length)}
              >
                <ChevronRight size={13} />
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setTourOpen(false)}>
                <X size={13} /> 退出
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
    </CrystalMotionContext.Provider>
  );
};
