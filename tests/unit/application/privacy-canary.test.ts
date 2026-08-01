import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Notice } from '../../fakes/obsidian';
import { TaggingPipeline } from '../../../src/application/tagging-pipeline';
import type { SafeEventCode } from '../../../src/application/ports';
import { DEFAULT_SETTINGS } from '../../../src/domain/settings';
import { NoticeFeedback } from '../../../src/obsidian/feedback';
import { noteStoreTestApi } from '../../../src/obsidian/note-store';
import { OpenAiTagProvider } from '../../../src/obsidian/provider-client';

const file = { path: 'PATH_CANARY/private.md', basename: 'TITLE_CANARY', extension: 'md' };
const raw = '---\nsecret: FRONTMATTER_CANARY\ntags: Existing\n---\nBODY_CANARY content that is safely long enough for manual tagging.';
const additionalInstructions = 'INSTRUCTION_CANARY prefer household topics.';

function completed(payload: unknown): string {
  return JSON.stringify({
    status: 'completed',
    error: null,
    incomplete_details: null,
    output: [{ type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: JSON.stringify(payload), annotations: [] }] }],
  });
}

describe('end-to-end privacy boundary', () => {
  beforeEach(() => {
    Notice.messages = [];
    vi.stubGlobal('window', global);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends only approved fields and keeps path, frontmatter, and key out of logs and notices', async () => {
    const parsed = noteStoreTestApi.parseRaw(file, raw, ['#inline']);
    expect(parsed.type).toBe('ok');
    if (parsed.type !== 'ok') return;
    const requests: Array<{ headers?: Record<string, string>; body?: string }> = [];
    const transport = { request: vi.fn(async (request: { headers?: Record<string, string>; body?: string }) => {
      requests.push(request);
      return { status: 200, text: completed({ tags: ['work'] }) };
    }) };
    const events: Array<{ code: SafeEventCode; metadata?: unknown }> = [];
    const provider = new OpenAiTagProvider({ record: (code, metadata) => events.push({ code, metadata }) }, transport as never);
    const writer = { merge: vi.fn(async () => ({ type: 'written' as const, added: ['work'] })) };
    const settings = { get: () => ({ ...DEFAULT_SETTINGS, apiKey: 'KEY_CANARY', additionalInstructions }) };
    const pipeline = new TaggingPipeline(
      { read: vi.fn(async () => parsed) },
      { list: () => ['VaultTag'] },
      provider,
      writer,
      settings,
      { record: (code, metadata) => events.push({ code, metadata }) },
    );
    const outcome = await pipeline.tag({ file, mode: 'manual' });
    new NoticeFeedback().show(outcome);
    expect(outcome).toMatchObject({ type: 'success', added: ['work'] });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.headers?.Authorization).toBe('Bearer KEY_CANARY');
    const outer = JSON.parse(requests[0]?.body ?? '{}') as { instructions: string; input: string };
    const sent = JSON.parse(outer.input) as Record<string, unknown>;
    expect(Object.keys(sent).sort()).toEqual(['blocked_tags', 'body', 'existing_tags', 'starter_tags', 'title', 'vault_tags']);
    expect(sent).toEqual({
      title: 'TITLE_CANARY',
      body: parsed.snapshot.submittedBody,
      existing_tags: ['Existing', 'inline'],
      starter_tags: DEFAULT_SETTINGS.starterTags,
      vault_tags: ['VaultTag'],
      blocked_tags: DEFAULT_SETTINGS.blockedTags,
    });
    expect(outer.instructions).toContain(JSON.stringify(additionalInstructions));
    expect(outer.input).not.toContain('INSTRUCTION_CANARY');
    expect(outer.input).not.toContain('PATH_CANARY');
    expect(outer.input).not.toContain('FRONTMATTER_CANARY');
    expect(requests[0]?.body).not.toContain('KEY_CANARY');
    expect(events).toEqual([]);
    expect(Notice.messages).toEqual(['Added tags: work']);
    expect(JSON.stringify(Notice.messages)).not.toMatch(/PATH_CANARY|FRONTMATTER_CANARY|KEY_CANARY|BODY_CANARY|TITLE_CANARY|INSTRUCTION_CANARY/u);
  });

  it('translates a raw transport exception before logging or feedback', async () => {
    const parsed = noteStoreTestApi.parseRaw(file, raw, []);
    if (parsed.type !== 'ok') return;
    const events: Array<{ code: SafeEventCode; metadata?: unknown }> = [];
    const provider = new OpenAiTagProvider(
      { record: (code, metadata) => events.push({ code, metadata }) },
      { request: vi.fn(async () => { throw new Error('RAW_ERROR_CANARY BODY_CANARY KEY_CANARY'); }) },
    );
    const pipeline = new TaggingPipeline(
      { read: vi.fn(async () => parsed) },
      { list: () => [] },
      provider,
      { merge: vi.fn() },
      { get: () => ({ ...DEFAULT_SETTINGS, apiKey: 'KEY_CANARY', additionalInstructions }) },
      { record: (code, metadata) => events.push({ code, metadata }) },
    );
    const outcome = await pipeline.tag({ file, mode: 'manual' });
    new NoticeFeedback().show(outcome);
    expect(outcome).toEqual({ type: 'failure', code: 'network-failure', mode: 'manual' });
    expect(events).toEqual([{ code: 'network-failure', metadata: {} }]);
    expect(Notice.messages).toEqual(['Mindr could not reach the tagging service.']);
    expect(JSON.stringify({ events, messages: Notice.messages })).not.toMatch(/RAW_ERROR_CANARY|BODY_CANARY|KEY_CANARY|PATH_CANARY|INSTRUCTION_CANARY/u);
  });
});
