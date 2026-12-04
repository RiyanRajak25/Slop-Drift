import { clear, el, icon } from '../core/dom.js';
import { WORLD_NODES } from '../core/WorldNodes.js';

/**
 * Scene hierarchy. Authored placements and editor-created objects are editable; generated layers
 * are listed separately and explained as inspect-only. The tree is rebuilt from adapter records,
 * never from the live scene graph.
 */
export class HierarchyPanel {
  constructor({ editor }) {
    this.editor = editor;
    this.query = '';
    this.collapsed = new Set();
    this.root = el('div', { class: 'sds-hierarchy' });

    const input = el('input', {
      type: 'search',
      placeholder: 'Search objects, props, ids…',
      spellcheck: 'false',
      autocomplete: 'off',
    });
    input.addEventListener('input', () => {
      this.query = input.value.trim().toLowerCase();
      this.renderTree();
    });
    this.search = input;
    this.root.append(el('div', { class: 'sds-search' }, icon('search', 13), input));

    this.tree = el('div', { class: 'sds-tree-list' });
    this.root.append(this.tree);
    this.renderTree();
  }

  refresh() {
    this.renderTree();
  }

  matches(record) {
    if (!this.query) return true;
    const haystack = `${record.label ?? ''} ${record.prop ?? ''} ${record.id ?? ''}`.toLowerCase();
    return haystack.includes(this.query);
  }

  renderTree() {
    const editor = this.editor;
    const adapter = editor.adapter;
    const records = adapter ? adapter.list() : [];
    const base = records.filter((record) => record.origin === 'base' && this.matches(record));
    const added = records.filter((record) => record.origin === 'added' && this.matches(record));
    const worlds = WORLD_NODES.filter((node) => !this.query || node.label.toLowerCase().includes(this.query));

    clear(this.tree);
    if (base.length) this.tree.append(this.group('Buildings', 'building', base, 'buildings'));
    if (added.length) this.tree.append(this.group('Editor objects', 'cube', added, 'added'));
    if (worlds.length) this.tree.append(this.group('World · inspect only', 'layers', worlds, 'world', true));

    if (!base.length && !added.length && !worlds.length) {
      this.tree.append(el('div', { class: 'sds-empty' },
        icon('search', 18),
        el('div', { text: 'No object matches that search.' }),
      ));
    }
    if (!adapter) {
      this.tree.append(el('div', { class: 'sds-empty' },
        el('div', { text: 'This map has no authored placement layer.' }),
        el('div', { class: 'sds-note', text: 'Environment, vehicle, camera and Test Drive tools are still available.' }),
      ));
    }
    this.setSelected(editor.selection?.id ?? null);
  }

  group(title, iconName, items, key, generated = false) {
    const body = el('div', { class: 'sds-tree-children' });
    const chevron = icon('chevronDown', 12);
    chevron.classList.add('sds-chev');
    const head = el('button', { class: 'sds-tree-head', type: 'button', title: `Toggle ${title}` },
      chevron,
      icon(iconName, 13),
      el('span', { text: title }),
      el('span', { class: 'sds-count', text: String(items.length) }),
    );
    const node = el('div', { class: `sds-tree-group${this.collapsed.has(key) ? ' is-collapsed' : ''}` }, head, body);
    head.addEventListener('click', () => {
      const collapsed = node.classList.toggle('is-collapsed');
      if (collapsed) this.collapsed.add(key);
      else this.collapsed.delete(key);
    });
    for (const item of items) body.append(this.item(item, generated));
    return node;
  }

  item(record, generated) {
    const editor = this.editor;
    const selected = editor.selection?.id === record.id;
    const hidden = record.visible === false;
    const node = el('div', {
      class: `sds-tree-item${selected ? ' is-selected' : ''}${hidden ? ' is-hidden' : ''}`,
      dataset: { id: record.id },
      title: record.id,
    });
    node.append(
      icon(generated ? record.icon : (record.origin === 'added' ? 'cube' : 'building'), 13),
      el('span', { class: 'sds-label', text: record.label }),
      el('span', { class: 'sds-kind', text: generated ? record.kind : (record.origin === 'added' ? 'added' : 'authored') }),
    );

    if (!generated) {
      const eye = el('button', {
        class: 'sds-iconbtn sds-eye',
        type: 'button',
        title: hidden ? 'Show in editor' : 'Hide in editor',
      }, icon(hidden ? 'eyeOff' : 'eye', 12));
      eye.addEventListener('click', (event) => {
        event.stopPropagation();
        const visible = record.visible !== false;
        record.visible = !visible;
        if (record.proxy) record.proxy.visible = record.visible;
        if (!record.visible && editor.selection?.id === record.id) editor.select(null);
        node.classList.toggle('is-hidden', !record.visible);
        eye.replaceChildren(icon(record.visible ? 'eye' : 'eyeOff', 12));
        eye.title = record.visible ? 'Hide in editor' : 'Show in editor';
        editor.viewport.pickables = editor.adapter ? editor.adapter.list().filter((r) => r.visible !== false).map((r) => r.proxy).filter(Boolean) : [];
      });
      node.append(eye);
    }

    node.addEventListener('click', () => {
      if (generated) editor.selectWorldNode(record.id);
      else editor.select(record.id);
    });
    node.addEventListener('dblclick', () => {
      if (generated) editor.selectWorldNode(record.id, { focus: true });
      else editor.select(record.id, { focus: true });
    });
    node.addEventListener('contextmenu', (event) => {
      if (generated) return;
      event.preventDefault();
      event.stopPropagation();
      editor.select(record.id);
      editor.contextMenu(event);
    });
    return node;
  }

  setSelected(id) {
    for (const node of this.tree.querySelectorAll('.sds-tree-item')) {
      node.classList.toggle('is-selected', node.dataset.id === id);
    }
    if (!id) return;
    const active = [...this.tree.querySelectorAll('.sds-tree-item')].find((node) => node.dataset.id === id);
    active?.scrollIntoView({ block: 'nearest' });
  }
}
