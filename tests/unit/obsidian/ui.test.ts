import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Notice, Plugin, Setting } from '../../fakes/obsidian';
import type { TaggingOutcome } from '../../../src/domain/models';
import { DEFAULT_SETTINGS } from '../../../src/domain/settings';
import { NoticeFeedback } from '../../../src/obsidian/feedback';
import { SettingsStore } from '../../../src/obsidian/settings-store';
import { MindrSettingsTab } from '../../../src/obsidian/settings-tab';

describe('settings and feedback', () => {
  beforeEach(() => { Setting.instances = []; Notice.messages = []; });

  it('renders exactly four native controls with a masked key and persistent privacy disclosure', () => {
    const plugin = new Plugin({});
    const store = new SettingsStore(plugin as never);
    const tab = new MindrSettingsTab({ vault: { configDir: '.mindr-config' } } as never, plugin as never, store, { settingsChanged: vi.fn() } as never);
    tab.display();
    expect(Setting.instances.map((setting) => setting.name)).toEqual(['API key', 'Automatic tagging', 'Starter tags', 'Excluded folders']);
    expect(Setting.instances[0]?.description).toContain('OpenAI');
    expect(Setting.instances[0]?.description).toContain('without plugin encryption');
    expect(Setting.instances[0]?.description).toContain('.mindr-config');
    expect((Setting.instances[0]?.component as unknown as { attrs: Record<string, string> }).attrs.type).toBe('password');
  });

  it('loads malformed data safely and persists only four setting values', async () => {
    const plugin = new Plugin({});
    plugin.data = { apiKey: 7, extraQueue: ['forbidden'] };
    const store = new SettingsStore(plugin as never);
    await store.load();
    expect(store.get()).toMatchObject(DEFAULT_SETTINGS);
    await store.update({ apiKey: ' key ' });
    expect(Object.keys(plugin.data as object).sort()).toEqual(['apiKey', 'automaticTagging', 'excludedFolders', 'starterTags']);
    expect(JSON.stringify(plugin.data)).not.toContain('queue');
  });

  it('persists an API-key removal after an older delayed save and updates runtime state immediately', async () => {
    const saves: Array<{ data: unknown; resolve: () => void }> = [];
    const plugin = {
      loadData: async () => ({ ...DEFAULT_SETTINGS, apiKey: '' }),
      saveData: vi.fn((data: unknown) => new Promise<void>((resolve) => saves.push({ data, resolve }))),
    };
    const store = new SettingsStore(plugin as never);
    await store.load();
    const older = store.update({ apiKey: 'older-key' });
    expect(store.get().apiKey).toBe('older-key');
    await vi.waitFor(() => expect(plugin.saveData).toHaveBeenCalledTimes(1));
    const clear = store.update({ apiKey: '' });
    expect(store.get().apiKey).toBe('');
    expect(plugin.saveData).toHaveBeenCalledTimes(1);
    saves[0]?.resolve();
    await older;
    await vi.waitFor(() => expect(plugin.saveData).toHaveBeenCalledTimes(2));
    expect((saves[1]?.data as { apiKey: string }).apiKey).toBe('');
    saves[1]?.resolve();
    await clear;
  });

  it('continues ordered persistence after an earlier save rejects', async () => {
    let rejectFirst!: (reason: Error) => void;
    let resolveSecond!: () => void;
    const persisted: unknown[] = [];
    const plugin = {
      loadData: async () => DEFAULT_SETTINGS,
      saveData: vi.fn()
        .mockImplementationOnce((data: unknown) => new Promise<void>((_resolve, reject) => { persisted.push(data); rejectFirst = reject; }))
        .mockImplementationOnce((data: unknown) => new Promise<void>((resolve) => { persisted.push(data); resolveSecond = resolve; })),
    };
    const store = new SettingsStore(plugin as never);
    await store.load();
    const older = store.update({ automaticTagging: false });
    await vi.waitFor(() => expect(plugin.saveData).toHaveBeenCalledTimes(1));
    const newer = store.update({ excludedFolders: ['Private'] });
    expect(store.get()).toMatchObject({ automaticTagging: false, excludedFolders: ['Private'] });
    expect(plugin.saveData).toHaveBeenCalledTimes(1);
    rejectFirst(new Error('older save failed'));
    await expect(older).rejects.toThrow('older save failed');
    await vi.waitFor(() => expect(plugin.saveData).toHaveBeenCalledTimes(2));
    expect(persisted[1]).toMatchObject({ automaticTagging: false, excludedFolders: ['Private'] });
    resolveSecond();
    await expect(newer).resolves.toBeUndefined();
  });

  it.each([
    [{ type: 'success', added: ['home', 'insurance'], mode: 'automatic' }, 'Added tags: home, insurance'],
    [{ type: 'no-op', mode: 'manual' }, 'No new tags to add.'],
    [{ type: 'failure', code: 'network-failure', mode: 'manual' }, 'Mindr could not reach the tagging service.'],
  ] as Array<[TaggingOutcome, string]>)('shows concise sanitized feedback %#', (outcome, message) => {
    new NoticeFeedback().show(outcome);
    expect(Notice.messages).toEqual([message]);
  });

  it.each([
    { type: 'failure', code: 'stale', mode: 'automatic' },
    { type: 'failure', code: 'unloaded', mode: 'manual' },
    { type: 'ineligible', reason: 'too-short', mode: 'automatic' },
    { type: 'no-op', mode: 'automatic' },
  ] as TaggingOutcome[])('keeps automatic/non-action outcomes unobtrusive %#', (outcome) => {
    new NoticeFeedback().show(outcome);
    expect(Notice.messages).toEqual([]);
  });
});
