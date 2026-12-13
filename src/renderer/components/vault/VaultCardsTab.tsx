import React, { useState, useMemo } from 'react';
import { BookOpen, Layers, Search, Star, Wand2 } from 'lucide-react';
import { CrystalCard } from '../CrystalCard';
import type { VaultProps } from '../VaultView';

const LORA_STYLE_HINTS: Record<string, { label: string; note: string; sweet: [number, number] }> = {
  'light_c1-st7000.safetensors': { label: 'Light 淡雅低饱和', note: '粉彩低饱和清透基调', sweet: [0.35, 0.6] },
  'Krea2Rella_c1-st8000.safetensors': { label: 'Rella 柔和厚涂', note: '细腻柔光与优雅人物', sweet: [0.4, 0.65] },
  'KREA_MIDJ_1.safetensors': { label: '电影混血', note: '强构图张力与电影氛围', sweet: [0.4, 0.6] },
  'z3zz4-k2-5_c1-st6000.safetensors': { label: 'Z3zz4 平衡笔触', note: '百搭线条与色块层次', sweet: [0.4, 0.65] },
  'BArtstyle-KREA2-V2-1024.safetensors': { label: 'BA 纯正二次元', note: '明快游戏立绘线稿', sweet: [0.55, 0.8] },
  'krea2_gloss_anime_style_v2.safetensors': { label: '亮面二次元高光', note: '通透高光与强质感', sweet: [0.55, 0.78] },
  'krea2_darkbrush.safetensors': { label: '官方·暗色锐墨线', note: '浓墨笔触与强明暗反差', sweet: [0.55, 0.75] },
  'krea2_softwatercolor.safetensors': { label: '官方·柔和水彩', note: '温润纸纹与通透水彩', sweet: [0.55, 0.75] },
  'krea2_sunsetblur.safetensors': { label: '日落虚焦逆光', note: '温暖金色逆光空气感', sweet: [0.45, 0.68] },
  'kazutake-hazano_k2_v1.safetensors': { label: '细密排线厚涂', note: '古典插画排线刻画', sweet: [0.55, 0.75] },
  'Krea_2_in_real_krea2_3320272_epoch_20.safetensors': { label: '真人写实质感', note: '自然皮肤与实拍光影', sweet: [0.45, 0.7] }
};

type Props = Pick<VaultProps, 'vault' | 'customRecipes' | 'modelScan' | 'onVaultChanged' | 'onApplyRecipeToStudio' | 'onNotify'>;

export const VaultCardsTab: React.FC<Props> = ({
  vault,
  customRecipes,
  modelScan,
  onVaultChanged,
  onApplyRecipeToStudio,
  onNotify
}) => {
  // LoRA search
  const [loraQuery, setLoraQuery] = useState('');

  const localLoras = useMemo(() => {
    const items = (modelScan?.items || []).filter((m) => m.category === 'loras');
    const q = loraQuery.trim().toLowerCase();
    return items
      .filter((m) => !q || m.name.toLowerCase().includes(q))
      .sort((a, b) => {
        const fa = vault.featuredLoras.includes(a.name) ? 1 : 0;
        const fb = vault.featuredLoras.includes(b.name) ? 1 : 0;
        if (fa !== fb) return fb - fa;
        return a.name.localeCompare(b.name);
      });
  }, [modelScan, loraQuery, vault.featuredLoras]);

  const handleEquipSingleLora = (loraName: string) => {
    const hint = LORA_STYLE_HINTS[loraName];
    const strength = hint ? Number(((hint.sweet[0] + hint.sweet[1]) / 2).toFixed(2)) : 0.6;
    onApplyRecipeToStudio({
      id: `vault_lora_${loraName}`,
      name: hint?.label || loraName.replace(/\.safetensors$/i, ''),
      targetFamily: 'krea2',
      description: '从收藏室装备的单支水晶 LoRA',
      items: [{ index: 1, lora: loraName, strength }]
    });
    onNotify(`已将「${hint?.label || loraName}」装备到创作页`);
  };


  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <BookOpen size={14} color="#a855f7" />
          典藏画风配方卡（{customRecipes.length} 套）
        </div>
        {customRecipes.length === 0 ? (
          <div className="card" style={{ padding: 16, fontSize: 12, color: 'var(--text-secondary)' }}>
            暂无已保存配方，可在创作页或「方案」页保存你的专属配方。
          </div>
        ) : (
          <div className="vault-lora-grid">
            {customRecipes.map((rec) => (
              <CrystalCard key={rec.id} rarity="prism" tiltMax={7} style={{ padding: 14 }}>
                <div className="vault-corner-tl" />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: 13 }}>{rec.name}</span>
                  <span className="vault-rarity-badge r-prism">配方 · {rec.items.length} 支</span>
                </div>
                <p style={{ margin: '8px 0', fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {rec.description || '自定义多 LoRA 组合方案'}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 12 }}>
                  {rec.items.map((it, idx) => (
                    <span key={`${it.lora}_${idx}`} className="pill pill-violet" style={{ fontSize: 10 }}>
                      {it.lora.replace(/\.safetensors$/i, '')} · {it.strength}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ marginTop: 'auto', width: '100%', justifyContent: 'center' }}
                  onClick={() => onApplyRecipeToStudio(rec)}
                >
                  <Wand2 size={12} /> 装备此水晶配方进创作页
                </button>
              </CrystalCard>
            ))}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Layers size={14} color="#38bdf8" />
            本机 LoRA 立体卡册（{localLoras.length} 支）
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 9, background: 'var(--glass-input)', border: '1px solid var(--border-glow)' }}>
            <Search size={12} color="var(--text-tertiary)" />
            <input
              type="text"
              value={loraQuery}
              onChange={(e) => setLoraQuery(e.target.value)}
              placeholder="筛选 LoRA 名称..."
              style={{ background: 'transparent', border: 'none', outline: 'none', color: 'var(--text-primary)', fontSize: 11.5, width: 160 }}
            />
          </div>
        </div>

        <div className="vault-lora-grid">
          {localLoras.map((m) => {
            const featured = vault.featuredLoras.includes(m.name);
            const hint = LORA_STYLE_HINTS[m.name];
            const [sMin, sMax] = hint?.sweet || [0.45, 0.75];
            return (
              <CrystalCard key={m.fullPath} rarity={featured ? 'gold' : 'crystal'} tiltMax={7} style={{ padding: 13 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {hint?.label || m.name.replace(/\.safetensors$/i, '')}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-tertiary)', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {m.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '3px 6px' }}
                    onClick={async () => {
                      const next = await window.workbench.toggleVaultFeaturedLora(m.name);
                      onVaultChanged(next);
                    }}
                    title={featured ? '取消鎏金收藏' : '标记为鎏金收藏卡'}
                  >
                    <Star size={12} color={featured ? '#fbbf24' : 'var(--text-tertiary)'} fill={featured ? '#fbbf24' : 'none'} />
                  </button>
                </div>

                <div style={{ fontSize: 11, color: 'var(--text-secondary)', margin: '8px 0' }}>
                  {hint?.note || `本地模型文件 · ${(m.sizeBytes / 1024 / 1024).toFixed(0)} MB`}
                </div>

                <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-tertiary)' }}>
                    <span>推荐权重甜区</span>
                    <span style={{ fontFamily: 'monospace', color: 'var(--text-primary)' }}>
                      {sMin.toFixed(2)} – {sMax.toFixed(2)}
                    </span>
                  </div>
                  <div className="vault-sweet-track">
                    <div
                      className="vault-sweet-zone"
                      style={{
                        left: `${(sMin / 1.2) * 100}%`,
                        width: `${((sMax - sMin) / 1.2) * 100}%`
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ width: '100%', justifyContent: 'center', marginTop: 4 }}
                    onClick={() => handleEquipSingleLora(m.name)}
                  >
                    <Wand2 size={11} /> 装备到创作页
                  </button>
                </div>
              </CrystalCard>
            );
          })}
        </div>
      </div>
    </div>
  );
};
