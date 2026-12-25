import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Sparkles, Trash2, UserRound, Wand2, X, Zap } from 'lucide-react';
import type { K2CharacterItem } from '../../../shared/types';
import { CrystalCard } from '../CrystalCard';
import { SearchableSelect } from '../SearchableSelect';
import type { VaultProps, VaultMedia } from '../VaultView';

const STANDEE_AURA_COLORS = [
  { name: '极光冰蓝', hex: '#38bdf8' },
  { name: '翡翠星辉', hex: '#34d399' },
  { name: '霓虹紫晶', hex: '#a855f7' },
  { name: '樱绯蔷薇', hex: '#f472b6' },
  { name: '鎏金琥珀', hex: '#fbbf24' },
  { name: '赤焰绯红', hex: '#fb7185' }
];

function k2CharThumbUrl(charId: string, thumb?: string): string {
  if (thumb && thumb.trim()) return thumb;
  return `neko-media://k2-thumb/char/${encodeURIComponent(charId)}`;
}


type Props = Pick<VaultProps, 'vault' | 'customRecipes' | 'modelScan' | 'onVaultChanged' | 'onApplyK2CharToStudio' | 'onNotify'> & {
  renderMedia: VaultMedia;
};

const StandeeThumb: React.FC<{ src: string; name: string; accent?: string }> = ({ src, name, accent }) => {
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [src]);
  if (broken || !src) {
    const ch = (name || '?').trim().slice(0, 1);
    return (
      <div className="vault-standee-fallback">
        <div
          className="vault-standee-fallback-char"
          style={accent ? { boxShadow: `0 0 18px ${accent}` } : undefined}
        >
          {ch}
        </div>
        <span style={{ fontSize: 10.5, opacity: 0.85, lineHeight: 1.25 }}>{name}</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={name}
      loading="lazy"
      style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top', display: 'block' }}
      onError={() => setBroken(true)}
    />
  );
};

export const VaultCharactersTab: React.FC<Props> = ({
  vault,
  customRecipes,
  modelScan,
  onVaultChanged,
  onApplyK2CharToStudio,
  onNotify,
  renderMedia
}) => {
  const loraNames = useMemo(() => Array.from(new Set((modelScan?.items || [])
    .filter((m) => m.category === 'loras').map((m) => m.relativePath))), [modelScan]);

  const updateBinding = async (id: string, name: string, strength = 0.75) => {
    const characters = vault.characters.map((ch) => ch.id === id
      ? { ...ch, preferredLora: name || undefined, preferredLoraStrength: strength } : ch);
    onVaultChanged(await window.workbench.saveVault({ ...vault, characters }));
  };

  // Character picker modal state
  const [charModalOpen, setCharModalOpen] = useState(false);
  const [charQuery, setCharQuery] = useState('');
  const [charResults, setCharResults] = useState<K2CharacterItem[]>([]);
  const [charLoading, setCharLoading] = useState(false);

  // Character standee multi-select & batch series queue
  const [selectedCharIds, setSelectedCharIds] = useState<string[]>([]);
  const [batchPresetId, setBatchPresetId] = useState<string>('builtin-k2-editorial-chalk');
  const [batchMotifId, setBatchMotifId] = useState<string>('k2s_cx_022');
  const [batchAspect, setBatchAspect] = useState<string>('3:4');
  const [batchRecipeId, setBatchRecipeId] = useState<string>('__per_char__');
  const [batchSeedText, setBatchSeedText] = useState<string>('-1');
  const [batchQueuing, setBatchQueuing] = useState(false);

  const toggleSelectStandee = (charId: string) => {
    setSelectedCharIds((prev) =>
      prev.includes(charId) ? prev.filter((id) => id !== charId) : [...prev, charId]
    );
  };

  const handleSetCharacterRecipe = async (id: string, recipeId: string) => {
    const nextChars = vault.characters.map((c) =>
      c.id === id ? { ...c, preferredRecipeId: recipeId || undefined } : c
    );
    const saved = await window.workbench.saveVault({ ...vault, characters: nextChars });
    onVaultChanged(saved);
    const recName = customRecipes.find((r) => r.id === recipeId)?.name;
    onNotify(recName ? `已为角色绑定专属配方「${recName}」` : '已取消角色专属配方绑定');
  };

  const handleBatchGenerateSelected = async () => {
    const targets = vault.characters.filter((c) => selectedCharIds.includes(c.charId));
    if (targets.length === 0 || batchQueuing) return;
    setBatchQueuing(true);
    try {
      const globalRecipe =
        batchRecipeId && batchRecipeId !== '__per_char__' && batchRecipeId !== '__none__'
          ? customRecipes.find((r) => r.id === batchRecipeId) || null
          : null;
      const parsedSeed = Number(batchSeedText.trim());
      const seed = Number.isFinite(parsedSeed) && parsedSeed >= 0 ? Math.floor(parsedSeed) : -1;

      const res = await window.workbench.batchGenerateVaultCharacters({
        presetId: batchPresetId,
        motifId: batchMotifId.trim() || 'k2s_cx_022',
        aspect: batchAspect,
        seed,
        recipe: globalRecipe,
        characters: targets.map((c) => ({
          charId: c.charId,
          name: c.name,
          costume: c.preferredCostume,
          preferredLora: c.preferredLora,
          preferredLoraStrength: c.preferredLoraStrength ?? 0.75,
          recipe:
            batchRecipeId === '__per_char__' && c.preferredRecipeId
              ? customRecipes.find((r) => r.id === c.preferredRecipeId) || null
              : globalRecipe
        }))
      });
      onNotify(`已成功提交 ${res.queuedCount} 位角色的系列出图队列！可在右上角「队列」查看进度`);
    } catch (err) {
      onNotify(`批量系列出图失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBatchQueuing(false);
    }
  };

  useEffect(() => {
    if (!charModalOpen) return;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      setCharLoading(true);
      try {
        const res = await window.workbench.queryK2Chars({ q: charQuery, limit: 36 });
        if (!cancelled) setCharResults(res.items || []);
      } catch {
        if (!cancelled) setCharResults([]);
      } finally {
        if (!cancelled) setCharLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [charModalOpen, charQuery]);

  const handleSetCharacterAccent = async (charEntryId: string, hex: string) => {
    const nextChars = vault.characters.map((c) => (c.id === charEntryId ? { ...c, accent: hex } : c));
    const next = await window.workbench.saveVault({ ...vault, characters: nextChars });
    onVaultChanged(next);
  };


  return (
    <>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <span style={{ fontSize: 12.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <UserRound size={14} color="#ec4899" />
          角色亚克力立牌玻璃展柜（{vault.characters.length} 位）
          {selectedCharIds.length > 0 && (
            <span className="pill pill-violet" style={{ fontSize: 10 }}>
              已选 {selectedCharIds.length} 位
            </span>
          )}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {vault.characters.length > 0 && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  setSelectedCharIds(
                    selectedCharIds.length === vault.characters.length
                      ? []
                      : vault.characters.map((c) => c.charId)
                  )
                }
              >
                {selectedCharIds.length === vault.characters.length ? '取消全选' : '全选立牌'}
              </button>
              {selectedCharIds.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setSelectedCharIds([])}
                >
                  清空选择
                </button>
              )}
            </>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setCharModalOpen(true)}>
            <Plus size={12} /> 收藏 K2 角色立牌
          </button>
        </div>
      </div>

      {selectedCharIds.length > 0 && (
        <div className="vault-batch-bar">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 700 }}>
              <Sparkles size={14} color="#f472b6" />
              <span>角色系列批量出图（已选 {selectedCharIds.length} 位角色）</span>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={batchQueuing}
              onClick={() => void handleBatchGenerateSelected()}
            >
              <Zap size={12} /> {batchQueuing ? '正在提交队列...' : `批量排队出图 (${selectedCharIds.length} 张)`}
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', fontSize: 11.5 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ color: 'var(--text-secondary)' }}>预设</span>
              <select
                className="select"
                style={{ width: 165, padding: '4px 8px', fontSize: 11.5 }}
                value={batchPresetId}
                onChange={(e) => setBatchPresetId(e.target.value)}
              >
                <option value="builtin-k2-editorial-chalk">K2 白垩光标准档</option>
                <option value="builtin-k2-editorial-graphic">K2 平面设计档</option>
              </select>
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ color: 'var(--text-secondary)' }}>场景母题</span>
              <input
                className="input"
                style={{ width: 150, padding: '4px 8px', fontSize: 11.5 }}
                value={batchMotifId}
                onChange={(e) => setBatchMotifId(e.target.value)}
                placeholder="如 k2s_cx_022"
              />
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ color: 'var(--text-secondary)' }}>画幅</span>
              <select
                className="select"
                style={{ width: 78, padding: '4px 8px', fontSize: 11.5 }}
                value={batchAspect}
                onChange={(e) => setBatchAspect(e.target.value)}
              >
                <option value="3:4">3:4</option>
                <option value="9:16">9:16</option>
                <option value="2:3">2:3</option>
                <option value="1:1">1:1</option>
                <option value="16:9">16:9</option>
              </select>
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ color: 'var(--text-secondary)' }}>画风配方</span>
              <select
                className="select"
                style={{ width: 170, padding: '4px 8px', fontSize: 11.5 }}
                value={batchRecipeId}
                onChange={(e) => setBatchRecipeId(e.target.value)}
              >
                <option value="__per_char__">按各角色绑定配方</option>
                <option value="__none__">使用预设默认 LoRA</option>
                {customRecipes.map((r) => (
                  <option key={r.id} value={r.id}>
                    统一：{r.name}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ color: 'var(--text-secondary)' }}>Seed</span>
              <input
                className="input"
                style={{ width: 92, padding: '4px 8px', fontSize: 11.5 }}
                value={batchSeedText}
                onChange={(e) => setBatchSeedText(e.target.value)}
                title="-1 为随机递增，填正整数则全部角色同 Seed 对照"
                placeholder="-1 随机"
              />
            </label>
          </div>
        </div>
      )}

      <div className="vault-shelf-unit">
        <div className="vault-standee-grid">
          {vault.characters.map((ch) => {
            const isChecked = selectedCharIds.includes(ch.charId);
            const boundRecipe = ch.preferredRecipeId
              ? customRecipes.find((r) => r.id === ch.preferredRecipeId) || null
              : null;
            return (
            <CrystalCard
              key={ch.id}
              rarity={isChecked ? 'prism' : 'amethyst'}
              tiltMax={10}
              style={{ ['--standee-accent' as string]: ch.accent || '#8b5cf6' }}
            >
              <button
                type="button"
                className={`standee-select-check ${isChecked ? 'checked' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleSelectStandee(ch.charId);
                }}
                title={isChecked ? '取消勾选此立牌' : '勾选此立牌加入批量系列出图'}
              >
                {isChecked ? '✓' : ''}
              </button>
              <div className="vault-pedestal-spotlight" />
              <div className="vault-standee-stage">
                <div
                  className="vault-standee-cutout"
                  style={{ cursor: 'pointer' }}
                  onClick={() => toggleSelectStandee(ch.charId)}
                  title="点击勾选/取消批量系列出图"
                >
                  <StandeeThumb src={k2CharThumbUrl(ch.charId, ch.thumb)} name={ch.name} accent={ch.accent} />
                </div>
                <div className="vault-standee-pedestal" />

                <div style={{ marginTop: 10, textAlign: 'center', width: '100%' }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{ch.name}</div>
                  <div style={{ fontSize: 10.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {ch.work || ch.charId}
                  </div>
                  <div className="standee-aura-dots" title="切换角色专属底座应援光色">
                    {STANDEE_AURA_COLORS.map((col) => (
                      <button
                        key={col.hex}
                        type="button"
                        className={`standee-aura-dot ${(ch.accent || '#8b5cf6').toLowerCase() === col.hex ? 'active' : ''}`}
                        style={{ background: col.hex }}
                        title={col.name}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleSetCharacterAccent(ch.id, col.hex);
                        }}
                      />
                    ))}
                  </div>
                  {customRecipes.length > 0 && (
                    <div style={{ marginTop: 8 }}>
                      <select
                        className="select"
                        style={{ width: '100%', padding: '3px 6px', fontSize: 10.5 }}
                        value={ch.preferredRecipeId || ''}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => void handleSetCharacterRecipe(ch.id, e.target.value)}
                        title="为该角色绑定专属画风配方，带入出图或批量出图时自动套用"
                      >
                        <option value="">偏好配方：跟随默认</option>
                        {customRecipes.map((r) => (
                          <option key={r.id} value={r.id}>
                            配方：{r.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="vault-character-binding" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                    <span style={{ textAlign: 'left' }}>绑定人物 LoRA</span>
                    <SearchableSelect
                      value={ch.preferredLora || ''}
                      options={loraNames}
                      compact
                      minSearchThreshold={8}
                      emptyOptionLabel="不绑定"
                      currentMissingLabel="已绑定（当前不可见）"
                      searchPlaceholder="搜索人物 LoRA..."
                      onChange={(val) => void updateBinding(ch.id, val, ch.preferredLoraStrength)}
                    />
                  </div>
                  {ch.preferredLora && (
                    <label className="vault-character-binding">
                      人物权重
                      <input key={ch.preferredLora} className="input" type="number"
                        min={0} max={2} step={0.05} defaultValue={ch.preferredLoraStrength ?? 0.75}
                        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                        onBlur={(e) => {
                          const value = e.currentTarget.valueAsNumber;
                          const strength = Number.isFinite(value) ? Math.max(0, Math.min(2, value)) : 0.75;
                          e.currentTarget.value = String(strength);
                          if (strength !== (ch.preferredLoraStrength ?? 0.75)) {
                            void updateBinding(ch.id, ch.preferredLora || '', strength);
                          }
                        }} />
                    </label>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 6, marginTop: 10, width: '100%' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => onApplyK2CharToStudio(ch, boundRecipe)}
                    title={boundRecipe ? `带入角色并自动装备「${boundRecipe.name}」` : '带入 K2 创作页'}
                  >
                    <Wand2 size={11} /> {boundRecipe ? '带入+配方' : '带入出图'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={async () => {
                      const res = await window.workbench.toggleVaultCharacter({
                        charId: ch.charId,
                        name: ch.name
                      });
                      setSelectedCharIds((prev) => prev.filter((id) => id !== ch.charId));
                      onVaultChanged(res.vault);
                      onNotify(`已撤下立牌：${ch.name}`);
                    }}
                    title="移出展台"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            </CrystalCard>
            );
          })}
        </div>
        {/* Physical Illuminated Crystal Glass Shelf Ledge */}
        <div className="vault-shelf-ledge" aria-hidden="true" />
      </div>
    </div>
{/* ================= K2 CHARACTER STANDEE PICKER MODAL ================= */}
{charModalOpen && (
  <div className="modal-backdrop" onClick={() => setCharModalOpen(false)}>
    <div
      className="modal-panel"
      style={{ width: 820, maxWidth: '92vw', height: '78vh', display: 'flex', flexDirection: 'column' }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="pane-header">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <UserRound size={15} color="#ec4899" /> 收藏 K2 角色亚克力立牌
        </span>
        <button type="button" className="btn btn-sm" onClick={() => setCharModalOpen(false)}>
          <X size={13} /> 关闭
        </button>
      </div>
      <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border-glow)' }}>
        <input
          className="input"
          value={charQuery}
          onChange={(e) => setCharQuery(e.target.value)}
          placeholder="搜索角色中文名、作品或英文 ID（如 鸣潮 / 明日方舟 / miku）..."
        />
      </div>
      <div className="pane-scroll" style={{ padding: 14 }}>
        {charLoading ? (
          <div style={{ color: 'var(--text-tertiary)', padding: 20 }}>正在检索 2,455 位角色立绘…</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(126px, 1fr))', gap: 10 }}>
            {charResults.map((c) => {
              const added = vault.characters.some((vc) => vc.charId.toLowerCase() === c.id.toLowerCase());
              return (
                <CrystalCard
                  key={c.id}
                  rarity={added ? 'prism' : 'crystal'}
                  tiltMax={6}
                  style={{ padding: 7, cursor: 'pointer' }}
                  onClick={async () => {
                    const res = await window.workbench.toggleVaultCharacter({
                      charId: c.id,
                      name: c.zh || c.id,
                      work: c.workZh || c.workEn || '',
                      thumb: c.thumb || ''
                    });
                    onVaultChanged(res.vault);
                    onNotify(res.added ? `已收藏角色立牌：${c.zh || c.id}` : `已移出立牌：${c.zh || c.id}`);
                  }}
                >
                  <div style={{ width: '100%', aspectRatio: '3 / 4', borderRadius: 8, overflow: 'hidden', background: 'var(--glass-well)' }}>
                    <StandeeThumb src={k2CharThumbUrl(c.id, c.thumb)} name={c.zh || c.id} />
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 600, marginTop: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.zh || c.id}
                  </div>
                  <div style={{ fontSize: 9.5, color: 'var(--text-tertiary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {added ? '★ 已陈列' : c.workZh || c.workEn || ''}
                  </div>
                </CrystalCard>
              );
            })}
          </div>
        )}
      </div>
    </div>
  </div>
)}
    </>
  );
};
