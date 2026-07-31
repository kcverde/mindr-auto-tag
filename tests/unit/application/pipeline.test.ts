import { describe, expect, it, vi } from 'vitest';
import type { FileRef, NoteSnapshot, ProviderResult, ReadResult, WriteResult } from '../../../src/domain/models';
import { DEFAULT_SETTINGS } from '../../../src/domain/settings';
import { TaggingPipeline } from '../../../src/application/tagging-pipeline';

const file: FileRef = { path: 'Private/f.md', basename: 'f', extension: 'md' };
function snapshot(change: Partial<NoteSnapshot> = {}): NoteSnapshot {
  return { file, body: 'body', submittedBody: 'body', assignedTags: ['Existing'], metadataKnown: true, revision: 'rev', bodyIdentity: 'body-id', ...change };
}

function harness(options: { reads?: ReadResult[]; provider?: () => Promise<ProviderResult>; write?: () => Promise<WriteResult> } = {}) {
  const reads = options.reads ?? [{ type: 'ok', snapshot: snapshot() }, { type: 'ok', snapshot: snapshot() }, { type: 'ok', snapshot: snapshot() }];
  let index = 0;
  const notes = { read: vi.fn(async (): Promise<ReadResult> => reads[Math.min(index++, reads.length - 1)] ?? { type: 'deleted' }) };
  const generate = options.provider ?? (async (): Promise<ProviderResult> => ({ type: 'success', payload: { tags: ['existing', 'Work'] } }));
  const provider = { generate: vi.fn(async (_input: unknown, _key: string) => generate()), dispose: vi.fn() };
  const write = options.write ?? (async (): Promise<WriteResult> => ({ type: 'written', added: ['work'] }));
  const writer = { merge: vi.fn(async () => write()) };
  const settingsValue = { ...DEFAULT_SETTINGS, apiKey: 'PRIVATE_KEY', automaticTagging: false, excludedFolders: ['Private'] as readonly string[] };
  const settings = { get: () => settingsValue };
  const logger = { record: vi.fn() };
  const catalog = { list: () => ['VaultTag'] };
  const pipeline = new TaggingPipeline(notes, catalog, provider, writer, settings, logger);
  return { pipeline, notes, provider, writer, logger, settingsValue };
}

const readFailures: Array<[ReadResult, string]> = [
  [{ type: 'invalid-frontmatter' }, 'invalid-frontmatter'],
  [{ type: 'deleted' }, 'deleted'],
  [{ type: 'read-failure' }, 'read-failure'],
];

describe('shared manual pipeline', () => {
  it('tags already-tagged, short, excluded notes while automation is disabled and sends only approved fields', async () => {
    const context = harness();
    await expect(context.pipeline.tag({ file, mode: 'manual' })).resolves.toEqual({ type: 'success', added: ['work'], mode: 'manual' });
    expect(context.provider.generate).toHaveBeenCalledWith({ title: 'f', body: 'body', existingTags: ['Existing'], starterTags: DEFAULT_SETTINGS.starterTags, vaultTags: ['VaultTag'] }, 'PRIVATE_KEY');
    expect(JSON.stringify(context.provider.generate.mock.calls[0]?.[0])).not.toContain('Private/');
    expect(context.writer.merge).toHaveBeenCalledWith(file, 'rev', ['work'], expect.any(Function));
  });

  it('does not duplicate an inline parent tag beside a nested frontmatter tag', async () => {
    const note = snapshot({ assignedTags: ['topic/subtopic', 'topic'] });
    const context = harness({
      reads: [{ type: 'ok', snapshot: note }, { type: 'ok', snapshot: note }],
      provider: async () => ({ type: 'success', payload: { tags: ['topic'] } }),
    });
    await expect(context.pipeline.tag({ file, mode: 'manual' })).resolves.toEqual({ type: 'no-op', mode: 'manual' });
    expect(context.writer.merge).not.toHaveBeenCalled();
  });

  it('returns no-op and never calls writer when all generated tags already exist', async () => {
    const context = harness({ provider: async () => ({ type: 'success', payload: { tags: ['EXISTING'] } }) });
    await expect(context.pipeline.tag({ file, mode: 'manual' })).resolves.toEqual({ type: 'no-op', mode: 'manual' });
    expect(context.writer.merge).not.toHaveBeenCalled();
  });

  it.each(readFailures)('fails closed on read result %#', async (read, code) => {
    const context = harness({ reads: [read] });
    await expect(context.pipeline.tag({ file, mode: 'manual' })).resolves.toEqual({ type: 'failure', code, mode: 'manual' });
    expect(context.provider.generate).not.toHaveBeenCalled();
    expect(context.writer.merge).not.toHaveBeenCalled();
  });

  it('claims an automatic attempt only after successful read and eligibility immediately before provider dispatch', async () => {
    const failed = harness({ reads: [{ type: 'read-failure' }] });
    const failedClaim = vi.fn(() => true);
    await failed.pipeline.tag({ file, mode: 'automatic', claimAutomaticAttempt: failedClaim });
    expect(failedClaim).not.toHaveBeenCalled();
    expect(failed.provider.generate).not.toHaveBeenCalled();

    const eligible = snapshot({
      body: 'x'.repeat(50), submittedBody: 'x'.repeat(50),
      assignedTags: [], revision: 'automatic', bodyIdentity: 'automatic',
    });
    const order: string[] = [];
    const context = harness({
      reads: [{ type: 'ok', snapshot: eligible }, { type: 'ok', snapshot: eligible }],
      provider: async () => { order.push('provider'); return { type: 'success', payload: { tags: ['work'] } }; },
    });
    context.settingsValue.automaticTagging = true;
    context.settingsValue.excludedFolders = [];
    await context.pipeline.tag({
      file,
      mode: 'automatic',
      claimAutomaticAttempt: (bodyIdentity) => { order.push(`claim:${bodyIdentity}`); return true; },
    });
    expect(order).toEqual(['claim:automatic', 'provider']);
  });

  it.each(['invalid-output', 'network-failure', 'write-failure'] as const)('leaves note unchanged on %s', async (code) => {
    const context = code === 'write-failure'
      ? harness({ write: async () => ({ type: 'write-failure' }) })
      : harness({ provider: async () => code === 'invalid-output' ? { type: 'success', payload: { tags: ['bad tag'] } } : { type: 'failure', code } });
    await expect(context.pipeline.tag({ file, mode: 'manual' })).resolves.toMatchObject({ type: 'failure', code });
    if (code !== 'write-failure') expect(context.writer.merge).not.toHaveBeenCalled();
  });

  it('rejects edits and renames/deletes at the fresh read', async () => {
    const edited = snapshot({ revision: 'changed' });
    const context = harness({ reads: [{ type: 'ok', snapshot: snapshot() }, { type: 'ok', snapshot: edited }] });
    await expect(context.pipeline.tag({ file, mode: 'manual' })).resolves.toMatchObject({ code: 'stale' });
    expect(context.writer.merge).not.toHaveBeenCalled();
    expect(context.logger.record).toHaveBeenCalledWith('stale');
  });

  it.each([
    ['key removal', (settings: { apiKey: string; excludedFolders: readonly string[] }) => { settings.apiKey = ''; }, 'missing-credential'],
    ['new exclusion', (settings: { apiKey: string; excludedFolders: readonly string[] }) => { settings.excludedFolders = ['Private']; }, undefined],
  ] as const)('rechecks %s while automatic work is in flight', async (_name, change, failureCode) => {
    let resolve!: (result: ProviderResult) => void;
    const automaticSnapshot = snapshot({
      body: 'x'.repeat(50),
      submittedBody: 'x'.repeat(50),
      assignedTags: [],
      revision: 'automatic',
      bodyIdentity: 'automatic',
    });
    const context = harness({
      reads: [{ type: 'ok', snapshot: automaticSnapshot }, { type: 'ok', snapshot: automaticSnapshot }],
      provider: () => new Promise((done) => { resolve = done; }),
    });
    context.settingsValue.automaticTagging = true;
    context.settingsValue.excludedFolders = [];
    const pending = context.pipeline.tag({ file, mode: 'automatic' });
    await vi.waitFor(() => expect(context.provider.generate).toHaveBeenCalledTimes(1));
    change(context.settingsValue);
    resolve({ type: 'success', payload: { tags: ['work'] } });
    const outcome = await pending;
    if (failureCode === undefined) expect(outcome).toEqual({ type: 'ineligible', reason: 'excluded', mode: 'automatic' });
    else expect(outcome).toEqual({ type: 'failure', code: failureCode, mode: 'automatic' });
    expect(context.writer.merge).not.toHaveBeenCalled();
  });

  it('allows repeated manual requests but only newest response can write', async () => {
    const resolvers: Array<(result: ProviderResult) => void> = [];
    const context = harness({ provider: () => new Promise((resolve) => resolvers.push(resolve)) });
    const older = context.pipeline.tag({ file, mode: 'manual' });
    await vi.waitFor(() => expect(resolvers).toHaveLength(1));
    const newer = context.pipeline.tag({ file, mode: 'manual' });
    await vi.waitFor(() => expect(resolvers).toHaveLength(2));
    resolvers[1]?.({ type: 'success', payload: { tags: ['newer'] } });
    await expect(newer).resolves.toMatchObject({ type: 'success' });
    resolvers[0]?.({ type: 'success', payload: { tags: ['older'] } });
    await expect(older).resolves.toMatchObject({ type: 'failure', code: 'stale' });
    expect(context.writer.merge).toHaveBeenCalledTimes(1);
  });

  it('prevents late write after unload', async () => {
    let resolve!: (result: ProviderResult) => void;
    const context = harness({ provider: () => new Promise((done) => { resolve = done; }) });
    const pending = context.pipeline.tag({ file, mode: 'manual' });
    await vi.waitFor(() => expect(context.provider.generate).toHaveBeenCalled());
    context.pipeline.dispose();
    resolve({ type: 'success', payload: { tags: ['work'] } });
    await expect(pending).resolves.toMatchObject({ code: 'unloaded' });
    expect(context.writer.merge).not.toHaveBeenCalled();
  });
});
