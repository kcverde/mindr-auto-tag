# Mindr Auto Tag — manual release acceptance

Use only candidate `main.js` and `manifest.json` in a disposable vault with a disposable restricted OpenAI key. Check an item only after performing it and add dated evidence. Never paste the key.

Overall status: **Verified — passed 2026-07-31**

## Environment

- Version and exact tag: `0.1.0` (`0c443a2` candidate source; tag created after sign-off)
- Tester/date: Kevin Verde, 2026-07-31
- Vault and evidence: disposable acceptance vault; owner attestation recorded here; sensitive captures were not committed
- Desktop OS/device: macOS 26.5.2, MacBook Pro (Mac15,6), Apple M3 Pro
- Minimum Obsidian version: 1.5.7 — passed
- Latest stable Obsidian version: 1.13.4 — passed
- Mobile emulation: Obsidian 1.13.4 — passed
- Physical mobile: iOS and Android — passed; specific device/OS versions were not retained
- Network/account: normal network conditions and a disposable restricted OpenAI account; credential not recorded in evidence

## Preflight

- [x] From a clean install, `npm ci`, `npm run check`, `npm run test:coverage`, `npm run build`, exact-tag release validation, and `npm audit --omit=dev` passed.
- [x] Bundle inspection found no source map, Node/Electron runtime import, or external runtime dependency outside documented Obsidian families.
- [x] Only `main.js` and `manifest.json` were installed; the plugin enabled and reloaded without console errors.
- [x] Load/reload, entering a key, and enabling automation did not modify, schedule, or request existing notes.

Evidence: owner attestation, 2026-07-31; automated command results are also recorded in `stage-evidence.md`.

## Product acceptance

### AC1. Eligible note auto-tags
- [x] An untagged 50+ non-whitespace-character insurance note made no request before about 3 seconds, then exactly one request and received one to three relevant tags without approval.

### AC2. Standard tags property
- [x] Generated tags appeared as ordinary values in Obsidian Properties.

### AC3. Existing data is preserved
- [x] Manual tagging preserved existing tag spelling, aliases, nested/unrelated properties, and the body byte-for-byte, with no case-only duplicate.

### AC4. Tagged notes are skipped automatically
- [x] Editing a frontmatter-tagged note and an inline-tagged note caused no automatic request or write.

### AC5. Manual tagging works on tagged notes
- [x] The command was available only for an active Markdown view, merged missing tags into an already-tagged note, and reported `No new tags to add.` without rewriting a no-op.

### AC6. Provider failure is non-mutating
- [x] Invalid-key and offline tests showed sanitized notices, left checksums unchanged, did not auto-retry the unchanged body, and remained manually retryable.

### AC7. Obsolete responses cannot write
- [x] Separate delayed-response runs for body edit, rename, delete, and unload produced no obsolete write or late notice; a changed body received a fresh full debounce.

### AC8. Own writes do not retrigger
- [x] A generated frontmatter event caused no second request, while an immediate real user edit was still observed.

### AC9. Automatic boundaries hold
- [x] A 49-character note and notes in excluded folders/descendants made no request; a similarly prefixed folder remained eligible.

### AC10. Logs and notices remain private
- [x] Sentinels in title, path, body, frontmatter, key, and malformed provider output never appeared in console/notices; safe codes distinguished required failure categories.

### AC11. Native search works
- [x] Native tag search/Tags view found and opened an automatically tagged note.

Acceptance evidence: owner attestation, 2026-07-31; request counts, timing, Properties, diffs/checksums, privacy inspection, and native search all passed in the disposable vault.

## Lifecycle and settings

- [x] Exactly four settings appeared with correct defaults; the key was masked and the disclosure accurately named OpenAI, external processing, unencrypted local storage, config-folder sync risk, and no telemetry.
- [x] Disabling automation, removing the key, or adding an exclusion while pending/in flight prevented later automatic work as applicable.
- [x] Duplicate editor/Vault/Sync-like bursts coalesced; A→B→A could not apply old A; title/frontmatter-only changes invalidated without retry.
- [x] Repeated manual commands and manual-during-automatic allowed only newest work to write.
- [x] File/folder rename/delete and unload cancelled obsolete descendant work; reload started with empty in-memory processing state.
- [x] Plugin data contained only the four settings—no processing state, retry queue, analytics, or telemetry.

Evidence: owner attestation, 2026-07-31; all lifecycle/settings scenarios passed.

## Request, performance, and compatibility

- [x] Redacted inspection confirmed the fixed OpenAI model, low reasoning, `store: false`, and only basename, body without frontmatter, assigned tags, starter tags, and bounded vault tag strings.
- [x] No path, unrelated frontmatter, tag counts/source associations, linked content, attachment, cache object, or unrelated setting crossed the transport seam.
- [x] Body, vocabulary, one-to-three-tag output, whole-response validation, 30-second logical timeout, and no-late-settlement limits behaved as documented.
- [x] Editing stayed responsive; idle detection was about 3 seconds and normal success was usually visible within 6 seconds.
- [x] AC1–AC11 passed on Obsidian 1.5.7 and latest stable 1.13.4.
- [x] Mobile emulation plus physical mobile devices on iOS and Android passed load, settings, manual, automatic, stale, unload, Properties/search behavior; no Node/Electron dependency was observed.

Evidence: owner attestation, 2026-07-31; desktop minimum/latest, mobile emulation, iOS, and Android passed.

## Sign-off

- [x] The accepted lack of atomic compare-and-swap between the final body check and `processFrontMatter` is understood.
- [x] Every required item has dated passing evidence; none remains failed or unverified.
- [x] Independent final source and production-bundle review has no unresolved blocker.
- [x] Release tag exactly matches the manifest version without `v`.

Release decision: **Approved for 0.1.0 release**

Tester/sign-off/date: Kevin Verde, 2026-07-31
