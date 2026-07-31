# Mindr Auto Tag — implementation and release plan

[`OBSIDIAN_PLUGIN_SPEC.md`](./OBSIDIAN_PLUGIN_SPEC.md) is the product authority. Never use `MVP_SPEC.md` for this plugin. This file tracks stage status and the remaining release gate; detailed implementation history belongs in version control, not here.

## Status

| Stage | Deliverable | Status |
|---:|---|---|
| 0 | Provider, identity, credential, ambiguity, and stale-write decisions | Complete |
| 1 | Loadable tested scaffold | Complete |
| 2 | Pure settings, note, and tag policy | Complete |
| 3 | Obsidian note, metadata, catalog, and writer adapters | Complete |
| 4 | Fixed OpenAI provider boundary | Complete |
| 5 | Shared pipeline and manual command | Complete |
| 6 | Automatic coordinator | Complete |
| 7 | Lifecycle, settings, and feedback composition | Complete |
| 8 | Privacy, race, compatibility, and performance hardening | Complete |
| 9 | Release-candidate validation and packaging | **In progress** |

Allowed status values: `Not started`, `In progress`, `Blocked`, `Complete`. This table is the only stage-status authority. [`stage-evidence.md`](./stage-evidence.md) records evidence but does not set status.

## Product contract

The release must:

- automatically tag an eligible edited Markdown note after 3,000 ms;
- make one request for an unchanged untagged body per plugin session, with no retry or persisted queue;
- send only the approved bounded provider fields;
- validate one to three tags before mutation;
- merge missing tags through synchronous `FileManager.processFrontMatter` without removing data or changing the body;
- reject obsolete work after edits, rename, delete, settings changes, newer work, or unload;
- provide command ID `tag-current-note`, name `Tag current note`;
- expose exactly four settings: API key, automatic tagging, starter tags, excluded folders;
- remain mobile-capable, telemetry-free, and safe to unload;
- never scan or schedule existing notes on startup, key entry, or automation enablement.

All non-goals remain in the product specification. Do not add general provider infrastructure, configurable limits, tag management, approval UI, content features, attachments, analytics, or persistence for processing state.

## Implemented design

```text
Obsidian events ──► AutoTagCoordinator ─┐
command ─────────► TagCurrentNote ──────┼─► TaggingPipeline
                                       │   read → eligibility → provider
                                       │   → validate → fresh read → merge
                                       └─► NoteStore / TagCatalog / TagWriter
```

- Domain modules contain deterministic settings, eligibility, body bounds, tag validation, and merge planning.
- `ObsidianNoteStore` owns frontmatter parsing, editor/Vault authority, metadata reconciliation, and revision/body identities.
- `AutoTagCoordinator` owns per-file timers, observations, automatic attempts, and manual/automatic ordering.
- `TaggingPipeline` owns request generation ordering and all post-await freshness checks.
- `ObsidianTagWriter` serializes per-file applies and performs the final read and synchronous merge.
- `OpenAiTagProvider` owns the fixed request, strict response envelope, timeout, safe failure mapping, and unload settlement.

Do not collapse these boundaries unless the same safety properties remain demonstrably covered. Dead fields, duplicate types, and test-only remnants should be removed when found.

## Core invariants

1. Full snapshot identity and automatic body identity are different concepts.
2. Provider dispatch occurs only after final eligibility and immediately after claiming the body attempt.
3. Every asynchronous continuation rechecks lifecycle/generation before write or notice.
4. Active editor content is authoritative except while an external Vault modification is pending.
5. Metadata must match the authoritative raw text before it can prove inline-tag state.
6. Existing frontmatter and inline tags both prevent duplicate writes.
7. Settings are rechecked at timer dispatch and before automatic apply.
8. Provider/log/notice seams never expose note data, key, prompt, raw response, or raw error.
9. Plugin state is memory-only and disposal clears timers and invalidates late work.
10. The accepted residual `processFrontMatter` check/apply micro-race remains documented in [`decisions.md`](./decisions.md).

## Stage 9 — release-candidate gate

### Automated gate

From a clean install:

```sh
npm ci
npm run check
npm run test:coverage
npm run build
npm run validate:release -- --tag <exact-manifest-version>
npm audit --omit=dev
```

Inspect the built bundle and release assets. `main.js` must have no source map or Node/Electron runtime import; runtime externals are limited to Obsidian's documented families. Release attachments are `main.js` and `manifest.json` only. The release tag exactly equals the manifest version without a `v` prefix.

### Manual gate

Complete [`manual-acceptance.md`](./manual-acceptance.md) using only candidate assets in a disposable vault and a disposable restricted key. Required evidence includes:

- clean install, enable, reload, and no startup request;
- all eleven product acceptance criteria, including Properties and native tag search;
- real request shape and sanitized logs/notices;
- real editor/Vault/metadata/Sync-like ordering and request counts;
- stale delayed response, own-write/user-edit, manual/automatic, settings, rename/delete, and unload cases;
- approximately three-second idle and usually within six-second success observation;
- Obsidian 1.5.7 and latest stable;
- desktop mobile emulation and one physical iOS or Android device;
- acknowledgement of the accepted final-check/apply micro-race.

Never mark an unperformed check passed. Stage 9 becomes `Complete` only after every required item has evidence and an independent final source/bundle review is clean.

## Acceptance traceability

| AC | Automated protection | Real-Obsidian proof |
|---:|---|---|
| 1 | eligibility/coordinator workflow | eligible policy note auto-tags |
| 2 | standard frontmatter writer | Properties shows tags |
| 3 | semantic merge fixtures | frontmatter/body before-after diff |
| 4 | tag eligibility and metadata tests | frontmatter and inline-tag notes skip |
| 5 | manual pipeline/command tests | command tags an already-tagged note |
| 6 | provider/pipeline zero-write tests | invalid key/offline leaves note unchanged |
| 7 | deferred generation tests | edit/rename/delete/unload during delay |
| 8 | own-write race tests | one request after generated write |
| 9 | boundary/path policy tests | short and excluded notes skip |
| 10 | privacy canaries | developer-console inspection |
| 11 | standard tags property | native tag search opens note |

## Residual risks

- Obsidian has no public compare-and-swap combining body comparison with `processFrontMatter`; the approved narrow external-write micro-race remains.
- Provider quality, availability, retention, and latency are external.
- Real event ordering and mobile behavior require recurring release validation.
- Initial metadata-only vocabulary construction is O(number of Markdown files), though output and later updates are bounded/cached.
