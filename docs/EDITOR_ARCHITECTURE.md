# Slop Drift Studio — Architecture

This document describes how the editor is wired into the game, where authority lives, how patches
are validated and applied, how collision stays in sync, and which boundaries keep production builds
clean. It is the companion to `docs/EDITOR.md` (user guide) and `tests/editor.test.mjs` (executable
checks).

---

## 1. Design constraints

1. **One runtime.** The editor uses the live `Game`, `Scene`, `WebGLRenderer`, `World`, `Vehicle`,
   `CameraRig`, `Atmosphere`, input and HUD. There is no second renderer, physics world or frame
   loop.
2. **Authored data is authority.** `map.json` + `props.glb` define the base world. A patch is a
   semantic delta, never a scene dump.
3. **Stable logical identities.** Patches and history never key on Three.js UUIDs, array indices or
   object references.
4. **Collision follows the edit.** Every placement mutation rebuilds the real `World` obstacle set
   before the next physics step.
5. **Dev-only surface.** Editor modules, CSS and write endpoints are loaded behind
   `import.meta.env.DEV`; approved patch *data* is runtime content and ships separately.
6. **Honest capabilities.** Generated, merged, instanced and runtime objects are inspect-only. The
   editor reports what it cannot edit instead of faking per-object control.

---

## 2. Module map

```text
src/
  content/                         runtime content layer (dev + production)
    Ids.js                         stable ID validation, minting, content hash
    PatchSchema.js                 schema, sanitize, validate, apply, revision
    applyPatch.js                  pure patch application to map data + game overrides
    patchRuntime.js                Vite glob of committed patches + re-exports

  editor/                          dev-only editor
    index.js                       mountEditor(game, { open })
    Editor.js                      lifecycle, selection, history, save, test drive, overrides
    editor.css                     compact dark chrome
    core/
      CommandHistory.js            bounded undo/redo with optional coalescing
      EditorCamera.js              independent orbit/fly camera
      Viewport.js                  canvas input, picking, TransformControls, grid, collision lines
      CollisionGeometry.js         pure circle/box line generation
      WorldNodes.js                inspect-only world layer registry
      dom.js                       element/button/select/slider/toggle/toast helpers
    adapters/
      PlacementAdapter.js          authored placements -> records -> proxies + obstacles
    panels/
      Shell.js                     top bar, menus, toolbar, panels, status, drive bar
      HierarchyPanel.js            searchable scene tree
      InspectorPanel.js            numeric + collision editing
      DockPanels.js                assets/environment/vehicle/camera/diagnostics
      ContextMenu.js               viewport/row context menu
    persistence/
      PatchStore.js                save/export/import/draft transport
      devPatches.js                dev fetch + apply before World.build()
      devGame.js                   dev game override application

tools/editor/
  viteEditorPlugin.js              loopback-only, validated patch read/write endpoint

content/editor-patches/
  maps/<map>.json                  committed or draft patches
```

`src/editor/core/*` is game-independent. `src/editor/adapters/PlacementAdapter.js` and the
`Game` hooks are the Slop Drift integration. `src/content/*` is shared by both the editor and the
production runtime.

---

## 3. Boot and lifecycle

### 3.1 Development boot

```text
main.js
  new Game(root)
  game.init()
    loadWorld(mapId, progress)               // shared by boot and in-place map switches
      loadMapData(map)
      applyDevPatches(mapId, mapData)        // fetch /__editor/patch, validate, apply to mapData
      new World(config, mapData)             // collision/landmarks/spawns see the edited map
      world.build()
    buildMapViews(progress)
    finishMap()
      applyActiveVehicleTuning()
      applySettings(settings, { save:false })
      applyEditorGameOverrides(game)         // capture base tuning, apply vehicle/camera/env
    enterMenu()
  if (DEV) mount editor lazily:
    ?editor=1 or F10 -> import('./editor/index.js') -> mountEditor(game)
```

The patch is applied inside `loadWorld()` **before** `new World(...)`. That ordering is what makes
collision, merged landmarks, race gates and spawn selection consistent from the first frame; applying
it after the world exists would leave stale geometry and obstacles. `loadWorld()` also runs on the
game's in-place map switch, so a committed patch applies on a switch without a reload.

The editor itself still reloads the page when its map selector changes maps: it binds a patch,
placement proxies and collision to one map at mount, and a reload is the reliable way to rebuild that
session. The saved map choice and draft survive the reload.

### 3.2 Production boot

```text
main.js
  game.init()
    loadWorld(mapId, progress)
      loadMapData(map)
      applyPatchToMap(mapId, mapData, bundledPatchFor(mapId))
      new World(...)
    buildMapViews(progress)
    finishMap()
      applySettings(...)
      applyPatchGameOverrides(game, contentPatch.patch)
```

The production branch imports only `src/content/patchRuntime.js` (schema + committed JSON), never
`src/editor/*`. If no patch exists, `bundledPatchFor()` returns `null` and the map is untouched.

### 3.3 Editor open/close

`Editor.mount()` (once):

- reads `__SLOP_DRIFT_EDITOR_DATA__` (`basePlacements`, `baseIds`, `patch`, `revision`, `conflicts`);
- captures `vehicleBaseTuning`;
- creates `EditorCamera`, `PatchStore`, `PlacementAdapter` (when prototypes exist) and `Viewport`;
- builds the shell and panels;
- attaches key listeners and `beforeunload`.

`Editor.open()`:

- pauses a running game and remembers to resume on close;
- disables driving input;
- hides the merged `landmarks.group` and shows the proxy root;
- enables viewport editing and collision overlay;
- reapplies environment/vehicle/camera overrides;
- refreshes panels, restores a draft if one exists, and warns on a base-revision mismatch.

`Editor.close()` saves a draft, hides the shell, restores the merged landmarks, disables editing and
resumes the game only if the editor paused it.

### 3.4 Frame loop

`Game.onFrame()` remains the only render loop. When the editor is active it calls
`editor.frame(dt)` and renders with `editor.camera`; in edit mode it skips gameplay camera updates,
meta idle logic and map-specific exposure changes. In Test Drive it keeps the normal gameplay
camera and only updates the editor's metrics/drive bar.

`Editor.frame(dt)` updates the editor camera and target only when not driving, throttles metrics to
4 Hz and never renders. This is why there is no per-frame cost when the editor is closed: the
`Game` branch is false, no editor module is loaded, and no listener remains.

---

## 4. Identity model

| Kind | Shape | Authority |
|---|---|---|
| Authored placement | `bld:<map>:<index>` | `map.json` order, stored in patch `baseIds` |
| Authored with explicit id | the authored `id` | `map.json`; must remain stable across exports |
| Editor object | `obj:<map>:<time36><rand>` | patch `placements.added[].id` |
| World layer | `world:terrain`, `world:roads`, `world:town`, `world:vehicle`, `world:water`, … | `WorldNodes.js`, inspect-only |
| Patch | `mapId` + `schemaVersion` | `PatchSchema.js` |

`Ids.js` provides:

- `isSafeId(value)` — `[A-Za-z0-9_.:-]`, bounded length, no traversal or whitespace;
- `mintObjectId(mapId)` — unique, namespaced, collision-resistant enough for editor objects;
- `authoredPlacementId(mapId, index)` — deterministic fallback;
- `stableHash(text)` — 16-char content hash for `baseRevision`.

The patch stores `baseIds` aligned to the authored placement order. If an authored record's prop
changes for the same ID, `applyPlacementPatch()` reports a conflict instead of silently repainting
the wrong building. If an ID disappears, the override is skipped and reported.

Three.js UUIDs and scene indices are never serialized. The viewport resolves a pick to
`object.userData.editorId`, then asks the adapter for the record.

---

## 5. Placement adapter

`PlacementAdapter` is the single authority for editable placement state:

```text
base[]        unpatched map.json placements (copied before patch application)
baseIds[]     stable IDs aligned to base[]
overrides{}   id -> changed fields
added[]       editor-created placement records with ids
removed       Set<id>
records       Map<id, { id, label, placement, proxy, origin, visible }>
```

`rebuildAll()`:

1. disposes old proxies;
2. recreates records from `base + overrides - removed + added`;
3. creates a proxy per record (`landmarks.createProxy(record.placement)`), positions/rotates/scales it;
4. writes `world.placements` to the flattened records;
5. calls `world.refreshStaticObstacles()`;
6. rebuilds the collision overlay if visible;
7. refreshes hierarchy/inspector/pickables.

`serialize()` emits only changed fields per ID plus `added`, `removed` and `baseIds`. Authored
objects are never rewritten wholesale. `reset()` restores the base and clears overrides.

`blocksRoad(record)` compares the footprint to the road spline sample distance; it produces the
advisory warning in the inspector and diagnostics, not a hard block.

---

## 6. Landmarks and proxies

`Landmarks` originally merged all authored props into a few large meshes for draw-call efficiency.
That is good for gameplay and bad for per-building editing. The refactor keeps both:

- `collectPrototypes()` caches one prototype object per prop name from `props.glb`;
- `buildMerged()` keeps the production/gameplay merged meshes;
- `rebuild()` disposes and rebuilds the merged meshes after a placement change;
- `createProxy(placement)` clones a prototype for the editor, sharing geometry and materials;
- `propNames()` and `propFootprint(name)` drive the asset library and collision footprints;
- `seatHeight(placement)` provides terrain seating.

While editing, the merged group is hidden and `proxyRoot` is visible, so the user sees one
selectable object per placement. Proxies exist only in the editor session and are never serialized.
Closing the editor hides the proxy root and restores the merged group. Test Drive also hides proxies
and shows the merged world, so what you drive is what ships.

---

## 7. Patch schema and application

### 7.1 Schema

```json
{
  "schemaVersion": 1,
  "mapId": "mussoorie",
  "savedAt": "ISO-8601",
  "baseRevision": "16-char hash",
  "placements": {
    "baseIds": ["bld:mussoorie:0"],
    "overrides": { "bld:mussoorie:80": { "x": 725.78, "yaw": 0.9336 } },
    "added": [{ "id": "obj:…", "prop": "P_ChaiTapri", "x": 0, "z": 0, "w": 4, "d": 3 }],
    "removed": ["bld:mussoorie:12"]
  },
  "environment": { "timeOfDay": "sunset", "exposure": 0.58, "fogDensity": 0.00036, "sunIntensity": 4.8 },
  "vehicles": { "drivetrain": { "peakTorque": 450 } },
  "cameras": { "mode": "chase", "fovOffset": 6, "shake": false }
}
```

Limits and validation (`src/content/PatchSchema.js`):

- `schemaVersion` must equal `PATCH_SCHEMA_VERSION` (1);
- `mapId` must be safe and match the target when one is supplied;
- at most 5,000 base IDs / overrides / added / removed entries;
- placement fields: `x`,`z` ±1e6, `y` ±1e6 or `null`, `yaw` ±1e5, `scale` 0.01–100,
  `w`/`d` 0.1–500, `solid` boolean, `prop` safe name;
- environment/vehicle/camera objects are copied shallowly and unknown top-level keys are dropped;
- an invalid patch is rejected as a whole, never applied partially.

`applyPlacementPatch(base, patch)`:

- resolves each authored record's ID from `baseIds[index]`, then a fallback, then
  `bld:<map>:<index>`;
- skips `removed` IDs;
- merges a sanitized override; `y: null` deletes the authored height pin;
- reports prop-type conflicts;
- appends `added` records with their IDs.

`revisionOf(placements)` hashes `prop`, rounded `x`/`z` and `yaw` to detect authored changes.

### 7.2 Application order

1. `applyPatchToMap(mapId, mapData, rawPatch)` copies the unpatched base, validates the patch,
   applies it to `mapData.placements`, and returns the editor data record.
2. `new World(config, mapData)` builds collision, landmarks and spawns from the patched data.
3. `applyPatchGameOverrides(game, patch)` merges vehicle overrides onto the stock tuning, applies
   camera mode/FOV/shake and environment values.
4. In development, `applyEditorGameOverrides()` stores the stock tuning as the editor baseline and
   records `game.editorVehicleTuning`.

`devPatches.js` fetches `/__editor/patch?map=<id>` and calls `applyPatchToMap()`. Production uses
the bundled patch from `patchRuntime.js` and the same `applyPatchToMap()`.

### 7.3 Save path

`PatchStore.save(state)`:

1. `createPatch(state)` normalizes and stamps `savedAt`;
2. `POST /__editor/patch?map=<id>` with `content-type: application/json`;
3. on success, clears the draft and returns `{ path, bytes }`;
4. `Editor.save()` clears `dirty`, sets `patchBaseRevision = baseRevision`, updates status.

Export uses a Blob download and is independent of the dev server. Import validates the file and
applies it in memory; it does not write until Save.

Drafts use `localStorage["slopdrift.editor.draft.<map>"]`, store the full semantic state, and are
restored only after an explicit confirm. A stale draft that equals the current state is discarded.

---

## 8. Development middleware security

`tools/editor/viteEditorPlugin.js` is registered only when `command === 'serve'`. It exposes:

- `GET /__editor/patch?map=<id>` → `{ patch }` or 404;
- `POST /__editor/patch?map=<id>` with a JSON `{ patch }` body → validates, writes atomically,
  returns `{ path, bytes }`.

Guards:

- the socket must be loopback (`127.0.0.1`, `::1`, `localhost`);
- the `Origin` must be loopback or absent (same-origin dev requests);
- `content-type` must be `application/json`;
- the map ID must match `[a-z0-9_-]+` and resolve inside `content/editor-patches/maps/`;
- the patch is validated with the same `validatePatch()` the runtime uses;
- writes go to a temporary file and are renamed, so a crash cannot leave a half-written patch.

The endpoint is not part of `vite preview` or a build. There is no production write path.

---

## 9. Collision pipeline

```text
placement record
  -> PlacementAdapter.flatten()
  -> world.placements
  -> World.pushPlacementObstacles()
       solid === false ? skip
       circles along the long footprint axis
  -> World.refreshStaticObstacles()
       rebuild static circles + spatial index, preserve dynamicObstacles
  -> World.collideObstacle() / collideBarrier()   (gameplay)
  -> Viewport.rebuildCollision()                  (overlay)
```

`World.setObstacles(obstacles)` accepts a full obstacle array, stores `dynamicObstacles` and guards
non-array input. `pushPlacementObstacles()` is the shared placement-to-circle conversion used by
both the initial world build and editor refresh. `refreshStaticObstacles()` re-indexes without
dropping dynamic obstacles (traffic, props, race gates).

`CollisionGeometry.js` is pure and unit-tested:

- `circleSegments(x, z, radius, heightAt)` → closed ring at ground height;
- `boxSegments(...)` → four oriented edges for Tokyo solids;
- `collisionSegments(world)` → all placement circles plus Tokyo boxes;
- it never emits `NaN`; empty worlds produce an empty overlay.

The overlay is a `LineSegments` built with `Float32BufferAttribute` and a computed bounding sphere.
It is rebuilt from `World` data, not from the editor's selection, so what you see is what the car
collides with.

---

## 10. Undo/redo

`CommandHistory` stores `{ label, undo, redo, mergeKey, time }` closures. The editor applies a
change first, then commits the inverse/forward pair. Continuous gestures commit once on release:

- gizmo drag: `beginTransform()` snapshots the record; `endTransform()` commits one entry;
- sliders: `pointerdown`/`focus` capture the before state; `onCommit` commits one entry;
- numeric fields: commit on Enter/blur, not per keystroke;
- toggles/selects: one entry per change.

`mergeKey` coalesces repeated gestures within 1.2 s (for example arrow-key nudges). The stack is
bounded at 200 entries; dropping the oldest entry is safe because each entry is self-contained.

Undo/redo of a placement calls `adapter.applyRecord()` → `rebuildAll()` → collision refresh, so the
physics state is never stale. Undo/redo of environment/vehicle/camera reapplies the live values and
syncs the panel controls. History is not persisted across reloads.

---

## 11. Viewport, picking and gizmos

`Viewport` overlays the real canvas:

- pointer events are captured only while the editor is active and not driving;
- left-click raycasts the proxy list (`record.proxy`) and resolves `userData.editorId`;
- `TransformControls` is attached to the selected proxy; the helper is added to the scene because
  Three.js 0.186 `TransformControls` extends `Controls`;
- `setTool('translate'|'rotate'|'scale'|'select')`, `setSpace('world'|'local')`,
  `setSnap({ translate, rotate, scale })`;
- `editingVisible` hides helpers and disables picking during Test Drive;
- the grid and collision lines are editor-only objects, removed on dispose.

The editor camera (`EditorCamera`) has its own position/target/distance/yaw/pitch, orbit/pan/zoom,
WASD fly while right-dragging, orthographic view presets and `frame(box)`. `CameraRig` is untouched;
`Editor.camera` returns the editor camera in edit mode and `game.cameraRig.camera` while driving.

Picking uses the editor camera; the canvas is the game canvas, so no scissor or separate render
target is needed. That keeps pointer coordinates, device pixel ratio and `TransformControls` math
consistent with the game's resize handling.

---

## 12. Panels and capability reporting

`Shell.js` builds the chrome once and exposes mount points. `HierarchyPanel` renders from adapter
records, never from `scene.children`; `InspectorPanel` renders an editable placement, an
inspect-only generated layer, or the map overview; `DockPanels` owns the five tool tabs and the
diagnostics.

`Editor.capabilities` is derived at runtime:

```js
{
  placements: Boolean(adapter),
  addProps: Boolean(adapter?.prototypes?.size),
  removeProps: Boolean(adapter),
  collision: adapter ? 'footprint circles via World.setObstacles' : 'authored solids (inspect only)',
  source: adapter ? 'map.json placements + props.glb prototypes' : 'procedural scene graph',
  environment: true,
  vehicles: Boolean(game.vehicle),
  camera: true,
  testDrive: Boolean(game.world?.roads?.length),
  importExport: true,
  notes: adapter ? [] : ['No authored placement layer: scene objects are inspect only.']
}
```

The inspector and diagnostics render this report; disabled controls are omitted or explained. This
is how Tokyo/Hollow Creek/Fujimi honestly report inspect-only placements while still allowing
environment, vehicle, camera and Test Drive edits.

---

## 13. Development isolation and Test Drive

### 13.1 Build isolation

- `main.js` imports `./editor/index.js` only inside `if (import.meta.env.DEV)`; the URL check and
  F10 listener live inside that branch.
- `Game.js` imports `devPatches.js` / `devGame.js` only inside `if (import.meta.env.DEV)`.
- `vite.config.js` registers the write plugin only for `serve`.
- Production imports `src/content/patchRuntime.js` for approved data; that module has no editor
  imports.
- The production build is verified by grepping for editor markers and endpoint paths. The current
  build has no `__SLOP_DRIFT_STUDIO__`, `__editor/patch`, `sds-editor`, `SLOP DRIFT STUDIO` or
  `EditorCamera` strings.

### 13.2 Session isolation

`Editor.enterTestDrive()` sets `game.editorDrive = true` and calls the real `beginRun('roam')`.
`Game` guards the following while `editorDrive` is true:

- platform `gameplayStart` / `gameplayStop` and ad hooks;
- run telemetry and analytics;
- party/multiplayer state and network sends;
- meta progression, quests, coins, career and cloud saves;
- leaderboard submission.

`exitTestDrive()` calls `game.enterMenu()`, clears `editorDrive`, restores proxies and the collision
overlay. The editor never writes career or garage data; vehicle overrides are patch data, not player
progression.

### 13.3 Patch data in production

`patchRuntime.js` uses `import.meta.glob('/content/editor-patches/maps/*.json', { eager: true })`.
At build time Vite inlines the committed JSON into a `patchRuntime-*.js` chunk. This is deliberate:
approved edits must reach normal gameplay, but the editor UI and write endpoint must not. With no
patch files, the glob is empty and the chunk contains only the runtime schema.

---

## 14. Extension contracts

### 14.1 A new editable map

Required:

1. `map.json` with `placements` and a `props.glb` prototype library.
2. `World` builds placement collision from `mapData.placements`.
3. `Landmarks.load()` caches prototypes and supports `createProxy`, `propFootprint`, `seatHeight`.
4. Stable IDs (authored or `bld:<map>:<index>`).
5. A capability report that reflects the adapter.

`Editor.mount()` creates `PlacementAdapter` when `game.landmarks?.prototypes?.size` is non-zero.
No new editor class is needed for a map that follows the same placement contract. A map with a
different data shape needs its own adapter implementing the same record/serialize/rebuild surface.

### 14.2 A new editable property

1. `Editor.snapshot(record)` includes the field.
2. `InspectorPanel` renders a control and calls `Editor.setField(record, key, value)`.
3. `PatchSchema.PLACEMENT_FIELDS` / `sanitizePlacement` / `validatePlacement` accept and bound it.
4. `PlacementAdapter.serialize()` includes it and `applyRecord()` applies it to the proxy.
5. `World.pushPlacementObstacles()` uses it if it affects collision.
6. `tests/editor.test.mjs` covers round-trip, undo/redo and collision.

### 14.3 Reusing the core

`core/CommandHistory.js`, `core/EditorCamera.js`, `core/Viewport.js`,
`core/CollisionGeometry.js`, `core/WorldNodes.js` and `core/dom.js` have no Slop Drift imports. A
host must provide:

- a `THREE.Scene`, `WebGLRenderer` canvas and camera;
- a pick callback and a list of pickable objects with `userData.editorId`;
- a `world` with `heightAt` and collision arrays for the overlay;
- a `dom` mount point and a panel implementation.

The shell, hierarchy, inspector and dock are examples, not a framework. The adapter boundary is
where game-specific semantics belong.

---

## 15. Tests and verification

`tests/editor.test.mjs` is a headless Node suite (no browser, no Three.js scene) covering:

- stable IDs: uniqueness, namespacing, safe characters, deterministic fallbacks, hashing;
- patch schema: version, map mismatch, size limits, field ranges, unknown-key stripping,
  `y: null`, solid booleans, empty-patch detection;
- application: base ID order, removals, additions, overrides, conflicts, revision;
- runtime content: `applyPatchToMap` before `World.build`, invalid patch rejection, vehicle merge,
  camera/environment application, no-op without a patch;
- collision: circle/box segment generation, ground sampling, no `NaN`, empty world;
- history: undo/redo, bounds, coalescing, labels;
- development isolation: DEV branches, test-drive guards, middleware registration and path
  containment;
- PatchStore: valid import, invalid import reason, cross-map rejection;
- drafts: round-trip, revision retention, clearing.

Run:

```bash
node tests/editor.test.mjs
npm test
```

`npm test` includes the editor suite last; all 24 suites must pass.

### Performance notes

- The editor adds no work to `Game.onFrame()` when closed: no editor module is loaded, no listener
  is active and the render path is unchanged.
- While open, metrics update at 4 Hz; the editor camera updates once per frame and the game does not
  run a second render.
- Collision overlay geometry is built once per edit/toggle, not per frame.
- Landmark proxies share geometry/materials with the prototypes; the merged gameplay meshes are
  hidden while editing, so draw calls do not double.
- The production `patchRuntime` chunk is ~6.6 KB with no patches; a committed Mussoorie patch adds
  its JSON (about 3 KB in the test patch) to that chunk. No editor UI or Three.js editor code is
  included.

---

## 16. Risks and deliberate limits

| Risk | Mitigation |
|---|---|
| Patch applied after world build would leave stale collision | Apply before `new World`; verify with a collision query in browser tests |
| Authored order changes under a patch | `baseIds` + `baseRevision` warning + conflict reporting |
| Merged landmarks hide per-object edits | Prototype cache + per-placement proxies; merged group restored outside edit mode |
| Collision approximation misses concave props | Footprint `w`/`d` are explicit; inspector shows circle count; decorative toggle available |
| Dev endpoint exposed on a LAN | Loopback socket + Origin check + JSON content type + map path validation |
| Editor code leaks into production | DEV-only dynamic imports + marker grep + separate `src/content` runtime |
| Test Drive mutates progression | `editorDrive` guards platform/meta/network/leaderboard paths; local roam only |
| External GLB import creates a second content path | Deferred; use the Blender/`props.glb` pipeline until an asset manifest is designed |

The main functional limits are listed in `docs/EDITOR.md` §16. The most important one is that only
Mussoorie has authored placements; the editor deliberately does not invent per-building editing for
procedural or merged maps.
