import { DEFAULT_BLOCKED_TAGS, DEFAULT_MAX_GENERATED_TAGS, MAX_GENERATED_TAGS, MIN_GENERATED_TAGS } from '../constants';

export type DecodedTags =
  | { readonly type: 'valid'; readonly tags: readonly string[] }
  | { readonly type: 'invalid' };

export function decodeTagProperty(value: unknown): DecodedTags {
  if (value === undefined || value === null) return { type: 'valid', tags: [] };
  if (typeof value === 'string') return { type: 'valid', tags: value.trim() ? [value.trim()] : [] };
  if (!Array.isArray(value) || !value.every((tag) => typeof tag === 'string')) return { type: 'invalid' };
  return { type: 'valid', tags: value.map((tag) => tag.trim()).filter(Boolean) };
}

const TAG_PART = /^[\p{L}\p{M}\p{N}_-]+$/u;

export function normalizeGeneratedTag(value: string): string {
  const normalized = value.normalize('NFC').trim();
  const withoutHash = normalized.startsWith('#') ? normalized.slice(1) : normalized;
  return withoutHash.toLowerCase();
}

export function isValidTag(tag: string): boolean {
  if (!tag || /\s/u.test(tag) || /^\p{N}+$/u.test(tag)) return false;
  const parts = tag.split('/');
  return parts.every((part) => part.length > 0 && TAG_PART.test(part));
}

export function normalizeBlockedTags(values: readonly string[]): readonly string[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const tag = normalizeGeneratedTag(value);
    if (!isValidTag(tag) || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
  }
  return tags;
}

export function filterBlockedTags(values: readonly string[], blockedTags: readonly string[]): readonly string[] {
  const blocked = new Set(blockedTags.map(normalizeGeneratedTag));
  return values.filter((value) => !blocked.has(normalizeGeneratedTag(value)));
}

export type GeneratedTagResult =
  | { readonly type: 'valid'; readonly tags: readonly string[] }
  | { readonly type: 'invalid' };

export function validateGeneratedResponse(
  payload: unknown,
  blockedTags: readonly string[] = DEFAULT_BLOCKED_TAGS,
  maximumTags: number = DEFAULT_MAX_GENERATED_TAGS,
): GeneratedTagResult {
  if (!Number.isInteger(maximumTags) || maximumTags < MIN_GENERATED_TAGS || maximumTags > MAX_GENERATED_TAGS) return { type: 'invalid' };
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return { type: 'invalid' };
  const entries = Object.entries(payload);
  if (entries.length !== 1 || entries[0]?.[0] !== 'tags' || !Array.isArray(entries[0][1])) return { type: 'invalid' };
  const values = entries[0][1];
  if (values.length < MIN_GENERATED_TAGS || values.length > maximumTags || !values.every((value) => typeof value === 'string')) return { type: 'invalid' };
  const tags: string[] = [];
  const seen = new Set<string>();
  const blocked = new Set(blockedTags.map(normalizeGeneratedTag));
  for (const value of values) {
    const tag = normalizeGeneratedTag(value);
    if (!isValidTag(tag) || blocked.has(tag)) return { type: 'invalid' };
    if (!seen.has(tag.toLowerCase())) {
      seen.add(tag.toLowerCase());
      tags.push(tag);
    }
  }
  if (tags.length < MIN_GENERATED_TAGS || tags.length > maximumTags) return { type: 'invalid' };
  return { type: 'valid', tags };
}

export function planTagMerge(existing: readonly string[], generated: readonly string[]): readonly string[] {
  const existingKeys = new Set(existing.map((tag) => tag.normalize('NFC').toLowerCase()));
  return generated.filter((tag) => !existingKeys.has(tag.normalize('NFC').toLowerCase()));
}
