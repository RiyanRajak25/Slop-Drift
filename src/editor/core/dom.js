// Tiny DOM builder used by every panel. No framework: the editor is a dev tool, not an app shell.

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'value') node.value = value;
    else if (key === 'checked') node.checked = Boolean(value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  append(node, children);
  return node;
}

export function append(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

const PATHS = {
  chevron: 'M9 18l6-6-6-6',
  chevronDown: 'M6 9l6 6 6-6',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  cube: 'M12 2l9 5v10l-9 5-9-5V7l9-5zM3 7l9 5 9-5M12 12v10',
  building: 'M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M15 9h4a1 1 0 0 1 1 1v11M8 7h3M8 11h3M8 15h3M2 21h20',
  tree: 'M12 2l5 7h-3l4 6h-4v5h-4v-5H6l4-6H7l5-7z',
  road: 'M4 22L9 2M20 22L15 2M12 5v3M12 12v3M12 19v3',
  terrain: 'M2 20h20L16 6l-4 7-3-4-7 11z',
  water: 'M2 12c3 0 3-3 6-3s3 3 6 3 3-3 6-3M2 18c3 0 3-3 6-3s3 3 6 3 3-3 6-3',
  car: 'M5 17h14M6 17l1-6 2-3h6l2 3 1 6M7 17v3M17 17v3M8 11h8',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M3 3l18 18M10.6 10.6a3 3 0 0 0 4.2 4.2M9.4 5.2A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 4M6.3 6.3A17 17 0 0 0 2 12s4 7 10 7a10 10 0 0 0 4-.8',
  save: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  play: 'M6 4l14 8-14 8V4z',
  stop: 'M6 6h12v12H6z',
  trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  focus: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  move: 'M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3',
  rotate: 'M21 12a9 9 0 1 1-3-6.7M21 3v6h-6',
  scale: 'M4 20V8M4 20h12M4 20l7-7M14 4h6v6',
  cursor: 'M4 3l7 17 2.5-7.5L21 10 4 3z',
  grid: 'M3 9h18M3 15h18M9 3v18M15 3v18',
  layers: 'M12 2l10 6-10 6L2 8l10-6zM2 14l10 6 10-6',
  warning: 'M12 3l10 18H2L12 3zM12 9v5M12 18h.01',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z',
};

export function icon(name, size = 14) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.classList.add('sds-icon');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', PATHS[name] || PATHS.cube);
  svg.append(path);
  return svg;
}

export function button(label, { iconName, onClick, title, className = '', disabled = false } = {}) {
  const node = el('button', { class: `sds-btn ${className}`, title: title ?? label, type: 'button', disabled: disabled || undefined, onClick });
  if (iconName) node.append(icon(iconName));
  if (label) node.append(el('span', { text: label }));
  return node;
}

export function iconButton(name, { title, onClick, active = false, disabled = false } = {}) {
  return el('button', {
    class: `sds-iconbtn${active ? ' is-active' : ''}`,
    title,
    type: 'button',
    disabled: disabled || undefined,
    onClick,
  }, icon(name));
}

export function fieldRow(label, control, hint = null) {
  return el('label', { class: 'sds-field', title: hint ?? label },
    el('span', { class: 'sds-field-label', text: label }),
    control,
  );
}

/**
 * Numeric input. `onCommit` fires on Enter/blur only: typing never pushes a history entry per key.
 * `onScrub` optionally reports live values while the label is dragged.
 */
export function numberInput({ value, step = 0.1, min = -Infinity, max = Infinity, onCommit, onScrub, disabled = false }) {
  const input = el('input', {
    class: 'sds-num',
    type: 'number',
    value: Number.isFinite(value) ? String(Number(value.toFixed(4))) : '',
    step,
    min: min === -Infinity ? undefined : min,
    max: max === Infinity ? undefined : max,
    disabled: disabled || undefined,
  });
  const commit = () => {
    const parsed = Number(input.value);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(max, Math.max(min, parsed));
    input.value = String(Number(clamped.toFixed(4)));
    onCommit?.(clamped);
  };
  input.addEventListener('change', commit);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); input.blur(); }
    event.stopPropagation();
  });
  if (onScrub) {
    // Drag the input horizontally to scrub: one gesture, one undo entry (committed on pointerup).
    let drag = null;
    input.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || document.activeElement === input) return;
      drag = { x: event.clientX, value: Number(input.value) || 0, moved: false };
      input.setPointerCapture(event.pointerId);
    });
    input.addEventListener('pointermove', (event) => {
      if (!drag) return;
      const dx = event.clientX - drag.x;
      if (Math.abs(dx) < 2) return;
      drag.moved = true;
      const next = drag.value + dx * step;
      input.value = String(Number(next.toFixed(4)));
      onScrub?.(next);
    });
    const end = () => {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      if (moved) commit();
    };
    input.addEventListener('pointerup', end);
    input.addEventListener('pointercancel', end);
  }
  return input;
}

export function slider({ value, min = 0, max = 1, step = 0.01, onInput, onCommit }) {
  const input = el('input', { class: 'sds-slider', type: 'range', min, max, step, value });
  input.addEventListener('input', () => onInput?.(Number(input.value)));
  input.addEventListener('change', () => onCommit?.(Number(input.value)));
  return input;
}

export function select({ value, options, onChange }) {
  const node = el('select', { class: 'sds-select' });
  for (const option of options) {
    const valueKey = typeof option === 'string' ? option : option.value;
    const label = typeof option === 'string' ? option : option.label;
    node.append(el('option', { value: valueKey, text: label, selected: String(valueKey) === String(value) }));
  }
  node.addEventListener('change', () => onChange?.(node.value));
  return node;
}

export function toggle({ checked, onChange, label }) {
  const input = el('input', { class: 'sds-check', type: 'checkbox', checked });
  input.addEventListener('change', () => onChange?.(input.checked));
  const node = el('label', { class: 'sds-toggle' }, input, el('span', { class: 'sds-toggle-track' }));
  if (label) node.append(el('span', { class: 'sds-toggle-label', text: label }));
  return node;
}

export function section(title, { collapsed = false, actions = null } = {}) {
  const body = el('div', { class: 'sds-section-body' });
  const chevron = icon('chevronDown', 12);
  const head = el('button', { class: 'sds-section-head', type: 'button' },
    chevron,
    el('span', { class: 'sds-section-title', text: title }),
    actions,
  );
  const root = el('section', { class: `sds-section${collapsed ? ' is-collapsed' : ''}` }, head, body);
  head.addEventListener('click', (event) => {
    if (event.target.closest('.sds-section-actions')) return;
    root.classList.toggle('is-collapsed');
  });
  return { root, body, head };
}

export function badge(text, tone = '') {
  return el('span', { class: `sds-badge${tone ? ` is-${tone}` : ''}`, text });
}

export function toast(message, tone = 'info', timeout = 3200) {
  let host = document.querySelector('.sds-toasts');
  if (!host) {
    host = el('div', { class: 'sds-toasts' });
    document.body.append(host);
  }
  const node = el('div', { class: `sds-toast is-${tone}` }, icon(tone === 'error' ? 'warning' : 'cube'), el('span', { text: message }));
  host.append(node);
  setTimeout(() => node.classList.add('is-out'), Math.max(600, timeout - 260));
  setTimeout(() => node.remove(), timeout);
  return node;
}
