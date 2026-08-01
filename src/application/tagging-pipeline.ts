import type { FileRef, TaggingOutcome } from '../domain/models';
import { automaticEligibility, manualEligibility } from '../domain/note-policy';
import { filterBlockedTags, planTagMerge, validateGeneratedResponse } from '../domain/tag-policy';
import type { NoteStore, SafeLogger, SettingsSource, TagCatalog, TagProvider, TagWriter } from './ports';

export interface TagRequest {
  readonly file: FileRef;
  readonly mode: 'automatic' | 'manual';
  readonly expectedObservation?: string;
  readonly claimAutomaticAttempt?: (bodyIdentity: string) => boolean;
}

export class TaggingPipeline {
  private generations = new Map<string, number>();
  private loaded = true;

  constructor(
    private readonly notes: NoteStore,
    private readonly catalog: TagCatalog,
    private readonly provider: TagProvider,
    private readonly writer: TagWriter,
    private readonly settings: SettingsSource,
    private readonly logger: SafeLogger,
  ) {}

  async tag(request: TagRequest): Promise<TaggingOutcome> {
    const generation = this.bump(request.file.path);
    const mode = request.mode;
    if (!this.loaded) return { type: 'failure', code: 'unloaded', mode };
    const initial = await this.notes.read(request.file);
    if (!this.current(request.file.path, generation)) return this.superseded(mode);
    if (initial.type === 'deleted') return this.failure('deleted', mode);
    if (initial.type === 'invalid-frontmatter') return this.failure('invalid-frontmatter', mode);
    if (initial.type === 'read-failure') return this.failure('read-failure', mode);
    if (request.expectedObservation !== undefined && request.expectedObservation !== initial.snapshot.revision) return this.failure('stale', mode);
    const currentSettings = this.settings.get();
    const eligibility = mode === 'automatic' ? automaticEligibility(initial.snapshot, currentSettings) : manualEligibility(initial.snapshot, currentSettings);
    if (!eligibility.eligible) {
      if (eligibility.reason === 'missing-credential') return this.failure('missing-credential', mode);
      return { type: 'ineligible', reason: eligibility.reason, mode };
    }
    const providerInput = {
      title: initial.snapshot.file.basename,
      body: initial.snapshot.submittedBody,
      existingTags: initial.snapshot.assignedTags,
      starterTags: filterBlockedTags(currentSettings.starterTags, currentSettings.blockedTags),
      vaultTags: filterBlockedTags(this.catalog.list(), currentSettings.blockedTags),
      blockedTags: currentSettings.blockedTags,
      maximumTags: currentSettings.maximumTags,
      additionalInstructions: currentSettings.additionalInstructions,
    };
    if (request.claimAutomaticAttempt !== undefined && !request.claimAutomaticAttempt(initial.snapshot.bodyIdentity)) {
      return this.failure('stale', mode);
    }
    const providerResult = await this.provider.generate(providerInput, currentSettings.apiKey);
    if (!this.current(request.file.path, generation)) return this.superseded(mode);
    if (providerResult.type === 'failure') return { type: 'failure', code: providerResult.code, mode };
    const generated = validateGeneratedResponse(providerResult.payload, providerInput.blockedTags, providerInput.maximumTags);
    if (generated.type === 'invalid') return this.failure('invalid-output', mode);
    const fresh = await this.notes.read(request.file);
    if (!this.current(request.file.path, generation)) return this.superseded(mode);
    if (fresh.type === 'deleted') return this.failure('deleted', mode);
    if (fresh.type === 'invalid-frontmatter') return this.failure('invalid-frontmatter', mode);
    if (fresh.type === 'read-failure') return this.failure('read-failure', mode);
    if (fresh.snapshot.revision !== initial.snapshot.revision) return this.failure('stale', mode);
    if (mode === 'automatic') {
      const latestSettings = this.settings.get();
      const latestEligibility = automaticEligibility(fresh.snapshot, latestSettings);
      if (!latestEligibility.eligible) {
        if (latestEligibility.reason === 'missing-credential') return this.failure('missing-credential', mode);
        return { type: 'ineligible', reason: latestEligibility.reason, mode };
      }
    }
    const missing = planTagMerge(fresh.snapshot.assignedTags, generated.tags);
    if (missing.length === 0) return { type: 'no-op', mode };
    const written = await this.writer.merge(
      request.file,
      fresh.snapshot.revision,
      missing,
      () => this.current(request.file.path, generation),
    );
    if (!this.loaded) return { type: 'failure', code: 'unloaded', mode };
    switch (written.type) {
      case 'written': return { type: 'success', added: written.added, mode };
      case 'no-op': return { type: 'no-op', mode };
      case 'stale': return this.failure('stale', mode);
      case 'deleted': return this.failure('deleted', mode);
      case 'invalid-frontmatter': return this.failure('invalid-frontmatter', mode);
      case 'read-failure': return this.failure('read-failure', mode);
      case 'write-failure': return this.failure('write-failure', mode);
    }
  }

  invalidate(file: FileRef | string): void {
    this.bump(typeof file === 'string' ? file : file.path);
  }

  dispose(): void {
    this.loaded = false;
    this.generations.clear();
    this.provider.dispose();
  }

  private bump(path: string): number {
    const value = (this.generations.get(path) ?? 0) + 1;
    this.generations.set(path, value);
    return value;
  }

  private current(path: string, generation: number): boolean {
    return this.loaded && this.generations.get(path) === generation;
  }

  private superseded(mode: 'automatic' | 'manual'): TaggingOutcome {
    return this.failure(this.loaded ? 'stale' : 'unloaded', mode);
  }

  private failure(code: Parameters<SafeLogger['record']>[0], mode: 'automatic' | 'manual'): TaggingOutcome {
    this.logger.record(code);
    return { type: 'failure', code, mode };
  }
}
