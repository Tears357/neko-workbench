import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { BaseModelRule, WorkflowCategory, WorkflowPreset } from '../shared/types';
import { detectWorkflowBaseModel } from '../core/workflowCompiler';

function getUserPresetsPath(): string {
  return path.join(app.getPath('userData'), 'user-presets.json');
}

function getUserWorkflowsDir(): string {
  return path.join(app.getPath('userData'), 'user-workflows');
}

/** 与 renderer 侧 draftStore.MAX_RECENT_IMPORTED 保持一致（主进程不复用 core 模块，避免 localStorage 依赖） */
const MAX_RECENT_IMPORTED = 200;

const presetDetectCache = new Map<
  string,
  { stamp: string; baseModel: string; defaultModelFile: string; family: string }
>();

function detectForPresetFile(
  filePath: string,
  name: string,
  customRules: BaseModelRule[] = []
): { baseModel: string; defaultModelFile: string; family: string } | null {
  try {
    const st = fs.statSync(filePath);
    const rulesKey = customRules
      .filter((r) => r.enabled !== false)
      .map((r) => `${r.name}:${r.keywords.join('|')}`)
      .join(';');
    const stamp = `${st.mtimeMs}:${st.size}:${rulesKey}`;
    const cached = presetDetectCache.get(filePath);
    if (cached && cached.stamp === stamp) {
      return cached;
    }
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const detected = detectWorkflowBaseModel(raw, name, customRules);
    const entry = { stamp, ...detected };
    presetDetectCache.set(filePath, entry);
    return entry;
  } catch {
    return null;
  }
}

export function listUserPresets(customRules: BaseModelRule[] = []): WorkflowPreset[] {
  const filePath = getUserPresetsPath();
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return (parsed as WorkflowPreset[])
      .filter((p) => p && p.filePath && fs.existsSync(p.filePath))
      .map((p) => {
        if (p.baseModel && p.baseModel !== '未分类' && p.family && p.family !== 'generic') {
          return p;
        }
        const detected = detectForPresetFile(p.filePath, p.name, customRules);
        if (!detected) return p;
        const resolvedBase =
          p.baseModel && p.baseModel !== '未分类' ? p.baseModel : detected.baseModel;
        return {
          ...p,
          baseModel: resolvedBase !== '未分类' ? resolvedBase : p.baseModel,
          defaultModelFile: p.defaultModelFile || detected.defaultModelFile || undefined,
          family: p.family && p.family !== 'generic' ? p.family : detected.family
        };
      });
  } catch {
    return [];
  }
}

export function saveUserPreset(
  input: {
    name: string;
    category: WorkflowCategory;
    badge?: string;
    description?: string;
    baseModel?: string;
    rawWorkflow: unknown;
  },
  customRules: BaseModelRule[] = []
): WorkflowPreset[] {
  const cleanName = String(input.name || '').trim() || '自定义工作流';
  const id = `user-${Date.now()}`;
  const wfDir = getUserWorkflowsDir();
  fs.mkdirSync(wfDir, { recursive: true });
  const wfPath = path.join(wfDir, `${id}.json`);
  fs.writeFileSync(wfPath, JSON.stringify(input.rawWorkflow, null, 2), 'utf8');

  const detected = detectWorkflowBaseModel(input.rawWorkflow, cleanName, customRules);
  const resolvedBaseModel = (input.baseModel || '').trim() || detected.baseModel;

  const preset: WorkflowPreset = {
    id,
    name: cleanName,
    family: detected.family || 'generic',
    baseModel: resolvedBaseModel !== '未分类' ? resolvedBaseModel : undefined,
    defaultModelFile: detected.defaultModelFile || undefined,
    category: input.category || 'txt2img',
    badge:
      (input.badge || '').trim() ||
      (resolvedBaseModel && resolvedBaseModel !== '未分类' ? resolvedBaseModel : '用户预设'),
    description: (input.description || '').trim() || '用户本地保存的自定义工作流预设',
    filePath: wfPath,
    source: 'core'
  };

  const current = listUserPresets(customRules);
  const next = [preset, ...current];
  const metaPath = getUserPresetsPath();
  fs.mkdirSync(path.dirname(metaPath), { recursive: true });
  fs.writeFileSync(metaPath, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

export interface RecentImportedWorkflowDiskItem {
  filePath: string;
  name: string;
  openedAt: number;
  baseModel?: string;
  category?: WorkflowCategory;
}

function getRecentImportedPath(): string {
  return path.join(app.getPath('userData'), 'recent-imported.json');
}

export function listRecentImported(): RecentImportedWorkflowDiskItem[] {
  const filePath = getRecentImportedPath();
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return (parsed as RecentImportedWorkflowDiskItem[]).filter(
      (item) => item && typeof item.filePath === 'string' && item.filePath.trim().length > 0
    );
  } catch {
    return [];
  }
}

export function saveRecentImported(
  items: RecentImportedWorkflowDiskItem[]
): RecentImportedWorkflowDiskItem[] {
  const clean = (Array.isArray(items) ? items : [])
    .filter((item) => item && typeof item.filePath === 'string' && item.filePath.trim().length > 0)
    .slice(0, MAX_RECENT_IMPORTED);
  const filePath = getRecentImportedPath();
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(clean, null, 2), 'utf8');
  } catch {
    // ignore write failure
  }
  return clean;
}

export function deleteUserPreset(id: string): WorkflowPreset[] {
  const current = listUserPresets();
  const target = current.find((p) => p.id === id);
  const next = current.filter((p) => p.id !== id);
  const metaPath = getUserPresetsPath();
  fs.mkdirSync(path.dirname(metaPath), { recursive: true });
  fs.writeFileSync(metaPath, JSON.stringify(next, null, 2), 'utf8');

  if (target?.filePath) {
    const wfDir = path.resolve(getUserWorkflowsDir());
    const resolvedTarget = path.resolve(target.filePath);
    if (resolvedTarget.startsWith(wfDir + path.sep) && fs.existsSync(resolvedTarget)) {
      try {
        fs.unlinkSync(resolvedTarget);
      } catch {
        // ignore file unlink failure
      }
    }
  }
  return next;
}
