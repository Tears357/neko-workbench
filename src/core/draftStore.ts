import type {
  InterrogateMode,
  InterrogateResult,
  RunHistoryItem,
  WorkflowCategory,
  WorkflowOverrides,
  WorkflowPreset
} from '../shared/types';
import type { MossLayoutBox } from './mossLayout';

export interface WorkflowDraft {
  key: string;
  overrides: WorkflowOverrides;
  uploadedImages: Record<string, { localPath: string }>;
  uploadedVideos: Record<string, { localPath: string; filename: string }>;
  randomSeedNodes: Record<string, boolean>;
  mossLayoutEnabled: boolean;
  mossBoxes: MossLayoutBox[];
  updatedAt: number;
}

export interface RecentImportedWorkflow {
  filePath: string;
  name: string;
  openedAt: number;
  baseModel?: string;
  category?: WorkflowCategory;
}

export interface SessionDraft {
  lastTab?: 'create' | 'video';
  createSubmode?: WorkflowCategory;
  txtSeriesFilter?: string;
  lastPresetId?: string | null;
  lastImportedPath?: string | null;
  recentImported?: RecentImportedWorkflow[];
  promptHistory?: string[];
  runHistory?: RunHistoryItem[];
}

export interface InterrogateDraft {
  imagePath: string;
  mode: InterrogateMode;
  selectedBackendId: string;
  selectedModel: string;
  result: InterrogateResult | null;
}

const DRAFTS_KEY = 'neko_workflow_drafts_v1';
const SESSION_KEY = 'neko_session_draft_v1';
const INTERROGATE_KEY = 'neko_interrogate_draft_v1';
const MAX_WORKFLOW_DRAFTS = 30;
const MAX_PROMPT_HISTORY = 20;
/**
 * 最近导入列表上限。每条仅存 { filePath, name, openedAt, baseModel, category }
 * 约 150~250 字节，200 条合计约 40KB，相对 localStorage 5MB 配额占比不足 1%。
 * 放宽上限不影响主线，仅让用户自己的常用工作流不被静默挤出。
 */
export const MAX_RECENT_IMPORTED = 200;

export function getWorkflowDraftKey(
  preset: Pick<WorkflowPreset, 'id' | 'source' | 'filePath'>
): string {
  if (preset.source === 'imported' && preset.filePath) {
    return `imported:${preset.filePath}`;
  }
  return preset.id;
}

function readAllWorkflowDrafts(): Record<string, WorkflowDraft> {
  try {
    const raw = localStorage.getItem(DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, WorkflowDraft>) : {};
  } catch {
    return {};
  }
}

function writeAllWorkflowDrafts(map: Record<string, WorkflowDraft>): void {
  try {
    const entries = Object.entries(map).sort(
      (a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0)
    );
    const trimmed = Object.fromEntries(entries.slice(0, MAX_WORKFLOW_DRAFTS));
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

export function loadWorkflowDraft(key: string): WorkflowDraft | null {
  if (!key) return null;
  const all = readAllWorkflowDrafts();
  return all[key] || null;
}

export function saveWorkflowDraft(draft: WorkflowDraft): void {
  if (!draft.key) return;
  const all = readAllWorkflowDrafts();
  all[draft.key] = { ...draft, updatedAt: Date.now() };
  writeAllWorkflowDrafts(all);
}

export function deleteWorkflowDraft(key: string): void {
  if (!key) return;
  const all = readAllWorkflowDrafts();
  if (key in all) {
    delete all[key];
    writeAllWorkflowDrafts(all);
  }
}

export function clearAllWorkflowDrafts(): void {
  try {
    localStorage.removeItem(DRAFTS_KEY);
    localStorage.removeItem(INTERROGATE_KEY);
  } catch {
    // ignore
  }
}

export function loadSessionDraft(): SessionDraft {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as SessionDraft) : {};
  } catch {
    return {};
  }
}

export function patchSessionDraft(patch: Partial<SessionDraft>): SessionDraft {
  const current = loadSessionDraft();
  const next: SessionDraft = { ...current, ...patch };
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function pushPromptHistory(prompt: string): string[] {
  const clean = String(prompt || '').trim();
  const current = loadSessionDraft().promptHistory || [];
  if (!clean) return current;
  const next = [clean, ...current.filter((p) => p !== clean)].slice(0, MAX_PROMPT_HISTORY);
  patchSessionDraft({ promptHistory: next });
  return next;
}

export function removePromptHistory(prompt: string): string[] {
  const clean = String(prompt || '').trim();
  const current = loadSessionDraft().promptHistory || [];
  const next = current.filter((p) => p !== clean && p.trim() !== clean);
  patchSessionDraft({ promptHistory: next });
  return next;
}

export function clearPromptHistory(): string[] {
  patchSessionDraft({ promptHistory: [] });
  return [];
}

export function pushRecentImported(
  filePath: string,
  meta?: { baseModel?: string; category?: WorkflowCategory }
): RecentImportedWorkflow[] {
  const clean = String(filePath || '').trim();
  const current = loadSessionDraft().recentImported || [];
  if (!clean) return current;
  const name = clean.split(/[\\/]/).pop() || clean;
  const next: RecentImportedWorkflow[] = [
    {
      filePath: clean,
      name,
      openedAt: Date.now(),
      baseModel: meta?.baseModel,
      category: meta?.category
    },
    ...current.filter((item) => item.filePath !== clean)
  ].slice(0, MAX_RECENT_IMPORTED);
  patchSessionDraft({ recentImported: next });
  return next;
}

/**
 * 批量写入最近导入，仅供多选导入使用：一次性落盘，避免逐条读写 localStorage。
 * 仅记录路径引用，不解析工作流内容（解析由调用方按需对单个文件执行）。
 */
export function pushManyRecentImported(filePaths: string[]): RecentImportedWorkflow[] {
  const current = loadSessionDraft().recentImported || [];
  const now = Date.now();
  const fresh: RecentImportedWorkflow[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(filePaths) ? filePaths : []) {
    const clean = String(raw || '').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    fresh.push({
      filePath: clean,
      name: clean.split(/[\\/]/).pop() || clean,
      // 递减 1ms，保证批量入库后仍按选择顺序稳定排序
      openedAt: now - fresh.length
    });
  }
  if (fresh.length === 0) return current;
  const next = [...fresh, ...current.filter((item) => !seen.has(item.filePath))].slice(
    0,
    MAX_RECENT_IMPORTED
  );
  patchSessionDraft({ recentImported: next });
  return next;
}

export function removeRecentImported(filePath: string): RecentImportedWorkflow[] {
  const current = loadSessionDraft();
  const list = current.recentImported || [];
  const next = list.filter((item) => item.filePath !== filePath);
  const patch: Partial<SessionDraft> = { recentImported: next };
  if (current.lastImportedPath === filePath) {
    patch.lastImportedPath = null;
  }
  patchSessionDraft(patch);
  return next;
}

export function clearRecentImported(): RecentImportedWorkflow[] {
  patchSessionDraft({ recentImported: [], lastImportedPath: null });
  return [];
}

export function loadInterrogateDraft(): InterrogateDraft | null {
  try {
    const raw = localStorage.getItem(INTERROGATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as InterrogateDraft) : null;
  } catch {
    return null;
  }
}

export function saveInterrogateDraft(draft: InterrogateDraft): void {
  try {
    localStorage.setItem(INTERROGATE_KEY, JSON.stringify(draft));
  } catch {
    // ignore
  }
}
