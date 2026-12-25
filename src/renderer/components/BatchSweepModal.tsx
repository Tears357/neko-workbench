import React, { useEffect, useMemo, useState } from 'react';
import { Dices, FlaskConical, Layers, Play, Sliders, X } from 'lucide-react';
import type {
  CustomRecipe,
  EditableControl,
  PowerLoraSlot,
  WorkflowOverrides
} from '../../shared/types';

interface Props {
  open: boolean;
  onClose: () => void;
  rawWorkflow: unknown;
  controls: EditableControl[];
  overrides: WorkflowOverrides;
  prepareQueueOverrides: () => Promise<WorkflowOverrides>;
  customRecipes: CustomRecipe[];
  isComfyConnected: boolean;
  onNotify: (msg: string) => void;
}

function getInitialSeed(controls: EditableControl[], overrides: WorkflowOverrides): number {
  for (const c of controls) {
    if (c.kind === 'sampler') {
      const v = overrides[c.nodeId]?.seed ?? c.seed;
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return Math.floor(v);
    }
    if (c.kind === 'seed') {
      const v = overrides[c.nodeId]?.[c.field] ?? c.seed;
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return Math.floor(v);
    }
  }
  return Math.floor(Math.random() * 1000000000);
}

function parseWeightLadder(text: string): number[] {
  const raw = text
    .split(/[,，;\s]+/)
    .filter(Boolean)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n >= -2 && n <= 3);
  const uniq: number[] = [];
  for (const n of raw) {
    const rounded = Math.round(n * 1000) / 1000;
    if (!uniq.includes(rounded)) uniq.push(rounded);
  }
  return uniq.slice(0, 10);
}

export const BatchSweepModal: React.FC<Props> = ({
  open,
  onClose,
  rawWorkflow,
  controls,
  overrides,
  prepareQueueOverrides,
  customRecipes,
  isComfyConnected,
  onNotify
}) => {
  const [mode, setMode] = useState<'lora_weight' | 'recipes'>('lora_weight');
  const [lockedSeed, setLockedSeed] = useState<string>('');
  const [selectedLoraKey, setSelectedLoraKey] = useState<string>('');
  const [loraSearch, setLoraSearch] = useState<string>('');
  const [weightText, setWeightText] = useState<string>('0.3, 0.5, 0.7, 0.9');
  const [selectedRecipeIds, setSelectedRecipeIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loraPanelCtrl = useMemo(
    () =>
      controls.find(
        (c): c is Extract<EditableControl, { kind: 'lora_panel' }> => c.kind === 'lora_panel'
      ) || null,
    [controls]
  );

  const singleLoraControls = useMemo(
    () =>
      controls.filter(
        (c): c is Extract<EditableControl, { kind: 'lora_single' }> => c.kind === 'lora_single'
      ),
    [controls]
  );

  const activeSlots: PowerLoraSlot[] = useMemo(() => {
    if (!loraPanelCtrl) return [];
    const cur = overrides.loraPanels?.[loraPanelCtrl.nodeId] ?? loraPanelCtrl.slots;
    return cur.filter((s) => s.lora && s.lora.trim());
  }, [loraPanelCtrl, overrides.loraPanels]);

  const loraChoices = useMemo(() => {
    const out: Array<{ key: string; label: string; enabled: boolean; currentStrength: number }> = [];
    if (loraPanelCtrl) {
      for (const s of activeSlots) {
        out.push({
          key: `panel:${loraPanelCtrl.nodeId}:${s.index}`,
          label: `${s.lora.replace(/\.safetensors$/i, '')}（当前 ${s.strength}${s.on ? '' : ' · 未启'}）`,
          enabled: s.on,
          currentStrength: s.strength
        });
      }
    }
    for (const sc of singleLoraControls) {
      const name = String(overrides[sc.nodeId]?.lora_name ?? sc.loraName);
      const str = Number(overrides[sc.nodeId]?.strength_model ?? sc.strengthModel);
      out.push({
        key: `single:${sc.nodeId}`,
        label: `${name.replace(/\.safetensors$/i, '')}（当前 ${str}）`,
        enabled: str > 0,
        currentStrength: str
      });
    }
    return out;
  }, [loraPanelCtrl, activeSlots, singleLoraControls, overrides]);

  useEffect(() => {
    if (!open) return;
    setLockedSeed(String(getInitialSeed(controls, overrides)));
    const firstOn = loraChoices.find((c) => c.enabled) || loraChoices[0];
    setSelectedLoraKey(firstOn ? firstOn.key : '');
    if (selectedRecipeIds.length === 0 && customRecipes.length > 0) {
      setSelectedRecipeIds(customRecipes.slice(0, Math.min(3, customRecipes.length)).map((r) => r.id));
    }
  }, [open]);

  if (!open) return null;

  const weights = parseWeightLadder(weightText);
  const seedNum = (() => {
    const n = Number(lockedSeed.trim());
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : Math.floor(Math.random() * 1000000000);
  })();

  const buildSeedLockedBase = async (): Promise<WorkflowOverrides> => {
    const next = await prepareQueueOverrides();
    for (const c of controls) {
      if (c.kind === 'sampler') {
        next[c.nodeId] = {
          ...(next[c.nodeId] || {}),
          seed: seedNum,
          control_after_generate: 'fixed'
        };
      } else if (c.kind === 'seed') {
        next[c.nodeId] = {
          ...(next[c.nodeId] || {}),
          [c.field]: seedNum,
          control_after_generate: 'fixed'
        };
      } else if (c.kind === 'dynamic_node' && c.nodeType === 'K2EditorialBuilder') {
        next[c.nodeId] = {
          ...(next[c.nodeId] || {}),
          每次重随机: false
        };
      }
    }
    return next;
  };

  const handleRunSweep = async () => {
    if (!rawWorkflow || !isComfyConnected || submitting) return;

    if (!lockedSeed.trim() || !Number.isSafeInteger(Number(lockedSeed)) || Number(lockedSeed) < 0) {
      onNotify('请输入有效的非负整数 Seed');
      return;
    }
    if (!controls.some((c) => c.kind === 'sampler' || c.kind === 'seed')) {
      onNotify('当前工作流没有可锁定的 Seed');
      return;
    }
    const picked = customRecipes.filter((r) => selectedRecipeIds.includes(r.id));
    if (mode === 'lora_weight') {
      if (!selectedLoraKey) {
        onNotify('当前工作流没有可测的 LoRA 槽位');
        return;
      }
      if (weights.length === 0) {
        onNotify('请输入至少一个有效权重数值（例如 0.3, 0.5, 0.7）');
        return;
      }
    } else {
      if (picked.length === 0) {
        onNotify('请至少勾选 1 套画风配方进行对照测试');
        return;
      }
      if (!loraPanelCtrl) {
        onNotify('当前工作流未检测到 Power Lora Loader 面板，无法切换多配方');
        return;
      }
    }

    setSubmitting(true);
    try {
      // 上传和布局注入每批只做一次。各组复用同一份锁种子快照，按需复制改动的节点。
      const locked = await buildSeedLockedBase();
      const variants: WorkflowOverrides[] = [];
      if (mode === 'lora_weight') {
        for (const w of weights) {
          const base = { ...locked };
          if (selectedLoraKey.startsWith('panel:') && loraPanelCtrl) {
            const slotIdx = Number(selectedLoraKey.split(':').pop());
            const curSlots = locked.loraPanels?.[loraPanelCtrl.nodeId] ?? loraPanelCtrl.slots;
            base.loraPanels = {
              ...(base.loraPanels || {}),
              [loraPanelCtrl.nodeId]: curSlots.map((s) =>
                s.index === slotIdx
                  ? {
                      ...s,
                      on: true,
                      strength: w,
                      strengthTwo: loraPanelCtrl.loaderKind === 'lora_manager' ? w : s.strengthTwo
                    }
                  : s
              )
            };
          } else if (selectedLoraKey.startsWith('single:')) {
            const nodeId = selectedLoraKey.slice('single:'.length);
            base[nodeId] = {
              ...(base[nodeId] || {}),
              strength_model: w
            };
          }
          variants.push(base);
        }
      } else if (loraPanelCtrl) {
        for (const rec of picked) {
          const base = { ...locked };
          const slots: PowerLoraSlot[] = rec.items.map((it, idx) => ({
            index: idx + 1,
            on: true,
            lora: it.lora,
            strength: it.strength,
            strengthTwo: loraPanelCtrl.loaderKind === 'lora_manager' ? it.strength : null
          }));
          base.loraPanels = {
            ...(base.loraPanels || {}),
            [loraPanelCtrl.nodeId]: slots
          };
          variants.push(base);
        }
      }

      let okCount = 0;
      for (const variant of variants) {
        await window.workbench.queueWorkflow({
          rawWorkflow,
          overrides: variant,
          skipMissingLoras: false
        });
        okCount++;
      }
      onNotify(`已锁定 Seed ${seedNum} 并提交 ${okCount} 组单变量批测任务！可在右上角「队列」实时查看`);
      onClose();
    } catch (err) {
      onNotify(`提交批测队列失败: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel batch-sweep"
        style={{ width: 560, maxWidth: '94vw', padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 15 }}>
            <FlaskConical size={16} color="#a855f7" />
            <span>固定 Seed · 单变量批测台</span>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={13} />
          </button>
        </div>

        <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          保持完全相同的提示词、构图与固定 Seed，仅改变单一变量批量排队出图——完成后可直接到「画廊」开启左右卷帘对比。
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'lora_weight' ? 'btn-primary' : ''}`}
            onClick={() => setMode('lora_weight')}
            style={{ flex: 1, justifyContent: 'center' }}
          >
            <Sliders size={12} /> 单支 LoRA 权重阶梯
          </button>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'recipes' ? 'btn-primary' : ''}`}
            onClick={() => setMode('recipes')}
            style={{ flex: 1, justifyContent: 'center' }}
          >
            <Layers size={12} /> 多画风配方同题对比 ({customRecipes.length})
          </button>
        </div>

        <div className="field" style={{ marginBottom: 0 }}>
          <label>锁定对照 Seed（所有组共用此随机种子）</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              className="input"
              style={{ flex: 1, fontFamily: 'monospace' }}
              value={lockedSeed}
              onChange={(e) => setLockedSeed(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setLockedSeed(String(Math.floor(Math.random() * 1000000000)))}
              title="生成一个新的固定 Seed"
            >
              <Dices size={12} /> 随机锁定
            </button>
          </div>
        </div>

        {mode === 'lora_weight' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>选择要测试的单一 LoRA ({loraChoices.length} 支)</label>
              {loraChoices.length > 6 && (
                <input
                  type="text"
                  className="input"
                  style={{ marginBottom: 6, padding: '4px 8px', fontSize: 11.5 }}
                  placeholder="搜索 LoRA（空格分隔多个关键词）..."
                  value={loraSearch}
                  onChange={(e) => setLoraSearch(e.target.value)}
                />
              )}
              <select
                className="select"
                value={selectedLoraKey}
                onChange={(e) => setSelectedLoraKey(e.target.value)}
              >
                {(() => {
                  const toks = loraSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
                  const filteredChoices = toks.length
                    ? loraChoices.filter((c) => toks.every((t) => c.label.toLowerCase().includes(t)))
                    : loraChoices;
                  if (loraChoices.length === 0) {
                    return <option value="">当前工作流未找到 LoRA 节点</option>;
                  }
                  const hasCur = !selectedLoraKey || filteredChoices.some((c) => c.key === selectedLoraKey);
                  const curChoice = !hasCur ? loraChoices.find((c) => c.key === selectedLoraKey) : undefined;
                  return (
                    <>
                      {curChoice && <option value={curChoice.key}>{curChoice.label} (当前)</option>}
                      {filteredChoices.length === 0 && !curChoice && (
                        <option value="">无匹配 LoRA</option>
                      )}
                      {filteredChoices.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                    </>
                  );
                })()}
              </select>
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label>权重阶梯（英文逗号或空格分隔，最多 10 组）</label>
              <input
                className="input"
                value={weightText}
                onChange={(e) => setWeightText(e.target.value)}
                placeholder="例如 0.3, 0.5, 0.7, 0.9"
              />
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                {[
                  { label: '轻量阶梯 (0.2 / 0.4 / 0.6)', val: '0.2, 0.4, 0.6' },
                  { label: '甜区细测 (0.4 / 0.55 / 0.7)', val: '0.4, 0.55, 0.7' },
                  { label: '全段四档 (0.3 / 0.5 / 0.7 / 0.9)', val: '0.3, 0.5, 0.7, 0.9' }
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="trigger-chip"
                    onClick={() => setWeightText(preset.val)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {weights.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center', fontSize: 11 }}>
                <span style={{ color: 'var(--text-secondary)' }}>将依次排队 {weights.length} 张：</span>
                {weights.map((w) => (
                  <span key={w} className="pill pill-violet">
                    w = {w}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              勾选要同 Seed 横向对比的画风配方（已选 {selectedRecipeIds.length} 套）：
            </div>
            {customRecipes.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-tertiary)', padding: '12px 4px' }}>
                暂无已保存的自定义画风配方，请先在创作页保存几套不同画风配方后再来对比。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 230, overflowY: 'auto' }}>
                {customRecipes.map((rec) => {
                  const checked = selectedRecipeIds.includes(rec.id);
                  return (
                    <label
                      key={rec.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: checked ? 'rgba(168, 85, 247, 0.14)' : 'var(--glass-well)',
                        border: checked ? '1px solid rgba(168, 85, 247, 0.55)' : '1px solid var(--border-glow)',
                        cursor: 'pointer',
                        fontSize: 12
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedRecipeIds((prev) =>
                            prev.includes(rec.id) ? prev.filter((id) => id !== rec.id) : [...prev, rec.id]
                          )
                        }
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600 }}>{rec.name}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-tertiary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {rec.items.map((it) => `${it.lora.replace(/\.safetensors$/i, '')}:${it.strength}`).join(' + ')}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!isComfyConnected || submitting || (mode === 'lora_weight' ? weights.length === 0 || !selectedLoraKey : selectedRecipeIds.length === 0)}
            onClick={() => void handleRunSweep()}
          >
            <Play size={12} />{' '}
            {submitting
              ? '正在排队...'
              : mode === 'lora_weight'
                ? `锁定 Seed 批量出图 (${weights.length} 张)`
                : `锁定 Seed 配方对比 (${selectedRecipeIds.length} 张)`}
          </button>
        </div>
      </div>
    </div>
  );
};
