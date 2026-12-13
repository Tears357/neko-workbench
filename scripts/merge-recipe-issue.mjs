import fs from 'node:fs';
import path from 'node:path';

const ISSUE_BODY = String(process.env.ISSUE_BODY || '');
const ISSUE_URL = String(process.env.ISSUE_URL || '').trim();
const ISSUE_AUTHOR = String(process.env.ISSUE_AUTHOR || '').trim();
const ISSUE_NUMBER = String(process.env.ISSUE_NUMBER || '').trim();
const GITHUB_OUTPUT = process.env.GITHUB_OUTPUT || '';
const ROOT_DIR = path.resolve(process.env.NEKO_MERGE_ROOT || process.cwd());

const MAX_PREVIEW_ARCHIVE_BYTES = 8 * 1024 * 1024;
const MAX_WORKFLOW_BYTES = 12 * 1024 * 1024;
const VALID_WORKFLOW_CATEGORIES = new Set([
  'txt2img',
  'img2img',
  'edit',
  'replace',
  'video',
  'moss'
]);

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function stripAbsolutePrefix(raw) {
  const s = String(raw || '').replace(/\\/g, '/').trim();
  if (!s) return '';
  if (/^[A-Za-z]:\//.test(s) || s.startsWith('//') || s.startsWith('/')) {
    const parts = s.split('/').filter(Boolean);
    return parts[parts.length - 1] || '';
  }
  return s.replace(/^\.\/+/, '');
}

function normalizeWorkflowCategory(raw) {
  const s = String(raw || '').trim();
  return VALID_WORKFLOW_CATEGORIES.has(s) ? s : undefined;
}

function normalizeEntryKind(payload, hasWorkflowSource) {
  if (payload.entryKind === 'workflow' || hasWorkflowSource) return 'workflow';
  if (payload.entryKind === 'prompt') return 'prompt';
  return 'recipe';
}

function extractWorkflowLink(body) {
  const match =
    /\[[^\]]*\.json[^\]]*\]\((https?:\/\/[^\s)]+)\)/i.exec(body) ||
    /(https:\/\/github\.com\/user-attachments\/files\/[^\s)]+\.json)/i.exec(body);
  return match ? match[1] : '';
}

function extractSubmissionJson(body) {
  const blocks = [...body.matchAll(/```json\s*([\s\S]*?)\s*```/gi)];
  for (const m of blocks) {
    try {
      const parsed = JSON.parse(m[1]);
      if (
        isPlainObject(parsed) &&
        (typeof parsed.name === 'string' ||
          typeof parsed.entryKind === 'string' ||
          Array.isArray(parsed.items))
      ) {
        return parsed;
      }
    } catch {
      // try next block
    }
  }
  throw new Error('Issue body does not contain a valid ```json``` community submission block.');
}

function extractFirstImageUrl(body) {
  const mdMatch = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/i.exec(body);
  if (mdMatch) return mdMatch[1];
  const htmlMatch = /<img[^>]+src=["'](https?:\/\/[^"']+)["']/i.exec(body);
  if (htmlMatch) return htmlMatch[1];
  return '';
}

function guessImageExt(contentType, url) {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('webp')) return '.webp';
  if (ct.includes('jpeg') || ct.includes('jpg')) return '.jpg';
  if (ct.includes('png')) return '.png';
  const extMatch = /\.(png|jpg|jpeg|webp)(?:[?#]|$)/i.exec(url || '');
  return extMatch ? `.${extMatch[1].toLowerCase()}` : '.png';
}

async function main() {
  const payload = extractSubmissionJson(ISSUE_BODY);
  const name = String(payload.name || '').trim();
  if (!name) throw new Error('Submission missing entry name.');

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  const cleanItems = rawItems
    .map((it, idx) => {
      if (!isPlainObject(it)) return null;
      const lora = stripAbsolutePrefix(it.lora);
      if (!lora) return null;
      const strength = Number(it.strength);
      return {
        index: Number.isFinite(Number(it.index)) ? Number(it.index) : idx + 1,
        lora,
        strength: Number.isFinite(strength) ? strength : 0.5
      };
    })
    .filter(Boolean);

  const workflowJson = isPlainObject(payload.workflowJson) ? payload.workflowJson : undefined;
  const rawWorkflowUrl =
    (payload.workflowUrl ? String(payload.workflowUrl).trim() : '') ||
    extractWorkflowLink(ISSUE_BODY);
  const entryKind = normalizeEntryKind(payload, Boolean(rawWorkflowUrl || workflowJson));
  const samplePrompt = String(payload.samplePrompt || payload.prompt || '').trim();

  if (entryKind === 'recipe' && cleanItems.length === 0) {
    throw new Error('Submission has no valid LoRA items.');
  }
  if (entryKind === 'workflow' && !rawWorkflowUrl && !workflowJson) {
    throw new Error('Workflow submission missing .json attachment link or workflowJson.');
  }
  if (entryKind === 'prompt' && !samplePrompt) {
    throw new Error('Prompt submission missing samplePrompt.');
  }

  const safeIdBase = String(payload.id || `issue-${ISSUE_NUMBER || Date.now()}`)
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  const recipeId = safeIdBase || `issue-${Date.now().toString(36)}`;

  let previewUrl = payload.previewUrl ? String(payload.previewUrl).trim() : undefined;
  const imgUrl = extractFirstImageUrl(ISSUE_BODY);
  if (imgUrl) {
    try {
      const res = await fetch(imgUrl, {
        headers: { 'User-Agent': 'NekoWorkbench-RecipeHallBot/1.0' },
        signal: AbortSignal.timeout(20000)
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 0 && buf.length <= MAX_PREVIEW_ARCHIVE_BYTES) {
          const ext = guessImageExt(res.headers.get('content-type') || '', imgUrl);
          const previewsDir = path.resolve(ROOT_DIR, 'recipes', 'previews');
          fs.mkdirSync(previewsDir, { recursive: true });
          const filename = `${recipeId}${ext}`;
          fs.writeFileSync(path.join(previewsDir, filename), buf);
          previewUrl = `recipes/previews/${filename}`;
        } else {
          console.warn(
            `Warning: preview image size (${buf.length} bytes) out of archive bounds; keeping external URL.`
          );
          if (!previewUrl) previewUrl = imgUrl;
        }
      } else {
        console.warn(`Warning: preview image fetch returned HTTP ${res.status}; keeping external URL.`);
        if (!previewUrl) previewUrl = imgUrl;
      }
    } catch (err) {
      console.warn('Warning: failed to download preview image:', err);
      if (!previewUrl) previewUrl = imgUrl;
    }
  }

  let finalWorkflowUrl = rawWorkflowUrl || undefined;
  if (entryKind === 'workflow') {
    let workflowObj = workflowJson;
    if (!workflowObj && finalWorkflowUrl && /^https?:\/\//i.test(finalWorkflowUrl)) {
      try {
        const wfRes = await fetch(finalWorkflowUrl, {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'NekoWorkbench-RecipeHallBot/1.0'
          },
          signal: AbortSignal.timeout(20000)
        });
        if (wfRes.ok) {
          const wfText = await wfRes.text();
          if (Buffer.byteLength(wfText, 'utf8') <= MAX_WORKFLOW_BYTES) {
            const parsedWf = JSON.parse(wfText);
            if (isPlainObject(parsedWf)) {
              workflowObj = parsedWf;
            } else {
              console.warn('Warning: downloaded workflow JSON is not an object; keeping external URL.');
            }
          } else {
            console.warn('Warning: downloaded workflow JSON exceeds size limit; keeping external URL.');
          }
        } else {
          console.warn(`Warning: workflow JSON fetch returned HTTP ${wfRes.status}; keeping external URL.`);
        }
      } catch (err) {
        console.warn('Warning: failed to download/parse workflow JSON:', err);
      }
    }
    if (workflowObj) {
      const workflowsDir = path.resolve(ROOT_DIR, 'recipes', 'workflows');
      fs.mkdirSync(workflowsDir, { recursive: true });
      const filename = `${recipeId}.json`;
      fs.writeFileSync(
        path.join(workflowsDir, filename),
        `${JSON.stringify(workflowObj, null, 2)}\n`,
        'utf8'
      );
      finalWorkflowUrl = `recipes/workflows/${filename}`;
    }
  }

  const tags = Array.isArray(payload.tags)
    ? payload.tags.map((t) => String(t || '').trim()).filter(Boolean)
    : [];
  const requiredModels = Array.isArray(payload.requiredModels)
    ? payload.requiredModels.map((x) => stripAbsolutePrefix(x)).filter(Boolean)
    : [];
  const nodeCount = Number(payload.nodeCount);
  const workflowCategory = normalizeWorkflowCategory(payload.workflowCategory);
  const promptKind =
    entryKind === 'prompt'
      ? payload.promptKind === 'template'
        ? 'template'
        : 'preset'
      : undefined;
  const promptCategory = payload.promptCategory ? String(payload.promptCategory).trim() : '';
  const negativePrompt = payload.negativePrompt ? String(payload.negativePrompt).trim() : '';
  const aspectRatio = payload.aspectRatio ? String(payload.aspectRatio).trim() : '';
  const workflowHint = payload.workflowHint ? String(payload.workflowHint).trim() : '';
  const nsfw =
    Boolean(payload.nsfw) || tags.some((t) => /^(nsfw|r18|r-18|18\+)$/i.test(t));
  const publishedAt = new Date().toISOString().slice(0, 10);

  const entry = {
    id: recipeId,
    ...(entryKind !== 'recipe' ? { entryKind } : {}),
    name,
    targetFamily: payload.targetFamily === 'moss' ? 'moss' : 'krea2',
    group: String(payload.group || '').trim() || '社区投稿',
    author: String(payload.author || ISSUE_AUTHOR || '').trim() || '社区猫友',
    ...(payload.baseModel ? { baseModel: stripAbsolutePrefix(payload.baseModel) } : {}),
    description: String(payload.description || '').trim(),
    ...(previewUrl ? { previewUrl } : {}),
    ...(finalWorkflowUrl ? { workflowUrl: finalWorkflowUrl } : {}),
    ...(workflowCategory ? { workflowCategory } : {}),
    ...(requiredModels.length > 0 ? { requiredModels } : {}),
    ...(Number.isFinite(nodeCount) && nodeCount > 0 ? { nodeCount } : {}),
    ...(promptKind ? { promptKind } : {}),
    ...(promptCategory ? { promptCategory } : {}),
    ...(negativePrompt ? { negativePrompt } : {}),
    ...(aspectRatio ? { aspectRatio } : {}),
    ...(tags.length > 0 ? { tags } : {}),
    items: cleanItems,
    ...(samplePrompt ? { samplePrompt } : {}),
    ...(workflowHint ? { workflowHint } : {}),
    ...(nsfw ? { nsfw: true } : {}),
    ...(ISSUE_URL ? { sourceUrl: ISSUE_URL } : {}),
    publishedAt
  };

  const indexPath = path.resolve(ROOT_DIR, 'recipes', 'index.json');
  fs.mkdirSync(path.dirname(indexPath), { recursive: true });

  let indexObj = { version: 1, updatedAt: entry.publishedAt, entries: [] };
  if (fs.existsSync(indexPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
      if (isPlainObject(parsed)) {
        indexObj = {
          version: Number(parsed.version) || 1,
          updatedAt: entry.publishedAt,
          entries: Array.isArray(parsed.entries) ? parsed.entries : []
        };
      }
    } catch {
      // start fresh if malformed
    }
  }

  const filtered = indexObj.entries.filter((e) => e && e.id !== recipeId);
  indexObj.entries = [entry, ...filtered];
  indexObj.updatedAt = entry.publishedAt;

  fs.writeFileSync(indexPath, JSON.stringify(indexObj, null, 2) + '\n', 'utf8');
  console.log(`Published ${entryKind} ${recipeId} to ${indexPath}`);

  if (GITHUB_OUTPUT) {
    fs.appendFileSync(GITHUB_OUTPUT, `recipe_id=${recipeId}\n`, 'utf8');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
