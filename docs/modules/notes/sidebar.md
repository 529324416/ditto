# Notes sidebar

The Notes sidebar is the right column of the Notes surface. It is a generic
container for module views; the first view is the [AI chat](../../tools/ai-chat.md)
in an embedded shell. It is not an external panel window and does not own its own
BrowserWindow or theme renderer.

## Surface

- `NotesView` renders it inside `.notes-surface` after the document panels:
  `NotesTree | panels | NotesSidebar`. Every column is an independent card now:
  the tree, each panel and the sidebar own a full border and `--radius-card`,
  separated by a 6px surface gap, so the sidebar is no longer fused to the last
  panel.
- default width 380, range 320–760; the left edge is draggable and the width
  persists in `localStorage`. Opening the sidebar never collapses the file tree
  automatically; both widths are user-controlled.
- header: view title, `OPEN IN FLOATING PANEL` (AI view) and close. The panel
  button only opens / focuses the single `ai-chat` panel; it does not create a
  second panel or a new session.
- the sidebar is visible in Zen mode and for `.canvas` files. The normal toggle
  is the side-panel button in every panel's title bar, immediately after
  `New Panel`; the file tree Menu no longer carries it. Zen exposes its own
  sidebar toggle in the Zen bar because per-panel headers, the tree and its Menu
  are hidden.
- `@media print` hides the sidebar, so PDF export only contains the document.
- the right-side outline hover stays inside the document body; the sidebar does
  not participate in its positioning.
- files: `features/notes/sidebar/NotesSidebar.vue`,
  `features/notes/sidebar/NotesAiChatView.vue`,
  `features/notes/sidebar/store.ts`, integration in
  `views/notes/NotesView.vue`.

## View registry

The frame is intentionally generic: a view owns its own body and receives the
sidebar width / close action from the frame. AI is the only registered view in
this step. Future views can add Outline, Backlinks or Draft without changing the
Notes layout or the sidebar persistence key.

## AI chat embedding

- `AiChatPanel` accepts `embedded` and renders the same conversation through
  `AiChatShell`; the external panel keeps `PanelShell`, while the sidebar uses
  the Notes-owned frame.
- the embedded footer uses two rows (selectors, then tokens + send) so the
  320–380px column stays usable; the session drawer overlays the sidebar instead
  of the 620px panel width.
- the embedded chat keeps its main-window event subscription alive while the
  sidebar is closed, so reopening does not miss a running turn and closing the
  sidebar does not abort the run. The runtime is closed when the window is
  destroyed, the session is deleted, or all subscribers detach.
- the AI panel's titlebar dock action calls the main window's
  `notes.openSidebar('ai')` bridge, which navigates to Notes and opens this view.
- both surfaces share one live Session: both receive the same tokens, tool cards,
  approvals and session switches. While a run is active only the sender
  (controller) may send / stop / approve; the mirror's controls are disabled and
  it shows a read-only banner. See [AI chat](../../tools/ai-chat.md#multiple-hosts).
- the sidebar does not add a second runtime or a per-sidebar session. Closing it
  leaves the panel mirror (if any) attached; the last subscriber window leaving
  persists and closes the runtime.

## Storage

- `ditto:notes:sidebar` in `localStorage`:
  `{ "open": boolean, "width": number, "activeView": "ai" }`.
- machine-local UI state only: it does not enter the Workspace, `.ditto`, cloud
  sync or `ditto-config`.
- the AI session path / provider / model remain in the normal AI session index
  and envelope; this sidebar key only stores layout.

## Theme

The frame uses `--surface`, `--line` and `--radius-card`; the embedded conversation
reuses the AI chat surface tokens and its existing six-theme rules. No
module-specific theme override is required. The surface is listed in
`docs/THEME-DESIGN.md` and must be checked at 1440×920 and 1120×720, including
Zen and Canvas.

## Current boundaries

- one sidebar view (AI); no tabs / view switcher yet.
- no automatic file-tree collapse at narrow widths; the user drags either edge.
- Canvas AI access goes through the Notes tools: `notes_read` returns the parsed
  JSON Canvas document, `notes_diff` reports node-grouped and structural changes,
  and the `notes_canvas_*` tools edit nodes / edges. The sidebar does not inject
  the canvas into the system prompt automatically; the model reads it on demand.
- Timeline files use the same Notes tools for read / diff and the
  `notes_timeline_add_*` tools for appending milestones, regions and time pins.
- multiple AI panel windows are not supported; the panel command opens / focuses
  the single `ai-chat` panel and mirrors the sidebar session.
