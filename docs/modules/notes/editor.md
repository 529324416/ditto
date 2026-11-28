# Notes editor

The Notes editor is the Markdown editing surface: a Tiptap WYSIWYG view, a CodeMirror SOURCE view, and the settings and typography that shape both. Markdown is the single persisted form. This page covers the extension stack, code blocks, math, the slash insert menu, the editing contract notes and typography; the media nodes are in [multimedia](multimedia.md), and storage/save rules are in [storage](storage.md).

## Extension stack

- WYSIWYG: Tiptap 3 `StarterKit` + `@tiptap/markdown` + `TaskList` / `TaskItem` + `Table` / `TableRow` / `TableHeader` / `TableCell` + `Placeholder`. Supported Markdown: headings 1–6, bold/italic/strike, inline code, code blocks, blockquote, ordered/bullet/task lists, links, tables, horizontal rules
- toolbar actions go through Tiptap commands; the link popover inserts a link or applies it to a selection, and math buttons insert an empty inline / block formula and edit it in place. Ctrl+B/I and other standard ProseMirror/CodeMirror bindings remain available
- `ditto://` links are ordinary Markdown links in SOURCE; in WYSIWYG a click jumps to the target module (Task / Project / note / file / folder / script) and pasting a bare address inserts it with the target's live title. The `/` menu inserts either an inline link or a block card (`ditto-card` fence, own line, Tasks card can toggle completion). See [Ditto Links](../../tools/ditto-links.md)
- the toolbar media buttons (`IMAGE`, `VIDEO`, `FILE`) open the shared FilePicker; their modes and the media nodes are in [multimedia](multimedia.md)
- editor font family and size are controlled by `state.editor` and the Notes settings modal

## Markdown is the single persisted form

Markdown text is the single persisted form. The editor serializes on every transaction (`editor.getMarkdown()`), then the store debounces the disk write; loading a file parses Markdown into Tiptap. Markdown syntax that Tiptap does not model can be normalized when switching from SOURCE to WYSIWYG; SOURCE edits themselves are saved verbatim.

## Code blocks

- `StarterKit.codeBlock` is disabled and `CodeBlockLowlight` with `lowlight.createLowlight(common)` supplies highlighting
- `notes-code.css` is imported **after** every theme stylesheet and implements the Visual Studio classic Light / Dark palettes (`#ffffff` / `#1e1e1e` backgrounds, VS keyword / string / comment / number / function / type / variable colours). This is a deliberate theme exception: the code block is an editor surface, while border radius and outer shape still come from the active Ditto theme
- `enableTabIndentation: true` and the user-selected `tabSize` (2 / 4 / 6) make Tab and Shift+Tab indent / dedent inside a code block instead of moving focus; changing the setting updates the live extension options
- `editorProps.handleKeyDown` intercepts plain Enter in a code block and inserts the current line's leading whitespace after the newline
- the toolbar shows a language select only while the cursor is in a code block; it uses `lowlight.listLanguages()` plus the current attribute and writes `codeBlock.language`, which also updates the Markdown fence

## Math

- `@tiptap/extension-mathematics` + KaTeX. It parses `$...$` inline and `$$...$$` block math from Markdown, serializes back to the same syntax, and renders through KaTeX node views
- the toolbar has inline/block math buttons that insert an empty formula node and enter the in-place editor; editing an existing formula is also in place
- inline math uses `extensions/EditableInlineMath.ts`: clicking swaps the rendered KaTeX for a small inline input; Enter or blur commits, Esc cancels
- block math uses `extensions/EditableBlockMath.ts`: clicking keeps the block in place and reveals a textarea under the live KaTeX preview; Enter or blur commits, Shift+Enter inserts a newline, Esc cancels, and the inline REMOVE action deletes the node
- slash-menu math items insert an empty node and enter these editors directly instead of opening a popover
- `katexOptions` uses `throwOnError: false`, `strict: 'ignore'`, `trust: false`
- the block wrapper is a transparent, borderless centered `width: 100%; max-width: 780px` surface with `margin: auto`; `.block-math-inner` and the KaTeX node use `text-align: center`, while `overflow-x: auto` handles formulas wider than the column
- QA measures both the wrapper and the rendered formula center against the prose center, and asserts that the wrapper keeps a transparent background and zero border. `katex/dist/katex.min.css` and its fonts are bundled with the Notes chunk

## Slash insert menu

- typing `/` in a non-code paragraph inserts the slash and opens a floating command menu anchored to the caret. The query is the text between the slash and the cursor, and filtering is English-only: stable ids such as `text`, `header1`–`header4`, `table`, `image`, `video`, `file`, `math-block` plus English keywords match; Chinese labels are display-only
- Arrow Up/Down wraps the active row, Enter applies it; a click outside closes the menu and removes the `/query` trigger. `Esc` only closes the menu and keeps the typed `/query` as ordinary text. When the query matches no item, Enter also closes the menu without a line break and keeps the trigger text
- applying an item deletes the trigger and runs the same Tiptap command as the toolbar (headings, lists, quote, code, table, divider, media picker); `math-inline` / `math-block` instead insert an empty `inlineMath` / `blockMath` node and immediately enter its in-place editor, with no floating math panel
- `NotesSlashMenu.vue` owns presentation and `slash-menu.ts` owns the pure list / filter / navigation helpers; the menu and the formatting toolbar are independent, so users can enable either or both

## Editing contract notes

- draft echo guard: the `watch` compares the raw `modelValue` with the last emitted Markdown before running `stripEmptyVideoBlocks`. That helper also collapses 3+ newlines, which is legitimate inside table Markdown; applying it to every echoed prop called `setContent` on each keystroke and moved the caret to the end of the document
- empty drafts initialize from an explicit paragraph document instead of `''`, because the Markdown extension leaves an empty string as empty HTML and the editor could keep a stale media atom
- editor layout: horizontal padding lives on `.notes-editor__scroll`, while `.notes-prose` is the centered 780px (wide mode 1180px) content column. The scroll container and content wrapper are flex columns and `.notes-prose` fills their height, so the editable surface extends through the blank area below the last block instead of collapsing to the text height
- click-to-focus: a click on the document body outside the editors (soft side margins, blank space below / beside the content, ProseMirror padding) focuses the active editor at the end instead of leaving focus on the page body. Clicks inside ProseMirror / CodeMirror content and on controls keep their native behaviour, and Canvas files are unaffected. A live non-collapsed text selection is never overridden: after a cross-block drag the `click` target is the common ancestor (often `.notes-prose` itself), and refocusing would move the caret to the end and collapse the range
- plain-text clipboard: `extensions/CompactClipboardText.ts` replaces Tiptap's default `clipboardTextSerializer` in both the Notes WYSIWYG editor and the Canvas card editor. The default serializer inserts the block separator before every nested block, so copying a tight list produces `A\n\n\n\nB` (three blank lines); the replacement works on the selection ranges, joins list items with a single `\n`, joins top-level blocks with one blank line (`\n\n`), keeps code-block whitespace intact and keeps partial list-item selections correct. Rich HTML copy is unchanged
- table cell clicks: the Markdown table is a ProseMirror NodeView, and its default mouseup path does not update the selection when the click lands in another cell. `NotesEditor` resolves table-cell mousedown with `view.posAtCoords` and dispatches `TextSelection.near` before the regular mouse flow. QA clicks the first, third and second cells, adds a row and asserts the caret follows each cell
- Techwear focus ring: the theme's global `:focus-visible` uses `--tw-neon`; the Notes contenteditable host is a text surface, so `techwear-ui.css` explicitly clears `.notes-prose:focus` / `.notes-prose:focus-visible` outlines. QA asserts the computed outline style is `none` while editing a table
- block media / formula Enter: when a `fileImage`, `fileVideo` or `blockMath` atom is selected as a NodeSelection, Enter creates or reuses an empty paragraph at the selection's `to` position and places the caret inside it. This prevents ProseMirror's default split from inserting the paragraph above the atom; typed text always starts below the selected block

## Scroll memory

- `features/notes/scroll-memory.ts` stores one scroll ratio (0–1) per note under
  `ditto:notes:scroll:<workspaceId>:<path>` in `localStorage`.
- WYSIWYG (`.notes-editor__scroll`) and SOURCE (`view.scrollDOM`) each save on
  scroll (120 ms throttle) and on unmount, and restore after mount with two
  animation frames so the editor has laid out before `scrollTop` is applied.
- the same ratio covers both modes: switching WYSIWYG / SOURCE, switching notes,
  leaving the Notes route and reopening the app keeps the relative position
  instead of jumping to the top. It is a ratio, not an exact line anchor, so a
  layout with different image heights can land on a nearby paragraph.
- the key is machine-local UI state and never enters the Workspace, `.ditto` or
  cloud sync. The draft panel does not pass a key, so its compact editor keeps
  its existing behavior.

## Typography

- `editor-fonts.ts` stores arbitrary family names (empty = theme default), resolves them to a quoted CSS stack with a theme fallback, clamps font size to 12–24px, text opacity to 30–100%, and text-colour brightness to 0–100%
- the resolved stack is **font → that role's fallback → theme snapshot**: body and code each own one fallback slot (`NOTES_FONT_FALLBACK_DEFAULT` = `Microsoft YaHei UI`), then `var(--font-theme-body)` / `var(--font-theme-mono)`. Those snapshot tokens are theme-owned and separate from the user-overridable `--font-body` / `--font-mono`, so the Appearance interface-font setting cannot rewrite note content. A CSS family list is resolved per character, so glyphs the chosen family lacks fall through to the next family instead of rendering a missing-glyph box — this is what keeps a Latin-only code font readable on CJK text
- installed families are read **once per app run**: the main process caches the OS font table at startup (`loadSystemFonts`), `tools/fonts.ts` keeps the renderer-side promise, and the picker filters that snapshot locally. A font installed while Ditto runs appears after a restart, so opening the picker never waits on `font-list`
- `ui/UiFontPicker.vue` is the shared themed combobox used by all four Notes slots and by Settings → Appearance → Interface font: a button trigger, a teleported panel with its own search input, `↑` / `↓` / `Enter` / `Esc` navigation, click-outside close, per-family preview labels, and a `USE "<typed>"` row for a family outside the snapshot. Because the search box is separate from the value, typing and choosing cannot conflict
- the store persists `{ bodyFont, bodyFontFallback, codeFont, codeFontFallback, fontSize, textBrightness, colorBrightness, tabSize, showToolbar, slashMenu }` under `ditto:notes:editor`. A pre-per-role `fontFallbacks` array is migrated by slot (0 → body, 1 → code); a document without either field keeps the default fallback and an explicitly cleared slot stays empty
- `NotesView` maps typography to `--notes-editor-font`, `--notes-code-font`, `--notes-editor-size`, `--notes-text-brightness` and `--notes-lightness-shift`, and passes `showToolbar` / `slashMenu` to `NotesEditor`
- body font applies to Markdown prose and the SOURCE editor's base text; code font applies to inline code and fenced / indented code blocks. The single size scales every Markdown text size (headings and code use `em`, SOURCE uses a `calc`). Headings keep the theme display face on purpose
- text opacity is an editor-content alpha preference (30–100%, default 100%). `.notes-prose` / `.notes-source` / `.notes-canvas__node` (and the draft panel's prose) receive dimmed `--text*` snapshots via `color-mix`; fenced code syntax tokens are dimmed the same way. Images, media, the file tree, the document head and Notes chrome keep their normal brightness
- text-colour brightness is a second, independent control (0–100%, default 100%). It shifts each text colour's HSL lightness without changing hue or saturation: dark themes map 100 → 80% and 0 → 20% lightness, light themes reverse it. `editor-colors.ts` derives the shift from the theme's body-text lightness so `--text` / `--text-soft` / `--text-muted` / `--text-faint` keep their relative hierarchy; the shift is applied with relative `hsl()` colours in the same `--text*` / `--notes-code-*` override layer. The opacity `color-mix` runs after it, so the two sliders stack
- the base theme lightness is read **after the theme has painted** (`onAppearanceApplied` in the appearance store). Reading `getComputedStyle(document.body)` during the render that follows a theme change returns the previous mode (a view transition swaps the DOM after that render), which used to bake a wrong shift in until the next theme round-trip
- Ditto Link cards (`.notes-ditto-card`) are navigation chrome, not prose: they use the un-dimmed `--notes-theme-*` snapshots and ignore both text sliders, like images and media
- the canvas reuses the same variables (`notes-canvas.css`): card bodies, rich headings, list rows and the card's raw-Markdown textarea follow the body font, while card code blocks and inline code follow the code font. Canvas node text follows both text sliders; canvas toolbar / minimap / chrome keep the theme brightness. Canvas chrome (card type label, `EMPTY` placeholder, toolbar, stubs) keeps the theme mono face

## SOURCE

SOURCE is CodeMirror 6 `basicSetup` + `markdown()` + line wrapping. Its base text uses the body font; a `ViewPlugin` decorates `FencedCode` / `CodeBlock` lines and `InlineCode` marks with the code font, so only actual code switches family. A custom `HighlightStyle` uses only theme tokens (`--text`, `--text-soft`, `--text-faint`, `--accent`, `--danger`) so Retro-Futurism stays within its three colours and Techwear stays neutral.

`Ctrl+/` (`Cmd+/` on macOS) toggles WYSIWYG and SOURCE for the active Markdown note. The shortcut is ignored for Canvas files and while a Notes modal is open; after switching, focus moves into the new editor so typing can continue without another click. The WYSIWYG / SOURCE buttons in the document header expose the same state and show the shortcut in their tooltips.
