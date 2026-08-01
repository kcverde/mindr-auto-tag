import { PluginSettingTab, Setting, type App, type Plugin } from 'obsidian';
import type { AutoTagCoordinator } from '../application/auto-tag-coordinator';
import { parseListSetting, type MindrSettings } from '../domain/settings';
import type { SettingsStore } from './settings-store';

export class MindrSettingsTab extends PluginSettingTab {
  constructor(app: App, plugin: Plugin, private readonly store: SettingsStore, private readonly coordinator: AutoTagCoordinator) {
    super(app, plugin);
  }

  display(): void {
    this.containerEl.empty();
    const settings = this.store.get();
    new Setting(this.containerEl)
      .setName('API key')
      .setDesc(`OpenAI receives the note title, body, assigned tags, starter tags, blocked tags, additional instructions, and bounded vault tag vocabulary outside your vault. The key is stored locally without plugin encryption and may be copied when ${this.app.vault.configDir} is synchronized. Mindr has no telemetry.`)
      .addText((text) => text
        .setValue(settings.apiKey)
        .setPlaceholder('API key')
        .onChange(async (value) => this.applySettingsChange({ apiKey: value }))
        .inputEl.setAttr('type', 'password'));
    new Setting(this.containerEl)
      .setName('Automatic tagging')
      .setDesc('Tag eligible notes after three seconds of inactivity.')
      .addToggle((toggle) => toggle.setValue(settings.automaticTagging).onChange(async (value) => this.applySettingsChange({ automaticTagging: value })));
    new Setting(this.containerEl)
      .setName('Maximum tags')
      .setDesc('Maximum tags generated per request. Enter a whole number from 1 to 5.')
      .addText((text) => {
        text.setValue(String(settings.maximumTags)).onChange(async (value) => this.applySettingsChange({ maximumTags: Number(value) }));
        text.inputEl.setAttr('type', 'number');
        text.inputEl.setAttr('min', '1');
        text.inputEl.setAttr('max', '5');
        text.inputEl.setAttr('step', '1');
      });
    new Setting(this.containerEl)
      .setName('Starter tags')
      .setDesc('Comma- or line-separated preferred tags.')
      .addTextArea((text) => text.setValue(settings.starterTags.join(', ')).onChange(async (value) => this.applySettingsChange({ starterTags: parseListSetting(value) })));
    new Setting(this.containerEl)
      .setName('Blocked tags')
      .setDesc('Comma- or line-separated tags that the plugin must never add. Existing tags are not removed.')
      .addTextArea((text) => text.setValue(settings.blockedTags.join(', ')).onChange(async (value) => this.applySettingsChange({ blockedTags: parseListSetting(value) })));
    new Setting(this.containerEl)
      .setName('Additional instructions')
      .setDesc('Optional tagging guidance sent to OpenAI. Limited to 2,000 characters and cannot override the plugin’s safety, privacy, validation, or write rules.')
      .addTextArea((text) => text.setValue(settings.additionalInstructions).onChange(async (value) => this.applySettingsChange({ additionalInstructions: value })));
    new Setting(this.containerEl)
      .setName('Excluded folders')
      .setDesc('Comma- or line-separated vault-relative folders and descendants.')
      .addTextArea((text) => text.setValue(settings.excludedFolders.join(', ')).onChange(async (value) => this.applySettingsChange({ excludedFolders: parseListSetting(value) })));
  }

  private async applySettingsChange(change: Partial<MindrSettings>): Promise<void> {
    const save = this.store.update(change);
    this.coordinator.settingsChanged();
    await save;
  }
}
