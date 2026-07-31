import { getAllTags, type App, type CachedMetadata, type TFile } from 'obsidian';
import type { TagCatalog } from '../application/ports';
import { MAX_VAULT_TAG_CHARS, MAX_VAULT_TAGS } from '../constants';

function tagsFromCache(cache: CachedMetadata | null): readonly string[] {
  if (cache === null) return [];
  return (getAllTags(cache) ?? []).map((raw) => raw.startsWith('#') ? raw.slice(1) : raw);
}

export class ObsidianTagCatalog implements TagCatalog {
  private readonly byFile = new Map<string, readonly string[]>();
  private initialized = false;
  private dirty = true;
  private cached: readonly string[] = [];

  constructor(private readonly app: App) {}

  list(): readonly string[] {
    this.initialize();
    if (!this.dirty) return this.cached;
    const frequencies = new Map<string, { count: number; spelling: string }>();
    for (const tags of this.byFile.values()) {
      for (const tag of tags) {
        const key = tag.normalize('NFC').toLowerCase();
        const current = frequencies.get(key);
        if (current === undefined) frequencies.set(key, { count: 1, spelling: tag });
        else current.count += 1;
      }
    }
    const sorted = [...frequencies.values()].sort((left, right) => right.count - left.count || left.spelling.localeCompare(right.spelling, undefined, { sensitivity: 'base' }) || left.spelling.localeCompare(right.spelling));
    const result: string[] = [];
    let characters = 0;
    for (const entry of sorted) {
      if (result.length >= MAX_VAULT_TAGS) break;
      if (characters + entry.spelling.length > MAX_VAULT_TAG_CHARS) continue;
      result.push(entry.spelling);
      characters += entry.spelling.length;
    }
    this.cached = result;
    this.dirty = false;
    return this.cached;
  }

  update(file: TFile, cache: CachedMetadata): void {
    if (!this.initialized) return;
    this.byFile.set(file.path, tagsFromCache(cache));
    this.dirty = true;
  }

  delete(path: string): void {
    if (!this.initialized) return;
    if (this.byFile.delete(path)) this.dirty = true;
  }

  deleteTree(folderPath: string): void {
    if (!this.initialized) return;
    const prefix = `${folderPath}/`;
    for (const path of this.byFile.keys()) {
      if (path !== folderPath && !path.startsWith(prefix)) continue;
      this.byFile.delete(path);
      this.dirty = true;
    }
  }

  rename(file: TFile, oldPath: string): void {
    if (!this.initialized) return;
    const tags = this.byFile.get(oldPath);
    if (tags === undefined) return;
    this.byFile.delete(oldPath);
    this.byFile.set(file.path, tags);
    this.dirty = true;
  }

  private initialize(): void {
    if (this.initialized) return;
    this.initialized = true;
    for (const file of this.app.vault.getMarkdownFiles()) {
      this.byFile.set(file.path, tagsFromCache(this.app.metadataCache.getFileCache(file)));
    }
    this.dirty = true;
  }
}
