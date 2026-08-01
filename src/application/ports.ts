import type { FailureCode, FileRef, ProviderResult, ReadResult, TaggingOutcome, WriteResult } from '../domain/models';
import type { MindrSettings } from '../domain/settings';

export type NoteReadSource = 'authoritative' | 'vault';

export interface NoteStore {
  read(file: FileRef, source?: NoteReadSource): Promise<ReadResult>;
}

export interface TagCatalog {
  list(): readonly string[];
}

export interface ProviderInput {
  readonly title: string;
  readonly body: string;
  readonly existingTags: readonly string[];
  readonly starterTags: readonly string[];
  readonly vaultTags: readonly string[];
  readonly blockedTags: readonly string[];
  readonly maximumTags: number;
  readonly additionalInstructions: string;
}

export interface TagProvider {
  generate(input: ProviderInput, apiKey: string): Promise<ProviderResult>;
  dispose(): void;
}

export interface TagWriter {
  merge(file: FileRef, expectedRevision: string, tags: readonly string[], stillCurrent: () => boolean): Promise<WriteResult>;
}

export interface SettingsSource {
  get(): MindrSettings;
}

export interface Feedback {
  show(outcome: TaggingOutcome): void;
}

export type SafeEventCode = FailureCode;

export interface SafeLogger {
  record(code: SafeEventCode, metadata?: Readonly<{ status?: number }>): void;
}

export interface Scheduler {
  set(delayMs: number, callback: () => void): unknown;
  clear(handle: unknown): void;
}
