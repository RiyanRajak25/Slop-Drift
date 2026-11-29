// Generic, game-independent undo/redo. A command is a pair of closures plus a label; the editor
// already applied the change when it commits, so `undo()` is the first thing ever executed.
//
// Continuous interactions (a gizmo drag, a slider drag) must call `commit` once on release, never
// once per pointer move: the history stores one reversible entry, not hundreds.

export class CommandHistory {
  constructor({ limit = 200 } = {}) {
    this.limit = Math.max(1, limit | 0);
    this.undoStack = [];
    this.redoStack = [];
    this.onChange = null;
  }

  /** Record an already-applied change. Returns the stored entry. */
  commit({ label, undo, redo, mergeKey = null }) {
    if (typeof undo !== 'function' || typeof redo !== 'function') {
      throw new TypeError('A history entry needs undo() and redo()');
    }
    const entry = { label: String(label || 'Edit'), undo, redo, mergeKey, time: Date.now() };
    // Coalesce repeated identical gestures (e.g. arrow-key nudges) into one entry.
    const top = this.undoStack[this.undoStack.length - 1];
    if (mergeKey && top && top.mergeKey === mergeKey && entry.time - top.time < 1200) {
      top.redo = entry.redo;
      top.time = entry.time;
      this.redoStack.length = 0;
      this.emit();
      return top;
    }
    this.undoStack.push(entry);
    while (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack.length = 0;
    this.emit();
    return entry;
  }

  undo() {
    const entry = this.undoStack.pop();
    if (!entry) return null;
    entry.undo();
    this.redoStack.push(entry);
    this.emit();
    return entry.label;
  }

  redo() {
    const entry = this.redoStack.pop();
    if (!entry) return null;
    entry.redo();
    this.undoStack.push(entry);
    this.emit();
    return entry.label;
  }

  clear() {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.emit();
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }

  get canRedo() {
    return this.redoStack.length > 0;
  }

  get undoLabel() {
    return this.undoStack[this.undoStack.length - 1]?.label ?? '';
  }

  get redoLabel() {
    return this.redoStack[this.redoStack.length - 1]?.label ?? '';
  }

  get depth() {
    return this.undoStack.length;
  }

  emit() {
    this.onChange?.(this);
  }
}
