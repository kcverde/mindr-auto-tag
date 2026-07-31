import { describe, expect, it, vi } from 'vitest';
import { TagCurrentNote } from '../../../src/application/tag-current-note';

const file = { path: 'a.md', basename: 'a', extension: 'md' };

describe('TagCurrentNote', () => {
  it('supersedes automatic work, runs the shared manual pipeline, and reports its outcome', async () => {
    const outcome = { type: 'no-op' as const, mode: 'manual' as const };
    const pipeline = { tag: vi.fn(async () => outcome) };
    const feedback = { show: vi.fn() };
    const automatic = { manualStarted: vi.fn(async () => 7), manualFinished: vi.fn() };
    const command = new TagCurrentNote(pipeline as never, feedback, automatic);
    await expect(command.run(file)).resolves.toEqual(outcome);
    expect(automatic.manualStarted).toHaveBeenCalledWith(file);
    expect(automatic.manualFinished).toHaveBeenCalledWith(file, 7);
    expect(pipeline.tag).toHaveBeenCalledWith({ file, mode: 'manual' });
    expect(feedback.show).toHaveBeenCalledWith(outcome);
  });

  it('does not let an older invocation start after a newer manual owner wins', async () => {
    let releaseOlder!: (token: number | undefined) => void;
    const manualStarted = vi.fn()
      .mockImplementationOnce(() => new Promise<number | undefined>((resolve) => { releaseOlder = resolve; }))
      .mockResolvedValueOnce(2);
    const automatic = { manualStarted, manualFinished: vi.fn() };
    const outcome = { type: 'no-op' as const, mode: 'manual' as const };
    const pipeline = { tag: vi.fn(async () => outcome) };
    const feedback = { show: vi.fn() };
    const command = new TagCurrentNote(pipeline as never, feedback, automatic);
    const older = command.run(file);
    const newer = command.run(file);
    await expect(newer).resolves.toEqual(outcome);
    releaseOlder(undefined);
    await expect(older).resolves.toEqual({ type: 'failure', code: 'stale', mode: 'manual' });
    expect(pipeline.tag).toHaveBeenCalledTimes(1);
    expect(automatic.manualFinished).toHaveBeenCalledWith(file, 2);
  });
});
