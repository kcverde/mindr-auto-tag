import { Notice } from 'obsidian';
import type { Feedback } from '../application/ports';
import type { TaggingOutcome } from '../domain/models';

const FAILURE_COPY: Record<string, string> = {
  'missing-credential': 'Add an API key in Mindr settings.',
  'invalid-credential': 'The API key was rejected.',
  'invalid-frontmatter': 'Mindr could not safely read the note properties.',
  'read-failure': 'Mindr could not read the note.',
  'invalid-output': 'Mindr received invalid tag output.',
  'rate-limit': 'The tagging service rate limit was reached.',
  timeout: 'The tagging request timed out.',
  'network-failure': 'Mindr could not reach the tagging service.',
  'provider-failure': 'The tagging service returned an error.',
  'write-failure': 'Mindr could not update the note.',
  deleted: 'The note is no longer available.',
};

export class NoticeFeedback implements Feedback {
  show(outcome: TaggingOutcome): void {
    if (outcome.type === 'success') {
      new Notice(`Added tags: ${outcome.added.join(', ')}`);
      return;
    }
    if (outcome.type === 'no-op') {
      if (outcome.mode === 'manual') new Notice('No new tags to add.');
      return;
    }
    if (outcome.type === 'ineligible') return;
    if (outcome.code === 'stale' || outcome.code === 'unloaded') return;
    new Notice(FAILURE_COPY[outcome.code] ?? 'Mindr could not tag the note.');
  }
}
