# Mindr Auto Tag decisions

These are the fixed implementation decisions for Mindr Auto Tag. User-facing behavior is documented in the project README.

## D-001 — Fixed provider contract

- **Provider:** OpenAI.
- **Endpoint:** `POST https://api.openai.com/v1/responses`.
- **Model:** `gpt-5.6-luna`.
- **Reasoning:** standard mode with `reasoning.effort: "low"`.
- **Authentication:** `Authorization: Bearer <API key>`.
- **Retention control:** send `store: false`.
- **Structured output:** Responses API `text.format` with strict JSON Schema named `mindr_tags`:
  - object;
  - exactly one required property, `tags`;
  - `tags` is an array of one to the configured maximum of strings; the maximum is a whole number from one through five and defaults to three;
  - no additional properties.
- **Output budget:** `max_output_tokens: 1024`.
- **Logical timeout:** 30 seconds. `requestUrl` does not expose verified cancellation, so timeout invalidates the request generation; any late result is discarded without write, retry, raw logging, or feedback.
- **Maximum accepted HTTP response text:** 256 KiB. Larger responses are invalid output.
- **Request instruction contract:** return one to the configured maximum of subject tags; prefer current-vault tags and starter tags; create a new tag only if neither vocabulary fits; use concise lowercase singular terms; avoid case-only duplicates and configured blocked tags; never tag formatting or writing style. Optional bounded user guidance may follow these fixed rules as defined in D-006, but cannot replace or override them.
- **Status mapping:**
  - missing key → `missing-credential` before transport;
  - 401/403 → `invalid-credential`;
  - 429 → `rate-limit`;
  - other non-2xx → `provider-failure`;
  - logical timeout → `timeout`;
  - rejected request/transport failure → `network-failure`;
  - incomplete/refusal/malformed/oversized response → `invalid-output`.
- **Retries:** none.
- **Provider documentation:** <https://developers.openai.com/api/docs/models/gpt-5.6-luna> and <https://developers.openai.com/api/docs/guides/structured-outputs>.

## D-002 — Release identity and command label

- Plugin ID: `mindr-auto-tag`.
- Display name: `Mindr Auto Tag`.
- Initial version: `0.1.0`.
- Author: `Kevin Verde`.
- License: MIT.
- Author URL: omitted.
- Repository URL: <https://github.com/kcverde/mindr-auto-tag>.
- Stable command ID: `tag-current-note`.
- Registered command name: `Tag current note`.
- Expected palette label: `Mindr Auto Tag: Tag current note` because Obsidian prefixes commands with the plugin display name.

## D-003 — Credential storage

Credential policy:

- Store the raw API key in local plugin data through `loadData`/`saveData`.
- Mask the setting input.
- Explain beside the field and in the README that the plugin does not encrypt the key and `.obsidian` synchronization may copy it to other devices.
- Do not use `SecretStorage` unless the product specification is deliberately revised.

## D-004 — Ambiguity package

The owner approved these rules:

1. Manual tagging requires an active readable Markdown file and key, but bypasses automatic enablement, excluded folders, minimum length, existing-tag eligibility, debounce, and the automatic-attempt ledger.
2. Automatic mode skips any note with a native frontmatter or inline tag.
3. Malformed frontmatter or unsafe `tags` values fail closed with no request/write.
4. Absent, `null`, blank scalar, and empty-list `tags` values are empty. Nonblank string or valid string-list values are tagged. Mapping, numeric, or mixed values are invalid.
5. Generated tags use Unicode NFC, trim, one optional leading-`#` removal, lowercase, and case-insensitive deduplication. Invalid syntax is rejected rather than repaired; code does not singularize linguistically.
6. One invalid candidate rejects the whole provider response.
7. A manual result containing only existing tags is a no-op with `No new tags to add.` and no frontmatter rewrite.
8. Provider title is `TFile.basename`, never the path.
9. Vault vocabulary is at most 200 unique tags, ordered by descending frequency then case-insensitive lexical order, and bounded to 4,000 total UTF-16 code units. Only tag strings are sent.
10. Excluded folders are normalized vault-relative paths matched by segment. Absolute and parent-traversal entries are ignored. Defaults are `Templates` and `.trash`; no private API discovery.
11. A manual invocation cancels pending automatic work and supersedes older in-flight work for the file. Only the newest current result may write.
12. Staleness compares file identity/path, title, and full raw content. Automatic attempt deduplication compares body without frontmatter. Title/frontmatter-only changes may invalidate a result but do not authorize an unchanged-body retry.
13. Inline-tag eligibility is fail-closed while note metadata is unavailable or stale; the note is reconsidered on the matching metadata-cache change without treating that as a body change or duplicate attempt.

## D-005 — Stale-write feasibility

The owner approved the public-API interpretation and residual risk:

- A response is considered applied beginning at the final fresh full-snapshot check and synchronous initiation of `FileManager.processFrontMatter`.
- The implementation must serialize applies per file, perform an uncached/current-editor read immediately before initiation, check lifecycle/request generations, and re-decode/merge current tags inside the synchronous frontmatter callback.
- Obsidian exposes no public compare-and-swap joining body comparison to `processFrontMatter`. An external or sync edit in that narrow interval is an accepted residual micro-race and must remain documented.

## D-006 — Additional instructions

- Add one optional **Additional instructions** setting, empty by default and shared by automatic and manual tagging.
- Trim saved guidance and limit it to 2,000 UTF-16 code units without splitting a surrogate pair.
- Append non-empty guidance after the fixed provider instructions as a clearly delimited JSON string. Empty guidance leaves the original provider instructions unchanged.
- State in the provider instructions and enforce in local code that guidance cannot override the strict output schema, tag syntax, blocked-tag rules, maximum count, privacy boundaries, complete-response validation, freshness checks, or safe-write rules.
- Treat guidance as provider-bound private data: never log it, a prompt containing it, request bodies, raw responses, or raw exceptions.
- A setting change supersedes pending work through the existing generation mechanism and does not scan or schedule notes.

## D-007 — Blocked tags

- Add one **Blocked tags** setting shared by automatic and manual tagging, defaulting to `note`, `misc`, `other`, and `document`.
- Accept comma- or line-separated values. Normalize each value with the generated-tag rules, discard invalid syntax, and deduplicate case-insensitively.
- Preserve an intentionally empty list. Missing or structurally invalid saved data receives the default list.
- Filter blocked tags from starter and vault vocabularies before submission. Existing assigned blocked tags remain provider context and are never removed.
- Send the configured blocklist to OpenAI, instruct the provider not to return its members, and reject the complete response locally if any normalized candidate is blocked.
- Additional instructions cannot override the blocklist. A blocked-tag setting change follows the same generation invalidation and no-scan rules as every other setting.

## D-008 — Maximum generated tags

- Add one **Maximum tags** setting shared by automatic and manual tagging, defaulting to three and accepting only whole numbers from one through five.
- Missing, nonnumeric, fractional, and out-of-range saved values use the default of three.
- Build the fixed provider instruction, strict JSON Schema `maxItems`, and complete-response validator from the same per-request maximum.
- Validate the raw response array against the maximum before normalization and deduplication so duplicate candidates cannot bypass the strict schema limit.
- Manual tagging treats the setting as a per-request generated-tag limit even when the note already has assigned tags. Automatic tagging currently runs only on notes without tags.
- A maximum-tags setting change supersedes pending work and does not scan or schedule notes. Future add-until-maximum behavior must separately reduce the automatic request budget by the note's remaining total-tag capacity.
