// Stable logical identities. Nothing here depends on a Three.js UUID, a scene child index or a
// transient array position at runtime.

const SAFE_ID = /^[a-z0-9][a-z0-9:_.-]{0,95}$/i;

let counter = 0;

/** A generated identity for an editor-created object: stable once saved, unique per map. */
export function mintObjectId(mapId, prefix = 'obj') {
  counter += 1;
  const time = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 0x1000000).toString(36);
  return `${prefix}:${mapId}:${time}${rand}${counter.toString(36)}`;
}

/**
 * Deterministic fallback identity for an authored placement that predates the patch layer.
 * The patch file stores the authoritative list; this only covers the first save of a map.
 */
export function authoredPlacementId(mapId, index) {
  return `bld:${mapId}:${index}`;
}

export function isSafeId(value) {
  return typeof value === 'string' && SAFE_ID.test(value);
}

/** Deterministic short hash, used to detect that authored source data changed under a patch. */
export function stableHash(text) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'));
}
