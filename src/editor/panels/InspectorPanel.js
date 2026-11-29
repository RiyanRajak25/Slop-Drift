import {
  badge, button, clear, el, fieldRow, icon, iconButton, numberInput, select, toast, toggle,
} from '../core/dom.js';
import { MAPS } from '../../world/maps.js';

const DEG = 180 / Math.PI;

function format(value, digits = 2) {
  return Number.isFinite(value) ? String(Number(value.toFixed(digits))) : '—';
}

function collisionSummary(placement) {
  const along = placement.w >= placement.d;
  const length = along ? placement.w : placement.d;
  const radius = (along ? placement.d : placement.w) / 2;
  const circles = Math.max(1, Math.ceil(length / (radius * 2)));
  return { circles, radius };
}

/**
 * Inspector for the selected placement or generated world layer. Numeric commits are explicit:
 * typing does not create one history entry per keystroke, and every disabled operation explains why.
 */
export class InspectorPanel {
  constructor({ editor }) {
    this.editor = editor;
    this.record = null;
    this.inputs = {};
    this.collisionNote = null;
    this.root = el('div', { class: 'sds-inspector-body' });
    this.setRecord(null);
  }

  setRecord(record) {
    this.record = record;
    this.inputs = {};
    this.collisionNote = null;
    this.render();
  }

  render() {
    clear(this.root);
    if (!this.record) this.renderOverview();
    else if (this.record.generated) this.renderGenerated();
    else this.renderPlacement();
  }

  // ---------------------------------------------------------------- overview

  renderOverview() {
    const editor = this.editor;
    const adapter = editor.adapter;
    const map = MAPS[editor.mapId];
    const label = map?.label ?? editor.game.map?.label ?? editor.mapId;
    const counts = adapter
      ? { objects: adapter.records.size, added: adapter.added.length, removed: adapter.removed.size }
      : { objects: 0, added: 0, removed: 0 };

    this.root.append(
      el('div', { class: 'sds-object-head' },
        el('div', { class: 'sds-object-title' }, icon('settings', 15), el('span', { text: 'Map overview' })),
        el('div', { class: 'sds-object-sub' },
          badge(label, 'added'),
          badge(adapter ? 'placements editable' : 'inspect only', adapter ? 'editable' : 'generated'),
        ),
      ),
      el('div', { class: 'sds-inspector-section' },
        el('div', { class: 'sds-kv' }, el('span', { text: 'Objects' }), el('b', { text: String(counts.objects) })),
        el('div', { class: 'sds-kv' }, el('span', { text: 'Added by editor' }), el('b', { text: String(counts.added) })),
        el('div', { class: 'sds-kv' }, el('span', { text: 'Removed' }), el('b', { text: String(counts.removed) })),
        el('div', { class: 'sds-kv' }, el('span', { text: 'Collision shapes' }), el('b', { text: String(((editor.game.world?.obstacles?.length ?? 0) / 3) + (editor.game.world?.tokyoSolids?.length ?? 0)) })),
        el('div', { class: 'sds-kv' }, el('span', { text: 'Environment' }), el('b', { text: 'editable' })),
        el('div', { class: 'sds-kv' }, el('span', { text: 'Vehicle tuning' }), el('b', { text: editor.capabilities.vehicles ? 'editable' : 'inspect only' })),
        el('div', { class: 'sds-kv' }, el('span', { text: 'Camera' }), el('b', { text: 'editable' })),
        el('div', { class: 'sds-kv' }, el('span', { text: 'Test drive' }), el('b', { text: editor.capabilities.testDrive ? 'available' : 'unavailable' })),
      ),
      el('div', { class: 'sds-note' },
        adapter
          ? 'Select a building in the viewport or the Scene panel. Authored placements are editable; the merged town mesh is generated.'
          : 'This map has no authored placement layer, so objects are inspect-only here. Environment, vehicle, camera and Test Drive tools remain available.',
      ),
      el('div', { class: 'sds-actions' },
        button('Frame map', { iconName: 'focus', onClick: () => editor.frameMap() }),
        button('Collision overlay', { iconName: 'layers', onClick: () => editor.panels.dock.toggleCollision() }),
        button('Editor guide', { iconName: 'cube', onClick: () => window.open('docs/EDITOR.md', '_blank') }),
      ),
      el('div', { class: 'sds-section' },
        el('div', { class: 'sds-section-head' }, icon('layers', 12), el('span', { text: 'Editor session isolation' })),
        el('div', { class: 'sds-section-body' },
          el('div', { class: 'sds-note', text: 'Editor sessions never submit scores, progress career or quests, write cloud saves, show ads, or send multiplayer state. Test Drive is a local roam run only.' }),
        ),
      ),
    );
  }

  // ---------------------------------------------------------------- generated layer

  renderGenerated() {
    const record = this.record;
    const editor = this.editor;
    const game = editor.game;
    let stats = '';
    if (record.id === 'world:terrain') {
      stats = `${game.world?.grid?.cols ?? '—'} × ${game.world?.grid?.rows ?? '—'} height samples`;
    } else if (record.id === 'world:roads') {
      stats = `${game.world?.roads?.length ?? 0} road splines · ${((game.world?.obstacles?.length ?? 0) / 3) + (game.world?.tokyoSolids?.length ?? 0)} collision shapes`;
    } else if (record.id === 'world:town') {
      stats = `${game.landmarks?.meshes?.length ?? 0} merged meshes · ${editor.adapter?.records?.size ?? 0} editable placements`;
    } else if (record.id === 'world:vehicle') {
      const tuning = game.vehicle?.tuning;
      stats = tuning ? `${Math.round(tuning.mass)} kg · ${Math.round(tuning.drivetrain?.peakTorque ?? 0)} N·m peak` : 'Runtime vehicle';
    } else if (record.id === 'world:water') {
      stats = `Water level ${format(game.world?.waterLevel ?? 0, 1)} m`;
    }

    this.root.append(
      el('div', { class: 'sds-object-head' },
        el('div', { class: 'sds-object-title' }, icon(record.icon ?? 'layers', 15), el('span', { text: record.label })),
        el('div', { class: 'sds-object-sub' },
          badge(record.kind, 'generated'),
          badge('inspect only', 'generated'),
        ),
        el('div', { class: 'sds-id' }, el('span', { text: record.id })),
      ),
      el('div', { class: 'sds-inspector-section' },
        el('div', { class: 'sds-note', text: record.body }),
        stats ? el('div', { class: 'sds-kv' }, el('span', { text: 'Source' }), el('b', { text: stats })) : null,
      ),
      el('div', { class: 'sds-actions' },
        button('Frame layer', { iconName: 'focus', onClick: () => editor.frameObject3D(record.object ?? null) }),
        button('Collision overlay', { iconName: 'layers', onClick: () => editor.panels.dock.toggleCollision() }),
      ),
      el('div', { class: 'sds-note', text: 'Generated, merged, instanced and runtime objects are never serialized as independent scene nodes. Edit the authored placements or map data instead.' }),
    );
  }

  // ---------------------------------------------------------------- placement

  renderPlacement() {
    const editor = this.editor;
    const record = this.record;
    const adapter = editor.adapter;
    const p = record.placement;
    if (!adapter || !p) {
      this.root.append(el('div', { class: 'sds-empty', text: 'This object is no longer available.' }));
      return;
    }

    const modified = Boolean(adapter.overrides[record.id]);
    const solid = p.solid !== false;
    const summary = collisionSummary(p);

    this.root.append(
      el('div', { class: 'sds-object-head' },
        el('div', { class: 'sds-object-title' }, icon(record.origin === 'added' ? 'cube' : 'building', 15), el('span', { text: record.label })),
        el('div', { class: 'sds-object-sub' },
          badge(record.origin === 'added' ? 'Added' : 'Authored', record.origin === 'added' ? 'added' : 'editable'),
          badge('Editable', 'editable'),
          modified ? badge('Modified', 'warn') : null,
          solid ? badge('Solid', '') : badge('Decorative', 'warn'),
        ),
        el('div', { class: 'sds-id' },
          el('span', { text: record.id }),
          iconButton('copy', {
            title: 'Copy stable object id',
            onClick: () => {
              navigator.clipboard?.writeText(record.id).then(
                () => toast('Object id copied', 'ok'),
                () => toast('Clipboard unavailable', 'warn'),
              );
            },
          }),
        ),
      ),
    );

    // Transform
    const transform = el('div', { class: 'sds-section' },
      el('div', { class: 'sds-section-head' }, icon('move', 12), el('span', { text: 'Transform' })),
    );
    const body = el('div', { class: 'sds-section-body' });
    transform.append(body);

    const numberField = (key, label, { value, step = 0.1, min = -Infinity, max = Infinity, hint = null }) => {
      const input = numberInput({
        value,
        step,
        min,
        max,
        onCommit: (next) => editor.setField(record, key, next),
      });
      this.inputs[key] = input;
      body.append(fieldRow(label, input, hint));
      return input;
    };

    numberField('x', 'X (m)', { value: p.x, step: 0.1 });
    numberField('z', 'Z (m)', { value: p.z, step: 0.1 });
    const yawInput = numberInput({
      value: p.yaw * DEG,
      step: 1,
      onCommit: (next) => editor.setField(record, 'yaw', next / DEG),
    });
    this.inputs.yaw = yawInput;
    body.append(fieldRow('Rotation (°)', yawInput));

    numberField('scale', 'Scale', { value: p.scale ?? 1, step: 0.05, min: 0.05, max: 20 });
    numberField('w', 'Width (m)', { value: p.w, step: 0.5, min: 0.5, max: 500, hint: 'Collision footprint width' });
    numberField('d', 'Depth (m)', { value: p.d, step: 0.5, min: 0.5, max: 500, hint: 'Collision footprint depth' });

    const seat = adapter.landmarks.seatHeight(p);
    const heightInput = numberInput({
      value: Number.isFinite(p.y) ? p.y : seat,
      step: 0.1,
      onCommit: (next) => editor.setField(record, 'y', next),
    });
    this.inputs.height = heightInput;
    body.append(fieldRow('Height (m)', heightInput, 'Manual height overrides the terrain seat'));
    body.append(el('div', { class: 'sds-actions' },
      button('Snap to terrain', { iconName: 'terrain', onClick: () => editor.seatSelection(), title: 'Clear the manual height and seat the footprint on the terrain' }),
    ));
    this.root.append(transform);

    // Placement / collision
    const placementSection = el('div', { class: 'sds-section' },
      el('div', { class: 'sds-section-head' }, icon('layers', 12), el('span', { text: 'Placement & collision' })),
    );
    const placementBody = el('div', { class: 'sds-section-body' });
    placementSection.append(placementBody);

    if (record.origin === 'added') {
      const propSelect = select({
        value: p.prop,
        options: adapter.landmarks.propNames().map((name) => ({ value: name, label: name })),
        onChange: (value) => editor.setField(record, 'prop', value),
      });
      placementBody.append(fieldRow('Prop', propSelect, 'Editor-created objects can change prototype'));
    } else {
      placementBody.append(fieldRow('Prop', el('div', { class: 'sds-readonly', text: p.prop ?? '—' }), 'Authored type is fixed; duplicate or delete instead'));
    }

    placementBody.append(fieldRow('Collision',
      toggle({
        checked: solid,
        label: solid ? 'Solid' : 'Decorative',
        onChange: (checked) => editor.setField(record, 'solid', checked),
      }),
      solid ? 'Solid footprints become collision circles' : 'Decorative objects do not collide',
    ));
    this.collisionNote = el('div', { class: 'sds-note' },
      solid
        ? `${summary.circles} collision circle${summary.circles === 1 ? '' : 's'} · radius ${format(summary.radius, 2)} m · rebuilt from the placement`
        : 'Decorative: the footprint is drawn in the editor but the car passes through.',
    );
    placementBody.append(this.collisionNote);
    if (adapter.blocksRoad(record)) {
      placementBody.append(el('div', { class: 'sds-warning' },
        icon('warning', 13),
        el('span', { text: 'Footprint overlaps a road corridor. This is a warning, not a block: move or resize it if the road should stay clear.' }),
      ));
    }
    this.root.append(placementSection);

    // Actions
    this.root.append(el('div', { class: 'sds-actions sds-inspector-actions' },
      button('Focus', { iconName: 'focus', onClick: () => editor.focusSelection(), title: 'Frame selection (F)' }),
      button('Duplicate', { iconName: 'copy', onClick: () => editor.duplicateSelection(), title: 'Duplicate (Ctrl+D)' }),
      button('Delete', { iconName: 'trash', className: 'is-danger', onClick: () => editor.deleteSelection(), title: 'Delete (Del)' }),
    ));

    this.root.append(el('div', { class: 'sds-note sds-source-note' },
      record.origin === 'added'
        ? 'Editor object: stored as a patch addition with this stable id.'
        : 'Authored placement: the patch stores only the fields that differ from map.json.',
    ));
  }

  /** Keep numeric fields live during a gizmo drag without rebuilding the panel. */
  syncValues(record) {
    if (!record || !this.record || this.record.id !== record.id) return;
    const p = record.placement;
    if (!p) return;
    const set = (key, value, digits = 4) => {
      const input = this.inputs[key];
      if (!input || document.activeElement === input) return;
      input.value = Number.isFinite(value) ? String(Number(value.toFixed(digits))) : '';
    };
    set('x', p.x);
    set('z', p.z);
    set('yaw', p.yaw * DEG);
    set('scale', p.scale);
    set('w', p.w);
    set('d', p.d);
    const seat = this.editor.adapter?.landmarks?.seatHeight?.(p);
    set('height', Number.isFinite(p.y) ? p.y : seat);
    if (this.collisionNote && p.solid !== false) {
      const summary = collisionSummary(p);
      this.collisionNote.textContent = `${summary.circles} collision circle${summary.circles === 1 ? '' : 's'} · radius ${format(summary.radius, 2)} m · rebuilt from the placement`;
    }
  }
}
