# Mindr Auto Tag — contributor guide

Mindr Auto Tag is a small Obsidian plugin. Keep it small. Product behavior is documented in `README.md`; fixed provider and safety decisions live in `docs/decisions.md`.

## Scope

The plugin automatically tags eligible untagged Markdown notes and provides one manual command. It has exactly seven settings: API key, automatic tagging, maximum tags, starter tags, blocked tags, additional instructions, and excluded folders.

Do not add bulk/startup tagging, retries or persisted processing state, automatic retagging, existing-tag management, multiple providers/models/endpoints, settings beyond those seven, configurable limits beyond maximum generated tags, approval UI, content-generation features, attachments, analytics, backup, export, or sync features.

## Design

- Keep `src/main.ts` as the composition root.
- Keep deterministic policy free of Obsidian imports.
- Use one `TaggingPipeline` for request, validation, freshness, and writing.
- Route editor and Vault events through `AutoTagCoordinator`.
- Keep YAML, provider envelopes, metadata authority, and race handling inside their adapters.
- Avoid speculative abstractions and runtime dependencies.
- Production code must remain mobile-compatible with no Node or Electron runtime dependency.

## Safety and privacy

- Validate the complete provider response before mutation.
- Merge only through a synchronous `FileManager.processFrontMatter` callback. Preserve existing tags, unrelated frontmatter, and the note body.
- Compare tags case-insensitively and do not write a no-op.
- Re-read before apply and reject stale, renamed, deleted, unloaded, or superseded work.
- Serialize per-file applies. Keep generations, attempts, timers, and queues memory-only.
- Full-snapshot identity and automatic body identity are separate concepts.
- Recheck settings and lifecycle after asynchronous boundaries.
- Trust inline-tag metadata only when it matches the authoritative raw note.
- Never retry an unchanged automatic body during a session.
- Loading or enabling the plugin must not schedule notes or issue requests.
- Provider input is limited to basename, bounded body without frontmatter, assigned tags, the maximum tag count, starter tags, blocked tags, bounded additional instructions, and bounded vault tag strings.
- Never log credentials, note identity/content, prompts, request bodies, raw responses, or raw exceptions. No telemetry.
- The API key is stored in local plugin settings without plugin encryption and may be copied by vault-configuration sync.

Obsidian has no public compare-and-swap joining the final body check to `processFrontMatter`; a narrow external-write micro-race remains accepted. Fail closed when uncertain.

## Development

For behavior changes, add or update a focused test. Preserve user changes and do not commit generated/local files. Do not commit, push, tag, or publish unless explicitly asked.

```sh
npm ci
npm run check
npm run build
```

`npm run check` runs typechecking, linting, and the focused test suite. Releases are automated by pushing an exact unprefixed version tag; the release workflow rebuilds, validates, and publishes `main.js` and `manifest.json`.
