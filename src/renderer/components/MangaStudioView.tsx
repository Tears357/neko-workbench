import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import type { PrivacyConfig } from '../../shared/types';
import {
  ADULT_FRAMING_GUIDES, SFW_FRAMING_GUIDES, BUBBLE_KINDS, CAMERAS, FRAMES, SHAPES, SIZE_PRESETS, STYLES,
  compileMangaPage, createDefaultMangaProject, createMangaStarterTemplates, snapToGrid,
  type MangaItem, type MangaPage, type MangaProject
} from '../../core/mangaStudioEngine';

interface Props {
  r18Enabled?: boolean;
  r18gEnabled?: boolean;
  onToggleR18?: (next:boolean) => void;
  onToggleR18G?: (next:boolean) => void;
  onQuickGachaPanel?: () => void;
  panelPrompt?: { value:string };
  onPromptConsumed?: () => void;
  privacy?: PrivacyConfig;
  bossKeyActive: boolean;
  onToggleShowNsfw: (enabled: boolean) => void;
  onApplyToStudio: (payload: { layoutJson: string; width: number; height: number; title: string }) => void;
  onNotify: (msg: string) => void;
}
const storageKey = 'neko_manga_projects_v1';
const names = { panel: '分格', bubble: '气泡', character: '角色', native: '原生项' };
const uid = () => crypto.randomUUID();
const has = (obj: object, key: string) => Object.prototype.hasOwnProperty.call(obj, key);
function parseProject(raw: string): MangaProject {
  const p: MangaProject = JSON.parse(raw);
  const unique = (rows: { id: string }[]) => Array.isArray(rows) &&
    rows.every(row => typeof row.id === 'string' && row.id) && new Set(rows.map(r => r.id)).size === rows.length;
  if (typeof p.id !== 'string' || typeof p.name !== 'string' || !unique(p.characters) ||
      !p.characters.every(c => [c.ref,c.name,c.look].every(s => typeof s === 'string')) ||
      !unique(p.pages) || !p.pages.length || !p.pages.every(page =>
        typeof page.title === 'string' && typeof page.vertical === 'boolean' && has(STYLES,page.style) &&
        Array.isArray(page.size) && page.size.length === 2 && page.size.every(n => Number.isFinite(n) && n > 0) &&
        unique(page.items) && page.items.every(i => has(names,i.type) && Array.isArray(i.bbox) &&
          i.bbox.length === 4 && i.bbox.every(Number.isFinite) &&
          [i.text,i.caption,i.desc,i.label,i.ref,i.variant].every(s => s === undefined || typeof s === 'string') &&
          has(SHAPES,i.shape ?? 'rect') && has(CAMERAS,i.camera ?? 'eye') &&
          has(FRAMES,i.frame ?? 'border') && has(BUBBLE_KINDS,i.kind ?? 'speech'))))
    throw new Error('漫画项目格式无效');
  return p;
}

function options(table: Record<string,string[]>) {
  return Object.entries(table).map(([id,[label]]) => <option key={id} value={id}>{label}</option>);
}

function Inspector({ item, project, update }: {
  item: MangaItem; project: MangaProject; update: (patch: Partial<MangaItem>) => void;
}) {
  const field = (key: 'desc'|'caption'|'text', title: string) =>
    <label>{title}<textarea rows={3} value={item[key] ?? ''} onChange={e => update({ [key]: e.target.value })}/></label>;
  return <>
    <div className="manga-coords">{item.bbox.map((n,i) =>
      <label key={i}>{['X1','Y1','X2','Y2'][i]}<input type="number" step={16} value={n} onChange={e => {
        const bbox: MangaItem['bbox'] = [...item.bbox];
        bbox[i] = Number(e.target.value);
        update({ bbox });
      }}/></label>)}</div>
    {item.type === 'panel' && <>
      <label>形状<select value={item.shape ?? 'rect'} onChange={e => update({ shape: e.target.value as MangaItem['shape'] })}>{options(SHAPES)}</select></label>
      <label>边框<select value={item.frame ?? 'border'} onChange={e => update({ frame: e.target.value as MangaItem['frame'] })}>{options(FRAMES)}</select></label>
      <label>机位<select value={item.camera ?? 'eye'} onChange={e => update({ camera: e.target.value as MangaItem['camera'] })}>{options(CAMERAS)}</select></label>
    </>}
    {item.type === 'character' && <>
      <label>角色引用<input list="manga-refs" value={item.ref ?? ''} onChange={e => update({ ref: e.target.value })}/></label>
      <datalist id="manga-refs">{project.characters.map(c => <option key={c.id} value={c.ref}>{c.name}</option>)}</datalist>
      <label>造型<input value={item.variant ?? ''} onChange={e => update({ variant: e.target.value })}/></label>
    </>}
    {item.type === 'bubble' && <>
      <label>类型<select value={item.kind ?? 'speech'} onChange={e => update({ kind: e.target.value as MangaItem['kind'] })}>{options(BUBBLE_KINDS)}</select></label>
      {field('text','文字')}
      <label>字号<input type="number" min={1} value={item.size ?? ''} placeholder="自动" onChange={e => update({ size: Number(e.target.value) || undefined })}/></label>
      <label>排版<select value={String(item.vertical ?? '')} onChange={e => update({ vertical: e.target.value === '' ? undefined : e.target.value === 'true' })}>
        <option value="">跟随页面</option><option value="true">竖排</option><option value="false">横排</option>
      </select></label>
    </>}
    {item.type === 'native' ? <>
      <label>label<input value={item.label ?? ''} onChange={e => update({ label: e.target.value })}/></label>
      {field('caption','caption')}{field('text','文字')}
    </> : field('desc',item.type === 'bubble' ? '位置与说话人' : '画面描述')}
  </>;
}

export function MangaStudioView({ privacy, bossKeyActive, onToggleShowNsfw, onApplyToStudio, onNotify,
  r18Enabled, r18gEnabled, onToggleR18, onToggleR18G, onQuickGachaPanel, panelPrompt, onPromptConsumed }: Props) {
  const [project,setProject] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return parseProject(saved);
    } catch { /* Keep the original until the user edits the replacement. */ }
    return createDefaultMangaProject();
  });
  const [dirty,setDirty] = useState(false);
  const [index,setIndex] = useState(0);
  const [selection,select] = useState('');
  const [guides,setGuides] = useState(false);
  const [adult,setAdult] = useState(false);
  const templates = useMemo(createMangaStarterTemplates, []);
  const page = project.pages[index];
  const [width,height] = page.size;
  const current = page.items.find(i => i.id === selection);
  const result = useMemo(() => compileMangaPage(page,project), [page,project]);
  const drag = useRef<{ id: string; start: DOMPoint; box: MangaItem['bbox']; resize: boolean; pointer: number } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!dirty) return;
    try { localStorage.setItem(storageKey, JSON.stringify(project)); }
    catch { onNotify('本地保存失败，请导出项目备份'); }
  }, [project,dirty]);

  function change(patch: Partial<MangaProject>) {
    setDirty(true);
    setProject(prev => ({ ...prev, ...patch, updatedAt: new Date().toISOString() }));
  }
  function edit(patch: Partial<MangaPage>) {
    change({ pages: project.pages.map((p,i) => i === index ? { ...p,...patch } : p) });
  }
  function update(patch: Partial<MangaItem>, id = selection) {
    edit({ items: page.items.map(item => item.id === id ? { ...item,...patch } : item) });
  }
  function open(i: number) { setIndex(i); select(''); drag.current = null; }
  function append(template?: MangaPage) {
    const next = template ? { ...template, id: uid() } :
      { ...page, id: uid(), items: [], notes: '', title: '第 ' + (project.pages.length+1) + ' 页' };
    change({ pages: [...project.pages,next] });
    open(project.pages.length);
  }
  function add(type: MangaItem['type']) {
    const id = uid();
    const item: MangaItem = { id,type,bbox: type === 'bubble' ? [96,96,272,240] : [64,64,480,352] };
    if (type === 'character') item.ref = project.characters[0]?.ref;
    if (type === 'native') item.label = 'object';
    edit({ items: [...page.items,item] });
    select(id);
  }
  async function importProject(input: File) {
    try {
      const parsed = parseProject(await input.text());
      if (!window.confirm('导入将替换当前项目，是否继续？')) return;
      change(parsed);
      open(0);
    } catch { onNotify('导入失败，请选择有效的漫画项目 JSON'); }
  }
  function exportProject() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(project,null,2)], { type: 'application/json' }));
    a.download = project.name + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); onNotify('已复制'); }
    catch { onNotify('无法访问剪贴板'); }
  }
  function point(e: React.PointerEvent<SVGSVGElement>) {
    return new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
  }
  function move(e: React.PointerEvent<SVGSVGElement>) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const pos = point(e);
    const [l,t,r,b] = d.box;
    const x = snapToGrid((d.resize ? r : l) + pos.x - d.start.x);
    const y = snapToGrid((d.resize ? b : t) + pos.y - d.start.y);
    update({ bbox: d.resize ? [l,t,Math.max(l+16,x),Math.max(t+16,y)] : [x,y,x+r-l,y+b-t] }, d.id);
  }
  useEffect(() => {
    if (!panelPrompt) return;
    const target = current?.type==='panel' ? current : page.items.find(i=>i.type==='panel');
    if (target) {
      select(target.id);
      update({desc:panelPrompt.value},target.id);
      onNotify('已填入当前分格');
    } else onNotify('请先添加分格');
    onPromptConsumed?.();
  },[panelPrompt]);
  const unlocked = privacy?.nsfwVaultEnabled && !bossKeyActive && (r18Enabled ?? true);
  return <section className="manga-studio view-fade-enter">
    <header className="manga-toolbar">
      {onQuickGachaPanel && <button className="btn btn-primary" onClick={onQuickGachaPanel}>🎲 抽卡填当前格</button>}
      {onToggleR18G && <label title={bossKeyActive?'隐私模式已锁定':''}><input type="checkbox" disabled={bossKeyActive}
        checked={!!r18gEnabled && !bossKeyActive} onChange={e=>onToggleR18G(e.target.checked)}/> 哥特氛围 R18G</label>}
      <strong>漫画工作台</strong>
      <input aria-label="项目名称" value={project.name} onChange={e => change({ name: e.target.value })}/>
      <input hidden ref={file} type="file" accept=".json" onChange={e => {
        const input = e.target.files?.[0];
        if (input) void importProject(input);
        e.target.value = '';
      }}/>
      <button className="btn btn-sm" onClick={() => file.current?.click()}>导入项目 JSON</button>
      <button className="btn btn-sm" onClick={exportProject}>导出项目 JSON</button>
      <button className="btn btn-sm" aria-expanded={guides} onClick={() => setGuides(!guides)}>分镜参考面板</button>
      <button className="btn btn-sm" onClick={() => void copy(result.json)}>复制 Layout JSON</button>
      <button className="btn btn-primary" onClick={() => onApplyToStudio({ layoutJson: result.json,width,height,title: page.title })}>一键填入创作页（MOSS Layout）</button>
    </header>
    <div className="manga-columns">
      <aside className="manga-pane">
        <strong>页面 · {index+1} / {project.pages.length}</strong>
        <select aria-label="当前页" value={index} onChange={e => open(Number(e.target.value))}>
          {project.pages.map((p,i) => <option key={p.id} value={i}>{i+1} · {p.title}</option>)}
        </select>
        <input aria-label="页面标题" value={page.title} onChange={e => edit({ title: e.target.value })}/>
        <div className="compact-actions">
          <button className="btn btn-sm" onClick={() => append()}>+ 空白页</button>
          <button className="btn btn-sm" disabled={project.pages.length === 1} onClick={() => {
            if (!window.confirm('删除当前页？')) return;
            change({ pages: project.pages.filter(p => p !== page) });
            open(Math.max(0,index-1));
          }}>删除页</button>
        </div>
        <strong>从模板新建</strong>
        <div className="compact-actions">{templates.map(t =>
          <button className="btn btn-sm" key={t.id} onClick={() => append(t)}>{t.title}</button>)}</div>
        <label>尺寸<select value={page.size.join('×')} onChange={e => {
          const [w,h] = e.target.value.split('×').map(Number);
          edit({ size: [w,h], items: page.items.map(i => {
            const [l,t,r,b] = i.bbox;
            const x = snapToGrid(l*w/width), y = snapToGrid(t*h/height);
            return { ...i, bbox: [x,y,Math.max(x+16,snapToGrid(r*w/width)),Math.max(y+16,snapToGrid(b*h/height))] };
          }) });
        }}>
          {Array.from(new Set([...Object.values(SIZE_PRESETS),page.size].map(s => s.join('×')))).map(s => <option key={s}>{s}</option>)}
        </select></label>
        <label>画风<select value={page.style} onChange={e => edit({ style: e.target.value as MangaPage['style'] })}>{options(STYLES)}</select></label>
        <label><input type="checkbox" checked={page.vertical} onChange={e => edit({ vertical: e.target.checked })}/> 默认竖排</label>
        <strong>角色表</strong>
        {project.characters.map((c,i) => <div className="manga-entry" key={c.id}>
          {(['ref','name','look'] as const).map((key,k) => <input key={key} placeholder={['引用 ref','名字','外貌'][k]} value={c[key]}
            onChange={e => {
              const value = e.target.value;
              change({ characters: project.characters.map(row => row === c ? { ...row,[key]: value } : row),
                ...(key === 'ref' ? { pages: project.pages.map(p => ({ ...p, items: p.items.map(item =>
                  item.type === 'character' && item.ref === c.ref ? { ...item,ref: value } : item) })) } : {}) });
            }}/>)}
          <button className="btn btn-sm" onClick={() => change({ characters: project.characters.filter(row => row !== c) })}>移除角色 {i+1}</button>
        </div>)}
        <button className="btn btn-sm" onClick={() => change({ characters: [...project.characters,
          { id: uid(), ref: 'C' + (project.characters.length+1), name: '', look: '' }] })}>+ 新建角色</button>
      </aside>
      <div className="manga-stage">
        <div className="compact-actions">{(Object.keys(names) as MangaItem['type'][]).map(type =>
          <button key={type} className="btn btn-sm" onClick={() => add(type)}>+ {names[type]}</button>)}</div>
        <svg className="manga-canvas" viewBox={`0 0 ${width} ${height}`} aria-label="分镜画布"
          onPointerDown={e => {
            if (e.button !== 0 || drag.current) return;
            const target = e.target as SVGElement;
            const item = page.items.find(i => i.id === target.closest('g')?.id);
            select(item?.id ?? '');
            if (!item) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { id: item.id, start: point(e), box: item.bbox, resize: target.hasAttribute('data-handle'), pointer: e.pointerId };
          }}
          onPointerMove={move} onLostPointerCapture={() => { drag.current = null; }}>
          <defs><pattern id="manga-grid" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="#d9d5ec"/></pattern></defs>
          <rect width={width} height={height} fill="white"/>
          <rect width={width} height={height} fill="url(#manga-grid)"/>
          {[...page.items].sort((a,b) => Number(a === current)-Number(b === current)).map(item => {
            const [x,y,r,b] = item.bbox;
            const w = Math.max(1,r-x), h = Math.max(1,b-y);
            const active = item === current;
            const bubble = item.type === 'bubble';
            const text = item.text || item.desc || item.caption || item.ref || names[item.type];
            const size = Math.max(8,Math.min(item.size || 26,h/3,w/3));
            const vertical = bubble && (item.vertical ?? page.vertical);
            return <g key={item.id} id={item.id} transform={`translate(${x} ${y})`}
              fill={bubble ? '#fff' : item.type === 'character' ? '#fbcfe8' : '#ddd6fe'} fillOpacity={bubble ? 0.95 : 0.36}
              stroke={active ? '#7c3aed' : '#39344f'} strokeWidth={active ? 5 : item.frame === 'thick' ? 8 : 2}
              strokeDasharray={item.frame === 'none' ? '8 8' : undefined}>
              <title>{text}</title>
              {item.shape === 'circle' || (bubble && item.kind !== 'narration') ?
                <ellipse cx={w/2} cy={h/2} rx={w/2} ry={h/2}/> :
                <polygon points={`0,${item.shape === 'slant-top' ? h/5 : 0} ${w},0 ${item.shape === 'slant-side' ? w*0.8 : w},${h} 0,${h}`}/>}
              <text x={w/2} y={h/2} textAnchor="middle" dominantBaseline="central" stroke="none" fill="#29243d"
                fillOpacity={1} pointerEvents="none" fontSize={size} writingMode={vertical ? 'vertical-rl' : 'horizontal-tb'}>
                {text.slice(0,Math.max(1,Math.floor((vertical ? h : w)*0.8/size)))}
              </text>
              {active && <rect data-handle="" x={w-28} y={h-28} width={32} height={32} rx={5} fill="#7c3aed" fillOpacity={1}/>}
            </g>;
          })}
        </svg>
        <small>{width} × {height} · 拖动移动，右下角缩放 · 16 px 网格</small>
      </div>
      <aside className="manga-pane">
        <strong>属性 · {result.stats.items} 项</strong>
        <select aria-label="选择画布项" value={selection} onChange={e => select(e.target.value)}>
          <option value="">选择画布项</option>
          {page.items.map((i,n) => <option key={i.id} value={i.id}>{n+1} · {names[i.type]} {i.text || i.ref || i.desc}</option>)}
        </select>
        {current && <>
          <Inspector item={current} project={project} update={update}/>
          <button className="btn btn-sm" onClick={() => { edit({ items: page.items.filter(i => i !== current) }); select(''); }}>删除选中项</button>
        </>}
        <strong>编译检查 · {result.warnings.length} 条提示</strong>
        {result.warnings.map(w => <button key={w.code + w.target} className="btn btn-sm" data-level={w.level}
          onClick={() => select(w.target ?? '')}>{w.message}</button>)}
        <label>MOSS Layout JSON · {result.stats.bytes} B<textarea rows={9} readOnly value={result.json}/></label>
      </aside>
      {guides && <aside className="manga-pane manga-guides">
        <button className={adult ? 'btn' : 'btn btn-primary'} onClick={() => setAdult(false)}>通用分镜技巧</button>
        <button className={adult ? 'btn btn-primary' : 'btn'} onClick={() => setAdult(true)}>成人向分镜指南 (R18)</button>
        {adult && !unlocked ? <div className="assist-nsfw-lock">
          <div className="assist-nsfw-lock-icon"><Lock size={22} /></div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{bossKeyActive ? '隐私模式已锁定' : '成人向漫画分镜指南（当前已锁定隐藏）'}</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            成人向分镜参考默认独立隐藏，避免在公共界面误触。解锁将开启全局成人内容库。
          </div>
          {!bossKeyActive && <button className="btn btn-primary" onClick={() => (onToggleR18 ?? onToggleShowNsfw)(true)}><Unlock size={13} /> 解锁成人向分镜指南</button>}
        </div> : <>
          {adult && <small>仅适用于双方自愿的成年角色</small>}
          {(adult ? ADULT_FRAMING_GUIDES : SFW_FRAMING_GUIDES).map(g => <article className="manga-entry" key={g.id}>
            <strong>{g.category} · {g.title}</strong>
            <small>{g.summary}</small>
            <div>{g.snippet}</div>
            <div className="compact-actions">
              <button className="btn btn-sm" onClick={() => {
                if (current?.type !== 'panel') return onNotify('请先选择一个分格');
                update({ desc: [current.desc,g.snippet].filter(Boolean).join('\n') });
              }}>插入到当前格</button>
              <button className="btn btn-sm" onClick={() => void copy(g.snippet)}>复制</button>
            </div>
          </article>)}
        </>}
      </aside>}
    </div>
    <footer>漫画工作台核心格式与编译规范基于 Lotus0614/moss-manga-studio (MIT License) 原生适配</footer>
  </section>;
}
