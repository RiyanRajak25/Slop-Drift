// First-session and retention helpers: `node tests/launch.test.mjs` (exit code 1 on failure).
// Next-event and next-unlock suggestions, the cloud/local progress merge, and the new-player ad delay.
import { Career } from '../src/meta/Career.js';
import { mergeProfiles, mirroredStorage, profileXp } from '../src/platform/progressStorage.js';
import { CrazyGamesPlatform } from '../src/platform/CrazyGames.js';
import { ClipZones, findApexes } from '../src/render/ClipZones.js';
import { SpeedTraps, findSpeedTraps } from '../src/render/SpeedTraps.js';
import { Group } from 'three';
import { MAPS } from '../src/world/maps.js';
import { Traffic, judgePass, spawnTraffic, trafficPose } from '../src/game/Traffic.js';

let failures = 0;
let passes = 0;
function check(name, ok, detail = '') {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail ? `  (${detail})` : ''}`);
}
const memory = (init = {}) => {
  const data = { ...init };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } };
};

// ---- next event / next unlock
const career = new Career({ storage: memory(), mapId: 'mussoorie' });
const ranked = career.rankedModes();
check('the map ranks several events', ranked.length >= 3, ranked.join(','));
const first = career.nextEvent('roam');
check('after free roam, the first ranked event is suggested', first === ranked[0], first);
const afterFirst = career.nextEvent(ranked[0]);
check('after an event, the next one in order is suggested', afterFirst === ranked[1], afterFirst);
career.profile.medals[career.trackKey(ranked[1])] = 'bronze';
check('events already medalled are skipped', career.nextEvent(ranked[0]) === ranked[2], career.nextEvent(ranked[0]));
const drift = ranked.indexOf('drift');
check('after the first drift, a short event from the top of the list is next, not the long climb', career.nextEvent('drift') === ranked[0], career.nextEvent('drift'));
for (const id of ranked) career.profile.medals[career.trackKey(id)] = 'gold';
check('with every event medalled, the following event is suggested', career.nextEvent(ranked[drift]) === ranked[(drift + 1) % ranked.length]);
const unlock = career.nextUnlock();
check('a new driver sees the closest level unlock with XP to go', unlock && unlock.level >= 2 && unlock.xpToGo > 0, JSON.stringify(unlock));
career.profile.xp = 1e9;
check('nothing left to unlock by level at max XP', career.nextUnlock() === null);

// ---- cloud + local progress
const KEY = 'slop-drift-profile-v1';
const cloud = memory({ [KEY]: JSON.stringify({ xp: 100 }) });
const local = memory({ [KEY]: JSON.stringify({ xp: 900 }) });
const store = mirroredStorage(cloud, local);
check('the copy with more progress wins', profileXp(store.getItem(KEY)) === 900);
check('and is written back to the cloud', profileXp(cloud.data[KEY]) === 900);
const fresh = memory();
const store2 = mirroredStorage(fresh, memory({ [KEY]: JSON.stringify({ xp: 42 }) }));
check('a local-only save is migrated to the cloud', profileXp(store2.getItem(KEY)) === 42 && profileXp(fresh.data[KEY]) === 42);
store.setItem(KEY, JSON.stringify({ xp: 1000 }));
check('saves go to both copies', profileXp(cloud.data[KEY]) === 1000 && profileXp(local.data[KEY]) === 1000);
const asyncCloud = { getItem: () => Promise.resolve('x'), setItem: () => {} };
check('an async cloud API falls back to local', profileXp(mirroredStorage(asyncCloud, local).getItem(KEY)) === 1000);
const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
check('a throwing store does not break saving', (() => { mirroredStorage(broken, local).setItem(KEY, JSON.stringify({ xp: 5 })); return profileXp(local.data[KEY]) === 5; })());

// ---- ads
const platform = new CrazyGamesPlatform();
let requested = 0;
platform.initialized = true;
platform.sdk = { ad: { requestAd: async (_type, cb) => { requested++; cb.adFinished(); } } };
let finished = 0;
await platform.requestMidgameAd({ onFinish: () => finished++ });
check('no mid-game ad in the first minutes of a session', requested === 0 && finished === 1);
platform.sessionStart -= platform.firstAdDelay + 1000;
await platform.requestMidgameAd({ onFinish: () => finished++ });
check('ads resume after the delay', requested === 1 && finished === 2);
await platform.requestMidgameAd({ onFinish: () => finished++ });
check('and keep the 3-minute gap', requested === 1 && finished === 3);
const sdkData = memory();
platform.sdk.data = sdkData;
check('the data module is offered as cloud storage', platform.dataStorage === sdkData);
platform.initialized = false;
check('but not before the SDK is ready', platform.dataStorage === null);

// ---- clipping zones on the mountain roads: a closed 1 km road with two hairpins (one right, one left)
const n = 1000;
const curv = new Float32Array(n).fill(0.001);
for (let i = 200; i < 220; i += 1) curv[i] = 1 / 20;
for (let i = 600; i < 610; i += 1) curv[i] = -1 / 15;
const fakeRoad = {
  count: n, spacing: 1, length: n, closed: true, curvature: curv,
  px: Float32Array.from({ length: n }, (_, i) => i), pz: new Float32Array(n), py: new Float32Array(n),
  rx: new Float32Array(n), rz: new Float32Array(n).fill(1), bank: new Float32Array(n), halfWidth: new Float32Array(n).fill(4),
};
const apexes = findApexes(fakeRoad);
check('one zone per hairpin, gentle road ignored', apexes.length === 2, apexes.map((a) => a.index).join(','));
check('zones sit inside their hairpins', apexes[0].index >= 200 && apexes[0].index < 220 && apexes[1].index >= 600 && apexes[1].index < 610);
check('posts go on the outside of each turn', apexes[0].side === -1 && apexes[1].side === 1);
const clips = new ClipZones(fakeRoad);
const at = (x) => ({ position: { x, z: 0 } });
const z0 = clips.zones[0];
check('a drift through an apex pays once', clips.check(at(z0.x), { active: true })?.bonus > 0 && clips.check(at(z0.x), { active: true }) === null);
check('driving through without drifting pays nothing', clips.check(at(clips.zones[1].x), { active: false }) === null);
clips.check(at(z0.x + 100), { active: false });
check('leaving the zone re-arms it', clips.check(at(z0.x), { active: true }) !== null);

// ---- traffic: layout, motion and near-miss judging
const openRoute = { closed: false, direction: 1, startS: 100, finishS: 2100, length: 2000 };
const trafficMaps = new Set(['mussoorie', 'alpine', 'tokyo', 'hollow']);
for (const map of Object.values(MAPS)) {
  const scene = new Group();
  const traffic = Traffic.forMap(map, scene);
  check(map.id + ' follows the road traffic map list',
    Boolean(traffic) === trafficMaps.has(map.id) && scene.children.length === Number(trafficMaps.has(map.id)));
}
const cars = spawnTraffic(openRoute, 2300, 'mussoorie:climb');
check('traffic is dense and fixed per event', cars.length === 15 && JSON.stringify(cars) === JSON.stringify(spawnTraffic(openRoute, 2300, 'mussoorie:climb')));
check('no traffic car starts on the grid', cars.every((c) => c.s0 - openRoute.startS >= 180));
const openRoad = { closed: false, length: 2300 };
const toward = cars.find((c) => c.oncoming);
const ahead = cars.find((c) => !c.oncoming);
check('both oncoming cars and cars to overtake', toward && ahead);
check('oncoming cars drive at the player, the others away', trafficPose(openRoad, openRoute, toward, 5).s < trafficPose(openRoad, openRoute, toward, 0).s
  && trafficPose(openRoad, openRoute, ahead, 5).s > trafficPose(openRoad, openRoute, ahead, 0).s);
check('each lane drives at one shared speed in range', cars.every((c) => c.speed >= 15 && c.speed <= 26) && new Set(cars.filter((c) => c.oncoming).map((c) => c.speed)).size === 1);
const late = trafficPose(openRoad, openRoute, cars[0], 1000);
check('a car that passes the start comes back from the far end', late.s >= 40 && late.s <= 2160);
check('side by side at speed with clear air is a near miss', judgePass(0, 3, 30) === 'nearMiss' && judgePass(1, -2.5, 25) === 'nearMiss');
check('too slow is not a near miss', judgePass(0, 3, 15) === null);
check('overlapping is a crash, far away is nothing', judgePass(0.5, 1, 30) === 'crash' && judgePass(0, 6, 30) === null && judgePass(8, 0.5, 30) === null);

// Bend-limited profile: deterministic, slows in a hairpin, and same-lane cars keep their headway.
{
  const n = 600; // 1 m samples, a hairpin (radius 12 m) around s 900-1000
  const curvature = Float32Array.from({ length: n * 4 }, (_, i) => (i >= 900 && i < 1000 ? 1 / 12 : 0));
  const road = { closed: false, length: n * 4, spacing: 1, curvature };
  const route = { closed: false, direction: 1, startS: 100, finishS: 2300 };
  const placed = spawnTraffic(route, road.length, 'mussoorie:climb', road);
  const again = spawnTraffic(route, road.length, 'mussoorie:climb', road);
  check('profiled traffic is deterministic', placed.length > 5 && placed.every((c, i) => trafficPose(road, route, c, 37.5).s === trafficPose(road, route, again[i], 37.5).s));
  const car = placed.find((c) => !c.oncoming);
  let bend = Infinity;
  let open = 0;
  for (let t = 0; t < 120; t += 0.5) {
    const a = trafficPose(road, route, car, t).s;
    const b = trafficPose(road, route, car, t + 0.5).s;
    const v = ((b - a + car.profile.span) % car.profile.span) / 0.5;
    if (a > 910 && a < 990) bend = Math.min(bend, v);
    else open = Math.max(open, v);
  }
  check('traffic slows in a hairpin', bend < 9 && open > car.speed - 1, `bend ${bend.toFixed(1)} open ${open.toFixed(1)}`);
  let minGap = Infinity;
  for (let t = 0; t < 400; t += 0.25) {
    for (const oncoming of [false, true]) {
      const lane = placed.filter((c) => c.oncoming === oncoming).map((c) => trafficPose(road, route, c, t).s).sort((x, y) => x - y);
      for (let i = 1; i < lane.length; i += 1) minGap = Math.min(minGap, lane[i] - lane[i - 1]);
    }
  }
  check('same-lane cars keep a minimum headway', minGap >= 25, `min gap ${minGap.toFixed(1)} m`);
}

// ---- speed traps on straight segments: placement, trigger once, and re-arm
{
  const m = 900;
  const sc = new Float32Array(m).fill(0);
  for (let i = 400; i < 460; i += 1) sc[i] = 1 / 25;
  const straightRoad = {
    count: m, spacing: 1, length: m, closed: false, curvature: sc, grade: new Float32Array(m),
    px: Float32Array.from({ length: m }, (_, i) => i), pz: new Float32Array(m), py: new Float32Array(m),
    rx: new Float32Array(m), rz: new Float32Array(m).fill(1), bank: new Float32Array(m), halfWidth: new Float32Array(m).fill(5),
  };
  const found = findSpeedTraps(straightRoad, { count: 2, gap: 200, prefix: 'test' });
  check('speed traps sit on straights, never in tight hairpins', found.length === 2 && found.every((t) => t.index < 380 || t.index > 500));
  const traps = new SpeedTraps(straightRoad, { count: 2, gap: 200, prefix: 'test' });
  const t0 = traps.traps[0];
  check('empty ClipZones does not fail on straight road', new ClipZones({ ...straightRoad, curvature: new Float32Array(m) }).mesh === null);
  check('speed trap fires once on crossing and re-arms after passing', traps.check({ position: { x: t0.x, z: 0 }, speedKmh: t0.targetKmh + 10 })?.speedKmh === t0.targetKmh + 10
    && traps.check({ position: { x: t0.x + 1, z: 0 }, speedKmh: t0.targetKmh + 10 }) === null
    && traps.check({ position: { x: t0.x + 45, z: 0 }, speedKmh: 90 }) === null
    && traps.check({ position: { x: t0.x, z: 0 }, speedKmh: 100 })?.speedKmh === 100);
}

// ---- merging two different saves keeps everything earned on either
const deviceA = JSON.stringify({ xp: 900, credits: 300, unlockedCars: ['thar'], medals: { 'mussoorie.sprint': 'silver' }, achievements: { 'first-finish': 1 }, upgrades: { hatch: { engine: 2, tires: 0 } }, mastery: { hatch: 400 }, rivals: { 'mus-bunty': 95 } });
const deviceB = JSON.stringify({ xp: 700, credits: 900, unlockedCars: ['tokyo'], medals: { 'mussoorie.sprint': 'gold', 'mussoorie.climb': 'bronze' }, achievements: { 'first-drift': 2 }, upgrades: { hatch: { engine: 1, tires: 3 } }, mastery: { hatch: 600 }, rivals: { 'mus-bunty': 99, 'mus-kavya': 60 } });
const merged = JSON.parse(mergeProfiles(deviceA, deviceB));
check('merge: higher-XP copy is the base (xp, credits)', merged.xp === 900 && merged.credits === 300);
check('merge: cars from both devices stay unlocked', merged.unlockedCars.includes('thar') && merged.unlockedCars.includes('tokyo'));
check('merge: best medal per event and medals from both', merged.medals['mussoorie.sprint'] === 'gold' && merged.medals['mussoorie.climb'] === 'bronze');
check('merge: achievements, upgrades, mastery and rival wins combine', merged.achievements['first-drift'] && merged.achievements['first-finish']
  && merged.upgrades.hatch.engine === 2 && merged.upgrades.hatch.tires === 3 && merged.mastery.hatch === 600
  && merged.rivals['mus-bunty'] === 95 && merged.rivals['mus-kavya'] === 60);
check('merge: an unreadable copy never wipes a good one', mergeProfiles('{broken', deviceA) === deviceA);
const mergedStore = mirroredStorage(memory({ [KEY]: deviceA }), memory({ [KEY]: deviceB }));
check('merge: the mirrored store returns and writes back the merged save', JSON.parse(mergedStore.getItem(KEY)).unlockedCars.length === 2);

console.log(`\n${passes} passed, ${failures} failed`);
if (failures > 0) process.exit(1);
