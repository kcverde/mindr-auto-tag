import type { SafeEventCode, SafeLogger } from '../application/ports';

export class ConsoleSafeLogger implements SafeLogger {
  record(code: SafeEventCode, metadata: Readonly<{ status?: number }> = {}): void {
    console.debug('[mindr-auto-tag]', code, metadata);
  }
}
