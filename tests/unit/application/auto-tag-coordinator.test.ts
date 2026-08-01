import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoTagCoordinator } from '../../../src/application/auto-tag-coordinator';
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
    logger,
    settingsValue,
    set: (snapshot: NoteSnapshot) => { current = snapshot; vaultCurrent = snapshot; },
    setAuthoritative: (snapshot: NoteSnapshot) => { current = snapshot; },
    setVault: (snapshot: NoteSnapshot) => { vaultCurrent = snapshot; },
  };
}

describe('automatic coordinator', () => {
  beforeEach(() => { vi.stubGlobal('window', global); vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('does no startup work, coalesces events, honors 3 seconds, and never retries an unchanged body', async () => {
    const context = setup(async () => ({ type: 'failure', code: 'network-failure' }));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(context.provider.generate).not.toHaveBeenCalled();

    context.coordinator.observe(file, 'editor');
    context.coordinator.observe(file, 'vault');
    await flush();
    await vi.advanceTimersByTimeAsync(2_999);
    expect(context.provider.generate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(context.provider.generate).toHaveBeenCalledTimes(1);

    context.set(snap(undefined, 'frontmatter-only'));
    context.coordinator.observe(file, 'vault');
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(context.provider.generate).toHaveBeenCalledTimes(1);
  });

  it('uses external Vault content to invalidate an older in-flight response', async () => {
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
    resolve({ type: 'success', payload: { tags: ['old'] } });
    await flush();
    expect(context.writer.merge).not.toHaveBeenCalled();
  });

  it('does not retry an own write but still observes an immediate user edit', async () => {
    const context = setup();
    context.coordinator.observe(file, 'editor');
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    await flush();
    context.set({ ...snap(undefined, 'own-write'), assignedTags: ['home'] });
    context.coordinator.observe(file, 'vault');
    await flush();
    context.set(snap('y'.repeat(50), 'user-edit'));
    context.coordinator.observe(file, 'editor');
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    await flush();
    expect(context.provider.generate).toHaveBeenCalledTimes(2);
  });

  it('supersedes in-flight automatic work when provider-bound settings change', async () => {
    let resolve!: (result: ProviderResult) => void;
    const context = setup(() => new Promise((done) => { resolve = done; }));
    context.settingsValue.additionalInstructions = 'Prefer project tags.';
    context.settingsValue.blockedTags = ['old'];
    context.settingsValue.maximumTags = 1;
    context.coordinator.observe(file, 'editor');
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    await vi.waitFor(() => expect(context.provider.generate).toHaveBeenCalledWith(
      expect.objectContaining({ additionalInstructions: 'Prefer project tags.', blockedTags: ['old'], maximumTags: 1 }),
      'key',
    ));

    context.settingsValue.additionalInstructions = 'Prefer topic tags.';
    context.settingsValue.blockedTags = ['new'];
    context.settingsValue.maximumTags = 5;
    context.coordinator.settingsChanged();
    resolve({ type: 'success', payload: { tags: ['old'] } });
    await flush();
    expect(context.writer.merge).not.toHaveBeenCalled();
  });

  it('supersedes automatic and manual work that is still waiting on a read', async () => {
    const observation = setup();
    let resolveObservation!: (read: ReadResult) => void;
    observation.notes.read.mockImplementationOnce(() => new Promise((resolve) => { resolveObservation = resolve; }));
    observation.coordinator.observe(file, 'editor');
    observation.coordinator.settingsChanged();
    resolveObservation({ type: 'ok', snapshot: snap() });
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(observation.provider.generate).not.toHaveBeenCalled();

    const dispatch = setup();
    dispatch.coordinator.observe(file, 'editor');
    await flush();
    let resolveDispatch!: (read: ReadResult) => void;
    dispatch.notes.read.mockImplementationOnce(() => new Promise((resolve) => { resolveDispatch = resolve; }));
    await vi.advanceTimersByTimeAsync(3_000);
    dispatch.coordinator.settingsChanged();
    resolveDispatch({ type: 'ok', snapshot: snap() });
    await flush();
    expect(dispatch.provider.generate).not.toHaveBeenCalled();

    const manual = setup();
    let resolveManual!: (read: ReadResult) => void;
    manual.notes.read.mockImplementationOnce(() => new Promise((resolve) => { resolveManual = resolve; }));
    const pendingManual = manual.coordinator.manualStarted(file);
    manual.coordinator.settingsChanged();
    resolveManual({ type: 'ok', snapshot: snap() });
    await expect(pendingManual).resolves.toBeUndefined();
    expect(manual.provider.generate).not.toHaveBeenCalled();
  });

  it('cancels pending work for manual start, settings changes, rename, delete, and unload', async () => {
    const context = setup();
    context.coordinator.observe(file, 'editor');
    await flush();
    await context.coordinator.manualStarted(file);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(context.provider.generate).not.toHaveBeenCalled();
    context.coordinator.settingsChanged();
    context.coordinator.rename({ ...file, path: 'b.md' }, file.path);
    context.coordinator.delete('b.md');
    context.coordinator.dispose();
    expect(context.provider.dispose).toHaveBeenCalledOnce();
  });
});
