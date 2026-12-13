import React, { useState } from 'react';
import { ChevronLeft, FolderHeart, Plus, Presentation, Trash2 } from 'lucide-react';
import type { VaultAlbumItem, VaultArtworkItem } from '../../../shared/types';
import { CrystalCard } from '../CrystalCard';
import type { VaultProps, VaultMedia } from '../VaultView';


type Props = Pick<VaultProps, 'vault' | 'onVaultChanged' | 'onNotify'> & {
  sortedArtworks: VaultArtworkItem[];
  renderMedia: VaultMedia;
  startTour: (list: VaultArtworkItem[], index: number) => void;
};

export const VaultAlbumsTab: React.FC<Props> = ({
  vault,
  onVaultChanged,
  onNotify,
  sortedArtworks,
  renderMedia,
  startTour
}) => {
  // Curated Albums state
  const [activeAlbumId, setActiveAlbumId] = useState<string | null>(null);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [newAlbumSub, setNewAlbumSub] = useState('');
  const albums = vault.albums || [];
  const activeAlbum = albums.find((a) => a.id === activeAlbumId) || null;
  const handleCreateAlbum = async () => {
    const name = newAlbumName.trim();
    if (!name) return;
    const nextAlbum: VaultAlbumItem = {
      id: `album_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name,
      subtitle: newAlbumSub.trim() || '自定义主题策展画集',
      accent: ['#38bdf8', '#34d399', '#a855f7', '#f472b6'][albums.length % 4],
      artworkIds: [],
      createdAt: Date.now()
    };
    const next = await window.workbench.saveVault({
      ...vault,
      albums: [nextAlbum, ...albums]
    });
    onVaultChanged(next);
    setNewAlbumName('');
    setNewAlbumSub('');
    setActiveAlbumId(nextAlbum.id);
    onNotify(`已新建主题画集「${name}」`);
  };

  const handleDeleteAlbum = async (albumId: string) => {
    const next = await window.workbench.saveVault({
      ...vault,
      albums: albums.filter((a) => a.id !== albumId)
    });
    onVaultChanged(next);
    if (activeAlbumId === albumId) setActiveAlbumId(null);
    onNotify('已删除画集（画作原件保留在典藏展柜）');
  };

  const handleToggleArtworkInAlbum = async (albumId: string, artworkId: string) => {
    const nextAlbums = albums.map((a) => {
      if (a.id !== albumId) return a;
      const exists = a.artworkIds.includes(artworkId);
      return {
        ...a,
        artworkIds: exists ? a.artworkIds.filter((id) => id !== artworkId) : [artworkId, ...a.artworkIds]
      };
    });
    const next = await window.workbench.saveVault({ ...vault, albums: nextAlbums });
    onVaultChanged(next);
  };


  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card crystal-surface" style={{ padding: 14, display: 'flex', flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <FolderHeart size={16} color="#f472b6" />
        <input
          className="input"
          style={{ width: 190 }}
          value={newAlbumName}
          onChange={(e) => setNewAlbumName(e.target.value)}
          placeholder="新建画集名称（如 流彩4K）"
        />
        <input
          className="input"
          style={{ flex: 1, minWidth: 180 }}
          value={newAlbumSub}
          onChange={(e) => setNewAlbumSub(e.target.value)}
          placeholder="策展副标题 / 风格主题简介（可选）"
        />
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleCreateAlbum()}>
          <Plus size={12} /> 新建主题画集
        </button>
      </div>

      {activeAlbum ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button type="button" className="btn btn-sm" onClick={() => setActiveAlbumId(null)}>
                <ChevronLeft size={12} /> 返回画集列表
              </button>
              <strong style={{ fontSize: 15 }}>{activeAlbum.name}</strong>
              <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{activeAlbum.subtitle}</span>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {activeAlbum.artworkIds.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    const list = sortedArtworks.filter((a) => activeAlbum.artworkIds.includes(a.id));
                    if (list.length > 0) {
                      startTour(list, 0);
                    }
                  }}
                >
                  <Presentation size={12} /> 本画集全屏巡礼
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={() => void handleDeleteAlbum(activeAlbum.id)}>
                <Trash2 size={12} /> 删除画集
              </button>
            </div>
          </div>

          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
            点击下方典藏画作即可收入或移出本画集（已收录 {activeAlbum.artworkIds.length} 幅）：
          </div>

          <div className="vault-artwork-grid">
            {sortedArtworks.map((art) => {
              const inside = activeAlbum.artworkIds.includes(art.id);
              return (
                <CrystalCard
                  key={art.id}
                  rarity={inside ? 'prism' : 'crystal'}
                  tiltMax={8}
                  style={{ cursor: 'pointer', opacity: inside ? 1 : 0.72 }}
                  onClick={() => void handleToggleArtworkInAlbum(activeAlbum.id, art.id)}
                >
                  <div className="vault-frame-wrap">
                    <div className="vault-frame-media">
                      {renderMedia(art.fullPath, art.title)}
                      <span
                        className={`vault-rarity-badge ${inside ? 'r-prism' : 'r-crystal'}`}
                        style={{ position: 'absolute', bottom: 8, right: 8 }}
                      >
                        {inside ? '★ 已入本集' : '+ 加入本集'}
                      </span>
                    </div>
                  </div>
                  <div className="vault-plaque">
                    <strong style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {art.title}
                    </strong>
                  </div>
                </CrystalCard>
              );
            })}
          </div>
        </div>
      ) : albums.length === 0 ? (
        <div className="card crystal-surface" style={{ padding: '28px 20px', alignItems: 'center', textAlign: 'center', gap: 8 }}>
          <FolderHeart size={30} color="#f472b6" />
          <div style={{ fontSize: 14, fontWeight: 700 }}>还没有自定义主题画集</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            在上方输入画集名（例如「流彩特写4K」「白垩光精选」），即可把典藏画作编成带扇形封面的专属个人画展。
          </div>
        </div>
      ) : (
        <div className="vault-album-grid">
          {albums.map((al) => {
            const covers = al.artworkIds
              .map((id) => sortedArtworks.find((a) => a.id === id))
              .filter((x): x is VaultArtworkItem => Boolean(x))
              .slice(0, 3);
            return (
              <CrystalCard
                key={al.id}
                rarity="prism"
                tiltMax={8}
                style={{ cursor: 'pointer', padding: 14 }}
                onClick={() => setActiveAlbumId(al.id)}
              >
                <div className="vault-corner-tl" />
                <div className="vault-album-fan">
                  {covers.length > 0 ? (
                    covers.map((c, idx) => (
                      <div key={c.id} className={`vault-album-fan-card pos-${idx}`}>
                        {renderMedia(c.fullPath, c.title)}
                      </div>
                    ))
                  ) : (
                    <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>点击编入画作封面</div>
                  )}
                </div>
                <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 13.5 }}>{al.name}</strong>
                  <span className="vault-rarity-badge r-prism">{al.artworkIds.length} 幅</span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 4 }}>{al.subtitle}</div>
              </CrystalCard>
            );
          })}
        </div>
      )}
    </div>
  );
};
