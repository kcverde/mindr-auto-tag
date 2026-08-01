# Mindr Auto Tag

Mindr Auto Tag adds useful AI-generated tags to eligible Obsidian notes after three seconds of inactivity. It writes to Obsidian's native `tags` property and never removes existing tags.

The plugin uses OpenAI's Responses API with `gpt-5.6-luna`, low reasoning, structured output, and `store: false`. An internet connection and OpenAI API key are required.

## Install

### BRAT

1. Install and enable [BRAT](https://github.com/TfTHacker/obsidian42-brat) from Obsidian's Community plugins.
2. Run **BRAT: Plugins: Add a beta plugin for testing (with or without version)** from the command palette.
3. Enter `https://github.com/kcverde/mindr-auto-tag`.
4. Choose the latest release.
5. Enable **Mindr Auto Tag** under **Settings → Community plugins**.

### Manual

Download `main.js` and `manifest.json` from the [latest release](https://github.com/kcverde/mindr-auto-tag/releases/latest). Copy them to `<vault-config>/plugins/mindr-auto-tag/`, reload Obsidian, and enable the plugin. No `styles.css` is required.

## Settings

Open **Settings → Mindr Auto Tag**.

| Setting | Default | Purpose |
|---|---|---|
| API key | Empty | OpenAI API key; input is masked. |
| Automatic tagging | On | Tags eligible notes after inactivity. |
| Maximum tags | `3` | Generated per request; accepts `1`–`5`. |
| Starter tags | `home, insurance, finance, health, travel, work, vehicle, reference` | Preferred vocabulary. |
| Blocked tags | `note, misc, other, document` | Tags the plugin must never add. |
| Additional instructions | Empty | Optional guidance sent to OpenAI; limited to 2,000 UTF-16 code units. |
| Excluded folders | `Templates, .trash` | Vault-relative folders and descendants excluded from automatic tagging. |

Changing settings cancels pending work but does not scan or schedule existing notes.

## Behavior

Automatic tagging requires a Markdown note that:

- is outside excluded folders;
- has at least 50 non-whitespace body characters;
- has safely readable frontmatter and no assigned frontmatter or inline tags;
- has automatic tagging enabled and an API key; and
- has not already been attempted with the same body during this plugin session.

After three seconds without a change, Mindr makes one request. It validates the complete response, re-reads the note, rejects stale or superseded work, and merges only missing tags. Loading or enabling the plugin never schedules existing notes, and automatic failures are not retried for an unchanged body.

Run **Mindr Auto Tag: Tag current note** for manual tagging. The command works on short, excluded, or already-tagged Markdown notes and while automatic tagging is off. It still requires an API key and all validation and stale-write safeguards. If every generated tag already exists, the note is not rewritten.

## Privacy and safety

Each request sends only:

- note basename, never its vault path;
- body without frontmatter, limited to 100,000 UTF-16 code units;
- assigned tags, starter tags, and blocked tags;
- additional instructions, when present; and
- up to 200 vault tag strings, limited to 4,000 UTF-16 code units.

Mindr does not send unrelated frontmatter, paths, tag frequencies, source-note associations, attachments, linked notes, or cache objects. It has no telemetry and does not log credentials, note identity or content, prompts, request bodies, raw responses, or raw exceptions.

The API key is stored in local plugin settings without plugin encryption. Synchronizing the vault configuration folder may copy it to other devices.

Responses are limited to 256 KiB and requests time out logically after 30 seconds. Invalid credentials, provider failures, malformed output, stale notes, and unsafe reads or writes never cause a partial tag write. Obsidian has no public compare-and-swap joining the final content check to `processFrontMatter`, so a narrow external-write micro-race remains.

See OpenAI's [`gpt-5.6-luna` documentation](https://developers.openai.com/api/docs/models/gpt-5.6-luna) and [API data controls](https://developers.openai.com/api/docs/guides/your-data).

## Non-goals

Mindr does not provide bulk/startup tagging, automatic retries, persistent queues, automatic retagging, existing-tag management, multiple providers/models/endpoints, approval UI, content generation, attachment analysis, analytics, backup, export, or sync.

## Development

Requires the current LTS Node.js and npm.

```sh
npm ci
npm run check
npm run build
```

`main.js` is generated and must not be hand-edited. Releases use exact unprefixed version tags and publish only `main.js` and `manifest.json`.

## License

MIT
