// Slop Drift Studio bootstrap. This module is imported only from a development-only branch in
// main.js, so the editor, its CSS and its DOM never reach a production or CrazyGames bundle.

import './editor.css';
import { Editor } from './Editor.js';

let current = null;

/** Mount the editor over the live game. `open` decides whether it is shown immediately. */
export async function mountEditor(game, { open = false } = {}) {
  if (current?.game === game) {
    if (open && !current.active) await current.open();
    return current;
  }
  const editor = new Editor(game, { open });
  current = editor;
  await editor.mount();
  game.editor = editor;
  if (open) await editor.open();
  return editor;
}

export function getEditor() {
  return current;
}
