import { existsSync, readFileSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';

function fail(message) {
  console.error(`Release validation failed: ${message}`);
  process.exitCode = 1;
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    fail(`${path} must contain valid JSON`);
    return undefined;
  }
}

function option(name) {
  const prefix = `--${name}=`;
  const inline = process.argv.find((argument) => argument.startsWith(prefix));
  if (inline !== undefined) return inline.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const packageJson = readJson('package.json');
const manifest = readJson('manifest.json');
const versions = readJson('versions.json');
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/u;

if (packageJson !== undefined && manifest !== undefined && versions !== undefined) {
  const requiredStrings = ['id', 'name', 'version', 'minAppVersion', 'description', 'author'];
  for (const field of requiredStrings) {
    if (typeof manifest[field] !== 'string' || manifest[field].trim() === '') fail(`manifest.${field} is required`);
  }
  if (manifest.id !== 'mindr-auto-tag') fail('manifest.id must remain mindr-auto-tag');
  if (manifest.name !== 'Mindr Auto Tag') fail('manifest.name must be Mindr Auto Tag');
  if (manifest.description !== 'Automatically adds useful AI-generated tags to untagged Markdown notes.') fail('manifest.description does not match the approved release copy');
  if (manifest.isDesktopOnly !== false) fail('manifest.isDesktopOnly must be false');
  if (typeof manifest.version !== 'string' || !semver.test(manifest.version)) fail('manifest.version must be semantic versioning without a v prefix');
  if (packageJson.name !== manifest.id) fail('package name must match manifest id');
  if (packageJson.version !== manifest.version) fail('package and manifest versions must match');
  if (packageJson.main !== 'main.js') fail('package main must be main.js');
  if (versions[manifest.version] !== manifest.minAppVersion) fail('versions.json must map this version to manifest.minAppVersion');

  const tag = option('tag') ?? process.env.GITHUB_REF_NAME;
  if (tag !== undefined && tag !== '') {
    if (!semver.test(tag)) fail('release tag must be semantic versioning without a v prefix');
    if (tag !== manifest.version) fail('release tag must exactly match manifest.version');
  }
}

if (!existsSync('main.js') || statSync('main.js').size === 0) {
  fail('main.js must exist and be non-empty; run npm run build first');
} else {
  const bundle = readFileSync('main.js', 'utf8');
  if (/sourceMappingURL/u.test(bundle)) fail('production main.js must not contain a source map reference');
  const builtins = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));
  const allowedExternal = (name) => name === 'obsidian' || name.startsWith('@codemirror/') || name.startsWith('@lezer/');
  for (const match of bundle.matchAll(/\brequire\(\s*([^)]*?)\s*\)/gu)) {
    const argument = match[1] ?? '';
    const literal = argument.match(/^(["'])([^"']+)\1$/u);
    if (literal === null) {
      fail('production main.js contains a dynamic runtime require');
      continue;
    }
    const name = literal[2] ?? '';
    if (name === 'electron' || name.startsWith('node:') || builtins.has(name)) {
      fail(`production main.js contains a desktop/Node runtime require: ${name}`);
    } else if (!allowedExternal(name)) {
      fail(`production main.js contains an unapproved runtime external: ${name}`);
    }
  }
}

if (process.exitCode === undefined) process.stdout.write(`Release validation passed for ${manifest?.version ?? 'unknown version'}: main.js and manifest.json\n`);
