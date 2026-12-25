import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { LibraryCategory, LibraryItem, LibraryQueryParams, LibraryStatus, PrivacyConfig } from '../../shared/types';
import { builtinLibrary, defaults, resolveRatings, generateQuickDicePrompt, generateThreeCompositionPlans, permitted,
  type GachaPlan, type Slot, type SmartGachaOptions } from '../../core/smartGachaEngine';
import { layouts, themes, presets, rollRandomPromptCraft, coverRegions, compileNineSegmentCoverPrompt,
  compileMossCoverLayoutJson } from '../../core/promptCraftData';
import { MangaStudioView } from './MangaStudioView';

const tabs = { library:'📚 资料库', gacha:'🎲 脑洞抽卡 & 构图', cover:'🖼️ 封面分镜', manga:'📖 漫画工作台' };
export type HubTab = keyof typeof tabs;
interface Props {
  hubStartTab:HubTab;
  hubNonce:number;
  libraryPath?:string;
  privacy?:PrivacyConfig;
  bossKeyActive:boolean;
  onToggleShowNsfw:(enabled:boolean)=>void;
  onMount:(path:string)=>void;
  onApplyPromptToStudio:(positive:string,negative?:string,size?:[number,number])=>void;
  onApplyMangaToStudio:(payload:{layoutJson:string;width:number;height:number;title:string})=>void;
  onNotify:(msg:string)=>void;
}
const filters = {all:'全部',character:'角色库',artist:'画师库',tag:'标签库',outfit:'衣装库',pose:'姿势库',
  lighting:'光影/舞台',style:'画风库',prompt_scene:'工作台预设/模板'};
const slots = {stage:'世界观舞台',character:'角色 / 身份',pose:'动态与姿势',lighting:'光影与色温',style:'衣装画风 / 画面轻文字'};
const poolNames:Record<string,keyof NonNullable<SmartGachaOptions['externalPools']>> = {
  character:'characters',artist:'artists',stage:'stages',pose:'poses',lighting:'lightings',outfit:'outfits',style:'styles',prompt_scene:'r18Scenes',tag:'tags'
};
function pills<T extends string>(labels:Record<T,string>,value:T,change:(v:T)=>void) {
  return <div className="hub-row">{(Object.keys(labels) as T[]).map(k=>
    <button key={k} className="btn hub-pill" aria-pressed={value===k} onClick={()=>change(k)}>{labels[k]}</button>)}</div>;
}
function matches(x:LibraryItem,q:string,mode:'fuzzy'|'exact'='fuzzy') {
  const clean = q.trim().toLowerCase();
  if (!clean) return true;
  if (mode === 'exact') {
    const name = (x.name || '').trim().toLowerCase();
    const val = (x.value || '').trim().toLowerCase();
    const ser = (x.series || '').trim().toLowerCase();
    if (name === clean || val === clean || ser === clean) return true;
    const splitTokens = (s: string) =>
      s.replace(/[，|;]/g, ',').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    return splitTokens(x.value || '').includes(clean) || splitTokens(x.alias || '').includes(clean);
  }
  const hay = [x.name,x.alias,x.series,x.value].join(' ').toLowerCase();
  return clean.split(/\s+/).filter(Boolean).every((tok) => hay.includes(tok));
}
function ratingParams(o:SmartGachaOptions) {
  return {allowEcchi:o.ratingMode==='ecchi',allowR18:o.r18Enabled,allowR18G:o.r18gEnabled};
}
const ratings = {mixed:'全部混抽',sfw:'SFW 清新',ecchi:'擦边微露',nsfw:'NSFW'};
type Preset = keyof typeof ratings;
function segments<T extends string>(labels:Record<T,string>,value:T,change:(v:T)=>void,locked=false) {
  return <div className="hub-seg-track">{(Object.keys(labels) as T[]).map(k=>{
    const disabled=locked && k!=='sfw';
    return <button key={k} className="hub-seg-btn" aria-pressed={value===k} disabled={disabled}
      title={disabled?'隐私模式已锁定':undefined} onClick={()=>change(k)}>{labels[k]}</button>;
  })}</div>;
}

function SlotCombobox({label,value,options,change}:{label:string;value:string;options:LibraryItem[];change:(value:string,item?:LibraryItem)=>void}) {
  const root=useRef<HTMLDivElement>(null);
  const id=React.useId();
  const [open,setOpen]=useState(false);
  const [filter,setFilter]=useState('');
  const [index,highlight]=useState(-1);
  const list=open ? options.filter(x=>!filter || matches(x,filter)).slice(0,320) : [];
  function toggle() { setFilter('');highlight(-1);setOpen(!open); }
  function choose(x:LibraryItem) { change(x.value,x);setOpen(false); }
  useEffect(()=>{
    if (!open) return;
    const outside=(e:PointerEvent)=>{if (!root.current?.contains(e.target as Node)) setOpen(false);};
    document.addEventListener('pointerdown',outside);
    return ()=>document.removeEventListener('pointerdown',outside);
  },[open]);
  useEffect(()=>{
    if (open && index>=0) document.getElementById(id+index)?.scrollIntoView({block:'nearest'});
  },[open,index,id]);
  return <div ref={root} className="hub-combo hub-grow"
    onBlur={e=>{if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);}}
    onKeyDown={e=>{
      if (e.nativeEvent.isComposing) return;
      if (e.key==='Escape' && open) {e.stopPropagation();setOpen(false);}
      if (e.key==='ArrowDown'||e.key==='ArrowUp') {
        e.preventDefault();
        if (!open) toggle();
        highlight(!open?0:Math.max(0,Math.min(list.length-1,index+(e.key==='ArrowDown'?1:-1))));
      }
      if (open && e.key==='Enter' && list[index]) {e.preventDefault();choose(list[index]);}
    }}>
    <input role="combobox" aria-controls={id} aria-expanded={open} aria-label={label} aria-autocomplete="list"
      aria-activedescendant={list[index]?id+index:undefined} placeholder="选择或自由输入…" value={value} onClick={toggle}
      onChange={e=>{const v=e.target.value;change(v);setFilter(v);highlight(-1);setOpen(true);}}/>
    <button className="hub-combo-toggle" aria-label={label+'选项'} aria-expanded={open} aria-controls={id} onClick={toggle}>▾</button>
    {open && <div className="hub-combo-menu" id={id} role="listbox" key={filter}>
      {list.map((x,i)=><button key={x.libType+x.id} id={id+i} tabIndex={-1} role="option" aria-selected={i===index}
        title={`${x.category} · ${x.value}`}
        onMouseDown={e=>e.preventDefault()} onClick={()=>choose(x)}><span>{x.rating==='r18'?'[NSFW] ':''}{x.name}</span><small>{x.value}</small></button>)}
      {!list.length && <small>无匹配项，可保留自定义输入</small>}
    </div>}
  </div>;
}

interface Shared {
  o:SmartGachaOptions;
  status?:LibraryStatus;
  items:LibraryItem[];
  copy:(text:string)=>void;
  apply:Props['onApplyPromptToStudio'];
  panel:(text:string)=>void;
  lock:(x:LibraryItem)=>void;
  notify:Props['onNotify'];
}

function Library({o,status,items,copy,apply,panel,lock,notify}:Shared) {
  const [type,setType] = useState<keyof typeof filters>('all');
  const [input,search] = useState('');
  const [query,setQuery] = useState('');
  const [matchMode,setMatchMode] = useState<'fuzzy'|'exact'>('fuzzy');
  useEffect(()=>{
    if (input===query) return;
    const timer=setTimeout(()=>{reset();setQuery(input);},220);
    return ()=>clearTimeout(timer);
  },[input,query]);
  const [category,choose] = useState('');
  const [filter,narrow] = useState('');
  const [catQuery,setCatQuery] = useState('');
  useEffect(()=>{
    if (filter===catQuery) return;
    const timer=setTimeout(()=>setCatQuery(filter.trim()),180);
    return ()=>clearTimeout(timer);
  },[filter,catQuery]);
  const [page,go] = useState(1);
  const [selected,select] = useState<LibraryItem>();
  const [remoteCats,setRemoteCats] = useState<LibraryCategory[]>([]);
  const [remote,setRemote] = useState<{items:LibraryItem[];total:number;page:number}>();
  const [allCatTotal,setAllCatTotal] = useState<number|null>(null);
  const [busy,wait] = useState(false);
  const catReqId = useRef(0);
  const itemReqId = useRef(0);
  const external = !!status?.mounted && (type !== 'prompt_scene' || (status.typeCounts?.prompt_scene ?? 0) > 0);
  const pageSize = 24;
  const local = useMemo(()=>items.filter(x=>(type==='all'||x.libType===type||(type==='lighting' && x.libType==='stage')) && matches(x,query,matchMode)),[items,type,query,matchMode]);
  const counts = new Map<string,number>();
  for (const item of local) counts.set(item.category,(counts.get(item.category)||0)+1);
  const categories = external ? remoteCats : Array.from(counts,([name,count])=>({name,count})).slice(0,150);
  const filtered = local.filter(x=>!category||category===x.category);
  const total = external ? remote?.total || 0 : filtered.length;
  const pages = Math.max(1,Math.ceil(total/pageSize));
  const visible = external ? remote?.items || [] : filtered.slice((page-1)*pageSize,page*pageSize);
  // Effect A: fetch categories only when type/query/matchMode/catFilter/ratings change (NOT on page or category click!)
  useEffect(()=>{
    if (!external) return;
    const id = ++catReqId.current;
    const params:LibraryQueryParams = {
      ...ratingParams(o),
      libType:type,
      includeStage:type==='lighting',
      query:query.trim(),
      matchMode,
      categoryFilter:catQuery || undefined
    };
    void window.workbench.getLibraryCategories(params).then((groups)=>{
      if (id !== catReqId.current) return;
      setRemoteCats(groups);
    }).catch(err=>id === catReqId.current && notify(String(err)));
  },[type,query,matchMode,catQuery,external,status,o.ratingMode,o.r18Enabled,o.r18gEnabled]);
  // Effect B: fetch page items
  useEffect(()=>{
    select(undefined);
    wait(external);
    if (!external) return;
    const id = ++itemReqId.current;
    const params:LibraryQueryParams = {
      ...ratingParams(o),
      libType:type,
      includeStage:type==='lighting',
      query:query.trim(),
      matchMode,
      category,
      page,
      pageSize
    };
    void window.workbench.queryLibrary(params).then((result)=>{
      if (id !== itemReqId.current) return;
      setRemote({items:result.items.filter(x=>permitted(x,o)),total:result.total,page:result.page});
      if (!category) setAllCatTotal(result.total);
      go(result.page);
    }).catch(err=>id === itemReqId.current && notify(String(err))).finally(()=>id === itemReqId.current && wait(false));
  },[type,category,page,query,matchMode,external,status,o.ratingMode,o.r18Enabled,o.r18gEnabled]);
  function reset() { go(1); choose(''); narrow(''); setCatQuery(''); setAllCatTotal(null); }
  return <>
    <div className="hub-row">{pills(filters,type,t=>{reset();setType(t);})}
      <div className="hub-seg-track" role="group" aria-label="匹配模式">
        <button type="button" className="hub-seg-btn" aria-pressed={matchMode==='fuzzy'}
          onClick={()=>{setMatchMode('fuzzy');go(1);}}>模糊包含</button>
        <button type="button" className="hub-seg-btn" aria-pressed={matchMode==='exact'}
          onClick={()=>{setMatchMode('exact');go(1);}}>精确指定</button>
      </div>
      <input className="hub-grow" aria-label="搜索词库"
        placeholder={matchMode==='exact' ? '精确匹配名称 / 完整 Tag / 别名 / 系列…' : '空格多关键词模糊搜索中文、英文、别名或系列…'}
        value={input} onChange={e=>search(e.target.value)}/></div>
    <div className="hub-library">
      <aside className="hub-card hub-categories">
        <input placeholder="筛选分类" value={filter} onChange={e=>narrow(e.target.value)}/>
        {[{name:'',count:external ? (allCatTotal ?? ((!category && total) ? total : categories.reduce((sum,x)=>sum+x.count,0))) : local.length},...categories.filter(x=>x.name && (external || x.name.toLowerCase().includes(filter.toLowerCase())))].map(c=>
          <button className="btn" key={c.name} aria-pressed={category===c.name} onClick={()=>{choose(c.name);go(1);}}>
            <span>{c.name||'全部分类'}</span><small>{c.count}</small></button>)}
        {categories.length >= 150 && <small style={{padding:'4px 6px',opacity:0.75}}>展示热门前 150 项，可输入精准筛选</small>}
      </aside>
      <div className="hub-stack">
        <div className="hub-row"><strong>共 {total} 条</strong>{(busy || query!==input) && <small className="hub-badge" role="status">查询中...</small>}
          <button className="btn" disabled={busy||page<=1} onClick={()=>go(page-1)}>上一页</button>
          <form key={page} onSubmit={e=>{e.preventDefault();go(Math.max(1,Math.min(pages,Number(new FormData(e.currentTarget).get('page')))));}}>
            <input className="hub-number" name="page" aria-label="跳转页码" type="number" required min={1} max={pages} defaultValue={page}/> / {pages}
            <button className="btn">跳转</button></form>
          <button className="btn" disabled={busy||page>=pages} onClick={()=>go(page+1)}>下一页</button>
        </div>
        <div className="hub-grid">{visible.map(x=><button key={x.libType+x.id} className="hub-card hub-item" aria-pressed={selected===x} onClick={()=>select(x)}>
          {x.thumbUrl && <img loading="lazy" src={x.thumbUrl} alt=""/>}
          <strong>{x.name}</strong><small>{x.series||x.category} · {x.value.length} 字</small><span>{x.value.slice(0,70)}</span>
        </button>)}</div>
        {!busy && !visible.length && <p>当前筛选下没有可展示的条目。</p>}
      </div>
      <aside className="hub-card hub-sticky"><h3>选中的那条</h3>
        {selected ? <>
          {selected.thumbUrl && <img src={selected.thumbUrl} alt={selected.name}/>}
          <strong>{selected.name}</strong><small>{selected.series} · {selected.category} · {selected.source} · {selected.rating}</small>
          <textarea rows={9} readOnly value={selected.value}/>
          <button className="btn" onClick={()=>copy(selected.value)}>复制这段</button>
          <button className="btn btn-primary" onClick={()=>apply(selected.value)}>一键填入创作页</button>
          <button className="btn" onClick={()=>lock(selected)}>送入抽卡槽位</button>
          <button className="btn" onClick={()=>panel(selected.value)}>填入漫画当前格</button>
        </>:<small>点击卡片，查看完整提示词和可用操作。</small>}
      </aside>
    </div>
  </>;
}

function Lookup({items,status,o,lock,notify}:Shared) {
  const [type,setType] = useState<'character'|'artist'>('character');
  const [q,setQ] = useState('');
  const [rows,setRows] = useState<LibraryItem[]>([]);
  useEffect(()=>{
    let live=true;
    setRows([]);
    if (!q.trim() || !status?.mounted) return;
    const timer=setTimeout(()=>window.workbench.queryLibrary({...ratingParams(o),query:q,libType:type,pageSize:6})
      .then(x=>live && setRows(x.items.filter(v=>permitted(v,o)))).catch(err=>live && notify(String(err))),250);
    return ()=>{live=false;clearTimeout(timer);};
  },[type,q,status,o.r18Enabled,o.r18gEnabled,o.ratingMode]);
  return <>
    {pills({character:'锁定角色',artist:'锁定画师'},type,setType)}
    <input placeholder={type === 'character' ? '搜索指定角色并锁定到槽位…' : '搜索指定画师并锁定…'} value={q} onChange={e=>setQ(e.target.value)}/>
    {q.trim() && [...rows,...items.filter(x=>x.libType===type && matches(x,q)).slice(0,6)].map((x,i)=>
      <button className="btn" key={i} onClick={()=>{lock(x);setQ('');}}>{x.name}</button>)}
  </>;
}

function Cover({character,o,copy,apply,layout}:{character?:string;o:SmartGachaOptions;copy:Shared['copy'];apply:Shared['apply'];layout:Props['onApplyMangaToStudio']}) {
  const [draft,set] = useState(()=>rollRandomPromptCraft());
  const [format,choose] = useState<'prompt'|'json'>('prompt');
  const state = {...draft,character:character||draft.character};
  const text = format==='prompt'?compileNineSegmentCoverPrompt(state):compileMossCoverLayoutJson(state);
  function roll() {
    const next=rollRandomPromptCraft(state.layoutId);
    if (o.r18Enabled) next.character='an adult fashion model in a silk nightgown';
    if (o.r18gEnabled) next.mood='gothic horror, dark fantasy';
    set(next);
  }
  return <div className="hub-cover">
    <section className="hub-card">
      <div className="hub-row"><strong>Luxvanyu / prompt-craft</strong><button className="btn btn-primary" onClick={roll}>🎲 随机封面</button></div>
      <svg viewBox="0 0 1024 1536" aria-label="分镜线框">{coverRegions(state).map(({box:[x,y,r,b],label},i)=>
        <g key={i}><rect x={x} y={y} width={r-x} height={b-y} rx={12} fill={label==='character'?'#8b5cf6':label==='text'?'#ec4899':'#0ea5e9'} fillOpacity=".26" stroke="currentColor" strokeWidth={3}/>
          <text x={x+10} y={y+38} fill="currentColor" fontSize={28}>{label}</text></g>)}</svg>
      <small>{layouts.find(x=>x.id===state.layoutId)?.desc}</small>
    </section>
    <section className="hub-card">
      {pills(Object.fromEntries(layouts.map(l=>[l.id,l.id+' '+l.name])),state.layoutId,layoutId=>set({...draft,layoutId}))}
      <label>主题<select value={draft.theme} onChange={e=>{const theme=Number(e.target.value);set({...draft,theme,sound:themes[theme][3]});}}>
        {themes.map(([name],i)=><option key={i} value={i}>{name}</option>)}</select></label>
      {(['character','title','sound'] as const).map((k,i)=><label key={k}>{['角色','标题','拟声词'][i]}
        <input disabled={k==='character' && !!character} value={state[k]} onChange={e=>set({...draft,[k]:e.target.value})}/></label>)}
      <div className="hub-grid">{Object.entries(presets).map(([k,[name,...choices]])=>
        <label key={k}>{name}<select value={draft[k as keyof typeof presets]} onChange={e=>set({...draft,[k]:e.target.value})}>
          {Array.from(new Set([...choices,draft[k as keyof typeof presets]])).map(x=><option key={x}>{x}</option>)}</select></label>)}</div>
    </section>
    <section className="hub-card">{pills({prompt:'九段英文 Prompt',json:'MOSS Layout JSON'},format,choose)}
      <textarea rows={23} readOnly value={text}/>
      <button className="btn" onClick={()=>copy(text)}>复制</button>
      <button className="btn btn-primary" onClick={()=>format==='json'?layout({layoutJson:text,width:1024,height:1536,title:state.title}):apply(text,undefined,[1024,1536])}>一键填入创作页</button>
    </section>
  </div>;
}

type Draft = Partial<Record<Slot,string>>;
const cacheKey='neko_hub_cache_v2';
interface HubCache {
  values:Draft; locks:Partial<Record<Slot,boolean>>; lockedItems:Partial<Record<Slot,LibraryItem>>;
  ratingPreset:Preset; shotType:SmartGachaOptions['shotType']; subjectLock:SmartGachaOptions['subjectLock'];
  includeR18G:boolean; plans:GachaPlan[]; plan?:GachaPlan; mode:'quick'|'three'; artist?:LibraryItem;
}
function readHubCache(props:Props):Partial<HubCache> {
  try {
    const c:HubCache=JSON.parse(localStorage.getItem(cacheKey)||'null');
    if (!c || props.bossKeyActive || !Object.hasOwn(ratings,c.ratingPreset) ||
      !['all','portrait','fullbody','scene'].includes(c.shotType) ||
      !['auto','1girl','1boy','2girls','couple'].includes(c.subjectLock) ||
      (!props.privacy?.nsfwVaultEnabled && (c.includeR18G || ['mixed','nsfw'].includes(c.ratingPreset)))) return {};
    if (!Array.isArray(c.plans) || ![...c.plans,c.plan].filter(Boolean).every(p=>p && typeof p.positive==='string'
      && Array.isArray(p.tags) && Array.isArray(p.summaryLines) && Array.isArray(p.removedConflicts))) return {};
    return c;
  } catch { return {}; }
}
export function CreativeHubView(props:Props) {
  const {bossKeyActive,privacy,onNotify:notify,onApplyPromptToStudio:apply} = props;
  const [tab,open] = useState(props.hubStartTab);
  const [status,mount] = useState<LibraryStatus>();
  const [cache]=useState(()=>readHubCache(props));
  const [settings,configure] = useState<SmartGachaOptions>(()=>({...defaults,
    ratingPreset:cache.ratingPreset ?? 'sfw',shotType:cache.shotType ?? defaults.shotType,
    subjectLock:cache.subjectLock ?? defaults.subjectLock,r18gEnabled:cache.includeR18G ?? false}));
  const [people,setPeople] = useState(true);
  const [assets,setAssets] = useState(true);
  const [values,write] = useState<Draft>(cache.values ?? {});
  const [locks,pin] = useState<Partial<Record<Slot,boolean>>>(cache.locks ?? {});
  const [plans,show] = useState<GachaPlan[]>(()=>cache.plans ?? generateThreeCompositionPlans(settings));
  const [plan,edit] = useState<GachaPlan|undefined>(cache.plan ?? plans[0]);
  const [mode,switchMode] = useState<'three'|'quick'>(cache.mode ?? 'three');
  const [message,send] = useState<{value:string}>();
  const [busy,wait] = useState(false);
  const epoch = useRef(0);
  const lockedItems = useRef<Partial<Record<Slot,LibraryItem>>>(cache.lockedItems ?? {});
  const [artist,setArtist] = useState<LibraryItem|undefined>(cache.artist);
  const unlocked = !bossKeyActive && !!privacy?.nsfwVaultEnabled;
  const requested=settings.ratingPreset ?? 'sfw';
  const ratingPreset=bossKeyActive || (!unlocked && (requested==='mixed'||requested==='nsfw')) ? 'sfw' : requested;
  const o=resolveRatings({...settings,ratingPreset,r18gEnabled:unlocked && settings.r18gEnabled});
  const ratingKey = [ratingPreset,o.r18gEnabled,bossKeyActive].join('/');
  useEffect(()=>{
    if (bossKeyActive) return;
    const currentItems=Object.fromEntries(Object.entries(lockedItems.current).filter(([key,item])=>
      item && item.value===values[key as Slot] && permitted(item,o)));
    const snapshot:HubCache={values,locks,lockedItems:currentItems,ratingPreset,shotType:o.shotType,
      subjectLock:o.subjectLock,includeR18G:o.r18gEnabled,plans,plan,mode,artist};
    try { localStorage.setItem(cacheKey,JSON.stringify(snapshot)); } catch { /* Storage may be full. */ }
  },[values,locks,ratingPreset,o.shotType,o.subjectLock,o.r18gEnabled,plans,plan,mode,artist,bossKeyActive]);
  const items = useMemo(()=>builtinLibrary.filter(x=>permitted(x,o)),[ratingKey]);
  useEffect(()=>{
    let live=true;
    window.workbench.getLibraryStatus().then(s=>{if(live) mount(s);}).catch(err=>live && notify(String(err)));
    return ()=>{live=false;};
  },[props.libraryPath]);
  useEffect(()=>()=>{epoch.current++;},[]);
  useEffect(()=>open(props.hubStartTab),[props.hubNonce,props.hubStartTab]);
  useEffect(()=>{
    if (!unlocked) configure(prev=>({...prev,ratingPreset:bossKeyActive || prev.ratingPreset!=='ecchi'?'sfw':'ecchi',r18gEnabled:false}));
  },[unlocked,bossKeyActive]);
  const previous = useRef(ratingKey);
  React.useLayoutEffect(()=>{
    if (previous.current===ratingKey) return;
    previous.current=ratingKey;
    epoch.current++;
    wait(false);
    show([]); edit(undefined); send(undefined);
    setArtist(prev=>prev && permitted(prev,o)?prev:undefined);
    write(prev=>Object.fromEntries(Object.entries(prev).filter(([key,value])=>{
      const item=lockedItems.current[key as Slot];
      if (item?.value===value) return permitted(item,o);
      return permitted({id:key,libType:key,name:'',value,category:'',source:'',rating:'sfw'},o);
    })));
  },[ratingKey]);
  function chooseRating(next:Preset) {
    if (bossKeyActive) return;
    if ((next==='mixed'||next==='nsfw') && !unlocked) props.onToggleShowNsfw?.(true);
    configure(prev=>({...prev,ratingPreset:next,r18gEnabled:next!=='sfw' && prev.r18gEnabled}));
  }
  function includeDark(next:boolean) {
    if (bossKeyActive || ratingPreset==='sfw') return;
    if (next && !unlocked) props.onToggleShowNsfw?.(true);
    configure(prev=>({...prev,r18gEnabled:next}));
  }
  async function importPack() {
    try {
      const s=await window.workbench.importLibraryPack();
      if (!s) return;
      if (!s.mounted) return notify(s.error || '资源包不可用');
      if (s.path) props.onMount(s.path);
      mount(s);
      notify('已挂载 '+s.totalItems+' 条素材');
    } catch(err) { notify(String(err)); }
  }
  function lock(x:LibraryItem) {
    if (x.libType==='artist') {
      setArtist(x);
      configure(prev=>({...prev,includeArtist:true}));
      open('gacha');
      return notify('已锁定画师 · '+x.name);
    }
    const key:Slot = x.libType==='outfit' ? 'style'
      : Object.hasOwn(slots,x.libType) ? x.libType as Slot : 'text';
    lockedItems.current[key]=x;
    write(prev=>({...prev,[key]:x.value}));
    pin(prev=>({...prev,[key]:true}));
    open('gacha');
    notify('已锁定'+(key==='text'?'画面文字':slots[key]));
  }
  function panel(value:string) { send({value});open('manga'); }
  function copy(text:string) {
    navigator.clipboard.writeText(text).then(()=>notify('已复制')).catch(()=>notify('复制失败，请手动复制'));
  }
  const shared:Shared = {o,status,items,copy,apply,panel,lock,notify};
  async function roll(action:'random'|'current'|'quick'|'panel') {
    const token=++epoch.current;
    wait(true);
    const pools:NonNullable<SmartGachaOptions['externalPools']> = {};
    if (status?.mounted && (people||assets)) {
      try {
        const rows = await window.workbench.randomLibrary({...ratingParams(o),pageSize:80});
        for (const x of rows) {
          const key=poolNames[x.libType];
          if (!Object.hasOwn(poolNames,x.libType) || (['characters','artists'].includes(key)?!people:!assets)) continue;
          (pools[key] ??= []).push(x);
        }
      } catch(err) { if (token===epoch.current) notify('扩展词库不可用，使用本地素材 · '+String(err)); }
    }
    if (token!==epoch.current) return;
    wait(false);
    const lockedSlots:Draft = {};
    for (const k of Object.keys(values) as Slot[]) if (action==='current'||locks[k]) lockedSlots[k]=values[k];
    const opts = {...o,lockedSlots,externalPools:pools,lockedArtist:artist};
    if (action==='panel') return panel(generateQuickDicePrompt(opts).positive);
    const quick=action==='quick';
    const next=quick?[generateQuickDicePrompt(opts)]:generateThreeCompositionPlans(opts);
    switchMode(quick?'quick':'three');
    show(next);edit(next[0]);
    if (action==='random' || action==='quick') {
      const filled:Draft={...lockedSlots};
      for (const k of Object.keys(slots) as (keyof typeof slots)[])
        filled[k] ||= next[0].tags.filter(t=>t.slot===k).map(t=>t.en).join(', ');
      write(filled);
    }
  }
  function slotInput(k:Slot) {
    const rank=(x:LibraryItem)=>{
      if (ratingPreset==='nsfw') return x.rating==='r18'?0:x.rating==='ecchi'?1:2;
      if (ratingPreset==='mixed' || ratingPreset==='ecchi') return x.rating==='r18' || x.rating==='ecchi'?0:1;
      return 0;
    };
    const list=k==='text'?[]:items
      .filter(x=>x.libType===k || (k==='style' && ['outfit','artist'].includes(x.libType)))
      .sort((a,b)=>rank(a)-rank(b));
    return <div className="hub-row" key={k}>
      {k==='text' ? <input className="hub-grow" aria-label="画面轻文字" placeholder="可选文字 / 补充提示词"
        value={values[k]||''} onChange={e=>write({...values,[k]:e.target.value})}/> :
        <SlotCombobox label={slots[k]} value={values[k]||''} options={list}
          change={(v,item)=>{lockedItems.current[k]=item;write({...values,[k]:v});}}/>}
      <button className="btn" aria-pressed={!!locks[k]} onClick={()=>pin({...locks,[k]:!locks[k]})}>{locks[k]?'已锁':'锁定'}</button>
      <button className="btn" onClick={()=>{delete lockedItems.current[k];write({...values,[k]:''});pin({...locks,[k]:false});}}>清空</button>
    </div>;
  }
  const enabled=!!plan?.positive.trim() && plan.width>0 && plan.height>0;
  function positiveBox(rows:number) {
    return <textarea rows={rows} aria-label="Positive Prompt" value={plan?.positive||''} placeholder="选择方案后可继续编辑"
      onChange={e=>edit({...(plan||{id:'custom',title:'自定义',subtitle:'',width:1024,height:1024,tags:[],summaryLines:[],removedConflicts:[],tokenEstimate:0,negative:''}),positive:e.target.value})}/>;
  }
  const toStudio=()=>plan && apply(plan.positive,plan.negative,[plan.width,plan.height]);
  const flags = {includeArtist:'含画师',includeQuality:'含质量词',maxRandomness:'随机性拉满',antiCollapse:'防肢体错乱过滤',useBuiltinForge:'工作台内置库'};
  const badge=status?.mounted?'内置词库 + '+(status.mode==='unified_db'?'私人完整库':'扩展词库')+' ('+status.totalItems+' 条)':'内置词库 · 可导入资源包';
  return <div className="hub-root">
    <header className="hub-card">
      <div className="hub-row">{pills(tabs,tab,open)}
        <span className="hub-grow"/><small title={status?.error}>{status?.error?'挂载失败 · '+status.error:badge}</small>
        <button className="btn" onClick={importPack}>导入资源包 / 挂载词库</button>
      </div>
      <div className="hub-row">
        {tab==='gacha' && segments({all:'全部类型',portrait:'角色特写',fullbody:'全身立绘',scene:'场景插画'},o.shotType,shotType=>configure({...settings,shotType}))}
        {segments(ratings,ratingPreset,chooseRating,bossKeyActive)}
        {tab==='gacha' && pills({three:'三套构图方案',quick:'快速标签摇一摇'},mode,m=>{
          if(m==='quick' && mode!=='quick') void roll('quick');
          else if(m==='three' && plans.length===1) void roll('current');
          else switchMode(m);
        })}
      </div>
    </header>
    <main className="hub-body" key="workspace">
      {tab==='library' && <Library key={ratingKey} {...shared}/>}
      {tab==='cover' && <Cover key={ratingKey} character={locks.character?values.character:undefined} o={o} apply={apply} copy={copy} layout={props.onApplyMangaToStudio}/>}
      {tab==='gacha' && <div className="hub-work">
        <section className="hub-stack">
          <div className="hub-slots">{(Object.keys(slots) as (keyof typeof slots)[]).map(k=>
            <section className="hub-card" key={k}><strong>{slots[k]}</strong>{slotInput(k)}{k==='style' && slotInput('text')}</section>)}</div>
          <div className="hub-row">
            <button className="btn btn-primary" disabled={busy} onClick={()=>roll('random')}>🎲 随机跨界抽卡（生成 3 套防冲突方案）</button>
            <button className="btn" disabled={busy} onClick={()=>roll('current')}>按当前槽位生成 3 套</button>
            <button className="btn" disabled={busy} onClick={()=>roll('quick')}>⚡ 快速再摇一次</button>
          </div>
          {busy && <small>正在抽取素材…</small>}
          {mode==='three' ? plans.map(p=><article key={p.id} className="hub-card" data-selected={p.id===plan?.id}>
            <div className="hub-row"><h3>{p.title} + {p.subtitle}</h3><small>{p.width} × {p.height}</small>
              <span className="hub-badge">已自动过滤 {p.removedConflicts.length} 处冲突或重复</span></div>
            {p.summaryLines.map(line=><div key={line}>{line}</div>)}
            <strong>Positive Prompt</strong><div className="hub-prompt">{p.positive}</div>
            <details><summary>自动负面词</summary>{p.negative}</details>
            <button className="btn btn-primary" onClick={()=>edit(p)}>选用此方案 →</button>
          </article>) : plan && <section className="hub-card">
            <div className="hub-row">{plan.tags.map(t=>{
              const words=plan.positive.split(',').map(v=>v.trim()).filter(Boolean);
              const active=words.includes(t.en);
              return <button className="btn hub-pill" key={t.en} aria-pressed={active} onClick={()=>edit({...plan,
                positive:(active?words.filter(v=>v!==t.en):[...words,t.en]).join(', ')})}>{t.en} ({t.zh})</button>;
            })}</div>
            {positiveBox(6)}
            <div className="hub-row"><small>约 {plan.positive.split(',').filter(v=>v.trim()).length*3} tokens</small>
              <button className="btn" onClick={()=>copy(plan.positive)}>复制</button>
              <button className="btn btn-primary" disabled={!enabled} onClick={toStudio}>应用到创作页</button></div>
          </section>}
        </section>
        <aside className="hub-card hub-sticky"><h3>选定方案与出图交接</h3>
          <strong>Positive Prompt</strong>{positiveBox(5)}
          <strong>Auto-Negative Prompt</strong><textarea rows={4} disabled={!plan} value={plan?.negative||''} onChange={e=>plan && edit({...plan,negative:e.target.value})}/>
          <div className="hub-row">{(['width','height'] as const).map((k,i)=><label key={k}>{i?'× H':'W'} <input type="number" min={1} className="hub-number"
            value={plan?.[k]??1024} disabled={!plan} onChange={e=>plan && edit({...plan,[k]:Number(e.target.value)})}/></label>)}</div>
          <button className="btn" disabled={!plan} onClick={()=>plan && copy(plan.positive)}>复制 Prompt</button>
          <button className="btn btn-primary" disabled={!enabled} onClick={toStudio}>一键填入创作页 →</button>
          <button className="btn" disabled={!enabled} onClick={()=>plan && panel(plan.positive)}>填入漫画当前格 →</button>
          <h3>联合抽卡设置</h3>
          <div className="hub-row">{(Object.keys(flags) as (keyof typeof flags)[]).map(k=><label key={k}>
            <input type="checkbox" checked={o[k]} onChange={e=>configure({...settings,[k]:e.target.checked})}/> {flags[k]}</label>)}
            <label title={bossKeyActive?'隐私模式已锁定':'仅限暗黑幻想、战损与哥特氛围'}>
              <input type="checkbox" checked={o.r18gEnabled} disabled={bossKeyActive || ratingPreset==='sfw'}
                onChange={e=>includeDark(e.target.checked)}/> 含暗黑战损(R18G)</label>
            <label><input type="checkbox" checked={people} onChange={e=>setPeople(e.target.checked)}/> 扩展角色/画师</label>
            <label><input type="checkbox" checked={assets} onChange={e=>setAssets(e.target.checked)}/> 衣装/姿势/画风库</label>
          </div>
          <label>主体锁<select value={o.subjectLock} onChange={e=>configure({...settings,subjectLock:e.target.value as SmartGachaOptions['subjectLock']})}>
            {Object.entries({auto:'自动','1girl':'单女 solo','1boy':'单男 solo','2girls':'双女',couple:'男女双人'}).map(([k,v])=><option key={k} value={k}>{v}</option>)}
          </select></label>
          {artist && <button className="btn" onClick={()=>setArtist(undefined)}>解锁画师 · {artist.name} ×</button>}
          <Lookup key={ratingKey} {...shared}/>
        </aside>
      </div>}
      <div className="hub-manga" hidden={tab!=='manga'}>
        <MangaStudioView privacy={privacy} bossKeyActive={bossKeyActive} r18Enabled={o.r18Enabled} r18gEnabled={o.r18gEnabled}
          onToggleR18={next=>chooseRating(next?'nsfw':'sfw')}
          onToggleShowNsfw={props.onToggleShowNsfw} onApplyToStudio={props.onApplyMangaToStudio} onNotify={notify}
          panelPrompt={message} onPromptConsumed={()=>send(undefined)} onQuickGachaPanel={()=>roll('panel')}/>
      </div>
    </main>
  </div>;
}
