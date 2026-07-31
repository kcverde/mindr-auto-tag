import obsidianmd from 'eslint-plugin-obsidianmd';
import globals from 'globals';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig(
  globalIgnores([
    'node_modules',
    'coverage',
    'main.js',
    'esbuild.config.mjs',
    'version-bump.mjs',
    'versions.json',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
  ]),
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
      parserOptions: {
        projectService: {
          allowDefaultProject: ['eslint.config.mts', 'manifest.json', 'scripts/*.mjs'],
        },
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: ['.json'],
      },
    },
  },
  ...obsidianmd.configs.recommended,
  {
    // Declarative settings require Obsidian 1.13.0; this plugin intentionally supports 1.5.7.
    files: ['src/obsidian/settings-tab.ts'],
    rules: {
      '@typescript-eslint/no-deprecated': 'off',
      'obsidianmd/settings-tab/prefer-setting-definitions': 'off',
    },
  },
  {
    // Node/Vitest has no Obsidian popout window; production source still enforces both window-safety rules.
    files: ['tests/**/*.ts'],
    rules: {
      'obsidianmd/no-global-this': 'off',
      'obsidianmd/no-nodejs-modules': 'off',
      'obsidianmd/prefer-window-timers': 'off',
    },
  },
  {
    // Release tooling runs under Node and is never bundled into the mobile plugin.
    files: ['scripts/**/*.mjs'],
    rules: {
      'no-console': 'off',
      'obsidianmd/no-nodejs-modules': 'off',
    },
  },
  {
    // This test exercises the intentionally imperative compatibility implementation above.
    files: ['tests/unit/obsidian/ui.test.ts'],
    rules: { '@typescript-eslint/no-deprecated': 'off' },
  },
);
