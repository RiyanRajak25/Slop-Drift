import {
  badge, button, clear, el, fieldRow, icon, iconButton, select, slider, toast, toggle,
} from '../core/dom.js';
import { TIME_OF_DAY } from '../../config.js';
import { CAMERA_MODES } from '../../render/CameraRig.js';

const clone = (value) => JSON.parse(JSON.stringify(value ?? {}));

function getPath(object, path) {
  let current = object;
  for (const key of path) {
    if (!current || typeof current !== 'object') return undefined;
    current = current[key];
  }
  return current;
}

function setPath(object, path, value) {
  let current = object;
  for (let i = 0; i < path.length - 1; i += 1) {
    const key = path[i];
    if (!current[key] || typeof current[key] !== 'object') current[key] = {};
    current = current[key];
  }
  current[path[path.length - 1]] = value;
  return object;
}

const TIME_LABELS = { dawn: 'Dawn', day: 'Day', sunset: 'Sunset', night: 'Night' };
const CAMERA_LABELS = { chase: 'Chase', far: 'Far chase', hood: 'Hood', cockpit: 'Cockpit' };

const VEHICLE_FIELDS = [
  { key: 'peakTorque', path: ['drivetrain', 'peakTorque'], label: 'Peak torque', min: 150, max: 600, step: 5, unit: 'N·m' },
  { key: 'finalDrive', path: ['drivetrain', 'finalDrive'], label: 'Final drive', min: 2.5, max: 5.5, step: 0.05, unit: ':1' },
  { key: 'springFront', path: ['suspension', 'springFront'], label: 'Spring front', min: 20000, max: 100000, step: 500, unit: 'N/m' },
  { key: 'springRear', path: ['suspension', 'springRear'], label: 'Spring rear', min: 20000, max: 100000, step: 500, unit: 'N/m' },
  { key: 'antiRollFront', path: ['suspension', 'antiRollFront'], label: 'Anti-roll front', min: 5000, max: 60000, step: 500, unit: 'N/m' },
  { key: 'antiRollRear', path: ['suspension', 'antiRollRear'], label: 'Anti-roll rear', min: 5000, max: 60000, step: 500, unit: 'N/m' },
  { key: 'mu', path: ['tire', 'mu'], label: 'Tyre grip μ', min: 0.6, max: 1.8, step: 0.01, unit: '' },
  { key: 'maxForce', path: ['brakes', 'maxForce'], label: 'Brake force', min: 8000, max: 30000, step: 250, unit: 'N' },
];

/**
 * Bottom dock: prop library, environment, vehicle, camera and diagnostics. Every control writes to
 * the editor's semantic override object, applies live to the running game, and commits one history
 * entry when a drag ends.
 */
export class DockPanels {
  constructor({ editor }) {
    this.editor = editor;
    this.game = editor.game;
    this.tab = 'assets';
    this.collisionVisible = true;
    this.gridVisible = true;
    this.views = {};
    this.tabButtons = {};
    this.envControls = {};
    this.vehicleControls = {};
    this.cameraControls = {};
    this.metricEls = {};
    this.envBefore = null;
    this.vehicleBefore = null;
    this.cameraBefore = null;
    this.lastSlowRefresh = 0;
    this.root = el('div', { class: 'sds-dock-panels' });

    this.buildTabs();
    this.buildActions();
    this.buildAssets();
    this.buildEnvironment();
    this.buildVehicle();
    this.buildCamera();
    this.buildDiagnostics();
    this.setTab('assets');
    this.syncAll();
  }

  // ---------------------------------------------------------------- shell

  buildTabs() {
    const tabs = [
      ['assets', 'cube', 'Assets'],
      ['environment', 'terrain', 'Environment'],
      ['vehicle', 'car', 'Vehicle'],
      ['camera', 'eye', 'Camera'],
      ['diagnostics', 'grid', 'Diagnostics'],
    ];
    for (const [id, iconName, label] of tabs) {
      const node = el('button', { class: 'sds-dock-tab', type: 'button', title: `${label} tools` },
        icon(iconName, 13),
        el('span', { text: label }),
      );
      node.addEventListener('click', () => this.setTab(id));
      this.editor.shell.dockTabs.insertBefore(node, this.editor.shell.dockActions);
      this.tabButtons[id] = node;
    }
  }

  buildActions() {
    this.gridButton = iconButton('grid', { title: 'Toggle grid (G)', onClick: () => this.toggleGrid(), active: true });
    this.collisionButton = iconButton('layers', { title: 'Toggle collision overlay (C)', onClick: () => this.toggleCollision(), active: true });
    this.editor.shell.dockActions.append(
      this.gridButton,
      this.collisionButton,
      iconButton('focus', { title: 'Frame selection (F)', onClick: () => this.editor.focusSelection() }),
    );
  }

  setTab(id) {
    this.tab = id;
    for (const [key, node] of Object.entries(this.tabButtons)) node.classList.toggle('is-active', key === id);
    for (const [key, node] of Object.entries(this.views)) node.classList.toggle('is-hidden', key !== id);
    if (id === 'diagnostics') this.refreshDiagnostics();
  }

  view(id) {
    const node = el('div', { class: 'sds-dock-view', dataset: { view: id } });
    this.views[id] = node;
    this.root.append(node);
    return node;
  }

  toggleGrid() {
    this.gridVisible = !this.gridVisible;
    this.editor.viewport.setGridVisible(this.gridVisible);
    this.gridButton.classList.toggle('is-active', this.gridVisible);
    this.gridButton.title = this.gridVisible ? 'Hide grid (G)' : 'Show grid (G)';
    this.editor.log(`Grid ${this.gridVisible ? 'shown' : 'hidden'}`);
  }

  toggleCollision() {
    this.collisionVisible = !this.collisionVisible;
    this.editor.viewport.setCollisionVisible(this.collisionVisible);
    this.collisionButton.classList.toggle('is-active', this.collisionVisible);
    this.collisionButton.title = this.collisionVisible ? 'Hide collision overlay (C)' : 'Show collision overlay (C)';
    this.editor.log(`Collision overlay ${this.collisionVisible ? 'shown' : 'hidden'}`);
  }

  // ---------------------------------------------------------------- assets

  buildAssets() {
    const view = this.view('assets');
    const adapter = this.editor.adapter;
    const names = adapter?.landmarks?.propNames?.() ?? [];

    const search = el('input', { class: 'sds-text', type: 'search', placeholder: 'Filter the prop library…', spellcheck: 'false' });
    view.append(el('div', { class: 'sds-dock-toolbar' },
      icon('search', 13),
      search,
      badge(`${names.length} props`, ''),
    ));

    if (!names.length) {
      view.append(el('div', { class: 'sds-empty' },
        el('div', { text: 'No authored prop library on this map.' }),
        el('div', { class: 'sds-note', text: 'Placements are inspect-only here. Switch to Mussoorie from the Map menu to edit buildings.' }),
      ));
      return;
    }

    const grid = el('div', { class: 'sds-asset-grid' });
    for (const name of names) {
      const { w, d } = adapter.landmarks.propFootprint(name);
      const card = el('div', { class: 'sds-asset', dataset: { name: name.toLowerCase() } },
        el('b', { text: name }),
        el('span', { text: `${w.toFixed(1)} × ${d.toFixed(1)} m footprint` }),
        el('div', { class: 'sds-asset-actions' },
          button('Add at target', {
            iconName: 'plus',
            onClick: () => {
              const record = this.editor.addProp(name);
              if (!record) toast(`${name} could not be placed`, 'warn');
            },
            title: 'Add this prop at the editor camera target',
          }),
        ),
      );
      grid.append(card);
    }
    search.addEventListener('input', () => {
      const query = search.value.trim().toLowerCase();
      for (const card of grid.children) card.style.display = !query || card.dataset.name.includes(query) ? '' : 'none';
    });
    view.append(grid, el('div', { class: 'sds-note', text: 'New objects are placed at the editor camera target and stored as patch additions with stable ids.' }));
  }

  // ---------------------------------------------------------------- environment

  buildEnvironment() {
    const view = this.view('environment');
    const at = this.game.atmosphere;
    const preset = at?.preset ?? {};
    const currentTime = this.editor.environment.timeOfDay ?? this.game.settings?.timeOfDay ?? 'day';

    const timeSelect = select({
      value: currentTime,
      options: TIME_OF_DAY.map((id) => ({ value: id, label: TIME_LABELS[id] ?? id })),
      onChange: (value) => this.commitEnvironment('timeOfDay', value),
    });
    this.envControls.timeOfDay = timeSelect;
    view.append(fieldRow('Time of day', timeSelect, 'Applied without saving to the game settings'));

    const current = (key, fallback) => (Number.isFinite(this.editor.environment[key]) ? this.editor.environment[key] : fallback);
    this.envSlider(view, 'exposure', 'Exposure', {
      min: 0.2, max: 2, step: 0.01, value: current('exposure', this.game.renderer?.toneMappingExposure ?? preset.exposure ?? 0.6),
      format: (v) => v.toFixed(2),
    });
    this.envSlider(view, 'fogDensity', 'Fog density', {
      min: 0, max: 0.012, step: 0.0001, value: current('fogDensity', at?.fog?.density ?? preset.fogDensity ?? 0.0003),
      format: (v) => v.toFixed(4),
    });
    this.envSlider(view, 'sunIntensity', 'Sun intensity', {
      min: 0, max: 12, step: 0.1, value: current('sunIntensity', at?.sun?.intensity ?? preset.sunIntensity ?? 5),
      format: (v) => v.toFixed(1),
    });

    view.append(
      el('div', { class: 'sds-actions' },
        button('Reset environment', { iconName: 'undo', onClick: () => this.resetEnvironment(), title: 'Restore the map preset exposure, fog and sun' }),
      ),
      el('div', { class: 'sds-note', text: 'Environment overrides are stored in the patch and reapplied on reload. The map preset is the baseline.' }),
    );
  }

  envSlider(view, key, label, { min, max, step, value, format }) {
    const valueEl = el('span', { class: 'sds-slider-value', text: format(value) });
    const input = slider({
      value, min, max, step,
      onInput: (next) => {
        this.editor.environment[key] = next;
        valueEl.textContent = format(next);
        this.editor.applyEnvironmentToGame();
      },
      onCommit: () => {
        this.editor.commitEnvironment(this.envBefore);
        this.envBefore = null;
      },
    });
    const begin = () => {
      if (!this.envBefore) this.envBefore = { ...this.editor.environment };
    };
    input.addEventListener('pointerdown', begin);
    input.addEventListener('focus', begin);
    input.addEventListener('keydown', begin);
    this.envControls[key] = { input, valueEl, format, get: () => this.editor.environment[key] };
    view.append(el('div', { class: 'sds-slider-row' }, el('span', { class: 'sds-field-label', text: label }), input, valueEl));
  }

  commitEnvironment(key, value) {
    const before = { ...this.editor.environment };
    this.editor.environment[key] = value;
    this.editor.applyEnvironmentToGame();
    this.editor.commitEnvironment(before);
    this.syncEnvironment();
  }

  resetEnvironment() {
    const before = { ...this.editor.environment };
    this.editor.resetEnvironmentToGame();
    this.editor.commitEnvironment(before);
    this.syncEnvironment();
    toast('Environment reset to the map preset', 'info');
  }

  syncEnvironment() {
    const at = this.game.atmosphere;
    const preset = at?.preset ?? {};
    const time = this.envControls.timeOfDay;
    if (time) time.value = this.editor.environment.timeOfDay ?? this.game.settings?.timeOfDay ?? 'day';
    const current = (key, fallback) => (Number.isFinite(this.editor.environment[key]) ? this.editor.environment[key] : fallback);
    const values = {
      exposure: current('exposure', this.game.renderer?.toneMappingExposure ?? preset.exposure ?? 0.6),
      fogDensity: current('fogDensity', at?.fog?.density ?? preset.fogDensity ?? 0.0003),
      sunIntensity: current('sunIntensity', at?.sun?.intensity ?? preset.sunIntensity ?? 5),
    };
    for (const [key, control] of Object.entries(this.envControls)) {
      if (!control?.input || !(key in values)) continue;
      if (document.activeElement !== control.input) control.input.value = values[key];
      control.valueEl.textContent = control.format(values[key]);
    }
  }

  // ---------------------------------------------------------------- vehicle

  buildVehicle() {
    const view = this.view('vehicle');
    view.append(el('div', { class: 'sds-note', text: 'Live tuning for the current car. Values are stored in patch.vehicles and reapplied for Test Drive; production builds never load them.' }));
    for (const field of VEHICLE_FIELDS) {
      const valueEl = el('span', { class: 'sds-slider-value', text: '' });
      const input = slider({
        value: this.vehicleValue(field),
        min: field.min, max: field.max, step: field.step,
        onInput: (next) => {
          setPath(this.editor.vehicles, field.path, next);
          valueEl.textContent = this.vehicleText(field, next);
          this.editor.applyVehicleTuning();
        },
        onCommit: () => {
          this.editor.commitVehicle(this.vehicleBefore);
          this.vehicleBefore = null;
        },
      });
      const begin = () => {
        if (!this.vehicleBefore) this.vehicleBefore = clone(this.editor.vehicles);
      };
      input.addEventListener('pointerdown', begin);
      input.addEventListener('focus', begin);
      input.addEventListener('keydown', begin);
      this.vehicleControls[field.key] = { input, valueEl, field };
      view.append(el('div', { class: 'sds-slider-row' },
        el('span', { class: 'sds-field-label', text: field.label }),
        input,
        valueEl,
      ));
    }
    view.append(
      el('div', { class: 'sds-actions' },
        button('Reset tuning', { iconName: 'undo', onClick: () => this.resetVehicle(), title: 'Return to the car stock + garage tuning' }),
      ),
      el('div', { class: 'sds-note', text: 'Undo/redo covers tuning changes. The editor keeps the stock tuning as its baseline, so resets are exact.' }),
    );
  }

  vehicleValue(field) {
    const override = getPath(this.editor.vehicles, field.path);
    if (Number.isFinite(override)) return override;
    const base = getPath(this.editor.vehicleBaseTuning, field.path);
    if (Number.isFinite(base)) return base;
    const live = getPath(this.game.vehicle?.tuning, field.path);
    return Number.isFinite(live) ? live : field.min;
  }

  vehicleText(field, value) {
    const digits = field.step < 0.1 ? 2 : field.step < 1 ? 2 : 0;
    return `${Number(value).toFixed(digits)}${field.unit ? ` ${field.unit}` : ''}`;
  }

  resetVehicle() {
    const before = clone(this.editor.vehicles);
    this.editor.vehicles = {};
    this.editor.applyVehicleTuning();
    this.editor.commitVehicle(before);
    this.syncVehicle();
    toast('Vehicle tuning reset', 'info');
  }

  syncVehicle() {
    for (const control of Object.values(this.vehicleControls)) {
      const value = this.vehicleValue(control.field);
      if (document.activeElement !== control.input) control.input.value = value;
      control.valueEl.textContent = this.vehicleText(control.field, value);
    }
  }

  // ---------------------------------------------------------------- camera

  buildCamera() {
    const view = this.view('camera');
    const rig = this.game.cameraRig;
    const mode = select({
      value: this.editor.cameras.mode ?? rig?.mode ?? 'chase',
      options: CAMERA_MODES.map((id) => ({ value: id, label: CAMERA_LABELS[id] ?? id })),
      onChange: (value) => this.commitCamera('mode', value),
    });
    this.cameraControls.mode = mode;
    view.append(fieldRow('Test-drive camera', mode, 'Camera mode used while driving the edited world'));

    const fovValue = Number.isFinite(this.editor.cameras.fovOffset) ? this.editor.cameras.fovOffset : 0;
    const fovLabel = el('span', { class: 'sds-slider-value', text: `${fovValue > 0 ? '+' : ''}${fovValue.toFixed(0)}°` });
    const fov = slider({
      value: fovValue, min: -20, max: 20, step: 1,
      onInput: (next) => {
        this.editor.cameras.fovOffset = next;
        fovLabel.textContent = `${next > 0 ? '+' : ''}${next.toFixed(0)}°`;
        this.editor.applyCameraToGame();
      },
      onCommit: () => {
        this.editor.commitCamera(this.cameraBefore);
        this.cameraBefore = null;
      },
    });
    const begin = () => {
      if (!this.cameraBefore) this.cameraBefore = clone(this.editor.cameras);
    };
    fov.addEventListener('pointerdown', begin);
    fov.addEventListener('focus', begin);
    fov.addEventListener('keydown', begin);
    this.cameraControls.fov = { input: fov, label: fovLabel };
    view.append(el('div', { class: 'sds-slider-row' }, el('span', { class: 'sds-field-label', text: 'FOV offset' }), fov, fovLabel));

    const shake = toggle({
      checked: this.editor.cameras.shake !== false,
      label: 'Camera shake',
      onChange: (checked) => this.commitCamera('shake', checked),
    });
    this.cameraControls.shake = shake;
    view.append(fieldRow('Camera shake', shake, 'Impact and shift shake during Test Drive'));

    view.append(
      el('div', { class: 'sds-actions' },
        button('Reset camera', { iconName: 'undo', onClick: () => this.resetCamera(), title: 'Clear the FOV offset and restore shake' }),
      ),
      el('div', { class: 'sds-note', text: 'Camera settings apply to Test Drive. Edit mode always uses the independent editor camera.' }),
      el('div', { class: 'sds-note', text: 'Chase distance and height are still compiled into CameraRig.TUNING in this phase; they are not exposed as live fields yet.' }),
    );
  }

  commitCamera(key, value) {
    const before = clone(this.editor.cameras);
    this.editor.cameras[key] = value;
    this.editor.applyCameraToGame();
    this.editor.commitCamera(before);
    this.syncCamera();
  }

  resetCamera() {
    const before = clone(this.editor.cameras);
    this.editor.cameras = {};
    this.editor.applyCameraToGame();
    this.editor.commitCamera(before);
    this.syncCamera();
    toast('Camera settings reset', 'info');
  }

  syncCamera() {
    if (this.cameraControls.mode) this.cameraControls.mode.value = this.editor.cameras.mode ?? this.game.cameraRig?.mode ?? 'chase';
    const fov = this.cameraControls.fov;
    if (fov) {
      const value = Number.isFinite(this.editor.cameras.fovOffset) ? this.editor.cameras.fovOffset : 0;
      if (document.activeElement !== fov.input) fov.input.value = value;
      fov.label.textContent = `${value > 0 ? '+' : ''}${value.toFixed(0)}°`;
    }
    const shake = this.cameraControls.shake;
    if (shake) {
      const input = shake.querySelector('input');
      if (input) input.checked = this.editor.cameras.shake !== false;
    }
  }

  // ---------------------------------------------------------------- diagnostics

  buildDiagnostics() {
    const view = this.view('diagnostics');
    const metrics = el('div', { class: 'sds-metrics' });
    const metric = (key, label) => {
      const value = el('b', { text: '—' });
      this.metricEls[key] = value;
      metrics.append(el('div', { class: 'sds-metric' }, el('span', { text: label }), value));
    };
    metric('fps', 'FPS');
    metric('calls', 'Draw calls');
    metric('triangles', 'Triangles');
    metric('programs', 'Programs');
    metric('geometries', 'Geometries');
    metric('textures', 'Textures');
    metric('placements', 'Placements');
    metric('proxies', 'Editor proxies');
    metric('collision', 'Collision shapes');
    metric('added', 'Added');
    metric('removed', 'Removed');
    metric('dirty', 'Patch state');

    const rendererInfo = el('div', { class: 'sds-note' });
    const capabilities = el('div', { class: 'sds-dock-group' });
    const overlaps = el('div', { class: 'sds-dock-group' });
    const log = el('div', { class: 'sds-log' });

    view.append(
      metrics,
      el('div', { class: 'sds-actions' },
        button('Toggle grid', { iconName: 'grid', onClick: () => this.toggleGrid() }),
        button('Toggle collision', { iconName: 'layers', onClick: () => this.toggleCollision() }),
        button('Rebuild collision', { iconName: 'refresh', onClick: () => this.rebuildCollision() }),
        button('Refresh', { iconName: 'redo', onClick: () => this.refreshDiagnostics() }),
      ),
      rendererInfo,
      capabilities,
      overlaps,
      el('div', { class: 'sds-dock-group' }, el('h4', { text: 'Session log' }), log),
    );

    this.diagnostics = { rendererInfo, capabilities, overlaps, log };
    this.refreshDiagnostics();
  }

  rebuildCollision() {
    this.editor.viewport.rebuildCollision();
    this.editor.log('Collision overlay rebuilt from World.obstacles');
    toast('Collision overlay rebuilt', 'ok');
  }

  refreshDiagnostics() {
    if (!this.diagnostics) return;
    const caps = this.editor.capabilities;
    clear(this.diagnostics.capabilities);
    this.diagnostics.capabilities.append(el('h4', { text: 'Map capabilities' }));
    const row = (label, value) => el('div', { class: 'sds-kv' },
      el('span', { text: label }),
      el('b', { class: value === false ? 'is-off' : undefined, text: value === true ? 'available' : value === false ? 'unavailable' : String(value) }));
    this.diagnostics.capabilities.append(
      row('Placements', caps.placements ? 'editable' : 'inspect only'),
      row('Add / remove props', caps.addProps && caps.removeProps ? 'available' : 'unavailable'),
      row('Environment', caps.environment),
      row('Vehicle tuning', caps.vehicles),
      row('Camera', caps.camera),
      row('Test drive', caps.testDrive),
      row('Import / export', caps.importExport),
      el('div', { class: 'sds-kv' }, el('span', { text: 'Collision' }), el('b', { text: caps.collision })),
      el('div', { class: 'sds-kv' }, el('span', { text: 'Source' }), el('b', { text: caps.source })),
    );
    for (const note of caps.notes ?? []) {
      this.diagnostics.capabilities.append(el('div', { class: 'sds-note', text: note }));
    }
    const gl = this.game.renderer?.getContext?.();
    if (gl) {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).slice(0, 120);
      this.diagnostics.rendererInfo.textContent = `${gpu} · WebGL ${gl.getParameter(gl.VERSION)}`;
    }
    this.updateMetrics(true);
  }

  updateMetrics(force = false) {
    if (!this.metricEls.calls) return;
    const g = this.game;
    const info = g.renderer?.info;
    this.metricEls.fps.textContent = String(Math.round(g.fps ?? 0));
    this.metricEls.calls.textContent = String(info?.render?.calls ?? '—');
    const tris = info?.render?.triangles ?? 0;
    this.metricEls.triangles.textContent = tris > 1e6 ? `${(tris / 1e6).toFixed(2)}M` : `${Math.round(tris / 1000)}k`;
    this.metricEls.programs.textContent = String(info?.programs?.length ?? '—');
    this.metricEls.geometries.textContent = String(info?.memory?.geometries ?? '—');
    this.metricEls.textures.textContent = String(info?.memory?.textures ?? '—');
    const adapter = this.editor.adapter;
    this.metricEls.placements.textContent = String(adapter?.records?.size ?? 0);
    this.metricEls.proxies.textContent = String(adapter?.records?.size ?? 0);
    this.metricEls.collision.textContent = String(((g.world?.obstacles?.length ?? 0) / 3) + (g.world?.tokyoSolids?.length ?? 0));
    this.metricEls.added.textContent = String(adapter?.added?.length ?? 0);
    this.metricEls.removed.textContent = String(adapter?.removed?.size ?? 0);
    const dirty = this.editor.dirty;
    this.metricEls.dirty.textContent = dirty ? 'UNSAVED' : 'SAVED';
    this.metricEls.dirty.className = dirty ? 'is-warn' : 'is-ok';
    this.editor.shell?.updateMetrics?.({ calls: info?.render?.calls ?? 0, triangles: tris });
    const now = performance.now();
    if (force || now - this.lastSlowRefresh > 1000) {
      this.lastSlowRefresh = now;
      this.refreshOverlaps();
      this.refreshLog();
    }
  }

  refreshOverlaps() {
    if (!this.diagnostics) return;
    clear(this.diagnostics.overlaps);
    this.diagnostics.overlaps.append(el('h4', { text: 'Road-corridor warnings' }));
    const adapter = this.editor.adapter;
    if (!adapter) {
      this.diagnostics.overlaps.append(el('div', { class: 'sds-note', text: 'No placement layer.' }));
      return;
    }
    const flagged = adapter.list().filter((record) => adapter.blocksRoad(record));
    if (!flagged.length) {
      this.diagnostics.overlaps.append(el('div', { class: 'sds-note', text: 'No placement footprint overlaps a road corridor.' }));
      return;
    }
    for (const record of flagged.slice(0, 10)) {
      this.diagnostics.overlaps.append(el('button', {
        class: 'sds-link',
        type: 'button',
        onClick: () => this.editor.select(record.id, { focus: true }),
      }, icon('warning', 12), el('span', { text: record.label }), el('span', { class: 'sds-kind', text: record.id })));
    }
    if (flagged.length > 10) this.diagnostics.overlaps.append(el('div', { class: 'sds-note', text: `…and ${flagged.length - 10} more.` }));
  }

  refreshLog() {
    if (!this.diagnostics) return;
    clear(this.diagnostics.log);
    const entries = this.editor.logEntries.slice(-40);
    if (!entries.length) {
      this.diagnostics.log.append(el('div', { text: 'No editor actions yet.' }));
      return;
    }
    for (const entry of entries) {
      this.diagnostics.log.append(el('div', { class: entry.level === 'error' ? 'is-error' : entry.level === 'warn' ? 'is-warn' : '' },
        `${entry.time}  ${entry.message}`,
      ));
    }
    this.diagnostics.log.scrollTop = this.diagnostics.log.scrollHeight;
  }

  // ---------------------------------------------------------------- state

  environmentOverrides() { return { ...this.editor.environment }; }
  vehicleOverrides() { return clone(this.editor.vehicles); }
  cameraOverrides() { return clone(this.editor.cameras); }

  setSavedEnvironment() {
    // The saved values are now the baseline; no separate UI state to clear.
    this.syncAll();
  }

  syncAll() {
    this.syncEnvironment();
    this.syncVehicle();
    this.syncCamera();
    this.refreshDiagnostics();
  }

  refresh() {
    this.syncAll();
  }
}
