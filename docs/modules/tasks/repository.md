# Project Repository

The Project Repository is a large Modal opened from the TODO Project rail. The left Project rail
is a filtered view, not the owner of the data: it only shows **active** Projects. Idle and archived
Projects stay in the repository tree.

## Data

Tasks schema 29 adds:

- `TodoRepositoryFolder { id, title, parentId, order, createdAt, updatedAt }`;
  `parentId: null` is the repository root.
- `TodoProject.activity: 'active' | 'idle'`,
  `repositoryFolderId: string | null` and `repositoryOrder: number`.
- `archivedAt` keeps its existing meaning; the visible state is derived:
  `archivedAt` → `archived`, otherwise `activity`.

The document stores `repositoryFolders` next to `projects`. Folders and Projects
are mixed within a parent by `order` / `repositoryOrder`; folders sort before
Projects when the order ties, then by title and id.

Migration v28 → v29 gives every existing Project `activity: 'active'`,
`repositoryFolderId: null` and `repositoryOrder: index` (rail order), and creates
an empty folder list.

## States

| state | left rail | repository | editable |
| --- | --- | --- | --- |
| `active` | yes | yes | yes |
| `idle` | no | yes | yes |
| `archived` | no | yes | no (existing read-only rule) |

Switching state never deletes a Project. Changing the selected active Project to
idle/archived falls back to another active Project; switching idle/archived back
to active makes it appear in the rail again.

## Tree behaviour

- root is a virtual row; folders can contain subfolders and Projects
- `NEW FOLDER` / `NEW PROJECT` use the selected folder (or selected Project's
  folder) as the parent; the root is used when nothing is selected
- folder names are unique among siblings (case-insensitive); Project titles are
  not
- rename is available from the folder panel and the context menu
- dragging a Project or folder onto a folder moves it inside; dragging onto the
  root moves it to the root
- a folder cannot be moved into itself or one of its descendants; the store and
  the UI both reject it
- fold state is persisted per Workspace in
  `localStorage["ditto:tasks:repository-expanded:<workspaceId>"]`; the first visit
  expands only top-level folders (not every nested folder), new folders open
  their parent and themselves, and deleted ids are pruned
- deleting a folder never deletes Projects: its direct Projects and child
  folders move up to the parent and receive fresh sibling orders
- deleting a Project is a destructive TODO action with a confirmation; it
  removes the Project's Tasks, trash entries and LOOP templates as the existing
  `removeProject` contract does

## Properties panel

The right panel is intentionally read-only except for state. It shows title,
description, Collection, repository path, task counts and last activity, then the
`ACTIVE` / `IDLE` / `ARCHIVED` switch. `OPEN TASKS` is only offered for an active
Project because idle/archived Projects are outside the rail; setting a Project
active reveals the action.

## Files

- model / sanitize: `features/todo/model.ts`
- migration: `features/todo/migration.ts` (`migrateV28ToV29`)
- repository document persistence: `features/todo/repository.ts`
- store actions: `features/todo/store.ts` (`createRepositoryFolder`,
  `renameRepositoryFolder`, `deleteRepositoryFolder`, `moveRepositoryFolder`,
  `moveProjectToRepository`, `setProjectState`)
- pure tree helpers: `features/todo/repository-tree.ts`
- view: `views/todo/TodoRepositoryView.vue` (large `TodoModal`, opened from the rail)
- delete confirmation: `views/todo/TodoConfirmModal.vue` (shared `UiModal` question box), not a
  custom repository dialog
- mode: not a browse mode; `TodoProjectRail.vue` owns the modal entry

## Modal layout

- `TodoModal` shell: `PROJECTS / ALL PROJECTS` kicker, `PROJECT REPOSITORY` title, close action,
  plus the description and active / idle / archived / total counts inside the **same title bar**.
- width `min(1180px, 100vw - 48px)`, height `min(88vh, 820px)`; the body is unpadded and fills the
  modal.
- left tree and Project properties share the body; the properties column is **30%** wide (tree
  70%). All labels / rows / facts were enlarged for readability relative to the earlier full-page
  draft.
- Hangar uses no hard borders or square plate corners here: rounded modal / plates, soft shadows,
  borderless buttons and status chips.

## QA

`npm run qa:module -- tasks` opens the repository from the rail and captures
`tasks-repository`, `tasks-repository-menu` and `tasks-repository-project` in every
active theme. The fixture seeds `Work` with `Research`, active `Ditto` /
`Product Launch`, an idle `Idle Lab`, and an archived `Old Sprint` under `Archive`.
