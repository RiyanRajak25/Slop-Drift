import * as THREE from 'three';
import {
  CONFIG, MODES, SURFACE_PROPS, detectInitialQuality, getMode, getQualityPreset, modesForWorld, neonLevel, nextAutoQuality,
  loadRecords, loadSettings, normalizeSettings, saveRecords, saveSettings,
} from '../config.js';
import { clamp } from './math.js';
import { nextFrame } from './yield.js';
import { World } from '../world/World.js';
import { getMap, loadMapData, MAPS } from '../world/maps.js';
import { applyEnvironmentOverrides } from '../content/environment.js';
import { RENDER_SCALE, createRenderScale, stepRenderScale } from './renderScale.js';
import { mirroredStorage } from '../platform/progressStorage.js';
import { endRun, startRun, track } from '../net/telemetry.js';
import { challengeUrl, challengeParams, compareChallenge, storeChallenge, storedChallenge, takeChallenge } from '../game/challenge.js';
import { DriftLesson, LESSON_STEPS } from '../game/driftLesson.js';
import { GhostPlayer } from '../ghost/GhostPlayer.js';
import { lapWindow, planShots, shotAt, shotCamera } from '../game/replayDirector.js';
import { setTokenMirror, storage } from '../net/identity.js';
import { Vehicle } from '../vehicle/Vehicle.js';
import { DriftScorer } from '../vehicle/DriftScorer.js';
import { RaceSession } from '../game/RaceSession.js';
import { AudioEngine } from '../audio/AudioEngine.js';
import { Input } from '../input/Input.js';
import { Hud, formatDelta, formatTime } from '../ui/Hud.js';
import { TerrainView } from '../render/TerrainView.js';
import { WASHOUT, inWashout } from '../world/jungleStage.js';
import { BRIDGE } from '../world/Jungle.js';
import { RoadView } from '../render/RoadView.js';
import { Scenery } from '../render/Scenery.js';
import { ClipZones } from '../render/ClipZones.js';
import { SpeedTraps } from '../render/SpeedTraps.js';
import { Atmosphere } from '../render/Atmosphere.js';
import { CarVisual } from '../render/CarVisual.js';
import { CameraRig } from '../render/CameraRig.js';
import { Effects } from '../render/Effects.js';
import { SpeedBlur } from '../render/SpeedBlur.js';
import { CarDamage } from '../render/CarDamage.js';
import { Career } from '../meta/Career.js';
import { MetaLayer } from '../game/MetaLayer.js';
import { NetClient } from '../net/NetClient.js';
import { Leaderboard } from '../net/Leaderboard.js';
import { RemotePlayers } from '../render/RemotePlayers.js';
import { patchUnderglowTree, underglowFrame } from '../render/underglowLight.js';
import { loadCarModels, hasCarModel, trimCarModels } from '../render/ModelCar.js';
import { getCar } from '../vehicle/cars.js';
import { applyCarUpgrades, effectiveNitroStats, hasCarNitro } from '../vehicle/upgradeTuning.js';
import { PartyRace } from '../game/PartyRace.js';
import { Traffic, NEAR_MISS_BONUS } from '../game/Traffic.js';
import { CrazyGamesPlatform } from '../platform/CrazyGames.js';

// Parks the car (menu, countdown). Handbrake only: holding the brake pedal at a standstill would
// select reverse, and the race would then start in R.
const HOLD = Object.freeze({ throttle: 0, brake: 0, steer: 0, handbrake: true, boost: false, shift: 0 });

/**
 * Owns the frame loop and the game state machine:
 *   loading -> menu -> countdown -> running <-> paused -> finished -> menu
 * Everything else (world, vehicle, session, views, HUD, audio) is a collaborator it wires together.
 */
/** Forward gears as numbers for comparing shifts ('N' and 'R' rank lowest). */
function gearRank(gear) {
  const n = Number(gear);
  return Number.isFinite(n) ? n : 0;
}

const HOLLOW_TOD_KEY = 'slop-drift-hollow-tod';
function readHollowTodOverride() {
  try { return globalThis.localStorage?.getItem(HOLLOW_TOD_KEY) || null; } catch { return null; }
}
function writeHollowTodOverride(tod) {
  try {
    if (tod) globalThis.localStorage?.setItem(HOLLOW_TOD_KEY, tod);
    else globalThis.localStorage?.removeItem(HOLLOW_TOD_KEY);
  } catch { /* ignore storage errors */ }
}

export class Game {
  constructor(root) {
    this.root = root;
    this.settings = loadSettings();
    // A "beat this run" link picks its map before the world loads (src/game/challenge.js).
    this.linkedChallenge = takeChallenge();
    if (this.linkedChallenge && this.linkedChallenge.map !== this.settings.map) {
      this.settings = { ...this.settings, map: this.linkedChallenge.map };
      saveSettings(this.settings);
    }
    if (this.settings.map === 'hollow') {
      const override = readHollowTodOverride();
      this.settings = { ...this.settings, timeOfDay: override || 'night' };
    }
    this.records = loadRecords(this.settings.map); // this map's records, keyed by mode id
    this.platform = new CrazyGamesPlatform();
    // Ad-block detection lands late; hide the rewarded buttons it disables as soon as it does.
    this.platform.onAdblock = () => this.meta?.refreshProfile?.();
    this.state = 'loading';
    this.mode = MODES[0];
    this.session = null;
    this.nitro = CONFIG.nitro.capacity;
    this.countdown = 0;
    this.countdownShown = '';
    this.goTimer = 0;
    this.stuckTimer = 0;
    this.headlightsWanted = 0; // 0 off, 1 low beam, 2 high beam (H)
    this.debugVisible = false;
    this.garageOrbit = { yaw: 0, pitch: 0.08, dragging: false };
    this.lastTime = 0;
    this.fps = 60;
    this.pose = { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } };
    this.location = {};
    this.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false, shift: 0 };
    this.audioFlags = { drifting: false, boosting: false, paused: false };
    this.hudFrame = {
      speedKmh: 0, gear: 'N', rpm: 0, rpmMax: 7200, throttle: 0, brake: 0, boost: 100, boosting: false,
      surface: 'asphalt', position: { x: 0, z: 0 }, heading: 0, altitude: 0, grade: 0,
      drift: null, session: null, ghostDelta: null, camera: 'CHASE', debug: '',
    };
    this.onFrame = this.onFrame.bind(this);
    this.onResize = this.onResize.bind(this);
    this._cloudAttached = false;
    this.disposed = false;
    this.courseClips = [];
    this.courseTraps = [];
    // Frames stop in a background tab or iframe focus loss in solo runs; never auto-pause an active shared party race.
    this.onVisibility = () => {
      if (!document.hidden || this.partyRace?.runActive) return;
      this.pause();
    };
    this.onWindowBlur = () => {
      if (this.partyRace?.runActive) return;
      this.pause();
    };
  }

  // ---------------------------------------------------------------- startup

  async init() {
    this.platform.loadingStart();
    const platformReady = this.platform.init().catch(() => {});
    this.createRenderer();
    this.career = new Career();
    this.hud = new Hud(this.root, { settings: this.settings, modes: MODES, records: this.records });
    this.hud.setStageMode?.('3d');
    this.hud.showLoading(0, 'Starting up');
    this.input = new Input({ root: this.root, touchRoot: this.hud.touchRoot });
    this.input.onMouseLookUnavailable = () => this.hud.toast('Mouse capture unavailable. Hold the right mouse button to look around.', 'info');
    this.audio = new AudioEngine({ volume: this.settings.volume });
    this.platform.addMuteListener((muted) => this.audio.setPlatformMuted(muted));
    this.bindHud();
    this.bindAudioUnlock();
    await nextFrame();

    // Seconds spent in each loading stage, shown in the debug panel.
    this.loadTimings = [];
    let stageLabel = 'Starting up';
    let stageStart = performance.now();
    const mark = (label) => {
      const now = performance.now();
      if (label !== stageLabel) {
        this.loadTimings.push([stageLabel, Math.round(now - stageStart)]);
        stageLabel = label;
        stageStart = now;
      }
    };

    // Pick starting Auto quality from hardware capabilities; refined further once WebGL initializes & samples FPS.
    this.autoQuality = detectInitialQuality(null);
    this.autoSample = { time: 0, frames: 0 };
    this.renderScale = createRenderScale();
    this.contextLost = false;
    const progress = (fraction, label) => {
      mark(label);
      this.hud.showLoading(fraction, label);
    };
    await this.loadWorld(this.settings.map, progress);
    // The SDK has had the whole world build to start; give it a little longer, and also attach whenever init settles later.
    await Promise.race([platformReady, new Promise((resolve) => setTimeout(resolve, 2500))]);
    this.useCloudSave();
    this.usePlatformName();
    platformReady.then(() => {
      if (!this._cloudAttached && !this.disposed) this.useCloudSave();
      this.usePlatformName();
    });
    // CrazyGames delivers challenge links as invite params, which exist only once its SDK is up.
    const invited = takeChallenge(this.platform);
    if (invited && invited.map !== this.map.id && MAPS[invited.map]) {
      // Only the world is built so far: build the invited map's world instead (no page reload).
      this.settings = { ...this.settings, map: invited.map };
      saveSettings(this.settings);
      this.records = loadRecords(invited.map);
      this.hud.setRecords(this.records);
      await this.loadWorld(invited.map, progress);
    }
    this.linkedChallenge = invited || this.linkedChallenge;
    if (this.linkedChallenge) {
      this.career.grantMapAccess(this.linkedChallenge.map); // like a party link: a friend's challenge opens their map
      track('challenge_open', { map: this.linkedChallenge.map, mode: this.linkedChallenge.mode, named: Boolean(this.linkedChallenge.by) });
    }
    this.challenge = this.playableChallenge();
    this.lesson = new DriftLesson(storage(), { experienced: (this.career.profile.stats?.finishes || 0) >= 3 });

    await this.buildMapViews(progress);
    mark('Ready');
    let gpu = '';
    try {
      const gl = this.renderer.getContext();
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).slice(0, 120);
    } catch { /* telemetry only */ }
    track('boot', { map: this.map.id, quality: this.autoQuality, gpu, stages: this.loadTimings });
    await this.finishMap();
    this.enterMenu();
    this.onResize();
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    window.visualViewport?.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.hud.showLoading(1, 'Ready');
    await nextFrame();
    this.platform.loadingStop();
    const partyBooted = this.partyRace?.boot();
    if ((this.settings.startGate || this.linkedChallenge) && !partyBooted) {
      this.hud.setTitleIntent?.(this.titleIntent());
      // Show the game, not a painting: the world behind the title, except on Low quality where every frame counts.
      const quality = this.settings.quality === 'Auto' ? this.autoQuality : this.settings.quality;
      this.hud.showTitleReady({ live: quality !== 'Low' });
    } else {
      this.hud.hideLoading();
    }
    this.prewarmShaders();
    this.lastTime = performance.now();
    this.frameHandle = requestAnimationFrame(this.onFrame);
    return this;
  }

  // ---------------------------------------------------------------- the map (rebuilt in place on a switch)

  /** Survey data and terrain/roads for `mapId` (falls back to Alpine if the map data will not load). */
  async loadWorld(mapId, progress) {
    this.map = getMap(mapId);
    let mapData = null;
    if (this.map.assets) {
      progress(0.01, 'Reading the survey');
      try {
        mapData = await loadMapData(this.map);
      } catch (error) {
        console.error(`Could not load the ${this.map.label} map, falling back to ${MAPS.alpine.label}`, error);
        this.map = MAPS.alpine;
        this.records = loadRecords(this.map.id);
        this.hud.setRecords(this.records);
      }
    }
    // Approved editor patches are content: bake them into the map before World.build() so collision,
    // landmarks and spawning start from the edited world on every load and every in-place map switch.
    if (import.meta.env.DEV) {
      try {
        const { applyDevPatches } = await import('../editor/persistence/devPatches.js');
        this.contentPatch = await applyDevPatches(this.map.id, mapData);
      } catch (error) {
        console.warn('[Slop Drift Studio] Could not read the editor patch', error);
        this.contentPatch = null;
      }
    } else {
      const { applyPatchToMap, bundledPatchFor } = await import('../content/patchRuntime.js');
      this.contentPatch = applyPatchToMap(this.map.id, mapData, bundledPatchFor(this.map.id));
    }
    this.world = new World(this.map.config, mapData);
    await this.world.build((fraction, label) => progress(fraction * 0.72, label));
    // Only the events this map has roads for (no Nag Tibba events on Alpine).
    this.modes = modesForWorld(this.world);
    this.hud.setModes(this.modes);
  }

  /** Everything drawn for the current world, plus the player's car. Views are built one per frame. */
  async buildMapViews(progress) {
    const activeQuality = getQualityPreset(this.settings.quality, this.autoQuality);
    const stages = [
      ['Shaping the terrain', async () => { if(this.map.id==='tokyo'||this.map.id==='fujimi') return; this.terrain = new TerrainView({ world: this.world, quality: activeQuality, pause: nextFrame }); await this.terrain.ready; this.scene.add(this.terrain.group); }],
      ['Filling the lake', async () => {
        const { WaterView } = await import('../render/WaterView.js');
        this.water = new WaterView({ world: this.world });
        this.scene.add(this.water.group);
      }],
      ['Paving the roads', async () => { const RoadRenderer=this.world.apex?(await import('../render/ApexCircuitSurface.js')).ApexCircuitSurface:RoadView; this.roads = new RoadRenderer({ world: this.world, quality: activeQuality, anisotropy: activeQuality.anisotropy ?? 8 }); this.scene.add(this.roads.group); }],
      ['Building the town', async () => {
        if (!this.map.assets?.props) return;
        const { Landmarks } = await import('../render/Landmarks.js');
        this.landmarks = new Landmarks({ world: this.world, quality: activeQuality });
        try {
          await this.landmarks.load(this.map.assets.props);
          this.scene.add(this.landmarks.group);
        } catch (error) {
          console.error('Could not load the map buildings', error);
          this.landmarks = null;
        }
      }],
      ['Building roadside scenery', async () => {
        let Forest;
        if (this.map.id === 'tokyo') ({ TokyoCity: Forest } = await import('../render/TokyoCity.js'));
        else if (this.map.id === 'fujimi') ({ FujimiScene: Forest } = await import('../render/FujimiScene.js'));
        else if (this.map.id === 'hollow') ({ HollowCreekTown: Forest } = await import('../render/HollowCreekTown.js'));
        else if (this.world.bridge) ({ JungleCanopy: Forest } = await import('../render/JungleCanopy.js'));
        else if (this.world.apex) ({ApexPark:Forest}=await import('../render/ApexPark.js'));
        else Forest = Scenery;
        this.scenery = new Forest({ world: this.world, quality: activeQuality, cutRock:this.terrain?.cutRock });
        this.scene.add(this.scenery.group);
        if (this.scenery.ready) await this.scenery.ready;
        if (this.scenery.towerReady) await this.scenery.towerReady;
        if (this.map.id === 'hollow') await this.scenery.loadCoupe(this.world);
      }],
      ['Lighting the sky', () => { this.atmosphere = new Atmosphere({ scene: this.scene, renderer: this.renderer, world: this.world, quality: activeQuality,cityPanorama:this.scenery.panorama }); }],
      // Only the equipped car's model (they are megabytes each); other cars load on demand when selected or seen online.
      ['Warming the engine', async () => {
        const startCarId = this.career.activeCarId?.() || this.career.profile.cosmetics.car;
        await loadCarModels([startCarId]);
        this.createVehicle(startCarId);
      }],
    ];
    for (let i = 0; i < stages.length; i += 1) {
      progress(0.72 + (0.26 * i) / stages.length, stages[i][0]);
      await nextFrame();
      await stages[i][1]();
    }
  }

  /** Map-specific game systems; the network, career layer and party race are made once and re-pointed. */
  async finishMap() {
    this.hud.setMap(this.map.id);
    this.hud.setTrack(this.world.getMapData());
    if (this.meta) this.meta.setMap(this.map.id);
    else this.meta = new MetaLayer({ career: this.career, hud: this.hud, scene: this.scene, wheelLayout: this.vehicle.wheelLayout, game: this, mapId: this.map.id });
    this.traffic = Traffic.forMap(this.map, this.scene, this.vehicle.wheelLayout);
    if (this.map.id === 'tokyo') {
      const { TokyoNight } = await import('../game/TokyoNight.js');
      this.adventure = new TokyoNight(this);
    }
    if (this.map.id === 'hollow') {
      const { HollowAdventure } = await import('../game/HollowAdventure.js');
      this.adventure = new HollowAdventure(this);
    }
    if (this.world.apex) {
      const {ApexPractice} = await import('../game/ApexPractice.js');
      this.apexPractice = new ApexPractice(this);
      // Opt-in race weekend (practice, qualifying, grid race, cup) beside the three solo loops. Its setup
      // panel lives in the Events tab; the AI grid models load in the background.
      const {ApexMeeting} = await import('../game/ApexMeeting.js');
      this.apexMeeting = new ApexMeeting(this);
    }
    this.buildCourseProps();
    if (!this.net) this.createNetwork();
    else this.partyRace?.setMap?.(this.map.id);
    this.applyActiveVehicleTuning();
    this.applySettings(this.settings, { save: false });
    if (import.meta.env.DEV) {
      try {
        const { applyEditorGameOverrides } = await import('../editor/persistence/devGame.js');
        applyEditorGameOverrides(this);
      } catch (error) {
        console.warn('[Slop Drift Studio] Could not apply editor overrides', error);
      }
    } else if (this.contentPatch?.patch) {
      const { applyPatchGameOverrides } = await import('../content/patchRuntime.js');
      applyPatchGameOverrides(this, this.contentPatch.patch);
    }
    this.meta.refreshAll();
    this.refreshMapQuests();
  }

  /**
   * Free the current map: each system's own dispose (timers, DOM, audio), then every scene root it left,
   * with its GPU geometry, materials and textures. Shared resources a later map reuses (car models, skins)
   * are simply uploaded again by three.js when next drawn.
   */
  teardownMap() {
    const safely = (fn) => { try { fn(); } catch (error) { console.warn('[map switch] teardown step failed', error); } };
    // Snapshot the roots first: some dispose() calls detach their group, which would hide it from the sweep.
    const keep = new Set([this.remotePlayers?.group, this.meta?.ghostCar?.group].filter(Boolean));
    const roots = this.scene.children.filter((root) => !keep.has(root));
    for (const clips of this.courseClips) safely(() => clips.dispose?.());
    for (const traps of this.courseTraps) safely(() => traps.dispose?.());
    this.courseClips = [];
    this.courseTraps = [];
    for (const key of ['apexMeeting', 'adventure', 'traffic', 'damage', 'effects', 'car', 'scenery', 'landmarks', 'roads', 'water', 'terrain', 'atmosphere']) {
      const system = this[key];
      if (!system) continue;
      safely(() => (key === 'traffic' ? system.clear() : system.dispose?.()));
      this[key] = null;
    }
    this.apexPractice = null;
    const seen = new Set();
    const free = (resource) => {
      if (!resource || seen.has(resource)) return;
      seen.add(resource);
      resource.dispose?.();
    };
    for (const root of roots) {
      root.traverse((node) => {
        free(node.geometry);
        for (const material of [].concat(node.material || [])) {
          if (seen.has(material)) continue;
          for (const value of Object.values(material)) if (value?.isTexture) free(value);
          for (const uniform of Object.values(material.uniforms || {})) if (uniform?.value?.isTexture) free(uniform.value);
          free(material);
        }
        if (node.isLight) node.shadow?.map?.dispose();
      });
      root.removeFromParent();
    }
    this.scene.fog = null;
    this.scene.environment = null;
    this.scene.background = null;
    this.session = null;
    this.finishReplay = null;
    this.world = null;
  }

  /**
   * Drive to another map without reloading the page: the WebGL context, compiled shaders, decoded audio,
   * CrazyGames ad session and the multiplayer connection all survive. Resolves true on success.
   */
  switchMap(mapId) {
    if (this.switching) return this.switching;
    const map = MAPS[mapId];
    if (!map) return Promise.resolve(false);
    if (map.id === this.map?.id) return Promise.resolve(true);
    const from = this.map?.id;
    const started = performance.now();
    this.switching = (async () => {
      cancelAnimationFrame(this.frameHandle);
      this.frameHandle = null;
      if (this.session) this.enterMenu();
      this.state = 'loading';
      this.input.setDrivingEnabled(false);
      this.audio.silence();
      this.hud.showLoading(0, `Driving to ${map.label}`);
      await nextFrame();
      try {
        this.teardownMap();
        if (map.id === 'hollow') this.settings = { ...this.settings, timeOfDay: readHollowTodOverride() || 'night' };
        this.records = loadRecords(map.id);
        this.hud.setRecords(this.records);
        const progress = (fraction, label) => this.hud.showLoading(fraction, label);
        await this.loadWorld(map.id, progress);
        this.challenge = this.playableChallenge();
        // A test-drive visit ends when you drive somewhere else.
        if (this.career.trialMap && this.career.trialMap !== map.id) this.career.trialMap = null;
        await this.buildMapViews(progress);
        await this.finishMap();
        this.enterMenu();
        this.onResize();
        this.prewarmShaders();
        this.hud.showLoading(1, 'Ready');
        await nextFrame();
        this.hud.hideLoading();
        track('map_switch', { from, map: this.map.id, ms: Math.round(performance.now() - started) });
        return true;
      } catch (error) {
        // A half-built map is not playable: fall back to the old behaviour and load it fresh.
        console.error('[map switch] failed, reloading', error);
        track('map_switch_failed', { from, map: mapId, message: String(error?.message || error).slice(0, 200) });
        saveSettings({ ...this.settings, map: mapId });
        window.location.reload();
        return false;
      } finally {
        this.switching = null;
        this.lastTime = performance.now();
        if (!this.disposed && !this.frameHandle) this.frameHandle = requestAnimationFrame(this.onFrame);
      }
    })();
    return this.switching;
  }

  createRenderer() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'game-canvas';
    this.root.prepend(this.canvas);
    // MSAA is fixed when the context is made, so probe the GPU on a throwaway context first: a software
    // renderer or a small texture limit must not get an antialiased drawing buffer.
    try {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (probe) {
        this.autoQuality = detectInitialQuality({ getContext: () => probe });
        probe.getExtension('WEBGL_lose_context')?.loseContext();
      }
    } catch { /* keep the hardware-hint guess */ }
    const earlyPreset = getQualityPreset(this.settings.quality, this.autoQuality);
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: earlyPreset.antialias !== false,
      powerPreference: this.autoQuality === 'Low' ? 'default' : 'high-performance',
    });
    this.autoQuality = detectInitialQuality(this.renderer);
    const activeQuality = getQualityPreset(this.settings.quality, this.autoQuality);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = activeQuality.shadowMapSize > 0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoft was removed in r180: three swaps it on the first frame and recompiles every shader
    this.onContextLost = (event) => {
      event.preventDefault();
      this.contextLost = true;
      track('context_lost', { state: this.state });
      cancelAnimationFrame(this.frameHandle);
      this.audio?.silence();
      this.hud?.toast('Graphics context paused — restoring…', 'info');
    };
    this.onContextRestored = () => {
      this.contextLost = false;
      if (this.switching) return; // switchMap restarts the loop once the new map is built
      this.applyQuality();
      this.prewarmShaders();
      this.lastTime = performance.now();
      this.frameHandle = requestAnimationFrame(this.onFrame);
    };
    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    this.speedBlur = new SpeedBlur();
    this.scene = new THREE.Scene();
  }

  createVehicle(initialCarId = 'hatch') {
    this.vehicle = new Vehicle({ world: this.world, assists: this.settings });
    this.drift = new DriftScorer();
    this.carId = getCar(initialCarId).id;
    this.carModelLoading = null;
    this.audio.setProfile(getCar(this.carId).sound || null); // setCar() skips the car it starts with
    this.car = new CarVisual({ wheelLayout: this.vehicle.wheelLayout, carId: this.carId });
    this.scene.add(this.car.group);
    this.cameraRig = new CameraRig({ world: this.world });
    this.cameraRig.cockpitEye = this.car.cockpitEye;
    this.effects = new Effects(this.scene);
    this.damage = new CarDamage({ scene: this.scene, world: this.world, effects: this.effects });
    this.damage.attach(this.car);
  }

  /**
   * Multiplayer and leaderboards. With VITE_API_HOST set (see server/README.md) they go through the
   * Cloudflare Worker; without it, tabs of this browser see each other and leaderboards are local.
   */
  createNetwork() {
    const host = import.meta.env?.VITE_API_HOST || '';
    const profile = this.meta.publicProfile();
    this.net = new NetClient({ host, profile });
    this.leaderboard = new Leaderboard({ host, profile });
    this.remotePlayers = new RemotePlayers({ scene: this.scene, net: this.net, wheelLayout: this.vehicle.wheelLayout });
    this.remotePlayers.setNeonLevel(neonLevel(this.settings.timeOfDay));
    this.meta.attachNetwork({ net: this.net, leaderboard: this.leaderboard });
    this.netExtras = { braking: false, boosting: false, drifting: false };
    // Race with friends via code (private party rooms).
    this.partyRace = new PartyRace({ game: this, net: this.net, hud: this.hud, meta: this.meta, mapId: this.map.id });
  }

  bindHud() {
    const hud = this.hud;
    hud.onStart = (modeId) => {
      track('mode_pick', { map: this.map.id, mode: modeId, from: this.state });
      this.maybeShowMidgameAd(() => this.beginRun(modeId));
    };
    hud.onStartQuest = (questId) => this.startQuest(questId);
    hud.onPause = () => this.pause();
    hud.onResume = () => this.resume();
    hud.onRestart = () => {
      if (this.partyRace?.inParty && this.partyRace?.state) {
        if (this.partyRace.state.phase === 'results') {
          if (this.partyRace.isHost) this.partyRace.rematch();
          else this.partyRace.backToRoom();
          return;
        }
        if (this.partyRace.runActive || this.partyRace.state.phase === 'racing' || this.partyRace.state.phase === 'countdown') {
          this.hud.toast('Party race in progress — waiting in party room', 'info');
          this.partyRace.backToRoom();
          return;
        }
      }
      this.maybeShowMidgameAd(() => this.beginRun(this.mode.id, { retry: true }));
    };
    // CrazyGames forbids midgame ads on navigation buttons: ads only on Retry / Next.
    hud.onMenu = () => this.enterMenu();
    hud.onRespawn = () => {
      if (this.state === 'paused') this.resume();
      this.respawn();
    };
    hud.onCamera = () => this.cameraRig.cycle();
    // CrazyGames forbids outbound links: a shared result points at the game's CrazyGames page instead.
    hud.captureFrame = () => this.captureFrame();
    // CrazyGames menu banner: only while the Events tab is open (Hud.syncBanner), cleared the moment it is not.
    hud.onBannerVisible = (on) => (on ? this.platform?.showBanner?.('sd-menu-banner') : this.platform?.hideBanner?.('sd-menu-banner'));
    // A shared result links straight into the same event with the time to beat (src/game/challenge.js).
    // CrazyGames forbids outbound links, so there it is a CrazyGames invite link carrying the same params.
    hud.getShareUrl = (run) => (typeof __CRAZYGAMES_BUILD__ !== 'undefined' && __CRAZYGAMES_BUILD__
      ? this.platform?.inviteLink?.(challengeParams(run)) ?? null
      : challengeUrl('https://www.slopdrift.xyz/', run));
    hud.onFullscreen = () => this.toggleFullscreen();
    // The homepage map picker: a different map means a different world, built in place (switchMap).
    hud.onSelectMap = (mapId) => this.selectMap(mapId);
    hud.onTitleStart = (tab = 'garage') => {
      track('title_start', { tab, intent: this.titleIntent().id });
      this.audio.unlock();
      this.audio.ui();
      this.hud.hideLoading();
      this.hud.setHubTab?.(tab);
      this.cameraRig?.startBlend();
    };
    // The big title button does what its label says (titleIntent): the friend's challenge, a new player's
    // first race, or free roam. No name dialog first: players get 'Driver 1234' and name themselves after a finish.
    hud.onTitleRoam = () => {
      const intent = this.titleIntent();
      track('title_roam', { intent: intent.id });
      this.audio.unlock();
      this.audio.ui();
      this.hud.hideLoading();
      if (intent.id === 'challenge') this.startChallenge();
      else if (intent.id === 'first') this.startFirstDrive();
      else if (intent.id === 'daily') this.hud.onStartDaily();
      else if (intent.id === 'next') this.beginRun(intent.modeId);
      else this.beginRun('roam');
    };
    hud.onToggleStartGate = (enabled) => {
      this.applySettings({ ...this.settings, startGate: Boolean(enabled) });
    };
    hud.onHubTabChange = (tab) => {
      if (tab !== 'garage') this.meta?.applyLook?.(this.car);
      this.cameraRig?.startBlend();
    };
    hud.onGarageOrbit = (dx, dy, dragging) => {
      this.garageOrbit.dragging = Boolean(dragging);
      if (dx || dy) {
        this.garageOrbit.yaw -= dx * 0.008;
        this.garageOrbit.pitch = clamp(this.garageOrbit.pitch + dy * 0.005, -0.08, 0.45);
      }
    };
    hud.onGaragePreviewTime = (timeOfDay) => {
      this.applyTimeOfDay(timeOfDay);
      this.audio.ui();
    };
    hud.onGaragePreviewLights = () => {
      this.headlightsWanted = this.car.headlightsOn ? 0 : 1;
      this.car.setHeadlights(this.headlightsWanted);
      this.audio.ui();
      return this.car.headlightsOn;
    };
    hud.onOpenSettings = () => {};
    // The HUD closes its own settings panel; put the screen underneath back.
    hud.onCloseSettings = (source) => this.restoreAfterSettings(source);
    hud.onSettingsChange = (settings) => this.applySettings(settings);
    hud.onApplySettings = (settings) => {
      const source = this.state === 'paused' ? 'pause' : 'menu';
      const changed = Object.fromEntries(Object.entries(settings).filter(([key, value]) => this.settings[key] !== value && typeof value !== 'object'));
      if (Object.keys(changed).length) track('settings_change', { changed, from: source });
      this.applySettings(settings);
      this.restoreAfterSettings(source);
    };
  }

  restoreAfterSettings(source) {
    if (source === 'pause' && this.state === 'paused') this.hud.showPause();
    else this.hud.showMenu();
  }

  /** Browsers only start audio after a user gesture. */
  bindAudioUnlock() {
    const unlock = () => {
      this.audio.unlock();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  // ---------------------------------------------------------------- settings

  applySettings(settings, { save = true } = {}) {
    const prevTimeOfDay = this.settings?.timeOfDay;
    this.settings = normalizeSettings(settings);
    if (save) {
      saveSettings(this.settings);
      if (this.map?.id === 'hollow' && this.settings.timeOfDay !== prevTimeOfDay) {
        writeHollowTodOverride(this.settings.timeOfDay);
      }
    }
    // A different map means a different world: rebuilt in place (switchMap applies the rest when done).
    if (save && this.map && this.settings.map !== this.map.id) {
      this.switchMap(this.settings.map);
      return;
    }
    this.applyQuality();
    this.atmosphere.setTimeOfDay(this.map.id === 'tokyo' ? 'night' : (this.map.id === 'fujimi' || this.world.apex) ? 'day' : this.settings.timeOfDay);
    // An approved patch's look is content, not a player setting: keep it on top of the preset.
    applyEnvironmentOverrides(this, this.contentPatch?.patch?.environment);
    if (this.world.apex) this.atmosphere.sky.material.uniforms.cloudCoverage.value = 0;
    this.roads.setNight?.(this.atmosphere.isNight);
    this.landmarks?.setNight(this.atmosphere.isNight, this.atmosphere.timeOfDay === 'sunset' || this.atmosphere.timeOfDay === 'dawn');
    this.terrain?.setSun?.(this.atmosphere.sunDirection, this.atmosphere.sunColor, this.atmosphere.ambientColor);
    if (this.atmosphere.isNight) {
      this.water.setSun(this.atmosphere.sunDirection, this.atmosphere.sunColor, this.atmosphere.ambientColor);
    } else {
      this.water.setSun();
    }
    this.meta?.applyLook(this.car);
    // At night the low beams come on by themselves; the driver can still pick high beam (H).
    this.car.setHeadlights(this.headlightsWanted || (this.atmosphere.isNight ? 1 : 0));
    this.car.setNight(this.atmosphere.isNight);
    this.liveBloom?.setNight(this.atmosphere.isNight);
    if (this.hud) {
      this.hud.headlightsOn = this.car.headlightsOn;
      this.hud.syncGarageLightsButton?.();
    }
    this.car.setNeon({ level: neonLevel(this.settings.timeOfDay) });
    this.remotePlayers?.setNeonLevel(neonLevel(this.settings.timeOfDay));
    this.remotePlayers?.setNight?.(this.atmosphere.isNight || this.atmosphere.timeOfDay === 'sunset' || this.atmosphere.timeOfDay === 'dawn');
    this.vehicle.setAssists(this.settings);
    this.input.setManualShift(this.settings.transmission === 'manual');
    this.input.setTouchSteer?.(this.settings.touchSteer);
    this.audio.setVolume(this.settings.volume);
    this.audio.setMix(this.settings);
    this.audio.setMuted(this.settings.muted);
    this.cameraRig.shakeEnabled = this.settings.cameraShake;
    this.hud.setSettings(this.settings);
    this.onResize();
    // An open editor owns the look and test-drive camera overrides; keep them on top of game settings.
    if (this.editor?.active) {
      this.editor.applyEnvironmentToGame();
      this.editor.applyCameraToGame();
    }
  }

  /**
   * Homepage map picker. The two maps are separate worlds, so switching saves the choice and
   * reloads into the new one (applySettings shows the loading screen before the reload).
   */
  selectMap(mapId) {
    const map = MAPS[mapId];
    if (!map || (this.state !== 'menu' && this.state !== 'finished')) return false; // 'finished': Drive it on a new-map unlock
    if (map.id === this.map?.id) {
      this.hud.toast(`Already driving ${map.label}`, 'good');
      return false;
    }
    if (this.career && !this.career.isMapUnlocked(map.id)) {
      // Test drive: one visit to a locked map, for a rewarded ad on CrazyGames (free elsewhere, like the car test drive).
      const loan = () => {
        this.career.trialMap = map.id;
        track('map_test_drive', { map: map.id });
        this.selectMap(map.id);
      };
      if (!this.platform?.initialized) loan();
      else if (!this.platform.rewardedAvailable) this.hud.toast(`${map.label} unlocks at ${this.career.mapRequirementText(map.id)}`, 'warn');
      else {
        this.audio?.silence?.();
        this.platform.requestRewardedAd({
          onStart: () => this.audio?.setAdMuted?.(true),
          onReward: loan,
          onFinish: () => this.audio?.setAdMuted?.(false),
          onUnavailable: () => this.hud.toast('No ad available right now. Try again in a bit.', 'info'),
        });
      }
      return false;
    }
    if (map.id === 'hollow') writeHollowTodOverride(null);
    track('map_select', { from: this.map?.id, map: map.id });
    this.applySettings({ ...this.settings, map: map.id, ...(map.id === 'hollow' ? { timeOfDay: 'night' } : {}) });
    return true;
  }

  /** Switch time of day and remember it (the daily challenge can ask for night). */
  applyTimeOfDay(name) {
    if (!this.world.apex && this.settings.timeOfDay !== name) this.applySettings({ ...this.settings, timeOfDay: name });
  }

  // ---------------------------------------------------------------- state changes

  enterMenu() {
    const editorDrive = Boolean(this.editorDrive);
    if (!editorDrive && this.session && ['running', 'countdown', 'paused'].includes(this.state)) {
      track('run_quit', { map: this.map.id, mode: this.mode?.id, from: this.state, elapsed: Math.round(this.session.elapsed ?? 0) });
    }
    if (!editorDrive) endRun();
    this.lesson?.stopRun();
    this.finishReplay = null;
    this.hud.setDriving?.(false, 'menu');
    if (this.dailyTimeRestore) {
      const own = this.dailyTimeRestore;
      this.dailyTimeRestore = null;
      this.applyTimeOfDay(own);
    }
    if (!editorDrive) {
      this.platform?.gameplayStop();
      this.partyRace?.onLeaveRun();
      this.meta?.leaveRun();
      this.meta?.leaveRoom();
    }
    this.traffic?.clear();
    this.state = 'menu';
    this.session = null;
    this.apexPractice?.reset();
    if (this.apexMeeting?.service) this.apexMeeting.reset();
    this.audio.silence();
    this.input.setTouchStaged?.(false);
    this.input.setDrivingEnabled(false);
    this.roads.setRoute(null);
    this.hud.setCountdown('');
    this.hud.setRecords(this.records);
    this.hud.showMenu();
    const route = this.world.routes.loop;
    this.vehicle.teleport(this.world.getSpawn('loop', route.startS - 8, this.pose));
    this.drift.reset();
    this.effects.clear();
    this.damage.reset();
    this.cameraRig.startBlend();
  }

  /**
   * Start an event. A mode whose route this map lacks (e.g. a Nag Tibba event on Alpine, from an old
   * link or daily) is refused with a toast and nothing changes. Returns whether the run started.
   * @param {string} modeId
   * @param {{startAt?: number, party?: boolean, retry?: boolean}} [options]
   *   startAt: epoch ms (local clock) the green light must show at; the countdown runs until then
   *   instead of the usual 3 s (party races start everyone together). party: this is a party round.
   *   retry: a restart of the same event, with the short CONFIG.race.retrySeconds countdown.
   */
  beginRun(modeId, options = {}) {
    const meeting = modeId === 'apex-meeting' ? this.apexMeeting : null;
    if (meeting && !meeting.grid.template) {
      // The weekend's AI grid models are still loading: start as soon as they are in.
      this.hud.toast('Preparing the grid…', 'info');
      meeting.grid.ready.then(() => { if (meeting === this.apexMeeting) this.beginRun(modeId, options); }).catch(() => this.hud.toast('The race grid could not load', 'warn'));
      return false;
    }
    const listed = this.modes?.find(mode => mode.id === modeId);
    if (this.world.apex && !listed && !meeting) return false;
    const mode = meeting ? meeting.mode() : listed || getMode(modeId);
    const route = this.world.routes[mode.route];
    if (!route) {
      this.hud.toast(`${mode.label} is not on ${this.map.label}`, 'warn');
      return false;
    }
    // Slop Drift Studio's Test Drive is a local roam: no ads, telemetry, progression, cloud saves,
    // party state or leaderboard submission. The editor's own overrides are reapplied by the caller.
    const editorDrive = Boolean(this.editorDrive);
    if (!editorDrive) {
      startRun();
      track('run_start', { map: this.map.id, mode: modeId, car: this.carId });
      this.partyRace?.onRunStart(modeId, options);
    }
    this.finishReplay = null;
    this.hud.setDriving?.(true);
    this.enterMobileLandscape();
    this.meta?.applyLook?.(this.car);
    this.applyActiveVehicleTuning();
    this.audio.unlock();
    this.mode = mode;
    this.session = new RaceSession({ world: this.world, mode: this.mode,
      records: meeting ? (meeting.sessionType === 'timeTrial' ? meeting.trialRecords(mode.route) : {}) : this.records });
    const spawn=this.session.getStartPose(this.pose);
    if(mode.id==='roam' && this.world.sites){
      const p=this.world.sites.garage;
      Object.assign(spawn.position,{x:p.x-4*p.rx,y:this.world.heightAt(p.x-4*p.rx,p.z-4*p.rz),z:p.z-4*p.rz});
      const angle=Math.atan2(p.rx,p.rz);Object.assign(spawn.quaternion,{x:0,y:Math.sin(angle/2),z:0,w:Math.cos(angle/2)});
    }
    this.vehicle.teleport(spawn);
    if (!editorDrive) {
      this.adventure?.runStart(modeId);
      if (meeting) {
        meeting.start(this.mode, Boolean(options.party));
        this.meta.leaveRun(); // weekend sessions keep their own timing and ghosts, outside career rewards
        meeting.beginTrial();
      } else {
        if (this.apexMeeting?.service) this.apexMeeting.reset();
        this.meta.beginRun(this.mode.id, this.atmosphere.timeOfDay);
      }
      this.meta.joinRoom(this.mode.id);
    }
    this.apexPractice?.reset();
    this.drift.reset();
    this.effects.clear();
    this.damage.reset();
    const upgrades = this.career?.carUpgrades?.(this.carId);
    const nitroStats = effectiveNitroStats(CONFIG.nitro, upgrades);
    this.vehicle.nitroForceMult = nitroStats.forceMultiplier;
    this.nitroCapacity = nitroStats.capacity;
    this.nitro = nitroStats.capacity;
    this.fujimiClipsHit = new Set();
    if (this.traffic && this.settings.traffic) {
      this.traffic.start(this.world, mode, `${this.map.id}:${mode.id}`);
      this.traffic.update(0, { position: { x: Infinity, z: Infinity }, speed: 0 });
    } else {
      this.traffic?.clear();
    }
    this.stuckTimer = 0;
    this.world.bridge?.reset();
    this.world.washout?.reset();
    this.roads.setRoute(this.mode.id === 'roam' ? null : route);
    this.prewarmShaders(); // the start gates and banners were just built
    this.hud.setActiveRoad(route.roadId);
    this.hud.showRace();
    this.startHowTo();
    // Free roam is the calm, explore-the-mountain HUD; timed events get full telemetry.
    this.hud.setHudMode?.(this.mode.id === 'roam' ? 'calm' : 'race');
    this.cameraRig.setMode('chase');
    this.cameraRig.snap();
    this.countdownShown = '';
    if (this.mode.id === 'roam') {
      // Nothing to time, so no countdown: you are driving the moment it loads.
      this.state = 'running';
      if (!editorDrive) this.platform?.gameplayStart();
      this.countdown = 0;
      this.input.setDrivingEnabled(true);
      return true;
    }
    this.input.setDrivingEnabled(false);
    this.input.setTouchStaged?.(true);
    this.state = 'countdown';
    this.countdownStartAt = Number.isFinite(options?.startAt) ? options.startAt : null;
    this.countdown = this.countdownStartAt === null
      ? (options.retry ? CONFIG.race.retrySeconds : CONFIG.race.countdownSeconds)
      : Math.max(0, (this.countdownStartAt - Date.now()) / 1000);
    return true;
  }

  /** Apply stock + garage upgrade tuning for the currently equipped car. */
  applyActiveVehicleTuning() {
    const car = getCar(this.carId);
    const upgrades = this.career?.carUpgrades?.(car.id);
    this.vehicle.setTuning(applyCarUpgrades(car, upgrades));
    this.input.setNitroAvailable?.(hasCarNitro(car, upgrades));
  }

  /**
   * Drive another car (an id from src/vehicle/cars.js): its own physics tuning, body and interior.
   * The caller (MetaLayer.applyLook) paints it afterwards.
   */
  setCar(carId) {
    const car = getCar(carId);
    const ready = hasCarModel(car.id);
    const visualOk = this.car?.model?.userData?.visualReady !== false && this.car?.carId === car.id;
    if (car.id === this.carId) {
      if (ready && !visualOk) {
        this.buildCarVisual();
      } else if (!ready && this.carModelLoading !== car.id) {
        this.carModelLoading = car.id;
        loadCarModels([car.id]).then(() => {
          if (this.carModelLoading === car.id) this.carModelLoading = null;
          if (this.carId === car.id && hasCarModel(car.id)) {
            this.buildCarVisual();
            this.meta?.applyLook(this.car, car.id);
          }
        });
      }
      return;
    }
    this.carId = car.id;
    const pose = this.vehicle.getState();
    this.applyActiveVehicleTuning();
    // New ride height and wheelbase: put the car back down where it was.
    this.vehicle.teleport({ position: pose.position, quaternion: pose.quaternion });
    this.buildCarVisual();
    this.audio.setProfile(car.sound || null);
    // Picked before its model finished downloading: drive the stand-in, swap the body in when it lands.
    if (!ready) {
      this.carModelLoading = car.id;
      loadCarModels([car.id]).then(() => {
        if (this.carModelLoading === car.id) this.carModelLoading = null;
        if (this.carId === car.id && hasCarModel(car.id)) {
          this.buildCarVisual();
          this.meta?.applyLook(this.car, car.id); // keep a locked car's garage preview, not the equipped car
        }
      });
    }
  }

  /** Replace the visible car with a fresh CarVisual for this.carId, keeping lights and neon. */
  buildCarVisual() {
    const old = this.car;
    this.car = new CarVisual({ wheelLayout: this.vehicle.wheelLayout, carId: this.carId });
    this.scene.add(this.car.group);
    this.car.setHeadlights(old.headlightMode);
    this.car.setNight(old.night);
    this.car.setNeon({ level: old.neonLevel, on: old.neonWanted });
    old.dispose();
    this.damage?.attach(this.car);
    this.cameraRig.cockpitEye = this.car.cockpitEye;
    this.effects?.setExhaustTips?.(getCar(this.carId).exhaustTips || null);
    this.prewarmShaders(this.car.group); // only the new car: the world is already compiled
  }

  /**
   * Compile every shader now, hidden objects included (renderer.compile skips invisible ones), so
   * nothing compiles mid-drive: the first drift smoke, spark shower, cockpit view or ghost car used to
   * stall a frame for 50-300 ms. Also gives every standard material the neon underglow light.
   */
  /** Compile the shaders under `root` (default: the whole scene) against the scene's lights. */
  prewarmShaders(root = this.scene) {
    patchUnderglowTree(root);
    const hidden = [];
    root.traverse((node) => {
      if (!node.visible) {
        hidden.push(node);
        node.visible = true;
      }
    });
    // Materials are gathered synchronously; the compile itself runs in parallel where the GPU allows.
    if (this.settings.motionBlur) this.renderer.compileAsync(this.speedBlur.pass, this.speedBlur.camera).catch(() => {});
    const done = this.renderer.compileAsync(root, this.cameraRig.camera, this.scene).catch(() => {});
    for (const node of hidden) node.visible = false;
    return done;
  }

  /** Keep the career in the CrazyGames data module (follows the player's account) as well as localStorage. */
  useCloudSave() {
    if (this._cloudAttached || this.disposed) return;
    const cloud = this.platform.dataStorage;
    if (!cloud) return;
    this._cloudAttached = true;
    setTokenMirror(cloud); // leaderboard/online tokens follow the account to other devices too
    // Flush in-memory progress to the device copy first, then load the cloud+device merge. This also runs
    // when a slow SDK attaches mid-race: skipping the load there let the next save overwrite the cloud save.
    this.career.save();
    this.career.storage = mirroredStorage(cloud, this.career.storage);
    this.career.load();
    this.meta?.refreshProfile?.();
    if (!this.career.run) {
      this.career.knownUnlocks = this.career.progressionUnlockedIds();
      if (this.meta && this.state === 'menu') {
        this.meta.refreshAll();
        this.meta.applyLook(this.car);
        this.applyActiveVehicleTuning();
      }
    }
  }

  /** Build speed traps across every map, plus universal drift clipping zones where scenery lacks them. */
  buildCourseProps() {
    const mainRoads = (this.world?.roads || []).filter((road) => road.curvature && road.length >= 600).slice(0, 3);
    this.courseTraps = [];
    for (let i = 0; i < mainRoads.length; i += 1) {
      const road = mainRoads[i];
      const prefix = `${this.map?.id || 'map'}:r${road.id ?? i}`;
      const traps = new SpeedTraps(road, { prefix, count: i === 0 ? 3 : 2 });
      if (traps.mesh) this.scene.add(traps.mesh);
      this.courseTraps.push(traps);
    }
    this.courseClips = [];
    if (!this.scenery?.clipZone) {
      for (const road of mainRoads.slice(0, 2)) {
        const clips = new ClipZones(road);
        if (clips.mesh) this.scene.add(clips.mesh);
        this.courseClips.push(clips);
      }
    }
  }

  checkCourseClips(state, drift) {
    let paid = null;
    for (const clips of this.courseClips) paid = clips.check(state, drift) || paid;
    return paid;
  }

  checkCourseTraps(state) {
    let hit = null;
    for (const traps of this.courseTraps) hit = traps.check(state) || hit;
    if (!hit) return;
    const res = this.career?.recordSpeedTrap(hit);
    const label = res?.clearedNow ? `${hit.speedKmh} KM/H ★ TARGET` : `${hit.speedKmh} KM/H`;
    this.hud.flashStyleCallout?.({ kind: 'speedTrap', label, bonus: res?.credits || 0 });
    this.audio.stylePing?.('transition');
    if (res?.clearedNow) this.hud.toast(`${hit.name} cleared · ${hit.speedKmh} km/h (target ${hit.targetKmh}) · +${res.credits} CR`, 'good');
    else if (res?.isPb) this.hud.toast(`${hit.name} PB · ${hit.speedKmh} km/h (target ${hit.targetKmh})`, 'good');
    else this.hud.toast(`${hit.name} · ${hit.speedKmh} km/h (target ${hit.targetKmh})`, 'info');
  }

  refreshMapQuests() {
    if (!this.hud?.setMapQuests) return;
    this.hud.setMapQuests(this.adventure?.questsSummary?.() || null);
  }

  startQuest(questId) {
    this.adventure?.launchQuest?.(questId);
  }

  /**
   * First launch: once the driver has a name, go straight into a short scored event (a clear goal, a
   * medal and XP inside two minutes, then "Next event" on the results) rather than open free roam.
   */
  startFirstDrive() {
    if(this.map.id==='hollow'){this.beginRun('roam');this.hud.toast('Garage radio opens the Hollow Creek dispatch board.', 'info');return;}
    // A sprint first: speed and scenery with a low skill floor. Drift comes once the handling has clicked.
    const first = ['sprint', 'drift'].find((id) => this.modes.some((mode) => mode.id === id));
    if (!first) {
      this.beginRun('roam');
      this.hud.toast('Explore the mountain. Esc opens the events board.', 'info');
      return;
    }
    this.beginRun(first);
    const bronze = this.career.targetsFor(first)?.bronze;
    this.hud.toast(first === 'drift'
      ? `First challenge: slide through the corners with the handbrake. ${bronze ? `Score ${bronze.toLocaleString('en-US')} for bronze.` : ''}`
      : 'First challenge: one lap against the clock. Beat the bronze time to earn your first medal.', 'info');
  }

  /**
   * A logged-in CrazyGames player is already named: use it instead of asking after the first finish.
   * Only while the profile has no chosen name, so a rename in game always wins.
   */
  async usePlatformName() {
    if (this.namingFromPlatform || !this.career?.needsName) return;
    this.namingFromPlatform = true;
    try {
      const username = await this.platform?.username?.();
      // CrazyGames allows '.' and up to 20 characters; our names are 2-16 letters, digits, space, - and _.
      // The server wants a letter or digit first, so drop leading _ - . and spaces.
      const name = username ? username.replace(/^[\s._-]+/, '').replace(/\./g, '_').slice(0, 16).trim() : null;
      if (name && this.career.needsName && this.career.setName(name)) {
        track('name_submit', { custom: true, from: 'platform' });
        this.meta?.refreshProfile?.();
      }
    } finally {
      this.namingFromPlatform = false;
    }
  }

  // ---------------------------------------------------------------- replays

  /**
   * A replay player for a recorded run (a decoded ghost): it poses the car from the ghost over [start, end] and
   * directs the camera (src/game/replayDirector.js). Nothing is simulated; the race and career are untouched.
   * loop: start again at the end (the replay behind the results) instead of finishing (Watch replay).
   */
  makeReplay(ghost, { start = 0, end = null, loop = false } = {}) {
    if (!ghost?.count) return null;
    const player = new GhostPlayer(ghost);
    const to = Math.min(player.duration, end ?? player.duration);
    const from = Math.max(0, Math.min(start, to));
    if (!(to - from > 2)) return null;
    const pose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
    // Resting suspension (compression is metres from rest, about ±0.03 while driving); no contact, so no tyre effects.
    const wheels = Array.from({ length: 4 }, () => ({ compression: 0, spinAngle: 0, contact: false, contactPoint: new THREE.Vector3() }));
    return {
      player, start: from, end: to, loop,
      time: from,
      shots: planShots(to - from, ghost.count).map((shot) => ({ ...shot, start: shot.start + from, end: shot.end + from })),
      shot: null,
      pose,
      look: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() },
      last: new THREE.Vector3(),
      state: { position: pose.position, quaternion: pose.quaternion, forward: new THREE.Vector3(0, 0, -1), speed: 0, speedKmh: 0, steerAngle: 0, brake: 0, gear: 3, boosting: false, wheels },
    };
  }

  /**
   * Watch a recorded run full screen (this run, your best, or a leaderboard ghost). Esc or Back returns to where
   * it was started (results or leaderboard).
   * @param {object} ghost  GhostData from ghostCodec.decodeGhost or GhostRecorder.finish
   * @param {{label?: string, from?: 'finish'|'leaderboard', modeId?: string}} [options]
   */
  startReplay(ghost, { label = '', from = 'finish', modeId = null } = {}) {
    if (this.state !== 'finished' && this.state !== 'menu') return false;
    const r = this.makeReplay(ghost);
    if (!r) return false;
    Object.assign(r, { from, modeId, label, returnState: this.state });
    this.replay = r;
    this.state = 'replay';
    this.input.setDrivingEnabled(false);
    this.audio.silence();
    this.meta?.hideGhost?.();
    this.hud.showReplay?.({ label, duration: r.end - r.start });
    track('replay_start', { from, map: this.map.id, mode: modeId, seconds: Math.round(r.end - r.start) });
    return true;
  }

  /**
   * After a finish, the lap just driven plays behind the results instead of the camera circling a parked car:
   * the best lap of a multi-lap event, the whole run otherwise. It waits a moment so the finish itself (and the
   * share card's frame) shows first, and stops as soon as the results are left.
   */
  startFinishReplay(ghost, laps) {
    const window = lapWindow(laps, ghost?.count ? (ghost.count - 1) / ghost.rate : 0);
    this.finishReplay = window ? this.makeReplay(ghost, { ...window, loop: true }) : null;
    if (this.finishReplay) this.finishReplay.delay = 1.4;
  }

  /** Advance a replay by dt and return the car state to draw. */
  updateReplay(r, dt) {
    r.time += dt;
    if (r.time >= r.end + 0.8) {
      if (!r.loop) { this.stopReplay(); return this.vehicle.getState(); }
      r.time = r.start;
      r.shot = null; // a hard cut back to the opening shot
    }
    const t = Math.min(r.time, r.end);
    const result = r.player.poseAt(t, r.pose.position, r.pose.quaternion);
    const s = r.state;
    const moved = r.pose.position.distanceTo(r.last);
    s.speed = dt > 0 && moved < 60 ? moved / dt : s.speed;
    s.speedKmh = s.speed * 3.6;
    s.steerAngle = result.steer;
    s.forward.set(0, 0, -1).applyQuaternion(r.pose.quaternion);
    for (const wheel of s.wheels) wheel.spinAngle += (s.speed * dt) / 0.33;
    r.last.copy(r.pose.position);
    if (r === this.replay) this.hud.setReplayClock?.(t - r.start, r.end - r.start);
    return s;
  }

  /** Camera for a replay. shiftRight > 0 frames the car right of centre (clear of the results panel). */
  aimReplayCamera(r, dt, shiftRight = 0) {
    if (!r) return;
    const shot = shotAt(r.shots, r.time);
    const cut = shot !== r.shot;
    r.shot = shot;
    const poseAt = (t) => {
      r.player.poseAt(Math.max(r.start, Math.min(t, r.end)), r.look.position, r.look.quaternion);
      return r.look;
    };
    const view = shotCamera(shot, poseAt, Math.min(r.time, r.end));
    this.cameraRig.aim(dt, view.eye, view.target, view.fov, cut, shiftRight);
  }

  stopReplay() {
    const r = this.replay;
    if (!r) return;
    this.replay = null;
    this.state = r.returnState;
    this.cameraRig.snap();
    this.cameraRig.startBlend();
    if (this.finishReplay) this.finishReplay.shot = null; // pick the background replay's shot up cleanly
    this.hud.endReplay?.(r.from, r.modeId);
  }

  /** The stored challenge, if this map can run its event. */
  playableChallenge() {
    const challenge = storedChallenge();
    return challenge && challenge.map === this.map.id && this.modes?.some((mode) => mode.id === challenge.mode) ? challenge : null;
  }

  challengeTarget(challenge = this.challenge) {
    if (!challenge) return '';
    return challenge.time != null ? formatTime(challenge.time) : `${Math.round(challenge.score).toLocaleString('en-US')} pts`;
  }

  /** What the title screen's main button does now, with its label and hint. */
  titleIntent() {
    const modeLabel = (id) => this.modes?.find((mode) => mode.id === id)?.label || getMode(id)?.label || id;
    if (this.challenge) {
      const who = this.challenge.by || 'A friend';
      const target = this.challengeTarget();
      return {
        id: 'challenge', label: 'TAKE THE CHALLENGE',
        hint: target ? `${who} set ${target} in ${modeLabel(this.challenge.mode)} on ${this.map.label}. Beat it.` : `${who} sent you ${modeLabel(this.challenge.mode)} on ${this.map.label}.`,
      };
    }
    if ((this.career?.profile.stats?.finishes || 0) === 0 && this.map.id !== 'hollow') {
      const first = ['sprint', 'drift'].find((id) => this.modes?.some((mode) => mode.id === id));
      if (first) {
        return {
          id: 'first', label: 'FIRST RACE',
          hint: first === 'sprint' ? `One run against the clock on ${this.map.label}. Beat the bronze time for your first medal.` : `A two-minute drift challenge on ${this.map.label}.`,
        };
      }
    }
    // Returning players get a goal, not an empty road: today's challenge first, then the next unmedalled event.
    const daily = this.career?.daily?.();
    if (daily && !daily.done && this.modes?.some((mode) => mode.id === daily.modeId)) {
      const streak = daily.streak > 0 ? `Day ${daily.streak + 1} streak · ` : '';
      return { id: 'daily', label: 'TODAY’S CHALLENGE', hint: `${streak}${daily.text} · +${daily.xp} XP`, modeId: daily.modeId };
    }
    const next = this.career?.nextEvent?.(null);
    if (next && this.modes?.some((mode) => mode.id === next) && !this.career.profile.medals[this.career.trackKey(next)]) {
      const target = this.career.nextMedal(next);
      return { id: 'next', label: 'NEXT EVENT', hint: `${modeLabel(next)}${target ? ` · ${target.text} for your first medal` : ''}`, modeId: next };
    }
    return { id: 'roam', label: 'FREE ROAM', hint: 'Free roam the mountain, or pick a race from Garage & Events' };
  }

  startChallenge() {
    const challenge = this.challenge;
    if (!challenge || !this.beginRun(challenge.mode)) { this.beginRun('roam'); return; }
    const target = this.challengeTarget(challenge);
    if (target) this.hud.toast(`Beat ${challenge.by ? `${challenge.by}’s` : 'the'} ${target}`, 'info');
  }

  pause() {
    if (this.state !== 'running' && this.state !== 'countdown') return;
    if (!this.editor?.active) this.platform?.gameplayStop();
    this.pausedFrom = this.state;
    this.state = 'paused';
    this.input.setTouchStaged?.(false);
    this.input.setDrivingEnabled(false);
    this.audio.silence();
    if (!this.editor?.active) this.hud.showPause(this.mode.id === 'drift' ? 'The clock and your combo are frozen.' : '');
  }

  resume() {
    if (this.state !== 'paused') return;
    // An ad or an iOS interruption can leave the AudioContext suspended; this click is a fresh gesture.
    this.audio.unlock();
    this.state = this.pausedFrom || 'running';
    if (this.state === 'running' && !this.editor?.active) this.platform?.gameplayStart();
    if (!this.editor?.active && this.session && !this.meta.room) this.meta.joinRoom(this.mode.id);
    this.hud.showRace();
    this.input.setDrivingEnabled(this.state === 'running');
    if (this.state === 'countdown') this.input.setTouchStaged?.(true);
  }

  finish(result) {
    this.state = 'finished';
    this.platform?.gameplayStop();
    this.input.setDrivingEnabled(false);
    this.audio.finish();
    saveRecords(this.records, this.map.id);
    this.hud.setRecords(this.records);
    this.hud.setCountdown('');
    this.adventure?.finishRace();
    const meeting = this.mode?.id === 'apex-meeting' ? this.apexMeeting : null;
    meeting?.finish();
    const rewards = meeting ? null : this.meta.finish(result);
    this.hud.setDriving?.(false, 'finish');
    this.lesson?.stopRun();
    const versus = compareChallenge(this.challenge, { mapId: this.map.id, modeId: this.mode?.id, time: result?.time, score: result?.score });
    track('finish', {
      map: this.map.id, mode: this.mode?.id, medal: rewards?.medal?.tier || null, record: Boolean(result?.isRecord),
      xp: rewards?.xpGained ?? null, level: this.career.levelInfo?.().level ?? null, ...(versus ? { challenge: versus.beat ? 'beat' : 'missed' } : {}),
    });
    endRun();
    if (versus) {
      const who = this.challenge.by ? `${this.challenge.by}’s` : 'the';
      const target = this.challengeTarget();
      if (versus.beat) {
        this.hud.toast(`You beat ${who} ${target}. Share it back.`, 'good');
        storeChallenge(null);
        this.challenge = null;
      } else {
        const gap = this.challenge.time != null ? `${Math.abs(versus.gap).toFixed(2)} s` : `${Math.round(Math.abs(versus.gap)).toLocaleString('en-US')} pts`;
        this.hud.toast(`${who[0].toUpperCase()}${who.slice(1)} ${target} still stands: ${gap} to find`, 'info');
      }
    }
    if (result?.isRecord || rewards?.medal?.tier === 'gold') {
      this.platform?.happytime();
    }
    // A record, a new medal or a level-up is where a player decides to keep going: no interstitial straight after.
    if (result?.isRecord || rewards?.medal?.isNew || (rewards?.after?.level ?? 0) > (rewards?.before?.level ?? 0)) {
      this.platform?.suppressNextAd?.();
    }
    this.hud.showFinish(result, rewards, { inParty: Boolean(this.partyRace?.inParty && this.partyRace?.state), askName: this.career.needsName, canReplay: Boolean(this.meta.lastRunGhost?.count) });
    meeting?.showClassification();
    this.partyRace?.onFinish(result);
    this.cameraRig.startBlend();
    this.startFinishReplay(this.meta.lastRunGhost, result?.laps);
  }

  maybeShowMidgameAd(action) {
    if (this.state === 'finished') {
      this.audio.silence();
      this.platform.requestMidgameAd({
        onStart: () => {
          this.audio.setAdMuted(true);
        },
        onFinish: () => {
          this.audio.setAdMuted(false);
          action();
        },
      });
      return;
    }
    action();
  }

  respawn() {
    if (!this.session || this.state !== 'running') return;
    const bridge = this.world.bridge;
    const cut = this.world.washout;
    const loc = cut && this.world.locate(this.vehicle.getState().position.x, this.vehicle.getState().position.z, this.location);
    const retryJump = cut && (cut.missed || (loc.roadId === 0 && inWashout(loc.s)));
    const pose = retryJump ? this.world.getSpawn('loop', WASHOUT.retry, this.pose) : bridge?.falling || bridge?.loaded
      ? this.world.getSpawn('loop', BRIDGE.recovery, this.pose)
      : this.adventure?.recoveryPose(this.pose) ?? this.session.getRespawnPose(this.pose);
    bridge?.reset();
    cut?.reset();
    this.vehicle.teleport(pose);
    this.session.addRespawn();
    if (!this.editorDrive) this.meta.respawn(this.session.hud.elapsed, this.vehicle.getState());
    this.drift.reset({ preserveBank: true });
    this.damage.repair();
    this.cameraRig.snap();
    this.audio.respawn();
    this.stuckTimer = 0;
    if (!this.slogan()) this.hud.toast('Back on the road', 'warn');
  }

  /**
   * Phones: go fullscreen and hold landscape when a drive starts (racing needs the width). Android
   * Chrome allows the orientation lock only in fullscreen; iOS Safari has neither, so the HUD's
   * "turn your phone" prompt covers it. Must run inside the tap that started the drive.
   */
  enterMobileLandscape() {
    if (!globalThis.matchMedia?.('(pointer: coarse)').matches || document.fullscreenElement) return;
    const request = document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    request?.then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  }

  // ---------------------------------------------------------------- per-frame

  handleGlobalInput(input) {
    if (input.fullscreen) this.toggleFullscreen();
    if (input.mute) {
      // Saved with the settings so a reload stays quiet.
      const muted = !this.settings.muted;
      this.settings = { ...this.settings, muted };
      saveSettings(this.settings);
      this.audio.setMuted(muted);
      this.hud.toast(muted ? 'Sound muted · M to unmute' : 'Sound on', 'info');
    }
    if (input.debug) {
      this.debugVisible = !this.debugVisible;
      this.hud.setDebugVisible(this.debugVisible);
    }
    if (input.pause) {
      if (this.state === 'replay') this.stopReplay();
      else if (this.state === 'paused') this.resume();
      else this.pause();
    }
    if (this.state !== 'running' && this.state !== 'countdown') return;
    if (input.camera) this.cameraRig.cycle();
    if (input.headlights) {
      // The lamp switch: off, dipped (low) beam, main (high) beam.
      this.headlightsWanted = this.car.cycleHeadlights();
      this.hud.toast(['Headlights off', 'Low beam', 'High beam'][this.headlightsWanted], 'info');
      this.audio.ui();
    }
    if (input.neon) {
      if (this.car.hasNeon) {
        this.car.setNeon({ on: !this.car.neonWanted });
        this.hud.toast?.(this.car.neonWanted ? 'Underglow on' : 'Underglow off');
      } else {
        this.hud.toast?.('No underglow fitted. Pick a neon colour in the Garage');
      }
      this.audio.ui();
    }
    if (input.respawn) this.respawn();
    if (input.transmission) {
      const transmission = this.settings.transmission === 'auto' ? 'manual' : 'auto';
      this.applySettings({ ...this.settings, transmission });
      this.hud.toast(transmission === 'manual' ? 'Manual gearbox (Q / E)' : 'Automatic gearbox', 'info');
    }
  }

  updateCountdown(dt) {
    // A shared start time follows the wall clock (it keeps counting through a pause or a slow frame).
    if (this.countdownStartAt !== null && this.countdownStartAt !== undefined) this.countdown = (this.countdownStartAt - Date.now()) / 1000;
    else this.countdown -= dt;
    const shown = this.countdown > 0 ? String(Math.ceil(this.countdown)) : 'GO';
    if (shown !== this.countdownShown) {
      this.countdownShown = shown;
      this.hud.setCountdown(shown);
      this.audio.countdown(shown === 'GO' ? 'GO' : Number(shown));
    }
    if (this.countdown <= 0) {
      this.state = 'running';
      if (!this.editorDrive) this.platform?.gameplayStart(); // CrazyGames: gameplay starts at GO, not during the countdown
      this.goTimer = 0.9;
      this.input.setDrivingEnabled(true);
    }
    const state = this.vehicle.step(dt, HOLD);
    this.sendNetState(state, false, false);
    return state;
  }

  /** Tell other players where we are (the client rate-limits itself to ~6 Hz, 1 Hz when parked). */
  sendNetState(state, boosting, drifting) {
    if (this.editorDrive) return;
    const extras = this.netExtras;
    extras.braking = state.brake > 0.05;
    extras.boosting = boosting;
    extras.drifting = drifting;
    this.net.sendState(state, extras, performance.now());
  }

  updateRunning(dt, input) {
    const controls = this.controls;
    const car = getCar(this.carId);
    const upgrades = this.career?.carUpgrades?.(this.carId);
    const nitroStats = effectiveNitroStats(CONFIG.nitro, upgrades);
    const meeting = this.mode?.id === 'apex-meeting' ? this.apexMeeting : null;
    // GT racing rules on the weekend: no nitrous.
    const boosting = !meeting?.gt && hasCarNitro(car, upgrades) && input.boost && input.throttle > 0.1 && this.nitro > 0.5;
    // Crash damage: a crushed nose loses power, bent front suspension pulls to one side.
    controls.throttle = input.throttle * this.damage.powerFactor;
    controls.brake = input.brake;
    controls.steer = clamp(input.steer + this.damage.steerPull, -1, 1);
    controls.handbrake = input.handbrake;
    controls.boost = boosting;
    controls.shift = input.shift;
    meeting?.inputs(controls, this.vehicle.getState()); // pit limiter and flag speed caps

    const bridge = this.world.bridge;
    if (bridge) {
      const wasLoaded = bridge.loaded;
      bridge.step(dt, this.vehicle.getState(), controls);
      if (bridge.loaded && !wasLoaded) this.hud.toast('Loose planks · ease off and steer straight', 'warn');
      if (bridge.broken && !bridge.dropTime) this.hud.toast('The ropes gave way!', 'warn');
    }
    const state = this.vehicle.step(dt, controls);
    if (this.world.adventure) {
      const note = this.world.adventure.update(dt, state);
      if (note) this.hud.toast(note, 'info');
    }
    if (this.world.washout) {
      const note = this.world.washout.update(dt, state);
      if (note) this.hud.toast(note, 'info');
      if (this.world.washout.fallTime > 0.55) {
        this.respawn();
        this.hud.toast('Short landing · build speed on the run-up', 'warn');
        return this.vehicle.getState();
      }
    }
    const drift = this.drift.update(dt, state, controls);
    // Drift clipping zones across mountain, Fujimi, city, jungle, hollow & GP courses.
    const clip = this.scenery.clipZone?.(state, drift) || this.checkCourseClips(state, drift);
    if (clip) {
      this.drift.score += clip.bonus;
      this.hud.flashStyleCallout?.({ kind: 'clip', label: clip.name.toUpperCase(), bonus: clip.bonus });
      this.career?.onClip?.();
      this.audio.stylePing?.('transition');
      if (this.fujimiClipsHit && this.scenery.zones) {
        this.fujimiClipsHit.add(clip.name);
        if (this.fujimiClipsHit.size >= this.scenery.zones.length) this.meta?.career?.onFujimiAllClips?.();
      }
    }
    this.checkCourseTraps(state);

    const pass = this.traffic?.update(this.session.hud.elapsed, state);
    if (pass === 'nearMiss') {
      // Near miss: points into the running drift (or straight into the bank), combo kept alive, a nitro top-up.
      if (drift.active) this.drift.score += NEAR_MISS_BONUS;
      else this.drift.bank += NEAR_MISS_BONUS;
      if (this.drift.comboTimer > 0) this.drift.comboTimer = this.drift.comboWindow;
      this.nitro = Math.min(nitroStats.capacity, this.nitro + 15);
      this.hud.flashStyleCallout?.({ kind: 'nearMiss', label: 'NEAR MISS', bonus: NEAR_MISS_BONUS });
      this.audio.stylePing?.('transition');
      this.career?.onNearMiss?.();
    } else if (pass === 'crash') {
      const speed = state.speed;
      this.vehicle.velocity.multiplyScalar(0.35);
      const hit = this.traffic.lastHit;
      if (hit) {
        // Push apart and dent the side that met the traffic car.
        let nx = state.position.x - hit.x;
        let nz = state.position.z - hit.z;
        const n = Math.hypot(nx, nz) || 1;
        nx /= n; nz /= n;
        this.vehicle.velocity.x += nx * 3;
        this.vehicle.velocity.z += nz * 3;
        this.damage.hit({
          ...state,
          impact: Math.max(8, speed * 0.6),
          impactPoint: { x: state.position.x - nx * 1.2, y: state.position.y, z: state.position.z - nz * 1.2 },
          impactNormal: { x: nx, z: nz },
        });
      }
      if (drift.active) this.drift.endDrift('wipeout');
      this.effects.sparkShower(state, 24, 1.4);
      this.hud.toast('Crashed into traffic · combo lost', 'warn');
    }

    if (drift.styleEvent) {
      this.hud.flashStyleCallout?.(drift.styleEvent);
      this.audio.stylePing?.(drift.styleEvent.kind);
      if (drift.styleEvent.kind === 'wallTap') {
        this.effects.sparkShower(state, 16, 1.1);
        this.nitro = Math.min(nitroStats.capacity, this.nitro + 12);
      }
    }

    if (boosting) this.nitro = Math.max(0, this.nitro - nitroStats.drainPerSecond * dt);
    else this.nitro = Math.min(nitroStats.capacity, this.nitro + (nitroStats.refillPerSecond + (drift.active ? nitroStats.driftRefill : 0)) * dt);

    // No toast per drift: the combo meter already shows the banked points and a wipeout.

    const events = this.session.update(dt, state, drift);
    if (meeting) meeting.update(dt, state);
    else this.apexPractice?.update(dt,state);
    for (let i = 0; i < events.length; i += 1) this.handleSessionEvent(events[i]);
    if (this.state === 'running' && !this.editorDrive) this.meta.frame(dt, state, drift, this.session.hud.elapsed, this.cameraRig.camera, this.session.hud);

    this.effects.emit(dt, state);
    this.damage.update(dt, state);
    if (state.impact > 9) this.slogan();
    this.sendNetState(state, boosting, drift.active);
    if(this.state==='running' && !this.editorDrive)this.adventure?.update(dt,state,drift);
    this.audioFlags.drifting = drift.active;
    this.audioFlags.boosting = boosting;
    this.audio.update(dt, state, this.audioFlags);
    if (state.shifted) {
      this.audio.shift();
      // Upshift at the redline: camera tilt.
      if (gearRank(state.gear) > gearRank(this.lastGear) && this.lastRpmN > 0.9) this.cameraRig.shiftKick?.(1);
    }
    this.lastGear = state.gear;
    this.lastRpmN = state.rpmMax > 0 ? state.rpm / state.rpmMax : 0;
    if(this.state==='running')this.adventure?.checkBounds(dt,state);
    this.checkStuck(dt, state);
    return state;
  }

  handleSessionEvent(event) {
    if (event.type === 'gateMissed') this.hud.toast('Missed a checkpoint off track · run will not count', 'warn');
    if (event.type === 'apexLimit') this.hud.toast('Track limits · lap invalid' + (event.penalty ? ' · +' + event.penalty + ' s total' : ''), 'warn');
    if (!this.editorDrive) this.meta.sessionEvent(event);
    if (event.type === 'checkpoint') {
      this.audio.checkpoint();
      const split = Number.isFinite(event.split) ? event.split : null;
      if (this.hud.showCheckpoint) {
        this.hud.showCheckpoint({ index: event.index, total: event.total, split, label: this.world.apex && (event.index===3 || event.index===7) ? 'SECTOR '+(event.index===3?1:2) : 'CHECKPOINT', km: this.distanceToNextGate(event) });
      } else {
        this.hud.toast(`Checkpoint ${event.index + 1}/${event.total}${split === null ? '' : `  ${formatDelta(split)}`}`, split !== null && split > 0 ? 'warn' : 'good');
      }
    } else if (event.type === 'lap') {
      this.audio.checkpoint();
      this.hud.toast(`Lap ${event.lap}  ${formatTime(event.time)}${event.isBest ? '  best lap' : ''}`, 'good');
    } else if (event.type === 'finish') {
      this.finish(event.result);
    }
  }

  /** Kilometres from the car to the next gate (or the finish) along the route, for the milestone. */
  distanceToNextGate(event) {
    const route = this.session.route;
    const road = this.world.roads[route.roadId];
    const gates = route.checkpoints;
    const nextS = event.index + 1 < gates.length ? gates[event.index + 1] : route.finishS;
    const position = this.vehicle.getState().position;
    const here = this.world.locate(position.x, position.z, this.location, route.roadId, position.y).s;
    let metres = (nextS - here) * route.direction;
    if (route.closed) metres = ((metres % road.length) + road.length) % road.length;
    return Math.max(0, metres) / 1000;
  }

  /** A BRO-style slogan board: free roam only, at most every 45 s, so it stays a treat rather than noise. */
  slogan() {
    const now = performance.now();
    if (!this.hud.showSlogan || this.mode?.id !== 'roam' || now - (this.lastSlogan || -Infinity) < 45000) return false;
    this.lastSlogan = now;
    this.hud.showSlogan();
    return true;
  }

  /** Put the car back on the road if it ends up on its roof, in the lake, or far out of bounds. */
  checkStuck(dt, state) {
    const drowned = state.position.y < this.world.waterAt(state.position.x,state.position.z) - 0.9;
    const flipped = state.upsideDown && state.speed < 3;
    if (drowned || flipped) this.stuckTimer += dt;
    else this.stuckTimer = 0;
    if (this.stuckTimer > (drowned ? 1.2 : 2.2) && this.state === 'running') this.respawn();
  }

  updateHud(state) {
    const frame = this.hudFrame;
    const session = this.session;
    frame.speedKmh = state.speedKmh;
    frame.gear = state.gear;
    frame.rpm = state.rpm;
    frame.rpmMax = state.rpmMax;
    frame.throttle = state.throttle;
    frame.brake = state.brake;
    const upgrades = this.career?.carUpgrades?.(this.carId);
    const cap = Math.max(1, this.nitroCapacity || effectiveNitroStats(CONFIG.nitro, upgrades).capacity);
    const gtRules = this.mode?.id === 'apex-meeting' && this.apexMeeting?.gt;
    frame.boost = !gtRules && hasCarNitro(getCar(this.carId), upgrades) ? (this.nitro / cap) * 100 : null; // null: this car has no nitrous
    frame.boosting = state.boosting;
    frame.ghostDelta = this.meta?.ghostDelta ?? null;
    frame.surface = SURFACE_PROPS[state.surface]?.name || 'asphalt';
    frame.position.x = state.position.x;
    frame.position.z = state.position.z;
    frame.heading = Math.atan2(state.forward.x, -state.forward.z);
    frame.altitude = this.world.displayAltitude(state.position.y);
    const location = this.world.locate(state.position.x, state.position.z, this.location, -1, state.position.y);
    if (location.roadId >= 0 && location.distance < location.halfWidth + 6) {
      const along = location.tx * state.forward.x + location.tz * state.forward.z;
      frame.grade = location.grade * 100 * (along >= 0 ? 1 : -1);
    } else {
      frame.grade = (state.forward.y / Math.max(0.2, Math.hypot(state.forward.x, state.forward.z))) * 100;
    }
    frame.drift = this.drift.snapshot();
    frame.session = session ? session.hud : null;
    frame.camera = this.cameraRig.label;
    if (this.debugVisible) {
      const info = this.renderer.info.render;
      frame.debug = `${this.fps.toFixed(0)} fps   ${info.calls} calls   ${(info.triangles / 1000).toFixed(0)}k tris\n`
        + `state ${this.state}   mode ${this.mode.id}\n`
        + `pos ${state.position.x.toFixed(0)}, ${state.position.y.toFixed(1)}, ${state.position.z.toFixed(0)}\n`
        + `speed ${state.speedKmh.toFixed(1)} km/h   slip ${(state.slipAngle * 57.3).toFixed(1)} deg\n`
        + `wheels ${state.wheelsOnGround}   surface ${frame.surface}   g ${state.gLong.toFixed(2)} / ${state.gLat.toFixed(2)}`;
    }
    if (session) this.hud.update(frame);
  }

  onFrame(now) {
    // No frames over a map that is being torn down or built (switchMap restarts the loop when done).
    if (this.contextLost || this.switching) {
      this.frameHandle = null;
      return;
    }
    this.frameHandle = requestAnimationFrame(this.onFrame);
    const rawMs = now - this.lastTime;
    const dt = clamp(rawMs / 1000, 0, 0.1);
    this.lastTime = now;
    if (this.usesDynamicResolution() && stepRenderScale(this.renderScale, rawMs)) this.applyPixelRatio();
    if (dt > 0) this.fps += (1 / dt - this.fps) * 0.05;
    const editorEditing = Boolean(this.editor?.active && !this.editor.driving);
    if (this.editor?.active) this.editor.frame(dt);

    const input = this.input.update();
    this.handleGlobalInput(input);
    this.adventure?.visibility();
    this.apexMeeting?.visibility();

    let state;
    const paused = this.state === 'paused';
    if (this.state === 'running') {
      state = this.updateRunning(dt, input);
      this.sampleAutoQuality(dt);
      this.tickHowTo(dt, state);
    }
    else if (this.state === 'countdown') state = this.updateCountdown(dt);
    else if (this.state === 'replay') state = this.updateReplay(this.replay, dt);
    else if (paused) state = this.vehicle.getState();
    else state = this.vehicle.step(dt, HOLD);
    // Behind the results: the lap just driven, once the short pause after the finish is over.
    const finishReplay = this.state === 'finished' && this.finishReplay && (this.finishReplay.delay -= dt) <= 0 ? this.finishReplay : null;
    if (finishReplay) state = this.updateReplay(finishReplay, dt);

    if (this.goTimer > 0) {
      this.goTimer -= dt;
      if (this.goTimer <= 0) this.hud.setCountdown('');
    }
    // The loading screen is opaque: drawing the world under it only costs frames. The live title is the exception.
    if (this.hud.loadingActive && !this.hud.titleLive) return;

    this.car.setInteriorView(!editorEditing && this.cameraRig.mode === 'cockpit' && (this.state === 'running' || this.state === 'countdown' || paused));
    this.car.sync(state, dt);
    // While the editor is open in Edit Mode the independent editor camera owns the view; gameplay
    // camera logic must not fight it. Test Drive sets editor.driving, which restores the rig.
    if (!editorEditing) {
      if (this.state === 'menu') {
        if (this.hud.isGarageShowcaseActive?.()) {
          if (!this.garageOrbit.dragging) this.garageOrbit.yaw += dt * 0.09;
          const baseYaw = Math.atan2(state.forward.x, -state.forward.z);
          this.cameraRig.showcase(dt, state.position, {
            baseYaw,
            yawOffset: this.garageOrbit.yaw,
            pitchOffset: this.garageOrbit.pitch,
          });
        } else {
          this.cameraRig.orbit(dt, state.position, { radius: 11, height: 3.4, speed: 0.1 });
        }
      } else if (finishReplay) this.aimReplayCamera(finishReplay, dt, this.hud.screen === 'finish' ? 0.32 : 0);
      else if (this.state === 'finished') this.cameraRig.orbit(dt, state.position, { radius: 8, height: 2.6, speed: 0.22 });
      else if (this.state === 'replay') this.aimReplayCamera(this.replay, dt);
      else if (!paused) this.cameraRig.follow(dt, state, input);
    }

    if(this.world.apex && !editorEditing)this.renderer.toneMappingExposure=this.atmosphere.preset.exposure;
    const photoCamera=editorEditing?null:(this.apexMeeting?.photoCamera() || this.adventure?.previewCamera?.(state));
    const camera = editorEditing ? this.editor.camera : (photoCamera || this.cameraRig.camera);
    if(this.map.id==='tokyo' && !editorEditing)this.renderer.toneMappingExposure=this.atmosphere.preset.exposure*(photoCamera?Number(this.adventure.exposure.value):1);
    if (!editorEditing && this.state !== 'running') this.meta.idle(camera, state.position);
    if (!paused) this.remotePlayers.update(dt, camera, performance.now());
    underglowFrame.begin();
    underglowFrame.push(this.car.model);
    this.remotePlayers.pushUnderglow(underglowFrame, camera.position);
    underglowFrame.end();
    if (!paused) {
      this.effects.update(dt);
      this.water.update(dt, camera);
    }
    this.effects.setLight(this.atmosphere.ambientColor);
    this.effects.setViewport(this.renderer.domElement.height, camera.fov);
    this.atmosphere.update(paused ? 0 : dt, camera, state.position);
    this.terrain?.update(camera);
    this.scenery.update(camera.position, paused ? 0 : dt, this.atmosphere.isNight, state.position, camera);
    const propDt = paused ? 0 : dt;
    for (const clips of this.courseClips) clips.update(propDt);
    for (const traps of this.courseTraps) traps.update(propDt);
    this.landmarks?.update?.(camera);
    this.roads.jungle?.update(camera.position);
    if (this.state !== 'replay') this.updateHud(state);
    // The weekend's depth-of-field photo renders itself; everything else draws normally.
    if (!this.apexMeeting?.renderPhoto(camera)) this.renderer.render(this.scene, camera);
    // Bloom and the speed blur each cost a full-frame copy + passes: drop them while dynamic resolution
    // is already cutting pixels.
    const blurAffordable = !this.usesDynamicResolution() || this.renderScale.scale >= 1;
    if (blurAffordable) this.liveBloom?.apply();
    if (this.state === 'running' && this.settings.motionBlur && blurAffordable && !photoCamera) {
      this.speedBlur.render(this.renderer, camera, state, this.cameraRig.mode === 'cockpit');
    }
    if (this.frameCaptures?.length) this.flushFrameCaptures();
  }

  /**
   * Resolve with a 2D copy of the next rendered frame (the share card's backdrop), or null if no frame comes
   * (hidden tab, lost context). The copy must happen right after render: WebGL clears the buffer once shown.
   */
  captureFrame(maxWidth = 1600) {
    return new Promise((resolve) => {
      const entry = { resolve, maxWidth };
      (this.frameCaptures ||= []).push(entry);
      setTimeout(() => {
        const i = this.frameCaptures.indexOf(entry);
        if (i >= 0) { this.frameCaptures.splice(i, 1); resolve(null); }
      }, 1500);
    });
  }

  flushFrameCaptures() {
    const source = this.renderer.domElement;
    for (const { resolve, maxWidth } of this.frameCaptures.splice(0)) {
      try {
        const scale = Math.min(1, maxWidth / source.width);
        const copy = document.createElement('canvas');
        copy.width = Math.round(source.width * scale);
        copy.height = Math.round(source.height * scale);
        copy.getContext('2d').drawImage(source, 0, 0, copy.width, copy.height);
        resolve(copy);
      } catch {
        resolve(null);
      }
    }
  }

  /** The drift-school coach (src/game/driftLesson.js) on a new player's first runs. */
  startHowTo() {
    const on = Boolean(this.lesson?.startRun());
    if (on) {
      this.hud.setCoachStep?.(this.lesson.step);
      track('lesson_show', { step: LESSON_STEPS[this.lesson.step]?.id, runs: this.lesson.runs, mode: this.mode?.id });
    }
    this.hud.showHowTo(on);
  }

  tickHowTo(dt, state) {
    if (!this.lesson?.showing) return;
    const change = this.lesson.update(state, this.drift.snapshot());
    if (!change) return;
    track(change.done ? 'lesson_done' : 'lesson_step', { step: LESSON_STEPS[change.step].id, runs: this.lesson.runs });
    this.audio.ui?.();
    this.hud.setCoachStep?.(this.lesson.step);
    if (change.done) {
      this.lesson.stopRun();
      setTimeout(() => { if (!this.disposed && !this.lesson.showing) this.hud.showHowTo(false); }, 2600);
    }
  }

  /** The graphics preset (settings.quality, or the level Auto resolved to) applied to every view. */
  applyQuality() {
    const quality = getQualityPreset(this.settings.quality, this.autoQuality);
    this.speedBlur.uniforms.economical.value = quality.shadowMapSize === 0;
    this.applyPixelRatio(quality);
    const shadows = quality.shadowMapSize > 0;
    if (this.renderer.shadowMap.enabled !== shadows) {
      this.renderer.shadowMap.enabled = shadows;
    }
    underglowFrame.setMaxCars(quality.underglowCars ?? 6);
    this.setLiveBloom(quality.bloom === true);
    this.terrain?.setQuality?.(quality);
    this.scenery?.setQuality?.(quality);
    this.roads?.setQuality?.(quality);
    this.landmarks?.setQuality?.(quality);
    this.atmosphere?.setQuality?.(quality);
    this.effects?.setQuality?.(quality);
    this.car?.setQuality?.(quality);
    this.remotePlayers?.setQuality?.(quality);
    // Fujimi's Mount Fuji stands 3.4 km out: keep it inside the far plane on Low too.
    this.cameraRig?.setQuality?.(this.map?.id === 'fujimi' ? { ...quality, farClip: Math.max(quality?.farClip ?? 0, 5200) } : quality);
    if (!shadows || this.autoQuality === 'Low' || this.settings.quality === 'Low') {
      const keep = new Set([this.carId, ...(this.remotePlayers?.cars ? Array.from(this.remotePlayers.cars.values(), (e) => e.carId) : [])]);
      trimCarModels(keep);
    }
  }

  /** High/Ultra glow on lights and neon (render/LiveBloom.js). Loaded on first use; off on Low/Medium. */
  setLiveBloom(on) {
    if (!on) {
      this.bloomWanted = false;
      this.liveBloom?.dispose();
      this.liveBloom = null;
      return;
    }
    if (this.liveBloom || this.bloomWanted) return;
    this.bloomWanted = true;
    import('../render/LiveBloom.js').then(({ LiveBloom }) => {
      if (!this.bloomWanted || this.liveBloom || this.disposed) return;
      this.liveBloom = new LiveBloom(this.renderer);
      this.liveBloom.setNight(Boolean(this.atmosphere?.isNight));
      this.onResize();
    }).catch((error) => {
      this.bloomWanted = false;
      console.warn('[bloom] unavailable', error);
    });
  }

  usesDynamicResolution() {
    return this.settings.quality === 'Auto' ||
      (this.map.id === 'apex' && ['Low','Medium'].includes(this.settings.quality));
  }

  /** Preserve the native interface while reducing the 3D buffer under sustained load. */
  applyPixelRatio(quality = getQualityPreset(this.settings.quality, this.autoQuality)) {
    const scale = this.usesDynamicResolution() ? this.renderScale.scale : 1;
    const dpr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, quality.pixelRatio) * scale);
    if (Math.abs(this.renderer.getPixelRatio() - dpr) < 1e-3) return;
    this.renderer.setPixelRatio(dpr);
    this.onResize();
  }

  /**
   * Auto quality: average the frame rate over sampling windows of driving and step down smoothly
   * when sustained FPS drops under 40 fps (or two steps if critically slow < 22 fps). Stalls
   * over 0.25 s (tab switches, loading hitches) are ignored.
   */
  sampleAutoQuality(dt) {
    if (this.settings.quality !== 'Auto' || dt > 0.25 || dt <= 0) return;
    const sample = this.autoSample;
    // Resolution drops first; the preset only steps down once resolution is already at its floor.
    if (this.renderScale.scale > RENDER_SCALE.min) {
      sample.time = 0;
      sample.frames = 0;
      return;
    }
    sample.time += dt;
    sample.frames += 1;
    if (sample.time < 3.5) return;
    const avgFps = sample.frames / sample.time;
    let next = nextAutoQuality(this.autoQuality, avgFps);
    if (avgFps < 22) next = nextAutoQuality(next, avgFps);
    sample.time = 0;
    sample.frames = 0;
    if (next === this.autoQuality) return;
    this.autoQuality = next;
    this.renderScale = createRenderScale();
    this.applyQuality();
    this.onResize();
    this.hud.toast(`Graphics lowered to ${next} for smoother driving`, 'info');
  }

  onResize() {
    const width = Math.max(1, this.root.clientWidth || window.innerWidth);
    const height = Math.max(1, this.root.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height, false);
    this.liveBloom?.setSize();
    this.cameraRig?.resize(width, height);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameHandle);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    window.visualViewport?.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibility);
    for (const clips of this.courseClips) clips.dispose?.();
    for (const traps of this.courseTraps) traps.dispose?.();
    if (this.onContextLost) this.canvas?.removeEventListener('webglcontextlost', this.onContextLost);
    if (this.onContextRestored) this.canvas?.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.platform?.dispose();
    this.input?.destroy();
    this.meta?.dispose();
    this.partyRace?.dispose();
    this.remotePlayers?.dispose();
    this.net?.dispose();
    this.adventure?.dispose();
    this.apexMeeting?.dispose();
    this.audio?.dispose();
    this.damage?.dispose();
    this.speedBlur?.dispose();
    this.liveBloom?.dispose();
    this.effects?.dispose();
    this.car?.dispose();
    this.scenery?.dispose();
    this.roads?.dispose();
    this.water?.dispose();
    this.terrain?.dispose();
    this.atmosphere?.dispose();
    this.hud?.destroy();
    this.renderer?.dispose();
    this.canvas?.remove();
  }
}
