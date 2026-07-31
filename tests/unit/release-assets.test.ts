import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function read(path: string): string {
  return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
}

function json(path: string): Record<string, unknown> {
  return JSON.parse(read(path)) as Record<string, unknown>;
}

function validateBundle(bundle: string): void {
  const directory = mkdtempSync(join(tmpdir(), 'mindr-release-'));
  try {
    mkdirSync(join(directory, 'scripts'));
    for (const path of ['package.json', 'manifest.json', 'versions.json', 'scripts/validate-release.mjs']) {
      const target = join(directory, path);
      cpSync(new URL(`../../${path}`, import.meta.url), target, { recursive: true });
    }
    writeFileSync(join(directory, 'main.js'), bundle);
    const version = String(json('manifest.json').version);
    execFileSync(process.execPath, ['scripts/validate-release.mjs', '--tag', version], { cwd: directory, stdio: 'pipe' });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe('release metadata and documentation', () => {
  it('keeps package, manifest, and versions metadata consistent', () => {
    const packageJson = json('package.json');
    const manifest = json('manifest.json');
    const versions = json('versions.json');

    expect(manifest).toMatchObject({
      id: 'mindr-auto-tag',
      name: 'Mindr Auto Tag',
      minAppVersion: '1.5.7',
      isDesktopOnly: false,
    });
    expect(packageJson.version).toBe(manifest.version);
    expect(packageJson.main).toBe('main.js');
    expect(versions[String(manifest.version)]).toBe(manifest.minAppVersion);
  });

  it('documents the complete user-facing settings, privacy, and retry contract', () => {
    const readme = read('README.md');
    for (const required of [
      'API key',
      'Automatic tagging',
      'Starter tags',
      'Excluded folders',
      'gpt-5.6-luna',
      '100,000',
      'not encrypted',
      'Tag current note',
      'No automatic retry',
      'no analytics or telemetry',
    ]) {
      expect(readme).toContain(required);
    }
  });

  it('keeps the complete editable manual acceptance record', () => {
    const checklist = read('docs/manual-acceptance.md');
    expect(checklist.match(/^### AC\d+\./gmu)).toHaveLength(11);
    expect(checklist).toContain('Obsidian 1.5.7');
    expect(checklist).toContain('physical mobile device');
    expect(checklist).toContain('Independent final source');
  });

  it('builds and validates before publishing only the required release assets', () => {
    const workflow = read('.github/workflows/release.yml');
    expect(workflow).toContain('npm run check');
    expect(workflow).toContain('npm run build');
    expect(workflow).toContain('npm run validate:release -- --tag "$GITHUB_REF_NAME"');
    expect(workflow).toContain('main.js');
    expect(workflow).toContain('manifest.json');
    expect(workflow).not.toContain('styles.css');
  });

  it.each(['crypto', 'child_process', 'os', 'node:fs', 'electron', 'unapproved-runtime'])('rejects disallowed production require(%s)', (target) => {
    expect(() => validateBundle(`require(${JSON.stringify(target)});`)).toThrow();
  });

  it.each(['obsidian', '@codemirror/state', '@lezer/common'])('allows documented Obsidian runtime external %s', (target) => {
    expect(() => validateBundle(`require(${JSON.stringify(target)});`)).not.toThrow();
  });
});
