import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import isNull from 'lodash/isNull';
import isUndefined from 'lodash/isUndefined';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { ViteEjsPlugin } from 'vite-plugin-ejs';
import solid from 'vite-plugin-solid';

import { resolveKioskDevPath } from './kioskDev.js';

const projectDir = fileURLToPath(new URL('.', import.meta.url));
const kioskDir = path.resolve(projectDir, '../kiosk');
const staticDir = path.resolve(projectDir, 'static');
const bootstrapDir = path.resolve(projectDir, 'node_modules/bootstrap');
const CSS_HREF_PATTERN = /<link rel="stylesheet" crossorigin href="(.*?)">/;
const DEVELOPMENT_PROXY_PATHS = ['/api', '/static/data', '/static/docs', '/static/images', '/static/logos'];
// Packages the common source shares with this app, resolved from this app so
// the bundle carries a single copy of each (one Solid runtime).
const SHARED_DEPENDENCIES = [
  'solid-js',
  'solid-js/web',
  'solid-styled-components',
  'goober',
  '@solid-primitives/resize-observer',
  'lodash',
];

export default defineConfig(({ mode }) => ({
  base: '', // Default '/', static path
  plugins: [
    ViteEjsPlugin(),
    solid(),
    kioskDevPlugin(mode),
    {
      name: 'inject-css-preload',
      transformIndexHtml(html) {
        const assetHref = getCSSHref(html);
        if (!isUndefined(assetHref)) {
          return [
            {
              tag: 'link',
              attrs: { rel: 'preload', href: assetHref, as: 'style', crossorigin: true },
              injectTo: 'head-prepend',
            },
          ];
        } else {
          return html;
        }
      },
    },
  ],
  preview: {
    port: 8000,
  },
  server: getDevelopmentServerConfig(mode),
  resolve: {
    alias: { bootstrap: bootstrapDir },
    dedupe: SHARED_DEPENDENCIES,
  },
  css: {
    preprocessorOptions: {
      scss: {
        silenceDeprecations: ['color-functions', 'global-builtin', 'if-function', 'import'],
      },
    },
  },
}));

/** Extracts the generated stylesheet URL from rendered HTML. */
const getCSSHref = (html: string) => {
  const match = CSS_HREF_PATTERN.exec(html);
  if (!isNull(match)) {
    return match[1];
  } else {
    return undefined;
  }
};

/** Creates an opt-in dev proxy for datasets and their generated assets. */
const getDevelopmentServerConfig = (mode: string) => {
  const proxyTarget = loadEnv(mode, process.cwd(), '').VITE_PROXY_TARGET;
  if (!proxyTarget) {
    return undefined;
  }

  const targetUrl = new URL(proxyTarget);
  const targetBasePath = targetUrl.pathname.replace(/\/+$/, '');
  const rewritePath = (requestPath: string) => `${targetBasePath}${requestPath.replace(/^\/static/, '')}`;

  return {
    proxy: Object.fromEntries(
      DEVELOPMENT_PROXY_PATHS.map((path) => [
        path,
        {
          target: targetUrl.origin,
          changeOrigin: true,
          rewrite: rewritePath,
        },
      ])
    ),
  };
};

const DEFAULT_KIOSK_COLORS: Record<string, string> = {
  color1: 'rgba(0, 107, 204, 1)',
  color2: 'rgba(255, 0, 170, 1)',
  color3: 'rgba(96, 149, 214, 1)',
  color4: 'rgba(0, 42, 81, 1)',
  color5: 'rgba(1, 107, 204, 0.7)',
  color6: 'rgba(0, 107, 204, 0.25)',
  color7: 'rgba(180, 219, 255, 1)',
};

/** Escapes HTML special characters for dev-mode kiosk template substitution. */
const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Reads local `static/data/base.json` when present in dev mode. */
const readLocalBaseConfig = (): { foundation?: string; colors?: Record<string, string>; base_path?: string } => {
  try {
    const basePath = path.join(staticDir, 'data', 'base.json');
    if (fs.existsSync(basePath)) {
      return JSON.parse(fs.readFileSync(basePath, 'utf8')) as {
        foundation?: string;
        colors?: Record<string, string>;
        base_path?: string;
      };
    }
  } catch {
    // Use fallback dev config when local base.json is unavailable
  }
  return {};
};

/** Serves `kiosk.html` and local `static/api` files during `vite dev`. */
const kioskDevPlugin = (mode: string): Plugin => {
  const proxyTarget = loadEnv(mode, process.cwd(), '').VITE_PROXY_TARGET;

  return {
    name: 'kiosk-dev-server',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const requestUrl = req.url ? new URL(req.url, 'http://localhost') : undefined;
        if (!requestUrl) {
          next();
          return;
        }

        const base = readLocalBaseConfig();
        const relPath = resolveKioskDevPath(requestUrl.pathname, base.base_path);

        // Serve local static/api/* when no remote proxy target is configured
        if (!proxyTarget && relPath.startsWith('/api/')) {
          const apiFile = path.resolve(staticDir, relPath.slice(1));
          if (apiFile.startsWith(`${path.join(staticDir, 'api')}${path.sep}`) && fs.existsSync(apiFile)) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(fs.readFileSync(apiFile));
            return;
          }
        }

        if (relPath !== '/kiosk.html' && !requestUrl.pathname.endsWith('/kiosk.html')) {
          next();
          return;
        }

        const foundation = base.foundation || 'Landscape';
        const colors = base.colors ? { ...DEFAULT_KIOSK_COLORS, ...base.colors } : DEFAULT_KIOSK_COLORS;
        let url = proxyTarget || `http://${req.headers.host || 'localhost:5173'}`;
        if (!proxyTarget && base.base_path) {
          url = `${url.replace(/\/+$/, '')}/${base.base_path.replace(/^\/+/, '')}`;
        }

        const template = fs.readFileSync(path.join(kioskDir, 'kiosk.html'), 'utf8');
        const kioskScript = fs.readFileSync(path.join(kioskDir, 'kiosk.js'), 'utf8');
        const qrScript = fs.readFileSync(path.join(kioskDir, 'qrcode.js'), 'utf8');

        const html = template
          .replace('{{ foundation }}', escapeHtml(foundation))
          .replace(/\{% if let Some\(favicon\) = favicon %\}[\s\S]*?\{% endif %\}/, '')
          .replace(/\{\{ colors\.(color[1-7]) \}\}/g, (_match, key: string) => colors[key] ?? DEFAULT_KIOSK_COLORS[key])
          .replace('{% include "qrcode.js" %}', () => qrScript)
          .replace('{% include "kiosk.js" %}', () => kioskScript)
          .replace('{{ url|json|safe }}', () => JSON.stringify(url))
          .replace('{{ foundation|json|safe }}', () => JSON.stringify(foundation));

        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(html);
      });
    },
  };
};
