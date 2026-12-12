import obsidianmd from 'eslint-plugin-obsidianmd';
import globals from 'globals';
import { globalIgnores, defineConfig } from 'eslint/config';

// Layers (~/Projects/obsidian-plugin-standard.md): each imports only from those below it.
// main.ts → commands/ → ui/ → vault/ → core/ + settings.ts
const below = (layer: string, why: string) => ({ group: [`**/${layer}`, `**/${layer}/**`], message: why });

const NO_COMMANDS = below('commands', 'Nothing imports commands/. Put the action in vault/ or core/.');
const NO_UI = below('ui', 'Only commands/ and main.ts import ui/. Move this code to vault/ or core/.');
const NO_VAULT = below('vault', 'core/ is pure. Pass the data in as an argument.');

export default defineConfig(
	globalIgnores([
		'node_modules',
		'dist',
		'esbuild.config.mjs',
		'version-bump.mjs',
		'versions.json',
		'main.js',
		'package.json',
		'package-lock.json',
		'tsconfig.json',
	]),
	{
		languageOptions: {
			globals: {
				...globals.browser,
			},
			parserOptions: {
				projectService: {
					allowDefaultProject: ['eslint.config.mts', 'manifest.json'],
				},
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.json'],
			},
		},
	},
	...obsidianmd.configs.recommended,
	{
		files: ['src/core/**/*.ts', 'src/settings.ts'],
		rules: {
			'@typescript-eslint/no-restricted-imports': ['error', {
				paths: [{ name: 'obsidian', allowTypeImports: true, message: 'core/ is pure. Use `import type`, or move this code to vault/.' }],
				patterns: [NO_COMMANDS, NO_UI, NO_VAULT],
			}],
		},
	},
	{
		files: ['src/vault/**/*.ts'],
		rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns: [NO_COMMANDS, NO_UI] }] },
	},
	{
		files: ['src/ui/**/*.ts'],
		rules: { '@typescript-eslint/no-restricted-imports': ['error', { patterns: [NO_COMMANDS] }] },
	},
	{
		// The plugin is desktop-only and runs git (docs/intent.md); this one
		// module holds the Node imports, so the rest of src/ stays portable
		// for the mobile phase.
		files: ['src/vault/remote/git-process.ts'],
		rules: {
			'obsidianmd/no-nodejs-modules': 'off',
		},
	},
	{
		// Tests run under Node, not in Obsidian; node:test's promises are
		// handled by the runner.
		files: ['tests/**/*.ts'],
		rules: {
			'obsidianmd/no-nodejs-modules': 'off',
			'@typescript-eslint/no-floating-promises': 'off',
		},
	},
);
