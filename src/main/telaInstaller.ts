import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { dialog } from 'electron';
import type { ModelHubService } from './modelHubService';
import { discoverTelaMountLayout } from './telaManager';

const execute = promisify(execFile);
export async function recommendedBuild() {
  const driver = await execute('nvidia-smi.exe',['--query-gpu=driver_version','--format=csv,noheader'],
    {windowsHide:true,timeout:5000}).catch(() => ({stdout:''}));
  return parseInt(driver.stdout,10) >= 580 ? 'cu134' : 'cu128';
}

// Read only regular file data into a fresh directory. Never materialize archive symlinks.
const unpack = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = [IO.Path]::GetFullPath($env:NEKO_DEST) + '\'
$zip = [IO.Compression.ZipFile]::OpenRead($env:NEKO_ZIP)
try {
  [long]$total = 0
  foreach ($entry in $zip.Entries) {
    $name = $entry.FullName.Replace('/','\')
    if ($name -match '(^\\|:|(^|\\)\.{1,2}(\\|$)|[. ](\\|$)|(^|\\)(CON|PRN|AUX|NUL|COM\d|LPT\d)(\.|\\|$))') { throw 'Unsafe ZIP path' }
    $file = [IO.Path]::GetFullPath([IO.Path]::Combine($root,$name))
    if (!$file.StartsWith($root,[StringComparison]::OrdinalIgnoreCase)) { throw 'Zip-Slip' }
    if ($name.EndsWith('\')) { continue }
    $total += $entry.Length
    if ($total -gt 16GB) { throw 'Archive exceeds 16 GiB' }
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($file))
    [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$file,$false)
  }
} finally { $zip.Dispose() }
`;

export async function installTela(kind: 'directory'|'exe'|'zip'|'online', hub: ModelHubService, mirror = '') {
  let archive = '';
  if (kind === 'zip' || kind === 'exe') {
    const result = await dialog.showOpenDialog({properties:['openFile'],filters:[{name:'Tela',extensions:[kind]}]});
    if (result.canceled) return null;
    archive = result.filePaths[0];
    if (kind === 'exe') {
      if (!/^tela\.exe$/i.test(path.basename(archive))) throw Error('请选择 tela.exe');
      return discoverTelaMountLayout(archive);
    }
  }
  const dir = await dialog.showOpenDialog({title:kind === 'directory' ? '选择 Tela 根目录' : '选择安装位置（将新建子目录）',
    properties:['openDirectory','createDirectory']});
  if (dir.canceled) return null;
  const base = dir.filePaths[0];
  if (kind === 'directory') return discoverTelaMountLayout(base);
  const dest = await fs.mkdtemp(path.join(base,'Tela-'));
  try {
    if (kind === 'online') {
      const name = 'tela-windows-x86_64-' + await recommendedBuild() + '.zip';
      const source = 'https://github.com/sfumato-ai/tela/releases/download/v0.5.26/';
      const fetchFile = async (url: string, signal?: AbortSignal) => {
        const res = await hub.hubFetch(url,{timeoutMs:60000, signal});
        if (!res.ok) throw Error('Tela 下载失败 HTTP ' + res.status);
        return res;
      };
      // Always obtain the trust manifest directly, even when mirroring the binary.
      const sums = await (await fetchFile(source+'SHA256SUMS.txt')).text();
      const expected = sums.split(/\r?\n/).map(line => line.trim().split(/\s+\*?/)).find(([,file]) => file === name)?.[0];
      if (!expected) throw Error('SHA256SUMS.txt 中缺少 ' + name);
      let prefix = mirror.trim().replace(/\/+$/,'');
      if (prefix && !/^https?:\/\//i.test(prefix)) prefix = 'https://' + prefix;
      const dlCtrl = new AbortController();
      const response = await fetchFile((prefix ? prefix + '/' : '') + source + name, dlCtrl.signal);
      if (!response.body) throw Error('Tela 下载响应体为空');
      archive = path.join(dest,name);
      const hash = createHash('sha256');
      const reader = response.body.getReader();
      const fd = await fs.open(archive,'wx');
      try {
        for (;;) {
          let stalled = false;
          const timer = setTimeout(() => { stalled = true; dlCtrl.abort(); }, 30000);
          let chunk: ReadableStreamReadResult<Uint8Array>;
          try {
            chunk = await reader.read();
          } catch (readErr) {
            if (stalled) throw Error('Tela 下载流 30 秒无响应，请检查网络或镜像后重试');
            throw readErr;
          } finally {
            clearTimeout(timer);
          }
          if (chunk.done) break;
          if (chunk.value) {
            hash.update(chunk.value);
            await fd.writeFile(chunk.value);
          }
        }
      } finally { await fd.close(); }
      if (hash.digest('hex') !== expected.toLowerCase()) throw Error('Tela SHA256 校验不通过，已停止解压');
    }
    await execute('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(unpack,'utf16le').toString('base64')],
      {windowsHide:true,env:{...process.env,NEKO_ZIP:archive,NEKO_DEST:dest}});
    if (kind === 'online') await fs.unlink(archive);
    const dirs = (await fs.readdir(dest,{withFileTypes:true})).filter(e => e.isDirectory());
    try { return discoverTelaMountLayout(dest); }
    catch (err) {
      if (dirs.length !== 1) throw err;
      return discoverTelaMountLayout(path.join(dest,dirs[0].name));
    }
  } catch (err) {
    await fs.rm(dest, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}
