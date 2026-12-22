import React, { useEffect, useState } from 'react';
import { compileMossCoverLayoutJson, compileNineSegmentCoverPrompt, coverRegions, layouts,
  presets, rollRandomPromptCraft, themes, type CoverState } from '../../core/promptCraftData';
import type { DanbooruEntry, DanbooruQuery, DanbooruStatus } from '../../shared/types';

interface Props {
  startDb: boolean;
  onMount: (file: string) => void;
  onClose: () => void;
  onApply: (positive: string, mode: 'replace' | 'append') => void;
  onNotify: (msg: string) => void;
}

export function DanbooruMount({ onMount, path }: Pick<Props,'onMount'> & { path?: string }) {
  const [status, setStatus] = useState<DanbooruStatus | null>(null);
  const [manual, setManual] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let active = true;
    setError('');
    window.workbench.getDanbooruDbStatus().then(s => { if (active) setStatus(s); })
      .catch(e => { if (active) setError(String(e)); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [path]);
  const mount = async () => {
    setBusy(true);
    try {
      const next = await window.workbench.pickDanbooruDb();
      if (!next) return;
      setError('');
      setStatus(next);
      setManual(true);
      onMount(next.path);
    } catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  };
  return <div className="craft-row">
    <button className="btn btn-sm" disabled={busy} onClick={() => void mount()}>{busy ? '读取中…' : '挂载 danbooru.db'}</button>
    {status ? <span title={status.path}>{path || manual ? '已挂载' : '已自动加载'} · 角色 {status.characters} / 画师 {status.artists} / 标签 {status.tags}</span>
      : <span>可选本地词库 · Python sqlite3 只读查询</span>}
    {error && <span role="alert">{error}</span>}
  </div>;
}

function entryTags(row: DanbooruEntry) {
  if (row.kind === 'artist') return 'artist:' + row.tag;
  let core = row.core || '';
  if (core.startsWith('[')) {
    try { core = JSON.parse(core).join(', '); } catch { /* free text */ }
  }
  return [row.tag, core].filter(Boolean).join(', ');
}

function Dictionary({ onMount, onApply, onCharacter, copy }: Pick<Props,'onMount'|'onApply'> & {
  onCharacter: (text: string) => void; copy: (text: string) => void;
}) {
  const [kind,setKind] = useState<DanbooruQuery['kind']>('character');
  const [query,setQuery] = useState('');
  const [rows,setRows] = useState<DanbooruEntry[]>([]);
  const [selected,setSelected] = useState<DanbooruEntry[]>([]);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const tags = selected.map(entryTags).join(', ');
  const lookup = async (roll?: DanbooruQuery['kind']) => {
    setBusy(true);
    setMessage('');
    try {
      const list = roll ? await window.workbench.rollDanbooruGacha({ kind:roll }) :
        await window.workbench.searchDanbooruDb({ kind, query });
      setRows(list);
      setSelected(roll ? list : list.slice(0,1));
      if (!list.length) setMessage('没有找到匹配的条目');
    } catch (e) { setMessage(String(e)); }
    finally { setBusy(false); }
  };
  return <div className="craft-db">
    <DanbooruMount onMount={file => { setSelected([]); setRows([]); setMessage(''); onMount(file); }}/>
    <div className="craft-row">
      <select className="select" aria-label="检索类别" value={kind} onChange={e => setKind(e.target.value as DanbooruQuery['kind'])}>
        <option value="character">角色</option><option value="artist">画师</option><option value="tag">标签</option>
      </select>
      <input className="input" placeholder="中 / 日 / 英 · 名称、别名或标签" value={query} onChange={e => setQuery(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && !busy) void lookup(); }}/>
      <button className="btn btn-primary" disabled={busy} onClick={() => void lookup()}>检索</button>
      <span>随机抽卡</span>
      {(['character','artist','combo'] as const).map((k,i) =>
        <button className="btn" key={k} disabled={busy} onClick={() => void lookup(k)}>{['角色','画师','组合'][i]}</button>)}
    </div>
    <div role="status">{busy ? '查询中…' : message}</div>
    <div className="craft-results">
      {rows.map((row,i) => <label className="card" key={i}>
        <span><input type="checkbox" checked={selected.includes(row)} onChange={e => setSelected(e.target.checked ?
          [...selected,row] : selected.filter(r => r !== row))}/> {row.name} · {row.count}</span>
        <small>{row.series} {entryTags(row)}</small>
      </label>)}
    </div>
    <div className="craft-selection">{tags || '勾选结果，可组合多个标签'}</div>
    <div className="craft-row">
      <button className="btn" disabled={!tags} onClick={() => copy(tags)}>复制 Anima/NAI 标签</button>
      <button className="btn" disabled={!tags} onClick={() => onCharacter(tags)}>填入构图工坊角色</button>
      <button className="btn btn-primary" disabled={!tags} onClick={() => onApply(tags,'append')}>追加到创作页提示词</button>
    </div>
  </div>;
}

export function PromptCraftModal({ startDb, onMount, onClose, onApply, onNotify }: Props) {
  const [db,setDb] = useState(startDb);
  const [state,setState] = useState(() => rollRandomPromptCraft());
  const [json,setJson] = useState(false);
  const update = (patch: Partial<CoverState>) => setState(prev => ({ ...prev, ...patch }));
  const output = json ? compileMossCoverLayoutJson(state) : compileNineSegmentCoverPrompt(state);
  const copy = (text: string) => void navigator.clipboard.writeText(text)
    .then(() => onNotify('已复制')).catch(() => onNotify('复制失败'));
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown',key);
  }, [onClose]);
  return <div className="craft-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="craft-dialog" role="dialog" aria-modal="true" aria-label="构图工坊">
      <header className="craft-row">
        <button className="btn" aria-pressed={!db} onClick={() => setDb(false)}>构图工坊</button>
        <button className="btn" aria-pressed={db} onClick={() => setDb(true)}>Danbooru 词库 & 抽卡</button>
        <button className="btn" style={{ marginLeft:'auto' }} onClick={onClose}>关闭 ×</button>
      </header>
      {db ? <Dictionary onMount={onMount} onApply={onApply} copy={copy}
        onCharacter={character => { update({ character }); setDb(false); }}/> :
      <div className="craft-columns">
        <div>
          <strong>封面骨架 · 1024 × 1536</strong>
          <svg className="craft-wire" viewBox="0 0 1024 1536" aria-label="封面线框预览">
            {coverRegions(state).map(({label,box:[x,y,r,b],text},i) => {
              const color = label === 'text' ? '#f6bd60' : label === 'character' ? '#ad99ff' : '#55d6cf';
              return <g key={i}>
                <rect x={x} y={y} width={r-x} height={b-y} fill={color} fillOpacity=".2" stroke={color} strokeWidth="6" rx="12"/>
                <text x={(x+r)/2} y={(y+b)/2} textAnchor="middle" fill={color} fontSize="48">{text.slice(0,Math.max(2,Math.floor((r-x)/48))) || (i ? i : '主角')}</text>
              </g>;
            })}
          </svg>
          <div className="craft-options">{layouts.map(l => <button key={l.id} className="btn" title={l.desc}
            aria-pressed={l.id === state.layoutId} onClick={() => update({ layoutId:l.id })}>{l.id} {l.name}</button>)}</div>
          <small>{layouts.find(l => l.id === state.layoutId)?.desc}</small>
        </div>
        <div>
          <button className="btn btn-primary" onClick={() => setState(rollRandomPromptCraft(state.layoutId))}>随机抽卡（强制换新布局）</button>
          <label>题材与道具<select className="select" value={state.theme} onChange={e => {
            const theme = Number(e.target.value);
            update({ theme, sound:themes[theme][3] });
          }}>{themes.map(([name],i) => <option key={i} value={i}>{name}</option>)}</select></label>
          <small>{themes[state.theme][2]}</small>
          <label>角色描述<textarea className="input" rows={3} value={state.character} onChange={e => update({ character:e.target.value })}/></label>
          <div className="craft-options">
            <label>封面文字<input className="input" value={state.title} onChange={e => update({ title:e.target.value })}/></label>
            <label>拟声词贴纸<input className="input" value={state.sound} onChange={e => update({ sound:e.target.value })}/></label>
            {(Object.keys(presets) as (keyof typeof presets)[]).map(k =>
              <label key={k}>{presets[k][0]}<select className="select" value={state[k]} onChange={e => update({ [k]:e.target.value })}>
                {presets[k].slice(1).map(v => <option key={v}>{v}</option>)}
              </select></label>)}
          </div>
        </div>
        <div>
          <div className="craft-row">
            <button className="btn btn-sm" aria-pressed={!json} onClick={() => setJson(false)}>9 段式英文 Prompt</button>
            <button className="btn btn-sm" aria-pressed={json} onClick={() => setJson(true)}>MOSS Layout JSON</button>
          </div>
          <textarea className="input craft-output" aria-label="编译结果" readOnly value={output}/>
          <div className="craft-row">
            <button className="btn" onClick={() => copy(output)}>复制提示词</button>
            <button className="btn btn-primary" onClick={() => onApply(output,'replace')}>填入创作页</button>
          </div>
        </div>
      </div>}
      <footer>构图工坊核心方法与 L1–L8 骨架基于 Luxvanyu/prompt-craft (MIT License) 原生适配</footer>
    </section>
  </div>;
}
