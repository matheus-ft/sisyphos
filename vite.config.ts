import { createHash } from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';
import { configDefaults } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * The policy a browser holds the built app to: its own scripts, styles and
 * fonts, and GitHub's API, and nothing else (DECISIONS.md, Hosting). It goes in
 * the page, ahead of everything it governs. The dev server is left out: its
 * styles and its reloading need more than this.
 */
function contentSecurityPolicy(): Plugin {
  const policy = (inline: string[]) =>
    [
      "default-src 'none'",
      `script-src 'self' ${inline.join(' ')}`,
      "style-src 'self'",
      "font-src 'self'",
      "img-src 'self' data: blob:",
      "connect-src 'self' https://api.github.com",
      "manifest-src 'self'",
      "worker-src 'self'",
      "base-uri 'none'",
      "form-action 'none'",
    ].join('; ');
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
          ([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`,
        );
        const meta = `<meta http-equiv="Content-Security-Policy" content="${policy(inline)}" />`;
        return html.replace(/<meta charset="UTF-8" \/>/i, (charset) => `${charset}\n    ${meta}`);
      },
    },
  };
}

export default defineConfig(({ command }) => ({
  // GitHub Pages serves from /<repo>/, so the CI build passes --base. Locally
  // the app sits at the root, which is also what an installed PWA expects.
  base: command === 'build' ? undefined : '/',
  plugins: [
    svelte(),
    contentSecurityPolicy(),
    VitePWA({
      // A new version waits for the lifter's Reload (ui/update.ts), so a session is never reloaded under them.
      registerType: 'prompt',
      // Precaching the whole bundle is what makes the app launch with no signal.
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'] },
      manifest: {
        name: 'Sisyphos',
        short_name: 'Sisyphos',
        description: 'Powerlifting training log and analysis',
        // The light ground (--ground in src/app.css), what a launch paints first. The
        // manifest has one colour for both modes; index.html's theme-color metas give
        // each mode its own.
        theme_color: '#efefed',
        background_color: '#efefed',
        display: 'standalone',
        orientation: 'portrait',
        // Relative, so the same build works at the root or under /<repo>/.
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  resolve: { alias: { $lib: '/src/lib' } },
  // Worktrees under .claude/ hold whole copies of the tests. Run from the main
  // checkout, those would run too, and two smoke tests at once race each other.
  test: {
    exclude: [...configDefaults.exclude, '.claude/**'],
    // Vitest reads any stylesheet as empty otherwise, even as `?raw`; tests/ui-theme.test.ts reads this one.
    css: { include: /app\.css/ },
  },
}));
