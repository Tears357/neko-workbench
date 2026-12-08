import type { PrivacyConfig } from '../shared/types';

export function normalizePrivacyKey(raw: string): string {
  return String(raw || '')
    .replace(/\\/g, '/')
    .trim()
    .toLowerCase();
}

const NSFW_SEGMENT_REGEX = /(^|[\/_\-\s.])(nsfw|r18|r-18|18\+|hentai|explicit|adult|lewd)($|[\/_\-\s.])/i;
const NSFW_PROMPT_REGEX = /\b(nsfw|r18|nude|naked|nipples|pussy|penis|vagina|cum|hentai|ahegao|fellatio|paizuri|uncensored|explicit|sex|intercourse|lactation|bdsm)\b/i;

export function detectNsfwPathHint(relOrFullPath: string): boolean {
  const s = String(relOrFullPath || '').replace(/\\/g, '/').trim();
  if (!s) return false;
  return NSFW_SEGMENT_REGEX.test(s);
}

export function isModelInNsfwVault(
  item: {
    id: string;
    fullPath?: string;
    relativePath?: string;
    subfolder?: string;
    autoDetectedNsfw?: boolean;
  },
  privacy?: PrivacyConfig
): boolean {
  const candidates = [item.id, item.fullPath, item.relativePath]
    .map((v) => normalizePrivacyKey(v || ''))
    .filter(Boolean);

  if (candidates.length > 0 && privacy?.excludedNsfwModelIds?.length) {
    const excluded = new Set(
      privacy.excludedNsfwModelIds.map((v) => normalizePrivacyKey(v)).filter(Boolean)
    );
    if (candidates.some((c) => excluded.has(c))) return false;
  }

  if (candidates.length > 0 && privacy?.nsfwModelIds?.length) {
    const included = new Set(
      privacy.nsfwModelIds.map((v) => normalizePrivacyKey(v)).filter(Boolean)
    );
    if (candidates.some((c) => included.has(c))) return true;
  }

  return Boolean(
    item.autoDetectedNsfw || detectNsfwPathHint(item.relativePath || item.subfolder || '')
  );
}

export function isPathInNsfwGallery(fullPath: string, privacy?: PrivacyConfig): boolean {
  const key = normalizePrivacyKey(fullPath);
  if (!key) return false;
  if (privacy?.nsfwGalleryPaths?.length) {
    const marked = new Set(
      privacy.nsfwGalleryPaths.map((v) => normalizePrivacyKey(v)).filter(Boolean)
    );
    if (marked.has(key)) return true;
  }
  return detectNsfwPathHint(fullPath);
}

export function isPromptLikelyNsfw(promptText: string): boolean {
  if (!promptText) return false;
  return NSFW_PROMPT_REGEX.test(promptText);
}
