# Slop-Drift

[![Live Demo](https://img.shields.io/badge/Demo-Play%20Online-success?style=for-the-badge&logo=vercel)](https://slop-drift.vercel.app/)

A browser mountain drift-racing game. Everything is generated at load time from a seed: a 2.5 km mountain with eroded ridges and a snow cap, a 5.7 km road loop with four hairpins, a 3 km spur that spirals to the summit, the car, the scenery and the audio. There are no model or sound files; the only media are the two homepage map previews.

## Run

```bash
npm install
```

```bash
npm run dev
```

Then open the URL Vite prints. `npm run build` produces a static bundle in `dist/`.

The page also carries an import map for Three.js, so the repository root can be served by any static file server without a build step.

## Visual editor

`npm run dev` then open `http://localhost:5173/?editor=1` (or run `npm run dev:editor`, or press `F10` while developing) to open **Slop Drift Studio**, the dev-only visual editor. It edits the real scene, collision, environment, vehicle tuning and Test Drive camera, and saves semantic patches under `content/editor-patches/maps/`. It is not included in production or CrazyGames builds.

See [`docs/EDITOR.md`](docs/EDITOR.md) for the user guide and [`docs/EDITOR_ARCHITECTURE.md`](docs/EDITOR_ARCHITECTURE.md) for the module and data-flow reference.

## Modes

| Mode | Route |
| --- | --- |
| Mountain Loop | One timed lap of the loop |
| Ridge Circuit | Two laps |
| Summit Climb | Hill climb from the pass up the spur to the summit plaza |
| Touge Descent | The spur driven downhill |
| Drift Session | 120 seconds of score attack on the loop |
| Free Roam | No clock; drive anywhere, including off the road |

Laps only count when every checkpoint is passed in order. Best times, splits and drift scores are stored in the browser.

## Maps

Seven maps ship with the game. Mussoorie is open from the start; the others open as your driver level rises (`MAP_UNLOCKS` in `src/meta/catalog.js`). Joining a friend's party opens its map for that session. Switching maps saves the choice and reloads into the new world.

| Map | Opens at | Events | What is there |
| --- | --- | --- | --- |
| Mussoorie | Level 1 | 8 | The town loop past Library Chowk, Mall Road, Gun Hill and Landour, plus the Nag Tibba switchbacks. |
| Alpine Peak | Level 2 | 6 | The original procedural mountain with its snow cap and lakeside loop. |
| Fujimi Rally | Level 3 | 4 | A bayside drift and rally course under Mount Fuji, with glowing clipping zones. |
| Tokyo: After Hours | Level 4 | 11 | Neon streets, bay tunnels, an expressway and a parkade, plus night jobs in free roam (photography, deliveries, tandems, gymkhana) tracked in a passport. |
| Monsoon Run | Level 6 | 4 | A rainforest rally with a rope bridge and the Flood Cut jump. |
| Hollow Creek | Level 8 | 6 | A fog-bound night town with dispatch missions over the garage radio, encounters and a photo mode. |
| APEX Grand Prix | Level 10 | 6 | An international motorsport park: forest, ridge and stadium layouts with pit lane and flags. |

The previews in `src/assets/maps/previews/` are captured from the live worlds, not painted art.

### On every road

- **Rivals.** Three named drivers per region (rookie, challenger, boss), raced in order from the Events tab. Each one's car is a generated pace ghost (`src/ghost/paceGhost.js`) that is always a little quicker than your own best and speeds up when you lead.
- **Traffic.** Oncoming cars and cars to overtake on every event except drift sessions (`src/game/Traffic.js`), the same on every attempt. A close pass at speed is a near miss; it can be turned off in Settings.
- **Clipping zones.** Glowing posts on the tightest corners of the mountain roads pay a bonus for drifting through.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Throttle / brake and reverse | `W` / `S` or arrows | Right / left trigger |
| Steer | `A` / `D` or arrows | Left stick |
| Handbrake | `Space` | A |
| Nitro | `Shift` | B |
| Camera | `C` | Y |
| Look back / free look | `B` / `Left Alt` to capture or release the mouse, or hold right-drag | R3 / right stick |
| Reset to the road | `R` | X |
| Shift down / up (manual) | `Q` / `E` | Bumpers |
| Automatic or manual gearbox | `T` | View |
| Headlights | `H` | D-pad up |
| Pause | `P` or `Esc` | Start |
| Mute, fullscreen, debug panel | `M`, `F`, `F1` | |

Touch controls appear on touch devices.

## Progression

- **Driver level.** XP for distance, banked drifts, checkpoints, finishes, personal bests, medals, achievements, contracts, rivals and the daily challenge. Levels come up mid-run, so free roam counts too. Levels open maps, cars and garage upgrade stages.
- **Medals.** Bronze, silver, gold and author targets on every event (`MEDAL_TARGETS` in `src/meta/catalog.js`; Mussoorie's `MUSSOORIE_MEDAL_TARGETS` are measured against the same scripted driver so both maps are equally hard). Records, ghosts, medals, leaderboards and rooms are per map, keyed by track key (`src/meta/trackKey.js`). Each event card shows your medal and the next target.
- **Daily challenge and contracts.** One seeded rule per UTC day (for example a time on the Touge Descent with no resets) whose payout grows with the streak up to day 7, plus two small daily contracts.
- **Credits, cars and upgrades.** Chai Credits from driving buy staged engine, tyre, nitrous and chassis upgrades, or open a car before its level. Each car has five mastery stars.
- **Achievements and unlocks.** 47 achievements in five groups; paints, rims, neon, tyre smoke and a custom door number unlock by level, medal count or achievement.
- **Ghosts.** Your best run on each event is saved and replayed as a translucent car; you can also race any leaderboard entry's ghost.

The profile lives in `localStorage` (`src/meta/Career.js`) and, on CrazyGames, also in the platform's cloud save; when the two copies differ they are merged so nothing earned on either is lost (`src/platform/progressStorage.js`).

## Multiplayer and leaderboards

Players in the same event see each other's cars live, with name tags, and leaderboards are global, once the free Cloudflare backend in `server/` is deployed and the site is built with `VITE_API_HOST` pointing at it. Setup takes about ten minutes; the steps are in [server/README.md](server/README.md).

Without a backend the game still works: separate tabs of the same browser see each other (handy for testing), and leaderboards show this browser's runs, labelled as local.

**Why Cloudflare.** Workers + Durable Objects + D1 on the free plan: WebSocket messages to other players are free (only incoming messages count, 20 per billed request), projects never pause, and going over the limit fails rather than charging. Supabase's free realtime caps a whole project at 100 messages a second, which one 8-player room would exceed. The free limit of 100,000 requests a day is roughly 90 player-hours of driving per day; cars send about 6 updates a second while moving and 1 when parked, and other clients interpolate between them.

**Cheating.** Score submissions are checked on the server (signed player token, plausible time or score, a ghost whose length matches the time, one submission per 10 s, best per player only). That stops casual forgery, not a determined cheater: the game runs in the browser, so the server cannot re-simulate a run.

## How it is built

```
src/
  main.js              entry point
  config.js            modes, settings, surface table, persisted records
  core/                Game (state machine and frame loop), shared math, data contracts
  world/               mountain shape, road layout, terrain grid, world queries (no rendering; runs in Node)
  vehicle/             rigid-body raycast vehicle, drivetrain, tyre curve, drift scoring
  game/                RaceSession (laps, checkpoints, splits), MetaLayer (career, ghosts, online)
  meta/                career: XP, levels, medals, achievements, daily challenge, unlocks
  ghost/               ghost recording, encoding and playback
  net/                 multiplayer client, leaderboard client (Cloudflare or local fallback)
  render/              terrain, roads, scenery, sky, car, camera, effects
  ui/  input/  audio/  HUD and menus, keyboard/gamepad/touch, synthesized sound
tests/                 headless tests (npm test) and browser test pages
server/                Cloudflare Worker: rooms, presence, leaderboards, ghost storage
```

**World.** The mountain is an analytic star-shaped cone, so every (bearing, altitude) pair maps to one point. Roads are described as legs in that space and laid on the matching contour, which is why they hug the slope; hairpins join legs, and each leg climbs at an even grade. The terrain is then baked into a 1281 x 1281 height grid (2 m cells), eroded with a droplet simulation, and cut and filled around the roads with rock-cut and embankment slopes. Rendering and physics read the same grid, and on the road the physics uses the analytic road surface, so the ride is smooth.

**Vehicle.** A 6-DOF rigid body with four suspension rays, written from scratch. Suspension force, friction-circle handling and the velocity-cancelling friction solver follow the raycast-vehicle approach used by Bullet, Rapier and cannon-es; lateral grip above walking pace comes from a peaked slip-angle curve, which is what lets the car drift and recover. A locked rear axle (handbrake) slides at kinetic friction. Handling assist meters driven-wheel torque and helps preserve cornering grip under braking. Drift assist adds countersteer and yaw damping during a slide. Both can be changed independently in Settings.

**References.** Bullet `btRaycastVehicle`, Rapier `ray_cast_vehicle_controller`, cannon-es `RaycastVehicle`, pmndrs/racing-game, spacejack/carphysics2d, Dechode/Godot-Simple-Vehicle, and Sebastian Lague's Hydraulic-Erosion informed the physics and erosion. No code was copied from them.

## Tests

```bash
npm test
```

Runs the world generation checks (road grades, corner radii, surface continuity, guardrails), the vehicle physics suite (acceleration, braking, hill hold, drift and recovery, landings, barrier hits, and drives on the generated roads), the race-session rules and the HUD logic.

Browser test pages, with the dev server running: `tests/ui-harness.html` (HUD with fake data), `tests/view-terrain.html`, `tests/view-road.html` and `tests/view-scenery.html` (fly camera over each part of the world).

`tests/autopilot.js` drives the real game from the browser console: it attaches a centreline-following driver, steps the game loop at a fixed 60 Hz without rendering (so a full lap takes about a second and works in a background tab), and renders still frames from any point on the roads:

```js
const t = await import('/tests/autopilot.js');
await t.ready();
t.attach();
t.start('sprint');
t.step(60 * 30);
```

## Tuning

- `src/world/worldConfig.js` — seed, mountain size and shape, erosion, road widths and grades, and the leg lists that define the loop and the spur.
- `src/vehicle/tuning.js` — mass, suspension, tyres, engine, brakes, steering, and drift-assist tuning.
- `src/config.js` — modes, quality presets, nitro, checkpoint spacing.
