# Stage evidence

Stage status is authoritative only in [`OBSIDIAN_PLUGIN_IMPLEMENTATION_PLAN.md`](./OBSIDIAN_PLUGIN_IMPLEMENTATION_PLAN.md). This ledger records final evidence, not implementation chronology.

## Stage 0 — decisions

- `docs/decisions.md` records D-001 through D-005: fixed OpenAI contract, release identity, plaintext local credential storage, ambiguity rules, and the accepted `processFrontMatter` check/apply micro-race.
- No scaffold existed before the blocking decisions closed.

## Stage 1 — scaffold

- npm, strict TypeScript, ESLint, Vitest, esbuild, manifest/version metadata, CI, README, and MIT license were created from official sample conventions.
- Build/typecheck/lint/test passed. Real-vault load remained deferred to release validation.

## Stage 2 — pure policy

- Domain tests cover settings sanitization, exclusions, separate manual/automatic eligibility, tag-property shapes, generated-tag validation, merge planning, 49/50 boundary, and surrogate-safe body truncation.
- Domain modules have no Obsidian, Node, HTTP, UI, or filesystem imports.

## Stage 3 — Obsidian adapters

- Adapter tests cover authoritative editor/Vault reads, fail-closed frontmatter and metadata handling, exact revisions, bounded deterministic vocabulary, serialized final freshness checks, synchronous `processFrontMatter`, semantic preservation, and no-op/stale zero-write paths.
- Real Properties/body-preservation evidence was deferred at this gate and passed in the final Stage 9 owner attestation below.

## Stage 4 — provider boundary

- Fake-transport tests cover the fixed Responses API request, low reasoning, `store: false`, strict schema/instructions, one call/no retries, timeout, UTF-8 response bound, status mapping, unload, and privacy-safe logging.
- No real-key provider request had been performed at the Stage 4 gate; real-provider acceptance later passed under Stage 9 below.

## Stage 5 — shared pipeline and command

- Application tests cover manual restriction bypass, approved request fields, validation, fresh read, no-op, stale/edit/rename/delete/unload safety, write failure, and newest-manual ordering.
- Real command/provider/native-search evidence was deferred at this gate and passed in the final Stage 9 owner attestation below.

## Stage 6 — automatic coordinator

- Deterministic fake-timer tests cover no startup work, 2,999/3,000 ms, duplicate coalescing, changed-body debounce, unchanged-body no-retry, A→B/A→B→A, metadata ordering, own-write plus user edit, manual/settings/lifecycle invalidation, and session-only state.
- Real Obsidian request count and event ordering were deferred at this gate and passed in the final Stage 9 owner attestation below.

## Stage 7 — lifecycle and UI

- Composition/UI tests cover one command, five event routes, one settings tab with exactly four controls, masked key/disclosure, four-key persistence, sanitized notices, no startup work, and unload disposal.
- Ordered immutable settings snapshots prevent an older save from restoring a cleared key.

## Stage 8 — hardening

- Privacy canaries cover note parsing through request/log/notice seams.
- Source-aware Vault modification state closes the asynchronous external-modify gap while preserving editor authority after editor observations.
- Metadata is trusted only when its source text matches authoritative raw text; catalog construction is metadata-only, bounded, cached, and incrementally updated.
- Provider parsing rejects incomplete/refused/ambiguous envelopes and suppresses late timeout/unload settlements.
- Required race, privacy, malformed-input, folder lifecycle, large-catalog, and mobile-bundle static tests are retained.
- The approved narrow public-API final-check/`processFrontMatter` micro-race remains.

## Stage 9 — release candidate evidence

### Automated preparation

- Release workflow publishes only `main.js` and `manifest.json` after clean checks, build, exact-tag validation, and release creation.
- Release validator checks manifest/package/version consistency, exact tag format, source-map absence, and runtime imports; only documented Obsidian/CodeMirror/Lezer families are allowed.
- README and `docs/manual-acceptance.md` cover setup, four settings, provider/privacy/credential behavior, limits, retry behavior, all eleven acceptance criteria, compatibility, mobile, and sign-off.

### Focused simplicity cleanup

- Removed dead coordinator fields, unused snapshot fields/API remnants, speculative logger metadata, and a duplicate failure-code union.
- Renamed the provider response constant to state its byte unit.
- Final writer planning now excludes both inline and frontmatter duplicates; red/green adapter regressions cover all-inline no-op and mixed inline/new output.
- Release tests now allow the manual record to be completed, derive fixture tags from the manifest version, and always delete temporary directories.
- Contributor guide, implementation plan, manual checklist, and this ledger were condensed while retaining product authority, decisions, gates, and required evidence.
- Targeted cleanup tests passed (adapter, coordinator, pipeline, domain, lifecycle, and release suites).
- Final `npm run check` passed: 10 files, 158 tests, strict typecheck, zero-warning lint.
- `npm run test:coverage` passed: 94.85% statements/lines, 86.51% branches, 96.51% functions.
- `npm run build`, exact `0.1.0` release validation, and `npm audit --omit=dev` passed.
- Built `main.js` is 23,752 bytes, has no source-map marker, and requires only `obsidian`.
- Fresh-context cleanup review found no remaining blocker after the mixed inline-tag writer fix and release-checklist correction.

### Manual acceptance

- Owner attestation dated 2026-07-31 records the complete `manual-acceptance.md` checklist as passed using candidate `0.1.0` assets in a disposable vault and disposable restricted OpenAI account.
- AC1–AC11 passed, including Properties, semantic preservation, native tag search, provider failures, stale delayed responses, own-write handling, exclusions, request privacy, and sanitized logs/notices.
- Real request shape/count/bounds, approximately three-second debounce, usually-within-six-second success, lifecycle/settings races, and no-startup behavior passed.
- Obsidian 1.5.7, latest stable 1.13.4, desktop mobile emulation, physical iOS, and physical Android passed. Specific physical device/OS versions were not retained; the owner attests both platforms completed the required flows.
- The owner acknowledged the accepted public-API final-check/`processFrontMatter` micro-race and approved release.
- Sensitive captures, note contents, and credentials were not committed; the checklist itself is the durable owner-attestation record.

### Result

All Stage 9 automated and manual gates have evidence. Independent source/bundle review is clean, and version `0.1.0` is approved for an exact-version GitHub tag and release.
