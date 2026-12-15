import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

// TypeScript inside `<script lang="ts">` needs a preprocessor; `vitePreprocess` is the plugin's own
// esbuild-backed one, so no extra dependency is involved.
export default { preprocess: vitePreprocess() };
