import { AUTO_MIN_NON_WHITESPACE, MAX_SUBMITTED_BODY_CHARS } from '../constants';
import type { IneligibleReason, NoteSnapshot } from './models';
import type { MindrSettings } from './settings';
import { pathIsExcluded } from './settings';

export type Eligibility = { readonly eligible: true } | { readonly eligible: false; readonly reason: IneligibleReason | 'missing-credential' };

export function countNonWhitespace(value: string): number {
  return [...value].filter((character) => !/\s/u.test(character)).length;
}

export function truncateBody(value: string): string {
  if (value.length <= MAX_SUBMITTED_BODY_CHARS) return value;
  let end = MAX_SUBMITTED_BODY_CHARS;
  const last = value.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return value.slice(0, end);
}

export function manualEligibility(note: NoteSnapshot, settings: MindrSettings): Eligibility {
  if (note.file.extension.toLowerCase() !== 'md') return { eligible: false, reason: 'not-markdown' };
  if (!settings.apiKey) return { eligible: false, reason: 'missing-credential' };
  return { eligible: true };
}

export function automaticEligibility(note: NoteSnapshot, settings: MindrSettings): Eligibility {
  const manual = manualEligibility(note, settings);
  if (!manual.eligible) return manual;
  if (!settings.automaticTagging) return { eligible: false, reason: 'automatic-disabled' };
  if (pathIsExcluded(note.file.path, settings.excludedFolders)) return { eligible: false, reason: 'excluded' };
  if (countNonWhitespace(note.body) < AUTO_MIN_NON_WHITESPACE) return { eligible: false, reason: 'too-short' };
  if (!note.metadataKnown) return { eligible: false, reason: 'metadata-unavailable' };
  if (note.assignedTags.length > 0) return { eligible: false, reason: 'already-tagged' };
  return { eligible: true };
}
