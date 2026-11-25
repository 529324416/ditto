# Media Viewer

The Media Viewer is the shared full-window preview for images, video and audio. It is a tool-layer surface: modules pass a stable file id and the viewer resolves the asset itself.

## Layer map

- contract: `src/shared/media.ts` (`MediaViewerKind`, `MediaViewerRequest`, `MediaViewerItem`, `mediaViewerKind`, `mediaViewerItem`, `mediaViewerSource`, `mediaViewerRef`, `mediaViewerSizeLabel`)
- renderer state: `src/renderer/src/stores/media-viewer.ts` (`openMediaViewer`, `closeMediaViewer`, one app-global `state`)
- host: `src/renderer/src/components/MediaViewer.vue`, mounted once in `App.vue`
- base surface: `src/renderer/src/styles/media-viewer.css`
- ownership: this is a **tool-layer** surface, a sibling of the FilePicker / Icon Pool / AI Console. Files and Notes only pass a stable id; neither module owns viewer state and the viewer does not import a module store

## Supported kinds

- image (`image/*` plus common image extensions)
- video (`video/*` plus `mp4` / `webm` / `mov` / `m4v` / `ogv` / `mkv` / ...)
- audio (`audio/*` plus `mp3` / `wav` / `ogg` / `flac` / `m4a` / ...)

PDF / Office / archives / unknown types are not claimed by the viewer and keep the existing "open with the system application" path.

## Source and metadata

- the renderer only receives `ditto-file://asset/<fileId>` via `mediaViewerSource`; the main process resolves the active workspace manifest and streams the blob, including HTTP Range for video seeking. No host path enters the viewer
- metadata: Files passes `{ fileId, name, mime, ext, size }` directly. Notes stores only `files/ref/<fileId>.<ext>`, so it passes `{ fileId, ext }` and the store asynchronously fills the real name / MIME / size from `window.ditto.files.list()` (the Notes side is described in [notes multimedia](../modules/notes/multimedia.md)). A stale async result is ignored by a request sequence counter, so opening another file never applies the previous lookup
- Files owns the underlying library; see [files storage](../modules/files/storage.md) for the record shape

## Entry points

- Files double-click / details `OPEN`
- Notes media `EXPAND`
- Notes image / video double-click
- the native video fullscreen button. Chromium's media controls live in a closed shadow root, so `.notes-media__fullscreen-hotspot` is a transparent sibling button positioned over that icon; it shares `data-media-viewer` with the visible `EXPAND` button. Double-clicking media opens the viewer in `NotesEditor`'s `dblclick` handler; the second mousedown is prevented so ProseMirror's leaf-selection path cannot throw
- opening a video pauses the inline `<video>` it came from, so the same clip does not keep playing behind the viewer

## Playback coordination

- `src/renderer/src/tools/video-playback.ts` installs one document-level `play` listener per renderer window (main window and external panels). When a `<video>` starts, every other video in that window is paused, so Notes / Canvas / Media Viewer never play two videos at once
- `pauseInlineVideos(root)` pauses the videos inside the clicked media wrapper before the viewer opens; audio playback is not coordinated

## Presentation

- one full-window modal with `role="dialog"` and `aria-modal="true"`
- header shows kind / size / extension and `OPEN EXTERNALLY`; footer shows the `files/ref` path and the Esc / outside-click hint
- images render FIT inside the stage with 1–4× zoom (the stage switches to a scroll container when zoomed)
- video uses a native `<video controls autoplay>`; audio uses a native `<audio controls autoplay>` with a centered glyph card

## Accessibility and lifecycle

- opening focuses the close button and remembers the previous active element
- `Esc` and the scrim close the viewer
- unmounting the conditional content releases the video / audio element
- closing bumps the request sequence so an in-flight metadata lookup cannot reopen content

## Theming

- the shell composes the shared `UiModal` (`src/renderer/src/ui/UiModal.vue`), so the
  modal surface / head / title / close material comes from `styles/ui.css` and
  `themes/ui/*.css`
- the stage, zoom, external-open control, audio card and footer still use the
  media-specific `media-viewer__*` rules in `*-ui.css`
- Sci-Fi overrides the filename to the mono face because Michroma is too wide at
  the shared display size

## Screenshots and tests

- Notes QA captures `media-viewer` (image), `media-viewer-video` and the empty-note caret; it also double-clicks the inline video and clicks the native fullscreen hotspot
- Files QA captures `files-media-viewer` and double-clicks a file card
- `tests/media-viewer.test.ts` covers kind resolution, request normalization, invalid ids, ref / size labels; `scripts/test-module.mjs` runs that file for both `notes` and `files` modules
