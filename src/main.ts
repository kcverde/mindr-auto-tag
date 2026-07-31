import { MarkdownView, Plugin, TFile } from 'obsidian';
import { AutoTagCoordinator } from './application/auto-tag-coordinator';
import { TagCurrentNote } from './application/tag-current-note';
import { TaggingPipeline } from './application/tagging-pipeline';
import { NoticeFeedback } from './obsidian/feedback';
import { ObsidianNoteStore, toFileRef } from './obsidian/note-store';
import { OpenAiTagProvider } from './obsidian/provider-client';
import { ConsoleSafeLogger } from './obsidian/safe-logger';
import { SettingsStore } from './obsidian/settings-store';
import { MindrSettingsTab } from './obsidian/settings-tab';
import { ObsidianTagCatalog } from './obsidian/tag-catalog';
import { ObsidianTagWriter } from './obsidian/tag-writer';

export default class MindrAutoTagPlugin extends Plugin {
  private coordinator?: AutoTagCoordinator;

  async onload(): Promise<void> {
    const settings = new SettingsStore(this);
    await settings.load();
    const notes = new ObsidianNoteStore(this.app);
    const logger = new ConsoleSafeLogger();
    const provider = new OpenAiTagProvider(logger);
    const feedback = new NoticeFeedback();
    const catalog = new ObsidianTagCatalog(this.app);
    const pipeline = new TaggingPipeline(
      notes,
      catalog,
      provider,
      new ObsidianTagWriter(this.app, notes),
      settings,
      logger,
    );
    const coordinator = new AutoTagCoordinator(notes, pipeline, settings, feedback);
    const manual = new TagCurrentNote(pipeline, feedback, coordinator);
    this.coordinator = coordinator;

    this.addCommand({
      id: 'tag-current-note',
      name: 'Tag current note',
      checkCallback: (checking): boolean => {
        const file = this.app.workspace.getActiveViewOfType(MarkdownView)?.file;
        if (!(file instanceof TFile) || file.extension.toLowerCase() !== 'md') return false;
        if (!checking) void manual.run(toFileRef(file));
        return true;
      },
    });
    this.registerEvent(this.app.workspace.on('editor-change', (_editor, info) => {
      if (info.file !== null) {
        const file = toFileRef(info.file);
        notes.markMetadataStale(file, 'editor');
        coordinator.observe(file, 'editor');
      }
    }));
    this.registerEvent(this.app.vault.on('modify', (file) => {
      if (file instanceof TFile && file.extension.toLowerCase() === 'md') {
        const markdownFile = toFileRef(file);
        notes.markMetadataStale(markdownFile, 'vault');
        coordinator.observe(markdownFile, 'vault');
      }
    }));
    this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
      if (file instanceof TFile) {
        notes.forgetMetadata(oldPath);
        if (file.extension.toLowerCase() === 'md') {
          catalog.rename(file, oldPath);
          coordinator.rename(toFileRef(file), oldPath);
        } else {
          catalog.delete(oldPath);
          coordinator.delete(oldPath);
        }
        return;
      }
      notes.forgetMetadataTree(oldPath);
      catalog.deleteTree(oldPath);
      coordinator.deleteTree(oldPath);
    }));
    this.registerEvent(this.app.vault.on('delete', (file) => {
      if (file instanceof TFile) {
        notes.forgetMetadata(file.path);
        catalog.delete(file.path);
        coordinator.delete(file.path);
        return;
      }
      notes.forgetMetadataTree(file.path);
      catalog.deleteTree(file.path);
      coordinator.deleteTree(file.path);
    }));
    this.registerEvent(this.app.metadataCache.on('changed', (file, data, cache) => {
      if (file.extension.toLowerCase() !== 'md') return;
      const markdownFile = toFileRef(file);
      notes.updateMetadata(markdownFile, data, cache);
      catalog.update(file, cache);
      coordinator.metadataChanged(markdownFile);
    }));
    this.addSettingTab(new MindrSettingsTab(this.app, this, settings, coordinator));
  }

  onunload(): void {
    this.coordinator?.dispose();
    this.coordinator = undefined;
  }
}
