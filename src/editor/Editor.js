import * as THREE from 'three';
import { CommandHistory } from './core/CommandHistory.js';
import { EditorCamera } from './core/EditorCamera.js';
import { Viewport } from './core/Viewport.js';
import { PlacementAdapter } from './adapters/PlacementAdapter.js';
import { PatchStore } from './persistence/PatchStore.js';
import { createPatch } from '../content/PatchSchema.js';
import { HierarchyPanel } from './panels/HierarchyPanel.js';
import { InspectorPanel } from './panels/InspectorPanel.js';
import { DockPanels } from './panels/DockPanels.js';
import { openContextMenu } from './panels/ContextMenu.js';
import { buildShell } from './panels/Shell.js';
import { toast } from './core/dom.js';
import { worldNode, worldNodeObject } from './core/WorldNodes.js';
import { TIME_OF_DAY, saveSettings } from '../config.js';
import { CAMERA_MODES } from '../render/CameraRig.js';

const TOOL_KEYS = { KeyQ: 'select', KeyW: 'translate', KeyE: 'rotate', KeyR: 'scale' };

const snapshot = (record) => {
  const p = record.placement;
  return {
    prop: p.prop, x: p.x, z: p.z, yaw: p.yaw, scale: p.scale, w: p.w, d: p.d,
    y: Number.isFinite(p.y) ? p.y : null,
    solid: p.solid !== false,
  };
};

const deepClone = (value) => (value == null ? null : JSON.parse(JSON.stringify(value)));

function deepMerge(base, over) {
  const out = { ...base };
  if (!over) return out;
  for (const [key, value] of Object.entries(over)) {
    const current = out[key];
    out[key] = value && typeof value === 'object' && !Array.isArray(value) && current && typeof current === 'object' && !Array.isArray(current)
      ? deepMerge(current, value)
      : value;
  }
  return out;
}

/**
 * Slop Drift Studio. Dev-only visual editor mounted over the live game: same scene, same renderer,
 * same physics. It owns no render loop and no second world.
 */
export class Editor {
  constructor(game, { open = false } = {}) {
    this.game = game;
    this.startOpen = open;
    this.active = false;
    this.driving = false;
    this.mounted = false;
    this.selection = null;
    this.history = new CommandHistory({ limit: 200 });
    this.dirty = false;
    this.saveState = 'saved';
    this.tool = 'translate';
    this.space = 'world';
    this.snap = { translate: 0, rotate: 0, scale: 0 };
    this.resumeAfterClose = false;
    this.transformStart = null;
    this.draftTimer = null;
    this.draftChecked = false;
    this.statusClock = 0;
    this.metricsClock = 0;
    this.mapId = game.map?.id ?? 'unknown';
    this.baseRevision = null;
    this.patchBaseRevision = null;
    this.environment = {};
    this.vehicles = {};
    this.cameras = {};
    this.vehicleBaseTuning = null;
    this.logEntries = [];
    this.proxyRoot = new THREE.Group();
    this.proxyRoot.name = 'editor-proxies';
    this.proxyRoot.visible = false;
    this.onKeyDown = this.handleKeyDown.bind(this);
    this.onKeyUp = this.handleKeyUp.bind(this);
    this.onBeforeUnload = (event) => {
      if (!this.dirty) return undefined;
      this.saveDraft();
      event.preventDefault();
      event.returnValue = '';
      return '';
    };
  }

  /** Per-map feature report shown in the inspector and diagnostics. */
  get capabilities() {
    const placements = Boolean(this.adapter);
    const canDrive = Boolean(this.game.world?.roads?.length);
    return {
      placements,
      addProps: Boolean(placements && this.adapter?.prototypes?.size),
      removeProps: placements,
      collision: placements ? 'footprint circles via World.setObstacles' : 'authored solids (inspect only)',
      source: placements ? 'map.json placements + props.glb prototypes' : 'procedural scene graph',
      environment: true,
      vehicles: Boolean(this.game.vehicle),
      camera: true,
      testDrive: canDrive,
      importExport: true,
      notes: placements ? [] : ['No authored placement layer: scene objects are inspect only.'],
    };
  }

  get inspectOnly() {
    return !this.adapter;
  }

  // ---------------------------------------------------------------- lifecycle

  async mount() {
    if (this.mounted) return;
    this.mounted = true;
    const data = globalThis.__SLOP_DRIFT_EDITOR_DATA__;
    this.baseRevision = data?.revision ?? null;
    this.patchBaseRevision = data?.patch?.baseRevision ?? null;
    this.environment = { ...(data?.patch?.environment ?? {}) };
    this.vehicles = deepClone(data?.patch?.vehicles ?? {}) ?? {};
    this.cameras = deepClone(data?.patch?.cameras ?? {}) ?? {};
    this.vehicleBaseTuning = deepClone(data?.baseTuning ?? this.game.vehicle?.tuning ?? null);
    this.game.scene.add(this.proxyRoot);

    this.editorCamera = new EditorCamera();
    this.store = new PatchStore({ mapId: this.mapId, baseRevision: this.baseRevision });
    this.adapter = this.game.landmarks?.prototypes?.size
      ? new PlacementAdapter({ game: this.game, mapId: this.mapId, proxyRoot: this.proxyRoot })
      : null;

    this.viewport = new Viewport({
      scene: this.game.scene,
      world: this.game.world,
      editorCamera: this.editorCamera,
      canvas: this.game.canvas,
      onPick: (ndc) => this.pick(ndc),
      onDragStart: () => this.beginTransform(),
      onDragEnd: () => this.endTransform(),
      onTransform: () => this.transformLive(),
    });
    this.viewport.pickables = this.adapter ? this.adapter.list().map((record) => record.proxy).filter(Boolean) : [];
    this.viewport.setTool(this.tool);
    this.viewport.setSnap(this.snap);
    this.viewport.setEditingVisible(false);

    this.shell = buildShell(this);
    document.body.append(this.shell.root);

    this.panels = {
      hierarchy: new HierarchyPanel({ editor: this }),
      inspector: new InspectorPanel({ editor: this }),
      dock: new DockPanels({ editor: this }),
    };
    this.shell.leftBody.append(this.panels.hierarchy.root);
    this.shell.rightBody.append(this.panels.inspector.root);
    this.shell.dockBody.append(this.panels.dock.root);

    this.history.onChange = () => this.shell.syncHistory();
    this.shell.syncHistory();
    this.frameOnWorld();
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('beforeunload', this.onBeforeUnload);
  }

  async open() {
    if (!this.mounted) await this.mount();
    if (this.active) return;
    this.active = true;
    this.shell.root.classList.remove('is-hidden');
    document.body.classList.add('sds-open');
    if (this.game.state === 'running' || this.game.state === 'countdown') {
      this.resumeAfterClose = true;
      this.game.pause();
    }
    this.game.input.setDrivingEnabled(false);
    if (this.game.landmarks) this.game.landmarks.group.visible = false;
    this.proxyRoot.visible = true;
    this.viewport.setEditingVisible(true);
    this.viewport.setCollisionVisible(this.panels.dock.collisionVisible);
    this.applyEnvironmentToGame();
    this.applyVehicleTuning();
    this.applyCameraToGame();
    this.refreshAll();
    this.restoreDraftIfAny();
    if (this.patchBaseRevision && this.baseRevision && this.patchBaseRevision !== this.baseRevision) {
      toast('The authored map changed since this patch was saved. Review overrides before saving.', 'warn', 7000);
      this.log('Patch base revision differs from the authored map revision', 'warn');
    }
    this.updateStatus();
  }

  close() {
    if (!this.active) return;
    if (this.driving) this.exitTestDrive();
    this.active = false;
    this.saveDraft();
    this.shell.root.classList.add('is-hidden');
    document.body.classList.remove('sds-open');
    if (this.game.landmarks) this.game.landmarks.group.visible = true;
    this.proxyRoot.visible = false;
    this.viewport.setEditingVisible(false);
    this.game.input.setDrivingEnabled(false);
    if (this.resumeAfterClose) {
      this.resumeAfterClose = false;
      this.game.resume();
    }
  }

  toggle() {
    if (this.active) this.close();
    else this.open().catch((error) => {
      console.error('[Slop Drift Studio]', error);
      toast(`Editor failed to open: ${error.message}`, 'error', 6000);
    });
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('beforeunload', this.onBeforeUnload);
    this.viewport?.dispose();
    this.adapter?.dispose();
    this.game.scene.remove(this.proxyRoot);
    this.shell?.root.remove();
    document.body.classList.remove('sds-open');
    this.mounted = false;
  }

  // ---------------------------------------------------------------- frame hook

  /** Called from Game.onFrame while the editor is open; never runs a second render. */
  frame(dt) {
    if (!this.active) return;
    const canvas = this.game.canvas;
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    this.editorCamera.setAspect(aspect);
    if (!this.driving) {
      this.editorCamera.update(dt);
      this.viewport.followTarget();
    }
    this.metricsClock += dt;
    if (this.metricsClock > 0.25) {
      this.metricsClock = 0;
      this.panels.dock?.updateMetrics();
      if (this.driving) this.updateDriveBar();
      this.shell.updateFps(this.game.fps);
    }
  }

  // ---------------------------------------------------------------- camera / view

  get camera() {
    return this.driving ? this.game.cameraRig.camera : this.editorCamera.camera;
  }

  frameOnWorld() {
    const world = this.game.world;
    const start = world?.routes?.loop;
    if (!start) return;
    const road = world.roads?.[start.roadId];
    if (!road) return;
    const frame = road.frameAt?.(start.startS, {});
    if (!frame) return;
    this.editorCamera.target.set(frame.x, (world.heightAt?.(frame.x, frame.z) ?? 0) + 6, frame.z);
    this.editorCamera.distance = 70;
    this.editorCamera.apply();
  }

  frameMap() {
    const object = this.game.landmarks?.group ?? this.game.roads?.group ?? this.game.terrain?.group;
    if (object) {
      const box = new THREE.Box3().setFromObject(object);
      if (!box.isEmpty()) {
        this.editorCamera.frame(box, { padding: 1.15 });
        return;
      }
    }
    this.frameOnWorld();
  }

  frameObject3D(object) {
    if (!object) {
      this.frameMap();
      return;
    }
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) {
      this.frameMap();
      return;
    }
    this.editorCamera.frame(box);
  }

  focusSelection() {
    if (this.selection?.generated) {
      this.frameObject3D(this.selection.object);
      return;
    }
    const proxy = this.selection?.proxy;
    if (!proxy) return;
    proxy.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(proxy);
    this.editorCamera.frame(box);
  }

  /** Select a generated / merged / runtime layer. It is inspect-only, never transformable. */
  selectWorldNode(id, { focus = false } = {}) {
    const node = worldNode(id);
    if (!node) return;
    const object = worldNodeObject(this.game, id);
    this.selection = { ...node, generated: true, object, editable: false, transformable: false };
    this.viewport.setSelected(null);
    this.panels?.hierarchy?.setSelected(id);
    this.panels?.inspector?.setRecord(this.selection);
    if (focus) this.frameObject3D(object);
    this.updateStatus();
  }

  log(message, level = 'info') {
    this.logEntries.push({
      time: new Date().toLocaleTimeString([], { hour12: false }),
      message: String(message),
      level,
    });
    if (this.logEntries.length > 200) this.logEntries.shift();
    this.panels?.dock?.refreshLog?.();
  }

  setTool(tool) {
    this.tool = tool;
    this.viewport.setTool(tool);
    this.shell.setTool(tool);
  }

  setSpace(space) {
    this.space = space;
    this.viewport.setSpace(space);
    this.shell.setSpace(space);
  }

  setSnap(kind, value) {
    this.snap[kind] = Number(value);
    this.viewport.setSnap(this.snap);
    this.shell.setSnap(this.snap);
  }

  // ---------------------------------------------------------------- picking / selection

  pick(ndc) {
    if (!this.adapter) return;
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, this.camera);
    const pickables = this.adapter.list().map((record) => record.proxy).filter(Boolean);
    const hit = raycaster.intersectObjects(pickables, true)[0];
    const id = hit?.object?.userData?.editorId;
    if (id) this.select(id);
    else this.select(null);
  }

  select(id, { focus = false } = {}) {
    const record = id ? this.adapter?.get(id) ?? null : null;
    this.selection = record;
    this.viewport.setSelected(record);
    this.panels?.hierarchy?.setSelected(record?.id ?? null);
    this.panels?.inspector?.setRecord(record);
    if (focus) this.focusSelection();
    this.updateStatus();
  }

  // ---------------------------------------------------------------- transform

  beginTransform() {
    if (!this.selection) return;
    this.transformStart = snapshot(this.selection);
  }

  transformLive() {
    const record = this.selection;
    if (!record) return;
    this.adapter.applyProxy(record);
    this.viewport.syncHelpers();
    this.panels.inspector?.syncValues(record);
  }

  endTransform() {
    const record = this.selection;
    const before = this.transformStart;
    this.transformStart = null;
    if (!record || !before) return;
    this.adapter.applyProxy(record);
    this.adapter.commitGeometry();
    const after = snapshot(record);
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    this.history.commit({
      label: `Transform ${record.label}`,
      undo: () => this.applySnapshot(record, before),
      redo: () => this.applySnapshot(record, after),
    });
    this.markDirty();
    this.refreshAll();
  }

  applySnapshot(record, snap) {
    if (!record?.placement) return;
    const p = record.placement;
    p.x = snap.x; p.z = snap.z; p.yaw = snap.yaw; p.scale = snap.scale; p.w = snap.w; p.d = snap.d;
    if (snap.y === null) delete p.y; else p.y = snap.y;
    if (snap.solid === false) p.solid = false; else delete p.solid;
    p.radius = Math.hypot(p.w, p.d) / 2;
    this.adapter.syncProxy(record);
    this.adapter.commitGeometry();
    if (this.selection?.id === record.id) {
      this.viewport.setSelected(record);
      this.panels.inspector.setRecord(record);
    }
    this.markDirty();
    this.refreshAll();
  }

  setField(record, key, value) {
    if (!record) return;
    const before = snapshot(record);
    this.adapter.setField(record, key, value);
    this.adapter.commitGeometry();
    const after = snapshot(record);
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    this.history.commit({
      label: `Set ${key}`,
      undo: () => this.applySnapshot(record, before),
      redo: () => this.applySnapshot(record, after),
    });
    this.select(record.id);
    this.markDirty();
  }

  seatSelection() {
    const record = this.selection;
    if (!record) return;
    const before = snapshot(record);
    this.adapter.seat(record);
    const after = snapshot(record);
    this.history.commit({
      label: 'Snap to ground',
      undo: () => this.applySnapshot(record, before),
      redo: () => this.applySnapshot(record, after),
    });
    this.markDirty();
    this.refreshAll();
  }

  // ---------------------------------------------------------------- create / delete

  placementPoint() {
    const { x, z } = this.editorCamera.target;
    return { x, z, yaw: 0 };
  }

  addProp(propName, { focus = true } = {}) {
    if (!this.adapter) return null;
    const point = this.placementPoint();
    const record = this.adapter.addProp(propName, point);
    if (!record) return null;
    this.history.commit({
      label: `Add ${propName}`,
      undo: () => { this.adapter.remove(record); if (this.selection?.id === record.id) this.select(null); this.markDirty(); this.refreshAll(); },
      redo: () => { this.adapter.restore(record); this.select(record.id); this.markDirty(); this.refreshAll(); },
    });
    this.select(record.id, { focus });
    this.markDirty();
    this.refreshAll();
    return record;
  }

  duplicateSelection() {
    const record = this.selection;
    if (!record) return;
    const copy = this.adapter.duplicate(record);
    this.history.commit({
      label: `Duplicate ${record.label}`,
      undo: () => { this.adapter.remove(copy); this.select(record.id); this.markDirty(); this.refreshAll(); },
      redo: () => { this.adapter.restore(copy); this.select(copy.id); this.markDirty(); this.refreshAll(); },
    });
    this.select(copy.id, { focus: true });
    this.markDirty();
    this.refreshAll();
  }

  deleteSelection() {
    const record = this.selection;
    if (!record) return;
    this.adapter.remove(record);
    this.select(null);
    this.history.commit({
      label: `Delete ${record.label}`,
      undo: () => { this.adapter.restore(record); this.select(record.id); this.markDirty(); this.refreshAll(); },
      redo: () => { this.adapter.remove(record); this.select(null); this.markDirty(); this.refreshAll(); },
    });
    this.markDirty();
    this.refreshAll();
  }

  // ---------------------------------------------------------------- history / status

  undo() {
    if (!this.history.canUndo) return;
    const label = this.history.undo();
    this.afterHistory(label);
  }

  redo() {
    if (!this.history.canRedo) return;
    const label = this.history.redo();
    this.afterHistory(label);
  }

  afterHistory(label) {
    if (this.selection && !this.adapter?.get(this.selection.id)) this.select(null);
    else if (this.selection) {
      this.viewport.setSelected(this.selection);
      this.panels.inspector.setRecord(this.selection);
    }
    this.markDirty();
    this.refreshAll();
    this.updateStatus(label ? `Undo: ${label}` : '');
  }

  markDirty() {
    this.dirty = true;
    if (this.saveState !== 'error') this.saveState = 'dirty';
    clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => this.saveDraft(), 900);
    this.updateStatus();
  }

  refreshAll() {
    this.viewport.pickables = this.adapter
      ? this.adapter.list().filter((record) => record.visible !== false).map((record) => record.proxy).filter(Boolean)
      : [];
    this.viewport.refreshCollisionIfVisible();
    this.panels?.hierarchy?.refresh();
    this.panels?.dock?.refresh();
    this.shell?.syncHistory();
    this.updateStatus();
  }

  updateStatus(note = '') {
    if (!this.shell) return;
    const counts = this.adapter ? { objects: this.adapter.records.size, added: this.adapter.added.length, removed: this.adapter.removed.size } : { objects: 0, added: 0, removed: 0 };
    this.shell.updateStatus({
      note,
      mapId: this.mapId,
      objects: counts.objects,
      added: counts.added,
      removed: counts.removed,
      dirty: this.dirty,
      saveState: this.saveState,
      history: this.history.depth,
      selection: this.selection?.label ?? '',
    });
  }

  // ---------------------------------------------------------------- environment / vehicle / camera

  /** Apply the editor's semantic overrides to the live game without persisting game settings. */
  applyEnvironmentToGame() {
    const game = this.game;
    const at = game.atmosphere;
    if (!at) return;
    const env = this.environment;
    const time = env.timeOfDay ?? game.settings?.timeOfDay ?? 'day';
    if (TIME_OF_DAY.includes(time) && at.timeOfDay !== time) at.setTimeOfDay(time);
    if (Number.isFinite(env.exposure)) game.renderer.toneMappingExposure = env.exposure;
    if (Number.isFinite(env.fogDensity) && at.fog) at.fog.density = env.fogDensity;
    if (Number.isFinite(env.sunIntensity) && at.sun) at.sun.intensity = env.sunIntensity;
  }

  resetEnvironmentToGame() {
    this.environment = {};
    const at = this.game.atmosphere;
    if (at) at.setTimeOfDay(this.game.settings?.timeOfDay ?? 'day');
    this.applyEnvironmentToGame();
  }

  commitEnvironment(before) {
    const from = deepClone(before ?? {});
    const to = deepClone(this.environment);
    if (JSON.stringify(from) === JSON.stringify(to)) return;
    this.history.commit({
      label: 'Environment',
      undo: () => {
        this.environment = deepClone(from);
        this.applyEnvironmentToGame();
        this.panels?.dock?.syncEnvironment();
        this.markDirty();
      },
      redo: () => {
        this.environment = deepClone(to);
        this.applyEnvironmentToGame();
        this.panels?.dock?.syncEnvironment();
        this.markDirty();
      },
    });
    this.markDirty();
    this.panels?.dock?.syncEnvironment();
  }

  applyVehicleTuning() {
    const game = this.game;
    const base = this.vehicleBaseTuning ?? game.vehicle?.tuning;
    if (!base || !game.vehicle?.setTuning) return;
    const merged = deepMerge(deepClone(base), this.vehicles);
    game.vehicle.setTuning(merged);
    game.editorVehicleTuning = merged;
  }

  commitVehicle(before) {
    const from = deepClone(before ?? {});
    const to = deepClone(this.vehicles);
    if (JSON.stringify(from) === JSON.stringify(to)) return;
    this.history.commit({
      label: 'Vehicle tuning',
      undo: () => {
        this.vehicles = deepClone(from);
        this.applyVehicleTuning();
        this.panels?.dock?.syncVehicle();
        this.markDirty();
      },
      redo: () => {
        this.vehicles = deepClone(to);
        this.applyVehicleTuning();
        this.panels?.dock?.syncVehicle();
        this.markDirty();
      },
    });
    this.markDirty();
    this.panels?.dock?.syncVehicle();
  }

  applyCameraToGame() {
    const rig = this.game.cameraRig;
    if (!rig) return;
    if (this.cameras.mode && CAMERA_MODES.includes(this.cameras.mode)) rig.setMode(this.cameras.mode);
    rig.shakeEnabled = this.cameras.shake !== false;
    rig.fovOffset = Number.isFinite(this.cameras.fovOffset) ? this.cameras.fovOffset : 0;
  }

  commitCamera(before) {
    const from = deepClone(before ?? {});
    const to = deepClone(this.cameras);
    if (JSON.stringify(from) === JSON.stringify(to)) return;
    this.history.commit({
      label: 'Camera settings',
      undo: () => {
        this.cameras = deepClone(from);
        this.applyCameraToGame();
        this.panels?.dock?.syncCamera();
        this.markDirty();
      },
      redo: () => {
        this.cameras = deepClone(to);
        this.applyCameraToGame();
        this.panels?.dock?.syncCamera();
        this.markDirty();
      },
    });
    this.markDirty();
    this.panels?.dock?.syncCamera();
  }

  // ---------------------------------------------------------------- persistence

  /**
   * The patch payload for this session. Maps without an editable placement layer still persist
   * environment, vehicle and camera overrides, so placements simply stay empty there.
   */
  editorState() {
    const placements = this.adapter
      ? this.adapter.serialize()
      : { baseIds: [], overrides: {}, added: [], removed: [] };
    const dock = this.panels?.dock;
    return {
      ...placements,
      environment: dock ? dock.environmentOverrides() : { ...this.environment },
      vehicles: dock ? dock.vehicleOverrides() : deepClone(this.vehicles) ?? {},
      cameras: dock ? dock.cameraOverrides() : deepClone(this.cameras) ?? {},
    };
  }

  saveDraft() {
    if (!this.store) return;
    if (!this.dirty) {
      this.store.clearDraft();
      return;
    }
    this.store.saveDraft(this.editorState());
  }

  /** Apply a validated patch to the live editor. Shared by import and draft recovery. */
  applyPatch(patch, { markDirty = true, announce = null } = {}) {
    if (this.adapter) {
      this.adapter.overrides = { ...patch.placements.overrides };
      this.adapter.added = patch.placements.added.map((p) => ({ ...p }));
      this.adapter.removed = new Set(patch.placements.removed);
      this.adapter.rebuildAll();
    } else if (patch.placements.overrides && Object.keys(patch.placements.overrides).length
      || patch.placements.added?.length || patch.placements.removed?.length) {
      throw new Error('this map has no editable placement layer');
    }
    this.environment = { ...(patch.environment ?? {}) };
    this.vehicles = deepClone(patch.vehicles ?? {}) ?? {};
    this.cameras = deepClone(patch.cameras ?? {}) ?? {};
    this.patchBaseRevision = patch.baseRevision ?? null;
    this.applyEnvironmentToGame();
    this.applyVehicleTuning();
    this.applyCameraToGame();
    this.select(null);
    this.dirty = markDirty;
    this.saveState = markDirty ? 'dirty' : 'saved';
    this.refreshAll();
    this.panels?.dock?.syncAll();
    if (announce) toast(announce, 'ok');
  }

  /**
   * Offer the unsaved draft written before a reload/crash. Called once per editor mount; a draft that
   * matches the current state is stale and silently discarded.
   */
  restoreDraftIfAny() {
    if (this.draftChecked || !this.store) return;
    this.draftChecked = true;
    const draft = this.store.readDraft();
    if (!draft) return;
    const current = this.editorState();
    const same = JSON.stringify({ ...draft, savedAt: null, baseRevision: null })
      === JSON.stringify({ ...current, savedAt: null, baseRevision: null });
    if (same) {
      this.store.clearDraft();
      return;
    }
    const when = draft.savedAt ? new Date(draft.savedAt).toLocaleString() : 'an earlier session';
    if (!window.confirm(`Restore the unsaved editor draft from ${when}? Choose Cancel to discard it.`)) {
      this.store.clearDraft();
      return;
    }
    try {
      const patch = createPatch({
        mapId: this.mapId,
        baseRevision: draft.baseRevision ?? this.baseRevision,
        baseIds: draft.baseIds,
        overrides: draft.overrides,
        added: draft.added,
        removed: draft.removed,
        environment: draft.environment,
        vehicles: draft.vehicles,
        cameras: draft.cameras,
      });
      this.applyPatch(patch, { markDirty: true, announce: 'Draft restored' });
      this.log('Restored an unsaved draft', 'warn');
    } catch (error) {
      toast(`Draft could not be restored: ${error.message}`, 'error', 6000);
    }
  }

  async save() {
    this.saveState = 'saving';
    this.updateStatus();
    try {
      const result = await this.store.save(this.editorState());
      this.dirty = false;
      this.patchBaseRevision = this.baseRevision;
      this.saveState = 'saved';
      this.panels?.dock?.setSavedEnvironment();
      toast(`Saved ${result.path ?? 'patch'}${result.bytes ? ` (${(result.bytes / 1024).toFixed(1)} KB)` : ''}`, 'ok');
    } catch (error) {
      this.saveState = 'error';
      toast(error.message, 'error', 7000);
    }
    this.updateStatus();
  }

  exportPatch() {
    if (!this.store) return;
    this.store.export(this.editorState());
    toast('Patch exported as JSON', 'ok');
  }

  async importPatchFile(file) {
    try {
      const text = await file.text();
      const patch = this.store.import(text);
      this.applyPatch(patch, { markDirty: true, announce: `Imported patch for ${patch.mapId}` });
    } catch (error) {
      toast(`Import failed: ${error.message}`, 'error', 6000);
    }
  }

  async revertAll() {
    if (this.dirty && !window.confirm('Discard every unsaved editor change on this map?')) return;
    this.adapter?.reset();
    this.environment = {};
    this.vehicles = {};
    this.cameras = {};
    this.resetEnvironmentToGame();
    this.applyVehicleTuning();
    this.applyCameraToGame();
    this.history.clear();
    this.select(null);
    this.dirty = false;
    this.saveState = 'saved';
    this.refreshAll();
    this.panels?.dock?.syncAll();
    toast('Reverted to the authored map', 'info');
  }

  // ---------------------------------------------------------------- test drive

  enterTestDrive() {
    if (this.driving || !this.game.world?.routes?.loop) return;
    this.saveDraft();
    this.game.editorDrive = true;
    const started = this.game.beginRun('roam');
    if (!started || this.game.state !== 'running') {
      this.game.editorDrive = false;
      toast('Test drive could not start on this map', 'warn');
      return;
    }
    // beginRun re-resolves the car's stock tuning and camera mode; the editor's overrides win.
    this.applyVehicleTuning();
    this.applyCameraToGame();
    this.driving = true;
    this.shell.root.classList.add('is-driving');
    document.body.classList.add('sds-driving');
    this.shell.showDriveBar(true);
    this.game.input.setDrivingEnabled(true);
    this.game.cameraRig.snap();
    this.game.hud.setDriving?.(true, 'race');
    if (this.game.landmarks) this.game.landmarks.group.visible = true;
    this.proxyRoot.visible = false;
    this.viewport.setEditingVisible(false);
    this.viewport.setCollisionVisible(false);
    this.log('Test drive started (local roam, no progression or telemetry)');
  }

  exitTestDrive() {
    if (!this.driving) return;
    this.driving = false;
    this.game.input.setDrivingEnabled(false);
    this.game.enterMenu();
    this.game.editorDrive = false;
    this.shell.root.classList.remove('is-driving');
    document.body.classList.remove('sds-driving');
    this.shell.showDriveBar(false);
    if (this.game.landmarks) this.game.landmarks.group.visible = false;
    this.proxyRoot.visible = true;
    this.viewport.setEditingVisible(true);
    this.viewport.setCollisionVisible(this.panels.dock.collisionVisible);
    this.viewport.setSelected(this.selection);
    this.log('Returned to edit mode');
  }

  updateDriveBar() {
    const state = this.game.vehicle.getState();
    const speed = Math.round(Math.hypot(state.velocity.x, state.velocity.z) * 3.6);
    this.shell.updateDriveBar({ speed, gear: state.gear, surface: this.game.location?.surface ?? '' });
  }

  // ---------------------------------------------------------------- map / menus

  switchMap(mapId) {
    if (mapId === this.mapId) return;
    if (this.dirty && !window.confirm('You have unsaved changes. Switch map and lose them?')) return;
    this.saveDraft();
    this.dirty = false;
    // The game can rebuild maps in place, but the editor binds its patch, proxies and collision to one
    // map at mount. Reload with the choice saved; the draft prompt brings back unsaved work.
    saveSettings({ ...this.game.settings, map: mapId });
    const url = new URL(window.location.href);
    url.searchParams.set('editor', '1');
    window.location.assign(url.toString());
  }

  contextMenu(event) {
    event.preventDefault();
    const record = this.selection;
    openContextMenu(event, [
      { label: 'Focus selection', icon: 'focus', disabled: !record, onClick: () => this.focusSelection() },
      { label: 'Duplicate', icon: 'copy', shortcut: 'Ctrl+D', disabled: !record, onClick: () => this.duplicateSelection() },
      { label: 'Snap to ground', icon: 'terrain', disabled: !record, onClick: () => this.seatSelection() },
      { separator: true },
      { label: 'Copy stable ID', icon: 'copy', disabled: !record, onClick: () => navigator.clipboard?.writeText(record.id).then(() => toast('ID copied', 'ok'), () => {}) },
      { label: 'Delete', icon: 'trash', shortcut: 'Del', disabled: !record, onClick: () => this.deleteSelection() },
    ]);
  }

  // ---------------------------------------------------------------- input

  isTyping(target) {
    if (!target || target.nodeType !== 1) return false;
    if (target.isContentEditable) return true;
    return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
  }

  handleKeyDown(event) {
    if (!this.active) return;
    if (this.isTyping(event.target)) {
      if (event.key === 'Escape') event.target.blur();
      return;
    }
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.code === 'KeyZ') {
      event.preventDefault();
      if (event.shiftKey) this.redo(); else this.undo();
      return;
    }
    if (mod && event.code === 'KeyY') { event.preventDefault(); this.redo(); return; }
    if (mod && event.code === 'KeyD') { event.preventDefault(); this.duplicateSelection(); return; }
    if (mod && event.code === 'KeyS') { event.preventDefault(); this.save(); return; }
    if (mod && event.code === 'KeyE') { event.preventDefault(); this.exportPatch(); return; }

    if (this.driving) {
      if (event.key === 'Escape') { event.preventDefault(); this.exitTestDrive(); }
      return;
    }

    // Right mouse held: WASD/QE fly the editor camera. Otherwise they are transform tools.
    if (this.viewport.nav === 'orbit') {
      this.editorCamera.keys.add(event.code);
      return;
    }
    if (TOOL_KEYS[event.code]) {
      event.preventDefault();
      this.setTool(TOOL_KEYS[event.code]);
      return;
    }
    if (event.code === 'KeyF') { event.preventDefault(); this.focusSelection(); return; }
    if (event.code === 'Delete' || event.code === 'Backspace') { event.preventDefault(); this.deleteSelection(); return; }
    if (event.code === 'Escape') { event.preventDefault(); this.select(null); return; }
    if (event.code === 'KeyG') { this.panels.dock.toggleGrid(); return; }
    if (event.code === 'KeyC') { this.panels.dock.toggleCollision(); return; }
  }

  handleKeyUp(event) {
    this.editorCamera?.keys.delete(event.code);
  }
}
