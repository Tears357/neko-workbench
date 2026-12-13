import { app } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CollectionVaultData,
  VaultAlbumItem,
  VaultArtworkItem,
  VaultCharacterItem,
  VaultLighting,
  VaultRarity
} from '../shared/types';

function getVaultFilePath(): string {
  return path.join(app.getPath('userData'), 'collection-vault.json');
}

const DEFAULT_VAULT: CollectionVaultData = {
  lighting: 'aurora',
  artworks: [],
  characters: [],
  featuredLoras: []
};

function normalizeLighting(v: unknown): VaultLighting {
  if (v === 'warm-gold' || v === 'sakura-star' || v === 'emerald-mist') return v;
  return 'aurora';
}

function normalizeRarity(v: unknown): VaultRarity {
  if (v === 'prism' || v === 'gold' || v === 'amethyst') return v;
  return 'crystal';
}

let vaultLoadError: Error | undefined;

export function loadCollectionVault(): CollectionVaultData {
  const filePath = getVaultFilePath();
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<CollectionVaultData>;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
        [raw.artworks, raw.characters, raw.featuredLoras, raw.albums].some(
          (field) => field !== undefined && !Array.isArray(field)
        )) {
      throw new Error('收藏档格式无效');
    }
    const vault: CollectionVaultData = {
      lighting: normalizeLighting(raw.lighting),
      sparklesEnabled: raw.sparklesEnabled !== false,
      artworks: Array.isArray(raw.artworks)
        ? raw.artworks
            .filter((a) => a && typeof a.fullPath === 'string' && a.fullPath.trim())
            .map((a) => ({
              id: String(a.id || `art_${Date.now()}`),
              fullPath: String(a.fullPath),
              filename: String(a.filename || path.basename(String(a.fullPath))),
              subfolder: a.subfolder ? String(a.subfolder) : '',
              title: String(a.title || path.basename(String(a.fullPath), path.extname(String(a.fullPath)))),
              note: String(a.note || ''),
              rarity: normalizeRarity(a.rarity),
              pinned: Boolean(a.pinned),
              addedAt: Number(a.addedAt) || Date.now()
            }))
        : [],
      characters: Array.isArray(raw.characters)
        ? raw.characters
            .filter((c) => c && typeof c.charId === 'string' && c.charId.trim())
            .map((c) => ({
              id: String(c.id || `char_${Date.now()}`),
              charId: String(c.charId),
              name: String(c.name || c.charId),
              work: c.work ? String(c.work) : '',
              thumb: c.thumb ? String(c.thumb) : undefined,
              customPrompt: c.customPrompt ? String(c.customPrompt) : undefined,
              accent: c.accent ? String(c.accent) : '#8b5cf6',
              preferredRecipeId: c.preferredRecipeId ? String(c.preferredRecipeId) : undefined,
              preferredLora: typeof c.preferredLora === 'string' ? c.preferredLora.trim() || undefined : undefined,
              preferredLoraStrength: Number.isFinite(c.preferredLoraStrength)
                ? Math.min(2, Math.max(0, Number(c.preferredLoraStrength))) : 0.75,
              preferredCostume: c.preferredCostume ? String(c.preferredCostume) : undefined,
              addedAt: Number(c.addedAt) || Date.now()
            }))
        : [],
      featuredLoras: Array.isArray(raw.featuredLoras)
        ? Array.from(new Set(raw.featuredLoras.map((s) => String(s || '').trim()).filter(Boolean)))
        : [],
      albums: Array.isArray(raw.albums)
        ? raw.albums
            .filter((al) => al && typeof al.name === 'string' && al.name.trim())
            .map((al): VaultAlbumItem => ({
              id: String(al.id || `album_${Date.now()}`),
              name: String(al.name).trim(),
              subtitle: al.subtitle ? String(al.subtitle) : '',
              accent: al.accent ? String(al.accent) : '#38bdf8',
              artworkIds: Array.isArray(al.artworkIds) ? al.artworkIds.map(String) : [],
              createdAt: Number(al.createdAt) || Date.now()
            }))
        : []
    };
    vaultLoadError = undefined;
    return vault;
  } catch (error) {
    if (!vaultLoadError && (error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { ...DEFAULT_VAULT, artworks: [], characters: [], featuredLoras: [] };
    }
    vaultLoadError = new Error('收藏档读取或解析失败，已暂停写入。请恢复有效的收藏档后重新加载收藏室。', { cause: error });
    throw vaultLoadError;
  }
}

export function saveCollectionVault(next: CollectionVaultData): CollectionVaultData {
  // Direct vault:save may arrive without a prior vault:get. Never replace an unreadable file.
  if (vaultLoadError) throw vaultLoadError;
  loadCollectionVault();
  return writeLoadedVault(next);
}

function writeLoadedVault(next: CollectionVaultData): CollectionVaultData {
  const filePath = getVaultFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const normalized: CollectionVaultData = {
    lighting: normalizeLighting(next.lighting),
    sparklesEnabled: next.sparklesEnabled !== false,
    artworks: next.artworks || [],
    characters: next.characters || [],
    featuredLoras: Array.from(new Set((next.featuredLoras || []).filter(Boolean))),
    albums: Array.isArray(next.albums) ? next.albums : []
  };
  const tempPath = filePath + '.' + randomUUID() + '.tmp';
  const fd = fs.openSync(tempPath, 'wx');
  try {
    try {
      fs.writeFileSync(fd, JSON.stringify(normalized, null, 2), 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    try { fs.unlinkSync(tempPath); } catch { /* Preserve the original write error. */ }
    throw error;
  }
  return normalized;
}

export function toggleVaultArtwork(input: {
  fullPath: string;
  filename?: string;
  subfolder?: string;
  title?: string;
  note?: string;
  rarity?: VaultRarity;
}): { added: boolean; vault: CollectionVaultData } {
  const vault = loadCollectionVault();
  const normKey = path.resolve(input.fullPath).toLowerCase();
  const existingIdx = vault.artworks.findIndex(
    (a) => path.resolve(a.fullPath).toLowerCase() === normKey
  );
  if (existingIdx >= 0) {
    const [removed] = vault.artworks.splice(existingIdx, 1);
    for (const album of vault.albums || []) {
      album.artworkIds = album.artworkIds.filter((id) => id !== removed.id);
    }
    return { added: false, vault: writeLoadedVault(vault) };
  }
  const fname = input.filename || path.basename(input.fullPath);
  const item: VaultArtworkItem = {
    id: `art_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    fullPath: input.fullPath,
    filename: fname,
    subfolder: input.subfolder || '',
    title: input.title || path.basename(fname, path.extname(fname)),
    note: input.note || '',
    rarity: input.rarity || 'prism',
    pinned: false,
    addedAt: Date.now()
  };
  vault.artworks.unshift(item);
  return { added: true, vault: writeLoadedVault(vault) };
}

export function updateVaultArtwork(
  id: string,
  patch: Partial<Pick<VaultArtworkItem, 'title' | 'note' | 'rarity' | 'pinned'>>
): CollectionVaultData {
  const vault = loadCollectionVault();
  vault.artworks = vault.artworks.map((a) => (a.id === id ? { ...a, ...patch } : a));
  return writeLoadedVault(vault);
}

export function toggleVaultCharacter(input: {
  charId: string;
  name: string;
  work?: string;
  thumb?: string;
  customPrompt?: string;
  accent?: string;
}): { added: boolean; vault: CollectionVaultData } {
  const vault = loadCollectionVault();
  const idx = vault.characters.findIndex(
    (c) => c.charId.toLowerCase() === input.charId.toLowerCase()
  );
  if (idx >= 0) {
    vault.characters.splice(idx, 1);
    return { added: false, vault: writeLoadedVault(vault) };
  }
  const entry: VaultCharacterItem = {
    id: `char_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    charId: input.charId,
    name: input.name || input.charId,
    work: input.work || '',
    thumb: input.thumb || undefined,
    customPrompt: input.customPrompt,
    preferredLoraStrength: 0.75,
    accent: input.accent || '#8b5cf6',
    addedAt: Date.now()
  };
  vault.characters.unshift(entry);
  return { added: true, vault: writeLoadedVault(vault) };
}

export function toggleVaultFeaturedLora(loraName: string): CollectionVaultData {
  const vault = loadCollectionVault();
  const clean = loraName.trim();
  if (!clean) return vault;
  if (vault.featuredLoras.includes(clean)) {
    vault.featuredLoras = vault.featuredLoras.filter((l) => l !== clean);
  } else {
    vault.featuredLoras.unshift(clean);
  }
  return writeLoadedVault(vault);
}
