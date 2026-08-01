import { describe, expect, it, vi } from 'vitest';
import { TFile } from '../../fakes/obsidian';
import { ObsidianNoteStore, noteStoreTestApi, toFileRef } from '../../../src/obsidian/note-store';
import { ObsidianTagCatalog } from '../../../src/obsidian/tag-catalog';
import { ObsidianTagWriter } from '../../../src/obsidian/tag-writer';

function appFor(file: TFile, raw: string, cache: unknown = { tags: [] }) {
  const workspace: { getActiveViewOfType: () => unknown } = { getActiveViewOfType: () => null };
  return {
    workspace,
    vault: {
      getAbstractFileByPath: (path: string) => path === file.path ? file : null,
      read: vi.fn(async () => raw),
      getMarkdownFiles: () => [file],
    },
    metadataCache: { getFileCache: () => cache },
    fileManager: { processFrontMatter: vi.fn() },
  };
}

describe('Obsidian adapters', () => {
  it('strips recognized frontmatter and fails closed on unsafe YAML', () => {
    const file = { path: 'a.md', basename: 'a', extension: 'md' };
    const parsed = noteStoreTestApi.parseRaw(file, '---\r\ntags:\r\n  - Home\r\n---\r\nBody', []);
    expect(parsed.type).toBe('ok');
    if (parsed.type === 'ok') {
      expect(parsed.snapshot.body).toBe('Body');
      expect(parsed.snapshot.assignedTags).toEqual(['Home']);
      expect(parsed.snapshot.submittedBody).not.toContain('tags:');
    }
    expect(noteStoreTestApi.parseRaw(file, '---\ntags: 12\n---\nBody', [])).toEqual({ type: 'invalid-frontmatter' });
    expect(noteStoreTestApi.parseRaw(file, '---\ntags: home\nunclosed', [])).toEqual({ type: 'invalid-frontmatter' });
  });

  it('uses a fresh Vault read while an external modification is pending', async () => {
    const file = new TFile('a.md');
    const app = appFor(file, 'disk B');
    app.workspace.getActiveViewOfType = () => ({ file, editor: { getValue: () => 'active A' } });
    const notes = new ObsidianNoteStore(app as never);
    const ref = toFileRef(file as never);
    notes.markMetadataStale(ref, 'vault');
    const result = await notes.read(ref);
    expect(app.vault.read).toHaveBeenCalledWith(file);
    expect(result.type === 'ok' && result.snapshot.body).toBe('disk B');
  });

  it('trusts inline-tag metadata only when it matches the authoritative note', async () => {
    const file = new TFile('a.md');
    const current = `${'x'.repeat(50)} #inline`;
    const app = appFor(file, current);
    app.workspace.getActiveViewOfType = () => ({ file, editor: { getValue: () => current } });
    const notes = new ObsidianNoteStore(app as never);
    const ref = toFileRef(file as never);
    notes.updateMetadata(ref, 'old text', { tags: [] });
    const stale = await notes.read(ref);
    expect(stale.type === 'ok' && stale.snapshot.metadataKnown).toBe(false);
    notes.updateMetadata(ref, current, { tags: [{ tag: '#inline' }] } as never);
    const fresh = await notes.read(ref);
    expect(fresh.type === 'ok' && fresh.snapshot.assignedTags).toContain('inline');
  });

  it('keeps the vault vocabulary deterministic and bounded', () => {
    const files = Array.from({ length: 1_000 }, (_, index) => new TFile(`${index}.md`));
    const app = {
      vault: { getMarkdownFiles: () => files },
      metadataCache: { getFileCache: (item: TFile) => ({ allTags: [`#tag-${item.basename.padStart(4, '0')}-${'x'.repeat(16)}`] }) },
    };
    const tags = new ObsidianTagCatalog(app as never).list();
    expect(tags.length).toBeLessThanOrEqual(200);
    expect(tags.reduce((total, tag) => total + tag.length, 0)).toBeLessThanOrEqual(4_000);
  });

  it('merges only genuinely missing tags through one synchronous callback', async () => {
    const file = new TFile('a.md');
    const raw = '---\ntags: Home\naliases: kept\n---\nBody #work';
    const app = appFor(file, raw, { tags: [{ tag: '#work' }] });
    let after: Record<string, unknown> | undefined;
    app.fileManager.processFrontMatter.mockImplementation(async (_file: TFile, callback: (frontmatter: Record<string, unknown>) => void) => {
      const frontmatter = { tags: ['Home'], aliases: ['kept'], nested: { kept: true } };
      expect(callback(frontmatter)).toBeUndefined();
      after = frontmatter;
    });
    const notes = new ObsidianNoteStore(app as never);
    const ref = toFileRef(file as never);
    const read = await notes.read(ref);
    if (read.type !== 'ok') return;
    const result = await new ObsidianTagWriter(app as never, notes).merge(ref, read.snapshot.revision, ['home', 'work', 'finance']);
    expect(result).toEqual({ type: 'written', added: ['finance'] });
    expect(after).toEqual({ tags: ['Home', 'finance'], aliases: ['kept'], nested: { kept: true } });
  });

  it('rechecks request/lifecycle freshness immediately before mutation', async () => {
    const file = new TFile('a.md');
    const raw = 'Body';
    const app = appFor(file, raw);
    let resolveRead!: (value: string) => void;
    app.vault.read.mockImplementation(() => new Promise((resolve) => { resolveRead = resolve; }));
    const notes = new ObsidianNoteStore(app as never);
    let current = true;
    const pending = new ObsidianTagWriter(app as never, notes).merge(
      toFileRef(file as never),
      `${file.path}\u0000${file.basename}\u0000${raw}`,
      ['work'],
      () => current,
    );
    await Promise.resolve();
    current = false;
    resolveRead(raw);
    await expect(pending).resolves.toEqual({ type: 'stale' });
    expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
  });
});
