import fs from 'node:fs';
import path from 'node:path';
import type {
  LoraCatalogEntry,
  LoraRecipe,
  PrivateAddonState,
  WorkflowPreset
} from '../shared/types';

interface AddonManifest {
  name?: string;
  version?: string;
  presetsFile?: string;
  recipesFile?: string;
  danbooruDbFile?: string;
  privateLibraryDbFile?: string;
  privateLibraryMediaDir?: string;
  loraCatalogs?: Record<string, string>;
}

export function loadPrivateAddon(addonDir: string): PrivateAddonState {
  const empty: PrivateAddonState = {
    loaded: false,
    dir: addonDir || '',
    name: '',
    version: '',
    presets: [],
    loraCatalogs: {},
    recipes: []
  };

  if (!addonDir) return empty;
  const manifestPath = path.join(addonDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) return empty;

  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as AddonManifest;
    const presets: WorkflowPreset[] = [];
    const loraCatalogs: Record<string, LoraCatalogEntry[]> = {};
    let recipes: LoraRecipe[] = [];

    if (manifest.presetsFile) {
      const pPath = path.join(addonDir, manifest.presetsFile);
      if (fs.existsSync(pPath)) {
        const rawPresets = JSON.parse(fs.readFileSync(pPath, 'utf8')) as WorkflowPreset[];
        for (const p of rawPresets) {
          const resolvedFile = path.isAbsolute(p.filePath)
            ? p.filePath
            : path.resolve(addonDir, p.filePath);
          if (fs.existsSync(resolvedFile)) {
            const inferredBaseModel =
              p.baseModel ||
              (p.family === 'krea2'
                ? 'Krea2 / Kroma'
                : p.family === 'moss'
                  ? 'MOSS'
                  : p.family === 'h3'
                    ? 'MiniMax H3'
                    : undefined);
            presets.push({
              ...p,
              baseModel: inferredBaseModel,
              filePath: resolvedFile,
              source: 'private'
            });
          }
        }
      }
    }

    if (manifest.loraCatalogs && typeof manifest.loraCatalogs === 'object') {
      for (const [catalogId, relFile] of Object.entries(manifest.loraCatalogs)) {
        const cPath = path.join(addonDir, relFile);
        if (fs.existsSync(cPath)) {
          const entries = JSON.parse(fs.readFileSync(cPath, 'utf8')) as LoraCatalogEntry[];
          loraCatalogs[catalogId] = entries.sort((a, b) => a.index - b.index);
        }
      }
    }

    if (manifest.recipesFile) {
      const rPath = path.join(addonDir, manifest.recipesFile);
      if (fs.existsSync(rPath)) {
        recipes = JSON.parse(fs.readFileSync(rPath, 'utf8')) as LoraRecipe[];
      }
    }

    function libraryPath(value?: string, directory = false) {
      if (typeof value !== 'string' || !value.trim()) return;
      const target = path.resolve(addonDir, value.trim());
      const stat = fs.statSync(target, { throwIfNoEntry: false });
      if (directory ? stat?.isDirectory() : stat?.isFile()) return target;
    }
    let danbooruDbPath: string | undefined;
    if (typeof manifest.danbooruDbFile === 'string' && manifest.danbooruDbFile.trim()) {
      const resolvedDb = path.isAbsolute(manifest.danbooruDbFile)
        ? manifest.danbooruDbFile
        : path.resolve(addonDir, manifest.danbooruDbFile);
      if (fs.existsSync(resolvedDb)) {
        danbooruDbPath = resolvedDb;
      }
    }

    return {
      loaded: true,
      dir: addonDir,
      name: manifest.name || 'Private Addon',
      version: manifest.version || '1.0.0',
      presets,
      loraCatalogs,
      recipes,
      privateLibraryDbPath: libraryPath(manifest.privateLibraryDbFile),
      privateLibraryMediaDir: libraryPath(manifest.privateLibraryMediaDir, true),
      danbooruDbPath
    };
  } catch (err) {
    return {
      ...empty,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
