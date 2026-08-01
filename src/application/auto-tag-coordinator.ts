import { AUTO_TAG_DELAY_MS } from '../constants';
import type { FileRef, NoteSnapshot } from '../domain/models';
import { automaticEligibility } from '../domain/note-policy';
import type { Feedback, NoteReadSource, NoteStore, Scheduler, SettingsSource } from './ports';
import { TaggingPipeline } from './tagging-pipeline';

interface FileState {
  file: FileRef;
  eventGeneration: number;
  revision?: string;
  metadataKnown?: boolean;
  tagIdentity?: string;
  lastAttemptedBody?: string;
  timer?: unknown;
  manualOwner?: number;
  manualRevision?: string;
}

const WINDOW_SCHEDULER: Scheduler = {
  set: (delay, callback) => window.setTimeout(callback, delay),
  clear: (handle) => window.clearTimeout(handle as number),
};

function tagIdentity(snapshot: NoteSnapshot): string {
  return snapshot.assignedTags.map((tag) => tag.normalize('NFC').toLowerCase()).sort().join('\u0000');
}

export class AutoTagCoordinator {
  private readonly states = new Map<string, FileState>();
  private loaded = true;
  private manualSequence = 0;

  constructor(
    private readonly notes: NoteStore,
    private readonly pipeline: TaggingPipeline,
    private readonly settings: SettingsSource,
    private readonly feedback: Feedback,
    private readonly scheduler: Scheduler = WINDOW_SCHEDULER,
  ) {}

  observe(file: FileRef, source: 'editor' | 'vault'): void {
    if (!this.loaded) return;
    const state = this.states.get(file.path) ?? { file, eventGeneration: 0 };
    state.file = file;
    this.states.set(file.path, state);
    this.queueObservation(state, source === 'vault' ? 'vault' : 'authoritative');
  }

  metadataChanged(file: FileRef): void {
    const state = this.states.get(file.path);
    if (!this.loaded || state === undefined) return;
    this.queueObservation(state);
  }

  rename(file: FileRef, oldPath: string): void {
    const old = this.states.get(oldPath);
    this.pipeline.invalidate(oldPath);
    if (old !== undefined) {
      this.clearTimer(old);
      this.states.delete(oldPath);
      old.file = file;
      old.revision = undefined;
      old.metadataKnown = undefined;
      old.tagIdentity = undefined;
      old.manualRevision = undefined;
      old.eventGeneration += 1;
      this.states.set(file.path, old);
    }
  }

  delete(path: string): void {
    const state = this.states.get(path);
    if (state !== undefined) this.clearTimer(state);
    this.states.delete(path);
    this.pipeline.invalidate(path);
  }

  deleteTree(folderPath: string): void {
    const prefix = `${folderPath}/`;
    for (const [path, state] of this.states) {
      if (path !== folderPath && !path.startsWith(prefix)) continue;
      this.clearTimer(state);
      this.states.delete(path);
      this.pipeline.invalidate(path);
    }
  }

  settingsChanged(): void {
    for (const state of this.states.values()) {
      state.eventGeneration += 1;
      state.manualOwner = undefined;
      state.manualRevision = undefined;
      this.clearTimer(state);
      this.pipeline.invalidate(state.file);
    }
  }

  async manualStarted(file: FileRef): Promise<number | undefined> {
    const token = ++this.manualSequence;
    const state = this.states.get(file.path) ?? { file, eventGeneration: 0 };
    state.file = file;
    state.manualOwner = token;
    state.manualRevision = undefined;
    state.eventGeneration += 1;
    this.states.set(file.path, state);
    this.clearTimer(state);
    this.pipeline.invalidate(file);
    const read = await this.notes.read(file);
    if (!this.loaded || this.states.get(file.path) !== state || state.manualOwner !== token) return undefined;
    if (read.type === 'ok') {
      state.manualRevision = read.snapshot.revision;
      state.revision = read.snapshot.revision;
      state.metadataKnown = read.snapshot.metadataKnown;
      state.tagIdentity = tagIdentity(read.snapshot);
    }
    return token;
  }

  manualFinished(file: FileRef, token: number): void {
    const state = this.states.get(file.path);
    if (state?.manualOwner !== token) return;
    state.manualOwner = undefined;
    state.manualRevision = undefined;
  }

  dispose(): void {
    if (!this.loaded) return;
    this.loaded = false;
    for (const state of this.states.values()) this.clearTimer(state);
    this.states.clear();
    this.pipeline.dispose();
  }

  private queueObservation(state: FileState, source: NoteReadSource = 'authoritative'): void {
    state.eventGeneration += 1;
    const generation = state.eventGeneration;
    void this.readObservation(state, generation, source);
  }

  private async readObservation(state: FileState, eventGeneration: number, source: NoteReadSource): Promise<void> {
    const read = await this.notes.read(state.file, source);
    if (!this.loaded || state.eventGeneration !== eventGeneration || this.states.get(state.file.path) !== state) return;
    if (read.type !== 'ok') {
      this.clearTimer(state);
      this.pipeline.invalidate(state.file);
      this.resetObservation(state);
      return;
    }
    const snapshot = read.snapshot;
    if (state.manualRevision === snapshot.revision) {
      state.metadataKnown = snapshot.metadataKnown;
      state.tagIdentity = tagIdentity(snapshot);
      return;
    }
    if (state.manualRevision !== undefined && state.manualRevision !== snapshot.revision) state.manualRevision = undefined;
    const nextTagIdentity = tagIdentity(snapshot);
    if (state.revision === snapshot.revision && state.metadataKnown === snapshot.metadataKnown && state.tagIdentity === nextTagIdentity) return;
    this.pipeline.invalidate(state.file);
    this.clearTimer(state);
    state.revision = snapshot.revision;
    state.metadataKnown = snapshot.metadataKnown;
    state.tagIdentity = nextTagIdentity;
    if (!snapshot.metadataKnown || state.lastAttemptedBody === snapshot.bodyIdentity) return;
    const eligibility = automaticEligibility(snapshot, this.settings.get());
    if (!eligibility.eligible) return;
    const expectedRevision = snapshot.revision;
    const expectedBody = snapshot.bodyIdentity;
    state.timer = this.scheduler.set(AUTO_TAG_DELAY_MS, () => {
      state.timer = undefined;
      void this.dispatch(state, eventGeneration, expectedRevision, expectedBody);
    });
  }

  private async dispatch(state: FileState, eventGeneration: number, expectedRevision: string, expectedBody: string): Promise<void> {
    if (!this.loaded || state.eventGeneration !== eventGeneration || this.states.get(state.file.path) !== state) return;
    const read = await this.notes.read(state.file);
    if (!this.loaded || state.eventGeneration !== eventGeneration || this.states.get(state.file.path) !== state) return;
    if (read.type !== 'ok') {
      this.resetObservation(state);
      return;
    }
    if (read.snapshot.revision !== expectedRevision || read.snapshot.bodyIdentity !== expectedBody) return;
    const eligibility = automaticEligibility(read.snapshot, this.settings.get());
    if (!eligibility.eligible || state.lastAttemptedBody === expectedBody) return;
    const outcome = await this.pipeline.tag({
      file: state.file,
      mode: 'automatic',
      expectedObservation: expectedRevision,
      claimAutomaticAttempt: (bodyIdentity): boolean => {
        if (!this.loaded || this.states.get(state.file.path) !== state || bodyIdentity !== expectedBody || state.lastAttemptedBody === bodyIdentity) return false;
        state.lastAttemptedBody = bodyIdentity;
        return true;
      },
    });
    if (!this.loaded) return;
    if (outcome.type === 'failure' && outcome.code === 'read-failure') this.resetObservation(state);
    this.feedback.show(outcome);
  }

  private resetObservation(state: FileState): void {
    state.revision = undefined;
    state.metadataKnown = undefined;
    state.tagIdentity = undefined;
  }

  private clearTimer(state: FileState): void {
    if (state.timer !== undefined) {
      this.scheduler.clear(state.timer);
      state.timer = undefined;
    }
  }
}
