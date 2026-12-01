import { defineConfig } from 'vite';
import { editorPatchPlugin } from './tools/editor/viteEditorPlugin.js';

const isCrazyGames = Boolean(process.env.CRAZYGAMES);

function crazygamesHtmlPlugin() {
  return {
    name: 'crazygames-strip-importmap',
    transformIndexHtml(html) {
      if (!isCrazyGames) return html;
      return html
        // The SDK only belongs in the CrazyGames build; on the web build its global used to block analytics.
        .replace('</title>', '</title>\n    <script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>')
        .replace(/\s*<!--\s*Lets the game run from any static file server[\s\S]*?-->\s*/i, '\n    ')
        .replace(/\s*<script\s+type="importmap">[\s\S]*?<\/script>/i, '')
        // The PWA manifest and touch icon are left out of the CrazyGames zip (see package:crazygames).
        .replace(/\s*<link rel="(?:manifest|apple-touch-icon)"[^>]*>/g, '');
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    __CRAZYGAMES_BUILD__: JSON.stringify(isCrazyGames),
  },
  plugins: [crazygamesHtmlPlugin(), editorPatchPlugin()],
  server: {
    host: true,
    port: 5173,
  },
  build: {
    target: 'es2022',
    sourcemap: !isCrazyGames,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'vendor-three';
        },
      },
    },
  },
});
