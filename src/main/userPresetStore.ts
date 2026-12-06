import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { WorkflowCategory, WorkflowPreset } from '../shared/types';

function getUserPresetsPath(): string {
  return path.join(app.getPath('userData'), 'user-presets.json');
}

function getUserWorkflowsDir(): string {
  return path.join(app.getPath('userData'), 'user-workflows');
}

export function listUserPresets(): WorkflowPreset[] {
  const filePath = getUserPresetsPath();
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return (parsed as WorkflowPreset[]).filter((p) => p && p.filePath && fs.existsSync(p.filePath));
  } catch {
    return [];
  }
}

export function saveUserPreset(input: {
  name: string;
  category: WorkflowCategory;
  badge?: string;
  description?: string;
  rawWorkflow: unknown;
}): WorkflowPreset[] {
  const cleanName = String(input.name || '').trim() || '自定义工作流';
  const id = `user-${Date.now()}`;
  const wfDir = getUserWorkflowsDir();
  fs.mkdirSync(wfDir, { recursive: true });
  const wfPath = path.join(wfDir, `${id}.json`);
  fs.writeFileSync(wfPath, JSON.stringify(input.rawWorkflow, null, 2), 'utf8');

  const preset: WorkflowPreset = {
    id,
    name: cleanName,
    family: 'generic',
    category: input.category || 'txt2img',
    badge: (input.badge || '').trim() || '用户预设',
    description: (input.description || '').trim() || '用户本地保存的自定义工作流预设',
    filePath: wfPath,
    source: 'core'
  };

  const current = listUserPresets();
  const next = [preset, ...current];
  const metaPath = getUserPresetsPath();
  fs.mkdirSync(path.dirname(metaPath), { recursive: true });
  fs.writeFileSync(metaPath, JSON.stringify(next, null, 2), 'utf8');
  return next;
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
