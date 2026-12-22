import data from '../renderer/data/promptForgeData.json';
import type { LibraryItem } from '../shared/types';

export type ShotType = 'all' | 'portrait' | 'fullbody' | 'scene';
export type SubjectLock = 'auto' | '1girl' | '1boy' | '2girls' | 'couple';
export type Slot = 'stage' | 'character' | 'pose' | 'lighting' | 'style' | 'text';
export interface SmartGachaOptions {
  shotType: ShotType;
  subjectLock: SubjectLock;
  ratingPreset?: 'mixed' | 'sfw' | 'ecchi' | 'nsfw';
  ratingMode: 'sfw' | 'ecchi';
  r18Enabled: boolean;
  r18gEnabled: boolean;
  includeArtist: boolean;
  includeQuality: boolean;
  maxRandomness: boolean;
  antiCollapse: boolean;
  useBuiltinForge: boolean;
  lockedSlots?: Partial<Record<Slot,string>>;
  lockedArtist?: LibraryItem;
  externalPools?: Partial<Record<'characters'|'artists'|'poses'|'outfits'|'stages'|'lightings'|'styles'|'r18Scenes'|'tags', LibraryItem[]>>;
}
export interface GachaTag { en:string; zh:string; slot:string }
export interface GachaPlan {
  id:string; title:string; subtitle:string; width:number; height:number;
  summaryLines:string[]; tags:GachaTag[]; removedConflicts:string[];
  positive:string; negative:string; tokenEstimate:number;
}
export const defaults: SmartGachaOptions = {
  shotType:'all', subjectLock:'auto', ratingMode:'sfw', r18Enabled:false, r18gEnabled:false,
  includeArtist:true, includeQuality:true, maxRandomness:false, antiCollapse:true, useBuiltinForge:true
};

const types: Record<string,string> = {
  style:'style',artist:'artist',lighting:'lighting',pose:'pose',clothing:'outfit',
  environment:'stage',nsfwcloth:'outfit',nsfwact:'pose'
};
const curated: Record<string,string[][]> = {
  stage:[['floating observatory','浮空天文台'],['rainy harbor','雨夜港湾'],['glass conservatory','玻璃温室']],
  lighting:[['amber rim light','琥珀轮廓光'],['cool moonlight','冷月光'],['diffused daylight','柔和日光']],
  pose:[['hands on hips','双手叉腰'],['arms crossed','双臂交叉'],['looking back','回眸']],
  outfit:[['linen dress','亚麻裙'],['trench coat','风衣'],['silver armor','银甲']],
  character:[['adult explorer','成年探险家'],['adult painter','成年画家'],['adult musician','成年音乐家']],
  style:[['watercolor','水彩'],['ink painting','水墨'],['cel shading','赛璐璐']]
};
export const builtinLibrary: LibraryItem[] = [];
function add(libType:string, category:string, name:string, value:string, alias='', series='', adult=false, source='工作台') {
  builtinLibrary.push({id:'local-'+builtinLibrary.length,libType,category,name,value,alias,series,source,rating:adult?'r18':'sfw'});
}
for (const c of data.categories) for (const [en,zh,alias] of c.tags)
  add(types[c.id] || 'tag',c.name,zh || en,en,alias,'',c.isNsfw);
for (const [en,zh,series,,traits,alias] of data.characters) {
  const val = traits ? `${en}, ${traits}` : en;
  add('character',series || '角色',zh || en,val,[alias,en].filter(Boolean).join(' '),series);
}
for (const group of [data.presets,data.templates]) for (const x of group)
  add('prompt_scene',(group===data.presets?'预设 · ':'模板 · ')+x.cat,x.name,x.tags,x.desc,'',!!x.isNsfw);
for (const [type,entries] of Object.entries(curated)) for (const [en,zh] of entries)
  add(type,'精选',zh,en,'','',false,'精选');

const normalize = (s:string) => s.normalize('NFKC').toLowerCase().replace(/[_-]+/g,' ')
  .replace(/[()[\]{}]/g,'').replace(/:\s*[\d.]+$/,'').replace(/\s+/g,' ').trim();
const forbidden = /\b(?:loli\w*|shota\w*|child\w*|kids?|toddler|baby|preteen|teen\w*|young (?:girl|boy)|schoolgirls?|schoolboys?|underage|minor[s]?|csam|[0-9] years? old|1[0-7] years? old|rape\w*|raping|forced|non ?con\w*|without consent|unconscious|molestation|incest|gore\w*|guro|dismember\w*|decapitat\w*|entrails|viscera|disembowel\w*|mutilat\w*|torture)\b|未成年|幼女|萝莉|正太|儿童|强奸|强迫|非自愿|血腥|断肢|肢解|内脏/;
const explicit = /\b(?:nsfw|r ?18|explicit|nud[eity]*|naked|topless|bottomless|sex\w*|porn\w*|genitals?|penis|vagina|nipples?|pussy|cum\w*|semen|anal|fellatio|orgasm|masturbat\w*|bondage|bdsm|anus|breasts out|bare breasts|pantyless|crotchless|hentai|blowjob|handjob|dildo|penetration|erotic\w*)\b|裸体|全裸|露点|性爱|色情|乳头/;
const adultTags = new Set(data.categories.filter(c=>c.isNsfw).flatMap(c=>c.tags.map(([en])=>normalize(en))));
const mild = /\b(?:ecchi|lingerie|panties|underwear|bra|cleavage|revealing clothes|see through|bikini|sideboob|underboob)\b/;
const dark = /\b(?:r ?18 ?g|dark fantasy|gothic horror|gothic ruins|battle damage\w*|blood\w*)\b/;
const atmospheres = ['dark fantasy','gothic horror','battle damaged armor','battle damage','gothic ruins','eerie mist'];
type Ratings = Pick<SmartGachaOptions,'ratingPreset'|'ratingMode'|'r18Enabled'|'r18gEnabled'>;
export function resolveRatings<T extends Ratings>(o:T):T {
  const preset = o.ratingPreset;
  if (!preset) return o;
  const ratingMode = preset==='sfw' ? 'sfw' : 'ecchi';
  const r18Enabled = preset==='mixed' || preset==='nsfw';
  const r18gEnabled = preset!=='sfw' && o.r18gEnabled;
  if (ratingMode===o.ratingMode && r18Enabled===o.r18Enabled && r18gEnabled===o.r18gEnabled) return o;
  return {...o,ratingMode,r18Enabled,r18gEnabled};
}
function safe(s:string,o:Ratings) {
  if (forbidden.test(s) || /\b(?:under 18|under age|prepubescent|infant|nonconsensual|coerc\w*|bestiality|behead\w*|eviscerat\w*|[1-9]yo|1[0-7]yo)\b/.test(s)) return false;
  if (dark.test(s)) return o.r18gEnabled && atmospheres.includes(s);
  return (o.r18Enabled || (!explicit.test(s) && !adultTags.has(s))) && (o.ratingMode==='ecchi' || o.r18Enabled || !mild.test(s));
}
export function permitted(x:LibraryItem,o:Ratings) {
  o = resolveRatings(o);
  if (forbidden.test(normalize(x.alias || '')) || forbidden.test(normalize(x.series || ''))) return false;
  if (x.rating==='r18g') return o.r18gEnabled && atmospheres.includes(normalize(x.value)) && !forbidden.test(normalize(x.name));
  if (!(x.rating==='sfw' || (x.rating==='ecchi' && o.ratingMode==='ecchi') || (x.rating==='r18' && o.r18Enabled))) return false;
  return safe(normalize(x.value),o) && safe(normalize(x.name),o);
}
const subjects = { '1girl':['1girl','solo'], '1boy':['1boy','solo'], '2girls':['2girls'], couple:['1girl','1boy','couple'] };
const tag = (en:string,zh:string,slot:string):GachaTag => ({en,zh,slot});
const occupied = /\b(hands behind head|arms crossed|hands on hips|covering face)\b/;
const count = /^(?:\d+\+? ?(?:girls?|boys?|women|men|people|persons?|others?)|multiple (?:girls|boys|people|characters)|solo|couple|crowd|group|duo|no humans|male focus|female focus)$/;
const costume = /\b(dress|nightgown|armor|swimsuit|pinafore|kimono|uniform|bikini|suit|gown|yukata|robe|costume|outfit)\b/;
const close = /\b(close up|upper body|portrait|headshot|face focus)\b/;
const quality = /^(?:score \d.*|year \d+|masterpiece|best quality|high quality|highres|absurdres|very aesthetic|newest|[48]k|intricate details|detailed)$/;
const duo = /\b(?:holding hands|hugging|princess carry|back to back|lap pillow|kissing|kiss|dancing waltz|two people)\b/;

export function resolveTagConflicts(input:GachaTag[],o:SmartGachaOptions) {
  o = resolveRatings(o);
  const parts = input.flatMap(t=>t.en.split(/[,，;\n]+/).map((en,idx)=>({...t,en:en.trim(),isCharName:normalize(t.slot)==='character' && idx===0}))).filter(t=>t.en);
  const keys = parts.map(t=>normalize(t.en));
  const subject = o.subjectLock!=='auto' ? o.subjectLock : keys.includes('couple') || (keys.includes('1girl') && keys.includes('1boy'))
    ? 'couple' : keys.includes('2girls') ? '2girls' : keys.includes('1boy') ? '1boy' : '1girl';
  const tags = subjects[subject].map(en=>tag(en,({solo:'单人',couple:'双人','1girl':'单女','1boy':'单男','2girls':'双女'} as Record<string,string>)[en],'subject'));
  const seen = new Set(tags.map(t=>t.en));
  const removedConflicts:string[] = [];
  const portrait = o.shotType==='portrait' || (o.shotType!=='fullbody' && keys.some(s=>close.test(s)));
  const full = o.shotType==='fullbody' || (!portrait && keys.includes('full body'));
  const busy = keys.some(s=>occupied.test(s));
  const groups = new Set<string>();
  parts.forEach((t,i)=>{
    const k = keys[i];
    const slot = normalize(t.slot);
    const keepIdentity = t.isCharName;
    const group = keepIdentity ? ''
      : slot==='outfit' || costume.test(k) ? 'outfit'
      : /\b(side view|from (behind|above|below|side|front)|front view|dutch angle|low angle|high angle|back view|profile|overhead view|eye level)\b/.test(k) ? 'angle'
      : /\b(sitting|standing|lying|kneeling|walking|running|squatting|crouching)\b/.test(k) ? 'posture'
      : occupied.test(k) ? 'hands' : '';
    if (!k || seen.has(k) || count.test(k) || /\b(multiple views|split screen|comic|4koma|reference sheet|multiple panels)\b/.test(k)
      || !safe(k,o) || !safe(normalize(t.zh),o) || (/r ?18 ?g/.test(slot) && !(o.r18gEnabled && atmospheres.includes(k)))
      || (!o.r18Enabled && /nsfw|r ?18(?! ?g)/.test(slot))
      || (!o.includeQuality && quality.test(k)) || (!o.includeArtist && slot==='artist')
      || (seen.has('solo') && duo.test(k))
      || (subject==='1boy' && /\b(woman|girl|female|women)\b/.test(k))
      || ((subject==='1girl'||subject==='2girls') && /\b(man|boy|male|men)\b/.test(k))
      || (!keepIdentity && portrait && /\b(full body|full length|feet|foot|shoes?|heels?|boots?|kneeling|standing on floor|toes?|lower body)\b/.test(k))
      || (!keepIdentity && full && close.test(k)) || (group && groups.has(group))
      || (!keepIdentity && busy && /\b(pistol|gun|sword|katana|umbrella|holding|book|cup|microphone|rifle)\b/.test(k))
      || (o.antiCollapse && /\b(extra (arms|legs|hands|fingers|limbs)|multiple arms|bad anatomy|fused fingers|missing limbs|disembodied hands)\b/.test(k))) {
      removedConflicts.push(t.en);
      return;
    }
    seen.add(k);
    if (group) groups.add(group);
    tags.push({en:t.en,zh:t.zh || t.en,slot:t.slot});
  });
  return {tags,removedConflicts,tokenEstimate:Math.ceil(tags.length*3)};
}

export function buildAntiCollapseNegative(o:SmartGachaOptions,positiveTags:GachaTag[]) {
  o = resolveRatings(o);
  const words = ['worst quality, low quality, normal quality, bad anatomy, bad proportions, malformed limbs, extra arms, extra legs, missing arms, missing legs, fused limbs, disconnected limbs, twisted torso, bad hands, mutated hands, extra fingers, missing fingers, fused fingers, distorted face, asymmetrical eyes, jpeg artifacts, blurry'];
  if (o.subjectLock==='1girl' || o.subjectLock==='1boy' || positiveTags.some(t=>t.en==='solo')) words.push('2girls, multiple girls, crowd, duplicate character');
  if (!positiveTags.some(t=>/paint|watercolou?r|\bink\b|sketch/i.test(t.en))) words.push('sketch, rough sketch');
  if (!o.r18Enabled) words.push('nsfw, explicit, nude');
  return words.join(', ');
}

const compositions = [
  ['横向三分景深','环境留白型',1536,1024,'rule of thirds, layered depth, negative space','三分构图与环境留白'],
  ['竖幅低仰右置','强逆光张力型',1024,1536,'from below, subject on right, strong backlight','低机位与右侧逆光'],
  ['近景特写','氛围镜头型',1024,1024,'soft bokeh, shallow depth of field','柔焦氛围']
] as const;
function pick<T>(items:T[]) { return items[Math.floor(Math.random()*items.length)]; }
function makePlan(o:SmartGachaOptions,i:number):GachaPlan {
  o = resolveRatings(o);
  const [title,subtitle,width,height,frame,view] = compositions[i];
  const shot = o.shotType==='all' ? (i===2?'portrait':i===0?'scene':'fullbody') : o.shotType;
  const pool = Object.values(o.externalPools || {}).flat().filter(x=>permitted(x,o));
  const local = builtinLibrary.filter(x=>(o.useBuiltinForge || x.source==='精选') && permitted(x,o));
  let effectiveSubject:Exclude<SubjectLock,'auto'>;
  if (o.subjectLock !== 'auto') {
    effectiveSubject = o.subjectLock;
  } else if (o.lockedSlots?.character) {
    const lc = normalize(o.lockedSlots.character);
    if (/\bcouple\b/.test(lc) || (/\b1girl\b/.test(lc) && /\b1boy\b/.test(lc))) effectiveSubject = 'couple';
    else if (/\b(2girls|multiple girls)\b/.test(lc)) effectiveSubject = '2girls';
    else if (/\b(1boy|male focus|man|boy)\b/.test(lc) && !/\b(1girl|girl|woman|female)\b/.test(lc)) effectiveSubject = '1boy';
    else effectiveSubject = '1girl';
  } else {
    effectiveSubject = pick(['1girl','1girl','1girl','2girls','couple','1boy'] as const);
  }
  const solo = !['2girls','couple'].includes(effectiveSubject);
  const raw:GachaTag[] = [];
  function draw(type:string,slot:Slot|'artist'|'outfit'|'tag',fallback?:string,excludeValues?:Set<string>):LibraryItem|undefined {
    const lock = slot==='artist'||slot==='outfit'||slot==='tag' ? '' : o.lockedSlots?.[slot];
    if (lock) {
      raw.push(tag(lock,builtinLibrary.find(x=>x.value===lock)?.name || lock,slot));
      return undefined;
    }
    function fits(x:LibraryItem) {
      if (x.libType!==type) return false;
      const key=normalize(x.value);
      if (excludeValues?.has(key)) return false;
      if (type==='character') {
        if ((o.r18Enabled || o.ratingMode==='ecchi') && /\b(school|serafuku|sailor|student|school uniform)\b/.test(normalize(x.value+' '+(x.alias||'')))) return false;
        if (effectiveSubject==='1boy' && /\b(breasts|skirt|dress|girl|woman|female|pantyhose|thighhighs)\b/.test(key)) return false;
        if ((effectiveSubject==='1girl'||effectiveSubject==='2girls') && /\b(1boy|male focus|beard|mustache|facial hair)\b/.test(key)) return false;
      }
      if (type==='style') return !quality.test(key) && !/^(safe|sensitive|nsfw|explicit|comic style)$/.test(key);
      if (type==='outfit') return !/school|serafuku|sailor|babydoll/.test(key) &&
        (shot!=='portrait' || !/shoes|socks|boots|heels|foot|stockings|skirt|pants|sandals|shorts|thighhighs/.test(key));
      if (type==='pose') return !(solo && duo.test(key)) && (shot!=='portrait' ||
        !/kneeling|feet|legs|standing on floor|walking|running|shoes|handstand|kick|jumping|spread/.test(key));
      return true;
    }
    let external = pool.filter(fits);
    let choices = local.filter(x=>fits(x) && (slot!=='tag' || ['表情情绪','天气','配饰'].includes(x.category)));
    if (type==='character' && effectiveSubject==='1boy' && !external.length && !choices.length) {
      const relaxed = (x:LibraryItem) => x.libType==='character' && !excludeValues?.has(normalize(x.value)) &&
        !((o.r18Enabled || o.ratingMode==='ecchi') && /\b(school|serafuku|sailor|student|school uniform)\b/.test(normalize(x.value+' '+(x.alias||''))));
      external = pool.filter(relaxed);
      choices = local.filter(relaxed);
    }
    let candidates = external.length && (!o.maxRandomness || Math.random()<.6) ? external : choices;
    if (o.ratingPreset==='nsfw') {
      const adult = external.filter(x=>x.rating==='r18');
      const preferred = adult.length ? adult : choices.filter(x=>x.rating==='r18');
      if (preferred.length) candidates = preferred;
    } else if (o.ratingPreset==='mixed') {
      const combined = [...external,...choices];
      const rating = pick([...new Set(combined.map(x=>x.rating))]);
      candidates = combined.filter(x=>x.rating===rating);
    }
    const selected = pick(candidates);
    if (selected) raw.push(tag(selected.value,selected.name,slot));
    else if (fallback) raw.push(tag(fallback,fallback,slot));
    return selected;
  }
  if (o.includeQuality) raw.push(tag('masterpiece','杰作','quality'),tag('best quality','高品质','quality'));
  const [framing,label] = {portrait:['upper body','半身特写'],fullbody:['full body','全身立绘'],scene:['wide shot','场景远景']}[shot];
  raw.push(tag(framing,label,'shot'),tag(frame,view,'camera'));
  const firstChar = draw('character','character');
  if (o.subjectLock==='auto' && !o.lockedSlots?.character && firstChar) {
    const fc = normalize(firstChar.value);
    if (effectiveSubject==='1boy' && /\b(1girl|girl|woman|female|breasts)\b/.test(fc) && !/\b(1boy|male focus)\b/.test(fc)) {
      effectiveSubject = '1girl';
    } else if (effectiveSubject==='1girl' && /\b(1boy|male focus)\b/.test(fc) && !/\b(1girl|girl|woman|female)\b/.test(fc)) {
      effectiveSubject = '1boy';
    }
  }
  if (!o.lockedSlots?.character && (effectiveSubject==='2girls' || effectiveSubject==='couple')) {
    const exclude = firstChar ? new Set([normalize(firstChar.value)]) : undefined;
    draw('character','character',undefined,exclude);
  }
  if (o.r18Enabled || o.ratingMode==='ecchi') {
    raw.push(tag(
      effectiveSubject==='couple'?'adult couple':effectiveSubject==='1boy'?'adult man':'adult woman',
      '成年主体',
      'subject_anchor'
    ));
  }
  draw('pose','pose');
  draw('stage','stage');
  if (i!==1 || o.lockedSlots?.lighting) draw('lighting','lighting');
  else raw.push(tag(pick(['golden rim light','cool rim light']),'轮廓光','lighting'));
  draw('style','style');
  if (!o.lockedSlots?.style || !costume.test(normalize(o.lockedSlots.style))) {
    if (!o.ratingPreset && o.r18Enabled && !pool.some(x=>x.libType==='outfit')) raw.push(tag('silk nightgown','丝质睡袍','outfit'));
    else draw('outfit','outfit');
  }
  if (o.includeArtist) {
    if (o.lockedArtist && permitted(o.lockedArtist,o)) raw.push(tag(o.lockedArtist.value,o.lockedArtist.name,'artist'));
    else draw('artist','artist');
  }
  if (o.maxRandomness || pool.some(x=>x.libType==='tag')) draw('tag','tag');
  if (o.maxRandomness) {
    // Borrow a single compatible detail without importing another composition.
    const scene = pick([...local,...pool].filter(x=>x.libType==='prompt_scene' && x.rating==='sfw'));
    const detail = scene?.value.split(/[,，\n]/).map(s=>s.trim()).find(s=>
      /^[a-z -]{3,48}$/i.test(s) && /\b(haze|mist|clouds|petals|sparkles|reflections|dust|bokeh|waves|stars|wind|texture)\b/i.test(s));
    if (scene && detail) raw.push(tag(detail,scene.name,'atmosphere'));
  }
  if (o.lockedSlots?.text) raw.push(tag(o.lockedSlots.text,'画面文字','text'));
  if (o.ratingMode==='ecchi' && (o.ratingPreset!=='mixed' || Math.random()<1/3)) raw.push(tag('off shoulder','露肩','detail'));
  if (o.r18Enabled && (o.ratingPreset!=='mixed' || Math.random()<1/3)) {
    const scene = pick(pool.filter(x=>x.libType==='prompt_scene' && x.rating==='r18'));
    if (scene) raw.push(tag(scene.value,scene.name,'r18'));
  }
  if (o.r18gEnabled) raw.push(tag(pick(['dark fantasy','gothic horror','gothic ruins']),'暗黑幻想氛围','r18g'));
  const resolvedOptions:SmartGachaOptions = {...o,subjectLock:effectiveSubject,shotType:shot};
  const result = resolveTagConflicts(raw,resolvedOptions);
  const description = (slot:string) => result.tags.find(t=>t.slot===slot)?.zh || '自然';
  const code = 'ABC'[i];
  return {...result,id:code,title:'方案 '+code+' · '+(i===2 && shot!=='portrait'?label:title),subtitle,width,height,
    summaryLines:[
      '主体与动态 · '+description('character')+'，'+description('pose'),
      '机位与舞台 · '+label+'，'+view+'，'+description('stage'),
      '光影定调 · '+description('lighting')+'，'+description('style'),
      '防冲突净化说明 · '+(result.removedConflicts.length?'已移除重复或冲突词，保留一致的主体与机位':'主体、动作与景别一致')
    ],
    positive:result.tags.map(t=>t.en).join(', '),negative:buildAntiCollapseNegative(resolvedOptions,result.tags)};
}
export function generateThreeCompositionPlans(o:SmartGachaOptions) {
  return [0,1,2].map(i=>makePlan({...defaults,...o},i));
}
export function generateQuickDicePrompt(o:SmartGachaOptions) {
  return makePlan({...defaults,...o},o.shotType==='portrait'?2:o.shotType==='fullbody'?1:o.shotType==='scene'?0:pick([0,1,2]));
}
