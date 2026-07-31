import type { Plugin } from 'obsidian';
import type { SettingsSource } from '../application/ports';
import { DEFAULT_SETTINGS, sanitizeSettings, type MindrSettings } from '../domain/settings';

export class SettingsStore implements SettingsSource {
  private value: MindrSettings = DEFAULT_SETTINGS;
  private saveTail: Promise<void> = Promise.resolve();

  constructor(private readonly plugin: Plugin) {}

  async load(): Promise<void> {
    this.value = sanitizeSettings(await this.plugin.loadData());
  }

  get(): MindrSettings {
    return this.value;
  }

  async update(change: Partial<MindrSettings>): Promise<void> {
    this.value = sanitizeSettings({ ...this.value, ...change });
    const snapshot = this.value;
    const save = this.saveTail.catch(() => undefined).then(async () => this.plugin.saveData(snapshot));
    this.saveTail = save;
    await save;
  }
}
