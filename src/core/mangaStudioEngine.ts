// Native format adapter for https://github.com/Lotus0614/moss-manga-studio (MIT License).
export const SHAPES = {
  rect: ['矩形', 'rectangular panel'], 'slant-top': ['斜切上边', 'diagonal upper edge'],
  'slant-side': ['斜切侧边', 'slanted side edge'], 'bleed-top': ['上出血', 'bleed to top'],
  'bleed-bottom': ['下出血', 'bleed to bottom'], 'bleed-left': ['左出血', 'bleed to left'],
  'bleed-right': ['右出血', 'bleed to right'], 'bleed-all': ['满版', 'full bleed'],
  circle: ['圆形', 'circular inset']
};
export const FRAMES = { border: ['描边', 'thin black border'], none: ['无边', 'borderless'], thick: ['粗边', 'heavy black border'] };
export const CAMERAS = {
  eye: ['平视', 'eye level'], high: ['俯视', 'high angle'], low: ['仰视', 'low angle'],
  wide: ['全景', 'wide shot'], medium: ['中景', 'medium shot'], close: ['特写', 'close-up'],
  xclose: ['大特写', 'extreme close-up'], ots: ['过肩', 'over-the-shoulder shot'], dutch: ['荷兰角', 'dutch angle']
};
export const STYLES = {
  mono: ['黑白网点', 'monochrome manga with ink and screentones', 'monochrome'],
  color: ['彩色', 'full color comic with clean ink lines', 'full_color'],
  sketch: ['线稿', 'black ink line art on white paper', 'lineart'],
  real: ['写实', 'cinematic live action comic', 'photorealistic']
};
export const BUBBLE_KINDS = {
  speech: ['对白', 'oval speech balloon'], thought: ['内心', 'cloud thought balloon'],
  shout: ['喊叫', 'spiky shout balloon'], whisper: ['耳语', 'dotted whisper balloon'],
  narration: ['旁白', 'rectangular narration box'], sfx: ['拟声', 'bold sound effect lettering']
};
export type MangaSizePresetId = 'page' | 'page-hd' | 'square' | 'wide';
type Size = [number, number];
type Box = [number, number, number, number];
export const SIZE_PRESETS: Record<MangaSizePresetId, Size> = {
  page: [768, 1280], 'page-hd': [1152, 1920], square: [1024, 1024], wide: [1536, 1024]
};
export type MangaShapeId = keyof typeof SHAPES;
export type MangaFrameId = keyof typeof FRAMES;
export type MangaCameraId = keyof typeof CAMERAS;
export type MangaStyleId = keyof typeof STYLES;
export type MangaBubbleKind = keyof typeof BUBBLE_KINDS;
export type MangaItemType = 'panel' | 'bubble' | 'character' | 'native';
export interface MangaCharacter { id: string; ref: string; name: string; look: string; variant?: string }
export interface MangaItem {
  id: string; type: MangaItemType; bbox: Box;
  shape?: MangaShapeId; frame?: MangaFrameId; camera?: MangaCameraId; desc?: string;
  kind?: MangaBubbleKind; text?: string; size?: number; vertical?: boolean;
  ref?: string; variant?: string; label?: string; caption?: string; tags?: string[]; palette?: unknown[];
}
export interface MangaPage {
  id: string; title: string; size: Size; style: MangaStyleId; vertical: boolean; items: MangaItem[]; notes?: string;
}
export interface MangaProject {
  id: string; name: string; characters: MangaCharacter[]; pages: MangaPage[]; updatedAt: string;
}
export interface MangaWarning { level: 'error' | 'warn'; code: string; message: string; target?: string }
export interface MangaCompileResult {
  doc: {
    summary: { caption: string; meta: string[] }; items: Array<Record<string, unknown>>;
    bbox_coord_space: 'abs_centralized'; bbox_format: 'yxyx';
  };
  json: string; warnings: MangaWarning[]; stats: { items: number; chars: number; bytes: number };
}

export function toMossBbox([l,t,r,b]: Box, [w,h]: Size): Box {
  return [t-h/2, l-w/2, b-h/2, r-w/2];
}
export function fromMossBbox([t,l,b,r]: Box, [w,h]: Size): Box {
  return [l+w/2, t+h/2, r+w/2, b+h/2];
}
export function snapToGrid(value: number, grid = 16) {
  return Math.round(value / grid) * grid;
}

export function validateMangaPage(page: MangaPage, doc: MangaCompileResult['doc']): MangaWarning[] {
  const warnings: MangaWarning[] = [];
  const [w,h] = page.size;
  if (page.size.some(n => !Number.isFinite(n) || n <= 0 || n % 16))
    warnings.push({ level: 'error', code: 'size', message: '页面宽高须为 16 的正整数倍' });
  if (!doc.items.length) warnings.push({ level: 'warn', code: 'empty', message: '页面还没有内容' });
  page.items.forEach((item, i) => {
    const [l,t,r,b] = item.bbox;
    const flag = (code: string, message: string, level: MangaWarning['level'] = 'warn') =>
      warnings.push({ level, code, message: (i+1) + ' · ' + message, target: item.id });
    if (!(r > l && b > t) || !item.bbox.every(Number.isFinite)) flag('bbox', '宽高必须大于零', 'error');
    if (!item.shape?.startsWith('bleed-') && (l < 0 || t < 0 || r > w || b > h))
      flag('bounds', '超出页面，请调整坐标或选择出血形状', 'error');
    if ((item.type === 'panel' || item.type === 'character') && !item.desc?.trim() && !item.caption?.trim())
      flag('desc', '请填写画面描述');
    if ((item.type === 'bubble' || item.label === 'text') && !item.text?.trim()) flag('text', '请填写文字');
    if (item.type === 'native' && !item.caption?.trim()) flag('caption', '原生项缺少 caption');
    if (item.type === 'panel' && item.camera === 'xclose' && (r-l)*(b-t) < w*h*0.1)
      flag('xclose', '大特写分格偏小，建议放大');
  });
  return warnings;
}

export function compileMangaPage(page: MangaPage, project?: MangaProject): MangaCompileResult {
  const [,style,meta] = STYLES[page.style];
  const cast = new Set<string>();
  let panel = 0;
  const items = page.items.map(item => {
    let label = 'object';
    let parts: (string | undefined)[] = [];
    if (item.type === 'panel') {
      parts = ['PANEL ' + ++panel, SHAPES[item.shape ?? 'rect'][1], FRAMES[item.frame ?? 'border'][1],
        CAMERAS[item.camera ?? 'eye'][1], item.desc];
    } else if (item.type === 'bubble') {
      label = 'text';
      parts = [BUBBLE_KINDS[item.kind ?? 'speech'][1], item.desc,
        (item.vertical ?? page.vertical) ? 'vertical lettering, columns right to left' : 'horizontal lettering',
        item.size ? item.size + 'px' : undefined];
    } else if (item.type === 'character') {
      label = 'character';
      const actor = project?.characters.find(c => c.ref === item.ref);
      if (actor) cast.add([actor.ref, actor.name, actor.look, actor.variant].filter(Boolean).join(', '));
      parts = [item.ref, actor?.name, item.variant, item.desc];
    }
    return {
      label: item.label || label, caption: item.caption?.trim() || parts.filter(Boolean).join(', '),
      bbox: toMossBbox(item.bbox, page.size),
      ...(item.text ? { text: item.text } : {}),
      ...(item.tags?.length ? { tags: item.tags } : {}),
      ...(item.palette?.length ? { palette: item.palette } : {})
    };
  });
  const caption = [style, page.title, panel + ' panels', ...cast].filter(Boolean).join('\n');
  const doc: MangaCompileResult['doc'] = {
    summary: { caption, meta: ['comic', meta, ...(panel > 1 ? ['multi_panel'] : [])] },
    items, bbox_coord_space: 'abs_centralized', bbox_format: 'yxyx'
  };
  const json = JSON.stringify(doc, null, 2);
  return { doc, json, warnings: validateMangaPage(page, doc),
    stats: { items: items.length, chars: caption.length, bytes: new TextEncoder().encode(json).length } };
}

export function createMangaStarterTemplates(): MangaPage[] {
  const panel = (bbox: Box, desc: string, camera: MangaCameraId, shape: MangaShapeId = 'rect'): MangaItem =>
    ({ id: crypto.randomUUID(), type: 'panel', bbox, desc, camera, shape, frame: shape === 'bleed-all' ? 'none' : 'border' });
  const page = (title: string, items: MangaItem[], style: MangaStyleId = 'mono'): MangaPage =>
    ({ id: crypto.randomUUID(), title, size: [...SIZE_PRESETS.page], style, vertical: true, items });
  return [
    page('4格日常', [
      panel([32,32,736,320], '清晨，面包店刚开门', 'wide'),
      panel([32,336,736,624], '橘猫蹲在橱窗前', 'medium'),
      panel([32,640,736,928], '倒影里，两只猫耳面包刚出炉', 'close'),
      panel([32,944,736,1248], '橘猫和面包并排晒太阳', 'eye'),
      { id: crypto.randomUUID(), type: 'bubble', bbox: [576,976,688,1184], text: '早安！', kind: 'speech' }
    ]),
    page('热血跨格', [
      panel([32,32,736,352], '起跑线上，鞋底扬起细沙', 'close'),
      panel([0,368,768,960], '选手跃过栏架，手臂伸出画框', 'low', 'slant-top'),
      panel([32,976,736,1248], '冲线的瞬间，观众欢呼', 'dutch')
    ]),
    page('少女特写', [
      panel([32,32,736,832], '少女在花店窗边抬头微笑', 'close'),
      panel([32,848,368,1248], '眼眸映出一束花', 'xclose', 'circle'),
      panel([384,848,736,1248], '手中握着一张贺卡', 'high')
    ], 'color'),
    page('满版封面', [panel([0,0,768,1280], '星空下的旅行者，顶部留出书名空间', 'wide', 'bleed-all'),
      { id: crypto.randomUUID(), type: 'native', label: 'text', text: '星旅', caption: 'hand-lettered title', bbox: [96,64,672,288] }], 'color')
  ];
}
export function createDefaultMangaProject(): MangaProject {
  return { id: crypto.randomUUID(), name: '我的漫画', characters: [], pages: [createMangaStarterTemplates()[0]], updatedAt: new Date().toISOString() };
}

function guide(id: string, category: string, title: string, summary: string, snippet: string) {
  return { id, category, title, summary, snippet };
}
export const SFW_FRAMING_GUIDES = [
  guide('beat','节奏','起承转合','四格各承担一个动作，最后一格留给反应。','收尾格放大表情，省略对白，让反应停留一拍。'),
  guide('angle','机位','从全景到近景','先交代空间，再让视线跟随人物。','过肩镜头，前景肩线引导视线至对方的眼睛。'),
  guide('gap','间距','用格间留白计时','窄间距连接动作，宽间距暗示时间流逝。','格前留宽白沟，画面静止，表现片刻停顿。'),
  guide('speech','文字','气泡主次','先定位第一句，给回应留出较低的位置。','主气泡置于右上，回应在左下，尾尖避开眼睛。'),
  guide('cast','角色','保持识别点','固定发型、服装和一个随身物件。','沿用角色表中的发色、衣领和配饰，保持左右位置一致。')
];
export const ADULT_FRAMING_GUIDES = [
  guide('break','构图','破框越界','双方自愿的成年伴侣相拥时，用轮廓连接相邻画格。','成年伴侣相约拥抱，肩线越过格框，保留清晰轮廓。'),
  guide('inset','时间','嵌格时空窗口','在主格空白处补足相遇前的瞬间。','右上嵌格以 close-up 表现两人相视点头的瞬间。'),
  guide('dual','视角','同格双视角','利用镜面展示成年伴侣各自的反应。','前景 upper body，镜中 cowboy shot，保持视线相接。'),
  guide('white','留白','人物占比 70–90%','用纯白背景突出姿态，留出文字空间。','人物占画面 80%，纯白背景，侧边留白。'),
  guide('light','镜头','角度与光线','倾斜镜头增加动感，逆光简化背景。','from below, dutch angle, backlighting, see-through silhouette behind frosted glass'),
  guide('type','文字','竖排气泡','从右至左分列，标点跟随正文，边缘留一字宽。','xclose 眼神特写，竖排气泡右起，避开面部，短句分列。')
];
