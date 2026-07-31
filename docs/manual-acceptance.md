# Mindr Auto Tag — manual release acceptance

Use only candidate `main.js` and `manifest.json` in a disposable vault with a disposable restricted OpenAI key. Check an item only after performing it and add dated evidence. Never paste the key.

Overall status: **Unverified**

## Environment

- Version and exact tag: `__________`
- Tester/date: `__________`
- Vault and evidence location: `__________`
- Desktop OS/device: `__________`
- Obsidian 1.5.7 result: `__________`
- Latest stable result: `__________`
- Mobile emulation: `__________`
- Physical iOS/Android device: `__________`
- Network conditions/account: `__________`

## Preflight

- [ ] From a clean install, `npm ci`, `npm run check`, `npm run test:coverage`, `npm run build`, exact-tag release validation, and `npm audit --omit=dev` pass.
- [ ] Bundle inspection finds no source map, Node/Electron runtime import, or external runtime dependency outside documented Obsidian families.
- [ ] Only `main.js` and `manifest.json` are installed; the plugin enables and reloads without console errors.
- [ ] Load/reload, entering a key, and enabling automation do not modify, schedule, or request existing notes.

Evidence: `__________`

## Product acceptance

### AC1. Eligible note auto-tags
- [ ] An untagged 50+ non-whitespace-character insurance note makes no request before about 3 seconds, then exactly one request and receives one to three relevant tags without approval.

### AC2. Standard tags property
- [ ] Generated tags appear as ordinary values in Obsidian Properties.

### AC3. Existing data is preserved
- [ ] Manual tagging preserves existing tag spelling, aliases, nested/unrelated properties, and the body byte-for-byte, with no case-only duplicate.

### AC4. Tagged notes are skipped automatically
- [ ] Editing a frontmatter-tagged note and an inline-tagged note causes no automatic request or write.

### AC5. Manual tagging works on tagged notes
- [ ] The command is available only for an active Markdown view, merges missing tags into an already-tagged note, and reports `No new tags to add.` without rewriting a no-op.

### AC6. Provider failure is non-mutating
- [ ] Invalid-key and offline tests show sanitized notices, leave checksums unchanged, do not auto-retry the unchanged body, and remain manually retryable.

### AC7. Obsolete responses cannot write
- [ ] Separate delayed-response runs for body edit, rename, delete, and unload produce no obsolete write or late notice; a changed body receives a fresh full debounce.

### AC8. Own writes do not retrigger
- [ ] A generated frontmatter event causes no second request, while an immediate real user edit is still observed.

### AC9. Automatic boundaries hold
- [ ] A 49-character note and notes in excluded folders/descendants make no request; a similarly prefixed folder remains eligible.

### AC10. Logs and notices remain private
- [ ] Sentinels in title, path, body, frontmatter, key, and malformed provider output never appear in console/notices; safe codes distinguish required failure categories.

### AC11. Native search works
- [ ] Native tag search/Tags view finds and opens an automatically tagged note.

Acceptance evidence (request traces, screenshots, diffs, checksums): `__________`

## Lifecycle and settings

- [ ] Exactly four settings appear with correct defaults; the key is masked and the disclosure accurately names OpenAI, external processing, unencrypted local storage, config-folder sync risk, and no telemetry.
- [ ] Disabling automation, removing the key, or adding an exclusion while pending/in flight prevents later automatic work as applicable.
- [ ] Duplicate editor/Vault/Sync-like bursts coalesce; A→B→A cannot apply old A; title/frontmatter-only changes invalidate without retry.
- [ ] Repeated manual commands and manual-during-automatic allow only newest work to write.
- [ ] File/folder rename/delete and unload cancel obsolete descendant work; reload starts with empty in-memory processing state.
- [ ] Plugin data contains only the four settings—no processing state, retry queue, analytics, or telemetry.

Evidence: `__________`

## Request, performance, and compatibility

- [ ] Redacted inspection confirms the fixed OpenAI model, low reasoning, `store: false`, and only basename, body without frontmatter, assigned tags, starter tags, and bounded vault tag strings.
- [ ] No path, unrelated frontmatter, tag counts/source associations, linked content, attachment, cache object, or unrelated setting crosses the transport seam.
- [ ] Body, vocabulary, one-to-three-tag output, whole-response validation, 30-second logical timeout, and no-late-settlement limits behave as documented.
- [ ] Editing stays responsive; idle detection is about 3 seconds and normal success is usually visible within 6 seconds.
- [ ] AC1–AC11 pass on Obsidian 1.5.7 and latest stable.
- [ ] Mobile emulation and one physical mobile device pass load, settings, manual, automatic, stale, unload, Properties/search behavior; no Node/Electron dependency is observed.

Evidence: `__________`

## Sign-off

- [ ] The accepted lack of atomic compare-and-swap between the final body check and `processFrontMatter` is understood.
- [ ] Every required item has dated passing evidence; none remains failed or unverified.
- [ ] Independent final source and production-bundle review has no unresolved blocker.
- [ ] Release tag exactly matches the manifest version without `v`.

Release decision: **Unverified / do not release**

Tester/sign-off/date: `__________`
