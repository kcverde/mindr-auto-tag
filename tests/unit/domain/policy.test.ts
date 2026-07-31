import { describe, expect, it } from 'vitest';
import { MAX_SUBMITTED_BODY_CHARS } from '../../../src/constants';
import type { NoteSnapshot } from '../../../src/domain/models';
import { automaticEligibility, countNonWhitespace, manualEligibility, truncateBody } from '../../../src/domain/note-policy';
import { DEFAULT_SETTINGS, normalizeExcludedFolders, pathIsExcluded, sanitizeSettings } from '../../../src/domain/settings';
import { decodeTagProperty, planTagMerge, validateGeneratedResponse } from '../../../src/domain/tag-policy';

function note(change: Partial<NoteSnapshot> = {}): NoteSnapshot {
  const file = { path: 'Notes/a.md', basename: 'a', extension: 'md' };
  return { file, body: 'x'.repeat(50), submittedBody: 'x'.repeat(50), assignedTags: [], metadataKnown: true, revision: 'r', bodyIdentity: 'b', ...change };
}

const configured = { ...DEFAULT_SETTINGS, apiKey: 'test-key' };

describe('note policy', () => {
  it('enforces the 49/50 non-whitespace boundary including Unicode whitespace', () => {
    expect(countNonWhitespace(`${'x'.repeat(49)} \n\t\u2003`)).toBe(49);
    expect(automaticEligibility(note({ body: 'x'.repeat(49) }), configured)).toMatchObject({ eligible: false, reason: 'too-short' });
    expect(automaticEligibility(note({ body: `${'x'.repeat(49)}é` }), configured)).toEqual({ eligible: true });
  });

  it('separates manual from automatic restrictions', () => {
    const restricted = { ...configured, automaticTagging: false, excludedFolders: ['Notes'] };
    expect(manualEligibility(note({ body: 'short', assignedTags: ['user'] }), restricted)).toEqual({ eligible: true });
    expect(automaticEligibility(note(), restricted)).toMatchObject({ reason: 'automatic-disabled' });
    expect(manualEligibility(note({ file: { path: 'a.txt', basename: 'a', extension: 'txt' } }), configured)).toMatchObject({ reason: 'not-markdown' });
    expect(manualEligibility(note(), DEFAULT_SETTINGS)).toMatchObject({ reason: 'missing-credential' });
  });

  it('matches excluded folder segments without prefix collisions and rejects unsafe entries', () => {
    const folders = normalizeExcludedFolders(['/absolute', '../parent', 'Templates/', 'templates', 'Work\\Private']);
    expect(folders).toEqual(['Templates', 'Work/Private']);
    expect(pathIsExcluded('Templates/a.md', folders)).toBe(true);
    expect(pathIsExcluded('Templates2/a.md', folders)).toBe(false);
    expect(pathIsExcluded('Work/Private/deep/a.md', folders)).toBe(true);
  });

  it('fails closed while metadata is unknown and on any native tag', () => {
    expect(automaticEligibility(note({ metadataKnown: false }), configured)).toMatchObject({ reason: 'metadata-unavailable' });
    expect(automaticEligibility(note({ assignedTags: ['inline'] }), configured)).toMatchObject({ reason: 'already-tagged' });
  });

  it('truncates without splitting a surrogate pair', () => {
    expect(truncateBody('x'.repeat(MAX_SUBMITTED_BODY_CHARS)).length).toBe(MAX_SUBMITTED_BODY_CHARS);
    const split = `${'x'.repeat(MAX_SUBMITTED_BODY_CHARS - 1)}😀tail`;
    const result = truncateBody(split);
    expect(result.length).toBe(MAX_SUBMITTED_BODY_CHARS - 1);
    expect(result.endsWith('\ud83d')).toBe(false);
  });

  it('sanitizes malformed settings and preserves exactly four settings', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({ apiKey: 7, automaticTagging: 'yes', starterTags: [1], excludedFolders: ['../bad'] })).toEqual({ apiKey: '', automaticTagging: true, starterTags: DEFAULT_SETTINGS.starterTags, excludedFolders: [] });
  });
});

describe('tag policy', () => {
  it.each([
    [undefined, []], [null, []], ['', []], [' Home ', ['Home']], [[], []], [['Home', 'work'], ['Home', 'work']],
  ])('decodes safe tags %#', (value, tags) => expect(decodeTagProperty(value)).toEqual({ type: 'valid', tags }));

  it.each([{ x: 1 }, 2, ['ok', 3]])('rejects unsafe tag property %#', (value) => expect(decodeTagProperty(value)).toEqual({ type: 'invalid' }));

  it('normalizes optional hash, NFC and case, then deduplicates', () => {
    expect(validateGeneratedResponse({ tags: [' #CAFÉ ', 'cafe\u0301', 'WORK'] })).toEqual({ type: 'valid', tags: ['café', 'work'] });
  });

  it.each([
    { tags: [] }, { tags: ['a', 'b', 'c', 'd'] }, { tags: ['note'] }, { tags: ['two words'] }, { tags: ['123'] },
    { tags: ['/bad'] }, { tags: ['bad/'] }, { tags: ['bad//nested'] }, { tags: ['ok', 'misc'] }, { tags: ['bad!'] },
    { tags: [1] }, { tags: ['ok'], extra: true }, ['ok'], null,
  ])('rejects invalid complete output %#', (payload) => expect(validateGeneratedResponse(payload)).toEqual({ type: 'invalid' }));

  it('accepts native slash syntax with nonempty segments', () => {
    expect(validateGeneratedResponse({ tags: ['project/home'] })).toEqual({ type: 'valid', tags: ['project/home'] });
  });

  it('plans a merge without changing existing spelling', () => {
    expect(planTagMerge(['Home', 'User'], ['home', 'work'])).toEqual(['work']);
    expect(planTagMerge(['Home'], ['home'])).toEqual([]);
  });
});
