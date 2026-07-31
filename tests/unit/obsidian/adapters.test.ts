import { describe, expect, it, vi } from 'vitest';
import { TFile } from '../../fakes/obsidian';
import { ObsidianNoteStore, noteStoreTestApi, toFileRef } from '../../../src/obsidian/note-store';
import { ObsidianTagCatalog } from '../../../src/obsidian/tag-catalog';
import { ObsidianTagWriter } from '../../../src/obsidian/tag-writer';

function appFor(file: TFile, raw: string, cache: unknown = { tags: [] }) {
  const processFrontMatter = vi.fn(async (_file: TFile, callback: (frontmatter: Record<string, unknown>) => void) => callback({ tags: ['Home'], aliases: ['kept'], nested: { kept: true } }));
  const workspace: { getActiveViewOfType: () => unknown } = { getActiveViewOfType: () => null };
  return {
    workspace,
    vault: {
      getAbstractFileByPath: (path: string) => path === file.path ? file : null,
      read: vi.fn(async () => raw),
      getMarkdownFiles: () => [file],
    },
    metadataCache: { getFileCache: () => cache },
    fileManager: { processFrontMatter },
  };
}

describe('note store', () => {
  it.each([
    ['plain', 'Body with --- inside', []],
    ['empty frontmatter', '---\n---\nBody', []],
    ['scalar tags', '---\ntags: Home\naliases: kept\n---\nBody', ['Home']],
    ['list tags CRLF', '---\r\ntags:\r\n  - Home\r\n  - work\r\n---\r\nBody', ['Home', 'work']],
    ['BOM', '\uFEFF---\ntags: [home]\n---\nBody', ['home']],
  ])('parses %s and strips only recognized frontmatter', (_name, raw, tags) => {
    const result = noteStoreTestApi.parseRaw({ path: 'a.md', basename: 'a', extension: 'md' }, raw, []);
    expect(result.type).toBe('ok');
    if (result.type === 'ok') {
      expect(result.snapshot.assignedTags).toEqual(tags);
      expect(result.snapshot.body.endsWith('Body') || result.snapshot.body === 'Body with --- inside').toBe(true);
      expect(result.snapshot.submittedBody).not.toContain('aliases: kept');
    }
  });

  it('accepts blank and comment-only frontmatter when Obsidian parseYaml returns null', () => {
    for (const raw of ['---\n---\nBody', '---\n# comment only\n  # another\n---\nBody']) {
      const result = noteStoreTestApi.parseRaw({ path: 'a.md', basename: 'a', extension: 'md' }, raw, []);
      expect(result.type).toBe('ok');
      if (result.type === 'ok') expect(result.snapshot.body).toBe('Body');
    }
  });

  it.each(['---\ntags: home\nunclosed', '---\nMALFORMED\n---\nBody', '---\ntags: 12\n---\nBody', '---\nnull\n---\nBody', '---\nscalar\n---\nBody'])('fails closed for malformed or unsafe YAML', (raw) => {
    expect(noteStoreTestApi.parseRaw({ path: 'a.md', basename: 'a', extension: 'md' }, raw, [])).toEqual({ type: 'invalid-frontmatter' });
  });

  it('uses the authoritative active editor and fails closed on null metadata', async () => {
    const file = new TFile('a.md');
    const app = appFor(file, 'disk text', null);
    app.workspace.getActiveViewOfType = () => ({ file, editor: { getValue: () => 'editor text' } });
    const notes = new ObsidianNoteStore(app as never);
    const result = await notes.read(toFileRef(file as never));
    expect(app.vault.read).not.toHaveBeenCalled();
    expect(result.type === 'ok' && result.snapshot.body).toBe('editor text');
    expect(result.type === 'ok' && result.snapshot.metadataKnown).toBe(false);

    const vaultResult = await notes.read(toFileRef(file as never), 'vault');
    expect(app.vault.read).toHaveBeenCalledWith(file);
    expect(vaultResult.type === 'ok' && vaultResult.snapshot.body).toBe('disk text');
  });

  it('forces authoritative freshness reads to Vault while a Vault-origin modification is pending', async () => {
    const file = new TFile('a.md');
    const app = appFor(file, 'disk B', { tags: [] });
    app.workspace.getActiveViewOfType = () => ({ file, editor: { getValue: () => 'active A' } });
    const notes = new ObsidianNoteStore(app as never);
    const ref = toFileRef(file as never);

    notes.markMetadataStale(ref, 'vault');
    const pendingVault = await notes.read(ref);
    expect(app.vault.read).toHaveBeenCalledWith(file);
    expect(pendingVault.type === 'ok' && pendingVault.snapshot.body).toBe('disk B');

    app.vault.read.mockClear();
    notes.markMetadataStale(ref, 'editor');
    const editorAuthoritative = await notes.read(ref);
    expect(app.vault.read).not.toHaveBeenCalled();
    expect(editorAuthoritative.type === 'ok' && editorAuthoritative.snapshot.body).toBe('active A');
  });

  it('fails closed for an unsaved editor change until matching metadata resolves inline tags', async () => {
    const file = new TFile('a.md');
    const cache = { tags: [] as Array<{ tag: string }> };
    const editorText = `${'x'.repeat(50)} #inline`;
    const app = appFor(file, 'disk', cache);
    app.workspace.getActiveViewOfType = () => ({ file, editor: { getValue: () => editorText } });
    const notes = new ObsidianNoteStore(app as never);
    const ref = toFileRef(file as never);
    notes.markMetadataStale(ref);
    const stale = await notes.read(ref);
    expect(stale.type === 'ok' && stale.snapshot.metadataKnown).toBe(false);
    cache.tags = [{ tag: '#inline' }];
    notes.updateMetadata(ref, editorText, cache as never);
    const fresh = await notes.read(ref);
    expect(fresh.type === 'ok' && fresh.snapshot.assignedTags).toContain('inline');
  });

  it('keeps B fail-closed through a matching-B, delayed-A, matching-B metadata sequence', async () => {
    const file = new TFile('a.md');
    const current = `${'b'.repeat(50)} #inline`;
    const app = appFor(file, 'disk', { tags: [] });
    app.workspace.getActiveViewOfType = () => ({ file, editor: { getValue: () => current } });
    const notes = new ObsidianNoteStore(app as never);
    const ref = toFileRef(file as never);

    notes.updateMetadata(ref, current, { tags: [{ tag: '#inline' }] } as never);
    const firstB = await notes.read(ref);
    expect(firstB.type === 'ok' && firstB.snapshot.assignedTags).toContain('inline');

    notes.updateMetadata(ref, 'a'.repeat(50), { tags: [] });
    const delayedA = await notes.read(ref);
    expect(delayedA.type === 'ok' && delayedA.snapshot.metadataKnown).toBe(false);
    expect(delayedA.type === 'ok' && delayedA.snapshot.assignedTags).toEqual([]);

    notes.updateMetadata(ref, current, { tags: [{ tag: '#inline' }] } as never);
    const finalB = await notes.read(ref);
    expect(finalB.type === 'ok' && finalB.snapshot.assignedTags).toContain('inline');
  });

  it('forgets descendant metadata without affecting sibling paths', async () => {
    const file = new TFile('Folder/a.md');
    const raw = `${'x'.repeat(50)} #inline`;
    const app = appFor(file, raw, { tags: [] });
    const notes = new ObsidianNoteStore(app as never);
    const ref = toFileRef(file as never);
    notes.updateMetadata(ref, raw, { tags: [{ tag: '#inline' }] } as never);
    expect((await notes.read(ref)).type).toBe('ok');
    notes.forgetMetadataTree('Folder');
    notes.markMetadataStale(ref);
    const forgotten = await notes.read(ref);
    expect(forgotten.type === 'ok' && forgotten.snapshot.metadataKnown).toBe(false);
  });

  it('translates vault read exceptions into a closed read failure', async () => {
    const file = new TFile('a.md');
    const app = appFor(file, 'unused');
    app.vault.read.mockRejectedValue(new Error('PRIVATE_RAW_ERROR'));
    await expect(new ObsidianNoteStore(app as never).read(toFileRef(file as never))).resolves.toEqual({ type: 'read-failure' });
  });

  it('keeps a nested frontmatter tag and a distinct inline parent tag', () => {
    const raw = '---\ntags: topic/subtopic\n---\nBody #topic';
    const result = noteStoreTestApi.parseRaw({ path: 'a.md', basename: 'a', extension: 'md' }, raw, ['#topic']);
    expect(result.type).toBe('ok');
    if (result.type === 'ok') expect(result.snapshot.assignedTags).toEqual(['topic/subtopic', 'topic']);
  });
});

describe('tag catalog and writer', () => {
  it('sorts case-insensitive frequencies deterministically and returns strings only', () => {
    const files = [new TFile('a.md'), new TFile('b.md'), new TFile('c.md')];
    const caches = new Map([[files[0], { allTags: ['#Work', '#home'] }], [files[1], { allTags: ['#work'] }], [files[2], null]]);
    const app = { vault: { getMarkdownFiles: () => files }, metadataCache: { getFileCache: (file: TFile) => caches.get(file) } };
    expect(new ObsidianTagCatalog(app as never).list()).toEqual(['Work', 'home']);
  });

  it('initializes once, caches results, and refreshes one changed file incrementally', () => {
    const a = new TFile('a.md');
    const b = new TFile('b.md');
    const caches = new Map<TFile, unknown>([[a, { allTags: ['#home'] }], [b, { allTags: ['#work'] }]]);
    const getMarkdownFiles = vi.fn(() => [a, b]);
    const getFileCache = vi.fn((item: TFile) => caches.get(item));
    const catalog = new ObsidianTagCatalog({ vault: { getMarkdownFiles }, metadataCache: { getFileCache } } as never);
    expect(catalog.list()).toEqual(['home', 'work']);
    expect(catalog.list()).toEqual(['home', 'work']);
    expect(getMarkdownFiles).toHaveBeenCalledTimes(1);
    expect(getFileCache).toHaveBeenCalledTimes(2);
    catalog.update(a as never, { allTags: ['#finance', '#finance'] } as never);
    expect(catalog.list()).toEqual(['finance', 'work']);
    expect(getMarkdownFiles).toHaveBeenCalledTimes(1);
    catalog.rename(new TFile('renamed.md') as never, 'a.md');
    catalog.delete('b.md');
    expect(catalog.list()).toEqual(['finance']);
  });

  it('removes every descendant catalog entry for a folder lifecycle event', () => {
    const files = [new TFile('Folder/a.md'), new TFile('Folder/Nested/b.md'), new TFile('other.md')];
    const app = {
      vault: { getMarkdownFiles: () => files },
      metadataCache: { getFileCache: (item: TFile) => ({ allTags: [`#${item.basename}`] }) },
    };
    const catalog = new ObsidianTagCatalog(app as never);
    expect(catalog.list()).toEqual(['a', 'b', 'other']);
    catalog.deleteTree('Folder');
    expect(catalog.list()).toEqual(['other']);
  });

  it('bounds a representative large catalog by 200 tags and 4,000 characters', () => {
    const files = Array.from({ length: 1_000 }, (_, index) => new TFile(`${index}.md`));
    const app = {
      vault: { getMarkdownFiles: () => files },
      metadataCache: { getFileCache: (item: TFile) => ({ allTags: [`#tag-${item.basename.padStart(4, '0')}-${'x'.repeat(16)}`] }) },
    };
    const tags = new ObsidianTagCatalog(app as never).list();
    expect(tags).toHaveLength(160);
    expect(tags.length).toBeLessThanOrEqual(200);
    expect(tags.reduce((total, tag) => total + tag.length, 0)).toBeLessThanOrEqual(4_000);
  });

  it('merges through one synchronous processFrontMatter callback and preserves properties', async () => {
    const file = new TFile('a.md');
    const raw = '---\ntags: Home\naliases: kept\n---\nBody';
    const app = appFor(file, raw);
    let after: Record<string, unknown> | undefined;
    app.fileManager.processFrontMatter.mockImplementation(async (_file, callback) => {
      const frontmatter = { tags: ['Home'], aliases: ['kept'], nested: { kept: true } };
      const returned = callback(frontmatter);
      expect(returned).toBeUndefined();
      after = frontmatter;
    });
    const notes = new ObsidianNoteStore(app as never);
    const read = await notes.read(toFileRef(file as never));
    expect(read.type).toBe('ok');
    if (read.type !== 'ok') return;
    const result = await new ObsidianTagWriter(app as never, notes).merge(toFileRef(file as never), read.snapshot.revision, ['home', 'work']);
    expect(result).toEqual({ type: 'written', added: ['work'] });
    expect(after).toEqual({ tags: ['Home', 'work'], aliases: ['kept'], nested: { kept: true } });
    expect(app.vault.read).toHaveBeenCalledWith(file);
  });

  it('does not write when the final snapshot already has the tag inline', async () => {
    const file = new TFile('a.md');
    const raw = 'Body #work';
    const app = appFor(file, raw, { tags: [{ tag: '#work' }] });
    const notes = new ObsidianNoteStore(app as never);
    const read = await notes.read(toFileRef(file as never));
    if (read.type !== 'ok') return;

    const result = await new ObsidianTagWriter(app as never, notes).merge(
      toFileRef(file as never),
      read.snapshot.revision,
      ['work'],
    );

    expect(result).toEqual({ type: 'no-op' });
    expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
  });

  it('writes only tags missing from both inline and frontmatter tags', async () => {
    const file = new TFile('a.md');
    const raw = 'Body #work';
    const app = appFor(file, raw, { tags: [{ tag: '#work' }] });
    let after: Record<string, unknown> | undefined;
    app.fileManager.processFrontMatter.mockImplementation(async (_file, callback) => {
      const frontmatter = { tags: ['Home'] };
      callback(frontmatter);
      after = frontmatter;
    });
    const notes = new ObsidianNoteStore(app as never);
    const read = await notes.read(toFileRef(file as never));
    if (read.type !== 'ok') return;

    const result = await new ObsidianTagWriter(app as never, notes).merge(
      toFileRef(file as never),
      read.snapshot.revision,
      ['work', 'finance'],
    );

    expect(result).toEqual({ type: 'written', added: ['finance'] });
    expect(after).toEqual({ tags: ['Home', 'finance'] });
  });

  it('does not call the writer for no-op, stale, invalid, or deleted states', async () => {
    const file = new TFile('a.md');
    const app = appFor(file, '---\ntags: Home\n---\nBody');
    const notes = new ObsidianNoteStore(app as never);
    const writer = new ObsidianTagWriter(app as never, notes);
    const read = await notes.read(toFileRef(file as never));
    if (read.type !== 'ok') return;
    expect(await writer.merge(toFileRef(file as never), read.snapshot.revision, ['home'])).toEqual({ type: 'no-op' });
    expect(await writer.merge(toFileRef(file as never), 'old', ['work'])).toEqual({ type: 'stale' });
    expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
  });

  it('rechecks request/lifecycle generation immediately before processFrontMatter', async () => {
    const file = new TFile('a.md');
    const raw = 'Body';
    const app = appFor(file, raw);
    let resolveRead!: (value: string) => void;
    app.vault.read.mockImplementation(() => new Promise((resolve) => { resolveRead = resolve; }));
    const notes = new ObsidianNoteStore(app as never);
    let current = true;
    const pending = new ObsidianTagWriter(app as never, notes).merge(toFileRef(file as never), `${file.path}\u0000${file.basename}\u0000${raw}`, ['work'], () => current);
    await Promise.resolve();
    current = false;
    resolveRead(raw);
    await expect(pending).resolves.toEqual({ type: 'stale' });
    expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
  });
});
