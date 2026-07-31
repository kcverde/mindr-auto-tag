import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoTagCoordinator } from '../../../src/application/auto-tag-coordinator';
import { TagCurrentNote } from '../../../src/application/tag-current-note';
import { TaggingPipeline } from '../../../src/application/tagging-pipeline';
import type { FileRef, NoteSnapshot, ProviderResult, ReadResult } from '../../../src/domain/models';
import { DEFAULT_SETTINGS } from '../../../src/domain/settings';

const file: FileRef = { path: 'a.md', basename: 'a', extension: 'md' };
function snap(body = 'x'.repeat(50), revision = body): NoteSnapshot {
  return { file, body, submittedBody: body, assignedTags: [], metadataKnown: true, revision, bodyIdentity: body };
}
async function flush(): Promise<void> {
  for (let index = 0; index < 10; index += 1) await Promise.resolve();
}

function setup(providerGenerate: () => Promise<ProviderResult> = async () => ({ type: 'success', payload: { tags: ['home'] } })) {
  let current = snap();
  let vaultCurrent = current;
  const notes = { read: vi.fn(async (_file: FileRef, source: 'authoritative' | 'vault' = 'authoritative'): Promise<ReadResult> => ({ type: 'ok', snapshot: source === 'vault' ? vaultCurrent : current })) };
  const provider = { generate: vi.fn(providerGenerate), dispose: vi.fn() };
  const writer = { merge: vi.fn(async () => ({ type: 'written' as const, added: ['home'] })) };
  const settingsValue = { ...DEFAULT_SETTINGS, apiKey: 'key' };
  const settings = { get: () => settingsValue };
  const feedback = { show: vi.fn() };
  const logger = { record: vi.fn() };
  const pipeline = new TaggingPipeline(notes, { list: () => [] }, provider, writer, settings, logger);
  const scheduler = { set: (delay: number, callback: () => void) => window.setTimeout(callback, delay), clear: (handle: unknown) => window.clearTimeout(handle as number) };
  const coordinator = new AutoTagCoordinator(notes, pipeline, settings, feedback, scheduler);
  return {
    coordinator,
    pipeline,
    notes,
    provider,
    writer,
    feedback,
    logger,
    settingsValue,
    set: (snapshot: NoteSnapshot) => { current = snapshot; vaultCurrent = snapshot; },
    setAuthoritative: (snapshot: NoteSnapshot) => { current = snapshot; },
    setVault: (snapshot: NoteSnapshot) => { vaultCurrent = snapshot; },
  };
}

describe('automatic coordinator', () => {
  beforeEach(() => {
    vi.stubGlobal('window', global);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('does nothing on load and requests exactly at 3,000 ms', async () => {
    const context = setup();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(context.provider.generate).not.toHaveBeenCalled();
    context.coordinator.observe(file, 'editor');
    await flush();
    await vi.advanceTimersByTimeAsync(2_999);
    expect(context.provider.generate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(context.provider.generate).toHaveBeenCalledTimes(1);
  });

  it('coalesces duplicate editor/vault observations and resets on a real edit', async () => {
    const context = setup();
    context.coordinator.observe(file, 'editor');
    context.coordinator.observe(file, 'vault');
    await flush();
    await vi.advanceTimersByTimeAsync(2_000);
    context.set(snap('b'.repeat(50), 'B'));
    context.coordinator.observe(file, 'editor');
    await flush();
    await vi.advanceTimersByTimeAsync(2_999);
    expect(context.provider.generate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(context.provider.generate).toHaveBeenCalledTimes(1);
  });

  it.each([
    snap('short', 'short'),
    { ...snap(), assignedTags: ['inline'] },
    { ...snap(), metadataKnown: false },
    { ...snap(), file: { path: 'a.txt', basename: 'a', extension: 'txt' } },
  ])('never requests an ineligible note %#', async (note) => {
    const context = setup();
    context.set(note);
    context.coordinator.observe(note.file, 'editor');
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(context.provider.generate).not.toHaveBeenCalled();
  });

  it.each(['network-failure', 'rate-limit', 'invalid-output'] as const)('does not retry unchanged body after %s', async (code) => {
    const context = setup(async () => code === 'invalid-output' ? { type: 'success', payload: { tags: [] } } : { type: 'failure', code });
    context.coordinator.observe(file, 'editor');
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    await flush();
    context.set(snap(undefined, 'frontmatter-only-change'));
    context.coordinator.observe(file, 'vault');
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(context.provider.generate).toHaveBeenCalledTimes(1);
  });

  it('a vault observation sees external disk B behind active editor A and invalidates A in flight', async () => {
    let resolve!: (result: ProviderResult) => void;
    const context = setup(() => new Promise((done) => { resolve = done; }));
    const activeA = snap('a'.repeat(50), 'A');
    context.set(activeA);
    context.coordinator.observe(file, 'editor');
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    await vi.waitFor(() => expect(context.provider.generate).toHaveBeenCalledTimes(1));

    context.setAuthoritative(activeA);
    context.setVault({ ...snap('b'.repeat(50), 'B'), metadataKnown: false });
    context.coordinator.observe(file, 'vault');
    await flush();
    expect(context.notes.read).toHaveBeenCalledWith(file, 'vault');

    resolve({ type: 'success', payload: { tags: ['old'] } });
    await flush();
    expect(context.writer.merge).not.toHaveBeenCalled();
    expect(context.logger.record).toHaveBeenCalledWith('stale');
  });

  it('A to B in flight invalidates A and gives B a fresh full debounce', async () => {
    const resolvers: Array<(result: ProviderResult) => void> = [];
    const context = setup(() => new Promise((resolve) => resolvers.push(resolve)));
    context.coordinator.observe(file, 'editor');
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    await flush();
    expect(resolvers).toHaveLength(1);
    context.set(snap('b'.repeat(50), 'B'));
    context.coordinator.observe(file, 'editor');
    await flush();
    await vi.advanceTimersByTimeAsync(2_999);
    expect(resolvers).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(resolvers).toHaveLength(2);
    resolvers[0]?.({ type: 'success', payload: { tags: ['old'] } });
    resolvers[1]?.({ type: 'success', payload: { tags: ['new'] } });
    await flush();
    expect(context.writer.merge).toHaveBeenCalledTimes(1);
    expect(context.writer.merge).toHaveBeenCalledWith(file, 'B', ['new'], expect.any(Function));
  });

  it('A to B to A cannot let the old A token apply', async () => {
    const resolvers: Array<(result: ProviderResult) => void> = [];
    const context = setup(() => new Promise((resolve) => resolvers.push(resolve)));
    context.coordinator.observe(file, 'editor'); await flush(); await vi.advanceTimersByTimeAsync(3_000); await flush();
    context.set(snap('b'.repeat(50), 'B')); context.coordinator.observe(file, 'editor'); await flush();
    context.set(snap('x'.repeat(50), 'A2')); context.coordinator.observe(file, 'editor'); await flush();
    await vi.advanceTimersByTimeAsync(3_000); await flush();
    expect(resolvers).toHaveLength(1);
    resolvers[0]?.({ type: 'success', payload: { tags: ['old'] } });
    await flush();
    expect(context.writer.merge).not.toHaveBeenCalled();
  });

  it('own write does not retry, while an immediate user body edit remains observable', async () => {
    const context = setup();
    context.coordinator.observe(file, 'editor'); await flush(); await vi.advanceTimersByTimeAsync(3_000); await flush();
    context.set({ ...snap(undefined, 'own-write'), assignedTags: ['home'] });
    context.coordinator.observe(file, 'vault'); await flush();
    context.set(snap('y'.repeat(50), 'user-edit'));
    context.coordinator.observe(file, 'editor'); await flush(); await vi.advanceTimersByTimeAsync(3_000); await flush();
    expect(context.provider.generate).toHaveBeenCalledTimes(2);
  });

  it('manual start, settings changes, rename, delete, and unload cancel obsolete work', async () => {
    const context = setup();
    context.coordinator.observe(file, 'editor'); await flush();
    await context.coordinator.manualStarted(file);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(context.provider.generate).not.toHaveBeenCalled();
    context.coordinator.observe(file, 'editor'); await flush();
    context.settingsValue.automaticTagging = false;
    context.coordinator.settingsChanged();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(context.provider.generate).not.toHaveBeenCalled();
    context.coordinator.rename({ ...file, path: 'b.md' }, 'a.md');
    context.coordinator.delete('b.md');
    context.coordinator.dispose();
    expect(context.provider.dispose).toHaveBeenCalledOnce();
  });

  it('startup metadata indexing cannot create work for an untouched existing note', async () => {
    const context = setup();
    context.coordinator.metadataChanged(file);
    await flush();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(context.notes.read).not.toHaveBeenCalled();
    expect(context.provider.generate).not.toHaveBeenCalled();
  });

  it('reconciles matching B, delayed A, then matching tagged B without a request', async () => {
    const context = setup();
    const eligibleB = snap('b'.repeat(50), 'B');
    context.set(eligibleB);
    context.coordinator.observe(file, 'editor');
    await flush();
    expect(context.notes.read).toHaveBeenCalledTimes(1);

    context.set({ ...eligibleB, metadataKnown: false });
    context.coordinator.metadataChanged(file);
    await flush();
    expect(context.notes.read).toHaveBeenCalledTimes(2);

    context.set({ ...eligibleB, assignedTags: ['inline'] });
    context.coordinator.metadataChanged(file);
    await flush();
    expect(context.notes.read).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(context.provider.generate).not.toHaveBeenCalled();
  });

  it('matching metadata wakes one observed stale note and starts one full debounce', async () => {
    const context = setup();
    context.set({ ...snap(), metadataKnown: false });
    context.coordinator.observe(file, 'editor');
    await flush();
    context.set(snap());
    context.coordinator.metadataChanged(file);
    await flush();
    await vi.advanceTimersByTimeAsync(2_999);
    expect(context.provider.generate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(context.provider.generate).toHaveBeenCalledTimes(1);
  });

  it('ignores delayed A metadata after newer B and skips B when matching metadata contains an inline tag', async () => {
    const context = setup();
    context.set({ ...snap('a'.repeat(50), 'A'), metadataKnown: false });
    context.coordinator.observe(file, 'editor');
    await flush();
    context.set({ ...snap('b'.repeat(50), 'B'), metadataKnown: false });
    context.coordinator.observe(file, 'editor');
    await flush();
    context.coordinator.metadataChanged(file);
    await flush();
    context.set({ ...snap('b'.repeat(50), 'B'), assignedTags: ['inline'] });
    context.coordinator.metadataChanged(file);
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(context.provider.generate).not.toHaveBeenCalled();
  });

  it('recovers an identical body after a transient pipeline read failure without consuming the attempt', async () => {
    const context = setup();
    const ok = { type: 'ok' as const, snapshot: snap() };
    context.notes.read
      .mockResolvedValueOnce(ok)
      .mockResolvedValueOnce(ok)
      .mockResolvedValueOnce({ type: 'read-failure' as const });
    context.coordinator.observe(file, 'editor');
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    await flush();
    expect(context.provider.generate).not.toHaveBeenCalled();

    context.coordinator.observe(file, 'vault');
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    await flush();
    expect(context.provider.generate).toHaveBeenCalledTimes(1);
  });

  it('folder invalidation cancels descendants and permits a genuine old-path recreation', async () => {
    const context = setup();
    const descendant = { ...file, path: 'Folder/Nested/a.md' };
    context.coordinator.observe(descendant, 'editor');
    await flush();
    context.coordinator.deleteTree('Folder');
    await vi.advanceTimersByTimeAsync(3_000);
    expect(context.provider.generate).not.toHaveBeenCalled();

    context.coordinator.observe(descendant, 'editor');
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    await flush();
    expect(context.provider.generate).toHaveBeenCalledTimes(1);
  });

  it('body-identical events during manual work do not invalidate the manual response', async () => {
    let resolve!: (result: ProviderResult) => void;
    const context = setup(() => new Promise((done) => { resolve = done; }));
    const command = new TagCurrentNote(context.pipeline, context.feedback, context.coordinator);
    const pending = command.run(file);
    await vi.waitFor(() => expect(context.provider.generate).toHaveBeenCalledTimes(1));
    context.coordinator.observe(file, 'editor');
    context.coordinator.observe(file, 'vault');
    await flush();
    resolve({ type: 'success', payload: { tags: ['home'] } });
    await expect(pending).resolves.toMatchObject({ type: 'success' });
    expect(context.writer.merge).toHaveBeenCalledTimes(1);
  });

  it('a true revision change during manual work invalidates the response', async () => {
    let resolve!: (result: ProviderResult) => void;
    const context = setup(() => new Promise((done) => { resolve = done; }));
    const command = new TagCurrentNote(context.pipeline, context.feedback, context.coordinator);
    const pending = command.run(file);
    await vi.waitFor(() => expect(context.provider.generate).toHaveBeenCalledTimes(1));
    context.set(snap('changed'.repeat(8), 'changed'));
    context.coordinator.observe(file, 'editor');
    await flush();
    resolve({ type: 'success', payload: { tags: ['home'] } });
    await expect(pending).resolves.toMatchObject({ type: 'failure', code: 'stale' });
    expect(context.writer.merge).not.toHaveBeenCalled();
    expect(context.logger.record).toHaveBeenCalledWith('stale');
  });

  it.each([
    ['rename', (coordinator: AutoTagCoordinator) => coordinator.rename({ ...file, path: 'renamed.md' }, file.path)],
    ['delete', (coordinator: AutoTagCoordinator) => coordinator.delete(file.path)],
  ] as const)('%s while automatic work is in flight prevents the obsolete write', async (_name, invalidate) => {
    let resolve!: (result: ProviderResult) => void;
    const context = setup(() => new Promise((done) => { resolve = done; }));
    context.coordinator.observe(file, 'editor');
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    await vi.waitFor(() => expect(context.provider.generate).toHaveBeenCalledTimes(1));
    invalidate(context.coordinator);
    resolve({ type: 'success', payload: { tags: ['home'] } });
    await flush();
    expect(context.writer.merge).not.toHaveBeenCalled();
    expect(context.logger.record).toHaveBeenCalledWith('stale');
  });

  it('a fresh coordinator has no persisted attempt state', async () => {
    const first = setup();
    first.coordinator.observe(file, 'editor'); await flush(); await vi.advanceTimersByTimeAsync(3_000); await flush();
    first.coordinator.dispose();
    const second = setup();
    second.coordinator.observe(file, 'editor'); await flush(); await vi.advanceTimersByTimeAsync(3_000); await flush();
    expect(first.provider.generate).toHaveBeenCalledOnce();
    expect(second.provider.generate).toHaveBeenCalledOnce();
  });
});
