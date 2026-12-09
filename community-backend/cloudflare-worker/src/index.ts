export interface Env {
  DB: D1Database;
  PREVIEWS: R2Bucket;
  SUBMIT_TOKEN?: string;
  ADMIN_TOKEN?: string;
}

function requireAdminAuth(request: Request, env: Env): Response | null {
  if (!env.ADMIN_TOKEN) {
    return jsonResponse({ error: 'Admin API disabled: ADMIN_TOKEN not configured' }, 403);
  }
  const auth = request.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token || token !== env.ADMIN_TOKEN) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }
  return null;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization'
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS
    }
  });
}

function stripAbsolutePrefix(raw: unknown): string {
  const s = String(raw || '').replace(/\\/g, '/').trim();
  if (!s) return '';
  if (/^[A-Za-z]:\//.test(s) || s.startsWith('//') || s.startsWith('/')) {
    const parts = s.split('/').filter(Boolean);
    return parts[parts.length - 1] || '';
  }
  return s.replace(/^\.\/+/, '');
}

const COMMUNITY_META_PREFIX = 'NEKO_META_V1:';

interface CommunityExtraMeta {
  entryKind?: 'recipe' | 'workflow' | 'prompt';
  workflowHint?: string;
  workflowKey?: string;
  workflowCategory?: string;
  requiredModels?: string[];
  nodeCount?: number;
  promptKind?: 'preset' | 'template';
  promptCategory?: string;
  negativePrompt?: string;
  aspectRatio?: string;
}

function encodeCommunityWorkflowHint(meta: CommunityExtraMeta): string | null {
  if (!meta.entryKind || meta.entryKind === 'recipe') {
    return meta.workflowHint ? meta.workflowHint.slice(0, 120) : null;
  }
  return `${COMMUNITY_META_PREFIX}${JSON.stringify(meta)}`;
}

function decodeCommunityWorkflowHint(rawHint: unknown): CommunityExtraMeta {
  const s = String(rawHint || '').trim();
  if (!s) return {};
  if (s.startsWith(COMMUNITY_META_PREFIX)) {
    try {
      const parsed = JSON.parse(s.slice(COMMUNITY_META_PREFIX.length)) as CommunityExtraMeta;
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      return {};
    }
  }
  return { workflowHint: s };
}

function mapRecipeRow(row: Record<string, unknown>, origin: string, includeLikes = true) {
  let items: unknown[] = [];
  let tags: string[] = [];
  try {
    items = JSON.parse(String(row.items_json || '[]'));
  } catch {
    items = [];
  }
  try {
    tags = JSON.parse(String(row.tags_json || '[]'));
  } catch {
    tags = [];
  }
  const previewKey = String(row.preview_key || '').trim();
  const meta = decodeCommunityWorkflowHint(row.workflow_hint);
  return {
    id: String(row.id),
    ...(meta.entryKind && meta.entryKind !== 'recipe' ? { entryKind: meta.entryKind } : {}),
    name: String(row.name),
    targetFamily: row.target_family === 'moss' ? 'moss' : 'krea2',
    baseModel: row.base_model ? String(row.base_model) : undefined,
    description: String(row.description || ''),
    items,
    samplePrompt: row.sample_prompt ? String(row.sample_prompt) : undefined,
    group: row.group_name ? String(row.group_name) : undefined,
    author: row.author ? String(row.author) : undefined,
    tags,
    previewUrl: previewKey ? `${origin}/api/previews/${encodeURIComponent(previewKey)}` : undefined,
    workflowHint: meta.workflowHint || undefined,
    ...(meta.workflowKey
      ? { workflowUrl: `${origin}/api/workflows/${encodeURIComponent(meta.workflowKey)}` }
      : {}),
    ...(meta.workflowCategory ? { workflowCategory: meta.workflowCategory } : {}),
    ...(meta.requiredModels && meta.requiredModels.length > 0
      ? { requiredModels: meta.requiredModels }
      : {}),
    ...(meta.nodeCount ? { nodeCount: meta.nodeCount } : {}),
    ...(meta.promptKind ? { promptKind: meta.promptKind } : {}),
    ...(meta.promptCategory ? { promptCategory: meta.promptCategory } : {}),
    ...(meta.negativePrompt ? { negativePrompt: meta.negativePrompt } : {}),
    ...(meta.aspectRatio ? { aspectRatio: meta.aspectRatio } : {}),
    nsfw: Boolean(row.nsfw),
    ...(includeLikes ? { likes: Number(row.likes || 0), downloads: Number(row.downloads || 0) } : {}),
    publishedAt: new Date(Number(row.created_at || Date.now())).toISOString().slice(0, 10)
  };
}

function decodeBase64DataUrl(dataUrl: string): { bytes: Uint8Array; contentType: string; ext: string } | null {
  const m = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
  if (!m) return null;
  const contentType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  const ext =
    contentType === 'image/webp' ? '.webp' : contentType === 'image/jpeg' ? '.jpg' : '.png';
  const binStr = atob(m[2]);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return { bytes, contentType, ext };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    // Serve preview images stored in R2
    if (request.method === 'GET' && pathname.startsWith('/api/previews/')) {
      const key = decodeURIComponent(pathname.slice('/api/previews/'.length));
      if (!key || key.includes('..')) {
        return new Response('Invalid key', { status: 400, headers: CORS_HEADERS });
      }
      const obj = await env.PREVIEWS.get(key);
      if (!obj) return new Response('Not found', { status: 404, headers: CORS_HEADERS });
      return new Response(obj.body, {
        status: 200,
        headers: {
          'Content-Type': obj.httpMetadata?.contentType || 'image/png',
          'Cache-Control': 'public, max-age=31536000, immutable',
          ...CORS_HEADERS
        }
      });
    }

    // Serve workflow JSON files stored in R2
    if (request.method === 'GET' && pathname.startsWith('/api/workflows/')) {
      const key = decodeURIComponent(pathname.slice('/api/workflows/'.length));
      if (!key || key.includes('..')) {
        return new Response('Invalid key', { status: 400, headers: CORS_HEADERS });
      }
      const obj = await env.PREVIEWS.get(key);
      if (!obj) return new Response('Not found', { status: 404, headers: CORS_HEADERS });
      return new Response(obj.body, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=31536000, immutable',
          ...CORS_HEADERS
        }
      });
    }

    // List approved recipes
    if (request.method === 'GET' && pathname === '/api/recipes') {
      const { results } = await env.DB.prepare(
        `SELECT id, name, target_family, base_model, description, items_json, sample_prompt,
                group_name, author, tags_json, preview_key, workflow_hint, nsfw, likes, downloads, created_at
         FROM recipes
         WHERE status = 'approved'
         ORDER BY created_at DESC
         LIMIT 200`
      ).all();

      const origin = url.origin;
      const entries = (results || []).map((row: Record<string, unknown>) =>
        mapRecipeRow(row, origin, true)
      );

      return jsonResponse({ version: 1, entries });
    }

    // Submit a new recipe, workflow, or prompt preset directly without GitHub login
    if (request.method === 'POST' && pathname === '/api/recipes') {
      if (env.SUBMIT_TOKEN) {
        const auth = request.headers.get('Authorization') || '';
        const token = auth.replace(/^Bearer\s+/i, '').trim();
        if (token !== env.SUBMIT_TOKEN) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }
      }

      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: 'Invalid JSON body' }, 400);
      }

      const entryKind =
        body.entryKind === 'workflow' || body.entryKind === 'prompt' ? body.entryKind : 'recipe';
      const name = String(body.name || '').trim().slice(0, 120);
      const rawItems = Array.isArray(body.items) ? body.items : [];
      const cleanItems = rawItems
        .slice(0, 12)
        .map((it, idx) => {
          const obj = (it || {}) as Record<string, unknown>;
          return {
            index: idx + 1,
            lora: stripAbsolutePrefix(obj.lora),
            strength: Number.isFinite(Number(obj.strength)) ? Number(obj.strength) : 0.5
          };
        })
        .filter((it) => Boolean(it.lora));

      const hasWorkflowJson =
        body.workflowJson && typeof body.workflowJson === 'object' && !Array.isArray(body.workflowJson);
      const samplePrompt = body.samplePrompt ? String(body.samplePrompt).trim().slice(0, 4000) : '';

      if (!name) {
        return jsonResponse({ error: 'Name is required.' }, 400);
      }
      if (entryKind === 'recipe' && cleanItems.length === 0) {
        return jsonResponse({ error: 'Recipe requires at least 1 LoRA item.' }, 400);
      }
      if (entryKind === 'workflow' && !hasWorkflowJson) {
        return jsonResponse({ error: 'Workflow JSON object is required.' }, 400);
      }
      if (entryKind === 'prompt' && !samplePrompt) {
        return jsonResponse({ error: 'Prompt content is required.' }, 400);
      }

      const now = Date.now();
      const id = `r-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      let previewKey = '';
      let workflowKey = '';

      if (typeof body.previewDataUrl === 'string' && body.previewDataUrl.startsWith('data:image/')) {
        const decoded = decodeBase64DataUrl(body.previewDataUrl);
        if (decoded && decoded.bytes.byteLength <= 1.6 * 1024 * 1024) {
          previewKey = `${id}${decoded.ext}`;
          await env.PREVIEWS.put(previewKey, decoded.bytes, {
            httpMetadata: { contentType: decoded.contentType }
          });
        }
      }

      if (entryKind === 'workflow' && hasWorkflowJson) {
        const wfBytes = new TextEncoder().encode(JSON.stringify(body.workflowJson));
        if (wfBytes.byteLength > 2 * 1024 * 1024) {
          return jsonResponse({ error: 'Workflow JSON exceeds 2 MiB limit.' }, 400);
        }
        workflowKey = `workflows/${id}.json`;
        await env.PREVIEWS.put(workflowKey, wfBytes, {
          httpMetadata: { contentType: 'application/json; charset=utf-8' }
        });
      }

      const tags = Array.isArray(body.tags)
        ? body.tags.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 10)
        : [];
      const requiredModels = Array.isArray(body.requiredModels)
        ? body.requiredModels.map((m) => stripAbsolutePrefix(m)).filter(Boolean).slice(0, 24)
        : undefined;

      const packedHint = encodeCommunityWorkflowHint({
        entryKind,
        workflowHint: body.workflowHint ? String(body.workflowHint).trim().slice(0, 120) : undefined,
        workflowKey: workflowKey || undefined,
        workflowCategory: body.workflowCategory ? String(body.workflowCategory).trim().slice(0, 24) : undefined,
        requiredModels,
        nodeCount: Number.isFinite(Number(body.nodeCount)) ? Number(body.nodeCount) : undefined,
        promptKind: body.promptKind === 'template' ? 'template' : body.promptKind === 'preset' ? 'preset' : undefined,
        promptCategory: body.promptCategory ? String(body.promptCategory).trim().slice(0, 40) : undefined,
        negativePrompt: body.negativePrompt ? String(body.negativePrompt).trim().slice(0, 2000) : undefined,
        aspectRatio: body.aspectRatio ? String(body.aspectRatio).trim().slice(0, 20) : undefined
      });

      await env.DB.prepare(
        `INSERT INTO recipes (
          id, name, target_family, base_model, description, items_json, sample_prompt,
          group_name, author, tags_json, preview_key, workflow_hint, nsfw, status, likes, downloads, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', 0, 0, ?)`
      )
        .bind(
          id,
          name,
          body.targetFamily === 'moss' ? 'moss' : 'krea2',
          body.baseModel ? stripAbsolutePrefix(body.baseModel) : null,
          String(body.description || '').trim().slice(0, 1000),
          JSON.stringify(cleanItems),
          samplePrompt || null,
          String(body.group || '社区投稿').trim().slice(0, 40),
          String(body.author || '匿名猫友').trim().slice(0, 40),
          JSON.stringify(tags),
          previewKey || null,
          packedHint,
          body.nsfw ? 1 : 0,
          now
        )
        .run();

      return jsonResponse({ ok: true, id, message: 'Published to community hall' }, 201);
    }

    // Increment likes for a recipe
    const likeMatch = /^\/api\/recipes\/([^/]+)\/like$/.exec(pathname);
    if (request.method === 'POST' && likeMatch) {
      const id = decodeURIComponent(likeMatch[1]);
      await env.DB.prepare(`UPDATE recipes SET likes = likes + 1 WHERE id = ?`).bind(id).run();
      const row = await env.DB.prepare(`SELECT likes FROM recipes WHERE id = ?`)
        .bind(id)
        .first<{ likes: number }>();
      return jsonResponse({ ok: true, likes: Number(row?.likes || 1) });
    }

    // Admin: list pending submissions (fail-closed: requires ADMIN_TOKEN)
    if (request.method === 'GET' && pathname === '/api/admin/pending') {
      const authErr = requireAdminAuth(request, env);
      if (authErr) return authErr;
      const { results } = await env.DB.prepare(
        `SELECT id, name, target_family, base_model, description, items_json, sample_prompt,
                group_name, author, tags_json, preview_key, workflow_hint, nsfw, created_at
         FROM recipes
         WHERE status = 'pending'
         ORDER BY created_at DESC
         LIMIT 50`
      ).all();
      const origin = url.origin;
      const entries = (results || []).map((row: Record<string, unknown>) =>
        mapRecipeRow(row, origin, false)
      );
      return jsonResponse({ ok: true, entries });
    }

    // Admin: approve or reject a pending submission (fail-closed: requires ADMIN_TOKEN)
    const adminMatch = /^\/api\/admin\/recipes\/([^/]+)\/(approve|reject)$/.exec(pathname);
    if (request.method === 'POST' && adminMatch) {
      const authErr = requireAdminAuth(request, env);
      if (authErr) return authErr;
      const id = decodeURIComponent(adminMatch[1]);
      const action = adminMatch[2];
      const nextStatus = action === 'approve' ? 'approved' : 'rejected';
      await env.DB.prepare(`UPDATE recipes SET status = ? WHERE id = ?`).bind(nextStatus, id).run();
      return jsonResponse({ ok: true, id, status: nextStatus });
    }

    // Admin: delete an existing recipe from the hall (fail-closed: requires ADMIN_TOKEN)
    const deleteMatch =
      request.method === 'POST'
        ? /^\/api\/admin\/recipes\/([^/]+)\/delete$/.exec(pathname)
        : request.method === 'DELETE'
          ? /^\/api\/admin\/recipes\/([^/]+)$/.exec(pathname)
          : null;
    if (deleteMatch) {
      const authErr = requireAdminAuth(request, env);
      if (authErr) return authErr;
      const id = decodeURIComponent(deleteMatch[1]);
      const row = await env.DB.prepare(`SELECT preview_key, workflow_hint FROM recipes WHERE id = ?`)
        .bind(id)
        .first<{ preview_key?: string | null; workflow_hint?: string | null }>();
      if (row?.preview_key) {
        await env.PREVIEWS.delete(String(row.preview_key));
      }
      const meta = decodeCommunityWorkflowHint(row?.workflow_hint);
      if (meta.workflowKey) {
        await env.PREVIEWS.delete(meta.workflowKey);
      }
      await env.DB.prepare(`DELETE FROM recipes WHERE id = ?`).bind(id).run();
      return jsonResponse({ ok: true, id, deleted: true });
    }

    // Admin: upload or replace preview image for an existing recipe (fail-closed: requires ADMIN_TOKEN)
    const previewMatch = /^\/api\/admin\/recipes\/([^/]+)\/preview$/.exec(pathname);
    if (request.method === 'POST' && previewMatch) {
      const authErr = requireAdminAuth(request, env);
      if (authErr) return authErr;
      const id = decodeURIComponent(previewMatch[1]);
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: 'Invalid JSON body' }, 400);
      }
      if (typeof body.previewDataUrl !== 'string' || !body.previewDataUrl.startsWith('data:image/')) {
        return jsonResponse({ error: 'Missing valid previewDataUrl' }, 400);
      }
      const decoded = decodeBase64DataUrl(body.previewDataUrl);
      if (!decoded || decoded.bytes.byteLength > 1.6 * 1024 * 1024) {
        return jsonResponse({ error: 'Invalid or oversized preview image (> 1.6 MiB)' }, 400);
      }
      const existing = await env.DB.prepare(`SELECT preview_key FROM recipes WHERE id = ?`)
        .bind(id)
        .first<{ preview_key?: string | null }>();
      if (!existing) {
        return jsonResponse({ error: 'Recipe not found' }, 404);
      }
      const ver = Date.now().toString(36).slice(-5);
      const nextKey = `${id}-${ver}${decoded.ext}`;
      await env.PREVIEWS.put(nextKey, decoded.bytes, {
        httpMetadata: { contentType: decoded.contentType }
      });
      if (existing.preview_key && existing.preview_key !== nextKey) {
        await env.PREVIEWS.delete(String(existing.preview_key));
      }
      await env.DB.prepare(`UPDATE recipes SET preview_key = ? WHERE id = ?`)
        .bind(nextKey, id)
        .run();
      return jsonResponse({
        ok: true,
        id,
        previewUrl: `${url.origin}/api/previews/${encodeURIComponent(nextKey)}`
      });
    }

    return jsonResponse({ error: 'Not found' }, 404);
  }
};
