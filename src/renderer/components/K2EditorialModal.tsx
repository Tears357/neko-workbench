import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, ExternalLink, RefreshCw, Search, Sparkles, Upload, X } from 'lucide-react';
import type {
  K2CatalogResponse,
  K2CharOutfitItem,
  K2CharacterItem,
  K2GitHubUpdateInfo,
  K2MotifItem
} from '../../shared/types';

export const NO_CHAR_ID = '__custom__';

interface K2ApplyPayload {
  charId: string;
  motifId: string;
  aspect: string;
  costume: string;
  item: string;
  noText: boolean;
  overridePrompt?: string;
  customCharacter?: string;
}

interface Props {
  open: boolean;
  hasK2Node: boolean;
  hasPromptTarget?: boolean;
  initialValues?: Partial<K2ApplyPayload>;
  onApplyToNode?: (values: K2ApplyPayload) => void;
  onInjectPrompt: (text: string, summary: string) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const K2EditorialModal: React.FC<Props> = ({
  open,
  hasK2Node,
  hasPromptTarget = true,
  initialValues,
  onApplyToNode,
  onInjectPrompt,
  onClose,
  onNotify
}) => {
  const [catalog, setCatalog] = useState<K2CatalogResponse | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  const [charQuery, setCharQuery] = useState('');
  const [charWork, setCharWork] = useState('');
  const [chars, setChars] = useState<K2CharacterItem[]>([]);
  const [charTotal, setCharTotal] = useState(0);
  const [loadingChars, setLoadingChars] = useState(false);

  const [branchFilter, setBranchFilter] = useState('all');
  const [aspectFilter, setAspectFilter] = useState('all');
  const [motifQuery, setMotifQuery] = useState('');

  const [selectedChar, setSelectedChar] = useState<K2CharacterItem | null>(null);
  const [selectedCharId, setSelectedCharId] = useState(initialValues?.charId || 'miku');
  const [customCharacter, setCustomCharacter] = useState(initialValues?.customCharacter || '');
  const [selectedMotifId, setSelectedMotifId] = useState(initialValues?.motifId || '');
  const [aspect, setAspect] = useState(initialValues?.aspect || '3:4');
  const [outfitChoice, setOutfitChoice] = useState('auto');
  const [noText, setNoText] = useState(Boolean(initialValues?.noText));
  const [charOutfits, setCharOutfits] = useState<K2CharOutfitItem[]>([]);

  const [building, setBuilding] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<K2GitHubUpdateInfo | null>(null);

  const initialValuesRef = useRef(initialValues);
  initialValuesRef.current = initialValues;
  const wasOpenRef = useRef(false);

  const loadCatalog = useCallback(
    async (options?: { force?: boolean; silent?: boolean }) => {
      if (!options?.silent && (!catalog?.installed || options?.force)) {
        setLoadingCatalog(true);
      }
      try {
        const res = await window.workbench.getK2Catalog();
        setCatalog(res);
      } finally {
        setLoadingCatalog(false);
      }
    },
    [catalog?.installed]
  );

  const loadChars = useCallback(
    async (q: string, work: string, offset: number, append: boolean) => {
      setLoadingChars(true);
      try {
        const res = await window.workbench.queryK2Chars({ q, work, offset, limit: 60 });
        setCharTotal(res.total);
        setChars((prev) => (append ? [...prev, ...res.items] : res.items));
      } finally {
        setLoadingChars(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      const init = initialValuesRef.current;
      setSelectedCharId(init?.charId || 'miku');
      setCustomCharacter(init?.customCharacter || '');
      setSelectedMotifId(init?.motifId || '');
      setAspect(init?.aspect || '3:4');
      setNoText(Boolean(init?.noText));
      if (init?.item && init.item.startsWith('char:')) {
        setOutfitChoice(init.item);
      } else if (init?.costume === '保持母题原样' || init?.costume === 'keep') {
        setOutfitChoice('keep');
      } else if (
        init?.costume &&
        init.costume !== '自动（跟随母题）' &&
        init.costume !== 'auto'
      ) {
        setOutfitChoice(`tpl:${init.costume}`);
      } else {
        setOutfitChoice('auto');
      }
      if (!catalog || !catalog.installed) {
        void loadCatalog();
      }
    }
  }, [open, catalog, loadCatalog]);

  useEffect(() => {
    if (!open || !catalog?.installed) return;
    const timer = window.setTimeout(() => {
      void loadChars(charQuery, charWork, 0, false);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [open, catalog?.installed, charQuery, charWork, loadChars]);

  useEffect(() => {
    if (!open || !catalog?.installed || !selectedCharId || selectedCharId === NO_CHAR_ID) {
      setCharOutfits([]);
      return;
    }
    let active = true;
    void window.workbench
      .getK2CharOutfits(selectedCharId)
      .then((list) => {
        if (active) setCharOutfits(list);
      })
      .catch(() => {
        if (active) setCharOutfits([]);
      });
    return () => {
      active = false;
    };
  }, [open, catalog?.installed, selectedCharId]);

  useEffect(() => {
    if (!selectedCharId || selectedCharId === NO_CHAR_ID) {
      setSelectedChar(null);
      return;
    }
    const found = chars.find((c) => c.id === selectedCharId);
    if (found) setSelectedChar(found);
  }, [selectedCharId, chars]);

  const filteredMotifs = useMemo<K2MotifItem[]>(() => {
    if (!catalog?.motifs) return [];
    const q = motifQuery.trim().toLowerCase();
    return catalog.motifs.filter((m) => {
      if (branchFilter !== 'all' && m.branch !== branchFilter) return false;
      if (aspectFilter !== 'all') {
        if (aspectFilter === 'portrait' || aspectFilter === 'landscape' || aspectFilter === 'square') {
          if (m.aspect !== aspectFilter) return false;
        } else if (m.ratio !== aspectFilter) {
          return false;
        }
      }
      if (q) {
        const hay = `${m.zh} ${m.title} ${m.id} ${m.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog?.motifs, branchFilter, aspectFilter, motifQuery]);

  const branchCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const m of catalog?.motifs || []) {
      counts[m.branch] = (counts[m.branch] || 0) + 1;
    }
    return counts;
  }, [catalog?.motifs]);

  const selectedMotif = useMemo(
    () => catalog?.motifs.find((m) => m.id === selectedMotifId) || null,
    [catalog?.motifs, selectedMotifId]
  );

  const resolveOutfitParams = () => {
    if (outfitChoice === 'keep') {
      return { costumeNode: '保持母题原样', costumeApi: 'keep', item: '' };
    }
    if (outfitChoice.startsWith('char:')) {
      return { costumeNode: '自动（跟随母题）', costumeApi: 'auto', item: outfitChoice };
    }
    if (outfitChoice.startsWith('tpl:')) {
      const tplId = outfitChoice.slice(4);
      return { costumeNode: tplId, costumeApi: tplId, item: '' };
    }
    return { costumeNode: '自动（跟随母题）', costumeApi: 'auto', item: '' };
  };

  const handleSelectMotif = (m: K2MotifItem) => {
    setSelectedMotifId(m.id);
    if (catalog?.aspects.includes(m.ratio)) {
      setAspect(m.ratio);
    }
  };

  const isNoChar = selectedCharId === NO_CHAR_ID;

  const handleApplyNode = async () => {
    if (!selectedMotif || !onApplyToNode) return;
    const { costumeNode, costumeApi, item } = resolveOutfitParams();
    if (isNoChar) {
      setBuilding(true);
      try {
        const res = await window.workbench.buildK2Prompt({
          charId: NO_CHAR_ID,
          customCharacter: customCharacter.trim(),
          motifId: selectedMotif.id,
          aspect,
          costume: costumeApi,
          item,
          noText
        });
        if (!res.ok || !res.text) {
          onNotify(`原创角色长文装配失败: ${res.error || '未知错误'}`);
          return;
        }
        onApplyToNode({
          charId: NO_CHAR_ID,
          customCharacter: customCharacter.trim(),
          motifId: selectedMotif.id,
          aspect,
          costume: costumeNode,
          item,
          noText,
          overridePrompt: res.text
        });
      } finally {
        setBuilding(false);
      }
      return;
    }
    onApplyToNode({
      charId: selectedCharId || 'miku',
      motifId: selectedMotif.id,
      aspect,
      costume: costumeNode,
      item,
      noText
    });
  };

  const handleBuildAndInject = async () => {
    if (!selectedMotif) return;
    setBuilding(true);
    try {
      const { costumeApi, item } = resolveOutfitParams();
      const res = await window.workbench.buildK2Prompt({
        charId: isNoChar ? NO_CHAR_ID : selectedCharId || 'miku',
        customCharacter: isNoChar ? customCharacter.trim() : undefined,
        motifId: selectedMotif.id,
        aspect,
        costume: costumeApi,
        item,
        noText
      });
      if (!res.ok || !res.text) {
        onNotify(`K2 装配失败: ${res.error || '未知错误'}`);
        return;
      }
      const charLabel = isNoChar
        ? customCharacter.trim() || '原创/无指定角色'
        : selectedChar?.zh || selectedCharId || 'miku';
      onInjectPrompt(res.text, `${charLabel} × ${selectedMotif.zh}`);
    } finally {
      setBuilding(false);
    }
  };

  const handleBuildAndCopy = async () => {
    if (!selectedMotif) return;
    setBuilding(true);
    try {
      const { costumeApi, item } = resolveOutfitParams();
      const res = await window.workbench.buildK2Prompt({
        charId: isNoChar ? NO_CHAR_ID : selectedCharId || 'miku',
        customCharacter: isNoChar ? customCharacter.trim() : undefined,
        motifId: selectedMotif.id,
        aspect,
        costume: costumeApi,
        item,
        noText
      });
      if (!res.ok || !res.text) {
        onNotify(`K2 装配失败: ${res.error || '未知错误'}`);
        return;
      }
      await navigator.clipboard.writeText(res.text);
      const charLabel = isNoChar
        ? customCharacter.trim() || '原创/无指定角色'
        : selectedChar?.zh || selectedCharId || 'miku';
      onNotify(`已生成并复制 K2 长提示词：${charLabel} × ${selectedMotif.zh}`);
    } finally {
      setBuilding(false);
    }
  };

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel k2-modal-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pane-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Sparkles size={15} color="#8b5cf6" />
            <span>K2 长文出题</span>
            <span style={{ fontSize: 11.5, fontWeight: 400, color: 'var(--text-secondary)' }}>
              选角色 · 选母题 · 一键导入（原生内置于猫猫工作台）
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {catalog?.installed && (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={checkingUpdate || installing}
                  onClick={async () => {
                    setCheckingUpdate(true);
                    try {
                      const info = await window.workbench.checkK2Update();
                      setUpdateInfo(info);
                      if (!info.ok) {
                        onNotify(info.error || '检查 GitHub 更新失败');
                      } else if (info.hasUpdate) {
                        onNotify(`发现 K2-Editorial 新版 (${info.remoteVersion || info.remoteSha || 'latest'})`);
                      } else {
                        onNotify('K2-Editorial 插件已是最新');
                      }
                    } finally {
                      setCheckingUpdate(false);
                    }
                  }}
                >
                  <RefreshCw size={12} /> {checkingUpdate ? '检查中...' : '检查 GitHub 更新'}
                </button>
                {updateInfo?.hasUpdate && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={installing}
                    onClick={async () => {
                      setInstalling(true);
                      try {
                        const res = await window.workbench.installK2FromGitHub();
                        onNotify(res.message);
                        if (res.ok) {
                          setUpdateInfo(null);
                          await loadCatalog({ force: true });
                          await loadChars(charQuery, charWork, 0, false);
                        }
                      } finally {
                        setInstalling(false);
                      }
                    }}
                  >
                    <Download size={12} /> {installing ? '更新中...' : '一键更新'}
                  </button>
                )}
              </>
            )}
            <button type="button" className="btn btn-sm" onClick={onClose}>
              <X size={13} /> 关闭
            </button>
          </div>
        </div>

        <div className="k2-modal-subbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600, fontSize: 12 }}>
              K2 长文出题 · 角色与母题可视化面板
            </span>
            <span className="pill pill-slate" style={{ fontSize: 10.5 }}>
              插件：灵冻不冻 / 母题：辞雪沐春
            </span>
          </div>
          <span className="pill pill-cyan tabular">
            母题 显示 {filteredMotifs.length} / 共 {catalog?.totalMotifs ?? 0} 条
          </span>
        </div>

        <div
          style={{
            padding: '6px 14px',
            fontSize: 11.5,
            color: 'var(--text-secondary)',
            borderBottom: '1px solid var(--border-glow)',
            background: 'rgba(139, 92, 246, 0.06)'
          }}
        >
          通用出词：不限于白垩光，任意工作流均可填入提示词或复制；3D 场景 / 海报适合 Krea2 · Flux2 · Qwen-Image 等长文模型，短提示词适合 MOSS · SDXL · 视频等通用模型。
        </div>

        {loadingCatalog ? (
          <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-secondary)' }}>
            正在读取 K2-Editorial 角色与母题库...
          </div>
        ) : !catalog?.installed ? (
          <div style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>
              尚未检测到 Comfyui-K2-Editorial 插件
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              安装后即可在工作台内直接浏览 2,432 位角色立绘、558+ 条母题缩略图与 2,800+ 套角色服装，零显存占用、无需切回原生画布。
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={installing}
                onClick={async () => {
                  setInstalling(true);
                  try {
                    const res = await window.workbench.installK2FromGitHub();
                    onNotify(res.message);
                    if (res.ok) await loadCatalog({ force: true });
                  } finally {
                    setInstalling(false);
                  }
                }}
              >
                <Download size={12} /> {installing ? '安装中...' : 'GitHub 一键安装'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={installing}
                onClick={async () => {
                  setInstalling(true);
                  try {
                    const res = await window.workbench.importK2FromZip();
                    if (!res.canceled) onNotify(res.message);
                    if (res.ok) await loadCatalog({ force: true });
                  } finally {
                    setInstalling(false);
                  }
                }}
              >
                <Upload size={12} /> 本地 ZIP 一键导入
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void window.workbench.openExternal('https://pan.quark.cn/s/bfad1553f7b9')
                }
              >
                <ExternalLink size={12} /> 夸克网盘备用下载
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="k2-modal-body">
              <aside className="k2-char-sidebar">
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
                  角色 ({charTotal})
                </div>
                <button
                  type="button"
                  className={`k2-nochar-card ${isNoChar ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedCharId(NO_CHAR_ID);
                    setSelectedChar(null);
                    if (outfitChoice.startsWith('char:')) {
                      setOutfitChoice('auto');
                    }
                  }}
                >
                  <Sparkles size={13} color={isNoChar ? '#ec4899' : '#8b5cf6'} />
                  <div style={{ minWidth: 0, textAlign: 'left', flex: 1 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 700 }}>
                      不使用已有角色（原创）
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-tertiary)' }}>
                      从零生成角色 · 仅套用母题与画幅
                    </div>
                  </div>
                </button>
                <div style={{ position: 'relative' }}>
                  <Search
                    size={13}
                    style={{
                      position: 'absolute',
                      left: 9,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-tertiary)'
                    }}
                  />
                  <input
                    className="input"
                    style={{ paddingLeft: 28, fontSize: 12 }}
                    placeholder="搜角色 / 作品..."
                    value={charQuery}
                    onChange={(e) => setCharQuery(e.target.value)}
                  />
                </div>
                <select
                  className="select"
                  style={{ fontSize: 12 }}
                  value={charWork}
                  onChange={(e) => setCharWork(e.target.value)}
                >
                  <option value="">全部作品</option>
                  {catalog.works.map((w) => (
                    <option key={w.id || w.en} value={w.en}>
                      {w.zh} ({w.count})
                    </option>
                  ))}
                </select>

                <div className="k2-char-list">
                  {chars.map((c) => {
                    const active = c.id === selectedCharId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        className={`k2-char-item ${active ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedCharId(c.id);
                          setSelectedChar(c);
                          if (outfitChoice.startsWith('char:')) {
                            setOutfitChoice('auto');
                          }
                        }}
                      >
                        {c.thumb ? (
                          <img
                            className="k2-char-avatar"
                            src={c.thumb}
                            alt={c.zh}
                            loading="lazy"
                          />
                        ) : (
                          <div className="k2-char-avatar k2-char-avatar-fallback">
                            {c.zh.slice(0, 1)}
                          </div>
                        )}
                        <div style={{ minWidth: 0, textAlign: 'left', flex: 1 }}>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 600,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            {c.zh}
                          </div>
                          <div
                            style={{
                              fontSize: 10.5,
                              color: 'var(--text-tertiary)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            {c.workZh || c.workEn || c.id}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                  {chars.length < charTotal && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={loadingChars}
                      onClick={() => void loadChars(charQuery, charWork, chars.length, true)}
                      style={{ marginTop: 4 }}
                    >
                      {loadingChars ? '加载中...' : '加载更多'}
                    </button>
                  )}
                </div>
              </aside>

              <div className="k2-motif-pane">
                {isNoChar ? (
                  <div className="k2-char-banner" style={{ flexWrap: 'wrap' }}>
                    <div className="k2-char-avatar k2-char-avatar-fallback">
                      <Sparkles size={16} color="#8b5cf6" />
                    </div>
                    <div style={{ minWidth: 200, flex: 1 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                        当前模式：不使用已有二次元角色（原创人物 / 纯母题）
                      </div>
                      <input
                        className="input"
                        style={{ marginTop: 4, fontSize: 11.5, padding: '5px 9px' }}
                        placeholder="可选：描述想从零生成的原创角色特征（如：silver long hair, amber eyes），留空则纯母题原创人物"
                        value={customCharacter}
                        onChange={(e) => setCustomCharacter(e.target.value)}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="k2-char-banner">
                    {selectedChar?.thumb ? (
                      <img
                        className="k2-char-avatar"
                        src={selectedChar.thumb}
                        alt={selectedChar.zh}
                      />
                    ) : (
                      <div className="k2-char-avatar k2-char-avatar-fallback">
                        {(selectedChar?.zh || selectedCharId || 'M').slice(0, 1)}
                      </div>
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                        当前角色：{selectedChar?.zh || selectedCharId || '初音未来'}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                        {selectedChar?.workZh || selectedChar?.workEn || 'VOCALOID'} · 官方服装 {charOutfits.length} 套
                      </div>
                    </div>
                    <span className="pill pill-violet" style={{ fontSize: 10.5 }}>
                      点击左侧角色可即时切换
                    </span>
                  </div>
                )}

                <div className="k2-branch-tabs">
                  <button
                    type="button"
                    className={`chip-btn ${branchFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setBranchFilter('all')}
                  >
                    全部 ({catalog.totalMotifs})
                  </button>
                  {catalog.branches.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className={`chip-btn ${branchFilter === b.id ? 'active' : ''}`}
                      onClick={() => setBranchFilter(b.id)}
                    >
                      {b.zh} ({branchCounts[b.id] ?? 0})
                    </button>
                  ))}
                </div>

                <div className="k2-motif-filters">
                  <div className="chip-row">
                    {[
                      { id: 'all', label: '全部画幅' },
                      { id: 'portrait', label: '竖屏' },
                      { id: 'landscape', label: '横屏' },
                      { id: 'square', label: '方屏' }
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`chip-btn ${aspectFilter === opt.id ? 'active' : ''}`}
                        onClick={() => setAspectFilter(opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <input
                    className="input"
                    style={{ flex: 1, minWidth: 160, fontSize: 12 }}
                    placeholder="搜母题名 / 英文标题 / 标签..."
                    value={motifQuery}
                    onChange={(e) => setMotifQuery(e.target.value)}
                  />
                </div>

                <div className="k2-motif-grid">
                  {filteredMotifs.map((m) => {
                    const active = m.id === selectedMotifId;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`k2-motif-card ${active ? 'active' : ''}`}
                        onClick={() => handleSelectMotif(m)}
                      >
                        <div className="k2-motif-thumb">
                          {m.thumb ? (
                            <img src={m.thumb} alt={m.zh} loading="lazy" />
                          ) : (
                            <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                              {m.ratio}
                            </span>
                          )}
                          {active && (
                            <span className="k2-motif-check">
                              <Check size={12} />
                            </span>
                          )}
                        </div>
                        <div className="k2-motif-meta">
                          <div className="k2-motif-zh">{m.zh}</div>
                          <div className="k2-motif-en">{m.title}</div>
                          <div className="k2-motif-stats">
                            <span style={{ color: '#0284c7', fontWeight: 600 }}>{m.ratio}</span>
                            <span>
                              · {m.words}词 · {m.paras}段
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="k2-modal-footer">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                  <span>画幅</span>
                  <select
                    className="select"
                    style={{ width: 88, fontSize: 12 }}
                    value={aspect}
                    onChange={(e) => setAspect(e.target.value)}
                  >
                    {catalog.aspects.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </label>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                  <span>服装</span>
                  <select
                    className="select"
                    style={{ width: 170, fontSize: 12 }}
                    value={outfitChoice}
                    onChange={(e) => setOutfitChoice(e.target.value)}
                  >
                    <option value="auto">自动（跟随母题）</option>
                    <option value="keep">保持母题原样</option>
                    {catalog.costumeTemplates.length > 0 && (
                      <optgroup label="通用版型">
                        {catalog.costumeTemplates.map((t) => (
                          <option key={t.id} value={`tpl:${t.id}`}>
                            {t.zh}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {!isNoChar && charOutfits.length > 0 && (
                      <optgroup label="角色官方服装">
                        {charOutfits.map((o) => (
                          <option key={o.id} value={`char:${o.id}`}>
                            {o.zh}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </label>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={noText}
                    onChange={(e) => setNoText(e.target.checked)}
                  />
                  <span>不显示画面文字</span>
                </label>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  {isNoChar
                    ? `模式：原创无角色${customCharacter.trim() ? `（${customCharacter.trim()}）` : ''}`
                    : `已选角色：${selectedChar?.zh || selectedCharId}`}{' '}
                  · 母题：{selectedMotif ? selectedMotif.zh : '请点击上方母题卡片'}
                </span>
                {hasK2Node && onApplyToNode && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!selectedMotif || building}
                    onClick={() => void handleApplyNode()}
                  >
                    {building ? '装配中...' : isNoChar ? '生成原创长文并应用到节点' : '应用到 K2 节点'}
                  </button>
                )}
                <button
                  type="button"
                  className={`btn btn-sm ${hasK2Node ? '' : 'btn-primary'}`}
                  disabled={!selectedMotif || building || (!hasK2Node && !hasPromptTarget)}
                  onClick={() => void handleBuildAndInject()}
                >
                  {building
                    ? '生成长文中...'
                    : hasK2Node
                      ? '生成长文并覆盖提示词'
                      : '生成长文并填入提示词'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!selectedMotif || building}
                  onClick={() => void handleBuildAndCopy()}
                >
                  <Copy size={12} /> 生成并复制
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
