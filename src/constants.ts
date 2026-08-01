export const AUTO_TAG_DELAY_MS = 3_000;
export const AUTO_MIN_NON_WHITESPACE = 50;
export const MIN_GENERATED_TAGS = 1;
export const DEFAULT_MAX_GENERATED_TAGS = 3;
export const MAX_GENERATED_TAGS = 5;
export const MAX_SUBMITTED_BODY_CHARS = 100_000;
export const MAX_ADDITIONAL_INSTRUCTIONS_CHARS = 2_000;
export const MAX_VAULT_TAGS = 200;
export const MAX_VAULT_TAG_CHARS = 4_000;
export const PROVIDER_TIMEOUT_MS = 30_000;
export const MAX_PROVIDER_RESPONSE_BYTES = 256 * 1024;
export const DEFAULT_BLOCKED_TAGS = ['note', 'misc', 'other', 'document'] as const;
export const STARTER_TAGS = [
  'home',
  'insurance',
  'finance',
  'health',
  'travel',
  'work',
  'vehicle',
  'reference',
] as const;
export const DEFAULT_EXCLUDED_FOLDERS = ['Templates', '.trash'] as const;
