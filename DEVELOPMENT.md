# Motion Sozai Tool 0.7.0

## Modules
- `src/main.js`: UXP entrypoint, application state and library operations.
- `src/workspace.js`: folder tree, sidebar splitter, context menu and progress UI. No Premiere dependency.
- `src/host.js`: native project import/export and media relocation.
- `src/direct.js`: direct insertion and conservative collision planning.
- `src/preview.js`: frame export; existing double-buffer playback remains in main.js.
- `src/pack.js`, `src/library.js`: .msozai and .mslib codecs. Formats unchanged.
- `src/settings.js`: persistent storage paths and FPS settings.

The entrypoint's require paths are rooted at the plugin directory; nested CommonJS modules resolve relative to their own module folder. Do not replace these indiscriminately. Keep the manifest ID unchanged for existing plugin storage.

Folders are represented by slash-separated category paths, preserving old metadata. Parent selections include descendants, including during folder export. Right-click or the ellipsis opens the action menu at the top of the asset pane. Dragging thumbnails onto folder rows is experimental; no drag payload is sent to Premiere as a native timeline import. Width changes via splitter or slider are saved with localStorage if supported.

Progress is phase-based, measured in completed frames/files/assets. Indeterminate host operations show processing, not an invented percentage. Insertion stops if a source clip is unreadable; destination tracks with unreadable items are excluded and treated as potentially occupied. Auto-creation of tracks for direct clones is not implemented: Adobe documents track creation for project-item insert, not for clone. The existing separate nest option remains. Native media drag to timeline is documented for Premiere 27.0+ and does not preserve multi-track editable sequence layouts. Shared native project migration, selection-only save, replace, quick edit, audio playback, sync, trash, tags, backups scheduling and version history are deferred.

## Test on Premiere 26.2
Back up library first. Unload, replace files, Load. Verify old assets, nested folder creation, parent scope export, slider/splitter, context menu and folder drag, preview and actual insertion in a copy of a complex sequence. Inspect logs. Do not treat Node tests as host verification.
