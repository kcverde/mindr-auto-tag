# Mindr Auto Tag — contributor guide

Mindr Auto Tag is one small Obsidian community plugin. Prefer the simplest implementation that preserves notes, privacy, and race safety.

## Sources of truth

Before changing code, read:

1. `docs/OBSIDIAN_PLUGIN_SPEC.md` — product behavior.
2. `docs/decisions.md` — approved provider and ambiguity decisions.
3. `docs/OBSIDIAN_PLUGIN_IMPLEMENTATION_PLAN.md` — current stage and release gate.
4. `docs/stage-evidence.md` — evidence only.

Never use requirements from the separate Mindr MVP product. Current official Obsidian documentation controls API details and compatibility. Ask the owner when product requirements and supported APIs cannot be reconciled.

Authority order: current user instruction, plugin spec, decisions, implementation plan, this guide, official Obsidian docs, existing conventions.

## Working protocol

- Work only on the first non-complete stage unless the user explicitly authorizes broader work.
- State the goal and validation contract before editing.
- For behavior changes, add the smallest failing test first.
- Run targeted checks, then `npm run check`; inspect behavior and generated artifacts.
- Record only checks actually performed in `docs/stage-evidence.md`.
- Do not mark a stage complete until all exit criteria have evidence.
- Do not commit, push, publish, or release unless explicitly asked.
- Preserve unrelated user changes. Generated `main.js`, lockfile internals, coverage, and local vault data are not hand-edited.

## Scope

Build only automatic and manual AI tagging described by the plugin spec. Do not add bulk/startup tagging, retries or persisted processing state, automatic retagging, tag management/provenance, multiple providers/models/endpoints, extra settings, configurable limits, approval UI, custom editors, capture/search/summary/reminder features, attachment or linked-note analysis, analytics, backup, export, or sync features.

Exactly four settings exist: API key, automatic tagging, starter tags, and excluded folders. The only command is ID `tag-current-note`, name `Tag current note`, with no default hotkey.

## Design

- Keep `src/main.ts` as a composition root.
- Keep deterministic rules in Obsidian-free domain modules.
- Use one shared `TaggingPipeline` for request, validation, freshness, and write sequencing.
- Route editor/vault observations through one `AutoTagCoordinator`.
- Hide YAML, provider envelopes, metadata authority, and race guards inside cohesive adapters.
- Add a port only where production and tests genuinely vary.
- Prefer explicit domain types and closed outcomes; avoid generic managers, wrappers, and speculative abstractions.
- Production code must remain browser/mobile compatible with no Node or Electron runtime dependency.

## Data safety

Every write path must preserve these invariants:

1. Validate the complete provider response and every tag before mutation.
2. Write only through `FileManager.processFrontMatter` with a synchronous callback.
3. Merge only; preserve existing tags, spelling, unrelated frontmatter, and note body.
4. Do not create frontmatter until at least one valid missing tag exists.
5. Compare tags case-insensitively; never write a no-op.
6. Re-read immediately before apply; reject stale, renamed, deleted, or unloaded work.
7. Keep per-file generations and serialized applies so older work cannot win.
8. Mark an automatic body attempted immediately before its single request; never retry unchanged content during the session.
9. Keep timers, generations, attempts, and queues memory-only; unload clears/invalidate them.
10. Do not blindly suppress the next path event after an own write.
11. Loading/enabling must not schedule notes or issue requests.

The public API cannot atomically compare body content with `processFrontMatter`; `docs/decisions.md` records the accepted final-check/apply micro-race. Fail closed when uncertain.

## Privacy

Provider input may contain only:

- note basename/title, never path;
- body without frontmatter, bounded to 100,000 characters;
- tags assigned to that note;
- configured starter tags;
- a bounded list of vault tag strings.

Never send frontmatter properties, paths, tag frequencies/source associations, linked contents, attachments, cache objects, or unrelated settings. Never log credentials, headers, note identity/content, prompts, request bodies, raw responses, raw exceptions, or arbitrary provider strings. Convert failures immediately to closed safe codes. Notices are short and sanitized. No telemetry.

Store the raw API key through plugin settings exactly as approved: masked in UI, not encrypted by the plugin, and disclosed as potentially copied by vault-configuration sync. Do not switch to secret storage without a product decision.

## Obsidian behavior

- Use `this.app` and lifecycle-owned event registration.
- Use `workspace.on('editor-change')` and `vault.on('modify')`; coalesce them in the coordinator.
- Active editor content is authoritative unless a Vault-origin modification is pending; then use a fresh Vault read.
- Metadata cache may supply inline-tag state and vocabulary but is never sole freshness authority.
- Use metadata only—not note bodies—to build vault vocabulary.
- Do not use private APIs or desktop-only dependencies.
- Use native settings controls and concise sentence-case copy.

Automatic mode requires enabled automation, key, Markdown, safe frontmatter, non-excluded path, 50 non-whitespace body characters, no native tags, known metadata, and an unattempted body; delay is 3,000 ms. Manual mode is immediate and bypasses automatic enablement, exclusions, minimum length, existing-tag eligibility, debounce, and the automatic-attempt ledger. The newest manual invocation supersedes older work for that file.

## Tests and commands

Retain named coverage for debounce 2,999/3,000 ms, duplicate events, edits during requests, A→B→A, rename/delete/unload, own write plus user edit, manual/automatic ordering, settings changes in flight, unchanged-body failure deduplication, reload, privacy canaries, frontmatter preservation, and no startup scan.

Use strict TypeScript, exhaustive closed-outcome switches, `unknown` narrowing at trust boundaries, and no `any` in production.

```sh
npm ci
npm run typecheck
npm run lint
npm run test
npm run test:coverage
npm run build
npm run check
npm run validate:release -- --tag <manifest-version>
```

Real Obsidian/provider/mobile checks are recorded only when actually performed in a disposable vault with a disposable restricted key.
