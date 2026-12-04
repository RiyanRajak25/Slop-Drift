# Editor patches

Slop Drift Studio writes one semantic patch per map here:

```text
content/editor-patches/maps/<map-id>.json
```

A patch stores only the authored placement overrides, added/removed object records and the
environment / vehicle / camera overrides. It never stores the Three.js scene, and it is never read
by a production build.

- The folder is created automatically on the first save.
- Files are written by the development-only Vite middleware in `tools/editor/viteEditorPlugin.js`.
- A patch is safe to commit when the map change should ship in development and in the normal build.
- Deleting a patch reverts that map to its authored data.
- Do not hand-edit a patch unless you keep `schemaVersion`, `mapId` and the stable ids intact; the
  editor validates every file before applying it and ignores invalid files with a console warning.

See `docs/EDITOR.md` for the save, export, import and draft workflows.
