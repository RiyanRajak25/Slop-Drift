// Save / load / export / draft handling for the editor. Saving writes a validated patch through the
// development-only Vite middleware; exporting downloads the same JSON as a fallback.

import { createPatch, validatePatch } from '../../content/PatchSchema.js';

const ENDPOINT = '/__editor/patch';
const DRAFT_PREFIX = 'slopdrift.editor.draft.';

export class PatchStore {
  constructor({ mapId, baseRevision = null, environment = {}, vehicles = {}, cameras = {} }) {
    this.mapId = mapId;
    this.baseRevision = baseRevision;
    this.environment = environment;
    this.vehicles = vehicles;
    this.cameras = cameras;
  }

  /** Persist to `content/editor-patches/maps/<map>.json` via the dev server. */
  async save(state) {
    const patch = createPatch({
      mapId: this.mapId,
      baseRevision: this.baseRevision,
      ...state,
      environment: state.environment ?? this.environment,
      vehicles: state.vehicles ?? this.vehicles,
      cameras: state.cameras ?? this.cameras,
    });
    const res = await fetch(`${ENDPOINT}?map=${encodeURIComponent(this.mapId)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ patch }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Save failed (${res.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`);
    }
    const data = await res.json().catch(() => ({}));
    this.clearDraft();
    return { patch, path: data.path ?? null, bytes: data.bytes ?? null };
  }

  /** Import a patch JSON string or object. Throws with validation errors. */
  import(raw) {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const result = validatePatch(parsed, { mapId: this.mapId });
    if (!result.ok) throw new Error(result.errors.join('\n'));
    return result.patch;
  }

  /** Download the current state as a portable patch file. */
  export(state) {
    const patch = createPatch({
      mapId: this.mapId,
      baseRevision: this.baseRevision,
      ...state,
      environment: state.environment ?? this.environment,
      vehicles: state.vehicles ?? this.vehicles,
      cameras: state.cameras ?? this.cameras,
    });
    const blob = new Blob([`${JSON.stringify(patch, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${this.mapId}.editor-patch.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return patch;
  }

  saveDraft(state) {
    try {
      localStorage.setItem(DRAFT_PREFIX + this.mapId, JSON.stringify({
        savedAt: new Date().toISOString(),
        baseRevision: this.baseRevision,
        ...state,
        environment: state.environment ?? this.environment,
        vehicles: state.vehicles ?? this.vehicles,
        cameras: state.cameras ?? this.cameras,
      }));
    } catch { /* quota or private mode: drafts are optional */ }
  }

  readDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_PREFIX + this.mapId);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  clearDraft() {
    try { localStorage.removeItem(DRAFT_PREFIX + this.mapId); } catch { /* ignore */ }
  }
}
