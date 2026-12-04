// Dev-only game-side bridge. Captures the stock tuning as the editor's reset baseline, then applies
// the saved patch through the same runtime content layer that production uses.

import { applyPatchEnvironmentOverrides, applyPatchGameOverrides, clone } from '../../content/applyPatch.js';

/** Bake the saved patch's vehicle, camera and environment overrides into a freshly built game. */
export function applyEditorGameOverrides(game) {
  const data = globalThis.__SLOP_DRIFT_EDITOR_DATA__;
  if (!data) return;
  data.baseTuning = clone(game.vehicle?.tuning ?? null);
  applyPatchGameOverrides(game, data.patch, { baseTuning: data.baseTuning });
}

/** Environment overrides are applied after applySettings so they win over the map preset. */
export function applyEditorEnvironmentOverrides(game) {
  applyPatchEnvironmentOverrides(game, globalThis.__SLOP_DRIFT_EDITOR_DATA__?.patch?.environment);
}
