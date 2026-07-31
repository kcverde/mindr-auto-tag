import { getFrontMatterInfo, MarkdownView, parseYaml, TFile, type App, type CachedMetadata } from 'obsidian';
import type { NoteReadSource, NoteStore as NoteStorePort } from '../application/ports';
import { truncateBody } from '../domain/note-policy';
import type { FileRef, ReadResult } from '../domain/models';
import { decodeTagProperty } from '../domain/tag-policy';

export function toFileRef(file: TFile): FileRef {
  return { path: file.path, basename: file.basename, extension: file.extension };
}

function parseRaw(file: FileRef, raw: string, inlineTags: readonly string[] | undefined): ReadResult {
  try {
    const withoutBom = raw.startsWith('\uFEFF') ? raw.slice(1) : raw;
    const info = getFrontMatterInfo(withoutBom);
    if (!info.exists && /^---(?:\r?\n|$)/u.test(withoutBom)) return { type: 'invalid-frontmatter' };
    let body = withoutBom;
    let frontmatterTags: readonly string[] = [];
    if (info.exists) {
      const parsed: unknown = parseYaml(info.frontmatter);
      const emptyMapping = parsed === null && info.frontmatter.split(/\r?\n/u).every((line) => {
        const trimmed = line.trim();
        return trimmed === '' || trimmed.startsWith('#');
      });
      if (!emptyMapping && (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))) return { type: 'invalid-frontmatter' };
      const frontmatter = emptyMapping ? {} : parsed as Record<string, unknown>;
      const decoded = decodeTagProperty(frontmatter.tags);
      if (decoded.type === 'invalid') return { type: 'invalid-frontmatter' };
      frontmatterTags = decoded.tags;
      body = withoutBom.slice(info.contentStart);
    }
    const assigned = [...frontmatterTags];
    for (const rawTag of inlineTags ?? []) {
      const tag = rawTag.startsWith('#') ? rawTag.slice(1) : rawTag;
      if (!assigned.some((existing) => existing.normalize('NFC').toLowerCase() === tag.normalize('NFC').toLowerCase())) assigned.push(tag);
    }
    return {
      type: 'ok',
      snapshot: {
        file,
        body,
        submittedBody: truncateBody(body),
        assignedTags: assigned,
        metadataKnown: inlineTags !== undefined,
        revision: `${file.path}\u0000${file.basename}\u0000${raw}`,
        bodyIdentity: body,
      },
    };
  } catch {
    return { type: 'invalid-frontmatter' };
  }
}

interface ObservedMetadata {
  readonly data: string;
  readonly cache: CachedMetadata;
}

function inlineTags(cache: CachedMetadata): readonly string[] {
  return (cache.tags ?? []).map((tag) => tag.tag);
}

export class ObsidianNoteStore implements NoteStorePort {
  private readonly metadataStale = new Set<string>();
  private readonly pendingVaultModifications = new Set<string>();
  private readonly observedMetadata = new Map<string, ObservedMetadata>();

  constructor(private readonly app: App) {}

  markMetadataStale(file: FileRef, source: 'editor' | 'vault' = 'editor'): void {
    this.metadataStale.add(file.path);
    if (source === 'vault') this.pendingVaultModifications.add(file.path);
    else this.pendingVaultModifications.delete(file.path);
  }

  updateMetadata(file: FileRef, data: string, cache: CachedMetadata): void {
    this.observedMetadata.set(file.path, { data, cache });
  }

  forgetMetadata(path: string): void {
    this.metadataStale.delete(path);
    this.pendingVaultModifications.delete(path);
    this.observedMetadata.delete(path);
  }

  forgetMetadataTree(folderPath: string): void {
    const prefix = `${folderPath}/`;
    for (const path of this.metadataStale) {
      if (path === folderPath || path.startsWith(prefix)) this.metadataStale.delete(path);
    }
    for (const path of this.pendingVaultModifications) {
      if (path === folderPath || path.startsWith(prefix)) this.pendingVaultModifications.delete(path);
    }
    for (const path of this.observedMetadata.keys()) {
      if (path === folderPath || path.startsWith(prefix)) this.observedMetadata.delete(path);
    }
  }

  async read(ref: FileRef, source: NoteReadSource = 'authoritative'): Promise<ReadResult> {
    try {
      const abstract = this.app.vault.getAbstractFileByPath(ref.path);
      if (!(abstract instanceof TFile) || abstract.extension.toLowerCase() !== 'md') return { type: 'deleted' };
      const mustReadVault = source === 'vault' || this.pendingVaultModifications.has(ref.path);
      const view = mustReadVault ? null : this.app.workspace.getActiveViewOfType(MarkdownView);
      const raw = view?.file?.path === abstract.path ? view.editor.getValue() : await this.app.vault.read(abstract);
      const observed = this.observedMetadata.get(ref.path);
      if (observed !== undefined) {
        if (observed.data !== raw) return parseRaw(toFileRef(abstract), raw, undefined);
        this.metadataStale.delete(ref.path);
        this.pendingVaultModifications.delete(ref.path);
        return parseRaw(toFileRef(abstract), raw, inlineTags(observed.cache));
      }
      if (this.metadataStale.has(ref.path)) return parseRaw(toFileRef(abstract), raw, undefined);
      const cache = this.app.metadataCache.getFileCache(abstract);
      return parseRaw(toFileRef(abstract), raw, cache === null ? undefined : inlineTags(cache));
    } catch {
      return { type: 'read-failure' };
    }
  }
}

export const noteStoreTestApi = { parseRaw };
