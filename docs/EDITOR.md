# Slop Drift Studio

Slop Drift Studio is the development-only visual editor for Slop Drift. It edits the real
Three.js scene, the real `World` collision data, the real vehicle tuning and the real camera rig.
It does not run a second renderer, a second physics world or a second game loop, and it is not
present in normal or CrazyGames production bundles.

The editor writes **semantic patches** next to the authored map data. A patch stores only what
changed: placement overrides, added/removed objects, environment values, vehicle tuning and camera
settings. The authored `map.json`, `props.glb` and Blender pipeline remain the source of truth.

---

## 1. Launch

Requirements: Node.js 20+, npm, and a desktop browser with WebGL 2.

```bash
npm install
npm run dev
```

Open:

```text
http://localhost:5173/?editor=1
```

Or let Vite open the editor URL for you:

```bash
npm run dev:editor
```

Controls:

| Action | Key |
|---|---|
| Open / close the editor | `F10` |
| Close the editor from the UI | Top-right close button |
| Close while driving | `Esc`, the drive-bar button, or `F10` |

The editor is available only when `import.meta.env.DEV` is true. In a production build the
`?editor=1` parameter does nothing, `F10` is not registered, the editor modules are not imported and
the `/__editor/patch` endpoint does not exist. Approved patches are still applied in production by
the small runtime content layer described in §13.

### First-run checklist

1. The editor opens on the map that the game loaded (Mussoorie when selected in the title screen).
2. The hierarchy lists **Buildings**, **Editor objects** and **World · inspect only**.
3. The status bar reports FPS, draw calls, triangles, object count and `SAVED`.
4. Click a building in the viewport. The inspector shows its stable ID, transform, footprint and
   collision state.
5. Press `F10` twice: the editor hides, the normal game HUD returns, and the editor comes back.

---

## 2. Interface

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ File  Edit  View  Map  Help            Undo Redo   Test Drive   Save  ✕  │
├───────────────┬──────────────────────────────────────┬───────────────────┤
│ Scene         │                                      │ Inspector         │
│ search        │            real game canvas          │ transform         │
│ Buildings     │       (editor camera + gizmo)        │ collision         │
│ Editor objects│                                      │ actions           │
│ World layers  │                                      │                   │
│               ├──────────────────────────────────────┤                   │
│               │ toolbar · grid/collision · snap      │                   │
│               ├──────────────────────────────────────┤                   │
│               │ Assets Environment Vehicle Camera…   │                   │
├───────────────┴──────────────────────────────────────┴───────────────────┤
│ FPS  DRAW  TRIS  OBJ  MAP  SEL  note            HIST  SAVED/UNSAVED      │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Scene** — authored buildings, editor-created objects and inspect-only world layers. Search
  matches label, prop name and stable ID. The eye button hides a proxy in the editor only; it does
  not change gameplay or the patch.
- **Viewport** — the real game canvas, rendered by the existing `Game` frame loop with the editor
  camera. All panels overlay it, so picking and `TransformControls` use the same canvas rectangle.
- **Inspector** — numeric transform, footprint, height, solid/decorative state, collision summary,
  road-corridor warning and object actions.
- **Dock** — Assets, Environment, Vehicle, Camera and Diagnostics. Resize it with the handle above
  the tabs; collapse it with the chevron in the tab row.
- **Status bar** — `HIST` is the undo depth. The save state is `SAVED`, `UNSAVED CHANGES`,
  `SAVING…` or `SAVE FAILED`.

Panels are resizable by dragging the vertical handles, and collapsible from their chevrons or the
**View** menu. The layout is not persisted between reloads.

### Editor camera

| Input | Action |
|---|---|
| Right-drag | Orbit |
| Middle-drag | Pan |
| Wheel | Zoom |
| Right-drag + `W A S D` | Fly; `Q`/`E` down/up, `Shift` faster |
| `F` | Frame selection (or the map when nothing is selected) |
| View → Perspective/Top/Front/Side | Snap to an axis view |

The editor camera is completely separate from `CameraRig`. It is not saved into the patch and it is
never used by normal gameplay. Test Drive switches back to the gameplay camera automatically.

---

## 3. Selecting and transforming objects

- Click a building proxy in the viewport, or a row in **Scene**.
- Double-click a row to select and frame it.
- Right-click a row or the viewport to open the context menu: **Focus selection**, **Duplicate**,
  **Snap to ground**, **Copy stable ID**, **Delete**.
- `Q` select, `W` move, `E` rotate, `R` scale. The gizmo appears on the selected proxy.
- The toolbar switches between **World** and **Local** space and sets translation/rotation snapping.
- Numeric inspector fields commit on `Enter` or blur; a gizmo drag creates one undo entry when the
  drag ends.

Editable placement fields:

| Field | Meaning |
|---|---|
| `X`, `Z` | World position in metres |
| `Rotation` | Yaw in degrees (stored as radians) |
| `Scale` | Uniform visual scale |
| `Width`, `Depth` | Collision footprint in metres |
| `Height` | Manual Y. Clearing it seats the object on the terrain again |
| `Prop` | Prototype; only editor-created objects can change it |
| `Collision` | Solid or decorative |

Authored buildings keep their authored prop type; duplicate the object if you need a different
prototype. The patch stores only fields that differ from `map.json`.

### Adding objects

Open **Dock → Assets**. The library lists every prototype in the map's `props.glb` with its
footprint. Filter by name and press **Add at target**. The new object is placed at the editor camera
target, gets a stable `obj:<map>:…` ID, appears under **Editor objects**, and collides immediately.
You can then move, rotate, scale, retype or duplicate it.

### Duplicating and deleting

`Ctrl+D` duplicates the selection with a new stable ID and offsets it slightly. `Delete` removes the
selection. Authored objects are stored in the patch's `removed` list; they are not edited in
`map.json`. Both operations are undoable and collision is rebuilt on every step.

---

## 4. Collision

Collision is derived from the same placement record the renderer uses, then pushed through the real
`World` collision API:

- `World.setObstacles()` stores the editor's obstacle set.
- `World.refreshStaticObstacles()` rebuilds the static circles and re-indexes them while preserving
  dynamic obstacles.
- `World.collideObstacle()` and `collideBarrier()` are the same functions the car uses in gameplay.

There are no editor-only invisible walls. Moving a solid object moves its collision; deleting it
removes its collision; toggling **Decorative** removes its collision so the car passes through.

The overlay (`C`, or **Dock → Diagnostics → Toggle collision**) draws the actual collision set:

- Mussoorie and other placement maps: one ring per collision circle.
- Tokyo: oriented boxes from `tokyoSolids`.
- The overlay is rebuilt from `World` data, not from a separate editor model.

`Diagnostics → Rebuild collision` forces a rebuild after external changes. The inspector shows the
circle count and radius for the selected object, and a warning when its footprint overlaps a road
corridor. The warning is advisory: it does not block the edit.

Tokyo has no authored placement layer, so its scene is inspect-only. Its 8,900+ collision shapes are
still drawn by the overlay and can be inspected, but they cannot be moved individually because they
come from the procedural city builder.

---

## 5. Environment

**Dock → Environment** edits the live atmosphere without changing the saved game settings:

| Control | Range |
|---|---|
| Time of day | Dawn / Day / Sunset / Night |
| Exposure | 0.20 – 2.00 |
| Fog density | 0 – 0.012 |
| Sun intensity | 0 – 12 |

Changes apply immediately to `Atmosphere`, the renderer's tone-mapping exposure and the sun light.
They are stored in the patch under `environment` and reapplied after `applySettings()` on reload, so
the map preset stays the baseline and **Reset environment** restores it exactly.

---

## 6. Vehicle tuning

**Dock → Vehicle** edits the active car's tuning:

| Field | Range |
|---|---|
| Peak torque | 150 – 600 N·m |
| Final drive | 2.5 – 5.5 |
| Spring front / rear | 20,000 – 100,000 N/m |
| Anti-roll front / rear | 5,000 – 60,000 N/m |
| Tyre grip μ | 0.60 – 1.80 |
| Brake force | 8,000 – 30,000 N |

The editor captures the stock/garage tuning as its baseline before applying overrides. Overrides are
merged onto that baseline, so **Reset tuning** and undo return exactly to stock rather than to a
partially overridden value. Changes apply to the live vehicle immediately and are persisted under
`vehicles` in the patch.

Vehicle overrides are global to the active car, not per-map garage state. They do not write career,
coins, upgrades or cloud saves.

---

## 7. Camera

**Dock → Camera** controls the Test Drive camera:

| Control | Meaning |
|---|---|
| Test-drive camera | `chase`, `far`, `hood`, `cockpit` |
| FOV offset | −20° – +20°, applied on top of the mode's base FOV |
| Camera shake | Enables impact/shift shake during Test Drive |

Camera overrides are stored under `cameras` and applied through `CameraRig` (`setMode`,
`shakeEnabled`, `fovOffset`). They never affect the editor camera.

---

## 8. Diagnostics

**Dock → Diagnostics** reports:

- FPS, draw calls, triangles, shader programs, geometries, textures.
- Placement count, proxy count, collision shapes, added/removed counts, dirty state.
- GPU and WebGL version from `WEBGL_debug_renderer_info`.
- A capability report: placements editable/inspect-only, add/remove, environment, vehicle, camera,
  test drive, import/export, collision source.
- Road-corridor warnings, each linking to the offending object.
- A bounded session log (last 200 actions, last 40 shown).

Use it to confirm that an edit changed collision (shape count), to find objects placed across a road,
and to check the renderer cost before and after a change.

---

## 9. Saving, loading and drafts

### Save

`Ctrl+S`, the **Save** button or **File → Save map patch** writes:

```text
content/editor-patches/maps/<map-id>.json
```

The write goes through the development-only Vite middleware. It validates the patch, resolves the
path, writes atomically and returns the byte count. The status bar changes to `SAVED` and the base
revision is updated, so a later reload does not report a false conflict.

### Reload

Reloading the page applies the patch before `World.build()`, so collision, merged landmarks and
spawn points all start from the edited world. The editor reopens from `?editor=1`.

### Export / import

- **File → Export patch JSON** (`Ctrl+E`) downloads `<map>.editor-patch.json`. This is the fallback
  when the dev middleware is unavailable.
- **File → Import patch JSON…** validates the file, rejects another map's patch, applies it to the
  live editor and marks the session dirty. Import does not write to disk until you save.

### Revert

**File → Revert all changes** clears placements, environment, vehicle and camera overrides, restores
the authored map, clears history and marks the session saved. It asks for confirmation when the
session is dirty.

### Drafts and unsaved warnings

- Closing the editor or unloading the page writes a draft to
  `localStorage["slopdrift.editor.draft.<map>"]`.
- A `beforeunload` prompt appears while there are unsaved changes.
- On the next mount, the editor offers to restore the draft. Accepting applies it and keeps the
  session dirty; dismissing deletes it.
- Drafts are per map and are cleared by a successful save.

### Base-revision conflicts

Every patch records `baseRevision`, a hash of the authored placements it was based on. When
`map.json` changes under a patch (for example after a Blender re-export), the editor shows:

> The authored map changed since this patch was saved. Review overrides before saving.

The patch is still applied, because object IDs are stable. Review the scene, then save to accept the
new revision. A removed or renamed authored object is reported as a patch conflict in the console
and is skipped rather than guessed at.

### Patch shape

```json
{
  "schemaVersion": 1,
  "mapId": "mussoorie",
  "savedAt": "2026-11-29T16:10:00.241Z",
  "baseRevision": "fd7f4c7117515cf8",
  "placements": {
    "baseIds": ["bld:mussoorie:0", "…"],
    "overrides": {
      "bld:mussoorie:80": { "x": 725.78, "z": -7.84, "yaw": 0.9336 }
    },
    "added": [
      { "id": "obj:mussoorie:mx1zweu362atq1", "prop": "P_ChaiTapri", "x": 690, "z": -20, "yaw": 0, "scale": 1, "w": 4.2, "d": 3.1 }
    ],
    "removed": ["bld:mussoorie:12"]
  },
  "environment": { "timeOfDay": "sunset", "exposure": 0.58 },
  "vehicles": { "drivetrain": { "peakTorque": 450 } },
  "cameras": { "fovOffset": 6, "shake": false }
}
```

`schemaVersion`, `mapId` and the stable IDs are required. Unknown top-level keys are dropped, values
are range-checked and sanitized, and an invalid patch is ignored with a console warning instead of
being applied partially.

---

## 10. Test Drive

Press **Test Drive** in the top bar. The editor:

1. Saves a draft.
2. Calls the real `game.beginRun('roam')` with `game.editorDrive = true`.
3. Reapplies the editor's vehicle and camera overrides.
4. Enables driving input and shows the speed/gear bar.

This is the real car, real physics, real collision and real camera in the edited world. It is a local
roam run only:

- no platform `gameplayStart`/`gameplayStop`;
- no run telemetry, analytics or ad calls;
- no career, quest, coin or progression updates;
- no cloud save or leaderboard submission;
- no multiplayer or party state.

`Esc`, **Back to Editor** or `F10` returns to edit mode. Test Drive is unavailable on maps without a
loop route.

---

## 11. Map capabilities

| Map | Placements | Add/remove | Environment | Vehicle | Camera | Test Drive | Collision overlay |
|---|---|---|---|---|---|---|---|
| Mussoorie | editable | yes | yes | yes | yes | yes | circles |
| Fujimi | inspect only | no | yes | yes | yes | yes | world collision |
| Tokyo | inspect only | no | yes | yes | yes | yes | oriented boxes |
| Hollow Creek | inspect only | no | yes | yes | yes | yes | world collision |
| Monsoon Run | inspect only | no | yes | yes | yes | yes | world collision |
| Alpine | inspect only | no | yes | yes | yes | yes | world collision |
| APEX | inspect only | no | yes | yes | yes | yes | world collision |

Only Mussoorie has an authored `map.json` placement layer and a `props.glb` prototype library.
Fujimi's layout is a road/scenery export, not a placement list, so its buildings cannot be selected
individually without a new map adapter. Environment, vehicle, camera and Test Drive still work on
every map and persist in that map's patch.

The **Diagnostics → Map capabilities** panel is the authoritative runtime report; it is generated
from the loaded world, not from this table.

---

## 12. Blender integration

Authored data lives under `src/assets/maps/<map>/`:

```text
src/assets/maps/mussoorie/map.json      placements + terrain metadata
src/assets/maps/mussoorie/props.glb     prototype library
src/assets/maps/mussoorie/terrain.bin   height samples
tools/blender/mussoorie/                authoring scripts
```

Conventions:

- Blender is Z-up; the game is Y-up. **Blender +Y maps to game −Z.**
- Placement `yaw` is radians around the game Y axis.
- A placement's `w`/`d` is its collision footprint; the editor turns it into circles along the long
  axis.
- `map.json` placement order defines the fallback stable IDs `bld:<map>:<index>`.
- The patch stores `baseIds` in that order. Reordering `map.json` changes the IDs; the editor reports
  conflicts rather than silently moving the wrong building.

The editor never runs `build_map.py` or `export_map.py`. Re-export from Blender deliberately, then
reload the editor. Expect the base-revision warning; review the scene and save to accept it. Keep the
patch file in version control only when the change is approved for normal gameplay.

Fujimi's authored assets are `layout.json` + `fujimi.glb`; they are scenery, not editable
placements. The same Blender conventions apply.

---

## 13. Production packaging

Approved patches are runtime content, not editor content. `src/content/patchRuntime.js` bundles
`content/editor-patches/maps/*.json` with `import.meta.glob` and applies them in `Game.init()` before
`World.build()`. The editor UI, editor camera, panels and write middleware are never imported by a
production build.

```bash
npm run build
npm run preview
```

CrazyGames (PowerShell; the npm script is POSIX-only):

```powershell
$env:CRAZYGAMES='1'
$env:VITE_API_HOST='https://slop-drift-api.harshitsibisht.workers.dev'
npm run build
```

Verify isolation:

```powershell
Select-String -Path dist\assets\*.js -Pattern '__SLOP_DRIFT_STUDIO__','__editor/patch','sds-editor' -SimpleMatch
```

All three must be absent. `dist/assets/patchRuntime-*.js` may exist; it contains only the runtime
schema and any committed patches. With no patch files it is a small empty runtime. A committed patch
adds its JSON to that chunk, which is the intended way approved edits reach players.

The dev middleware is registered only by `vite.config.js` when `command === 'serve'`. It is not part
of `vite preview`, and it rejects non-loopback sockets, cross-origin requests, non-JSON bodies and
map IDs outside its maps directory.

---

## 14. Adding a map adapter

The generic editor core (`src/editor/core/*`) does not know about Slop Drift. Map-specific editing is
behind `PlacementAdapter` and the data contract in `Game`.

To make a map's objects editable:

1. Author a placement list (`map.json`) and a `props.glb` prototype library.
2. Ensure `World` builds from `mapData.placements` and `Landmarks.load()` caches
   `this.prototypes` for those prop names.
3. Give every placement a stable identity. The default is `bld:<map>:<index>`; if the authored data
   already carries an `id`, keep it stable across exports.
4. Confirm `PlacementAdapter` can create a proxy (`landmarks.createProxy(placement)`) and a
   footprint (`landmarks.propFootprint(name)`).
5. Add the map to the capability report only if those checks pass. `Editor.capabilities` derives
   `placements` from `adapter` and `addProps` from `adapter.prototypes.size`, so a missing prototype
   library automatically reports inspect-only.
6. Run `node tests/editor.test.mjs` and the map's own tests.

If a map's geometry is merged or generated (Tokyo, Hollow Creek, Fujimi scenery), do not fake
per-building selection. Leave it inspect-only and say why in the capability report. The editor is
deliberately honest about what it can edit.

### Registering an editable placement property

1. Add the field to `snapshot()` in `src/editor/Editor.js` so history captures it.
2. Add the control to `InspectorPanel.renderPlacement()` and commit through `Editor.setField()`.
3. Allow and sanitize the key in `src/content/PatchSchema.js` (`sanitizeOverride` / validation).
4. Include it in `PlacementAdapter.serialize()` and apply it in `PlacementAdapter`/`World` when the
   record changes.
5. Update `World.pushPlacementObstacles()` if the property affects collision.
6. Add a headless check to `tests/editor.test.mjs` and verify in the browser that undo/redo and
   save/reload preserve it.

### Reusing the generic core

| Module | Contract |
|---|---|
| `core/CommandHistory.js` | `commit({ label, undo, redo })`, `undo()`, `redo()`, bounded depth, optional coalescing |
| `core/EditorCamera.js` | Orbit/fly camera with `target`, `distance`, `yaw`, `pitch`, `setView()`, `frame(box)` |
| `core/Viewport.js` | Canvas overlay, raycast picking, `TransformControls`, grid, collision lines, input guards |
| `core/CollisionGeometry.js` | Pure circle/box line generation; no DOM or Three.js scene dependency |
| `core/WorldNodes.js` | Inspect-only world layer registry |
| `core/dom.js` | Small DOM/UI helpers used by the panels |
| `panels/Shell.js` | Chrome and menus; takes an editor-like object |
| `persistence/PatchStore.js` | Save/export/import/draft transport; schema comes from `content/` |

The core assumes a single canvas, a single scene, a single render loop and a host that supplies
selection/persistence callbacks. It is reusable for another Three.js project, but not automatically
compatible with an arbitrary engine.

---

## 15. Keyboard shortcuts

| Key | Action |
|---|---|
| `F10` | Toggle the editor |
| `Q` | Select tool |
| `W` | Move tool |
| `E` | Rotate tool |
| `R` | Scale tool |
| `F` | Frame selection |
| `Delete` / `Backspace` | Delete selection |
| `Ctrl+D` | Duplicate selection |
| `Ctrl+Z` | Undo |
| `Ctrl+Shift+Z` / `Ctrl+Y` | Redo |
| `Ctrl+S` | Save patch |
| `Ctrl+E` | Export patch |
| `Esc` | Deselect, close the editor, or leave Test Drive |
| `G` | Toggle grid |
| `C` | Toggle collision overlay |
| Right-drag | Orbit |
| Middle-drag | Pan |
| Wheel | Zoom |
| Right-drag + `WASD` | Fly; `Shift` faster, `Q`/`E` down/up |

Shortcuts are suppressed while typing in an input, textarea or select. `Esc` blurs the field first.

---

## 16. Known limitations

- **No external GLB import yet.** The asset library adds prototypes that already exist in the map's
  `props.glb`. Importing a new GLB at runtime would need a second content path, an asset manifest,
  license tracking and a production inclusion rule; it is intentionally deferred rather than
  shipped as a blob-URL demo. Author new props through the Blender/`props.glb` pipeline.
- **Only Mussoorie has editable placements.** Fujimi, Tokyo, Hollow Creek, Monsoon Run, Alpine and
  APEX are inspect-only for scene objects; their environment, vehicle, camera and Test Drive tools
  work and persist.
- **Collision is a footprint approximation**, not a per-triangle mesh. Circles are generated along
  the long axis; very concave props need a smaller `w`/`d` or several duplicate footprints.
- **No checkpoint, spawn, material, road-spline or procedural-generator editing.** Those need
  map-specific adapters and are not exposed as fake controls.
- **No terrain/vegetation painting, multi-select or prefab groups.** Phase 4 tooling was not added.
- **Merged landmarks are hidden while editing.** The editor shows per-placement proxies instead;
  Tokyo and other generated maps keep their merged scene visible because they have no proxies.
- **The editor layout is not persisted.** Panel sizes and collapsed state reset on reload.
- **Test Drive is a roam run.** It does not start events, career races, checkpoints or multiplayer.
- **Visibility toggles are editor-only.** Hiding a proxy does not hide the object in gameplay and is
  not serialized.
- **Patches are map-scoped.** There is no cross-map or global override file.

---

## 17. Troubleshooting

**The editor does not appear.**
Check that you are on `npm run dev` (not `npm run preview` or a production build), that the URL has
`?editor=1`, and that the console has no boot error. `F10` is only registered in the dev branch.

**The Save button fails with 404/403.**
The write endpoint exists only in `vite dev`. Use `npm run dev`, open the page via `localhost` (not a
LAN IP) and make sure the request is a same-origin JSON `POST`. If the endpoint is unavailable, use
**Export patch JSON** and place the file in `content/editor-patches/maps/` manually.

**A saved patch is ignored.**
Look for `[Slop Drift] Ignoring invalid patch for <map>` in the console. Common causes: wrong
`mapId`, missing `placements`, an unsafe ID, an out-of-range number, or a schema version newer than
the runtime. Fix the patch or delete it to fall back to the authored map.

**Collision does not match the object.**
Press `C` to inspect the overlay, then **Diagnostics → Rebuild collision**. Confirm the object is
**Solid** and that its `Width`/`Depth` are the footprint you expect. A decorative object deliberately
has no collision. If the object is at the exact centre of a query, `collideObstacle()` skips the
zero-distance case; test from a small offset.

**The gizmo is missing.**
Select an editable object (not a generated world layer), choose `W`/`E`/`R`, and make sure the
selection is not hidden by the eye toggle. Generated layers are inspect-only by design.

**Test Drive will not start.**
The map needs a loop route. Check the capability report. If the tab loses focus, the game pauses;
click the canvas or call `game.resume()` before driving.

**A draft prompt appears after a reload.**
That is the unsaved-work recovery path. Accept to restore the draft (the session stays dirty), or
cancel to discard it. Saving clears the draft.

**The base-revision warning appears.**
`map.json` changed since the patch was saved. Review the scene, then save to accept the new
revision. If buildings moved to the wrong place, the authored order likely changed; re-check the
`baseIds` and re-export the patch.

**The production build contains editor strings.**
Re-run the marker check in §13. The only expected runtime chunk is `patchRuntime-*.js`, which must
contain no editor UI strings, only schema code and committed patch JSON. If editor markers appear,
check that no production module imports `src/editor/*` outside an `import.meta.env.DEV` branch.

---

## 18. Files

```text
src/editor/                     editor UI, camera, viewport, panels, adapters, persistence
src/editor/core/                generic editor core (history, camera, viewport, geometry, DOM)
src/editor/adapters/            Slop Drift placement adapter
src/editor/persistence/         dev patch/game bridges and patch store
src/content/                    runtime patch schema and application (also used in production)
content/editor-patches/maps/    saved patches, one JSON per map
tools/editor/viteEditorPlugin.js dev-only validated write endpoint
tests/editor.test.mjs           headless editor checks
docs/EDITOR_ARCHITECTURE.md     module and data-flow reference
```

See `docs/EDITOR_ARCHITECTURE.md` for the lifecycle, identity model, patch application order,
collision pipeline, dev middleware security and test/performance details.
