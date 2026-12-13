import React, { useState, useEffect, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Crown, Gem, Pin, Presentation, RotateCw, Sparkles, Trash2 } from 'lucide-react';
import type { GalleryItem, VaultArtworkItem, VaultRarity } from '../../../shared/types';
import { CrystalCard } from '../CrystalCard';
import type { VaultProps, VaultMedia } from '../VaultView';


type Props = Pick<VaultProps, 'vault' | 'onVaultChanged' | 'onNotify'> & {
  sortedArtworks: VaultArtworkItem[];
  renderMedia: VaultMedia;
  stars: React.ReactNode;
  rarityMeta: Record<VaultRarity, { label: string; cls: string }>;
  handleOpenInspect: (art: VaultArtworkItem) => void;
  startTour: (list: VaultArtworkItem[], index: number) => void;
};

export const VaultArtworksTab: React.FC<Props> = ({
  vault,
  onVaultChanged,
  onNotify,
  sortedArtworks,
  renderMedia,
  stars,
  rarityMeta,
  handleOpenInspect,
  startTour
}) => {
  const [recentGallery, setRecentGallery] = useState<GalleryItem[]>([]);
  const [heroIdx, setHeroIdx] = useState(0);
  useEffect(() => {
    void window.workbench
      .listGallery('')
      .then((res) => setRecentGallery((res.items || []).filter((i) => !i.isVideo).slice(0, 12)))
      .catch(() => {});
  }, []);

  const heroArt = sortedArtworks.length > 0 ? sortedArtworks[heroIdx % sortedArtworks.length] : null;
  const vaultedPathSet = useMemo(
    () => new Set(vault.artworks.map((a) => a.fullPath.toLowerCase())),
    [vault.artworks]
  );

  const handleQuickAddArtwork = async (item: GalleryItem) => {
    const res = await window.workbench.toggleVaultArtwork({
      fullPath: item.fullPath,
      filename: item.filename,
      subfolder: item.subfolder,
      rarity: 'prism'
    });
    onVaultChanged(res.vault);
    onNotify(res.added ? `已将「${item.filename}」装入水晶典藏展柜` : `已从展柜移出：${item.filename}`);
  };

  const handleRemoveArtwork = async (art: VaultArtworkItem) => {
    const res = await window.workbench.toggleVaultArtwork({ fullPath: art.fullPath });
    onVaultChanged(res.vault);
    onNotify(`已移出藏品：${art.title}`);
  };


  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* HERO MASTERPIECE SPOTLIGHT STAGE (镇馆之宝 C 位主展台) */}
      {heroArt && (
        <div className="vault-hero-stage">
          {stars}
          <div className="vault-corner-tl" />
          <div className="vault-corner-br" />
          <div className="vault-hero-frame-box">
            <div className="vault-hero-spotlight-cone" />
            <CrystalCard
              rarity={heroArt.rarity}
              tiltMax={9}
              onClick={() => void handleOpenInspect(heroArt)}
              style={{ width: 210, cursor: 'pointer', padding: 8 }}
            >
              <div className="vault-frame-media">
                {renderMedia(heroArt.fullPath, heroArt.title)}
              </div>
            </CrystalCard>
            <div className="vault-hero-pedestal-floor" />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0, position: 'relative', zIndex: 2 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className={`vault-rarity-badge ${rarityMeta[heroArt.rarity].cls}`}>
                <Crown size={11} /> {heroArt.pinned ? '镇馆之宝 · ' : ''}{rarityMeta[heroArt.rarity].label}
              </span>
              <span className="pill pill-cyan" style={{ fontSize: 10 }}>
                展品 #{(heroIdx % sortedArtworks.length) + 1} / {sortedArtworks.length}
              </span>
            </div>

            <div>
              <h3 style={{ margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: '0.01em' }}>
                {heroArt.title}
              </h3>
              <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                {heroArt.note || '陈列于水晶主展台的高光作品——点击赏析可 3D 翻转背面查看完整生成配方与提示词。'}
              </p>
            </div>

            <div style={{ fontSize: 11, color: 'var(--text-tertiary)', fontFamily: 'monospace' }}>
              档案：{heroArt.subfolder ? `${heroArt.subfolder}/` : ''}{heroArt.filename}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingTop: 2 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleOpenInspect(heroArt)}
              >
                <RotateCw size={12} /> 3D 翻转赏析 & 复现配方
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  startTour(sortedArtworks, heroIdx % sortedArtworks.length);
                }}
              >
                <Presentation size={12} /> 全屏灯箱赏析
              </button>
              {sortedArtworks.length > 1 && (
                <div style={{ display: 'inline-flex', gap: 4, marginLeft: 'auto' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setHeroIdx((i) => (i - 1 + sortedArtworks.length) % sortedArtworks.length)}
                    title="上一件主展品"
                  >
                    <ChevronLeft size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setHeroIdx((i) => (i + 1) % sortedArtworks.length)}
                    title="下一件主展品"
                  >
                    <ChevronRight size={13} />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full Artwork Crystal Grid */}
      {sortedArtworks.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Gem size={13} color="#38bdf8" /> 全部水晶展柜作品（{sortedArtworks.length}）
          </div>
          <div className="vault-artwork-grid">
            {sortedArtworks.map((art, idx) => {
              const rm = rarityMeta[art.rarity] || rarityMeta.crystal;
              return (
                <CrystalCard
                  key={art.id}
                  rarity={art.rarity}
                  tiltMax={9}
                  onClick={() => {
                    setHeroIdx(idx);
                    void handleOpenInspect(art);
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <div className="vault-pedestal-spotlight" />
                  <div className="vault-corner-tl" />
                  <div className="vault-frame-wrap">
                    <div className="vault-frame-media">
                      {renderMedia(art.fullPath, art.title)}
                      <div style={{ position: 'absolute', top: 8, left: 8, display: 'flex', gap: 4 }}>
                        <span className={`vault-rarity-badge ${rm.cls}`}>
                          <Crown size={10} /> {rm.label}
                        </span>
                        {art.pinned && (
                          <span className="vault-rarity-badge r-gold">
                            <Pin size={10} /> 镇馆
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="vault-plaque">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span style={{ fontWeight: 700, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {art.title}
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: '2px 6px', fontSize: 10 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRemoveArtwork(art);
                        }}
                        title="移出收藏室（不删本地原图）"
                      >
                        <Trash2 size={10} />
                      </button>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)', minHeight: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {art.note || art.subfolder || '点击进入 3D 赏析台查看配方'}
                    </div>
                  </div>
                </CrystalCard>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="card crystal-surface" style={{ padding: '28px 20px', alignItems: 'center', textAlign: 'center', gap: 10 }}>
          <Gem size={32} color="#38bdf8" />
          <div style={{ fontSize: 14, fontWeight: 700 }}>你的水晶画作展柜还是空的</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            点击下方任意近期成图，或在「画廊」里点「收入水晶收藏室」，即可装进带聚光灯与 3D 翻转铭牌的专属水晶画框。
          </div>
        </div>
      )}

      {/* Quick Pick Shelf from Local Gallery */}
      {recentGallery.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={13} color="#a855f7" />
            近期出图 · 一键收入水晶展柜
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
            {recentGallery.map((g) => {
              const collected = vaultedPathSet.has(g.fullPath.toLowerCase());
              return (
                <CrystalCard
                  key={g.fullPath}
                  rarity={collected ? 'prism' : 'crystal'}
                  tiltMax={6}
                  onClick={() => void handleQuickAddArtwork(g)}
                  style={{ cursor: 'pointer', padding: 8 }}
                >
                  <div style={{ width: '100%', aspectRatio: '3 / 4', borderRadius: 10, overflow: 'hidden', background: 'var(--glass-well)', position: 'relative' }}>
                    {renderMedia(g.fullPath, g.filename)}
                    <span
                      className={`vault-rarity-badge ${collected ? 'r-prism' : 'r-crystal'}`}
                      style={{ position: 'absolute', bottom: 6, right: 6 }}
                    >
                      {collected ? '★ 已在柜' : '+ 入柜'}
                    </span>
                  </div>
                  <div style={{ fontSize: 10.5, marginTop: 6, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {g.filename}
                  </div>
                </CrystalCard>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
