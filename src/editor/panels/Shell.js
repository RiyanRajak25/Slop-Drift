import { el, icon, iconButton, button, select, badge } from '../core/dom.js';
import { MAPS } from '../../world/maps.js';

const SNAP_TRANSLATE = [0, 0.1, 0.5, 1, 5];
const SNAP_ROTATE = [0, 5, 15, 45, 90];
const SNAP_SCALE = [0, 0.1, 0.25];

/** Builds the static editor chrome once; panels fill the three mount points. */
export function buildShell(editor) {
  const game = editor.game;

  const leftBody = el('div', { class: 'sds-tree' });
  const rightBody = el('div', { class: 'sds-inspector' });
  const dockBody = el('div', { class: 'sds-dock-body' });

  const root = el('div', { class: 'sds is-hidden' });

  // ------------------------------------------------------------ menus
  const menus = el('nav', { class: 'sds-menu' });
  const menu = (label, items) => {
    const node = el('div', { class: 'sds-menu-item' }, el('span', { text: label }));
    const dropdown = el('div', { class: 'sds-dropdown' });
    for (const item of items) {
      if (item.separator) { dropdown.append(el('hr')); continue; }
      if (item.title) { dropdown.append(el('div', { class: 'sds-dropdown-label', text: item.title })); continue; }
      const entry = el('button', { type: 'button', disabled: item.disabled || undefined },
        el('span', { text: item.label }),
        item.shortcut ? el('kbd', { text: item.shortcut }) : null,
      );
      entry.addEventListener('click', () => {
        node.classList.remove('is-open');
        item.onClick?.();
      });
      dropdown.append(entry);
    }
    node.append(dropdown);
    node.addEventListener('click', (event) => {
      event.stopPropagation();
      const open = node.classList.contains('is-open');
      menus.querySelectorAll('.sds-menu-item').forEach((n) => n.classList.remove('is-open'));
      if (!open) node.classList.add('is-open');
    });
    menus.append(node);
    return { node, dropdown };
  };

  const fileMenu = menu('File', [
    { label: 'Save map patch', shortcut: 'Ctrl+S', onClick: () => editor.save() },
    { label: 'Export patch JSON', shortcut: 'Ctrl+E', onClick: () => editor.exportPatch() },
    { label: 'Import patch JSON…', onClick: () => pickPatchFile(editor) },
    { separator: true },
    { label: 'Revert all changes', onClick: () => editor.revertAll() },
    { label: 'Reload page', onClick: () => window.location.reload() },
  ]);

  const editMenu = menu('Edit', [
    { label: 'Undo', shortcut: 'Ctrl+Z', onClick: () => editor.undo() },
    { label: 'Redo', shortcut: 'Ctrl+Shift+Z', onClick: () => editor.redo() },
    { separator: true },
    { label: 'Duplicate selection', shortcut: 'Ctrl+D', onClick: () => editor.duplicateSelection() },
    { label: 'Delete selection', shortcut: 'Del', onClick: () => editor.deleteSelection() },
    { label: 'Deselect', shortcut: 'Esc', onClick: () => editor.select(null) },
  ]);

  const viewMenu = menu('View', [
    { label: 'Frame selection', shortcut: 'F', onClick: () => editor.focusSelection() },
    { label: 'Perspective view', onClick: () => editor.editorCamera.setView('perspective') },
    { label: 'Top view', onClick: () => editor.editorCamera.setView('top') },
    { label: 'Front view', onClick: () => editor.editorCamera.setView('front') },
    { label: 'Side view', onClick: () => editor.editorCamera.setView('side') },
    { separator: true },
    { label: 'Toggle grid', shortcut: 'G', onClick: () => editor.panels.dock.toggleGrid() },
    { label: 'Toggle collision', shortcut: 'C', onClick: () => editor.panels.dock.toggleCollision() },
    { separator: true },
    { label: 'Toggle hierarchy panel', onClick: () => togglePanel(leftPanel, leftCollapse, 'hierarchy') },
    { label: 'Toggle inspector panel', onClick: () => togglePanel(rightPanel, rightCollapse, 'inspector') },
    { label: 'Toggle tool dock', onClick: () => toggleDock() },
  ]);

  const mapEntries = Object.entries(MAPS).map(([id, map]) => ({
    label: `${map.label}${id === editor.mapId ? '  ✓' : ''}`,
    disabled: id === editor.mapId,
    onClick: () => editor.switchMap(id),
  }));
  menu('Map', mapEntries);

  menu('Help', [
    { label: 'Keyboard shortcuts', onClick: () => showShortcuts() },
    { label: 'Editor documentation', onClick: () => window.open('docs/EDITOR.md', '_blank') },
  ]);

  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('.sds-menu')) menus.querySelectorAll('.sds-menu-item').forEach((n) => n.classList.remove('is-open'));
  });

  // ------------------------------------------------------------ top actions
  const undoBtn = iconButton('undo', { title: 'Undo (Ctrl+Z)', onClick: () => editor.undo() });
  const redoBtn = iconButton('redo', { title: 'Redo (Ctrl+Shift+Z)', onClick: () => editor.redo() });
  const driveBtn = button('Test Drive', { iconName: 'play', onClick: () => editor.enterTestDrive(), title: 'Drive the edited world (physics, collision, camera)' });
  const saveBtn = button('Save', { iconName: 'save', className: 'is-primary', onClick: () => editor.save(), title: 'Save patch (Ctrl+S)' });

  const topbar = el('header', { class: 'sds-topbar' },
    el('div', { class: 'sds-brand' }, el('span', { class: 'sds-logo', text: '◈' }), el('span', {}, 'SLOP DRIFT ', el('b', { text: 'STUDIO' }))),
    menus,
    el('div', { class: 'sds-top-actions' },
      undoBtn, redoBtn,
      el('div', { class: 'sds-divider' }),
      driveBtn,
      saveBtn,
      iconButton('close', { title: 'Close editor (F10)', onClick: () => editor.close() }),
    ),
  );

  // ------------------------------------------------------------ toolbar
  const toolButtons = {
    select: iconButton('cursor', { title: 'Select (Q)', onClick: () => editor.setTool('select') }),
    translate: iconButton('move', { title: 'Move (W)', onClick: () => editor.setTool('translate') }),
    rotate: iconButton('rotate', { title: 'Rotate (E)', onClick: () => editor.setTool('rotate') }),
    scale: iconButton('scale', { title: 'Scale (R)', onClick: () => editor.setTool('scale') }),
  };
  const spaceSelect = select({
    value: 'world',
    options: [{ value: 'world', label: 'World' }, { value: 'local', label: 'Local' }],
    onChange: (value) => editor.setSpace(value),
  });
  spaceSelect.title = 'Transform space';
  const translateSnap = select({ value: '0', options: SNAP_TRANSLATE.map((v) => ({ value: String(v), label: v ? `${v} m` : 'Off' })), onChange: (v) => editor.setSnap('translate', v) });
  const rotateSnap = select({ value: '0', options: SNAP_ROTATE.map((v) => ({ value: String(v), label: v ? `${v}°` : 'Off' })), onChange: (v) => editor.setSnap('rotate', v) });
  const gridBtn = iconButton('grid', { title: 'Grid (G)', onClick: () => editor.panels.dock.toggleGrid() });
  const collisionBtn = iconButton('layers', { title: 'Collision overlay (C)', onClick: () => editor.panels.dock.toggleCollision() });

  const toolbar = el('div', { class: 'sds-toolbar' },
    toolButtons.select, toolButtons.translate, toolButtons.rotate, toolButtons.scale,
    el('span', { class: 'sds-sep' }),
    spaceSelect,
    el('span', { class: 'sds-sep' }),
    el('span', { class: 'sds-snap' }, 'Snap', translateSnap, rotateSnap),
    el('span', { class: 'sds-sep' }),
    gridBtn, collisionBtn,
  );

  const hint = el('div', { class: 'sds-hint' },
    el('span', {}, el('b', { text: 'RMB' }), ' orbit'),
    el('span', {}, el('b', { text: 'MMB' }), ' pan'),
    el('span', {}, el('b', { text: 'Wheel' }), ' zoom'),
    el('span', {}, el('b', { text: 'RMB+WASD' }), ' fly'),
  );

  // ------------------------------------------------------------ panels
  const leftCollapse = iconButton('chevron', { title: 'Collapse hierarchy', onClick: () => togglePanel(leftPanel, leftCollapse, 'hierarchy') });
  const rightCollapse = iconButton('chevron', { title: 'Collapse inspector', onClick: () => togglePanel(rightPanel, rightCollapse, 'inspector') });
  const dockCollapse = iconButton('chevron', { title: 'Collapse tool dock', onClick: () => toggleDock() });

  const leftPanel = el('aside', { class: 'sds-panel sds-left' },
    el('div', { class: 'sds-panel-head' }, icon('layers', 13), el('span', { text: 'Scene' }), el('span', { class: 'sds-spacer' }), badge('hierarchy'), leftCollapse),
    leftBody,
  );
  const rightPanel = el('aside', { class: 'sds-panel sds-right' },
    el('div', { class: 'sds-panel-head' }, icon('settings', 13), el('span', { text: 'Inspector' }), el('span', { class: 'sds-spacer' }), el('span', { class: 'sds-mono', text: editor.mapId }), rightCollapse),
    rightBody,
  );

  const dockTabs = el('div', { class: 'sds-dock-tabs' });
  const dockActions = el('div', { class: 'sds-dock-actions' });
  const dock = el('div', { class: 'sds-dock' }, dockTabs, dockBody);
  dockTabs.append(dockActions, dockCollapse);

  function togglePanel(panel, button, name) {
    const collapsed = panel.classList.toggle('is-collapsed');
    button.classList.toggle('is-flipped', collapsed);
    button.title = collapsed ? `Expand ${name}` : `Collapse ${name}`;
  }

  function toggleDock() {
    const collapsed = dock.classList.toggle('is-collapsed');
    dockCollapse.classList.toggle('is-flipped', collapsed);
    dockCollapse.title = collapsed ? 'Expand tool dock' : 'Collapse tool dock';
  }

  const center = el('section', { class: 'sds-center' },
    el('div', { class: 'sds-viewport-frame' }),
    toolbar,
    hint,
    dock,
  );

  const leftResizer = el('div', { class: 'sds-resizer', title: 'Resize hierarchy' });
  const rightResizer = el('div', { class: 'sds-resizer', title: 'Resize inspector' });

  const main = el('div', { class: 'sds-main' }, leftPanel, leftResizer, center, rightResizer, rightPanel);

  // ------------------------------------------------------------ status
  const statusFps = el('b', { text: '—' });
  const statusCalls = el('b', { text: '—' });
  const statusTris = el('b', { text: '—' });
  const statusObjects = el('b', { text: '—' });
  const statusMap = el('b', { text: editor.mapId });
  const statusSelection = el('span', { class: 'sds-status-sel' });
  const statusNote = el('span', { class: 'sds-status-note' });
  const statusSave = el('span', { class: 'sds-status-save' });
  const statusHistory = el('b', { text: '0' });

  const status = el('footer', { class: 'sds-status' },
    el('span', {}, 'FPS ', statusFps),
    el('span', {}, 'DRAW ', statusCalls),
    el('span', {}, 'TRIS ', statusTris),
    el('span', {}, 'OBJ ', statusObjects),
    el('span', {}, 'MAP ', statusMap),
    statusSelection,
    statusNote,
    el('span', { class: 'sds-spacer' }),
    el('span', {}, 'HIST ', statusHistory),
    statusSave,
  );

  // ------------------------------------------------------------ drive bar
  const driveSpeed = el('b', { text: '0' });
  const driveGear = el('b', { text: 'N' });
  const driveBar = el('div', { class: 'sds-drive-bar', style: { display: 'none' } },
    el('span', { class: 'sds-drive-hint' }, 'TEST DRIVE'),
    el('span', { class: 'sds-drive-hint' }, driveSpeed, ' km/h'),
    el('span', { class: 'sds-drive-hint' }, 'GEAR ', driveGear),
    button('Back to Editor', { iconName: 'close', onClick: () => editor.exitTestDrive(), title: 'Return to the editor (F10 / Esc)' }),
  );

  root.append(topbar, main, status, driveBar);

  // ------------------------------------------------------------ resizers
  const dragResizer = (handle, apply) => {
    handle.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      handle.setPointerCapture(event.pointerId);
      handle.classList.add('is-dragging');
      const startX = event.clientX;
      const startY = event.clientY;
      const startW = handle === leftResizer ? leftPanel.offsetWidth : rightPanel.offsetWidth;
      const startH = dock.offsetHeight;
      const move = (moveEvent) => {
        if (handle === leftResizer) apply(Math.min(460, Math.max(180, startW + (moveEvent.clientX - startX))), null);
        else if (handle === rightResizer) apply(Math.min(520, Math.max(220, startW - (moveEvent.clientX - startX))), null);
        else apply(null, Math.min(460, Math.max(120, startH - (moveEvent.clientY - startY))));
      };
      const up = () => {
        handle.classList.remove('is-dragging');
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });
  };
  dragResizer(leftResizer, (w) => { if (w) leftPanel.style.width = `${w}px`; });
  dragResizer(rightResizer, (w) => { if (w) rightPanel.style.width = `${w}px`; });

  const dockResizer = el('div', { class: 'sds-resizer is-horizontal', title: 'Resize dock' });
  dock.prepend(dockResizer);
  dragResizer(dockResizer, (_, h) => { if (h) { dock.style.height = `${h}px`; dock.classList.remove('is-collapsed'); } });

  // ------------------------------------------------------------ shell api
  const api = {
    root, leftBody, rightBody, dockBody, dockTabs, dockActions, dock, leftPanel, rightPanel, saveBtn, driveBtn,
    setTool(tool) {
      for (const [name, node] of Object.entries(toolButtons)) node.classList.toggle('is-active', name === tool);
    },
    setSpace(space) { spaceSelect.value = space; },
    setSnap(snap) {
      translateSnap.value = String(snap.translate);
      rotateSnap.value = String(snap.rotate);
    },
    syncHistory() {
      undoBtn.disabled = !editor.history.canUndo;
      redoBtn.disabled = !editor.history.canRedo;
      undoBtn.title = editor.history.canUndo ? `Undo ${editor.history.undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)';
      redoBtn.title = editor.history.canRedo ? `Redo ${editor.history.redoLabel} (Ctrl+Shift+Z)` : 'Redo (Ctrl+Shift+Z)';
      statusHistory.textContent = String(editor.history.depth);
    },
    updateStatus(info) {
      statusObjects.textContent = String(info.objects);
      statusMap.textContent = info.mapId;
      statusSelection.textContent = info.selection ? `SEL ${info.selection}` : '';
      statusNote.textContent = info.note ?? '';
      statusHistory.textContent = String(info.history ?? 0);
      const dirty = info.dirty;
      statusSave.textContent = info.saveState === 'saving' ? 'SAVING…'
        : info.saveState === 'error' ? 'SAVE FAILED'
          : dirty ? 'UNSAVED CHANGES'
            : 'SAVED';
      statusSave.className = `sds-status-save ${info.saveState === 'error' ? 'is-warn' : dirty ? 'is-dirty' : 'is-ok'}`;
      saveBtn.classList.toggle('is-dirty', dirty);
    },
    updateFps(fps) { statusFps.textContent = String(Math.round(fps)); },
    updateMetrics({ calls, triangles }) {
      statusCalls.textContent = String(calls);
      statusTris.textContent = triangles > 1e6 ? `${(triangles / 1e6).toFixed(2)}M` : `${Math.round(triangles / 1000)}k`;
    },
    showDriveBar(visible) { driveBar.style.display = visible ? 'flex' : 'none'; },
    updateDriveBar({ speed, gear }) {
      driveSpeed.textContent = String(speed);
      driveGear.textContent = String(gear ?? 'N');
    },
  };
  return api;
}

function pickPatchFile(editor) {
  const input = el('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' } });
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (file) editor.importPatchFile(file);
    input.remove();
  });
  document.body.append(input);
  input.click();
}

function showShortcuts() {
  const rows = [
    ['W / E / R', 'Move / Rotate / Scale tool'],
    ['Q', 'Select tool'],
    ['F', 'Frame selection'],
    ['Delete', 'Delete selection'],
    ['Ctrl+D', 'Duplicate selection'],
    ['Ctrl+Z', 'Undo'],
    ['Ctrl+Shift+Z', 'Redo'],
    ['Ctrl+S', 'Save map patch'],
    ['Ctrl+E', 'Export patch JSON'],
    ['Escape', 'Deselect / leave test drive'],
    ['F10', 'Toggle editor'],
    ['RMB drag', 'Orbit'],
    ['MMB drag', 'Pan'],
    ['Wheel', 'Zoom'],
    ['RMB + WASD', 'Fly (Shift faster, Q/E down/up)'],
    ['G / C', 'Grid / collision overlay'],
  ];
  const body = el('div', { class: 'sds-shortcuts' },
    ...rows.map(([key, label]) => el('div', {}, el('kbd', { text: key }), el('span', { text: label }))),
  );
  const overlay = el('div', { class: 'sds-modal-backdrop', onClick: (event) => { if (event.target === overlay) overlay.remove(); } },
    el('div', { class: 'sds-modal' },
      el('div', { class: 'sds-modal-head' }, el('b', { text: 'Keyboard shortcuts' }), iconButton('close', { title: 'Close', onClick: () => overlay.remove() })),
      body,
    ),
  );
  document.body.append(overlay);
}
