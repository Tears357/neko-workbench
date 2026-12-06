import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { SplashVideoItem } from '../shared/types';

const ALLOWED_SPLASH_EXTS = new Set(['.mp4', '.webm']);

export function resolveSplashVideosDir(): string {
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, 'splash-videos'),
        path.resolve(__dirname, '../build/splash-videos')
      ]
    : [
        path.resolve(__dirname, '../build/splash-videos'),
        path.resolve(process.cwd(), 'build/splash-videos')
      ];

  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0];
}

export function listSplashVideos(): SplashVideoItem[] {
  const dir = resolveSplashVideosDir();
  if (!dir || !fs.existsSync(dir)) return [];

  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    return entries
      .filter((ent) => ent.isFile() && ALLOWED_SPLASH_EXTS.has(path.extname(ent.name).toLowerCase()))
      .map((ent) => ent.name)
      .sort((a, b) => a.localeCompare(b))
      .map((filename) => ({
        id: filename,
        filename,
        url: `neko-media://splash/${encodeURIComponent(filename)}`
      }));
  } catch {
    return [];
  }
}

export function resolveSplashVideoPath(filename: string): string | null {
  if (!filename || path.basename(filename) !== filename) return null;
  const ext = path.extname(filename).toLowerCase();
  if (!ALLOWED_SPLASH_EXTS.has(ext)) return null;

  const dir = resolveSplashVideosDir();
  if (!dir) return null;
  const candidate = path.join(dir, filename);
  if (!fs.existsSync(candidate)) return null;
  return candidate;
}
