import * as THREE from 'three';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const MIN_PITCH = -1.48;
const MAX_PITCH = 1.48;

/**
 * Independent editor camera. It never touches CameraRig: the game renders through whichever camera
 * the editor exposes, and gameplay camera logic is skipped while the editor is in edit mode.
 */
export class EditorCamera {
  constructor({ fov = 52, near = 0.1, far = 14000 } = {}) {
    this.perspective = new THREE.PerspectiveCamera(fov, 1, near, far);
    this.perspective.name = 'editor-camera';
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, near, far);
    this.ortho.name = 'editor-camera-ortho';
    this.projection = 'perspective';
    this.camera = this.perspective;
    this.target = new THREE.Vector3(0, 0, 0);
    this.yaw = -0.65;
    this.pitch = 0.42;
    this.distance = 90;
    this.orthoHeight = 120;
    this.speed = 1;
    this.aspect = 1;
    this.keys = new Set();
    this.dirty = true;
    this.apply();
  }

  get position() {
    return this.camera.position;
  }

  setAspect(aspect) {
    if (!Number.isFinite(aspect) || aspect <= 0) return;
    if (Math.abs(aspect - this.aspect) < 1e-4) return;
    this.aspect = aspect;
    this.updateProjection();
  }

  updateProjection() {
    this.perspective.aspect = this.aspect;
    this.perspective.updateProjectionMatrix();
    const h = this.orthoHeight / 2;
    const w = h * this.aspect;
    this.ortho.left = -w;
    this.ortho.right = w;
    this.ortho.top = h;
    this.ortho.bottom = -h;
    this.ortho.updateProjectionMatrix();
  }

  apply() {
    const cp = Math.cos(this.pitch);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    this.camera.position.copy(this.target).addScaledVector(dir, this.distance);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
    this.dirty = false;
  }

  orbit(dx, dy) {
    this.yaw -= dx * 0.0055;
    this.pitch = clamp(this.pitch + dy * 0.0045, MIN_PITCH, MAX_PITCH);
    this.apply();
  }

  pan(dx, dy) {
    const scale = (this.projection === 'orthographic' ? this.orthoHeight : this.distance) / 900;
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1);
    this.target.addScaledVector(right, -dx * scale).addScaledVector(up, dy * scale);
    this.apply();
  }

  dolly(delta) {
    const factor = Math.exp(delta * 0.0011);
    this.distance = clamp(this.distance * factor, 1.2, 9000);
    this.orthoHeight = clamp(this.orthoHeight * factor, 2, 9000);
    this.updateProjection();
    this.apply();
  }

  /** WASD/QE fly: moves the orbit target and the camera together, so framing stays consistent. */
  update(dt) {
    if (!this.keys.size) return;
    const fast = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 3.2 : 1;
    const step = Math.min(dt, 0.1) * 26 * this.speed * fast;
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
    const move = new THREE.Vector3();
    if (this.keys.has('KeyW')) move.addScaledVector(forward, step);
    if (this.keys.has('KeyS')) move.addScaledVector(forward, -step);
    if (this.keys.has('KeyD')) move.addScaledVector(right, step);
    if (this.keys.has('KeyA')) move.addScaledVector(right, -step);
    if (this.keys.has('KeyE')) move.y += step;
    if (this.keys.has('KeyQ')) move.y -= step;
    if (move.lengthSq() === 0) return;
    this.target.add(move);
    this.apply();
  }

  setProjection(kind) {
    this.projection = kind === 'orthographic' ? 'orthographic' : 'perspective';
    this.camera = this.projection === 'orthographic' ? this.ortho : this.perspective;
    this.updateProjection();
    this.apply();
  }

  /** Standard views. Top/front/side switch to an orthographic projection, like a modelling app. */
  setView(view) {
    if (view === 'perspective') {
      this.setProjection('perspective');
      this.yaw = -0.65;
      this.pitch = 0.42;
      this.apply();
      return;
    }
    this.setProjection('orthographic');
    if (view === 'top') { this.yaw = 0; this.pitch = MAX_PITCH - 0.001; }
    else if (view === 'front') { this.yaw = 0; this.pitch = 0; }
    else if (view === 'side') { this.yaw = Math.PI / 2; this.pitch = 0; }
    this.apply();
  }

  frame(box, { padding = 1.7 } = {}) {
    if (!box || box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z) * 0.5;
    this.target.copy(center);
    const fov = (this.perspective.fov * Math.PI) / 180;
    this.distance = clamp((radius / Math.tan(fov / 2)) * padding, 2.5, 6000);
    this.orthoHeight = clamp(radius * 2.6 * padding, 3, 6000);
    this.updateProjection();
    this.apply();
  }
}
