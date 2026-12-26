/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';

import { defineConfig, type Plugin } from 'vite';

/**
 * The app makes no network requests at all, so the production page says so
 * with a strict Content Security Policy. The demo build for sandboxed preview
 * frames leaves it out, because the host frame sets its own.
 */
function csp(): Plugin {
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) =>
        html.replace(
          '<meta charset="utf-8" />',
          `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
        ),
    },
  };
}

/**
 * For the demo in Claude's page viewer only: the viewer reloads open pages
 * when a new version is published, and this snippet (from the viewer's own
 * guidance) puts back what was typed into the form.
 */
function restoreFields(): Plugin {
  const snippet = readFileSync(new URL('./scripts/restore-fields.html', import.meta.url), 'utf8').trim();
  return {
    name: 'restore-fields',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('</body>', `${snippet}\n  </body>`),
  };
}

export default defineConfig(({ mode }) => ({
  // Relative base so the same build works at a domain root, under a GitHub
  // Pages sub-path, or inside a sandboxed preview frame.
  base: './',
  json: { stringify: true },
  plugins: mode === 'demo' ? [restoreFields()] : [csp()],
  build: {
    target: 'es2022',
    sourcemap: mode !== 'demo',
    // The cable network and the land outline are bundled so the app works offline.
    chunkSizeWarningLimit: 1600,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // DOM- and canvas-heavy modules are covered by the Playwright suite in e2e/.
      exclude: ['src/main.ts', 'src/app/App.ts', 'src/ui/**', 'src/render/Globe.ts'],
    },
  },
}));
