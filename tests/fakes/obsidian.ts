export interface RequestUrlParam { url: string; method?: string; headers?: Record<string, string>; body?: string; throw?: boolean }
export interface RequestUrlResponse { status: number; text: string; json?: unknown; arrayBuffer?: ArrayBuffer; headers?: Record<string, string> }

let requestHandler = async (_request: RequestUrlParam): Promise<RequestUrlResponse> => ({ status: 500, text: '' });
export function setRequestHandler(handler: typeof requestHandler): void { requestHandler = handler; }
export async function requestUrl(request: RequestUrlParam): Promise<RequestUrlResponse> { return requestHandler(request); }

export class TFile {
  path: string;
  basename: string;
  extension: string;
  constructor(path: string) {
    this.path = path;
    const name = path.split('/').at(-1) ?? path;
    const dot = name.lastIndexOf('.');
    this.extension = dot < 0 ? '' : name.slice(dot + 1);
    this.basename = dot < 0 ? name : name.slice(0, dot);
  }
}

export class MarkdownView {
  file: TFile | null = null;
  editor = { getValue: (): string => '' };
}

export class Notice {
  static messages: string[] = [];
  constructor(message: string) { Notice.messages.push(message); }
}

class FakeElement {
  empty(): void {}
}

export class Plugin {
  app: unknown;
  commands: unknown[] = [];
  settingTabs: unknown[] = [];
  events: unknown[] = [];
  data: unknown;
  constructor(app: unknown = {}, _manifest?: unknown) { this.app = app; }
  addCommand(command: unknown): void { this.commands.push(command); }
  addSettingTab(tab: unknown): void { this.settingTabs.push(tab); }
  registerEvent(event: unknown): void { this.events.push(event); }
  async loadData(): Promise<unknown> { return this.data; }
  async saveData(data: unknown): Promise<void> { this.data = data; }
}

export class PluginSettingTab {
  containerEl = new FakeElement();
  constructor(public app: unknown, public plugin: unknown) {}
  display(): void {}
}

class TextComponent {
  attrs: Record<string, string> = {};
  inputEl = { setAttr: (name: string, value: string): void => { this.attrs[name] = value; } };
  private change?: (value: string) => void | Promise<void>;
  setValue(_value: string): this { return this; }
  setPlaceholder(_value: string): this { return this; }
  onChange(callback: (value: string) => void | Promise<void>): this { this.change = callback; return this; }
  trigger(value: string): void | Promise<void> { return this.change?.(value); }
}
class ToggleComponent {
  setValue(_value: boolean): this { return this; }
  onChange(_callback: (value: boolean) => void | Promise<void>): this { return this; }
}
export class Setting {
  static instances: Setting[] = [];
  name = '';
  description = '';
  component?: TextComponent | ToggleComponent;
  constructor(_element: unknown) { Setting.instances.push(this); }
  setName(name: string): this { this.name = name; return this; }
  setDesc(description: string): this { this.description = description; return this; }
  addText(callback: (component: TextComponent) => void): this { const component = new TextComponent(); this.component = component; callback(component); return this; }
  addTextArea(callback: (component: TextComponent) => void): this { const component = new TextComponent(); this.component = component; callback(component); return this; }
  addToggle(callback: (component: ToggleComponent) => void): this { const component = new ToggleComponent(); this.component = component; callback(component); return this; }
}

export function getFrontMatterInfo(content: string): { exists: boolean; frontmatter: string; contentStart: number; from: number; to: number } {
  const match = content.match(/^---\r?\n([\s\S]*?)^---(?:\r?\n|$)/mu);
  if (match === null) return { exists: false, frontmatter: '', contentStart: 0, from: 0, to: 0 };
  return { exists: true, frontmatter: match[1] ?? '', contentStart: match[0].length, from: 0, to: match[0].length };
}

export function parseYaml(source: string): unknown {
  if (source.includes('MALFORMED')) throw new Error('bad yaml');
  const lines = source.split(/\r?\n/u);
  const meaningful = lines.map((line) => line.trim()).filter((line) => line !== '' && !line.startsWith('#'));
  if (meaningful.length === 0 || (meaningful.length === 1 && meaningful[0] === 'null')) return null;
  if (meaningful.length === 1 && !meaningful[0]?.includes(':')) return meaningful[0];
  const result: Record<string, unknown> = {};
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const pair = line.match(/^([\w-]+):\s*(.*)$/u);
    if (pair === null) continue;
    const key = pair[1] ?? '';
    const value = pair[2] ?? '';
    if (value === '') {
      const list: string[] = [];
      while ((lines[index + 1] ?? '').match(/^\s+-\s+(.+)$/u)) {
        index += 1;
        list.push((lines[index] ?? '').replace(/^\s+-\s+/u, ''));
      }
      result[key] = list.length > 0 ? list : null;
    } else if (value === 'null') result[key] = null;
    else if (/^\d+$/u.test(value)) result[key] = Number(value);
    else if (value.startsWith('[') && value.endsWith(']')) result[key] = value.slice(1, -1).split(',').map((item) => item.trim()).filter(Boolean);
    else result[key] = value;
  }
  return result;
}

export function getAllTags(cache: unknown): string[] | null {
  if (typeof cache !== 'object' || cache === null) return null;
  const record = cache as Record<string, unknown>;
  if (Array.isArray(record.allTags) && record.allTags.every((tag) => typeof tag === 'string')) return record.allTags;
  if (!Array.isArray(record.tags)) return null;
  const tags: string[] = [];
  for (const item of record.tags) {
    if (typeof item !== 'object' || item === null || typeof (item as Record<string, unknown>).tag !== 'string') return null;
    tags.push((item as { tag: string }).tag);
  }
  return tags;
}

export type App = unknown;
