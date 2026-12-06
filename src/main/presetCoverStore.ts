import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { PresetCoverMap } from '../shared/types';

function getCoversPath(): string {
  return path.join(app.getPath('userData'), 'preset-covers.json');
}

export function listPresetCovers(): PresetCoverMap {
  const file = getCoversPath();
  if (!fs.existsSync(file)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as PresetCoverMap;
  } catch {
    return {};
  }
}

export function setPresetCover(presetId: string, imagePath: string): PresetCoverMap {
  const current = listPresetCovers();
  if (!imagePath) {
    delete current[presetId];
  } else {
    current[presetId] = imagePath;
  }
  const file = getCoversPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(current, null, 2), 'utf8');
  return current;
}

export function resolveSidecarCover(workflowFilePath: string): string {
  if (!workflowFilePath) return '';
  const dir = path.dirname(workflowFilePath);
  const stem = path.basename(workflowFilePath, path.extname(workflowFilePath));
  for (const ext of ['.png', '.jpg', '.jpeg', '.webp']) {
    const candidate = path.join(dir, `${stem}${ext}`);
    if (fs.existsSync(candidate)) return candidate;
  }
  return '';
}
