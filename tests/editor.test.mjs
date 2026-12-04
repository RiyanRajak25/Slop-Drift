// Slop Drift Studio headless checks: `node tests/editor.test.mjs`.
// Covers stable identities, patch validation/application, collision synchronization, undo/redo and
// the development-only isolation that keeps the editor out of production builds.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { World } from '../src/world/World.js';
import { CommandHistory } from '../src/editor/core/CommandHistory.js';
import { authoredPlacementId, isSafeId, mintObjectId, stableHash } from '../src/content/Ids.js';
import {
  applyPlacementPatch, createPatch, emptyPatch, isEmptyPatch, revisionOf, validatePatch,
} from '../src/content/PatchSchema.js';
import { PatchStore } from '../src/editor/persistence/PatchStore.js';
import { applyPatchGameOverrides, applyPatchToMap } from '../src/content/applyPatch.js';
import { collisionSegments } from '../src/editor/core/CollisionGeometry.js';

let failures = 0;
let passes = 0;
function check(name, ok, detail = '') {
  if (ok) passes += 1;
  else failures += 1;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail ? `  (${detail})` : ''}`);
}

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const read = (file) => readFileSync(join(root, file), 'utf8');

// ---------------------------------------------------------------- stable identities
console.log('\nIdentities');
const minted = Array.from({ length: 50 }, () => mintObjectId('mussoorie'));
check('minted ids are unique', new Set(minted).size === minted.length, `${new Set(minted).size}/50`);
check('minted ids are namespaced to the map', minted.every((id) => id.startsWith('obj:mussoorie:')));
check('minted ids are safe patch keys', minted.every(isSafeId));
check('authored fallback ids are deterministic', authoredPlacementId('mussoorie', 3) === 'bld:mussoorie:3');
check('authored fallback ids are safe', isSafeId(authoredPlacementId('mussoorie', 3)));
check('ids reject traversal and whitespace', !isSafeId('../etc/passwd') && !isSafeId('two words') && !isSafeId(''));
const hashA = stableHash('hello');
check('hash is deterministic', hashA === stableHash('hello') && hashA.length === 16);
check('hash detects source changes', hashA !== stableHash('hello!'));
check('revision tracks authored transforms', revisionOf([{ prop: 'a', x: 1, z: 2, yaw: 0 }]) !== revisionOf([{ prop: 'a', x: 1.1, z: 2, yaw: 0 }]));

// ---------------------------------------------------------------- patch validation
console.log('\nPatch schema');
const base = [
  { prop: 'house', x: 10, z: 20, yaw: 0, scale: 1, w: 8, d: 6 },
  { prop: 'shop', x: 30, z: 40, y: 12, yaw: 1, scale: 1, w: 10, d: 8 },
  { prop: 'tower', x: 50, z: 60, yaw: 2, scale: 1, w: 6, d: 6 },
];
const ids = ['bld:mussoorie:0', 'bld:mussoorie:1', 'bld:mussoorie:2'];
const addedId = 'obj:mussoorie:lamp1';
const patch = createPatch({
  mapId: 'mussoorie',
  baseRevision: 'rev-1',
  baseIds: ids,
  overrides: {
    [ids[0]]: { x: 12, z: 22, yaw: 0.5, solid: false },
    [ids[1]]: { y: null },
  },
  added: [{ id: addedId, prop: 'lamp', x: 5, z: 6, yaw: 0, scale: 1, w: 1, d: 1 }],
  removed: [ids[2]],
  environment: { timeOfDay: 'sunset' },
  vehicles: { hatch: { mass: 1200 } },
  cameras: { fovOffset: 5 },
});
check('created patch has schema version 1', patch.schemaVersion === 1);
check('created patch validates', validatePatch(patch, { mapId: 'mussoorie' }).ok);
check('patch round-trips through JSON', validatePatch(JSON.parse(JSON.stringify(patch)), { mapId: 'mussoorie' }).ok);
check('wrong map is rejected', !validatePatch(patch, { mapId: 'fujimi' }).ok);
check('wrong schema version is rejected', !validatePatch({ ...patch, schemaVersion: 99 }, { mapId: 'mussoorie' }).ok);
check('missing placements are rejected', !validatePatch({ ...patch, placements: null }, { mapId: 'mussoorie' }).ok);
check('duplicate added ids are rejected', !validatePatch({
  ...patch,
  placements: { ...patch.placements, added: [...patch.placements.added, { ...patch.placements.added[0] }] },
}, { mapId: 'mussoorie' }).ok);
check('unsafe override ids are rejected', !validatePatch({
  ...patch,
  placements: { ...patch.placements, overrides: { '../escape': { x: 1 } } },
}, { mapId: 'mussoorie' }).ok);
check('unknown override fields are rejected', !validatePatch({
  ...patch,
  placements: { ...patch.placements, overrides: { [ids[0]]: { x: 1, script: 'alert(1)' } } },
}, { mapId: 'mussoorie' }).ok);
check('out-of-range widths are rejected', !validatePatch({
  ...patch,
  placements: { ...patch.placements, overrides: { [ids[0]]: { w: 5000 } } },
}, { mapId: 'mussoorie' }).ok);
check('non-boolean solid is rejected', !validatePatch({
  ...patch,
  placements: { ...patch.placements, overrides: { [ids[0]]: { solid: 'yes' } } },
}, { mapId: 'mussoorie' }).ok);
check('unknown top-level keys are dropped', validatePatch({ ...patch, evil: true }, { mapId: 'mussoorie' }).patch.evil === undefined);
check('empty patches are recognised', isEmptyPatch(emptyPatch('mussoorie')));
check('a populated patch is not empty', !isEmptyPatch(patch));

// ---------------------------------------------------------------- patch application
console.log('\nPatch application');
const applied = applyPlacementPatch(base, patch);
check('base ids are preserved in order', JSON.stringify(applied.baseIds) === JSON.stringify(ids));
check('removed placement is gone', applied.placements.length === 3, `${applied.placements.length}`);
check('added placement is present', applied.placements.some((p) => p.prop === 'lamp' && p.id === addedId));
const moved = applied.placements.find((p) => p.prop === 'house');
check('transform override is applied', moved.x === 12 && moved.z === 22 && moved.yaw === 0.5);
check('solid:false survives application', moved.solid === false);
const unpinned = applied.placements.find((p) => p.prop === 'shop');
check('y:null clears an authored height pin', unpinned && !('y' in unpinned), `y=${unpinned?.y}`);
check('authored base list is not mutated', base[0].x === 10 && base[1].y === 12);
check('overrides without baseIds fall back deterministically', (() => {
  const fallback = applyPlacementPatch(base, { ...emptyPatch('mussoorie'), placements: { ...emptyPatch('mussoorie').placements, overrides: { 'bld:mussoorie:1': { x: 99 } } } });
  return fallback.baseIds[1] === 'bld:mussoorie:1' && fallback.placements[1].x === 99;
})());
const conflictPatch = createPatch({
  mapId: 'mussoorie', baseIds: ids, overrides: { [ids[0]]: { prop: 'shop' } },
});
const conflict = applyPlacementPatch(base, validatePatch(conflictPatch, { mapId: 'mussoorie' }).patch);
check('a changed prop is reported as a conflict', conflict.conflicts.length === 1, conflict.conflicts[0]);

// ---------------------------------------------------------------- runtime content
console.log('\nRuntime patch application');
const runtimeMap = { placements: base.map((p) => ({ ...p })) };
const runtime = applyPatchToMap('mussoorie', runtimeMap, patch);
check('runtime patches apply before World.build', runtimeMap.placements.length === 3);
check('runtime patches keep the unpatched base for the editor', runtime.basePlacements.length === 3 && runtime.baseIds.length === 3);
check('runtime patches expose the validated patch', runtime.patch?.mapId === 'mussoorie');
check('runtime patches carry the authored revision', runtime.revision === revisionOf(base));
const invalidMap = { placements: base.map((p) => ({ ...p })) };
const warn = console.warn;
console.warn = () => {};
const invalidRuntime = applyPatchToMap('mussoorie', invalidMap, { schemaVersion: 999, mapId: 'mussoorie' });
console.warn = warn;
check('an invalid runtime patch is ignored', invalidRuntime.patch === null && invalidMap.placements.length === 3);

const tuning = { drivetrain: { peakTorque: 300 }, tire: { mu: 1.1 } };
const fakeGame = {
  vehicle: { tuning, setTuning(next) { this.tuning = next; } },
  cameraRig: { mode: 'chase', shakeEnabled: true, fovOffset: 0, setMode(mode) { this.mode = mode; } },
  atmosphere: { timeOfDay: 'day', fog: { density: 0.001 }, sun: { intensity: 3 }, setTimeOfDay(value) { this.timeOfDay = value; } },
  renderer: { toneMappingExposure: 1 },
};
const baseTuning = applyPatchGameOverrides(fakeGame, {
  vehicles: { drivetrain: { peakTorque: 450 } },
  cameras: { fovOffset: 6, shake: false },
  environment: { timeOfDay: 'sunset', exposure: 0.58, fogDensity: 0.00036, sunIntensity: 4.8 },
});
check('vehicle overrides merge onto the stock tuning', fakeGame.vehicle.tuning.drivetrain.peakTorque === 450 && fakeGame.vehicle.tuning.tire.mu === 1.1);
check('the stock tuning is captured for reset', baseTuning.drivetrain.peakTorque === 300);
check('camera overrides reach the rig', fakeGame.cameraRig.fovOffset === 6 && fakeGame.cameraRig.shakeEnabled === false);
check('environment overrides reach the atmosphere', fakeGame.atmosphere.timeOfDay === 'sunset' && fakeGame.atmosphere.fog.density === 0.00036);
check('exposure overrides reach the renderer', fakeGame.renderer.toneMappingExposure === 0.58);
const untouched = applyPatchGameOverrides(fakeGame, null);
check('a map without a patch is untouched', untouched === null && fakeGame.cameraRig.fovOffset === 6);

// ---------------------------------------------------------------- collision sync
console.log('\nCollision synchronization');
const world = new World();
const solid = { prop: 'house', x: 100, z: 100, yaw: 0, scale: 1, w: 10, d: 6 };
const hit = () => {
  const out = { hit: false, depth: 0, nx: 0, nz: 0 };
  world.collideObstacle(100, 0, 100, 1, out);
  return out;
};
const hitAt = (x, z) => {
  const out = { hit: false, depth: 0, nx: 0, nz: 0 };
  world.collideObstacle(x, 0, z, 1, out);
  return out;
};
world.placements = [solid];
world.setObstacles([200, 200, 1]);
world.refreshStaticObstacles();
check('solid placement generates collision circles', world.staticObstacles.length > 0, `${world.staticObstacles.length / 3} circles`);
check('a vehicle at the placement collides', hit().hit);
check('dynamic scenery circles are preserved', world.dynamicObstacles.length === 3 && world.obstacles.length > 3);
solid.x = 140;
world.refreshStaticObstacles();
check('after a move the new position collides', hitAt(140, 100).hit);
check('the old position has no stale collision', !hitAt(100, 100).hit);
solid.solid = false;
world.refreshStaticObstacles();
check('decorative placement generates no collision', world.staticObstacles.length === 0 && !hitAt(140, 100).hit);
delete solid.solid;
world.placements = [];
world.refreshStaticObstacles();
check('deleting a placement removes its collision', world.staticObstacles.length === 0 && !hitAt(140, 100).hit);
check('dynamic obstacles survive a static rebuild', world.dynamicObstacles.length === 3);

// Undo/redo must push the same authoritative state back into collision.
console.log('\nUndo / redo');
let value = 1;
const history = new CommandHistory({ limit: 3 });
history.commit({ label: 'one', undo: () => { value = 0; }, redo: () => { value = 1; } });
history.undo();
check('undo runs the reverse command', value === 0);
history.redo();
check('redo runs the forward command', value === 1);
history.undo();
history.commit({ label: 'two', undo: () => { value = 0; }, redo: () => { value = 2; } });
check('a new command invalidates redo', !history.canRedo);
check('history exposes the undo label', history.undoLabel === 'two');
history.clear();
check('clear empties both stacks', !history.canUndo && !history.canRedo);
const bounded = new CommandHistory({ limit: 2 });
for (let i = 0; i < 5; i += 1) bounded.commit({ label: `c${i}`, undo: () => {}, redo: () => {} });
check('history memory is bounded', bounded.depth === 2, `${bounded.depth}`);
const merged = new CommandHistory();
merged.commit({ label: 'nudge', mergeKey: 'x', undo: () => {}, redo: () => {} });
merged.commit({ label: 'nudge', mergeKey: 'x', undo: () => {}, redo: () => {} });
check('a continuous gesture coalesces into one entry', merged.depth === 1);

const undoWorld = new World();
const undoPlacement = { prop: 'house', x: 100, z: 100, yaw: 0, scale: 1, w: 10, d: 6 };
undoWorld.placements = [undoPlacement];
undoWorld.refreshStaticObstacles();
const collisionAt = (x, z) => {
  const out = { hit: false, depth: 0, nx: 0, nz: 0 };
  undoWorld.collideObstacle(x, 0, z, 1, out);
  return out.hit;
};
const moveCommand = new CommandHistory();
moveCommand.commit({
  label: 'Move house',
  undo: () => { undoPlacement.x = 100; undoWorld.refreshStaticObstacles(); },
  redo: () => { undoPlacement.x = 140; undoWorld.refreshStaticObstacles(); },
});
undoPlacement.x = 140;
undoWorld.refreshStaticObstacles();
check('edited collision follows the object', collisionAt(140, 100) && !collisionAt(100, 100));
moveCommand.undo();
check('undo restores the old collision', collisionAt(100, 100) && !collisionAt(140, 100));
moveCommand.redo();
check('redo restores the new collision', collisionAt(140, 100) && !collisionAt(100, 100));

// ---------------------------------------------------------------- isolation
console.log('\nCollision overlay');
const circlePoints = collisionSegments({ obstacles: [10, 20, 4], heightAt: () => 5 }, { segments: 4 });
check('a circle becomes a closed ring', circlePoints.length === 4 * 2 * 3, `${circlePoints.length / 3} vertices`);
check('circle vertices sit on the sampled ground', circlePoints[1] === 5.35);
const boxPoints = collisionSegments({
  obstacles: [],
  tokyoSolids: [{ p: { x: 100, y: 0, z: 50 }, box: { tx: 1, tz: 0, length: 10, width: 4 } }],
  heightAt: () => 2,
}, { segments: 4 });
check('a Tokyo box becomes four edges', boxPoints.length === 8 * 3, `${boxPoints.length / 3} vertices`);
check('box corners use the real half extents', boxPoints.includes(90) && boxPoints.includes(110) && boxPoints.includes(46) && boxPoints.includes(54));
check('the overlay never emits NaN', [...circlePoints, ...boxPoints].every(Number.isFinite));
const emptyPoints = collisionSegments({ obstacles: [], tokyoSolids: [] });
check('an empty world produces an empty overlay', emptyPoints.length === 0);

// ---------------------------------------------------------------- drafts
console.log('\nDrafts');
const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => (memory.has(key) ? memory.get(key) : null),
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: (key) => memory.delete(key),
};
const draftStore = new PatchStore({ mapId: 'mussoorie', baseRevision: 'rev-1' });
draftStore.saveDraft({ overrides: { [ids[0]]: { x: 99 } }, added: [], removed: [], environment: { timeOfDay: 'night' }, vehicles: {}, cameras: {} });
const draft = draftStore.readDraft();
check('a draft round-trips through localStorage', draft?.environment?.timeOfDay === 'night' && draft?.overrides?.[ids[0]]?.x === 99);
check('a draft keeps the base revision for conflict review', draft?.baseRevision === 'rev-1');
draftStore.clearDraft();
check('clearing a draft removes it', draftStore.readDraft() === null);
delete globalThis.localStorage;

// ---------------------------------------------------------------- isolation
console.log('\nDevelopment isolation');
const game = read('src/core/Game.js');
const main = read('src/main.js');
const vite = read('vite.config.js');
const plugin = read('tools/editor/viteEditorPlugin.js');
check('editor patches load only behind import.meta.env.DEV', /if \(import\.meta\.env\.DEV\) \{[\s\S]{0,300}applyDevPatches/.test(game));
check('editor overrides load only behind import.meta.env.DEV', /if \(import\.meta\.env\.DEV\) \{[\s\S]{0,300}applyEditorGameOverrides/.test(game));
const gameplayStartLines = game.split('\n').filter((line) => line.includes('platform?.gameplayStart()'));
check('test drive bypasses platform gameplayStart', gameplayStartLines.length > 0
  && gameplayStartLines.every((line) => /!\s*(this\.)?editor(Drive|\?\.active)/.test(line)));
check('test drive bypasses run telemetry', /if \(!editorDrive\) \{[\s\S]{0,300}track\('run_start'/.test(game));
check('test drive bypasses meta progression frames', /if \(this\.state === 'running' && !this\.editorDrive\) this\.meta\.frame/.test(game));
check('test drive bypasses leaderboard submission', /if \(this\.editorDrive\) return;/.test(game));
check('main.js only boots the editor in dev', /if \(!import\.meta\.env\.DEV\) return;/.test(main) && /import\('\.\/editor\/index\.js'\)/.test(main));
check('F10 is registered only inside the dev branch', main.indexOf("event.key !== 'F10'") > main.indexOf('if (!import.meta.env.DEV) return;'));
check('the write middleware is serve-only', /apply: 'serve'/.test(plugin));
check('the write middleware is registered in vite', /editorPatchPlugin\(\)/.test(vite));
check('the plugin restricts writes to its maps directory', /content', 'editor-patches', 'maps'/.test(plugin));
check('the plugin validates the map id before touching disk', /MAP_ID\.test\(mapId\)/.test(plugin));

// ---------------------------------------------------------------- import path
console.log('\nPatchStore import');
const store = new PatchStore({ mapId: 'mussoorie', baseRevision: 'rev-1' });
check('a valid patch imports', store.import(JSON.stringify(patch)).mapId === 'mussoorie');
let importError = '';
try { store.import('{"schemaVersion":1}'); } catch (error) { importError = error.message; }
check('an invalid patch fails with a reason', /placements is missing/.test(importError), importError.slice(0, 60));
let mapError = '';
try { store.import(JSON.stringify({ ...patch, mapId: 'fujimi' })); } catch (error) { mapError = error.message; }
check('a patch for another map cannot be imported', /not "mussoorie"/.test(mapError), mapError.slice(0, 60));

console.log(`\n${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
