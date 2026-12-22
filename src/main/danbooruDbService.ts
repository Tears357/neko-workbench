import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { ComfyConfig, DanbooruQuery, DanbooruStatus, DanbooruEntry } from '../shared/types';

const script = String.raw`
import sys, json, sqlite3, pathlib, unicodedata
p = json.loads(sys.stdin.buffer.read().decode('utf8'))
uri = pathlib.Path(p['path']).resolve().as_uri()
db = sqlite3.connect(uri + '?mode=ro', uri=True)
db.execute('PRAGMA trusted_schema=OFF')
db.execute('PRAGMA query_only=ON')
db.row_factory = sqlite3.Row
def count(sql):
    return db.execute(sql).fetchone()[0]

def lookup(kind):
    random = p['action'] == 'random'
    q = unicodedata.normalize('NFKC', p.get('query') or '').strip().lower()[:100]
    norm = ''.join(c for c in q if c.isalnum())
    args = dict(q=q, norm=norm or q, slug=q.replace(' ', '_'), cat=int(kind=='artist'))
    if kind == 'character':
        sql = """SELECT 'character' AS kind, coalesce(nullif(name_cn,''),name,tag) AS name,
                 tag, series, core_tags AS core, post_count AS count FROM characters"""
        if not random:
            sql += """ WHERE instr(lower(name),:q) OR instr(name_cn,:q) OR instr(lower(tag),:slug)
                     OR instr(lower(series),:q) OR instr(lower(series_tag),:slug) OR instr(lower(aliases),:q)
                     OR id IN (SELECT char_id FROM char_alias WHERE instr(lower(alias),:q) OR instr(alias_norm,:norm))"""
    else:
        sql = """SELECT CASE category WHEN 1 THEN 'artist' ELSE 'tag' END AS kind,
                 coalesce(nullif(cn,''),tag) AS name, tag, post_count AS count FROM tags WHERE category=:cat"""
        if not random:
            sql += """ AND (instr(lower(tag),:slug) OR instr(cn,:q) OR instr(cn_norm,:norm)
                     OR instr(lower(aliases),:q) OR tag IN (SELECT tag FROM tag_cn
                     WHERE instr(cn,:q) OR instr(cn_norm,:norm)))"""
    sql += ' ORDER BY random() LIMIT 1' if random else ' ORDER BY (tag=:slug) DESC, post_count DESC LIMIT 50'
    return [dict(row) for row in db.execute(sql,args)]

if p['action']=='status':
    for sql in ('SELECT char_id,alias,alias_norm FROM char_alias LIMIT 0','SELECT tag,cn,cn_norm FROM tag_cn LIMIT 0',
                'SELECT id,name,tag,series,series_tag,core_tags,aliases,name_cn,post_count FROM characters LIMIT 0',
                'SELECT tag,cn,cn_norm,category,aliases,post_count FROM tags LIMIT 0'):
        db.execute(sql)
    result = dict(path=p['path'], characters=count('SELECT count(*) FROM characters'),
                  artists=count('SELECT count(*) FROM tags WHERE category=1'),
                  tags=count('SELECT count(*) FROM tags WHERE category=0'))
else:
    result = lookup('character') + lookup('artist') if p['kind']=='combo' else lookup(p['kind'])
print(json.dumps(result,ensure_ascii=True))
`;

async function run<T>(config: ComfyConfig, action: string, params?: DanbooruQuery): Promise<T> {
  const file = config.danbooruDbPath;
  if (!file || !/\.(db|sqlite3?)$/i.test(file) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
    throw new Error('请选择有效的本地 .db / .sqlite / .sqlite3 词库');
  }
  return new Promise((resolve, reject) => {
    const child = execFile(config.pythonPath?.trim() || 'python', ['-I', '-X', 'utf8', '-c', script],
      { windowsHide: true, timeout: 8000, encoding: 'utf8' }, (err, stdout, stderr) => {
        if (err) {
          reject(new Error(err.killed ? '词库查询超时' : stderr.trim().split('\n').pop() || '请检查 Python 和 sqlite3'));
          return;
        }
        try { resolve(JSON.parse(stdout)); } catch { reject(new Error('无法解析词库结果')); }
      });
    child.stdin?.on('error', reject);
    child.stdin?.end(JSON.stringify({ ...params, path: path.resolve(file), action }));
  });
}

export const getDanbooruDbStatus = (config: ComfyConfig) => run<DanbooruStatus>(config, 'status');
export const searchDanbooruDb = (config: ComfyConfig, params: DanbooruQuery) =>
  run<DanbooruEntry[]>(config, 'search', params);
export const rollDanbooruGacha = (config: ComfyConfig, params: DanbooruQuery) =>
  run<DanbooruEntry[]>(config, 'random', params);
