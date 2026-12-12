// 猫猫工作台 · Tears357 · 仅限非商业使用，分发及修改条件见项目根目录 LICENSE。
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';

function readPackageVersion(): string {
  const candidates = [
    path.resolve(__dirname, '../package.json'),
    path.resolve(process.cwd(), 'package.json')
  ];
  for (const p of candidates) {
    try {
      if (!fs.existsSync(p)) continue;
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8')) as { version?: string };
      if (parsed.version) return String(parsed.version).trim();
    } catch {
      // ignore
    }
  }
  return '1.1.1';
}

const APP_VERSION = readPackageVersion();

function resolvePort(): number {
  const idx = process.argv.indexOf('--port');
  if (idx >= 0 && process.argv[idx + 1]) {
    const parsed = Number(process.argv[idx + 1]);
    if (parsed > 0 && parsed <= 65535) return Math.floor(parsed);
  }
  const envPort = Number(process.env.NEKO_MCP_PORT || '18188');
  return envPort > 0 && envPort <= 65535 ? Math.floor(envPort) : 18188;
}

const TARGET_PORT = resolvePort();

function postToWorkbench(payload: string): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: TARGET_PORT,
        path: '/mcp',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload, 'utf8')
        },
        timeout: 900000
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 200,
            body: Buffer.concat(chunks).toString('utf8')
          });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Workbench MCP HTTP request timed out'));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

function writeOut(obj: unknown): void {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  void handleLine(trimmed);
});

async function handleLine(line: string): Promise<void> {
  let msg: any;
  try {
    msg = JSON.parse(line);
  } catch (err) {
    writeOut({
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32700,
        message: err instanceof Error ? err.message : 'Parse error'
      }
    });
    return;
  }

  const id = msg?.id;
  const method = String(msg?.method || '');

  try {
    const res = await postToWorkbench(line);
    if (res.statusCode === 202 || !res.body.trim()) {
      return;
    }
    process.stdout.write(res.body.trim() + '\n');
  } catch (err) {
    if (id === undefined || id === null) return;
    const errText = err instanceof Error ? err.message : String(err);

    if (method === 'initialize') {
      writeOut({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: { tools: {} },
          serverInfo: { name: 'neko-workbench-offline', version: APP_VERSION }
        }
      });
      return;
    }

    if (method === 'ping') {
      writeOut({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/call') {
      writeOut({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [
            {
              type: 'text',
              text: `猫猫工作台 is not running or MCP HTTP server on 127.0.0.1:${TARGET_PORT} is disabled. Please launch 猫猫工作台 and enable MCP in Settings. (${errText})`
            }
          ]
        }
      });
      return;
    }

    writeOut({
      jsonrpc: '2.0',
      id,
      error: {
        code: -32000,
        message: `Workbench MCP unreachable on 127.0.0.1:${TARGET_PORT}: ${errText}`
      }
    });
  }
}
