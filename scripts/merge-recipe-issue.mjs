import fs from 'node:fs';
import path from 'node:path';

const ISSUE_BODY = String(process.env.ISSUE_BODY || '');
const ISSUE_URL = String(process.env.ISSUE_URL || '').trim();
const ISSUE_AUTHOR = String(process.env.ISSUE_AUTHOR || '').trim();
const ISSUE_NUMBER = String(process.env.ISSUE_NUMBER || '').trim();
const GITHUB_OUTPUT = process.env.GITHUB_OUTPUT || '';

function stripAbsolutePrefix(raw) {
  const s = String(raw || '').replace(/\\/g, '/').trim();
  if (!s) return '';
  if (/^[A-Za-z]:\//.test(s) || s.startsWith('//') || s.startsWith('/')) {
    const parts = s.split('/').filter(Boolean);
    return parts[parts.length - 1] || '';
  }
  return s.replace(/^\.\/+/, '');
}

function stripRepoRelative(raw) {
  const s = String(raw || '').replace(/\\/g, '/').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  const parts = s.split('/').filter(Boolean);
  const i = parts.indexOf('recipes');
  const rel = i >= 0 ? parts.slice(i).join('/') : parts.slice(-2).join('/');
  return rel;
}

function extractSubmissionJson(body) {
  const blocks = [...body.matchAll(/```json\s*([\s\S]*?)\s*```/gi)];
  for (const m of blocks) {
    try {
      const parsed = JSON.parse(m[1]);
      if (parsed && typeof parsed === 'object' && (Array.isArray(parsed.items) || parsed.entryKind === 'workflow')) {
        return parsed;
      }
    } catch {
      // try next block
    }
  }
  throw new Error('Issue body does not contain a valid ```json``` recipe submission block.');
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
  if (!name) throw new Error('Submission missing recipe name.');

  // 投稿分两类：
  //   recipe   —— 配方，靠 items（LoRA 栈 + 权重）
  //   workflow —— 工作流，靠 requiredModels + nodeCount，items 本来就是空数组
  const entryKind = payload.entryKind === 'workflow' ? 'workflow' : 'recipe';

  const cleanItems = (payload.items || [])
    .map((it, idx) => ({
      index: idx + 1,
      lora: stripAbsolutePrefix(it?.lora),
      strength: Number.isFinite(Number(it?.strength)) ? Number(it.strength) : 0.5
    }))
    .filter((it) => Boolean(it.lora));

  const requiredModels = Array.isArray(payload.requiredModels)
    ? payload.requiredModels.map((m) => stripAbsolutePrefix(m)).filter(Boolean)
    : [];
  const nodeCount = Number(payload.nodeCount) || undefined;
  const workflowCategory = String(payload.workflowCategory || '').trim() || undefined;
  const workflowUrl = payload.workflowUrl ? stripRepoRelative(payload.workflowUrl) : undefined;

  if (entryKind === 'recipe' && cleanItems.length === 0) {
    throw new Error('Submission has no valid LoRA items.');
  }
  if (entryKind === 'workflow' && requiredModels.length === 0) {
    throw new Error('Workflow submission has no requiredModels.');
  }

  // baseModel 里带 MOSS 就归 moss，别一律塞回 krea2
  const targetFamily =
    payload.targetFamily === 'moss'
      ? 'moss'
      : /moss/i.test(String(payload.baseModel || ''))
        ? 'moss'
        : 'krea2';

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
        headers: { 'User-Agent': 'NekoWorkbench-RecipeHallBot/1.0' }
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 0 && buf.length <= 4 * 1024 * 1024) {
          const ext = guessImageExt(res.headers.get('content-type') || '', imgUrl);
          const previewsDir = path.resolve('recipes', 'previews');
          fs.mkdirSync(previewsDir, { recursive: true });
          const filename = `${recipeId}${ext}`;
          fs.writeFileSync(path.join(previewsDir, filename), buf);
          previewUrl = `recipes/previews/${filename}`;
        }
      }
    } catch (err) {
      console.warn('Warning: failed to download preview image:', err);
    }
  }

  const tags = Array.isArray(payload.tags)
    ? payload.tags.map((t) => String(t || '').trim()).filter(Boolean)
    : [];

  const entry = {
    id: recipeId,
    ...(entryKind === 'workflow' ? { entryKind: 'workflow' } : {}),
    name,
    targetFamily,
    group: String(payload.group || '').trim() || '社区投稿',
    author: String(payload.author || ISSUE_AUTHOR || '').trim() || '社区猫友',
    baseModel: payload.baseModel ? stripAbsolutePrefix(payload.baseModel) : undefined,
    description: String(payload.description || '').trim(),
    ...(previewUrl ? { previewUrl } : {}),
    ...(entryKind === 'workflow'
      ? {
          ...(workflowUrl ? { workflowUrl } : {}),
          ...(workflowCategory ? { workflowCategory } : {}),
          requiredModels,
          ...(nodeCount ? { nodeCount } : {})
        }
      : {}),
    ...(tags.length > 0 ? { tags } : {}),
    items: cleanItems,
    ...(payload.samplePrompt ? { samplePrompt: String(payload.samplePrompt).trim() } : {}),
    ...(payload.workflowHint ? { workflowHint: String(payload.workflowHint).trim() } : {}),
    ...(payload.nsfw ? { nsfw: true } : {}),
    ...(ISSUE_URL ? { sourceUrl: ISSUE_URL } : {}),
    publishedAt: new Date().toISOString().slice(0, 10)
  };

  const indexPath = path.resolve('recipes', 'index.json');
  fs.mkdirSync(path.dirname(indexPath), { recursive: true });

  let indexObj = { version: 1, updatedAt: entry.publishedAt, entries: [] };
  if (fs.existsSync(indexPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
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
