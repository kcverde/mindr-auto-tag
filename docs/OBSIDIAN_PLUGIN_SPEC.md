# Mindr Auto Tag — Obsidian Plugin Specification

## Purpose

Mindr Auto Tag is a small Obsidian plugin that automatically adds useful tags to untagged Markdown notes without requiring the user to request or approve suggestions.

It brings Mindr's focused auto-tagging workflow to Obsidian. Obsidian remains responsible for note capture, editing, storage, synchronization, backup, and search.

## Primary workflow

1. The user creates or edits an untagged Markdown note normally in Obsidian.
2. After the note has been idle for three seconds, the plugin sends its title and body to the configured AI provider.
3. The AI returns one to three tags.
4. The plugin validates the response and merges the tags into the standard Obsidian `tags` frontmatter property.
5. The tags become visible in Obsidian Properties and work with native tag search.

There is no suggestion dialog, confirmation step, separate capture interface, or Save button.

## Eligibility

A note is automatically processed only when all of the following are true:

- It is a Markdown file.
- It is outside every excluded folder.
- Its body contains at least 50 non-whitespace characters.
- Its `tags` property is absent or empty.
- Automatic tagging is enabled.
- An API credential has been configured.

The plugin processes:

- New notes after they receive enough content.
- Existing untagged notes after the user modifies them.

It does not scan or tag the entire existing vault automatically. A note with any existing tag is skipped, regardless of whether that tag was added manually or by Mindr.

## Tagging rules

The AI must:

- Return between one and three tags.
- Prefer tags already used in the vault.
- Prefer the starter vocabulary when appropriate:
  - `home`
  - `insurance`
  - `finance`
  - `health`
  - `travel`
  - `work`
  - `vehicle`
  - `reference`
- Create a new tag only when no existing tag adequately describes the note.
- Use concise, lowercase, singular terms.
- Avoid duplicates and tags that differ only by capitalization.
- Avoid generic tags such as `note`, `document`, `misc`, or `other`.
- Describe the note's subject rather than its formatting or writing style.

The plugin validates and normalizes the response before changing the file. Invalid output is never written to frontmatter.

## Frontmatter behavior

Generated tags use Obsidian's standard frontmatter format:

```yaml
---
tags:
  - home
  - insurance
---
```

The plugin must:

- Preserve all existing frontmatter properties.
- Preserve all existing tags.
- Add tags without removing or replacing anything.
- Avoid duplicate tags.
- Treat tags that differ only by capitalization as duplicates.
- Use Obsidian's frontmatter-processing API rather than rewriting YAML as unstructured text.
- Avoid modifying the note body.
- Avoid creating frontmatter until valid tags are ready.

Mindr does not track which tags it generated. After tags are written, they are ordinary user-managed Obsidian tags.

## Automatic-processing lifecycle

- Debounce processing until an eligible note has been idle for three seconds.
- Make at most one automatic request for the current untagged state.
- If the note changes while a request is running, discard the stale response and evaluate the updated note again after another idle period.
- Ignore file-modification events caused by the plugin's own frontmatter update.
- Do not process the note automatically again after it has tags.
- Make no request when the body has not changed since the previous attempt during the current plugin session.

The plugin does not persist processing status or retry queues between Obsidian sessions.

## Command

### `Mindr: Tag current note`

The single command-palette action:

- Sends the active Markdown note for tagging immediately.
- Works even when the note already has tags.
- Adds up to three missing tags without removing or replacing existing tags.
- Rejects the result if the note changes before the response is applied.
- Shows a concise notice when tagging succeeds or fails.

Running the command again is the only retagging workflow in the MVP.

## Settings

The settings tab contains only:

- **API key**
- **Automatic tagging** toggle, enabled by default
- **Starter tags**, editable and seeded with the eight Mindr tags
- **Excluded folders**, with templates and trash excluded where applicable

The MVP uses one fixed hosted AI provider and model. The three-second idle delay, 50-character automatic-tagging minimum, and three-tag maximum are constants rather than settings.

Settings use native Obsidian controls. The MVP has no custom tag-management screen.

## Status and feedback

Automatic tagging remains unobtrusive:

- Show a brief notice after success, such as `Added tags: home, insurance`.
- Show a concise notice after failure.
- Do not display modal dialogs.
- Do not block editing while AI processing runs.

## Error handling

- Make one request per automatic attempt; do not retry automatically.
- Leave the Markdown file unchanged when the request fails or provider output is invalid.
- Allow the user to retry through `Mindr: Tag current note`.
- Reject stale responses when the note changed during the request.
- Distinguish missing credentials, rate limits, network failures, invalid model output, and stale responses in developer logs.
- Never include note contents in logs.

## Privacy and security

- Note titles and bodies are sent only to the configured AI provider for tagging.
- Do not collect analytics or telemetry.
- Do not log note contents, generated prompts, or raw provider responses.
- Explain during setup that hosted AI processing sends note contents outside the vault.
- Explain that the API credential is stored in the plugin's local settings data and is not encrypted by the plugin.
- Warn that Obsidian Sync or another `.obsidian` synchronization mechanism may copy plugin settings, including credentials, to other devices.
- Never send attachments, linked-note contents, or unrelated vault metadata.
- Limit submitted body content to the first 100,000 characters.

## AI request contract

The request includes only:

- The note filename or title
- The note body without frontmatter
- Existing tags already assigned to the note
- The configured starter tags
- A bounded list of tags already used in the vault

The provider must return structured data equivalent to:

```json
{
  "tags": ["home", "insurance"]
}
```

The plugin rejects responses that:

- Are not valid structured output
- Contain no usable tags
- Contain more than three tags after normalization
- Contain tags invalid under Obsidian's tag rules

## Performance targets

On a normal internet connection:

- Detect an eligible idle note after approximately three seconds.
- Avoid perceptible editor blocking during requests or frontmatter changes.
- Usually show generated tags within six seconds of the final edit, including the idle delay.
- Avoid duplicate requests for unchanged content during the current session.

## Acceptance criteria

1. Creating an untagged note about a homeowner's insurance policy automatically adds tags such as `home` and `insurance` without another click.
2. Generated tags appear in the standard Obsidian `tags` property.
3. Existing tags and unrelated frontmatter remain unchanged.
4. Notes that already have at least one tag are skipped by automatic processing.
5. The manual command can add tags to an already-tagged note.
6. A model or network failure leaves the Markdown file unchanged.
7. A stale AI response cannot change a note after its content changes.
8. The plugin does not process its own frontmatter update again.
9. Excluded folders and notes below the minimum length are not tagged automatically.
10. Note text never appears in plugin logs.
11. Native Obsidian tag search can find the note using an automatically generated tag.

## Non-goals

The MVP plugin will not provide:

- Generated-tag provenance or per-note processing history
- Automatic retries or persisted background queues
- Automatic retagging after tags exist
- Tag removal, replacement, rename, or merge behavior
- Manual-removal or rejected-tag tracking
- Multiple AI providers, configurable models, or custom API base URLs
- A separate capture box or note editor
- Semantic or conversational search
- AI-generated titles or summaries
- Automatic renaming of note files
- Automatic bulk processing of the existing vault
- File, image, PDF, OCR, or linked-note analysis
- Tag hierarchies
- Automatic reminders or date extraction
- Backup, export, or synchronization features

## Suggested implementation shape

- TypeScript Obsidian community plugin
- `PluginSettingTab` for the four settings
- Obsidian vault and workspace events for note-change detection
- `MetadataCache` for current vault tags
- `FileManager.processFrontMatter` for safe property updates
- `requestUrl` or a small fixed-provider client for the AI request
- An in-memory per-file debounce and request guard
- A content snapshot or hash to reject stale responses
- Plugin `loadData` and `saveData` for settings only

Keep the provider request, tag normalization, eligibility checks, and frontmatter mutation as small separate modules so each can be tested independently.
