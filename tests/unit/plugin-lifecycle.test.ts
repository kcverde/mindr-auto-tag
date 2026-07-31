import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Notice, TFile, setRequestHandler } from '../fakes/obsidian';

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
    workspace: { ...workspaceEvents, getActiveFile: (): TFile | null => null, getActiveViewOfType: vi.fn((): unknown => null) },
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

describe('plugin lifecycle composition', () => {
  beforeEach(() => {
    Notice.messages = [];
    vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    setRequestHandler(async () => ({ status: 500, text: '' }));
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('registers exactly one command, one settings tab, and lifecycle-owned event routes', async () => {
    const { default: MindrAutoTagPlugin } = await import('../../src/main');
    const app = fakeApp();
    const plugin = new MindrAutoTagPlugin(app as never, {} as never) as unknown as TestPlugin;
    await plugin.onload();
    expect(plugin.commands).toHaveLength(1);
    expect(plugin.commands[0]).toMatchObject({ id: 'tag-current-note', name: 'Tag current note' });
    expect(plugin.settingTabs).toHaveLength(1);
    expect(plugin.events).toHaveLength(5);
    expect(plugin.data).toBeUndefined();
    expect(() => plugin.onunload()).not.toThrow();
    expect(Notice.messages).toEqual([]);
  });

  it('startup metadata indexing cannot read or schedule an untouched existing note', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', global);
    const { default: MindrAutoTagPlugin } = await import('../../src/main');
    const app = fakeApp();
    const plugin = new MindrAutoTagPlugin(app as never, {} as never) as unknown as TestPlugin;
    await plugin.onload();
    const file = new TFile('existing.md');
    app.metadataCache.listeners.changed?.[0]?.(file, 'x'.repeat(50), { tags: [] });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(app.vault.read).not.toHaveBeenCalled();
    expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
    plugin.onunload();
  });

  it('routes an observed stale note through matching metadata, debounce, request, and command lifecycle', async () => {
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
    setRequestHandler(async () => ({ status: 200, text: completed(['home', 'insurance']) }));
    app.workspace.getActiveViewOfType.mockReturnValue({ file, editor: { getValue: () => raw } });
    const plugin = new MindrAutoTagPlugin(app as never, {} as never) as unknown as TestPlugin;
    plugin.data = { apiKey: 'test-key', automaticTagging: true, starterTags: ['home'], excludedFolders: [] };
    await plugin.onload();
    app.workspace.listeners['editor-change']?.[0]?.({}, { file });
    await flush();
    app.metadataCache.listeners.changed?.[0]?.(file, raw, cache);
    await flush();
    await vi.advanceTimersByTimeAsync(2_999);
    expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(app.fileManager.processFrontMatter).toHaveBeenCalledTimes(1));
    expect(Notice.messages).toEqual(['Added tags: home, insurance']);

    Notice.messages = [];
    const command = plugin.commands[0];
    expect(command).toBeDefined();
    command?.checkCallback(false);
    await vi.waitFor(() => expect(app.fileManager.processFrontMatter).toHaveBeenCalledTimes(2));
    expect(Notice.messages).toEqual(['Added tags: home, insurance']);
    app.workspace.getActiveViewOfType.mockReturnValue(null);
    plugin.onunload();
  });

  it('rejects provider A when vault B arrives before its deferred observation can settle', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', global);
    const { default: MindrAutoTagPlugin } = await import('../../src/main');
    const app = fakeApp();
    const file = new TFile('external.md');
    const activeA = 'Active editor A content '.repeat(3);
    const diskB = 'External vault B content '.repeat(3);
    const cache = { tags: [] as Array<{ tag: string }>, allTags: [] as string[] };
    app.vault.getAbstractFileByPath.mockImplementation((path) => path === file.path ? file : null);
    app.vault.getMarkdownFiles.mockReturnValue([file]);
    app.metadataCache.getFileCache.mockReturnValue(cache);
    app.workspace.getActiveViewOfType.mockReturnValue({ file, editor: { getValue: () => activeA } });
    let resolveObservation!: (value: string) => void;
    let vaultReads = 0;
    app.vault.read.mockImplementation(() => {
      vaultReads += 1;
      if (vaultReads === 1) return new Promise((resolve) => { resolveObservation = resolve; });
      return Promise.resolve(diskB);
    });
    let resolveRequest!: (value: { status: number; text: string }) => void;
    setRequestHandler(() => new Promise((resolve) => { resolveRequest = resolve; }));
    const plugin = new MindrAutoTagPlugin(app as never, {} as never) as unknown as TestPlugin;
    plugin.data = { apiKey: 'test-key', automaticTagging: true, starterTags: ['home'], excludedFolders: [] };
    await plugin.onload();

    app.workspace.listeners['editor-change']?.[0]?.({}, { file });
    await flush();
    app.metadataCache.listeners.changed?.[0]?.(file, activeA, cache);
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    await vi.waitFor(() => expect(resolveRequest).toBeTypeOf('function'));

    app.vault.listeners.modify?.[0]?.(file);
    await vi.waitFor(() => expect(vaultReads).toBe(1));
    resolveRequest({ status: 200, text: completed(['obsolete']) });
    await vi.waitFor(() => expect(vaultReads).toBe(2));
    expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
    expect(Notice.messages).toEqual([]);

    resolveObservation(diskB);
    await flush();
    expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
    plugin.onunload();
  });

  it.each(['rename', 'delete'] as const)('a folder %s cancels descendant work and old-path recreation can request once', async (eventName) => {
    vi.useFakeTimers();
    vi.stubGlobal('window', global);
    const { default: MindrAutoTagPlugin } = await import('../../src/main');
    const app = fakeApp();
    const file = new TFile('Folder/a.md');
    const raw = 'Home insurance policy details '.repeat(3);
    const cache = { tags: [] as Array<{ tag: string }>, allTags: [] as string[] };
    app.vault.getAbstractFileByPath.mockImplementation((path) => path === file.path ? file : null);
    app.vault.getMarkdownFiles.mockReturnValue([file]);
    app.vault.read.mockResolvedValue(raw);
    app.metadataCache.getFileCache.mockReturnValue(cache);
    app.fileManager.processFrontMatter.mockImplementation(async (_file: unknown, callback: (frontmatter: Record<string, unknown>) => void) => callback({}));
    let resolveFirst!: (value: { status: number; text: string }) => void;
    let requests = 0;
    setRequestHandler(() => {
      requests += 1;
      if (requests === 1) return new Promise((resolve) => { resolveFirst = resolve; });
      return Promise.resolve({ status: 200, text: completed(['home']) });
    });
    const plugin = new MindrAutoTagPlugin(app as never, {} as never) as unknown as TestPlugin;
    plugin.data = { apiKey: 'test-key', automaticTagging: true, starterTags: ['home'], excludedFolders: [] };
    await plugin.onload();

    app.workspace.listeners['editor-change']?.[0]?.({}, { file });
    await flush();
    app.metadataCache.listeners.changed?.[0]?.(file, raw, cache);
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    await vi.waitFor(() => expect(requests).toBe(1));

    if (eventName === 'rename') app.vault.listeners.rename?.[0]?.({ path: 'Renamed' }, 'Folder');
    else app.vault.listeners.delete?.[0]?.({ path: 'Folder' });
    resolveFirst({ status: 200, text: completed(['obsolete']) });
    await flush();
    expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();

    app.workspace.listeners['editor-change']?.[0]?.({}, { file });
    await flush();
    app.metadataCache.listeners.changed?.[0]?.(file, raw, cache);
    await flush();
    await vi.advanceTimersByTimeAsync(3_000);
    await vi.waitFor(() => expect(requests).toBe(2));
    await vi.waitFor(() => expect(app.fileManager.processFrontMatter).toHaveBeenCalledTimes(1));
    plugin.onunload();
  });

  it('exposes the command only for an active Markdown view, never a previous file behind another view', async () => {
    const { default: MindrAutoTagPlugin } = await import('../../src/main');
    const app = fakeApp();
    app.workspace.getActiveFile = () => new TFile('previous.md');
    const plugin = new MindrAutoTagPlugin(app as never, {} as never) as unknown as TestPlugin;
    await plugin.onload();
    const command = plugin.commands[0];
    expect(command).toBeDefined();
    if (command === undefined) return;
    const check = command.checkCallback;
    app.workspace.getActiveViewOfType.mockReturnValue(null);
    expect(check(true)).toBe(false);
    app.workspace.getActiveViewOfType.mockReturnValue({ file: new TFile('a.txt'), editor: { getValue: () => '' } });
    expect(check(true)).toBe(false);
    app.workspace.getActiveViewOfType.mockReturnValue({ file: new TFile('source.md'), editor: { getValue: () => '' } });
    expect(check(true)).toBe(true);
    app.workspace.getActiveViewOfType.mockReturnValue({ file: new TFile('reading.md') });
    expect(check(true)).toBe(true);
    expect(Notice.messages).toEqual([]);
    plugin.onunload();
  });
});
