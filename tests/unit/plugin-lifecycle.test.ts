import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Notice, Setting, TFile, setRequestHandler } from '../fakes/obsidian';

interface RegisteredCommand {
  readonly id: string;
  readonly name: string;
  readonly checkCallback: (checking: boolean) => boolean;
}
interface TestPlugin {
  readonly commands: RegisteredCommand[];
  readonly settingTabs: unknown[];
  readonly events: unknown[];
  data: unknown;
  onload(): Promise<void>;
  onunload(): void;
}

function eventSource() {
  const listeners: Record<string, Array<(...args: unknown[]) => void>> = {};
  return {
    listeners,
    on: vi.fn((name: string, callback: (...args: unknown[]) => void) => {
      (listeners[name] ??= []).push(callback);
      return { name, callback };
    }),
  };
}

function completed(tags: readonly string[]): string {
  return JSON.stringify({
    status: 'completed',
    error: null,
    incomplete_details: null,
    output: [{ type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: JSON.stringify({ tags }) }] }],
  });
}

async function flush(): Promise<void> {
  for (let index = 0; index < 10; index += 1) await Promise.resolve();
}

function fakeApp() {
  const workspaceEvents = eventSource();
  const vaultEvents = eventSource();
  const metadataEvents = eventSource();
  return {
    workspace: { ...workspaceEvents, getActiveViewOfType: vi.fn((): unknown => null) },
    vault: {
      ...vaultEvents,
      configDir: '.mindr-config',
      getAbstractFileByPath: vi.fn((_path: string): TFile | null => null),
      getMarkdownFiles: vi.fn((): TFile[] => []),
      read: vi.fn(async (_file: TFile): Promise<string> => ''),
    },
    metadataCache: { ...metadataEvents, getFileCache: vi.fn((_file: TFile): unknown => null) },
    fileManager: { processFrontMatter: vi.fn() },
  };
}

describe('plugin composition', () => {
  beforeEach(() => {
    Notice.messages = [];
    Setting.instances = [];
    vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    setRequestHandler(async () => ({ status: 500, text: '' }));
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('registers one command, one settings tab, lifecycle events, and no startup work', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', global);
    const { default: MindrAutoTagPlugin } = await import('../../src/main');
    const app = fakeApp();
    const plugin = new MindrAutoTagPlugin(app as never, {} as never) as unknown as TestPlugin;
    await plugin.onload();
    expect(plugin.commands).toHaveLength(1);
    expect(plugin.commands[0]).toMatchObject({ id: 'tag-current-note', name: 'Tag current note' });
    expect(plugin.settingTabs).toHaveLength(1);
    (plugin.settingTabs[0] as { display(): void }).display();
    expect(Setting.instances.map((setting) => setting.name)).toEqual([
      'API key',
      'Automatic tagging',
      'Maximum tags',
      'Starter tags',
      'Blocked tags',
      'Additional instructions',
      'Excluded folders',
    ]);
    expect(plugin.events).toHaveLength(5);

    const maximum = Setting.instances.find((setting) => setting.name === 'Maximum tags');
    const maximumInput = maximum?.component as unknown as { attrs: Record<string, string>; trigger(value: string): void | Promise<void> };
    expect(maximumInput.attrs).toMatchObject({ type: 'number', min: '1', max: '5', step: '1' });
    await maximumInput.trigger('2.5');
    expect((plugin.data as { maximumTags: number }).maximumTags).toBe(3);

    let finishSave: (() => void) | undefined;
    const saveData = vi.spyOn(plugin as unknown as { saveData(data: unknown): Promise<void> }, 'saveData').mockImplementation(() => new Promise((resolve) => { finishSave = resolve; }));
    const coordinator = (plugin as unknown as { coordinator: { settingsChanged(): void } }).coordinator;
    const settingsChanged = vi.spyOn(coordinator, 'settingsChanged');
    const instructions = Setting.instances.find((setting) => setting.name === 'Additional instructions');
    const pendingSave = (instructions?.component as unknown as { trigger(value: string): void | Promise<void> }).trigger('Prefer project tags.');
    expect(settingsChanged).toHaveBeenCalledOnce();
    await flush();
    expect(finishSave).toBeTypeOf('function');
    finishSave?.();
    await pendingSave;

    saveData.mockRejectedValueOnce(new Error('save failed'));
    const rejectedSave = (instructions?.component as unknown as { trigger(value: string): void | Promise<void> }).trigger('Prefer topic tags.');
    expect(settingsChanged).toHaveBeenCalledTimes(2);
    await expect(rejectedSave).rejects.toThrow('save failed');

    app.metadataCache.listeners.changed?.[0]?.(new TFile('existing.md'), 'x'.repeat(50), { tags: [] });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(app.vault.read).not.toHaveBeenCalled();
    expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
    expect(Notice.messages).toEqual([]);
    plugin.onunload();
  });

  it('runs one automatic flow and the manual command end to end', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', global);
    const { default: MindrAutoTagPlugin } = await import('../../src/main');
    const app = fakeApp();
    const file = new TFile('eligible.md');
    const raw = 'Home insurance policy details '.repeat(3);
    const cache = { tags: [] as Array<{ tag: string }>, allTags: [] as string[] };
    app.vault.getAbstractFileByPath.mockImplementation((path) => path === file.path ? file : null);
    app.vault.getMarkdownFiles.mockReturnValue([file]);
    app.vault.read.mockResolvedValue(raw);
    app.metadataCache.getFileCache.mockReturnValue(cache);
    app.fileManager.processFrontMatter.mockImplementation(async (_file: unknown, callback: (frontmatter: Record<string, unknown>) => void) => callback({}));
    app.workspace.getActiveViewOfType.mockReturnValue({ file, editor: { getValue: () => raw } });
    setRequestHandler(async () => ({ status: 200, text: completed(['home', 'insurance']) }));

    const plugin = new MindrAutoTagPlugin(app as never, {} as never) as unknown as TestPlugin;
    plugin.data = { apiKey: 'test-key', automaticTagging: true, starterTags: ['home'], excludedFolders: [] };
    await plugin.onload();
    app.workspace.listeners['editor-change']?.[0]?.({}, { file });
    await flush();
    app.metadataCache.listeners.changed?.[0]?.(file, raw, cache);
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    await vi.waitFor(() => expect(app.fileManager.processFrontMatter).toHaveBeenCalledTimes(1));
    expect(Notice.messages).toEqual(['Added tags: home, insurance']);

    plugin.commands[0]?.checkCallback(false);
    await vi.waitFor(() => expect(app.fileManager.processFrontMatter).toHaveBeenCalledTimes(2));
    plugin.onunload();
  });
});
