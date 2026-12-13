import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import WebSocket from 'ws';
import type { GenerationEvent, OutputImageRef } from '../shared/types';
import type { ApiPrompt } from './workflowCompiler';

const objectInfoCache = new Map<number, Record<string, any>>();

function httpRequest(
  port: number,
  method: 'GET' | 'POST',
  reqPath: string,
  body?: Buffer | string,
  headers: Record<string, string> = {},
  timeoutMs = 15000
): Promise<{ statusCode: number; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: reqPath,
        method,
        headers,
        agent: false
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode ?? 0,
            body: Buffer.concat(chunks)
          });
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`HTTP timeout after ${timeoutMs}ms on ${method} ${reqPath}`));
    });
    req.on('error', reject);

    if (body !== undefined) {
      req.write(body);
    }
    req.end();
  });
}

export async function checkAlive(port: number): Promise<boolean> {
  try {
    const res = await httpRequest(port, 'GET', '/system_stats', undefined, {}, 2000);
    return res.statusCode >= 200 && res.statusCode < 300;
  } catch {
    return false;
  }
}

export async function getSystemStats(port: number): Promise<Record<string, any> | null> {
  try {
    const res = await httpRequest(port, 'GET', '/system_stats', undefined, {}, 2500);
    if (res.statusCode !== 200) return null;
    return JSON.parse(res.body.toString('utf8'));
  } catch {
    return null;
  }
}

export async function getObjectInfo(
  port: number,
  forceRefresh = false
): Promise<Record<string, any> | null> {
  if (!forceRefresh && objectInfoCache.has(port)) {
    return objectInfoCache.get(port) ?? null;
  }
  try {
    const res = await httpRequest(port, 'GET', '/object_info', undefined, {}, 20000);
    if (res.statusCode !== 200) return null;
    const parsed = JSON.parse(res.body.toString('utf8')) as Record<string, any>;
    objectInfoCache.set(port, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function clearObjectInfoCache(port?: number): void {
  if (port != null) {
    objectInfoCache.delete(port);
  } else {
    objectInfoCache.clear();
  }
}

export async function queuePrompt(
  port: number,
  prompt: ApiPrompt,
  clientId: string
): Promise<{ prompt_id: string; number: number; node_errors?: Record<string, unknown> }> {
  const payload = JSON.stringify({ prompt, client_id: clientId });
  const res = await httpRequest(
    port,
    'POST',
    '/prompt',
    payload,
    {
      'Content-Type': 'application/json',
      'Content-Length': String(Buffer.byteLength(payload))
    },
    15000
  );

  const text = res.body.toString('utf8');
  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error(`ComfyUI /prompt failed (${res.statusCode}): ${text}`);
  }
  return JSON.parse(text);
}

export async function interrupt(port: number): Promise<boolean> {
  const res = await httpRequest(port, 'POST', '/interrupt', '{}', {
    'Content-Type': 'application/json',
    'Content-Length': '2'
  });
  return res.statusCode >= 200 && res.statusCode < 300;
}

export async function freeMemory(
  port: number,
  unloadModels = true,
  freeMem = true
): Promise<{ ok: boolean; statusCode: number }> {
  const payload = JSON.stringify({
    unload_models: unloadModels,
    free_memory: freeMem
  });
  const res = await httpRequest(port, 'POST', '/free', payload, {
    'Content-Type': 'application/json',
    'Content-Length': String(Buffer.byteLength(payload))
  });
  return {
    ok: res.statusCode >= 200 && res.statusCode < 300,
    statusCode: res.statusCode
  };
}

export async function uploadImage(
  port: number,
  localFilePath: string
): Promise<{ name: string; subfolder: string; type: string }> {
  const fileBuffer = fs.readFileSync(localFilePath);
  const filename = path.basename(localFilePath);
  const boundary = `----NekoWorkbenchBoundary${Date.now()}`;
  const ext = path.extname(filename).toLowerCase();
  const mime =
    ext === '.jpg' || ext === '.jpeg'
      ? 'image/jpeg'
      : ext === '.webp'
        ? 'image/webp'
        : 'image/png';

  const header = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="image"; filename="${filename}"\r\n` +
      `Content-Type: ${mime}\r\n\r\n`,
    'utf8'
  );
  const overwriteField = Buffer.from(
    `\r\n--${boundary}\r\n` +
      `Content-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--${boundary}--\r\n`,
    'utf8'
  );
  const body = Buffer.concat([header, fileBuffer, overwriteField]);

  const res = await httpRequest(
    port,
    'POST',
    '/upload/image',
    body,
    {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': String(body.length)
    },
    20000
  );

  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error(`Upload failed (${res.statusCode}): ${res.body.toString('utf8')}`);
  }
  return JSON.parse(res.body.toString('utf8'));
}

export async function getQueue(
  port: number
): Promise<{ queue_running: any[]; queue_pending: any[] }> {
  const res = await httpRequest(port, 'GET', '/queue', undefined, {}, 5000);
  if (res.statusCode !== 200) {
    throw new Error(`Queue query failed (${res.statusCode})`);
  }
  const parsed = JSON.parse(res.body.toString('utf8')) as {
    queue_running?: unknown;
    queue_pending?: unknown;
  };
  return {
    queue_running: Array.isArray(parsed?.queue_running) ? parsed.queue_running : [],
    queue_pending: Array.isArray(parsed?.queue_pending) ? parsed.queue_pending : []
  };
}

export async function deleteQueueItems(port: number, deleteIds: string[]): Promise<boolean> {
  if (!deleteIds.length) return true;
  const payload = JSON.stringify({ delete: deleteIds });
  const res = await httpRequest(port, 'POST', '/queue', payload, {
    'Content-Type': 'application/json',
    'Content-Length': String(Buffer.byteLength(payload))
  });
  return res.statusCode >= 200 && res.statusCode < 300;
}

export async function clearPendingQueue(port: number): Promise<boolean> {
  const payload = JSON.stringify({ clear: true });
  const res = await httpRequest(port, 'POST', '/queue', payload, {
    'Content-Type': 'application/json',
    'Content-Length': String(Buffer.byteLength(payload))
  });
  return res.statusCode >= 200 && res.statusCode < 300;
}

export function buildComfyViewUrl(
  port: number,
  filename: string,
  subfolder = '',
  type = 'output'
): string {
  return `neko-media://comfy-view/?port=${port}&filename=${encodeURIComponent(
    filename
  )}&subfolder=${encodeURIComponent(subfolder)}&type=${encodeURIComponent(type)}`;
}

export function parseBinaryPreviewFrame(
  buf: Buffer
): { dataUrl: string; nodeId?: string } | null {
  if (buf.length <= 8) return null;
  const eventType = buf.readUInt32BE(0);
  if (eventType === 1) {
    const format = buf.readUInt32BE(4);
    const mime = format === 2 ? 'image/png' : 'image/jpeg';
    const imgPayload = buf.subarray(8);
    if (imgPayload.length === 0) return null;
    return {
      dataUrl: `data:${mime};base64,${imgPayload.toString('base64')}`
    };
  }
  if (eventType === 4) {
    const metadataLen = buf.readUInt32BE(4);
    if (8 + metadataLen >= buf.length) return null;
    let metadata: Record<string, any> = {};
    try {
      const metaText = buf.subarray(8, 8 + metadataLen).toString('utf8');
      metadata = JSON.parse(metaText) as Record<string, any>;
    } catch {
      return null;
    }
    const mime = metadata?.image_type === 'image/png' ? 'image/png' : 'image/jpeg';
    const nodeId = metadata?.node_id != null ? String(metadata.node_id) : undefined;
    const imgPayload = buf.subarray(8 + metadataLen);
    if (imgPayload.length === 0) return null;
    return {
      dataUrl: `data:${mime};base64,${imgPayload.toString('base64')}`,
      nodeId
    };
  }
  return null;
}

export async function getHistory(port: number, promptId: string): Promise<Record<string, any>> {
  const res = await httpRequest(port, 'GET', `/history/${encodeURIComponent(promptId)}`);
  if (res.statusCode !== 200) {
    throw new Error(`History failed (${res.statusCode})`);
  }
  return JSON.parse(res.body.toString('utf8'));
}

export function connectWebSocket(
  port: number,
  clientId: string,
  onEvent: (event: GenerationEvent) => void,
  onClose?: () => void
): WebSocket {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?clientId=${encodeURIComponent(clientId)}`);
  ws.binaryType = 'nodebuffer';

  ws.on('message', (data, isBinary) => {
    if (isBinary) {
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
      const parsed = parseBinaryPreviewFrame(buf);
      if (parsed) {
        onEvent({
          type: 'preview',
          dataUrl: parsed.dataUrl,
          nodeId: parsed.nodeId
        });
      }
      return;
    }

    try {
      const msg = JSON.parse(data.toString('utf8')) as { type: string; data?: any };
      const d = msg.data ?? {};
      switch (msg.type) {
        case 'status':
          onEvent({
            type: 'status',
            value: Number(d?.status?.exec_info?.queue_remaining ?? 0)
          });
          break;
        case 'executing':
          onEvent({
            type: 'executing',
            promptId: d.prompt_id,
            nodeId: d.node ?? null
          });
          break;
        case 'progress':
          onEvent({
            type: 'progress',
            promptId: d.prompt_id,
            nodeId: d.node,
            value: Number(d.value ?? 0),
            max: Number(d.max ?? 1)
          });
          break;
        case 'executed': {
          const rawOutputs = [
            ...(Array.isArray(d?.output?.images) ? d.output.images : []),
            ...(Array.isArray(d?.output?.gifs) ? d.output.gifs : []),
            ...(Array.isArray(d?.output?.videos) ? d.output.videos : [])
          ].filter((img: any) => img && img.filename);
          const images: OutputImageRef[] = rawOutputs.map((img: any) => {
            const filename = String(img.filename);
            const subfolder = String(img.subfolder ?? '');
            const type = String(img.type ?? 'output');
            return {
              filename,
              subfolder,
              type,
              url: buildComfyViewUrl(port, filename, subfolder, type)
            };
          });
          onEvent({
            type: 'executed',
            promptId: d.prompt_id,
            nodeId: d.node,
            images
          });
          break;
        }
        case 'execution_success':
          onEvent({
            type: 'completed',
            promptId: d.prompt_id
          });
          break;
        case 'execution_interrupted':
          onEvent({
            type: 'error',
            promptId: d.prompt_id,
            nodeId: d.node_id,
            error: '当前任务已中断'
          });
          break;
        case 'execution_error': {
          const nodeTag =
            d.node_type || d.node_id
              ? `[节点 #${d.node_id ?? '?'} ${d.node_type ?? ''}`.trim() + '] '
              : '';
          const excType = d.exception_type ? `${d.exception_type}: ` : '';
          const msg = String(d.exception_message || 'ComfyUI execution error').trim();
          const tbArr = Array.isArray(d.traceback)
            ? d.traceback.map((x: unknown) => String(x).trim()).filter(Boolean)
            : [];
          const lastFrame =
            tbArr.length > 0 ? tbArr[tbArr.length - 1].replace(/\s+/g, ' ').slice(0, 180) : '';
          const fullError = `${nodeTag}${excType}${msg}${lastFrame ? ` (${lastFrame})` : ''}`;
          onEvent({
            type: 'error',
            promptId: d.prompt_id,
            nodeId: d.node_id,
            error: fullError
          });
          break;
        }
        default:
          break;
      }
    } catch {
      // ignore malformed text frames
    }
  });

  if (onClose) {
    ws.on('close', onClose);
  }

  return ws;
}
