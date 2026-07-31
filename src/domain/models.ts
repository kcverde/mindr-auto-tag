export interface FileRef {
  readonly path: string;
  readonly basename: string;
  readonly extension: string;
}

export interface NoteSnapshot {
  readonly file: FileRef;
  readonly body: string;
  readonly submittedBody: string;
  readonly assignedTags: readonly string[];
  readonly metadataKnown: boolean;
  readonly revision: string;
  readonly bodyIdentity: string;
}

export type FailureCode =
  | 'missing-credential'
  | 'invalid-credential'
  | 'invalid-frontmatter'
  | 'read-failure'
  | 'invalid-output'
  | 'rate-limit'
  | 'timeout'
  | 'network-failure'
  | 'provider-failure'
  | 'stale'
  | 'deleted'
  | 'unloaded'
  | 'write-failure';

export type IneligibleReason =
  | 'not-markdown'
  | 'automatic-disabled'
  | 'excluded'
  | 'too-short'
  | 'already-tagged'
  | 'metadata-unavailable';

export type TaggingOutcome =
  | { readonly type: 'success'; readonly added: readonly string[]; readonly mode: 'automatic' | 'manual' }
  | { readonly type: 'no-op'; readonly mode: 'automatic' | 'manual' }
  | { readonly type: 'ineligible'; readonly reason: IneligibleReason; readonly mode: 'automatic' | 'manual' }
  | { readonly type: 'failure'; readonly code: FailureCode; readonly mode: 'automatic' | 'manual' };

export type ReadResult =
  | { readonly type: 'ok'; readonly snapshot: NoteSnapshot }
  | { readonly type: 'deleted' }
  | { readonly type: 'invalid-frontmatter' }
  | { readonly type: 'read-failure' };

export type ProviderResult =
  | { readonly type: 'success'; readonly payload: unknown }
  | { readonly type: 'failure'; readonly code: Extract<FailureCode, 'missing-credential' | 'invalid-credential' | 'invalid-output' | 'rate-limit' | 'timeout' | 'network-failure' | 'provider-failure' | 'unloaded'> };

export type WriteResult =
  | { readonly type: 'written'; readonly added: readonly string[] }
  | { readonly type: 'no-op' }
  | { readonly type: 'stale' }
  | { readonly type: 'deleted' }
  | { readonly type: 'invalid-frontmatter' }
  | { readonly type: 'read-failure' }
  | { readonly type: 'write-failure' };
