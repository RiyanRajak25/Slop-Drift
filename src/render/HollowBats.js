import * as T from 'three';

const TAU = Math.PI * 2;
const COUNT = 140;

// Articulated bat silhouette: head with pointed ears, slender torso, and
// scalloped two-segment bat wings that fold and snap with a vertex shader.
function batGeometry(phases) {
  const p = [
    // Torso & head
    0, 0, .28,  -.07, 0, .06,   0, 0, -.22,
    0, 0, .28,   0, 0, -.22,   .07, 0, .06,
    // Left & right pointed ears
    -.03, .02, .22,  -.09, .09, .26,  -.02, 0, .14,
     .03, .02, .22,   .02, 0, .14,    .09, .09, .26,
    // Left inner + outer scalloped wing
    0, 0, .10,   -.46, 0, .16,   -.32, 0, -.16,
    0, 0, .10,   -.32, 0, -.16,  -.08, 0, -.18,
    -.46, 0, .16, -.92, 0, -.02, -.62, 0, -.22,
    -.46, 0, .16, -.62, 0, -.22, -.32, 0, -.16,
    // Right inner + outer scalloped wing
    0, 0, .10,    .32, 0, -.16,   .46, 0, .16,
    0, 0, .10,    .08, 0, -.18,   .32, 0, -.16,
    .46, 0, .16,  .62, 0, -.22,   .92, 0, -.02,
    .46, 0, .16,  .32, 0, -.16,   .62, 0, -.22,
  ];
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  geometry.setAttribute('aPhase', new T.InstancedBufferAttribute(phases, 1));
  geometry.computeVertexNormals();
  return geometry;
}

export class HollowBats {
  constructor(world, random) {
    this.world = world;
    this.random = random;
    this.group = new T.Group();
    this.group.name = 'Hollow bats';
    const phases = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i += 1) phases[i] = random() * TAU;
    this.time = { value: 0 };
    const material = new T.MeshBasicMaterial({ color: 0x0f1215, side: T.DoubleSide, fog: false });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.hcBatTime = this.time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float hcBatTime;\nattribute float aPhase;')
        .replace('#include <begin_vertex>',
          `#include <begin_vertex>
           float freq = 15.5 + mod(aPhase, 3.0) * 1.8;
           float span = abs(position.x);
           float flap = sin(hcBatTime * freq + aPhase);
           transformed.y += flap * span * (0.55 + 0.35 * span);
           transformed.z += cos(hcBatTime * freq * 0.5 + aPhase) * span * 0.14;`);
    };
    this.material = material;
    this.geometry = batGeometry(phases);
    this.mesh = new T.InstancedMesh(this.geometry, material, COUNT);
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.group.add(this.mesh);
    this.bats = Array.from({ length: COUNT }, (_, i) => ({
      i, active: false, mode: 'ambient', age: 0, life: 0, scale: 1, phase: random() * TAU,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      cx: 0, cy: 0, cz: 0, radius: 10, angle: 0, speed: 1, ceiling: Infinity,
    }));
    this.dummy = new T.Object3D();
    this.nextSpawn = 3;
    this.nextCaveRoost = 6;
    this.clear();
  }

  clear() {
    for (const bat of this.bats) {
      bat.active = false;
      bat.age = 0;
      bat.life = 0;
    }
    this.mesh.visible = false;
    this.nextSpawn = 3;
    this.nextCaveRoost = 6;
  }

  spawnAmbient(center, count, ceiling = Infinity, tight = false) {
    let made = 0;
    for (const bat of this.bats) {
      if (made >= count) break;
      if (bat.active) continue;
      bat.active = true;
      this.live = true;
      bat.mode = 'ambient';
      bat.age = 0;
      bat.life = 18 + this.random() * 24;
      bat.cx = center.x + (this.random() - .5) * (tight ? 7 : 14);
      bat.cy = Math.min(center.y + 2.8 + this.random() * 6.5, ceiling - 1.4);
      bat.cz = center.z + (this.random() - .5) * (tight ? 7 : 14);
      bat.radius = tight ? (3.5 + this.random() * 5.2) : (7 + this.random() * 20);
      bat.angle = this.random() * TAU;
      bat.speed = (.45 + this.random() * .75) * (this.random() < .5 ? -1 : 1);
      bat.phase = this.random() * TAU;
      bat.scale = .75 + this.random() * .75;
      bat.ceiling = ceiling;
      made += 1;
    }
    return made;
  }

  burst(x, y, z, count, dirX = 0, dirZ = 0, ceiling = Infinity) {
    let made = 0;
    for (const bat of this.bats) {
      if (made >= count) break;
      if (bat.active && bat.mode !== 'ambient') continue;
      if (bat.active && this.random() < .45) continue;
      bat.active = true;
      this.live = true;
      bat.mode = 'burst';
      bat.age = 0;
      bat.life = 8 + this.random() * 9;
      bat.x = x + (this.random() - .5) * 6;
      bat.y = y + (this.random() - .5) * 2.5;
      bat.z = z + (this.random() - .5) * 6;
      bat.vx = dirX * (9 + this.random() * 14) + (this.random() - .5) * 7;
      bat.vy = 1.0 + this.random() * 4.5;
      bat.vz = dirZ * (9 + this.random() * 14) + (this.random() - .5) * 7;
      bat.scale = .78 + this.random() * .72;
      bat.phase = this.random() * TAU;
      bat.ceiling = ceiling;
      made += 1;
    }
    return made;
  }

  disturb(x, y, z, count) {
    return this.burst(x, y, z, count, (this.random() - .5) * 2, (this.random() - .5) * 2);
  }

  update(dt, time, carPosition, caveInside, night = true) {
    this.time.value = time;
    if (carPosition && (night || caveInside) && time >= this.nextSpawn) {
      this.nextSpawn = time + (caveInside ? 3.5 + this.random() * 4.5 : 8 + this.random() * 12);
      let ceiling = Infinity;
      let center = { x: carPosition.x, y: carPosition.y, z: carPosition.z };
      if (caveInside && this.world.cave) {
        const road = this.world.roads[this.world.cave.roadId];
        const loc = this._loc || (this._loc = {});
        const baseS = road.locate(carPosition.x, carPosition.z, loc) ? loc.s : (this.world.cave.s0 + this.world.cave.s1) * .5;
        const aheadS = Math.max(this.world.cave.s0 + 18, Math.min(this.world.cave.s1 - 18, baseS + (this.random() - .35) * 140));
        const f = road.frameAt(aheadS, this._f || (this._f = {}));
        center = { x: f.x, y: f.y + 1.5, z: f.z };
        ceiling = f.y + this.world.cave.shellHeight - 1.4;
        this.spawnAmbient(center, 6 + Math.floor(this.random() * 6), ceiling, true);
      } else if (night) {
        const landmark = this.random() < 0.35 && (this.world.sites?.church || this.world.sites?.rail);
        if (landmark) {
          const pick = this.random() < 0.5 && this.world.sites?.church ? this.world.sites.church : this.world.sites.rail;
          center.x = pick.x + (this.random() - .5) * 18;
          center.z = pick.z + (this.random() - .5) * 18;
          center.y = pick.y + 11 + this.random() * 8;
        } else {
          const angle = this.random() * TAU, distance = 28 + this.random() * 62;
          center.x += Math.cos(angle) * distance;
          center.z += Math.sin(angle) * distance;
          center.y = this.world.heightAt(center.x, center.z) + 5.5;
        }
        this.spawnAmbient(center, 6 + Math.floor(this.random() * 6), ceiling, false);
      }
    }

    // Periodic cave roost swoops ahead of the car while driving through the tunnel.
    if (caveInside && carPosition && this.world.cave && time >= this.nextCaveRoost) {
      this.nextCaveRoost = time + 7 + this.random() * 8;
      const road = this.world.roads[this.world.cave.roadId];
      const loc = this._loc || (this._loc = {});
      if (road.locate(carPosition.x, carPosition.z, loc)) {
        const ahead = road.frameAt(Math.max(this.world.cave.s0 + 15, Math.min(this.world.cave.s1 - 15, loc.s + 38)), this._f || (this._f = {}));
        this.burst(ahead.x, ahead.y + 7.5, ahead.z, 10, -ahead.tx, -ahead.tz, ahead.y + this.world.cave.shellHeight - 1.2);
      }
    }

    if (this.live === false) return; // nothing flying and the mesh is already hidden
    let active = 0;
    for (const bat of this.bats) {
      if (!bat.active) {
        this.dummy.position.set(0, -500, 0);
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(bat.i, this.dummy.matrix);
        continue;
      }
      bat.age += dt;
      if (bat.age >= bat.life) {
        bat.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(bat.i, this.dummy.matrix);
        continue;
      }
      if (bat.mode === 'ambient') {
        bat.angle += bat.speed * dt;
        bat.x = bat.cx + Math.cos(bat.angle) * bat.radius;
        bat.z = bat.cz + Math.sin(bat.angle) * bat.radius;
        bat.y = bat.cy + Math.sin(bat.angle * 1.7 + bat.phase) * 2.1;
      } else {
        bat.vx += (this.random() - .5) * 24 * dt;
        bat.vz += (this.random() - .5) * 24 * dt;
        bat.vy += (3.8 - bat.vy) * dt * .75;
        bat.x += bat.vx * dt;
        bat.y += bat.vy * dt;
        bat.z += bat.vz * dt;
      }
      if (bat.y > bat.ceiling) {
        bat.y = bat.ceiling;
        bat.vy = -Math.abs(bat.vy) * .48;
      }
      if (carPosition && bat.mode === 'ambient') {
        const dx = bat.x - carPosition.x, dz = bat.z - carPosition.z;
        if (dx * dx + dz * dz > 280 * 280) bat.life = Math.min(bat.life, bat.age + .1);
      }
      const heading = bat.mode === 'ambient'
        ? bat.angle + (bat.speed > 0 ? Math.PI / 2 : -Math.PI / 2)
        : Math.atan2(bat.vx, bat.vz);
      const bank = bat.mode === 'ambient' ? (bat.speed > 0 ? -.28 : .28) : Math.sin(time * 7 + bat.phase) * .25;
      this.dummy.position.set(bat.x, bat.y, bat.z);
      this.dummy.rotation.set(0, heading, bank, 'YXZ');
      this.dummy.scale.setScalar(bat.scale);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(bat.i, this.dummy.matrix);
      active += 1;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = active > 0;
    this.live = active > 0;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.group.removeFromParent();
  }
}
