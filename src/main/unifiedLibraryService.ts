import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { LibraryCategory, LibraryItem, LibraryQueryParams, LibraryQueryResult, LibraryStatus } from '../shared/types';

interface Paths {
  pythonPath?: string;
  privateLibraryDbPath?: string;
  privateLibraryMediaDir?: string;
  danbooruDbPath?: string;
}

const script = String.raw`
import json, sys, sqlite3, pathlib, urllib.parse, re
first = json.loads(sys.stdin.readline())
p = first['params']['config']
path = pathlib.Path(p['path']).resolve()
db = sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)
db.execute('PRAGMA trusted_schema=OFF')
db.execute('PRAGMA query_only=ON')
db.execute('PRAGMA temp_store=MEMORY')
db.execute('PRAGMA cache_size=-16000')
db.row_factory = sqlite3.Row
unified = p['private'] or db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='items'").fetchone()
media = pathlib.Path(p['media']).resolve() if unified and p.get('media') else None
if unified:
    fields_sql = """id, lib_type AS libType, coalesce(category,'') AS category, name, value, alias,
        series, rating, thumb_rel, popularity, source"""
    base, kind = ' FROM items', 'lib_type'
else:
    def fields(table, mapping):
        cols = {r[1] for r in db.execute('PRAGMA table_info('+table+')')}
        return ','.join((x if x in cols else fallback)+' AS '+x for x,fallback in mapping.items())
    chars = fields('characters',dict(id='tag',name_cn="''",name='tag',series="''",aliases="''",post_count='0'))
    tags = fields('tags',dict(cn="''",aliases="''",post_count='0'))
    adult = re.compile(r'nsfw|explicit|nude|naked|sex|penis|vagina|nipples|pussy|cumshot|fellatio|orgasm|masturbat|bondage|anus|anal_|breasts_out|panties|underwear|gore|rape|loli|shota',re.I)
    db.create_function('classify',1,lambda tag:'r18' if adult.search(tag or '') else 'sfw')
    source = """SELECT id,'character' libType,coalesce(nullif(series,''),'角色') category,
        coalesce(nullif(name_cn,''),nullif(name,''),tag) name,tag value,aliases alias,series,
        'sfw' rating,NULL thumb_rel,post_count popularity,'danbooru' source
        FROM (SELECT tag,"""+chars+""" FROM characters)
        UNION ALL SELECT tag,CASE category WHEN 1 THEN 'artist' ELSE 'tag' END,
        CASE category WHEN 1 THEN '画师' ELSE '标签' END,coalesce(nullif(cn,''),tag),tag,aliases,'',
        CASE category WHEN 1 THEN 'sfw' ELSE classify(tag) END,NULL,post_count,'danbooru'
        FROM (SELECT tag,category,"""+tags+""" FROM tags WHERE category IN (0,1))"""
    base, kind, fields_sql = ' FROM ('+source+')', 'libType', '*'

categories, totals = {}, {}
def counts(field):
    return dict(db.execute('SELECT '+field+',count(*)'+base+' GROUP BY '+field))

def status():
    meta = {}
    if unified and db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='meta'").fetchone():
        rows = db.execute('SELECT * FROM meta')
        columns = [c[0] for c in rows.description]
        if 'total_items' in columns:
            meta = dict(rows.fetchone() or {})
        else:
            meta = {r[0]:r[1] for r in rows}
    def read(key, field):
        value = meta.get(key)
        return json.loads(value) if value is not None else counts(field)
    types = read('type_counts',kind)
    result = dict(mounted=True,mode='unified_db' if unified else 'danbooru_db',path=str(path),
        totalItems=int(meta.get('total_items',sum(types.values()))),typeCounts=types,ratingCounts=read('rating_counts','rating'))
    if media: result['mediaDir']=str(media)
    return result

def item(row):
    d = {k:v for k,v in dict(row).items() if v is not None}
    rel = d.pop('thumb_rel',None)
    if media and rel and not pathlib.Path(rel).is_absolute():
        thumb = (media/rel).resolve()
        if media in thumb.parents and thumb.is_file():
            d['thumbUrl']='neko-media://file/?path='+urllib.parse.quote(str(thumb),safe='')
    return d
def handle(action,q):
    if action=='status': return status()
    size = q['pageSize']
    lib, stage = q.get('libType','all'), bool(q.get('includeStage'))
    allowed = ['sfw'] + [r for r,k in [('ecchi','allowEcchi'),('r18','allowR18'),('r18g','allowR18G')] if q.get(k) is True]
    key = (lib,tuple(allowed),stage,q.get('category') or '')
    cacheable = not q.get('query')
    if action=='categories' and cacheable and key in categories: return categories[key]
    args = allowed[:]
    where = ['rating COLLATE BINARY IN ('+','.join('?' for _ in allowed)+')']
    if lib=='lighting' and stage:
        where.append(kind+" IN ('lighting','stage')")
    elif lib!='all':
        where.append(kind+'=?')
        args.append(lib)
    if q.get('category'):
        where.append('category=?')
        args.append(q['category'])
    if q.get('query'):
        where.append("instr(lower(name||' '||value||' '||coalesce(alias,'')||' '||coalesce(series,'')),lower(?))")
        args.append(q['query'])
    filtered = base+' WHERE '+' AND '.join(where)
    if action=='categories':
        result = [dict(r) for r in db.execute("SELECT coalesce(category,'') name,count(*) count,min("+kind+") libType"+filtered+" GROUP BY coalesce(category,'') ORDER BY count DESC",args)]
        if cacheable:
            categories[key] = result
            totals[key] = sum(r['count'] for r in result)
        return result
    if action=='random':
        sql = 'SELECT '+fields_sql+',row_number() OVER (PARTITION BY '+kind+' ORDER BY random()) seq'+filtered
        result = [item(r) for r in db.execute('SELECT * FROM ('+sql+') ORDER BY seq LIMIT ?',args+[size])]
        for r in result: r.pop('seq')
        return result
    if cacheable and key in totals:
        total = totals[key]
    else:
        total = db.execute('SELECT count(*)'+filtered,args).fetchone()[0]
        if cacheable: totals[key] = total
    page = min(q['page'],max(1,(total+size-1)//size))
    rows = db.execute('SELECT '+fields_sql+filtered+' ORDER BY popularity DESC,'+kind+',id LIMIT ? OFFSET ?',args+[size,(page-1)*size])
    return dict(items=[item(r) for r in rows],total=total,page=page,pageSize=size)

def respond(request):
    try:
        data = handle(request['action'],request['params'])
        response = dict(id=request['id'],ok=True,data=data,error=None)
        line = json.dumps(response,ensure_ascii=False)
    except Exception as exc:
        line = json.dumps(dict(id=request['id'],ok=False,data=None,error=str(exc)))
    print(line)
    sys.stdout.flush()

respond(first)
for line in sys.stdin:
    respond(json.loads(line))
db.close()
`;

const builtin: LibraryStatus = { mounted:false, mode:'builtin_only', totalItems:0, typeCounts:{}, ratingCounts:{} };

function startWorker(pythonPath:string, key:string) {
  const child = spawn(pythonPath, ['-I','-X','utf8','-u','-c',script],
    { stdio:['pipe','pipe','pipe'], windowsHide:true });
  const pending = new Map<number,{ resolve:(value:unknown)=>void; reject:(error:Error)=>void; timer:NodeJS.Timeout }>();
  let sequence = 0;
  let stderr = '';
  function stop(error = new Error('词库连接已关闭')) {
    if (worker?.child === child) worker = undefined;
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(error);
    }
    pending.clear();
    if (child.exitCode === null && !child.killed) child.kill();
  }
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-2048); });
  child.once('error', stop);
  child.stdin.on('error', stop);
  child.stdout.on('error', stop);
  child.once('close', () => stop(new Error(stderr.trim().split('\n').pop() || '词库进程已退出')));
  createInterface({input:child.stdout}).on('line', line => {
    try {
      const response = JSON.parse(line);
      const request = pending.get(response.id);
      if (!request) return;
      pending.delete(response.id);
      clearTimeout(request.timer);
      if (response.ok) request.resolve(response.data);
      else request.reject(new Error(response.error));
    } catch { stop(new Error('无法解析词库结果')); }
  });
  function send(action:string, params:LibraryQueryParams) {
    return new Promise<unknown>((resolve,reject) => {
      const id = ++sequence;
      const line = JSON.stringify({id,action,params});
      const timer = setTimeout(() => stop(new Error('词库请求超时')),15000);
      pending.set(id,{resolve,reject,timer});
      child.stdin.write(line+'\n');
    });
  }
  return {key,child,send,stop};
}

let worker: ReturnType<typeof startWorker> | undefined;
export function disposeUnifiedLibraryWorker() {
  worker?.stop();
}

async function run<T>(config: Paths, action: string, fallback: T, params: LibraryQueryParams = {}): Promise<T> {
  const path = config.privateLibraryDbPath || config.danbooruDbPath;
  const pythonPath = config.pythonPath?.trim() || 'python';
  const paths = {path, private:!!config.privateLibraryDbPath, media:config.privateLibraryMediaDir};
  const key = JSON.stringify([pythonPath,paths]);
  if (worker && (worker.key !== key || worker.child.exitCode !== null)) disposeUnifiedLibraryWorker();
  if (!path) return fallback;
  const pageSize = Math.max(1, Math.min(100, Math.floor(params.pageSize || 24)));
  const page = Math.max(1, Math.floor(params.page || 1));
  worker ??= startWorker(pythonPath,key);
  const payload = {...params,page,pageSize,config:paths};
  return worker.send(action,payload) as Promise<T>;
}

export const getUnifiedLibraryStatus = (config: Paths) =>
  run(config, 'status', builtin).catch(error => ({ ...builtin, error: String(error) }));
export const getUnifiedLibraryCategories = (config: Paths, params?: LibraryQueryParams) =>
  run<LibraryCategory[]>(config, 'categories', [], params);
export const queryUnifiedLibrary = (config: Paths, params?: LibraryQueryParams) =>
  run<LibraryQueryResult>(config, 'query', { items:[], total:0, page:1, pageSize:params?.pageSize || 24 }, params);
export const randomUnifiedLibrary = (config: Paths, params?: LibraryQueryParams) =>
  run<LibraryItem[]>(config, 'random', [], params);
