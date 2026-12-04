// Production-safe entry point for approved patches. The Vite glob bundles the committed patch JSON
// files at build time; the application logic itself lives in `applyPatch.js` and is shared with the
// development editor. Nothing here imports the editor UI, camera, panels or write middleware.

import { applyPatchToMap } from './applyPatch.js';

const bundled = import.meta.glob('/content/editor-patches/maps/*.json', { eager: true, import: 'default' });

/** The committed patch for a map, or null when the map has none. */
export function bundledPatchFor(mapId) {
  return bundled[`/content/editor-patches/maps/${mapId}.json`] ?? null;
}

export {
  applyPatchEnvironmentOverrides,
  applyPatchGameOverrides,
  applyPatchToMap,
  clone,
  deepMerge,
} from './applyPatch.js';
