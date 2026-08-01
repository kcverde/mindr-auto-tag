import { describe, expect, it } from 'vitest';
import { MAX_ADDITIONAL_INSTRUCTIONS_CHARS, MAX_SUBMITTED_BODY_CHARS } from '../../../src/constants';
import type { NoteSnapshot } from '../../../src/domain/models';
import { automaticEligibility, manualEligibility, truncateBody } from '../../../src/domain/note-policy';
import { DEFAULT_SETTINGS, normalizeExcludedFolders, parseListSetting, pathIsExcluded, sanitizeAdditionalInstructions, sanitizeMaximumTags, sanitizeSettings } from '../../../src/domain/settings';
import { decodeTagProperty, filterBlockedTags, planTagMerge, validateGeneratedResponse } from '../../../src/domain/tag-policy';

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

  it('sanitizes the generated-tag maximum to a whole number from one through five', () => {
    expect([1, 3, 5].map(sanitizeMaximumTags)).toEqual([1, 3, 5]);
    for (const value of [undefined, 0, 6, 2.5, '5', Number.NaN]) expect(sanitizeMaximumTags(value)).toBe(3);
    expect(sanitizeSettings({ maximumTags: 5 }).maximumTags).toBe(5);
    expect(sanitizeSettings({}).maximumTags).toBe(3);
  });

  it('sanitizes optional provider-bound instructions without splitting surrogate pairs', () => {
    expect(sanitizeAdditionalInstructions(undefined)).toBe('');
    expect(sanitizeAdditionalInstructions('  \n  ')).toBe('');
    expect(sanitizeAdditionalInstructions('  Prefer project tags.  ')).toBe('Prefer project tags.');
    expect(sanitizeAdditionalInstructions('x'.repeat(MAX_ADDITIONAL_INSTRUCTIONS_CHARS))).toHaveLength(MAX_ADDITIONAL_INSTRUCTIONS_CHARS);
    expect(sanitizeAdditionalInstructions(`${'x'.repeat(MAX_ADDITIONAL_INSTRUCTIONS_CHARS - 1)}😀tail`)).toBe('x'.repeat(MAX_ADDITIONAL_INSTRUCTIONS_CHARS - 1));
    expect(sanitizeAdditionalInstructions(`${'x'.repeat(MAX_ADDITIONAL_INSTRUCTIONS_CHARS - 2)}😀tail`)).toBe(`${'x'.repeat(MAX_ADDITIONAL_INSTRUCTIONS_CHARS - 2)}😀`);
    expect(sanitizeSettings({ additionalInstructions: '  Focus on projects.  ' }).additionalInstructions).toBe('Focus on projects.');
  });

  it('normalizes blocked tags while preserving empty and missing settings', () => {
    const parsed = parseListSetting(' #CAFÉ, work\nCAFÉ, two words, 123, bad//tag');
    expect(sanitizeSettings({ blockedTags: parsed }).blockedTags).toEqual(['café', 'work']);
    expect(sanitizeSettings({ blockedTags: [] }).blockedTags).toEqual([]);
    expect(sanitizeSettings({}).blockedTags).toEqual(DEFAULT_SETTINGS.blockedTags);
    expect(sanitizeSettings({ blockedTags: ['ok', 3] }).blockedTags).toEqual(DEFAULT_SETTINGS.blockedTags);
    expect(filterBlockedTags(['Home', 'WORK', 'café'], ['#home', 'CAFÉ'])).toEqual(['WORK']);
  });

  it('accepts safe tags and rejects representative unsafe output', () => {
    expect(decodeTagProperty(['Home', 'work'])).toEqual({ type: 'valid', tags: ['Home', 'work'] });
    expect(decodeTagProperty(['ok', 3])).toEqual({ type: 'invalid' });
    expect(validateGeneratedResponse({ tags: [' #CAFÉ ', 'cafe\u0301', 'WORK'] })).toEqual({ type: 'valid', tags: ['café', 'work'] });
    expect(validateGeneratedResponse({ tags: ['misc'] }, [])).toEqual({ type: 'valid', tags: ['misc'] });
    expect(validateGeneratedResponse({ tags: ['safe', 'CAFÉ'] }, ['cafe\u0301'])).toEqual({ type: 'invalid' });
    expect(validateGeneratedResponse({ tags: ['home'] }, [], 1)).toEqual({ type: 'valid', tags: ['home'] });
    expect(validateGeneratedResponse({ tags: ['home', 'work'] }, [], 1)).toEqual({ type: 'invalid' });
    expect(validateGeneratedResponse({ tags: ['HOME', 'home'] }, [], 1)).toEqual({ type: 'invalid' });
    expect(validateGeneratedResponse({ tags: ['a', 'b', 'c', 'd', 'e'] }, [], 5)).toEqual({ type: 'valid', tags: ['a', 'b', 'c', 'd', 'e'] });
    expect(validateGeneratedResponse({ tags: ['home'] }, [], 6)).toEqual({ type: 'invalid' });
    for (const payload of [{ tags: [] }, { tags: ['a', 'b', 'c', 'd'] }, { tags: ['two words'] }, { tags: ['ok', 'misc'] }, { tags: [1] }, { tags: ['ok'], extra: true }]) {
      expect(validateGeneratedResponse(payload)).toEqual({ type: 'invalid' });
    }
  });

  it('merges case-insensitively without changing existing spelling', () => {
    expect(planTagMerge(['Home', 'User'], ['home', 'work'])).toEqual(['work']);
  });
});
