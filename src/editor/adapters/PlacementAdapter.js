import * as THREE from 'three';
import { mintObjectId } from '../../content/Ids.js';
import { emptyPatch } from '../../content/PatchSchema.js';

const EPS = 1e-4;
const same = (a, b) => Math.abs((a ?? 0) - (b ?? 0)) < EPS;

export const FIELD_LABELS = Object.freeze({
  x: 'X (m)', z: 'Z (m)', y: 'Height (m)', yaw: 'Rotation (deg)', scale: 'Scale', w: 'Width (m)', d: 'Depth (m)',
});

/**
 * Mussoorie / authored-placement adapter.
 *
 * Authority: `map.json` placements (Blender export) + the semantic patch layered on top. The live
 * Three.js scene is a view of those records: merged landmark meshes are rebuilt from cached
 * prototypes, and collision is rebuilt from the same records. Nothing is serialized from the scene.
 */
export class PlacementAdapter {
  constructor({ game, mapId, proxyRoot }) {
    this.game = game;
    this.mapId = mapId;
    this.world = game.world;
    this.landmarks = game.landmarks;
    this.proxyRoot = proxyRoot;
    this.base = [];
    this.baseIds = [];
    this.baseById = new Map();
    this.baseOrder = new Map();
    this.overrides = {};
    this.added = [];
    this.removed = new Set();
    this.records = new Map();
    this.load();
  }

  get available() {
    return Boolean(this.landmarks?.prototypes?.size);
  }

  get capabilities() {
    return {
      placements: true,
      addProps: true,
      removeProps: true,
      collision: 'footprint circles (World.setObstacles)',
      source: 'map.json placements + props.glb prototypes',
    };
  }

  /** Read the authored list and the saved patch, then build the editable records. */
  load() {
    const data = globalThis.__SLOP_DRIFT_EDITOR_DATA__;
    const patch = data?.patch ?? emptyPatch(this.mapId);
    this.base = (data?.basePlacements ?? []).map((p) => ({ ...p }));
    this.baseIds = data?.baseIds ?? this.base.map((_, i) => `bld:${this.mapId}:${i}`);
    this.overrides = { ...(patch.placements?.overrides ?? {}) };
    this.removed = new Set(patch.placements?.removed ?? []);
    this.added = (patch.placements?.added ?? []).map((p) => ({ ...p }));
    this.rebuildAll();
  }

  normalize(placement) {
    const out = { ...placement };
    out.w = Number.isFinite(out.w) ? out.w : 8;
    out.d = Number.isFinite(out.d) ? out.d : 8;
    out.scale = Number.isFinite(out.scale) ? out.scale : 1;
    out.yaw = Number.isFinite(out.yaw) ? out.yaw : 0;
    out.radius = Math.hypot(out.w, out.d) / 2;
    return out;
  }

  /** Dispose every proxy and recreate records + world placements from the authoritative arrays. */
  rebuildAll() {
    this.disposeProxies();
    this.records.clear();
    this.baseById.clear();
    this.baseOrder.clear();
    this.base.forEach((source, index) => {
      const id = this.baseIds[index];
      this.baseById.set(id, source);
      this.baseOrder.set(id, index);
      if (this.removed.has(id)) return;
      const placement = this.normalize({ ...source, ...(this.overrides[id] ?? {}) });
      this.records.set(id, this.makeRecord(id, placement, 'base'));
    });
    for (const item of this.added) {
      if (this.removed.has(item.id)) continue;
      const placement = this.normalize({ ...item });
      this.records.set(item.id, this.makeRecord(item.id, placement, 'added'));
    }
    this.publish();
    this.landmarks?.rebuild();
  }

  /** Push records into the world and rebuild collision. Called after every committed change. */
  publish() {
    this.world.placements = [...this.records.values()].map((record) => record.placement);
    this.world.refreshStaticObstacles?.();
  }

  makeRecord(id, placement, origin) {
    const proxy = this.landmarks.createProxy(placement);
    if (proxy) {
      proxy.userData.editorId = id;
      proxy.traverse((node) => { node.userData.editorId = id; });
      this.proxyRoot.add(proxy);
    }
    return {
      id,
      mapId: this.mapId,
      label: placement.prop ?? id,
      prop: placement.prop,
      origin,
      category: origin === 'added' ? 'Editor objects' : 'Buildings',
      editable: true,
      collision: 'footprint',
      transformable: true,
      placement,
      proxy,
      locked: false,
      visible: true,
    };
  }

  list() {
    return [...this.records.values()].sort((a, b) => {
      const ai = this.baseOrder.get(a.id) ?? 1e9;
      const bi = this.baseOrder.get(b.id) ?? 1e9;
      return ai - bi;
    });
  }

  get(id) {
    return this.records.get(id) ?? null;
  }

  /** Proxy transform -> authoritative placement. */
  applyProxy(record) {
    const proxy = record.proxy;
    const p = record.placement;
    if (!proxy || !p) return;
    p.x = proxy.position.x;
    p.z = proxy.position.z;
    p.yaw = new THREE.Euler().setFromQuaternion(proxy.quaternion, 'YXZ').y;
    const s = (proxy.scale.x + proxy.scale.y + proxy.scale.z) / 3;
    p.scale = Math.min(20, Math.max(0.05, s));
    proxy.rotation.set(0, p.yaw, 0);
    proxy.scale.setScalar(p.scale);
    const auto = this.landmarks.seatHeight({ ...p, y: undefined });
    if (Math.abs(proxy.position.y - auto) > 0.05) p.y = proxy.position.y;
    else delete p.y;
    proxy.position.y = this.landmarks.seatHeight(p);
    proxy.updateMatrixWorld(true);
    p.radius = Math.hypot(p.w, p.d) / 2;
  }

  /** Placement -> proxy transform (undo/redo, inspector, reset). */
  syncProxy(record) {
    const proxy = record.proxy;
    if (!proxy) return;
    const p = record.placement;
    proxy.position.set(p.x, this.landmarks.seatHeight(p), p.z);
    proxy.rotation.set(0, p.yaw, 0);
    proxy.scale.setScalar(p.scale || 1);
    proxy.updateMatrixWorld(true);
  }

  seat(record) {
    delete record.placement.y;
    this.syncProxy(record);
    this.commitGeometry();
  }

  setField(record, key, value) {
    const p = record?.placement;
    if (!p) return;
    if (key === 'prop') {
      if (typeof value !== 'string' || !this.landmarks.prototypes.has(value)) return;
      p.prop = value;
      record.prop = value;
      record.label = value;
      const old = record.proxy;
      record.proxy = this.landmarks.createProxy(p);
      record.proxy.userData.editorId = record.id;
      record.proxy.traverse((node) => { node.userData.editorId = record.id; });
      this.proxyRoot.add(record.proxy);
      old?.parent?.remove(old);
      return;
    }
    p[key] = value;
    if (key === 'w' || key === 'd') p.radius = Math.hypot(p.w, p.d) / 2;
    this.syncProxy(record);
  }

  /** Rebuild collision + merged landmarks after a committed data change. */
  commitGeometry() {
    this.publish();
    this.landmarks?.rebuild();
  }

  addProp(propName, { x, z, yaw = 0, scale = 1 } = {}) {
    if (!this.landmarks.prototypes.has(propName)) return null;
    const { w, d } = this.landmarks.propFootprint(propName);
    const item = { id: mintObjectId(this.mapId), prop: propName, x, z, yaw, scale, w, d };
    this.added.push(item);
    const placement = this.normalize({ ...item });
    const record = this.makeRecord(item.id, placement, 'added');
    this.records.set(item.id, record);
    this.commitGeometry();
    return record;
  }

  duplicate(record) {
    if (!record) return null;
    const p = record.placement;
    const item = {
      id: mintObjectId(this.mapId),
      prop: p.prop,
      x: p.x + 3,
      z: p.z + 3,
      yaw: p.yaw,
      scale: p.scale ?? 1,
      w: p.w,
      d: p.d,
    };
    if (Number.isFinite(p.y)) item.y = p.y;
    if (p.solid === false) item.solid = false;
    this.added.push(item);
    const placement = this.normalize({ ...item });
    const copy = this.makeRecord(item.id, placement, 'added');
    this.records.set(item.id, copy);
    this.commitGeometry();
    return copy;
  }

  remove(record) {
    if (!record) return;
    if (record.origin === 'base') this.removed.add(record.id);
    else this.added = this.added.filter((item) => item.id !== record.id);
    this.records.delete(record.id);
    record.proxy?.parent?.remove(record.proxy);
    this.commitGeometry();
  }

  /** Undo of remove(): reinsert the exact record and rebuild. */
  restore(record) {
    if (record.origin === 'base') {
      this.removed.delete(record.id);
    } else if (!this.added.some((item) => item.id === record.id)) {
      const p = record.placement;
      const item = { id: record.id, prop: p.prop, x: p.x, z: p.z, yaw: p.yaw, scale: p.scale, w: p.w, d: p.d };
      if (Number.isFinite(p.y)) item.y = p.y;
      if (p.solid === false) item.solid = false;
      this.added.push(item);
    }
    this.records.set(record.id, record);
    if (record.proxy) {
      record.proxy.userData.editorId = record.id;
      this.proxyRoot.add(record.proxy);
    } else {
      record.proxy = this.landmarks.createProxy(record.placement);
      if (record.proxy) this.proxyRoot.add(record.proxy);
    }
    this.syncProxy(record);
    this.commitGeometry();
  }

  /** True when the footprint overlaps a road corridor (warning only, like Blender's export). */
  blocksRoad(record) {
    const p = record?.placement;
    if (!p || !this.world.roads) return false;
    for (const road of this.world.roads) {
      const location = road.locate(p.x, p.z, {});
      if (location && !location.beyondEnd && location.distance < Math.min(p.w, p.d) / 2 + location.halfWidth) return true;
    }
    return false;
  }

  /** Diff the live records against the authored source and return the patch payload. */
  serialize() {
    const overrides = {};
    for (const [id, record] of this.records) {
      if (record.origin !== 'base') continue;
      const source = this.baseById.get(id);
      if (!source) continue;
      const p = record.placement;
      const diff = {};
      for (const key of ['x', 'z', 'yaw', 'scale', 'w', 'd']) {
        if (!same(p[key], source[key])) diff[key] = p[key];
      }
      // Height is optional: a finite value pins the object, `null` clears a pin from the authored data.
      if (Number.isFinite(p.y)) {
        if (!same(p.y, source.y)) diff.y = p.y;
      } else if (Number.isFinite(source.y)) {
        diff.y = null;
      }
      // Collision defaults to solid, so compare the normalized boolean rather than the raw field.
      if ((p.solid !== false) !== (source.solid !== false)) diff.solid = p.solid !== false;
      if (Object.keys(diff).length) overrides[id] = diff;
    }
    const added = [...this.records.values()]
      .filter((record) => record.origin === 'added')
      .map((record) => {
        const p = record.placement;
        const item = { id: record.id, prop: p.prop, x: p.x, z: p.z, yaw: p.yaw, scale: p.scale, w: p.w, d: p.d };
        if (Number.isFinite(p.y)) item.y = p.y;
        if (p.solid === false) item.solid = false;
        return item;
      });
    return { baseIds: [...this.baseIds], overrides, added, removed: [...this.removed] };
  }

  reset() {
    this.overrides = {};
    this.added = [];
    this.removed.clear();
    this.rebuildAll();
  }

  disposeProxies() {
    for (const record of this.records.values()) record.proxy?.parent?.remove(record.proxy);
    if (this.proxyRoot) this.proxyRoot.clear();
  }

  dispose() {
    this.disposeProxies();
    this.records.clear();
  }
}
