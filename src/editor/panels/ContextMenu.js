import { el, icon } from '../core/dom.js';

let open = null;

export function closeContextMenu() {
  open?.remove();
  open = null;
}

/** A small fixed-position context menu; every entry runs a real editor command. */
export function openContextMenu(event, items) {
  closeContextMenu();
  const menu = el('div', { class: 'sds-context', style: { left: '0px', top: '0px' } });
  for (const item of items) {
    if (!item) continue;
    if (item.separator) {
      menu.append(el('hr'));
      continue;
    }
    const entry = el('button', {
      type: 'button',
      disabled: item.disabled || undefined,
      title: item.title ?? item.label,
    },
    item.icon ? icon(item.icon, 13) : null,
    el('span', { text: item.label }),
    item.shortcut ? el('kbd', { text: item.shortcut }) : null,
    );
    entry.addEventListener('click', () => {
      if (entry.disabled) return;
      closeContextMenu();
      item.onClick?.();
    });
    menu.append(entry);
  }
  document.body.append(menu);
  const rect = menu.getBoundingClientRect();
  const x = Math.max(8, Math.min(event.clientX, window.innerWidth - rect.width - 8));
  const y = Math.max(8, Math.min(event.clientY, window.innerHeight - rect.height - 8));
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
  open = menu;
  const dismiss = (dismissEvent) => {
    if (menu.contains(dismissEvent.target)) return;
    window.removeEventListener('pointerdown', dismiss, true);
    closeContextMenu();
  };
  // Defer so the pointerdown that opened the menu does not immediately close it.
  setTimeout(() => window.addEventListener('pointerdown', dismiss, true), 0);
  return menu;
}
