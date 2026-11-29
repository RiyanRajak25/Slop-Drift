// Runtime environment overrides. Kept in a tiny module so `Game.applySettings` can reapply an
// approved patch's look after a quality/time-of-day change without importing the patch schema.

export function applyEnvironmentOverrides(game, environment) {
  if (!environment || typeof environment !== 'object') return;
  const at = game?.atmosphere;
  if (!at) return;
  if (environment.timeOfDay) at.setTimeOfDay(environment.timeOfDay);
  if (Number.isFinite(environment.exposure) && game.renderer) game.renderer.toneMappingExposure = environment.exposure;
  if (Number.isFinite(environment.fogDensity) && at.fog) at.fog.density = environment.fogDensity;
  if (Number.isFinite(environment.sunIntensity) && at.sun) at.sun.intensity = environment.sunIntensity;
}
