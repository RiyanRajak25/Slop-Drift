// Road traffic on designated maps: oncoming cars in the other lane and slower cars
// in yours to overtake, each at its own steady speed. Positions depend only on the run clock, so every
// attempt meets the same traffic (fair for leaderboards). Passing one close at speed is a near miss;
// hitting one is a crash.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCarModel } from '../render/ModelCar.js';
import { getPaint } from '../config.js';
import { createRandom } from '../world/noise.js';

/** Events that stay clear of traffic: scored drifting, the track-day meeting and the indoor Parkade climbs. */
export const NO_TRAFFIC_MODES = new Set(['drift', 'apex-meeting', 'parkade', 'parkdown']);

const SPACING = 130; // metres of road per traffic car
const MAX_CARS = 16;
const ONCOMING_SHARE = 0.6;
const LANE = 1.9; // metres from the centreline
const DRAW_DISTANCE = 320; // cars further than this from the player are hidden
const HALF_LENGTH = 2.3;
const HALF_WIDTH = 0.95;
const NEAR_MISS_GAP = 1.6; // clear air beside the other car that still counts as close
const NEAR_MISS_SPEED = 22; // m/s (~80 km/h) the player must be doing
export const NEAR_MISS_BONUS = 250;
const LANE_SPEED = { ahead: [15, 20], oncoming: [18, 26] }; // m/s: one shared speed per lane, so same-lane cars never close up
const LATERAL_G = 3.5; // m/s^2 of cornering traffic accepts: it slows in bends instead of ignoring them
const MIN_BEND_SPEED = 7; // m/s
const MIN_HEADWAY = 28; // metres of road between same-lane cars at their closest (in the slowest bend)
const PROFILE_STEP = 4; // metres per speed-profile sample
const MODELS = ['hatch', 'thar', 'tokyo'];
const PAINTS = ['pearl', 'ember', 'glacier', 'racing-green', 'midnight', 'saltline', 'summit'];

const frame = {};
const back = new THREE.Vector3();
const up = new THREE.Vector3();
const right = new THREE.Vector3();
const basis = new THREE.Matrix4();

/**
 * Speed profile of one lane over the route's ring (the span cars wrap around): speed at each point is the lane
 * speed capped by what the bend there allows, and T[j] is the cumulative travel time to ring offset j*step.
 * Built once per event from road curvature only, so it is the same on every attempt.
 */
export function buildTrafficProfile(road, route, laneSpeed) {
  const lo = road.closed ? 0 : Math.min(route.startS, route.finishS) - 60;
  const span = road.closed ? road.length : Math.max(route.startS, route.finishS) + 60 - lo;
  const n = Math.max(2, Math.ceil(span / PROFILE_STEP));
  const step = span / n;
  const T = new Float64Array(n + 1);
  let vmin = laneSpeed;
  const speedAt = (u) => {
    if (!road.curvature) return laneSpeed;
    const k = road.curvature.length;
    const i = Math.round((lo + u) / road.spacing);
    const c = Math.abs(road.curvature[road.closed ? ((i % k) + k) % k : Math.min(k - 1, Math.max(0, i))]);
    return Math.max(MIN_BEND_SPEED, Math.min(laneSpeed, Math.sqrt(LATERAL_G / Math.max(c, 1e-6))));
  };
  for (let j = 0; j < n; j += 1) {
    const v = speedAt((j + 0.5) * step);
    vmin = Math.min(vmin, v);
    T[j + 1] = T[j] + step / v;
  }
  return { lo, span, step, T, period: T[n], vmin };
}

/** Ring offset reached after `tau` seconds of the profile (tau in [0, period)). */
function profileOffset(profile, tau) {
  const { T, step } = profile;
  let a = 0;
  let b = T.length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (T[m] <= tau) a = m;
    else b = m;
  }
  return (a + (tau - T[a]) / (T[b] - T[a])) * step;
}

/** Profile time at which a car sits at ring offset `u`. */
function profileTime(profile, u) {
  const x = Math.min(Math.max(u / profile.step, 0), profile.T.length - 1 - 1e-9);
  const j = Math.floor(x);
  return profile.T[j] + (x - j) * (profile.T[j + 1] - profile.T[j]);
}

/**
 * Where a traffic car is at `time` on the route: arc length and travel direction along the road.
 * Pure so tests can drive it. On an open road a car that runs off one end comes back at the other.
 * A car with a `profile` (see placeTraffic) follows its lane's bend-limited speed profile; without one it
 * drives at its constant `speed`.
 */
export function trafficPose(road, route, car, time) {
  const dir = route.direction < 0 ? -1 : 1;
  const travel = car.oncoming ? -dir : dir;
  if (car.profile) {
    const { lo, period } = car.profile;
    // Driving towards falling s walks the same profile backwards in time.
    const tau = (((car.t0 + travel * time) % period) + period) % period;
    return { s: lo + profileOffset(car.profile, tau), travel };
  }
  let s = car.s0 + travel * car.speed * time;
  if (road.closed) s = ((s % road.length) + road.length) % road.length;
  else {
    const lo = Math.min(route.startS, route.finishS) - 60;
    const hi = Math.max(route.startS, route.finishS) + 60;
    const span = hi - lo;
    s = lo + ((((s - lo) % span) + span) % span);
  }
  return { s, travel };
}

/**
 * Give each car a bend-limited speed profile and a start phase. Cars of one lane share a profile and are
 * kept at least MIN_HEADWAY metres apart even in the slowest bend (a car that cannot fit is dropped), so
 * they cannot catch each other up. Positions stay a pure function of the run clock.
 */
export function placeTraffic(cars, road, route) {
  const dir = route.direction < 0 ? -1 : 1;
  const out = [];
  for (const oncoming of [false, true]) {
    const lane = cars.filter((c) => c.oncoming === oncoming);
    if (!lane.length) continue;
    const profile = buildTrafficProfile(road, route, lane[0].speed);
    const minT = MIN_HEADWAY / profile.vmin;
    const wrap = (c) => ((((c.s0 - profile.lo) % profile.span) + profile.span) % profile.span);
    for (const c of lane) c.t0 = profileTime(profile, wrap(c));
    lane.sort((a, b) => a.t0 - b.t0);
    const kept = [];
    for (const c of lane) {
      const prev = kept[kept.length - 1];
      if (prev && c.t0 - prev.t0 < minT) c.t0 = prev.t0 + minT;
      if (c.t0 < profile.period) kept.push(c);
    }
    while (kept.length > 1 && kept[0].t0 + profile.period - kept[kept.length - 1].t0 < minT) kept.pop(); // ring seam
    for (const c of kept) {
      c.profile = profile;
      c.s0 = profile.lo + profileOffset(profile, c.t0);
      out.push(c);
    }
  }
  return out;
}

/** Spread cars along the route, seeded by the event so the layout never changes. */
export function spawnTraffic(route, roadLength, seed, road = null) {
  const random = createRandom(`traffic:${seed}`);
  const length = route.closed ? roadLength : Math.abs(route.finishS - route.startS);
  const count = Math.min(MAX_CARS, Math.floor(length / SPACING));
  const dir = route.direction < 0 ? -1 : 1;
  const lane = { ahead: LANE_SPEED.ahead[0] + random() * (LANE_SPEED.ahead[1] - LANE_SPEED.ahead[0]), oncoming: LANE_SPEED.oncoming[0] + random() * (LANE_SPEED.oncoming[1] - LANE_SPEED.oncoming[0]) };
  const cars = [];
  for (let i = 0; i < count; i += 1) {
    // Start ahead of the player (never on the grid), spaced with a little jitter.
    const d = 180 + (i + random() * 0.5) * ((length - 200) / Math.max(1, count));
    const oncoming = random() < ONCOMING_SHARE;
    cars.push({
      s0: route.startS + dir * d,
      oncoming,
      speed: oncoming ? lane.oncoming : lane.ahead,
      model: MODELS[Math.floor(random() * MODELS.length)],
      paint: PAINTS[Math.floor(random() * PAINTS.length)],
    });
  }
  return road ? placeTraffic(cars, road, route) : cars;
}

/**
 * Player position relative to a traffic car: `along` its length and `side` across it (metres).
 * Returns a near miss, a crash, or null.
 */
export function judgePass(along, side, playerSpeed) {
  if (Math.abs(along) > HALF_LENGTH + 1.2) return null;
  if (Math.abs(side) < HALF_WIDTH * 2) return 'crash';
  if (Math.abs(along) < HALF_LENGTH && Math.abs(side) < HALF_WIDTH * 2 + NEAR_MISS_GAP && playerSpeed >= NEAR_MISS_SPEED) return 'nearMiss';
  return null;
}

/**
 * A car model as a handful of static meshes, one per material: traffic never steers, spins wheels or
 * opens doors, and a full model is 30-70 draw calls (plus its shadow pass) per car.
 */
export function flattenCar(model) {
  model.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const byMaterial = new Map();
  model.traverseVisible((node) => {
    if (!node.isMesh || node.isInstancedMesh || Array.isArray(node.material)) return;
    const geometry = node.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, node.matrixWorld));
    // Keep vertex colour: the Hill 4x4's baked AO lives in COLOR_0.
    for (const name of Object.keys(geometry.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) geometry.deleteAttribute(name);
    if (!geometry.index) geometry.setIndex([...Array(geometry.attributes.position.count).keys()]);
    if (!byMaterial.has(node.material)) byMaterial.set(node.material, []);
    byMaterial.get(node.material).push(geometry);
  });
  const flat = new THREE.Group();
  flat.name = 'TrafficCar';
  for (const [material, parts] of byMaterial) {
    for (const attr of ['uv', 'color']) {
      if (!parts.every((g) => g.attributes[attr])) for (const g of parts) g.deleteAttribute(attr);
    }
    const merged = parts.length > 1 ? mergeGeometries(parts, false) : parts[0];
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = true;
    flat.add(mesh);
    for (const g of parts) if (g !== merged) g.dispose();
  }
  return flat;
}

export class Traffic {
  static forMap(map, scene, wheelLayout) {
    return map.roadTraffic ? new Traffic(scene, wheelLayout) : null;
  }

  constructor(scene, wheelLayout = null) {
    this.scene = scene;
    this.wheelLayout = wheelLayout;
    this.group = new THREE.Group();
    this.group.name = 'Traffic';
    scene.add(this.group);
    this.cars = [];
  }

  /** Fill the route for this event, or clear it when the event has no traffic. */
  start(world, mode, seed) {
    this.clear();
    const route = mode && !NO_TRAFFIC_MODES.has(mode.id) ? world.routes?.[mode.route] : null;
    if (!route) return;
    this.road = world.roads[route.roadId];
    this.route = route;
    for (const spec of spawnTraffic(route, this.road.length, seed, this.road)) {
      const full = createCarModel(spec.model, { color: getPaint(spec.paint).color, name: 'Traffic', wheelLayout: this.wheelLayout });
      full.setLook?.({ paint: getPaint(spec.paint) });
      const model = flattenCar(full);
      this.group.add(model);
      this.cars.push({ ...spec, model, armed: true, along: 0, side: 0 });
    }
  }

  clear() {
    for (const car of this.cars) {
      this.group.remove(car.model);
      // Each traffic car owns its material copies (number canvases, tyre coats): free them with the geometry.
      car.model.traverse((node) => { node.geometry?.dispose(); node.material?.dispose?.(); });
    }
    this.cars = [];
    this.road = null;
  }

  /**
   * Move the cars to `time` and judge the player against each. Returns 'crash', 'nearMiss' or null
   * (a crash wins if both happen in one step).
   */
  update(time, state) {
    if (!this.road) return null;
    let outcome = null;
    for (const car of this.cars) {
      const { s, travel } = trafficPose(this.road, this.route, car, time);
      this.road.frameAt(s, frame);
      const side = Math.min(LANE, frame.halfWidth * 0.45) * -travel; // keep to the left of its own direction
      const x = frame.x + frame.rx * side;
      const z = frame.z + frame.rz * side;
      const far = Math.hypot(state.position.x - x, state.position.z - z) > DRAW_DISTANCE;
      car.model.visible = !far;
      if (far) {
        car.armed = true;
        continue;
      }
      const y = frame.y + frame.ry * side;
      car.model.position.set(x, y, z);
      up.set(frame.nx, frame.ny, frame.nz);
      back.set(-frame.tx * travel, -frame.ty * travel, -frame.tz * travel);
      right.crossVectors(up, back).normalize();
      basis.makeBasis(right, up, back);
      car.model.quaternion.setFromRotationMatrix(basis);

      // Player in this car's frame: forward is -back.
      const dx = state.position.x - x;
      const dz = state.position.z - z;
      const along = -(dx * back.x + dz * back.z);
      const across = dx * right.x + dz * right.z;
      // Different deck (viaduct above or below): no contact.
      if (Math.hypot(dx, dz) > 20 || Math.abs(state.position.y - y) > 2.2) {
        car.armed = true;
        continue;
      }
      const verdict = judgePass(along, across, state.speed);
      if (verdict === 'crash') {
        if (car.armed) {
          outcome = 'crash';
          this.lastHit = { x, y, z };
        }
        car.armed = false;
      } else if (verdict === 'nearMiss' && car.armed && outcome !== 'crash') {
        car.armed = false;
        outcome = 'nearMiss';
      }
    }
    return outcome;
  }
}
