import type { FileRef, TaggingOutcome } from '../domain/models';
import type { Feedback } from './ports';
import { TaggingPipeline } from './tagging-pipeline';

export interface ManualWorkController {
  manualStarted(file: FileRef): Promise<number | undefined>;
  manualFinished(file: FileRef, token: number): void;
}

export class TagCurrentNote {
  constructor(private readonly pipeline: TaggingPipeline, private readonly feedback: Feedback, private readonly automatic: ManualWorkController) {}

  async run(file: FileRef): Promise<TaggingOutcome> {
    const token = await this.automatic.manualStarted(file);
    if (token === undefined) return { type: 'failure', code: 'stale', mode: 'manual' };
    try {
      const outcome = await this.pipeline.tag({ file, mode: 'manual' });
      this.feedback.show(outcome);
      return outcome;
    } finally {
      this.automatic.manualFinished(file, token);
    }
  }
}
