# Notes multimedia

Notes embeds workspace files inside Markdown with three Tiptap extensions
(`src/renderer/src/views/notes/extensions/`), all stored in standard or fenced Markdown so
SOURCE and WYSIWYG round-trip. This page covers `FileImage`, `FileVideo` and `FilesLink`,
the media viewer entry, the multimedia context menu, link handling and the toolbar
media buttons. The surrounding editor contract is in [editor](editor.md); the
tool-layer viewer is [media viewer](../../tools/media-viewer.md).

## FileImage

- `FileImage` is a block atom stored as standard Markdown:

```text
![alt](files/ref/<id>.<ext>)
```

- it renders through `ditto-file`; missing or external images are not loaded
- `renderHTML` wraps the `<img>` in `.notes-media.notes-media--image` and appends the shared `.notes-media__expand` button (inline Lucide SVG)
- the wrapper is presentation only: Markdown serialization still uses `renderMarkdown`, and `parseHTML` still matches `img[data-file-ref]`

## FileVideo

- `FileVideo` is a block atom stored as a `ditto-video` fenced block:

````text
```ditto-video
files/ref/<id>.<ext>
```
````

- it renders a native `<video controls preload="metadata">` through `ditto-file`; no media library is added. `ditto-file` answers Range requests with 206 so Chromium can seek / stream video
- it uses the same `.notes-media.notes-media--video` wrapper + `EXPAND` button
- the fenced form is used because Markdown has no standard video syntax; SOURCE mode shows the path and WYSIWYG / SOURCE round-trip through `parseMarkdown` / `renderMarkdown`
- only known video extensions (`mp4` / `webm` / `mov` / `m4v` / `ogv` / `mkv`) create this node; an invalid / empty `src` renders a hidden span instead of a zero-length `<video>`
- `stripEmptyVideoBlocks` removes empty `ditto-video` fences on load, so old notes with the zero-length video bug self-heal and autosave without the empty fence

## FilesLink

- `FilesLink` extends Link. Links whose destination parses as `files/ref/<id>.<ext>` render as `a.notes-file-link` cards with a 42px `ditto-thumb` thumbnail, type badge, border and background; ordinary http(s) links keep the Link mark appearance
- `renderHTML` sets `--notes-file-thumb`; CSS uses `ditto-thumb` plus a document-icon fallback layer
- `ditto-thumb` returns a transparent PNG when a preview is missing, so the card/fallback never produces a broken image or 404 console error

## Media viewer entry

- `.notes-editor` also handles `click`. A click on `.notes-media__expand` reads `data-file-ref` from the wrapper, parses the stable id and calls `openMediaViewer({ fileId, ext })`; the tool-layer viewer then resolves the real name / MIME / size from the Files manifest
- opening a video pauses the inline `<video>` before the viewer mounts; the viewer autoplays its own copy, and the renderer's single-video rule pauses any other inline video that was playing
- ProseMirror would otherwise move the caret or start a node drag on the button, so `editorProps.handleDOMEvents.mousedown` prevents the default for that button
- the image / video `EXPAND` label appears on hover and on keyboard focus

## Multimedia context menu

- `.notes-editor` handles `contextmenu`; a right-click on `.notes-media`, `.notes-file-image`, `video.notes-file-video` or `a.notes-file-link` opens the shared `.notes-menu` popover with a `DELETE` item
- because the image / video node's DOM root is now the `.notes-media` wrapper, the handler calls `posAtDOM` on that wrapper (with the old `pos - 1` fallback) before deleting the atom
- a file link is removed by deleting its text range; the expand button itself does not open the menu
- the scrim closes on outside click and the menu reuses the Notes tree context-menu theme surface

## Links

- links allow absolute `http(s)` and workspace-relative `files/ref/...`; clicking a normal link opens the system browser through `window.ditto.shell.openExternal`
- a `files/ref` link is intercepted by `handleClick`: image / video / audio open in the tool-layer media viewer, other types keep `window.ditto.files.open`
- relative links other than `files/ref`, remote images and Mermaid are not part of this stage

## Clipboard

- `Ctrl+C` on a selected image / video block, or `COPY` in the multimedia context menu, writes the real media to the OS clipboard; the default ProseMirror serialization would only expose a `ditto-file://` URL that no external app can read
- images are decoded by Chromium at natural size and re-encoded as PNG, then handed to the main process (`clipboard.writeImage` bridge) because the clipboard only accepts raster data; WebP / GIF / AVIF therefore also work, with an animated GIF copied as its first frame
- videos are not representable as clipboard bitmaps: the Files entry is materialized as a real file with its display name (hard link, copy fallback) and put on the clipboard as a Windows file-drop list via `Set-Clipboard -LiteralPath`; Explorer and chat clients then receive the video file itself
- the renderer only sends file ids / PNG bytes; the main process resolves the Files manifest and validates the payload, so the renderer never holds a host path
- text copy is untouched: the handler only intercepts a `NodeSelection` of `fileImage` / `fileVideo`. Success and failure are reported through the shared notice bus
- Canvas image-card copy is separate from Markdown media-block copy: an all-image Canvas selection puts its `files/ref` lines on `text/plain` (plus the Canvas token marker), so pasting into Markdown WYSIWYG or SOURCE resolves those refs into image nodes that reuse the same Files assets instead of importing a duplicate bitmap. Mixed / non-image Canvas selections keep the placeholder text
- **pasting an image** (a copied web image / screenshot with no host path) goes through `clipboard` → `FilesStore.importBytes`: the main process reads the current clipboard bitmap, writes it as a normal content-addressed PNG (or the clipboard's image MIME), creates a `pasted-image-<timestamp>.<ext>` entry in the **hidden Notes attachment scope**, and returns the `files/ref` node. WYSIWYG / Canvas card editor paste inserts the image atom; SOURCE paste inserts the equivalent `![alt](files/ref/...)` Markdown; pasting on an empty Canvas creates an image `file` node directly
- the image is never embedded as a base64 data URL, so Markdown stays content-addressed and deletion still goes through the Files store; the hidden entry is not listed in the Files page / FilePicker, but `ditto-file`, thumbnails and `refs()` resolve it. Clipboard images with a real host path keep the existing path-import route

## Drag, drop and paste

- Notes accepts three media sources: a Files drag, an OS file drop / paste, and a
  copied `files/ref/...` line (the Files module's `Ctrl+C` or `COPY REFERENCE`).
- `features/notes/media-transfer.ts` normalizes them into `{ id, name, ext, mime }`
  and decides image / video / other. Images become `fileImage`, videos
  `fileVideo`, and other files a `FilesLink` text link.
- A Files drag carries `application/x-ditto-files` plus
  `application/x-ditto-files-meta`; the metadata avoids a manifest round-trip.
  OS file drops are imported into the **hidden Notes attachment scope**
  (`files.importPaths(..., 'hidden')`), then referenced; a copied `files/ref` is
  resolved through the Files manifest for its display name. A drop whose content
  already exists as a library entry reuses it and stays visible in Files.
- WYSIWYG drop inserts at the pointer position; paste inserts at the caret.
  `hasMediaTransfer` only intercepts real media so normal text / HTML paste and
  ProseMirror's own drop handling remain unchanged.
- Canvas: dropping on a text card appends the Markdown to that card; dropping on
  empty canvas (or a non-text card) creates a new text card at the drop point;
  pasting image media with no card editor open creates image `file` nodes at the
  viewport center (several images form one horizontal strip), while non-image
  media still creates a text card. Inside a card editor, drop / paste inserts at
  the caret.
- Clipboard-only bitmaps (for example a screenshot with no host path) are
  imported through the dedicated clipboard image bridge into the hidden Notes
  attachment scope; the path-based media-transfer route does not see them.

## Toolbar media buttons

- the toolbar has `IMAGE`, `VIDEO` and `FILE` buttons that open the shared [FilePicker](../files/file-picker.md) (`mode="image"` for images, locked `video` type for video, file mode for attachments)
- the FilePicker picks entries from the workspace [Files library](../files/overview.md); the chosen `files/ref` ids are what the three extensions persist. Picking an existing library file adds no copy, and the file stays visible in Files; only OS drops / clipboard images create hidden Notes attachments
- the hidden attachments are browsable read-only from the Files page rail (`NOTES ATTACHMENTS`); there is no rename / move / delete there. Removing the reference from the Markdown / Canvas source is the delete action: the entry leaves the viewer on the next reconcile and is removed after the 24 hour orphan window
