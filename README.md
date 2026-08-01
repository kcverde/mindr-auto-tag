# Mindr Auto Tag

Mindr Auto Tag adds one to the configured maximum of useful AI-generated tags to eligible untagged Markdown notes after three seconds of inactivity. The maximum defaults to three and can be set from one through five. Tags are merged into Obsidian's native `tags` property and remain ordinary user-managed tags.

The plugin uses one fixed hosted provider: OpenAI's Responses API with `gpt-5.6-luna`, low reasoning, and structured output. An internet connection and OpenAI API key are required for tagging.

## Install

A release contains two required assets:

- `main.js`
- `manifest.json`

For manual installation, create `<vault-config>/plugins/mindr-auto-tag/`, copy both files into it, reload Obsidian, and enable **Mindr Auto Tag** under **Settings → Community plugins**. No `styles.css` is required.

## Setup and settings

Open **Settings → Mindr Auto Tag**. The plugin has exactly seven settings:

1. **API key** — OpenAI API key. The input is masked.
2. **Automatic tagging** — enabled by default.
3. **Maximum tags** — maximum generated per request, defaulting to `3` and constrained to a whole number from `1` through `5`.
4. **Starter tags** — editable preferred vocabulary, initially `home`, `insurance`, `finance`, `health`, `travel`, `work`, `vehicle`, and `reference`.
5. **Blocked tags** — comma- or line-separated tags the plugin must never add, initially `note`, `misc`, `other`, and `document`. Existing tags are never removed.
6. **Additional instructions** — optional tagging guidance sent to OpenAI, empty by default and limited to 2,000 UTF-16 characters. It cannot replace Mindr's safety, privacy, validation, or write rules.
7. **Excluded folders** — comma- or line-separated vault-relative folders and descendants, initially `Templates` and `.trash`. Nonstandard template/trash locations must be entered manually.

Changing settings does not scan or schedule existing notes. Entering a key or turning automatic tagging on only affects later note edits.

## Automatic tagging

A note is automatically eligible only when it:

- is Markdown;
- is outside excluded folders;
- has at least 50 non-whitespace body characters;
- has no native frontmatter or inline tag;
- has safely readable frontmatter;
- has automatic tagging enabled and an API key configured; and
- has a body not already attempted automatically during this plugin session.

After 3,000 ms without a change, the plugin makes one request. It validates the full result, re-reads the note, rejects stale work, and merges only missing tags through Obsidian's frontmatter-processing API. It never removes tags or intentionally changes the body. Failures and invalid output leave the note unchanged. No automatic retry occurs for the same unchanged body during that session.

Loading the plugin does not automatically tag or schedule the existing vault. Once any tag exists, automatic tagging stops for that note.

## Manual command

Run **Mindr Auto Tag: Tag current note** to tag the active Markdown note immediately. Manual tagging works while automatic tagging is off and on short, excluded, or already-tagged notes. It still requires an API key, validates output, preserves existing data, and rejects stale responses.

The newest manual invocation supersedes older work for that file. If every generated tag already exists, the plugin shows `No new tags to add.` without rewriting the file. The manual command is the retry and retagging workflow.

## Hosted AI, privacy, and credential storage

For each request, the plugin sends only:

- note basename/title, never its vault path;
- body without frontmatter, limited to the first 100,000 UTF-16 characters;
- tags assigned to that note;
- configured starter tags;
- configured blocked tags;
- configured additional instructions, when non-empty, bounded to 2,000 UTF-16 code units; and
- up to 200 tag strings already used in the vault, bounded to 4,000 UTF-16 code units.

It does **not** send paths, unrelated frontmatter, tag frequencies or source-note associations, attachments, linked-note contents, cache objects, or unrelated settings. Requests set OpenAI `store: false`. Review the [`gpt-5.6-luna` model documentation](https://developers.openai.com/api/docs/models/gpt-5.6-luna) and OpenAI's [API data controls and retention documentation](https://developers.openai.com/api/docs/guides/your-data).

The API key is stored in the plugin's local settings data. It is **not encrypted by the plugin**. Obsidian Sync or another mechanism that synchronizes the vault configuration folder may copy plugin settings, including the key, to other devices.

Mindr has **no analytics or telemetry**. It does not log note content, titles, paths, prompts, request bodies, raw provider responses, credentials, or raw exceptions.

## Limits and failure behavior

- Idle delay: 3 seconds.
- Automatic minimum: 50 non-whitespace body characters.
- Submitted body maximum: 100,000 characters.
- Additional instructions maximum: 2,000 characters.
- Generated tags: 1–5, with a configurable default maximum of 3.
- Vault vocabulary: at most 200 tags and 4,000 total characters.
- Provider timeout: 30 seconds.
- Automatic requests: one per unchanged untagged body per plugin session; no retries.

Concise notices report success or sanitized failure categories. Invalid credentials, rate limits, network/provider failures, timeouts, invalid model output, stale notes, and unsafe reads/writes never cause a partial tag write. Retry explicitly with **Tag current note**, or edit the body to create a new automatic state.

## Non-goals

Mindr Auto Tag does not provide bulk/startup tagging, automatic retries or persistent queues, automatic retagging, existing-tag provenance/history/removal/replacement/management, multiple providers/models/endpoints, configurable timing/content limits, suggestion approval, custom editors, capture/search/title/summary/reminder features, attachment/PDF/image/OCR/linked-note analysis, analytics, backup, export, or synchronization.

## Development

Requirements: current LTS Node.js and npm.

```sh
npm ci
npm run check
npm run build
```

For watch builds, run `npm run dev`. Generated `main.js` is a release artifact and must not be hand-edited.

To release a patch, run `npm version patch && git push --follow-tags` (use `minor` or `major` when appropriate). The unprefixed version tag triggers the automated release workflow, which publishes only `main.js` and `manifest.json`.

## License

MIT
