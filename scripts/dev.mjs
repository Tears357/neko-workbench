import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';

function waitForUrl(url, timeoutMs = 30000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - started > timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`));
          return;
        }
        setTimeout(tick, 300);
      });
    };
    tick();
  });
}

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';

const buildProc = spawn(npmCmd, ['run', 'build:electron'], { stdio: 'inherit', shell: true });
const buildCode = await new Promise((resolve) => buildProc.on('exit', resolve));
if (buildCode !== 0) process.exit(buildCode ?? 1);

const viteProc = spawn(npxCmd, ['vite', '--host', '127.0.0.1', '--port', '5173'], {
  stdio: 'inherit',
  shell: true
});

const cleanup = () => {
  try {
    viteProc.kill();
  } catch {}
};
process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);

await waitForUrl('http://127.0.0.1:5173');

const electronExe = path.resolve(
  'node_modules',
  'electron',
  'dist',
  process.platform === 'win32' ? 'electron.exe' : 'electron'
);

const electronProc = spawn(electronExe, ['.'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_DEV_SERVER_URL: 'http://127.0.0.1:5173'
  }
});

electronProc.on('exit', (code) => {
  cleanup();
  process.exit(code ?? 0);
});
