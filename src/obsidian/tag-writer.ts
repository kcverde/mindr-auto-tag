import { TFile, type App } from 'obsidian';
import type { TagWriter } from '../application/ports';
import type { FileRef, WriteResult } from '../domain/models';
import { decodeTagProperty, planTagMerge } from '../domain/tag-policy';
import { ObsidianNoteStore } from './note-store';

export class ObsidianTagWriter implements TagWriter {
  private readonly tails = new Map<string, Promise<void>>();

  constructor(private readonly app: App, private readonly notes: ObsidianNoteStore) {}

  async merge(file: FileRef, expectedRevision: string, tags: readonly string[], stillCurrent: () => boolean = () => true): Promise<WriteResult> {
    const previous = this.tails.get(file.path) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const current = new Promise<void>((resolve) => { release = resolve; });
    const tail = previous.then(() => current);
    this.tails.set(file.path, tail);
    await previous;
    let unsafeFrontmatter = false;
    try {
      if (!stillCurrent()) return { type: 'stale' };
      const read = await this.notes.read(file);
      if (read.type === 'deleted') return { type: 'deleted' };
      if (read.type === 'invalid-frontmatter') return { type: 'invalid-frontmatter' };
      if (read.type === 'read-failure') return { type: 'read-failure' };
      if (read.snapshot.revision !== expectedRevision) return { type: 'stale' };
      const requested = planTagMerge(read.snapshot.assignedTags, tags);
      if (requested.length === 0) return { type: 'no-op' };
      if (!stillCurrent()) return { type: 'stale' };
      const target = this.app.vault.getAbstractFileByPath(file.path);
      if (!(target instanceof TFile)) return { type: 'deleted' };
      let result: WriteResult = { type: 'write-failure' };
      await this.app.fileManager.processFrontMatter(target, (frontmatter: Record<string, unknown>): void => {
        const decoded = decodeTagProperty(frontmatter.tags);
        if (decoded.type === 'invalid') {
          unsafeFrontmatter = true;
          throw new Error('unsafe-frontmatter');
        }
        const missing = planTagMerge(decoded.tags, requested);
        if (missing.length === 0) {
          result = { type: 'no-op' };
          return;
        }
        frontmatter.tags = [...decoded.tags, ...missing];
        result = { type: 'written', added: missing };
      });
      return result;
    } catch {
      return unsafeFrontmatter ? { type: 'invalid-frontmatter' } : { type: 'write-failure' };
    } finally {
      release();
      if (this.tails.get(file.path) === tail) this.tails.delete(file.path);
    }
  }
}
