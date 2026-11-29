// Dev-only bridge between the editor and the Vite middleware. The fetch code and endpoint path are
// imported only from `import.meta.env.DEV` branches, so they never reach a build. The patch itself is
// applied by the shared runtime content layer, which production also uses for committed patches.

import { applyPatchToMap } from '../../content/applyPatch.js';

const ENDPOINT = '/__editor/patch';

export async function fetchDevPatch(mapId) {
  try {
    const res = await fetch(`${ENDPOINT}?map=${encodeURIComponent(mapId)}`, {
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.patch ?? data ?? null;
  } catch {
    return null;
  }
}

/**
 * Read the map's patch before World.build() and bake it into the authored placements, so collision,
 * landmarks and spawning all start from the edited world — not from the authored one.
 * Stores the unpatched base on `globalThis` for the editor session.
 *
 * Maps without authored placements still load environment / vehicle / camera overrides.
 */
export async function applyDevPatches(mapId, mapData) {
  const raw = await fetchDevPatch(mapId);
  const data = applyPatchToMap(mapId, mapData, raw);
  globalThis.__SLOP_DRIFT_EDITOR_DATA__ = data;
  return data;
}
