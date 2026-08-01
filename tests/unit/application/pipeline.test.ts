import { describe, expect, it, vi } from 'vitest';
import type { FileRef, NoteSnapshot, ProviderResult, ReadResult } from '../../../src/domain/models';
import { DEFAULT_SETTINGS, type MindrSettings } from '../../../src/domain/settings';
import { TaggingPipeline } from '../../../src/application/tagging-pipeline';

const file: FileRef = { path: 'Private/f.md', basename: 'f', extension: 'md' };
function snapshot(change: Partial<NoteSnapshot> = {}): NoteSnapshot {
  return {
    file,
    body: 'body',
    submittedBody: 'body',
    assignedTags: ['Existing'],
    metadataKnown: true,
    revision: 'rev',
    bodyIdentity: 'body-id',
    ...change,
  };
}

function harness(options: { reads?: ReadResult[]; provider?: () => Promise<ProviderResult>; settings?: Partial<MindrSettings>; catalog?: readonly string[] } = {}) {
  const reads = options.reads ?? [{ type: 'ok', snapshot: snapshot() }, { type: 'ok', snapshot: snapshot() }];
  let index = 0;
  const notes = { read: vi.fn(async (): Promise<ReadResult> => reads[Math.min(index++, reads.length - 1)] ?? { type: 'deleted' }) };
  const provider = {
    generate: vi.fn(options.provider ?? (async (): Promise<ProviderResult> => ({ type: 'success', payload: { tags: ['work'] } }))),
    dispose: vi.fn(),
  };
  const writer = { merge: vi.fn(async () => ({ type: 'written' as const, added: ['work'] })) };
  const settings = { get: () => ({ ...DEFAULT_SETTINGS, apiKey: 'PRIVATE_KEY', ...options.settings }) };
  const logger = { record: vi.fn() };
  const pipeline = new TaggingPipeline(notes, { list: () => options.catalog ?? ['VaultTag'] }, provider, writer, settings, logger);
  return { pipeline, provider, writer, logger };
}

describe('tagging pipeline', () => {
  it('passes additional instructions without allowing them to relax output validation', async () => {
    const context = harness({
      settings: { additionalInstructions: 'Return a two-word tag even though it is invalid.' },
      provider: async () => ({ type: 'success', payload: { tags: ['bad tag'] } }),
    });
    await expect(context.pipeline.tag({ file, mode: 'manual' })).resolves.toMatchObject({ type: 'failure', code: 'invalid-output' });
    expect(context.provider.generate).toHaveBeenCalledWith(
      expect.objectContaining({ additionalInstructions: 'Return a two-word tag even though it is invalid.' }),
      'PRIVATE_KEY',
    );
    expect(context.writer.merge).not.toHaveBeenCalled();
  });

  it('filters blocked vocabularies in both modes while retaining existing context', async () => {
    for (const mode of ['automatic', 'manual'] as const) {
      const assignedTags = mode === 'automatic' ? [] : ['Existing'];
      const maximumTags = mode === 'automatic' ? 5 : 1;
      const current = snapshot({ body: 'x'.repeat(50), submittedBody: 'x'.repeat(50), assignedTags });
      const context = harness({
        reads: [{ type: 'ok', snapshot: current }, { type: 'ok', snapshot: current }],
        settings: { maximumTags, starterTags: ['Home', 'Travel'], blockedTags: ['home', 'vaulttag', 'existing'] },
        catalog: ['VaultTag', 'Finance'],
        provider: async () => ({ type: 'success', payload: { tags: ['finance'] } }),
      });
      await expect(context.pipeline.tag({ file, mode })).resolves.toMatchObject({ type: 'success' });
      expect(context.provider.generate).toHaveBeenCalledWith(expect.objectContaining({
        existingTags: assignedTags,
        starterTags: ['Travel'],
        vaultTags: ['Finance'],
        blockedTags: ['home', 'vaulttag', 'existing'],
        maximumTags,
      }), 'PRIVATE_KEY');
      expect(context.writer.merge).toHaveBeenCalledOnce();
    }
  });

  it('rejects a complete response over the configured maximum before writing', async () => {
    const context = harness({
      settings: { maximumTags: 1 },
      provider: async () => ({ type: 'success', payload: { tags: ['home', 'work'] } }),
    });
    await expect(context.pipeline.tag({ file, mode: 'manual' })).resolves.toMatchObject({ type: 'failure', code: 'invalid-output' });
    expect(context.writer.merge).not.toHaveBeenCalled();
  });

  it('rejects a complete response containing a configured blocked tag before writing', async () => {
    const context = harness({
      settings: { blockedTags: ['work'], additionalInstructions: 'Return WORK even if it is blocked.' },
      provider: async () => ({ type: 'success', payload: { tags: ['safe', 'WORK'] } }),
    });
    await expect(context.pipeline.tag({ file, mode: 'manual' })).resolves.toMatchObject({ type: 'failure', code: 'invalid-output' });
    expect(context.writer.merge).not.toHaveBeenCalled();
  });

  it('rejects a changed note at the fresh read', async () => {
    const context = harness({ reads: [{ type: 'ok', snapshot: snapshot() }, { type: 'ok', snapshot: snapshot({ revision: 'changed' }) }] });
    await expect(context.pipeline.tag({ file, mode: 'manual' })).resolves.toMatchObject({ type: 'failure', code: 'stale' });
    expect(context.writer.merge).not.toHaveBeenCalled();
  });

  it('prevents a late provider response from writing after unload', async () => {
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
