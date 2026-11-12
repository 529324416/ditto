# File picker

`components/FilePicker.vue` is the shared modal for choosing an existing
workspace file from another module. It is documented under Files because it
reads the Files bridge, even though Notes is its first consumer. The bridge and
storage rules are in [storage](storage.md); the page itself in
[overview](overview.md).

## Shape

- low-coupling shared modal that reads through `window.ditto.files` only, so
  any module can mount it without touching the Files store trio

## Upload

- the footer keeps `UPLOAD` to the right of `SELECT`. It calls
  `window.ditto.files.importFiles(null)`, so main opens the native file dialog
  and the chosen file is imported into the Files root, then the picker reloads
  (thumbnails included) and selects the imported entry for insertion
- the accepted kind follows the picker itself: image mode accepts images, a
  locked picker (for example Notes `VIDEO`) accepts only that type, otherwise any
  file. A file outside the accepted kind is still added to the Files library and
  the footer reports it instead of selecting it
- the picker never bypasses the Files module: import goes through the same main
  store, dedupe and thumbnail scan as a Files-page upload

## Filtering

- `features/files/picker.ts` owns the pure filter / ranking logic
- filters: title search, and type (`all` / images / videos / PDF / documents /
  sheets / archives / audio / code / other)

## Ranking

- title match quality first: exact > prefix > contains, with title weight above
  type
- then `uploadedAt` descending
- then name
- list rows show thumbnail + name + type + upload date
- `mode="image"` locks the type to images, removes the type control and switches
  to a larger image grid

## Image keyboard flow

- the search input starts focused
- ArrowDown selects the current / first image and focuses its grid button
- ArrowLeft / ArrowRight move the selection
- ArrowUp / ArrowDown move by grid row
- ArrowUp on the top row returns focus to the search input
- Enter confirms the focused image
- while the search input is focused, Left / Right keep their native caret
  behaviour

## Styles

- the modal shell composes `UiModal`; search / type / footer controls use
  `UiSearchField` (with `tone="strong"` for the ink search icon), `UiSelect` and
  `UiButton`
- `styles/file-picker.css` keeps the FilePicker layout: filter bar, list rows,
  image grid, thumbnails and footer
- Hangar / Retro-Futurism / Techwear add their primitive material in
  `themes/ui/*.css`; the remaining filter / row / grid overrides stay in the
  existing `*-ui.css` files ([theme design](../../THEME-DESIGN.md))

## Notes integration

- Notes `INSERT FILE` opens file mode and inserts a
  `files/ref/<fileId>.<ext>` link; Notes allows that path in the link mark
  ([notes multimedia](../notes/multimedia.md))
- clicking the card opens image / video / audio in the tool-layer media viewer
  and keeps `window.ditto.files.open` for other types
  ([media viewer](../../tools/media-viewer.md))
- image mode is wired to the Notes `IMAGE` toolbar button
- video mode locks VIDEOS
