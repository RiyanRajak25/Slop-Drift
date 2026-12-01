# Review Fix Plan — SLOP_DRIFT_FULL_REVIEW_REPORT.md

Source: `../SLOP_DRIFT_FULL_REVIEW_REPORT.md` (baseline `db5e241`). Every finding was re-checked against the
code on 2026-11-30 before it went into a phase. Each phase ended with `npm test` (all suites pass) and, at the end,
`vite build` plus a browser check of all 7 maps (no console errors, all shader programs valid).

Status key: **DONE** fixed in this pass · **WAS-FIXED** already fixed before this pass · **WRONG** the report's
claim does not match the code · **DESIGN** works as designed, your call · **ART** needs Blender/asset/video work ·
**NEXT** not done yet, see Phase 6.

---

## Phase 1 — Ship-stoppers (P0)

| ID | Finding | Status | Fix |
|---|---|---|---|
| 4.3-a | Garage "CHOOSE MAP" no-op (duplicate `goto-map`) | DONE | Merged the cases in `ui/Hud.js`; checked in the browser |
| 4.3-g1 | `M` on title opened Map instead of mute | DONE | Removed the title KeyM hijack |
| 4.3-h | Name dialog never returned focus | DONE | `closeDialog()` restores `dialogReturnFocus` |
| 4.3-c | Space handbrake swallowed by a focused button | DONE | `Input.js` blurs the button while driving; browser-verified |
| 4.1-a | driftAssist countersteer snap-flip | DONE | `Vehicle.js`: steering against the slide targets 0° slip |
| 4.1-b | Nitro upgrades gave no thrust; Stage 1 label | DONE | `nitroForceMult` wired from `effectiveNitroStats`; label "+15% tank · +8% power" |
| 4.1-c1 | Rolling backwards tripped the rev limiter | DONE | `Drivetrain.wheelRpm` signed against the gear |
| 4.1-d | Shift lost at >120 Hz / during a shift; R→1 at speed | DONE | Shift edge latched until the gearbox takes it; R→1 below 3 m/s |
| 4.2-a | Flip double multiplier, A/D wiggle farm, grass donuts | DONE | One +0.5x per flip; transition needs a 0.8 s held slide; no drift starts on grip < 0.6; tests added |
| 4.5-1 | Midgame ad on the Menu button | DONE | `hud.onMenu` goes straight to the menu |
| 4.5-2 | Name rule mismatch (`_` names → 400, Unicode blocked) | DONE | One `NAME_PATTERN` (nameFilter.js) shared by Career and Hud, matching the server; CG names lose leading `_ - .` |
| 4.5-3 | HUD said "online" when disconnected | DONE | Fallback is `'offline'` |
| 4.5-4b | Rolled playerId never reached the leaderboard | DONE | Profile id is part of the sync key, re-synced on claim |
| 4.5-5 | `skipNextAd` stayed armed; ad errors started a cooldown | DONE | Suppression consumed per break; cooldown only after a played ad |
| 5-aa | Fujimi ground plane buried Tokyo Bay | DONE | Ground stops at the quay; bay visible (browser-verified) |
| 5-ac | Tokyo `'box'` typo hid 4 signs | DONE | Tint argument added; 0 empty meshes in the browser |
| 5-ag | Hollow cave glowed cyan | DONE | `setCaveDimming` darkens fog colour with the cave |
| 5-c/5-d | gt3r / tokyo headlights anchored wrongly | DONE | `lens` dropped from `GT_Body` and `Tokyo_Fog_Lens` |
| 4.2-c2 | `ApexMeeting` crashed on `roads.setWet()` | DONE | `ApexCircuitSurface.setWet()` (darker, glossier tarmac) |
| 5-ad | Tokyo trees/pads on Road 6 | WAS-FIXED | — |

## Phase 2 — Gameplay, input, audio, save

| ID | Finding | Status | Fix |
|---|---|---|---|
| 4.1-e | Body/terrain strikes gave no damage or crash | DONE | Body contacts > 3 m/s report `frameImpact` + contact point |
| 4.1-f | AWD handbrake wasted drive | DONE | Locked rears excluded; AWD sends drive forward |
| 4.1-g1/g2 | Deck / Washout checks used each car's CoM | DONE | Normalised to a 0.45 m reference |
| 4.1-g3 | Bridge stuck broken | WAS-FIXED (R/restart) | Lap rollover re-arm left as is |
| 4.2-b | Traffic: Parkade, 2D hits, no damage | DONE | Parkade modes excluded, 2.2 m height check, push-out + dent; clones freed; thar AO kept |
| 4.2-b | Traffic follower spacing / bend braking | DONE (Phase 6) | Deterministic lane speed profiles that slow for bends, 28 m minimum gap |
| 4.2-c3 | Silent APEX gate drop | DONE | Toast "Missed a checkpoint off track"; "taints future laps" was WRONG |
| 4.2-d1/d2 | Rival PB targets, catch-up surge | DESIGN + DONE | Surge stops once you lead by 2.5 s; PB term kept (documented design) |
| 4.2-d3 | Pace ghost ignored grade | DONE | Grade feeds accel/brake |
| 4.2-e1 | Tokyo Bay no reset | WRONG fix | Raising `waterLevel` would flood the tunnels and B1/B2; bounds respawn now also covers road ends |
| 4.2-e2..e5 | Stamp copy, Ramen 0 CR, tandem speed, end-of-road exit | DONE | Copy fixed; delivery pays 80–200 CR / 60–150 XP; pace car brakes for bends; `beyondEnd` respawn |
| 4.2-f | Hollow restart lost mission; factory zone | DONE | Mission survives restart; radius 34 → 18 (report cited the wrong file) |
| 4.3-b | Map rows under the launch bar | WRONG | Not reproducible: every row is clickable at 800×600 |
| 4.3-d | Touch: no arrow slide; DRIFT kills gas | DONE | Thumb can slide between arrows; DRIFT holds 75% throttle |
| 4.3-e1 | First race sprint + Drift School | DESIGN | You chose sprint-first in Phase 3; the snap-flip that made it harmful is fixed |
| 4.3-e2 | Touch hint said "Arrows" in slider mode | DONE | Hints follow `touchSteer` |
| 4.3-f | Portrait wall blocked controls | DONE | Now a small dismissible pill |
| 4.3-g2 | Mute not saved / no toast / no legend | DONE | `settings.muted` persisted, toast, legend entry (browser-verified) |
| 4.3-i | `.tokyo-night` over telemetry on narrow screens | DONE | ≤720 px rule; banner/events-grid items WRONG |
| 4.3-j | Fake `author-hunt` L12 gate | DONE | Removed (Author medals stay open from L1) |
| 4.3-k | all-gold 3 vs 10 events | DESIGN | — |
| 4.3-l | Virtual HID pad first; boxy right stick | DONE | Prefer `standard` mapping; radial deadzone. `lookBack` on R3 kept |
| 4.3-m | Share: Safari activation, clipped names | DONE | Placeholder `canShare` first; `fitFont` on subline/footer. Download result can't be detected (left) |
| 4.4-a | Race 1 on the 60 Hz fallback | DONE | Sample bytes prefetched at boot, decoded on first gesture |
| 4.4-b | Silent after ad/interruption | DONE | `resume()` unlocks audio |
| 4.4-c | Synth buzz into intake | DONE | Intake taps after the low-pass |
| 4.4-d | Ambience ignored `silence()` | DONE | Hollow/Tokyo/APEX sounds register silence hooks |
| 4.4-d2 | One volume slider | DONE (Phase 6) | Engine / Tyres / Ambience sliders |
| 4.5-6 | Cloud save on slow SDK; scalar merge | DONE | Device flush + merged load even mid-race; streak/speed traps merged. Credits still from the higher-XP copy (code comment) |
| 4.5-7 | 2x reward skipped mastery and toasts | DONE | Mastery applied, events flushed |
| 4.5-8b | Old name stuck on boards | DONE | Server renames rows only when the stored name changed |
| 4.5-9 | adblock HUD; `gameplayStart` in countdown | DONE | Refresh on detection; `gameplayStart` at GO. Trial/invite items WRONG/benign |

## Phase 3 — Graphics polish

| ID | Finding | Status |
|---|---|---|
| 5-e thar CHMSL · 5-g traffic AO · 5-h paint moiré (fwidth filtering) · 5-k left rims · 5-l additive flames/nitro · 5-m skid lift · 5-n gt3r/thar exhaust tips (estimated, GLB has no exhaust node) · 5-o/5-p dents skip glass/lamps + normals · 5-q contact shadow · 5-s tokyo stage kit · 5-u raijin street cockpit + GT cage under the roof · 5-v bonnet camera per car (browser-verified gt/thar/hatch) · 5-x Tokyo tunnel/Parkade ceiling clamp · 5-ab Fujimi tower awaited · 5-ak APEX paddock paint on the apron · 5-al Monsoon rigid props out of the cloth batch · 5-f thar wheel spin axis | DONE |
| 5-i GT_Body 12% skin · 5-t hatch StageCabin "duplicate" (only one is ever visible) | WRONG |
| 5-j skin swap shows old skin until the new one decodes | DESIGN (no flash to solid colour) |
| 5-y obstacle ray for other maps · 5-ai Hollow s=4092 clearance · 5-w lookBack in headrest | DONE (Phase 6) |
| 5-a live bloom | DONE (Phase 6) |
| 5-b showcase lighting (rim light, beam cones, wet puddles) | LEFT (see Phase 6) |
| Boxy grandstands, dated trees, animal paths, slope seating | ART |

## Phase 4 — Performance quick wins

DONE: lazy RoadView textures (Monsoon builds none) · no duplicate sun-shade bake · no duplicate time-of-day /
horizon read-back (also skipped on every settings apply) · per-LOD chunk cull bounds · garage swap compiles only
the new car · per-frame allocations in HollowCave, Fujimi, Tokyo, CarDamage (expired debris removed), RemotePlayers
(tag text cached, double opacity halving fixed), jungle animals, tapirs, Hollow eyes/bats/lightning · empty
particle/spark/skid draws skipped · daytime headlight spots out of the light loop · 4096 Ultra shadows at 30 Hz ·
far terrain triplanar taps skipped · skin cache capped at 6 GPU textures · APEX sign atlas POT · stale in-repo zip
deleted · CrazyGames zip drops og/icons/manifest/sitemap/robots/privacy/terms (links stripped from its HTML).

DONE in Phase 6: Cockpit `updateMatrixWorld`. ApexKit shadow batches: WRONG (already 128 m tiles).
WRONG: Devanagari fonts (unicode-range subsets, load only for Hindi glyphs).

## Phase 5 — Structural performance

| Item | Status |
|---|---|
| Erosion yields every 4,000 droplets (main boot freeze on Alpine/Mussoorie) | DONE |
| Road-bed carve yields every 400 segments (World maps); stays synchronous for Jungle/Hollow | DONE |
| Scenery placement (~330-410 ms) yields between rows; Game awaits `scenery.ready` | DONE |
| TerrainView bakes (70-200 ms) spread over frames; Game awaits `terrain.ready` | DONE |
| TokyoCity build (~600 ms) split into 5 tasks | DONE |
| Hollow town build (166 ms, one closure-heavy constructor) | LEFT (small; splitting it is riskier than the stall) |
| SpeedBlur skipped while dynamic resolution is below 1.0 | DONE |
| Sky drawn last for early-Z | DONE: the Atmosphere dome draws after opaques with depth test on (render compared old vs new: identical). Moon/stars are transparent so still draw over it; Tokyo and Hollow hide this dome |
| Effects uploads | DONE: skid marks upload only the quads written that frame (was ~190 KB per new quad); particles upload only the live slot span |
| Hollow cave torch lights by quality | DONE: 8 / 4 / 2 on High+ / Medium / Low, set on quality change only |
| Underglow by quality | WAS-FIXED: presets already allow 6 / 2 / 0 glowing cars and the shader loop exits at the live count |
| MSAA chosen before the GPU probe | DONE: GPU probed on a throwaway WebGL2 context first |
| ApexKit "1600 m" shadows | WRONG: batches are 128 m tiles, so the shadow pass already frustum-culls far tiles |
| Cockpit `updateMatrixWorld` every frame | LEFT: the cockpit transform is driven from outside each frame; a guard would need a transform compare for little gain |

## Phase 6 — Large features (one at a time, each needs your go-ahead)

**In-place map switch — DONE (2026-11-30).** `Game.switchMap()` tears the map down (each system's dispose, then
every scene root swept for geometry/material/texture) and rebuilds it through the same `loadWorld` →
`buildMapViews` → `finishMap` path the first load uses. Renderer, compiled shaders, decoded audio, CrazyGames ad
session, network connection, career layer and party race all survive; MetaLayer and PartyRace are re-pointed with
`setMap`. A party on another map now switches in place and stays in the party (test added). A CrazyGames invite
to another map rebuilds the world before the views (no reload). If a switch throws, it falls back to the old
reload. Checked in the browser: all 7 maps switched to and driven; Mussoorie ↔ Tokyo round trips return to the same
geometry/texture/program counts (no GPU leak); a switch mid-race returns to the menu cleanly. New telemetry events
`map_switch` / `map_switch_failed` need a Worker redeploy.

**Live bloom — DONE (2026-11-30).** `src/render/LiveBloom.js`, on when the preset has `bloom: true` (High/Ultra),
loaded on first use. The scene still renders straight to the screen (MSAA, tone mapping and every material
unchanged); the frame is copied, UnrealBloom's threshold + blur runs at quarter resolution, and only the glow is
added back. Gentle by day (sky does not glow), stronger at night (lights, neon, tail lights). Skipped while dynamic
resolution is lowering pixels. Measured on an M2 at 1536×1152: +2.4 ms per frame. Browser-checked on Tokyo (night)
and Mussoorie (day); quality toggles on/off cleanly. (An offscreen-target approach was rejected: three.js cannot
combine its screen-equivalent XR target with MSAA.)

**APEX GP weekend — DONE as opt-in (2026-11-30).** It had been removed on purpose in `2df836a` (RiyanRajak25,
"Simplify Apex to three solo loops"). You chose to bring it back as an opt-in mode: the three solo loops stay the
default, and **Events → Race weekend setup** starts `ApexMeeting` (practice/qualifying/race, cup, 0–7 AI, weather,
pits). Game hooks restored only for `apex-meeting` runs. ApexMeeting is scoped so the solo loops are unchanged
(no start-light driving, camera panel or grid outside a weekend). After a weekend APEX returns to day and dry.
The timing board shows speed, matching the solo loops. Browser-checked: the grid race with 3 AI, the full
practice → qualifying → race flow with rain and the qualifying grid order carried over, a solo loop afterwards,
and leaving APEX (all weekend UI removed). Not restored: the rubber/wet tarmac shader (`setWet` darkens and
glosses the tarmac instead), and the 6 layouts as solo events. Worth telling Riyan.

**Burnout wheelspin / air rev flare (4.1-c2) — DONE (2026-11-30).** `Vehicle.driveSpin`: drive force the driven
tyres cannot put down (after traction control, before the grip limit) spins up the driven wheels and the engine
through their inertia (`drivetrain.wheelInertia` 1.1 kg·m² per driven wheel, `engineInertia` 0.16 kg·m² through
the gearing). In the air all the drive does. Grip pulls it back once the tyres can take the drive. Revs and the
limiter follow it, but auto gear choice still follows road speed (no upshift mid-burnout). Wheel rotation uses
it instead of the old slip guess. Tests: slippery-surface launch with no assists (42.7 rad/s spin, revs flare),
in the air (revs reach the limiter), steady cruise (zero spin). In game, the hatch in the air goes 2,817 → 7,011 rpm.
On dry asphalt the cars barely break traction at launch (slip ≈ 1.0–1.2): no tyre-model change (a spinning tyre
still gives full grip, no slip-ratio curve).

**Server route check (4.5-8a) — DONE (2026-11-30).** `server/src/runCheck.js` now requires a timed run's ghost to
pass through every checkpoint and finish gate of its event, in order and every lap: within 35 m across the road
and 4 m in height, so stacked decks and Parkade floors can't be faked. Respawn jumps never collect a gate. The gate
table `server/src/routeGates.js` (30 timed events, 9.9 KB) is generated by `npm run route-gates` (server/), which
builds each map with the game's own World and RaceSession code. Tests: the real recorded sprint passes (its path
comes within 1.3 m of all 9 gates). An empty-space sprint at believable speed fails, the real course driven
backwards fails, and the real course 6 m above the road fails. The Mussoorie gates are checked against today's
roads, and every timed leaderboard has a course. Needs `wrangler deploy`. Leaderboard entries recorded before a
route changed would fail `npm run admin` audits until gates are regenerated.

**The rest of Phase 6 — DONE (2026-11-30):**
- **Token sync across devices (4.5-4a):** `src/net/identity.js` mirrors each player's server token into the
  CrazyGames cloud data module (`setTokenMirror`, set in `Game.useCloudSave`). The merged profile keeps one player
  id, so a second device reuses the token instead of re-registering and getting 409. A rejected token is forgotten
  in both places. Test added.
- **Split audio sliders (4.4-d2):** Settings now has Engine, Tyres and Ambience sliders under Volume
  (`engineVolume`/`tyreVolume`/`ambientVolume`, saved). `AudioEngine.setMix` scales the engine, tyre and ambience
  buses; Hollow/Tokyo/APEX ambience already feeds the ambience bus.
- **Instant retry:** a restart of the same event (Backspace, R on the finish screen, Retry) uses a 1 s countdown
  (`CONFIG.race.retrySeconds`); the first start keeps 3 s.
- **1-run loaner:** the car test drive already existed. Locked maps now offer **Test drive · 1 visit** on the map
  panel's travel button: a rewarded ad on CrazyGames, free on the web (same rule as the car test drive). Leaving the
  map ends it (`Career.trialMap`). New analytics event `map_test_drive` (Worker redeploy).
- **HUD-free clip mode:** a **Clip** button on the replay bar cycles normal → no interface → no interface plus a
  centred 9:16 frame for vertical video. Any tap or key brings the bar back.
- **Tokyo sign atlas:** 55 sign textures → one 4096×2048 atlas and one material; sign meshes 2,317 → 238, city
  instanced meshes 6,715 → 4,636; one street view measured 487 draw calls (the report had 897–930). Costs ~22 MB
  more GPU memory (the atlas is about half empty); signs checked in the browser.
- **Hollow material merge:** ~235 cloned lamp materials → at most 16 shared ones (the scenery uses 81 materials in
  total); the 14-piece gate → 2 meshes. Flicker, outages and blackout kept.
- **Monsoon birds:** 20 meshes and materials → one instanced mesh.
- **Hollow cave clearance (5-ai):** confirmed (rock came to 4.98 m from the centreline at s=4092, inside the 5.85 m
  guardrail); the shell is now kept at least 6.1 m out.
- **Traffic spacing and bends (4.2-b):** still clock-based and deterministic. Each lane has one speed profile that
  slows for bends (capped by curvature), and cars keep at least 28 m apart. Lanes no longer have per-car speed
  variety, and tight routes may get fewer cars. Test added.
- **Camera (5-y):** the chase camera pulls in in front of terrain and obstacles on every map, not only Tokyo.
- **Cockpit look-back (5-w):** the seat and cage are hidden while looking back from the cockpit (camera layer 5).
- **Cockpit matrices:** the full per-frame matrix walk is replaced by the two lever subtrees the hands need.

Left by choice: **5-b showcase lighting** (an always-on rim light would relight every map, and toggling lights
recompiles every shader); the **Hollow town build split** (166 ms, risky to split).

## Phase 7 — Not code (yours)

Rebrand title · delete v1 covers · cover variant B · reshoot `preview_*.mp4` (frame 0 = cover; the Fujimi bay is now
fixed) · re-encode `reel_himalayan_drift` under 50 MB · 5 missing map preview clips · decimate `thar.glb` ·
POT-resize `apex-cut-rock` / `tokyo-skyline`.

---

## Progress log

- 2026-11-30 — Phases 1–4 complete, Phase 5 partly. 66 files changed. `npm test` passes (two career assertions
  updated for intended changes), `vite build` and the CrazyGames build pass, all 7 maps load in the browser with no
  console errors. Server change (4.5-8b) needs `wrangler deploy`; no schema change.
- 2026-11-30 — Phase 5 complete (two items left by choice, two report claims wrong, see table). `npm test` and
  `vite build` pass; all 7 maps load with no console errors; skids/particles/sparks checked in a live drive.
- 2026-11-30 — Phase 6 complete (map switch, bloom, APEX weekend, wheelspin, route check, token sync, audio mix,
  retry, map loaner, clip mode, Tokyo atlas, Hollow/Monsoon batching, traffic, camera). `npm test`, `vite build` and
  the CrazyGames build pass; all touched maps load and drive in the browser with no console errors. Needs
  `wrangler deploy` (new events, route check). Only Phase 7 (non-code) remains.
