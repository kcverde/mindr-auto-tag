import { describe, expect, it } from 'vitest';
import { MAX_SUBMITTED_BODY_CHARS } from '../../../src/constants';
import type { NoteSnapshot } from '../../../src/domain/models';
import { automaticEligibility, manualEligibility, truncateBody } from '../../../src/domain/note-policy';
import { DEFAULT_SETTINGS, normalizeExcludedFolders, pathIsExcluded, sanitizeSettings } from '../../../src/domain/settings';
import { decodeTagProperty, planTagMerge, validateGeneratedResponse } from '../../../src/domain/tag-policy';

function note(change: Partial<NoteSnapshot> = {}): NoteSnapshot {
  return {
    file: { path: 'Notes/a.md', basename: 'a', extension: 'md' },
    body: 'x'.repeat(50),
    submittedBody: 'x'.repeat(50),
    assignedTags: [],
    metadataKnown: true,
    revision: 'r',
    bodyIdentity: 'b',
    ...change,
  };
}

const configured = { ...DEFAULT_SETTINGS, apiKey: 'test-key' };

describe('domain policy', () => {
  it('keeps the essential automatic/manual, settings, path, and body boundaries', () => {
    expect(automaticEligibility(note({ body: 'x'.repeat(49) }), configured)).toMatchObject({ reason: 'too-short' });
    expect(automaticEligibility(note({ assignedTags: ['inline'] }), configured)).toMatchObject({ reason: 'already-tagged' });
    expect(automaticEligibility(note({ metadataKnown: false }), configured)).toMatchObject({ reason: 'metadata-unavailable' });
    expect(manualEligibility(note({ body: 'short', assignedTags: ['user'] }), configured)).toEqual({ eligible: true });
    expect(manualEligibility(note(), DEFAULT_SETTINGS)).toMatchObject({ reason: 'missing-credential' });

    const folders = normalizeExcludedFolders(['/bad', '../bad', 'Templates/', 'templates']);
    expect(folders).toEqual(['Templates']);
    expect(pathIsExcluded('Templates/a.md', folders)).toBe(true);
    expect(pathIsExcluded('Templates2/a.md', folders)).toBe(false);
    expect(sanitizeSettings({ apiKey: 7, extraQueue: true })).toEqual(DEFAULT_SETTINGS);

    const split = `${'x'.repeat(MAX_SUBMITTED_BODY_CHARS - 1)}😀tail`;
    expect(truncateBody(split)).toBe('x'.repeat(MAX_SUBMITTED_BODY_CHARS - 1));
  });

  it('accepts safe tags and rejects representative unsafe output', () => {
    expect(decodeTagProperty(['Home', 'work'])).toEqual({ type: 'valid', tags: ['Home', 'work'] });
    expect(decodeTagProperty(['ok', 3])).toEqual({ type: 'invalid' });
    expect(validateGeneratedResponse({ tags: [' #CAFÉ ', 'cafe\u0301', 'WORK'] })).toEqual({ type: 'valid', tags: ['café', 'work'] });
    for (const payload of [{ tags: [] }, { tags: ['a', 'b', 'c', 'd'] }, { tags: ['two words'] }, { tags: ['ok', 'misc'] }, { tags: [1] }, { tags: ['ok'], extra: true }]) {
      expect(validateGeneratedResponse(payload)).toEqual({ type: 'invalid' });
    }
  });

  it('merges case-insensitively without changing existing spelling', () => {
    expect(planTagMerge(['Home', 'User'], ['home', 'work'])).toEqual(['work']);
  });
});
