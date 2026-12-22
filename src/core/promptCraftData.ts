// Native interpretation of the layout method in https://github.com/Luxvanyu/prompt-craft (MIT).
// All rectangles use absolute xyxy coordinates until the final MOSS conversion.
export type Box = [number, number, number, number];
interface CoverLayout {
  id: string;
  name: string;
  desc: string;
  mainBox: Box;
  panelBoxes: Box[];
  textBoxes: Box[];
  propNote: string;
}
export const layouts: CoverLayout[] = [
  { id:'L1', name:'中轴海报', desc:'主角居中，双侧细节', mainBox:[208,240,816,1488],
    panelBoxes:[[32,480,192,848],[832,880,992,1248]], textBoxes:[[48,48,976,224],[832,272,992,576]],
    propNote:'Frame the centered figure with two narrow cutaways.' },
  { id:'L2', name:'右侧三连', desc:'人物靠左，右栏三格', mainBox:[32,240,672,1504],
    panelBoxes:[[688,240,992,608],[688,624,992,1008],[688,1024,992,1376]], textBoxes:[[32,32,992,224],[688,1392,992,1504]],
    propNote:'Read three close-ups down the right margin.' },
  { id:'L3', name:'左侧双格', desc:'人物靠右，左侧竖排', mainBox:[352,32,992,1312],
    panelBoxes:[[32,32,336,512],[32,784,336,1312]], textBoxes:[[32,1328,992,1504],[32,528,336,768]],
    propNote:'Stack a setting shot and a detail on the left.' },
  { id:'L4', name:'宽银幕', desc:'上下宽景夹住肖像', mainBox:[32,352,992,1168],
    panelBoxes:[[32,32,992,336],[32,1184,992,1504]], textBoxes:[[64,368,752,496],[784,960,960,1136]],
    propNote:'Echo the skyline in two panoramic strips. Keep the face below the title.' },
  { id:'L5', name:'对角切分', desc:'左上起笔，右下收束', mainBox:[192,304,832,1232],
    panelBoxes:[[32,32,432,288],[592,1248,992,1504]], textBoxes:[[448,32,992,288],[32,1248,576,1504]],
    propNote:'Carry the eye diagonally from upper left to lower right.' },
  { id:'L6', name:'底部胶片', desc:'上方大图，底部三格', mainBox:[32,224,992,1088],
    panelBoxes:[[32,1104,336,1504],[352,1104,672,1504],[688,1104,992,1504]], textBoxes:[[32,32,752,208],[768,32,992,208]],
    propNote:'Use a three-frame filmstrip below the portrait.' },
  { id:'L7', name:'四角相册', desc:'四角特写环绕竖幅', mainBox:[256,208,768,1328],
    panelBoxes:[[32,208,240,512],[784,208,992,512],[32,1024,240,1328],[784,1024,992,1328]],
    textBoxes:[[32,32,992,192],[256,1344,768,1504]], propNote:'Balance the tall figure with four corner details.' },
  { id:'L8', name:'通栏特写', desc:'满幅单人，侧边题字', mainBox:[32,32,992,1504],
    panelBoxes:[], textBoxes:[[48,64,224,960],[672,1296,960,1472]],
    propNote:'Use a full-bleed portrait with props in the foreground and vertical type at far left.' }
];

export const themes = [
  ['医院/诊所','a clinic','stethoscope, glass vial, pulse monitor','ピッ'],
  ['航班/空乘','an aircraft cabin','boarding pass, oval window, service cart','ゴォー'],
  ['神社/巫女','a shrine','red torii, sacred bell, paper charms','シャン'],
  ['咖啡厅/女仆','a maid cafe','porcelain cup, lace apron, strawberry tart','カラン'],
  ['电车/通勤','a commuter train','hand straps, rail map, ticket','ガタン'],
  ['魔法少女/奇幻','a magical city','star wand, crystal brooch, ribbon','キラッ'],
  ['校园/教室','a classroom','chalkboard, notebook, pencil case','キーン'],
  ['温泉/旅馆','a hot spring inn','cedar bucket, folded towel, lantern','ちゃぷ'],
  ['海滩/泳装','a summer beach','striped parasol, shell, beach ball','ザザー'],
  ['办公室/OL','an office','laptop, coffee mug, files','カタカタ'],
  ['直播间/主播','a streaming booth','microphone, headphones, ring light','ピコン'],
  ['便利店/打工','a convenience store','barcode scanner, receipt, shopping basket','ピッピッ']
];
export const presets = {
  light: ['光线','soft window light','hard rim light','warm sunset','neon reflections'],
  palette: ['色板','mint and ivory','cobalt and gold','rose and charcoal','peach and teal'],
  angle: ['机位','eye level','low angle','overhead view'],
  shot: ['景别','medium shot','full figure','close portrait'],
  mood: ['情绪','quiet anticipation','joyful surprise','dreamy nostalgia'],
  finish: ['质感','matte gouache','glossy cel shading','grainy screen print'],
  pose: ['动作','turning toward the viewer','waving hello','glancing over one shoulder']
};
export type CoverState = Record<keyof typeof presets, string> & {
  layoutId: string; theme: number; character: string; title: string; sound: string;
};
function pick<T>(items: T[]): T { return items[Math.floor(Math.random() * items.length)]; }
export function rollRandomPromptCraft(currentLayoutId?: string): CoverState {
  const theme = Math.floor(Math.random() * themes.length);
  const style = Object.fromEntries(Object.entries(presets).map(([key, choices]) =>
    [key, pick(choices.slice(1))])) as Record<keyof typeof presets, string>;
  return { ...style, layoutId: pick(layouts.filter(l => l.id !== currentLayoutId)).id, theme,
    character: pick(['a silver-haired traveler in a navy coat','a cheerful adult with short pink hair','a musician with braided hair']),
    title: pick(['Daybreak','Blue Hour','Lucky Star','Encore']), sound: themes[theme][3] };
}

export function coverRegions(s: CoverState) {
  const layout = layouts.find(l => l.id === s.layoutId)!;
  const props = themes[s.theme][2].split(', ');
  const texts = [s.title, s.sound];
  return [
    { label:'character', caption: s.character + ', ' + s.pose, box:layout.mainBox, text:'' },
    ...layout.panelBoxes.map((box,i) => ({ label:'object', caption:'Inset of ' + (props[i] || themes[s.theme][1]), box, text:'' })),
    ...layout.textBoxes.map((box,i) => ({ label:'text', caption:i ? 'Sound effect sticker' : 'Cover title', box, text:texts[i].trim() }))
      .filter(item => item.text)
  ];
}

export function compileNineSegmentCoverPrompt(s: CoverState): string {
  const l = layouts.find(v => v.id === s.layoutId)!;
  const [, scene, props] = themes[s.theme];
  const [main,...rest] = coverRegions(s);
  const describe = (item: typeof main) => `${item.caption}${item.text ? ' "' + item.text + '"' : ''} at [${item.box.join(', ')}]`;
  return [
    'Vertical illustrated manga cover, 1024 × 1536 pixels, ' + s.finish + '.',
    'Set the scene in ' + scene + '.',
    'Use pixel coordinates [left, top, right, bottom]. ' + l.propNote,
    'Main subject: ' + describe(main) + '.',
    'Camera: ' + s.angle + ', ' + s.shot + '.',
    'Light the scene with ' + s.light + ' in a palette of ' + s.palette + '.',
    'Recurring props: ' + props + '. ' + rest.filter(r => r.label === 'object').map(describe).join('. '),
    rest.filter(r => r.label === 'text').map(describe).join('. ') || 'No lettering.',
    'Convey ' + s.mood + '. Keep facial features clear, panel borders crisp and colors consistent.'
  ].join('\n\n');
}

export function compileMossCoverLayoutJson(s: CoverState): string {
  const [, scene, props] = themes[s.theme];
  const layout = layouts.find(l => l.id === s.layoutId)!;
  const caption = ['Manga cover in ' + scene, props, layout.propNote, s.light, s.palette, s.angle,
    s.shot, s.mood, s.finish].join(', ');
  const items = coverRegions(s).map(({ label, caption, box:[x,y,r,b], text }) => ({
    label, caption, ...(text ? { text } : {}), bbox:[y-768,x-512,b-768,r-512]
  }));
  return JSON.stringify({ width:1024, height:1536, bbox_coord_space:'abs_centralized',
    bbox_format:'yxyx', summary:{ caption }, items });
}
