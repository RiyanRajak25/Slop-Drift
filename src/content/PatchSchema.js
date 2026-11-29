// Semantic, versioned patch format for authored map placements.
//
// A patch never stores the Three.js scene. It stores only the authored placement records the editor
// is allowed to change, keyed by stable logical ids, so applying it is deterministic and a Blender
// re-export that shifts indices cannot silently move the wrong building.

import { isSafeId, stableHash } from './Ids.js';

export const PATCH_SCHEMA_VERSION = 1;
export const MAX_PLACEMENTS = 5000;
const MAX_NAME = 96;
const PROP_NAME = /^[A-Za-z0-9_.:-]{1,96}$/;

const PLACEMENT_FIELDS = Object.freeze(['x', 'z', 'y', 'yaw', 'scale', 'w', 'd', 'solid', 'prop']);

export function emptyPatch(mapId) {
  return {
    schemaVersion: PATCH_SCHEMA_VERSION,
    mapId,
    savedAt: null,
    baseRevision: null,
    placements: { baseIds: [], overrides: {}, added: [], removed: [] },
    environment: {},
    vehicles: {},
    cameras: {},
  };
}

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);

function fail(errors, message) {
  errors.push(message);
  return false;
}

/** Copy only the fields the world understands. Unknown keys are dropped, never forwarded. */
export function sanitizePlacement(source) {
  if (!source || typeof source !== 'object') return null;
  const out = {};
  if (typeof source.prop === 'string') out.prop = source.prop;
  for (const key of ['x', 'z', 'y', 'yaw', 'scale', 'w', 'd']) {
    if (isFiniteNumber(source[key])) out[key] = source[key];
  }
  // `y: null` explicitly clears an authored height pin, so "seat to ground" is persistable.
  if (source.y === null) out.y = null;
  if (typeof source.solid === 'boolean') out.solid = source.solid;
  return out;
}

function validatePlacement(value, label, errors) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail(errors, `${label} is not an object`);
  let ok = true;
  if (value.prop !== undefined) {
    if (typeof value.prop !== 'string' || !PROP_NAME.test(value.prop)) ok = fail(errors, `${label}.prop is invalid`);
  }
  for (const key of ['x', 'z']) {
    if (value[key] !== undefined && (!isFiniteNumber(value[key]) || Math.abs(value[key]) > 1e6)) ok = fail(errors, `${label}.${key} is out of range`);
  }
  if (value.y !== undefined && value.y !== null && (!isFiniteNumber(value.y) || Math.abs(value.y) > 1e6)) ok = fail(errors, `${label}.y is out of range`);
  if (value.yaw !== undefined && (!isFiniteNumber(value.yaw) || Math.abs(value.yaw) > 1e5)) ok = fail(errors, `${label}.yaw is out of range`);
  if (value.scale !== undefined && (!isFiniteNumber(value.scale) || value.scale < 0.01 || value.scale > 100)) ok = fail(errors, `${label}.scale must be 0.01..100`);
  for (const key of ['w', 'd']) {
    if (value[key] !== undefined && (!isFiniteNumber(value[key]) || value[key] < 0.1 || value[key] > 500)) ok = fail(errors, `${label}.${key} must be 0.1..500 m`);
  }
  if (value.solid !== undefined && typeof value.solid !== 'boolean') ok = fail(errors, `${label}.solid must be a boolean`);
  return ok;
}

/**
 * Validate an untrusted patch (a file on disk, an imported JSON, a request body).
 * @returns {{ok: boolean, errors: string[], patch: object|null}}
 */
export function validatePatch(input, { mapId = null } = {}) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['Patch is not a JSON object'], patch: null };
  }
  if (input.schemaVersion !== PATCH_SCHEMA_VERSION) {
    fail(errors, `Unsupported schemaVersion ${String(input.schemaVersion)} (expected ${PATCH_SCHEMA_VERSION})`);
  }
  if (typeof input.mapId !== 'string' || !isSafeId(input.mapId) || input.mapId.length > MAX_NAME) {
    fail(errors, 'mapId is missing or invalid');
  } else if (mapId && input.mapId !== mapId) {
    fail(errors, `Patch is for map "${input.mapId}", not "${mapId}"`);
  }
  if (input.baseRevision !== null && input.baseRevision !== undefined && typeof input.baseRevision !== 'string') {
    fail(errors, 'baseRevision must be a string or null');
  }

  const placements = input.placements;
  if (!placements || typeof placements !== 'object' || Array.isArray(placements)) {
    fail(errors, 'placements is missing');
    return { ok: false, errors, patch: null };
  }

  const baseIds = placements.baseIds ?? [];
  if (!Array.isArray(baseIds)) fail(errors, 'placements.baseIds must be an array');
  else {
    if (baseIds.length > MAX_PLACEMENTS) fail(errors, 'placements.baseIds is too large');
    const seen = new Set();
    baseIds.forEach((id, i) => {
      if (!isSafeId(id)) fail(errors, `placements.baseIds[${i}] is invalid`);
      else if (seen.has(id)) fail(errors, `Duplicate object id "${id}"`);
      else seen.add(id);
    });
  }

  const overrides = placements.overrides ?? {};
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
    fail(errors, 'placements.overrides must be an object');
  } else {
    const entries = Object.entries(overrides);
    if (entries.length > MAX_PLACEMENTS) fail(errors, 'placements.overrides is too large');
    for (const [id, value] of entries) {
      if (!isSafeId(id)) { fail(errors, `Override id "${id}" is invalid`); continue; }
      if (!validatePlacement(value, `overrides["${id}"]`, errors)) continue;
      for (const key of Object.keys(value)) {
        if (!PLACEMENT_FIELDS.includes(key)) fail(errors, `overrides["${id}"].${key} is not an editable field`);
      }
    }
  }

  const added = placements.added ?? [];
  if (!Array.isArray(added)) fail(errors, 'placements.added must be an array');
  else {
    if (added.length > MAX_PLACEMENTS) fail(errors, 'placements.added is too large');
    const seen = new Set(baseIds);
    added.forEach((item, i) => {
      if (!validatePlacement(item, `added[${i}]`, errors)) return;
      if (!isSafeId(item.id)) fail(errors, `added[${i}].id is invalid`);
      else if (seen.has(item.id)) fail(errors, `Duplicate object id "${item.id}"`);
      else seen.add(item.id);
      if (typeof item.prop !== 'string') fail(errors, `added[${i}].prop is required`);
      if (!isFiniteNumber(item.x) || !isFiniteNumber(item.z)) fail(errors, `added[${i}] needs x and z`);
    });
  }

  const removed = placements.removed ?? [];
  if (!Array.isArray(removed)) fail(errors, 'placements.removed must be an array');
  else {
    for (const id of removed) if (!isSafeId(id)) fail(errors, `removed id "${String(id)}" is invalid`);
  }

  for (const key of ['environment', 'vehicles', 'cameras']) {
    const value = input[key];
    if (value !== undefined && (value === null || typeof value !== 'object' || Array.isArray(value))) {
      fail(errors, `${key} must be an object`);
    }
  }

  if (errors.length) return { ok: false, errors, patch: null };
  return { ok: true, errors: [], patch: normalizePatch(input) };
}

/** Return a clean copy: fixed key order, sanitized placements, no unknown top-level data. */
export function normalizePatch(input) {
  const base = emptyPatch(input.mapId);
  return {
    ...base,
    savedAt: typeof input.savedAt === 'string' ? input.savedAt : null,
    baseRevision: typeof input.baseRevision === 'string' ? input.baseRevision : null,
    placements: {
      baseIds: [...(input.placements?.baseIds ?? [])],
      overrides: Object.fromEntries(Object.entries(input.placements?.overrides ?? {}).map(([id, value]) => [id, sanitizePlacement(value)])),
      added: (input.placements?.added ?? []).map((item) => ({ id: item.id, ...sanitizePlacement(item) })),
      removed: [...(input.placements?.removed ?? [])],
    },
    environment: { ...(input.environment ?? {}) },
    vehicles: { ...(input.vehicles ?? {}) },
    cameras: { ...(input.cameras ?? {}) },
  };
}

/**
 * Apply a patch to the authored placement list. The authored array is never mutated.
 * @param {object[]} basePlacements records straight from map.json
 * @param {object} patch a validated patch
 * @param {string[]} [fallbackIds] stable ids for the base records when the patch has none yet
 * @returns {{placements: object[], baseIds: string[], conflicts: string[]}}
 */
export function applyPlacementPatch(basePlacements, patch, fallbackIds = null) {
  const p = patch.placements ?? {};
  const storedIds = p.baseIds ?? [];
  const removed = new Set(p.removed ?? []);
  const overrides = p.overrides ?? {};
  const baseIds = [];
  const placements = [];
  const conflicts = [];
  basePlacements.forEach((source, index) => {
    const id = storedIds[index] || fallbackIds?.[index] || `bld:${patch.mapId}:${index}`;
    baseIds.push(id);
    if (removed.has(id)) return;
    const override = overrides[id];
    const record = { ...source };
    if (override) {
      const clean = sanitizePlacement(override);
      const clearY = clean.y === null;
      delete clean.y;
      Object.assign(record, clean);
      if (clearY) delete record.y;
    }
    placements.push(record);
    if (override && typeof override.prop === 'string' && override.prop !== source.prop) {
      // The id no longer describes the authored object: surface it instead of silently repainting.
      conflicts.push(`${id}: prop changed from ${source.prop} to ${override.prop}`);
    }
  });
  for (const item of p.added ?? []) placements.push({ id: item.id, ...sanitizePlacement(item) });
  return { placements, baseIds, conflicts };
}

/**
 * Serialize the editor's in-memory state into a patch.
 * @param {{mapId: string, baseIds: string[], overrides: object, added: object[], removed: string[], baseRevision?: string, environment?: object, vehicles?: object, cameras?: object}} state
 */
export function createPatch(state) {
  return normalizePatch({
    schemaVersion: PATCH_SCHEMA_VERSION,
    mapId: state.mapId,
    savedAt: new Date().toISOString(),
    baseRevision: state.baseRevision ?? null,
    placements: {
      baseIds: state.baseIds ?? [],
      overrides: state.overrides ?? {},
      added: state.added ?? [],
      removed: state.removed ?? [],
    },
    environment: state.environment ?? {},
    vehicles: state.vehicles ?? {},
    cameras: state.cameras ?? {},
  });
}

/** True when the patch changes nothing, so "save" can be skipped and files stay untouched. */
export function isEmptyPatch(patch) {
  const p = patch?.placements;
  if (!p) return true;
  return Object.keys(p.overrides ?? {}).length === 0 && (p.added ?? []).length === 0 && (p.removed ?? []).length === 0
    && Object.keys(patch.environment ?? {}).length === 0
    && Object.keys(patch.vehicles ?? {}).length === 0
    && Object.keys(patch.cameras ?? {}).length === 0;
}

/** A content hash of the authored placements, to warn when Blender data changed under a patch. */
export function revisionOf(placements) {
  return stableHash(JSON.stringify((placements ?? []).map((p) => [p.prop, Math.round(p.x * 100), Math.round(p.z * 100), Math.round(p.yaw * 10000)])));
}
