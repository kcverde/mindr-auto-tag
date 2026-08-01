import { DEFAULT_BLOCKED_TAGS, DEFAULT_EXCLUDED_FOLDERS, DEFAULT_MAX_GENERATED_TAGS, MAX_ADDITIONAL_INSTRUCTIONS_CHARS, MAX_GENERATED_TAGS, MIN_GENERATED_TAGS, STARTER_TAGS } from '../constants';
import { normalizeBlockedTags } from './tag-policy';

export interface MindrSettings {
  readonly apiKey: string;
  readonly automaticTagging: boolean;
  readonly maximumTags: number;
  readonly starterTags: readonly string[];
  readonly blockedTags: readonly string[];
  readonly additionalInstructions: string;
  readonly excludedFolders: readonly string[];
}

export const DEFAULT_SETTINGS: MindrSettings = {
  apiKey: '',
  automaticTagging: true,
  maximumTags: DEFAULT_MAX_GENERATED_TAGS,
  starterTags: [...STARTER_TAGS],
  blockedTags: [...DEFAULT_BLOCKED_TAGS],
  additionalInstructions: '',
  excludedFolders: [...DEFAULT_EXCLUDED_FOLDERS],
};

function strings(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) return undefined;
  return value;
}

export function normalizeExcludedFolder(value: string): string | undefined {
  const normalized = value.trim().replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/g, '');
  if (!normalized || normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized)) return undefined;
  if (normalized.split('/').some((part) => part === '..' || part === '')) return undefined;
  return normalized;
}

export function normalizeExcludedFolders(values: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const normalized = normalizeExcludedFolder(value);
    if (normalized !== undefined && !seen.has(normalized.toLowerCase())) {
      seen.add(normalized.toLowerCase());
      result.push(normalized);
    }
  }
  return result;
}

export function parseListSetting(value: string): readonly string[] {
  return value.split(/[,\n]/u).map((item) => item.trim()).filter(Boolean);
}

export function sanitizeMaximumTags(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < MIN_GENERATED_TAGS || value > MAX_GENERATED_TAGS) return DEFAULT_MAX_GENERATED_TAGS;
  return value;
}

export function sanitizeAdditionalInstructions(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (trimmed.length <= MAX_ADDITIONAL_INSTRUCTIONS_CHARS) return trimmed;
  let end = MAX_ADDITIONAL_INSTRUCTIONS_CHARS;
  const last = trimmed.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return trimmed.slice(0, end).trimEnd();
}

export function sanitizeSettings(data: unknown): MindrSettings {
  if (typeof data !== 'object' || data === null) return DEFAULT_SETTINGS;
  const record = data as Record<string, unknown>;
  const starter = strings(record.starterTags);
  const blocked = strings(record.blockedTags);
  const excluded = strings(record.excludedFolders);
  return {
    apiKey: typeof record.apiKey === 'string' ? record.apiKey.trim() : '',
    automaticTagging: typeof record.automaticTagging === 'boolean' ? record.automaticTagging : true,
    maximumTags: sanitizeMaximumTags(record.maximumTags),
    starterTags: starter === undefined ? [...STARTER_TAGS] : parseListSetting(starter.join(',')),
    blockedTags: blocked === undefined ? [...DEFAULT_BLOCKED_TAGS] : normalizeBlockedTags(blocked),
    additionalInstructions: sanitizeAdditionalInstructions(record.additionalInstructions),
    excludedFolders: normalizeExcludedFolders(excluded ?? DEFAULT_EXCLUDED_FOLDERS),
  };
}

export function pathIsExcluded(path: string, folders: readonly string[]): boolean {
  const lowerPath = path.replaceAll('\\', '/').toLowerCase();
  return folders.some((folder) => {
    const lowerFolder = folder.toLowerCase();
    return lowerPath === lowerFolder || lowerPath.startsWith(`${lowerFolder}/`);
  });
}
