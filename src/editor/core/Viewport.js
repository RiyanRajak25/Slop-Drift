import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { collisionSegments } from './CollisionGeometry.js';

const ACCENT = 0x4c9aff;
const COLLISION = 0xffa94d;

/**
 * The 3D half of the editor: picking, transform gizmo, grid, selection bounds, footprint and the
 * collision overlay. It renders through the game's existing renderer/scene — it never creates one.
 */
export class Viewport {
  constructor({ scene, world, editorCamera, canvas, onPick, onDragStart, onDragEnd, onTransform, onHover }) {
    this.scene = scene;
    this.world = world;
    this.editorCamera = editorCamera;
    this.canvas = canvas;
    this.onPick = onPick;
    this.onDragStart = onDragStart;
    this.onDragEnd = onDragEnd;
    this.onTransform = onTransform;
    this.onHover = onHover;

    this.helpers = new THREE.Group();
    this.helpers.name = 'editor-helpers';
    scene.add(this.helpers);

    this.grid = new THREE.GridHelper(400, 80, 0x4a5a6a, 0x27313a);
    this.grid.material.opacity = 0.42;
    this.grid.material.transparent = true;
    this.grid.material.depthWrite = false;
    this.helpers.add(this.grid);

    this.axes = new THREE.AxesHelper(14);
    this.axes.material.depthTest = false;
    this.helpers.add(this.axes);

    this.selectionBox = new THREE.Box3Helper(new THREE.Box3(), ACCENT);
    this.selectionBox.material.depthTest = false;
    this.selectionBox.material.transparent = true;
    this.selectionBox.visible = false;
    this.helpers.add(this.selectionBox);

    this.footprint = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: COLLISION, depthTest: false, transparent: true, opacity: 0.9 }),
    );
    this.footprint.visible = false;
    this.helpers.add(this.footprint);

    this.collisionLines = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: COLLISION, transparent: true, opacity: 0.55, depthTest: false }),
    );
    this.collisionLines.visible = false;
    this.helpers.add(this.collisionLines);

    this.transform = new TransformControls(editorCamera.camera, canvas);
    this.transform.setSize(0.92);
    this.transform.setSpace('world');
    this.transformHelper = this.transform.getHelper();
    scene.add(this.transformHelper);
    this.transform.addEventListener('dragging-changed', (event) => {
      this.dragging = Boolean(event.value);
      if (event.value) this.onDragStart?.();
      else this.onDragEnd?.();
    });
    this.transform.addEventListener('objectChange', () => {
      this.syncHelpers();
      this.onTransform?.();
    });

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.selected = null;
    this.mode = 'translate';
    this.pointerDown = null;
    this.nav = null;
    this.editingVisible = false;
    this.inputEnabled = false;

    this.onPointerDown = this.handlePointerDown.bind(this);
    this.onPointerMove = this.handlePointerMove.bind(this);
    this.onPointerUp = this.handlePointerUp.bind(this);
    this.onWheel = this.handleWheel.bind(this);
    this.onContextMenu = (event) => event.preventDefault();
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  get camera() {
    return this.editorCamera.camera;
  }

  setTool(mode) {
    if (mode === 'select') {
      this.transform.detach();
      this.mode = 'select';
      return;
    }
    this.mode = mode;
    this.transform.setMode(mode);
    if (this.selected?.proxy) this.transform.attach(this.selected.proxy);
  }

  setSpace(space) {
    this.transform.setSpace(space === 'local' ? 'local' : 'world');
  }

  setSnap({ translate = 0, rotate = 0, scale = 0 } = {}) {
    this.transform.setTranslationSnap(translate || null);
    this.transform.setRotationSnap(rotate ? (rotate * Math.PI) / 180 : null);
    this.transform.setScaleSnap(scale || null);
  }

  setSelected(record) {
    this.selected = record;
    if (!record?.proxy || this.mode === 'select' || !this.editingVisible) {
      this.transform.detach();
      this.selectionBox.visible = false;
      this.footprint.visible = false;
      return;
    }
    this.transform.attach(record.proxy);
    this.selectionBox.visible = true;
    this.footprint.visible = true;
    this.syncHelpers();
  }

  /** Hide the editor-only scene helpers and stop consuming pointer input during Test Drive. */
  setEditingVisible(visible) {
    this.editingVisible = Boolean(visible);
    this.inputEnabled = this.editingVisible;
    this.helpers.visible = this.editingVisible;
    this.transformHelper.visible = this.editingVisible;
    this.transform.enabled = this.editingVisible;
    if (!this.editingVisible) {
      this.nav = null;
      this.pointerDown = null;
      this.transform.detach();
      this.canvas.classList.remove('is-navigating');
      return;
    }
    this.setSelected(this.selected);
  }

  /** Keep the bounds and footprint glued to the proxy during a drag. */
  syncHelpers() {
    const proxy = this.selected?.proxy;
    if (!proxy) return;
    const box = new THREE.Box3().setFromObject(proxy);
    this.selectionBox.box.copy(box);
    const placement = this.selected.placement;
    if (!placement) return;
    const w = (placement.w ?? 8) / 2;
    const d = (placement.d ?? 8) / 2;
    const y = box.min.y + 0.08;
    const yaw = proxy.rotation.y;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const corners = this.footprint.geometry.attributes.position;
    const points = [[-w, -d], [w, -d], [w, d], [-w, d]];
    points.forEach(([lx, lz], i) => {
      corners.setXYZ(i, proxy.position.x + lx * c + lz * s, y, proxy.position.z - lx * s + lz * c);
    });
    corners.needsUpdate = true;
    this.footprint.geometry.computeBoundingSphere();
  }

  setCollisionVisible(visible) {
    this.collisionVisible = Boolean(visible);
    this.collisionLines.visible = this.collisionVisible;
    if (this.collisionVisible) this.rebuildCollision();
  }

  /** Keep the overlay in sync with World.obstacles after a placement or solid change. */
  refreshCollisionIfVisible() {
    if (this.collisionVisible) this.rebuildCollision();
  }

  /** Rebuild the overlay from the authoritative obstacle data, not from a copy of the visuals. */
  rebuildCollision() {
    const points = collisionSegments(this.world);
    this.collisionLines.geometry.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.computeBoundingSphere();
    this.collisionLines.geometry = geometry;
  }

  setGridVisible(visible) {
    this.grid.visible = Boolean(visible);
    this.axes.visible = Boolean(visible);
  }

  /** Pointer → NDC in the canvas, matching what TransformControls itself uses. */
  pointerNdc(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    return this.pointer;
  }

  handlePointerDown(event) {
    if (!this.inputEnabled) return;
    if (this.transform.dragging || this.transform.axis) return;
    this.pointerDown = { x: event.clientX, y: event.clientY, button: event.button, moved: 0 };
    if (event.button === 2 || event.button === 1) {
      this.nav = event.button === 2 ? 'orbit' : 'pan';
      this.canvas.setPointerCapture?.(event.pointerId);
      this.canvas.classList.add('is-navigating');
      event.preventDefault();
    }
  }

  handlePointerMove(event) {
    if (!this.inputEnabled) return;
    if (this.pointerDown) {
      this.pointerDown.moved = Math.max(this.pointerDown.moved, Math.hypot(event.clientX - this.pointerDown.x, event.clientY - this.pointerDown.y));
    }
    if (this.nav) {
      if (this.nav === 'orbit') this.editorCamera.orbit(event.movementX, event.movementY);
      else this.editorCamera.pan(event.movementX, event.movementY);
      return;
    }
    if (this.transform.dragging) return;
    const ndc = this.pointerNdc(event);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObjects(this.pickables ?? [], true)[0] ?? null;
    this.onHover?.(hit?.object ?? null);
  }

  handlePointerUp(event) {
    if (!this.inputEnabled) return;
    if (this.nav) {
      this.nav = null;
      this.canvas.classList.remove('is-navigating');
      this.canvas.releasePointerCapture?.(event.pointerId);
    }
    const down = this.pointerDown;
    this.pointerDown = null;
    if (!down || down.button !== 0 || down.moved > 4) return;
    if (this.transform.dragging || this.transform.axis) return;
    this.onPick?.(this.pointerNdc(event));
  }

  handleWheel(event) {
    if (!this.inputEnabled) return;
    event.preventDefault();
    this.editorCamera.dolly(event.deltaY);
  }

  /** The camera follows the terrain while flying, so the grid and helpers never float in the sky. */
  followTarget() {
    const { x, z } = this.editorCamera.target;
    const y = this.world?.heightAt?.(x, z);
    if (Number.isFinite(y)) {
      const snapped = Math.round(this.editorCamera.target.y / 2) * 2;
      this.grid.position.set(Math.round(x / 5) * 5, Math.max(y, snapped - 6), Math.round(z / 5) * 5);
      this.axes.position.copy(this.grid.position);
    }
  }

  dispose() {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.transform.detach();
    this.transform.dispose();
    this.scene.remove(this.transformHelper);
    this.scene.remove(this.helpers);
    this.helpers.traverse((node) => {
      node.geometry?.dispose?.();
      if (node.material && !Array.isArray(node.material)) node.material.dispose?.();
    });
    this.grid.geometry?.dispose();
    this.collisionLines.geometry?.dispose();
    this.selectionBox.geometry?.dispose();
    this.footprint.geometry?.dispose();
    this.helpers.clear();
  }
}
