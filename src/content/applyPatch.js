// Pure runtime patch application. No Vite glob, no DOM, no editor imports: this module can be unit
// tested in Node and is shared by the dev middleware path and the production bundled-patch path.

import { applyPlacementPatch, revisionOf, validatePatch } from './PatchSchema.js';
import { authoredPlacementId } from './Ids.js';
import { applyEnvironmentOverrides } from './environment.js';

export const clone = (value) => (value == null ? null : JSON.parse(JSON.stringify(value)));

export function deepMerge(base, over) {
  const out = { ...base };
  for (const [key, value] of Object.entries(over ?? {})) {
    const current = out[key];
    out[key] = value && typeof value === 'object' && !Array.isArray(value) && current && typeof current === 'object' && !Array.isArray(current)
      ? deepMerge(current, value)
      : value;
  }
  return out;
}

/**
 * Validate a raw patch and bake it into the map's authored placements before World.build().
 * Stores the unpatched base for the editor session.
 *
 * @param {string} mapId
 * @param {object|null} mapData map.json contents (mutated in place)
 * @param {object|null} rawPatch untrusted patch object
 * @returns {{mapId: string, basePlacements: object[], baseIds: string[], patch: object|null, revision: string, conflicts: string[]}}
 */
export function applyPatchToMap(mapId, mapData, rawPatch) {
  const hasPlacements = Boolean(mapData && Array.isArray(mapData.placements));
  const base = hasPlacements ? mapData.placements.map((p) => ({ ...p })) : [];
  const revision = revisionOf(base);
  let applied = null;

  if (rawPatch) {
    const result = validatePatch(rawPatch, { mapId });
    if (result.ok) {
      applied = {
        patch: result.patch,
        baseIds: base.map((_, i) => authoredPlacementId(mapId, i)),
        conflicts: [],
      };
      if (hasPlacements) {
        const next = applyPlacementPatch(base, result.patch);
        mapData.placements = next.placements;
        applied.baseIds = next.baseIds;
        applied.conflicts = next.conflicts;
        if (next.conflicts.length) console.warn('[Slop Drift] Patch conflicts:', next.conflicts);
      }
    } else {
      console.warn('[Slop Drift] Ignoring invalid patch for', mapId, result.errors);
    }
  }

  return {
    mapId,
    basePlacements: base,
    baseIds: applied?.baseIds ?? base.map((_, i) => authoredPlacementId(mapId, i)),
    patch: applied?.patch ?? null,
    revision,
    conflicts: applied?.conflicts ?? [],
  };
}

/** Apply the patch's environment overrides on top of the map preset. */
export function applyPatchEnvironmentOverrides(game, environment) {
  applyEnvironmentOverrides(game, environment);
}

/**
 * Apply vehicle and camera overrides after `applySettings`, then the environment.
 * `baseTuning` is the stock/garage tuning captured before any override; the editor keeps it for
 * exact reset and undo. Production passes nothing and the current tuning is the baseline.
 */
export function applyPatchGameOverrides(game, patch, { baseTuning = null } = {}) {
  if (!patch) return baseTuning;

  const vehicles = patch.vehicles ?? {};
  const base = baseTuning ?? clone(game.vehicle?.tuning ?? null);
  if (Object.keys(vehicles).length && game.vehicle?.setTuning && base) {
    game.vehicle.setTuning(deepMerge(base, vehicles));
    game.editorVehicleTuning = game.vehicle.tuning;
  }

  const cameras = patch.cameras ?? {};
  if (Object.keys(cameras).length) {
    if (cameras.mode) game.cameraRig?.setMode(cameras.mode);
    if (game.cameraRig) {
      game.cameraRig.shakeEnabled = cameras.shake !== false;
      game.cameraRig.fovOffset = Number.isFinite(cameras.fovOffset) ? cameras.fovOffset : 0;
    }
  }

  applyPatchEnvironmentOverrides(game, patch.environment);
  return base;
}
