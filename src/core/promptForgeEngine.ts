export type PromptForgeTagTuple = [en: string, zh: string, py: string];
export type PromptForgeCharTuple = [
  en: string,
  zh: string,
  game: string,
  group: string,
  autoTags: string,
  py: string
];

export interface PromptForgeCategory {
  id: string;
  name: string;
  isNsfw?: boolean;
  isMossOnly?: boolean;
  tags: PromptForgeTagTuple[];
}

export interface PromptForgePreset {
  id?: string;
  name: string;
  cat: string;
  tags: string;
  negative?: string;
  desc?: string;
  author?: string;
  isNsfw?: boolean;
  isCustom?: boolean;
}

export interface PromptForgeTemplate {
  id: string;
  name: string;
  desc: string;
  tags: string;
  negative?: string;
  cat?: string;
  ratio?: string;
  format?: 'tags' | 'structured';
  author?: string;
  isNsfw?: boolean;
  isCustom?: boolean;
}

export interface PromptForgeDataset {
  version: number;
  categories: PromptForgeCategory[];
  characters: PromptForgeCharTuple[];
  presets: PromptForgePreset[];
  templates: PromptForgeTemplate[];
  presetCats: string[];
}

export interface TagSearchMatch {
  catId: string;
  catName: string;
  en: string;
  zh: string;
}

export interface CharSearchMatch {
  en: string;
  zh: string;
  game: string;
  group: string;
  autoTags: string;
}

function normTag(s: string): string {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/_/g, ' ');
}

export function stripTagWeight(raw: string): string {
  const s = String(raw || '').trim();
  const match = s.match(/^\(([^:()]+):[\d.]+\)$/);
  return match ? match[1].trim() : s;
}

export function splitPromptTokens(prompt: string): string[] {
  return String(prompt || '')
    .split(/[,，\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normBaseTag(raw: string): string {
  return normTag(stripTagWeight(raw));
}

export function hasTokenInPrompt(prompt: string, token: string): boolean {
  const target = normBaseTag(token);
  if (!target) return false;
  return splitPromptTokens(prompt).some((t) => normBaseTag(t) === target);
}

export function hasAllTokensInPrompt(prompt: string, tagsText: string): boolean {
  const tokens = splitPromptTokens(tagsText);
  if (tokens.length === 0) return false;
  const existing = new Set(splitPromptTokens(prompt).map(normBaseTag));
  return tokens.every((t) => existing.has(normBaseTag(t)));
}

export function isStructuredTemplate(
  tpl: Pick<PromptForgeTemplate, 'format' | 'tags'>
): boolean {
  return tpl.format === 'structured' || /【|\n/.test(tpl.tags);
}

export function toggleSingleTagInPrompt(
  prompt: string,
  rawTag: string,
  weighted = false
): { next: string; action: 'added' | 'removed' | 'updated' } {
  const cleanRaw = rawTag.trim();
  if (!cleanRaw) return { next: prompt, action: 'removed' };
  const target = weighted ? `(${cleanRaw}:1.2)` : cleanRaw;
  const targetBase = normBaseTag(cleanRaw);
  const tokens = splitPromptTokens(prompt);
  const matchingIndices: number[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    if (normBaseTag(tokens[i]) === targetBase) {
      matchingIndices.push(i);
    }
  }

  if (matchingIndices.length === 0) {
    const nextTokens = [...tokens, target];
    return { next: nextTokens.join(', '), action: 'added' };
  }

  const firstIdx = matchingIndices[0];
  const firstNorm = normTag(tokens[firstIdx]);
  const targetNorm = normTag(target);

  if (weighted && firstNorm !== targetNorm) {
    const nextTokens: string[] = [];
    for (let i = 0; i < tokens.length; i += 1) {
      if (i === firstIdx) {
        nextTokens.push(target);
      } else if (normBaseTag(tokens[i]) !== targetBase) {
        nextTokens.push(tokens[i]);
      }
    }
    return { next: nextTokens.join(', '), action: 'updated' };
  }

  const nextTokens = tokens.filter((t) => normBaseTag(t) !== targetBase);
  return { next: nextTokens.join(', '), action: 'removed' };
}

export function mergeTagsIntoPrompt(
  prompt: string,
  incomingTagsText: string
): { next: string; addedCount: number } {
  const incomingTokens = splitPromptTokens(incomingTagsText);
  if (incomingTokens.length === 0) {
    return { next: prompt, addedCount: 0 };
  }

  const existingNormalized = prompt.replace(/\r\n/g, '\n');
  if (existingNormalized.includes('\n')) {
    const existingSet = new Set(splitPromptTokens(existingNormalized).map(normBaseTag));
    const uniqueIncoming: string[] = [];
    const seenIncoming = new Set<string>();
    for (const tok of incomingTokens) {
      const key = normBaseTag(tok);
      if (!key || existingSet.has(key) || seenIncoming.has(key)) continue;
      seenIncoming.add(key);
      uniqueIncoming.push(tok);
    }
    if (uniqueIncoming.length === 0) {
      return { next: prompt, addedCount: 0 };
    }
    const trimmed = existingNormalized.trimEnd();
    const joined = uniqueIncoming.join(', ');
    return {
      next: trimmed ? `${trimmed}\n${joined}` : joined,
      addedCount: uniqueIncoming.length
    };
  }

  const existingTokens = splitPromptTokens(prompt);
  const seen = new Set(existingTokens.map(normBaseTag));
  const added: string[] = [];

  for (const tok of incomingTokens) {
    const key = normBaseTag(tok);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    added.push(tok);
  }

  if (added.length === 0) {
    return { next: existingTokens.join(', '), addedCount: 0 };
  }

  return {
    next: [...existingTokens, ...added].join(', '),
    addedCount: added.length
  };
}

export function removeTokensFromPrompt(
  prompt: string,
  tokensToRemove: string[],
  protectedNormSet?: Set<string>
): { next: string; removedCount: number } {
  const removeSet = new Set<string>();
  for (const tok of tokensToRemove) {
    const key = normBaseTag(tok);
    if (!key) continue;
    if (protectedNormSet?.has(key)) continue;
    removeSet.add(key);
  }

  if (removeSet.size === 0) {
    return { next: prompt, removedCount: 0 };
  }

  const existingTokens = splitPromptTokens(prompt);
  const kept: string[] = [];
  let removedCount = 0;

  for (const tok of existingTokens) {
    if (removeSet.has(normBaseTag(tok))) {
      removedCount += 1;
    } else {
      kept.push(tok);
    }
  }

  return {
    next: kept.join(', '),
    removedCount
  };
}

export function toggleTextBlockInPrompt(
  prompt: string,
  block: string
): { next: string; action: 'added' | 'removed' } {
  const cleanBlock = String(block || '').replace(/\r\n/g, '\n').trim();
  if (!cleanBlock) return { next: prompt, action: 'removed' };

  const normalizedPrompt = String(prompt || '').replace(/\r\n/g, '\n');
  if (normalizedPrompt.includes(cleanBlock)) {
    const next = normalizedPrompt
      .split(cleanBlock)
      .join('')
      .replace(/^[,\s，]+|[,\s，]+$/g, '')
      .replace(/,\s*,+/g, ', ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { next, action: 'removed' };
  }

  const trimmedPrompt = normalizedPrompt.trim();
  if (!trimmedPrompt) {
    return { next: cleanBlock, action: 'added' };
  }

  const sep = trimmedPrompt.includes('\n') || cleanBlock.includes('\n') ? '\n\n' : ', ';
  return { next: `${trimmedPrompt}${sep}${cleanBlock}`, action: 'added' };
}

function matchesQuery(en: string, zh: string, py: string, q: string): boolean {
  if (!q) return true;
  const lower = q.toLowerCase().trim();
  if (!lower) return true;
  if (en.toLowerCase().includes(lower)) return true;
  if (zh.toLowerCase().includes(lower)) return true;
  if (lower.length >= 2 && /^[a-z0-9]+$/.test(lower) && py) {
    const [full = '', ini = ''] = py.split('|');
    if (full.includes(lower) || ini.includes(lower)) return true;
  }
  return false;
}

export function buildTagCategoryIndex(dataset: PromptForgeDataset): Map<string, string> {
  const map = new Map<string, string>();
  for (const cat of dataset.categories) {
    for (const [en] of cat.tags) {
      map.set(normTag(en), cat.id);
    }
  }
  return map;
}

export function searchForgeTags(
  dataset: PromptForgeDataset,
  query: string,
  categoryId: string,
  showNsfw: boolean,
  limit = 160
): TagSearchMatch[] {
  const results: TagSearchMatch[] = [];
  const q = query.trim();

  for (const cat of dataset.categories) {
    if (!showNsfw && cat.isNsfw) continue;
    if (categoryId && categoryId !== 'all' && cat.id !== categoryId) continue;

    for (const [en, zh, py] of cat.tags) {
      if (!showNsfw && /^(nsfw|explicit)$/i.test(en.trim())) continue;
      if (matchesQuery(en, zh, py, q)) {
        results.push({ catId: cat.id, catName: cat.name, en, zh });
        if (results.length >= limit) return results;
      }
    }
  }
  return results;
}

export function searchForgeCharacters(
  dataset: PromptForgeDataset,
  query: string,
  groupFilter: string,
  limit = 100
): CharSearchMatch[] {
  const results: CharSearchMatch[] = [];
  const q = query.trim();

  for (const [en, zh, game, group, autoTags, py] of dataset.characters) {
    if (groupFilter && groupFilter !== 'all' && group !== groupFilter) continue;
    if (matchesQuery(`${en} ${game}`, zh, py, q)) {
      results.push({ en, zh, game, group, autoTags });
      if (results.length >= limit) return results;
    }
  }
  return results;
}

const STYLE_CATS = new Set(['style', 'lighting', 'camera', 'composition', 'weather', 'moss']);

export function classifyTagsByRole(
  rawTags: string[],
  dataset?: PromptForgeDataset | null
): { styleTags: string[]; subjectTags: string[] } {
  const tagCatMap = dataset ? buildTagCategoryIndex(dataset) : null;
  const styleTags: string[] = [];
  const subjectTags: string[] = [];
  const seen = new Set<string>();

  const styleRegex =
    /(style|lighting|shadow|backlight|rim light|bokeh|depth of field|cinematic|watercolor|oil painting|anime|cel shading|lineart|monochrome|sketch|pixel art|impasto|gouache|palette|pastel|neon|film grain|35mm|vintage|retro|chiaroscuro|ambient|sunlight|moonlight|from above|from below|close-up|wide shot|fisheye|dutch angle|view|shot|lens|blur|bloom|glow|aesthetic)/i;

  for (const raw of rawTags) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = normTag(clean);
    if (seen.has(key)) continue;
    seen.add(key);

    const catId = tagCatMap?.get(key);
    if ((catId && STYLE_CATS.has(catId)) || styleRegex.test(clean)) {
      styleTags.push(clean);
    } else {
      subjectTags.push(clean);
    }
  }
  return { styleTags, subjectTags };
}

export function buildMossNaturalCaption(
  rawTags: string[],
  dataset: PromptForgeDataset,
  templateId: 'general' | 'character' | 'film' | 'poster' | 'info' = 'general'
): string {
  const cleanTags = rawTags.map((t) => t.trim()).filter(Boolean);
  if (cleanTags.length === 0) return '';

  const tagCatMap = buildTagCategoryIndex(dataset);
  const grouped: Record<string, string[]> = {};
  for (const t of cleanTags) {
    const cid = tagCatMap.get(normTag(t)) || 'extra';
    (grouped[cid] = grouped[cid] || []).push(t);
  }
  const take = (...ids: string[]) => ids.flatMap((id) => grouped[id] || []);

  const base = take('base');
  const who = base.includes('1girl')
    ? 'a girl'
    : base.includes('1boy')
      ? 'a boy'
      : base.includes('2girls')
        ? 'two girls'
        : base.includes('2boys')
          ? 'two boys'
          : 'a character';

  const attrs = [...take('hair'), ...take('face'), ...take('body')];
  const cloth = take('clothing', 'accessory');
  const expr = take('expression');
  const pose = take('pose');
  const props = take('props');
  const scene = take('environment');
  const weather = take('weather');
  const light = take('lighting');
  const cam = take('camera', 'composition');
  const style = take('style', 'moss', 'text', 'extra').filter(
    (x) =>
      !/^(score_|masterpiece|best quality|highres|absurdres|sensitive|nsfw|explicit|safe|rating)/i.test(
        x
      )
  );

  const preMap: Record<string, string> = {
    general: 'A detailed anime illustration of ',
    character: 'An anime character reference sheet of ',
    film: 'A cinematic anime film still of ',
    poster: 'An anime poster illustration of ',
    info: 'A clean infographic illustration of '
  };

  let out = (preMap[templateId] || preMap.general) + who;
  if (attrs.length) out += ` with ${attrs.join(', ')}`;

  const parts: string[] = [];
  const push = (arr: string[], pre = '') => {
    if (arr.length) parts.push(`${pre}${arr.join(', ')}`);
  };
  push(cloth, 'wearing ');
  push(expr);
  push(pose);
  push(props, 'holding ');
  push(scene, 'in ');
  push(weather);
  push(light);
  push(cam);
  push(style, 'in the style of ');

  if (parts.length) out += `, ${parts.join(', ')}`;
  if (templateId === 'poster') out += ', with clean negative space for the headline';
  if (templateId === 'character') out += ', plain white background';
  if (templateId === 'info') out += ', flat vector style with clear section separators';

  out = out.replace(/\s+/g, ' ').trim();
  if (!/[.!?]$/.test(out)) out += '.';
  return out;
}

const NEG_RULES: Array<[string[], string[]]> = [
  [['1girl'], ['1boy', 'male']],
  [['1boy'], ['1girl', 'female']],
  [['solo'], ['multiple girls', 'multiple boys', '2girls', '2boys']],
  [['multiple girls', '2girls', '2boys', 'multiple boys'], ['solo']],
  [['day'], ['night']],
  [['night'], ['day']],
  [['indoors'], ['outdoors']],
  [['outdoors'], ['indoors']],
  [['summer'], ['winter']],
  [['winter'], ['summer']],
  [['full body'], ['close-up']],
  [['close-up'], ['full body']],
  [['from above'], ['from below']],
  [['from below'], ['from above']],
  [['looking at viewer'], ['looking away']],
  [['looking away'], ['looking at viewer']],
  [['closed eyes'], ['open eyes']],
  [['open eyes'], ['closed eyes']],
  [['long hair'], ['short hair']],
  [['short hair'], ['long hair']],
  [['open mouth'], ['closed mouth']],
  [['closed mouth'], ['open mouth']],
  [['smile'], ['crying', 'sad']],
  [['standing'], ['sitting', 'lying']],
  [['sitting'], ['standing']],
  [['lying'], ['standing']],
  [['front view'], ['from behind']],
  [['from behind'], ['front view']],
  [['portrait'], ['full body']],
  [['upper body'], ['full body']]
];

const NEG_HUMAN = [
  'bad anatomy',
  'bad hands',
  'poorly drawn hands',
  'missing fingers',
  'extra fingers',
  'fused fingers',
  'too many fingers',
  'mutated hands',
  'deformed hands',
  'bad feet',
  'extra toes',
  'missing toes',
  'fused toes',
  'bad teeth',
  'poorly drawn face',
  'bad face',
  'deformed face',
  'asymmetric eyes',
  'cross-eyed',
  'bad eyes',
  'extra eyes',
  'missing eyes',
  'extra ears',
  'missing ears',
  'long neck',
  'twisted body',
  'disfigured',
  'floating limbs',
  'disconnected limbs',
  'malformed limbs',
  'missing arms',
  'missing legs',
  'extra arms',
  'extra legs',
  'extra heads',
  'two heads',
  'missing head',
  'wrong anatomy',
  'bad proportions'
];

const NEG_CORE = [
  'lowres',
  'worst quality',
  'low quality',
  'blurry',
  'jpeg artifacts',
  'bad anatomy',
  'bad hands',
  'missing fingers',
  'extra fingers',
  'mutated hands',
  'poorly drawn face',
  'watermark',
  'signature',
  'logo',
  'username',
  'cropped',
  'out of frame',
  'bad proportions',
  'extra limbs'
];

const NEG_COMPOSE = [
  'bad composition',
  'bad perspective',
  'multiple views',
  'multiple panels',
  'border',
  'frame',
  'white border',
  'letterboxed',
  'cluttered',
  'messy'
];

const NEG_TEXT = [
  'text',
  'subtitles',
  'caption',
  'text box',
  'ui',
  'watermark',
  'signature',
  'username',
  'logo',
  'web address',
  'timestamp',
  'dated',
  'patreon'
];

const NEG_LIGHT = [
  'overexposed',
  'underexposed',
  'harsh lighting',
  'harsh shadow',
  'bad shadow',
  'bloom',
  'vignetting',
  'lens flare'
];

const NEG_QUALITY = [
  'lowres',
  'worst quality',
  'low quality',
  'less detailed',
  'unfinished',
  'sketch',
  'rough sketch',
  'washed out',
  'oversaturated',
  'undersaturated',
  'noise',
  'grain',
  'pixelated',
  'compression artifacts',
  'chromatic aberration',
  'motion blur',
  'smudged',
  'low contrast'
];

const STYLE_GUARDS: Array<{ when: RegExp; drop: string[] }> = [
  {
    when: /watercolor|gouache|ink wash|sumi-e|painterly|visible brushstrokes|paper texture|storybook|picture book/i,
    drop: [
      'grain',
      'noise',
      'smudged',
      'less detailed',
      'low contrast',
      'washed out',
      'pixelated',
      'compression artifacts',
      'sketch',
      'rough sketch',
      'unfinished',
      'aliasing',
      'blurry'
    ]
  },
  {
    when: /pixel art|pixelated|8-bit|16-bit|retro game|voxel/i,
    drop: ['pixelated', 'aliasing', 'noise', 'grain', 'compression artifacts', 'motion blur']
  },
  {
    when: /sketch|rough sketch|lineart|clean lineart|monochrome|sumi-e/i,
    drop: ['sketch', 'rough sketch', 'unfinished', 'less detailed', 'low contrast', 'washed out', 'smudged']
  },
  {
    when: /film|vintage|retro|analog|35mm|polaroid|disposable camera|film grain/i,
    drop: [
      'grain',
      'noise',
      'chromatic aberration',
      'vignetting',
      'lens flare',
      'motion blur',
      'compression artifacts',
      'jpeg artifacts'
    ]
  },
  {
    when: /flat color|flat design|minimalist|vector art|graphic design|print design/i,
    drop: ['flat color', 'less detailed', 'low contrast', 'washed out', 'noise', 'grain', 'smudged', 'oversaturated']
  },
  {
    when: /high contrast|vivid colors|saturated|neon|glowing/i,
    drop: ['oversaturated', 'low contrast', 'washed out', 'undersaturated', 'desaturated']
  },
  {
    when: /3d|octane|blender|render|cgi|claymation/i,
    drop: ['cluttered', 'messy', 'noise', 'grain']
  },
  {
    when: /cyberpunk|science fiction|steampunk|post-apocalyptic/i,
    drop: ['cluttered', 'messy']
  }
];

const NEG_BY_CAT: Record<string, string[]> = {
  base: NEG_HUMAN,
  body: NEG_HUMAN,
  hair: NEG_HUMAN,
  face: NEG_HUMAN,
  expression: ['poorly drawn face', 'bad face', 'deformed face', 'bad eyes', 'asymmetric eyes', 'cross-eyed'],
  pose: NEG_HUMAN,
  props: ['bad hands', 'poorly drawn hands', 'extra fingers', 'missing fingers'],
  environment: ['bad composition', 'bad perspective', 'out of frame', 'cropped'],
  weather: ['bad composition', 'bad perspective'],
  lighting: NEG_LIGHT,
  camera: NEG_COMPOSE,
  composition: NEG_COMPOSE,
  style: NEG_QUALITY,
  text: NEG_TEXT,
  clothing: ['bad hands'],
  accessory: ['bad hands'],
  monster: ['bad anatomy', 'wrong anatomy', 'alien anatomy', 'body horror'],
  moss: ['bad anatomy', 'bad hands', 'poorly drawn face']
};

const NEG_EXTRA = [
  ...NEG_QUALITY,
  ...NEG_COMPOSE,
  ...NEG_TEXT,
  ...NEG_LIGHT,
  ...NEG_HUMAN,
  'aliasing',
  'color banding',
  'sharpening artifacts',
  'double image',
  'distorted',
  'scan artifacts'
];

export function generateSmartNegative(
  positiveText: string,
  dataset?: PromptForgeDataset | null,
  full = false
): string {
  const rawTokens = positiveText
    .split(/[,，\n]+/)
    .map((s) => s.replace(/^\(([^:()]+):[\d.]+\)$/, '$1').trim())
    .filter(Boolean);

  const posSet = new Set(rawTokens.map(normTag));
  const nsfwPos = posSet.has('nsfw') || posSet.has('explicit') || posSet.has('sensitive');
  const lowerAll = positiveText.toLowerCase();

  const dropSet = new Set<string>();
  for (const g of STYLE_GUARDS) {
    if (g.when.test(lowerAll)) {
      g.drop.forEach((d) => dropSet.add(normTag(d)));
    }
  }

  const negSet = new Set<string>();
  const added: string[] = [];
  const add = (term: string) => {
    const k = normTag(term);
    if (!k || posSet.has(k) || negSet.has(k) || dropSet.has(k)) return;
    if (nsfwPos && /^(nsfw|explicit|sensitive|safe|questionable|general)$/i.test(k)) return;
    negSet.add(k);
    added.push(term.trim());
  };

  for (const t of NEG_CORE) add(t);

  if (dataset) {
    const tagCatMap = buildTagCategoryIndex(dataset);
    const seenCats = new Set<string>();
    for (const tok of rawTokens) {
      const cid = tagCatMap.get(normTag(tok));
      if (!cid || seenCats.has(cid)) continue;
      seenCats.add(cid);
      (NEG_BY_CAT[cid] || []).forEach(add);
    }
  }

  for (const [triggers, opposes] of NEG_RULES) {
    if (triggers.some((t) => posSet.has(normTag(t)))) {
      opposes.forEach(add);
    }
  }

  if (full) {
    NEG_EXTRA.forEach(add);
  }

  return added.join(', ');
}
