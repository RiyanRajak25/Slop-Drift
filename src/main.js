import { Game } from './core/Game.js';
import { installTelemetry, isProductionHost, track } from './net/telemetry.js';

installTelemetry();
const host = typeof window !== 'undefined' ? window.location.hostname : '';
const isCrazyBuild = typeof __CRAZYGAMES_BUILD__ !== 'undefined' && __CRAZYGAMES_BUILD__;
// Production hosts only: preview deployments (slop-drift-<hash>.vercel.app) must not count as real page views.
if (!isCrazyBuild && isProductionHost(host)) {
  import('@vercel/analytics').then(({ inject }) => inject()).catch(() => {});
}

const root = document.querySelector('#app');
const game = new Game(root);
// Handy for debugging from the console; nothing in the game reads it.
globalThis.__SLOP_DRIFT__ = game;

game.init().then(() => {
  if (!import.meta.env.DEV) return;
  // Slop Drift Studio is loaded lazily from a development-only branch. Neither this module nor the
  // editor CSS/endpoints exist in a production or CrazyGames bundle.
  const params = new URLSearchParams(window.location.search);
  const wantsEditor = params.get('editor') === '1';
  let editor = null;
  let loading = null;

  const ensureEditor = async (open) => {
    if (!editor) {
      loading ??= import('./editor/index.js').then(({ mountEditor }) => mountEditor(game, { open }));
      editor = await loading;
    }
    if (open && !editor.active) await editor.open();
    return editor;
  };

  globalThis.__SLOP_DRIFT_STUDIO__ = {
    open: () => ensureEditor(true),
    close: () => editor?.close(),
    get editor() { return editor; },
  };

  window.addEventListener('keydown', (event) => {
    if (event.key !== 'F10') return;
    event.preventDefault();
    event.stopPropagation();
    if (editor?.active) editor.close();
    else ensureEditor(true).catch((error) => console.error('[Slop Drift Studio]', error));
  }, true);

  if (wantsEditor) {
    ensureEditor(true).catch((error) => {
      console.error('[Slop Drift Studio]', error);
    });
  }
}).catch((error) => {
  console.error(error);
  track('boot_failed', { message: String(error?.message || error).slice(0, 300) });
  const failure = document.createElement('section');
  failure.className = 'fatal-error';
  const title = document.createElement('h2');
  title.textContent = 'Slop-Drift could not start';
  const detail = document.createElement('p');
  detail.textContent = String(error?.message || error);
  failure.append(title, detail);
  if (/webgl|graphics context/i.test(detail.textContent)) {
    const hint = document.createElement('p');
    hint.textContent = 'The game needs WebGL 2. Try a current desktop browser with hardware acceleration enabled.';
    failure.appendChild(hint);
  }
  root.appendChild(failure);
});
