# THEME-TRANS — 主题系统模板化交接

> 基线提交：`06c40e5 test(qa): add a Tasks new-task modal baseline`
> 本文档本身按用户要求 **未提交**，保持在根目录作为下一会话的启动说明。
> 工作区：`D:\Projects\Node\ditto`；当前分支 `master`。

---

## 1. 任务目标与开发目的

### 1.1 背景

Ditto 有五个活跃主题体验：Business、Sci-Fi、Hangar、Retro-Futurism、Techwear。
同一套界面在五个主题下都要成立，但此前每个模块各自维护自己的按钮、输入框、下拉、Modal、行、卡等材质：

- 模块 CSS + 主题 CSS 形成 N×M 的重复维护；
- 同一个控件在不同模块里尺寸、边框、hover/focus 语义逐渐分叉；
- 新增主题时要逐模块补规则，成本高且容易漏。

### 1.2 目标

把“主题表达”拆成三层：

1. **共享 UI 原语层**：`src/renderer/src/ui/`，负责结构、交互、无障碍与基础材质。
2. **主题材质层**：`src/renderer/src/themes/ui/<theme>.css`，只针对 `ui-*` 类写主题差异。
3. **模块布局与真实大组件**：模块只负责自己的布局、状态和结构复杂的专属表面（树、画布、图谱、媒体舞台等）。

核心约束：

- **不牺牲主题质量**：迁移前后启动结果应一致，不把五个主题压成同一种视觉。
- **纯代码层优化**：不改变数据、schema、IPC、Workspace 或功能语义。
- 原语不出现 `themeId` 分支；主题差异只通过 CSS token / `ui-*` 材质层表达。
- 结构性大表面（Notes 树、Canvas 图、任务看板/流图等）保留 bespoke，不强塞进原语。
- 每个批次小步提交，改前/改后截图逐像素对照，保留基线。

### 1.3 成功标准

- 常用控件由原语承载，模块 CSS 中不再重复定义按钮 / 输入 / 下拉 / 分段控件 / 基础 Modal 壳。
- 五主题都有对应 `themes/ui/<theme>.css` 材质，Business 与 Sci-Fi（含 Light）显式核对，Hangar / Retro / Techwear 逐项核对。
- 迁移批次通过模块级 QA（`qa:module -- files`、`qa:notes` 等），像素差异只剩抗锯齿 / 原生控件绘制噪声。
- 未迁移的结构性表面在文档中有明确“刻意保留”理由，而不是遗漏。

---

## 2. 已完成推进

### 2.1 共享原语层

目录：`src/renderer/src/ui/`
基础材质：`src/renderer/src/styles/ui.css`
主题材质：`src/renderer/src/themes/ui/business.css`、`scifi.css`、`hangar.css`、`retro-futurism.css`、`techwear.css`

已建立的原语：

| 原语 | 关键 API / 说明 |
| --- | --- |
| `UiPanel` | 内容面板壳 |
| `UiPanelHead` | 面板头 |
| `UiButton` | `size`: `md / sm / icon / xs`；`variant`: `default / primary / danger`；`accent`、`strong` |
| `UiSearchField` | `tone`: `default / strong` |
| `UiSegmented` | `variant`: `default / separated`；`size`: `md / sm` |
| `UiNavRow` | 导航行 |
| `UiCard` | 卡片 / 选择卡 |
| `UiModal` | `open`、`kicker`、`title`、`role`、`layer`、`overlayClass / headClass / closeClass / bodyClass / footerClass`、`showClose`、`closeTitle`；slots：`heading / actions / default / footer`；暴露 `focusClose()` |
| `UiInput` | `size`: `sm / md / lg`；`tone`: `default / sunken`；`focusRing`；`mono` |
| `UiSelect` | `size`: `md / sm`；`tone`: `default / sunken` |
| `UiTextarea` | `modelValue`、`rows`、`size`: `sm / md / lg`、`tone`: `default / sunken`、`focusRing`、`mono` |
| `UiRange` | `modelValue`、`min`、`max`、`step`、`width`: `md / full`、`ariaLabel` |

要点：

- 原语使用普通 `.ui-*` 选择器，不再用 `:where()` 降特异性（早期曾因零特异性输给全局 `button` reset）。
- `UiButton` 的 Techwear 主按钮通过 `accent + strong` 进入 neon / 600 字重分支；Business / Sci-Fi 主按钮仍走 `--accent`。
- `UiInput` / `UiSelect` 的 `tone="sunken"` 是通用背景档；Retro 的 sunken input 额外使用 mono，但这只影响该变体。
- `UiSegmented` 的 `separated` 是独立按钮组，不是连体组；`themes/ui/*` 的连体规则必须排除 `[data-variant='separated']`。

### 2.2 模块迁移

#### Files

- `FilesView.vue`、`FilesPromptModal.vue`、`FilesConfirmModal.vue`、`FilesTrashModal.vue`、`files.css` 已迁移。
- Media Viewer 外壳迁移到 `UiModal`。
- FilePicker 迁移到 `UiModal` + `UiButton` / `UiSearchField`（`tone="strong"`）/ `UiSelect`。
- 保留：媒体舞台 / 工具条、FilePicker 的 filters / 列表行 / 图片网格 / 缩略图等结构性表面。
- 像素结果：25 张 Files 截图中 18 张 0 diff；剩余为 SciFi meta 文字、Media Viewer footer 文字抗锯齿、背景模糊 / 亚像素噪声，最大 80/255。FilePicker 五主题中 4 张 0 diff，Hangar 仅搜索图标 415 px / 最大 5。

#### Notes

- 六个 Modal（prompt / confirm / conflict / settings / icon / canvas settings）统一使用 `views/notes/NotesModal.vue`（`UiModal` 薄包装）。
- Notes Prompt 名称输入使用 `UiInput`：`size="lg"` / `tone="sunken"` / `:focus-ring="false"`。
- 15 个 Notes 按钮统一使用 `views/notes/NotesButton.vue`（`UiButton` 包装）：
  - 14px padding、6px gap、0.07em 字距；
  - 主色 `--accent-fill`；
  - Retro primary 保留 ink 边框 + 2px 硬阴影；
  - Techwear primary 保留 neon + 600 字重。
- Notes 工具栏块样式 / 代码语言下拉使用 `UiSelect` `size="sm"` / `tone="sunken"`。
- 链接弹层与数学就地编辑输入使用 `UiInput` `size="sm"` / `tone="sunken"` / `mono` / 无 focus ring；Tiptap Extension 创建的 DOM 手动补 `ui-input` 与 data 属性。
- Notes 设置的 OUTLINE SIDE、OFF/ON 使用 `UiSegmented` `separated`；2/4/6 Tab 尺寸使用 `separated` + `size="sm"`。
- 字号滑块与 Canvas TENSION 滑块使用 `UiRange`。
- 删除的 Notes 重复规则：`.notes-button` base/主题、`.notes-side-select`、`.notes-tab-sizes`、`.notes-font-size input[type=range]`、`.notes-canvas-settings__range`、`.notes-link-popover__input` 材质等。
- Notes 刻意保留 bespoke：文件树行（缩进 / chevron / 拖拽 / 行内 actions / 选中线）、字体 combobox、工具栏图标按钮、树 footer、Canvas 节点/边/小地图。
- 验证：
  - `qa:notes` 五主题 × 26 surfaces = 130 张，0 renderer error；
  - 1120×720 五主题 × 26 surfaces = 130 张，0 renderer error；
  - Modal / 设置 / 输入迁移后大多 0 diff，剩余为 1–3k px、最大 ≤ 36 的抗锯齿或原生 range 绘制差异。

#### TODO / Tasks

- **New Task Modal 视觉基线**：`scripts/qa/capture.mjs` 的 Tasks 分组新增 `tasks-new-task`；五主题各 11 张 Tasks 截图，基线在 `devlog/screenshots/baseline-tasks-modal/`。
- **New Task Modal 壳已迁移**：
  - 新增 `views/todo/TodoModal.vue`（`UiModal` 薄包装）与 `views/todo/todo.css` 布局层；
  - footer 固定：表单在 body 内滚动，footer 在 `UiModal` footer 槽，submit 用 `form="todo-task-form"` 关联；
  - 保留 `.todo-modal*` 类名，现有五主题规则继续命中；本轮**没有删除**任何 TODO 主题规则；
  - 保真：head / body / footer 继承表面色恢复子像素抗锯齿；Business / Sci-Fi / Retro 头部与 footer 补 31px 滚动条沟槽，Hangar 头部 22px，Techwear body / footer 透明；
  - 验证：Tasks 五主题 1440×920 + 1120×720 各 55 张，0 renderer error；Business / Sci-Fi / Hangar / Retro 除顶部 4–6px 抗锯齿外与基线无差异，Techwear 仅关闭按钮 1px 偏移；submit / Esc 冒烟通过。
- **New Task Modal 控件已迁移（1b）**：
  - Project / Group / Priority → `UiSelect`（`:value` + `@change`，NO GROUP 的 `''` ↔ `null`）；Title / Link / Due → `UiInput`；NOTES → 新增 `UiTextarea`；
  - 新增 `.ui-textarea` 基础材质，三个 `themes/ui/<theme>.css` 的 input/select 组补齐 `.ui-textarea`；
  - TODO 字段配方移到 `todo.css`，用三类别选择器保留方角 / `--bg` / 40px / 14px 外观；Hangar / Retro 的 `.todo-modal__field` 主题规则保留并继续赢；
  - 删除 TodoTaskModal 的 scoped 字段材质（约 50 行）；字段主题规则**未删**，留待材质归一化；
  - 验证：五主题 1440×920 / 1120×720 与固定 footer 基线逐像素对照，全部仅顶部 4–5px 抗锯齿（max ≤ 12）；锁定项目、group / priority change、submit、Esc 冒烟通过。
- **Collection Modal 已迁移（Batch 2）**：
  - Collection Modal 使用 `TodoModal`；`TodoModal` 增加 `overlayClass / headClass / closeClass / bodyClass / footerClass / closeIconSize`；
  - 删除 Collection 的 scoped 壳 CSS；620px 宽度、body 16×22、footer 12×22 / 细顶线由 `todo.css` 保持；
  - Retro-Futurism 下原先不可见的 Collection 标题现在由共享 head 的 paper 色规则显示（修复）；四主题几何不变，head / body / footer 文本从灰度 AA 变为子像素 AA；
  - QA：新增 `tasks-collection` surface（Tasks 11→12，总 27→28），基线 `baseline-tasks-collection/`；五主题各 12 张、0 renderer error；创建 / 重命名 / 删除 / footer CLOSE 冒烟通过。
- **Tag Template / Trash Modal 已迁移（Batch 3）**：
  - Tag Template：900×640 固定高度、220px 列表 + 编辑区两列、footer 在编辑区内部；body grid / head 18×20×14 / 30px close / 62% overlay 由 `todo.css` 保持，SciFi 不继承 Task Modal 的切角 clip-path；
  - Trash：680px、body 10×22×16、12×22 细线 footer 由 `todo.css` 保持；Retro 下原先不可见的标题现在由共享 head 的 paper 色规则显示（修复）；
  - 删除两个 Modal 的 scoped 壳 CSS；主题规则未删；
  - QA：新增 `tasks-tag-template` / `tasks-trash`（Tasks 12→14，总 28→30），基线 `baseline-tasks-tag-template/`、`baseline-tasks-trash/`；五主题各 14 张、0 renderer error；Tag Template 创建 / 保存与 Trash CLOSE 冒烟通过。
- **Project Modal 已迁移（Batch 4）**：
  - 920px 两列（`1fr` + 300px TASK TEMPLATE）；form `18×22` padding，footer 固定；footer 用 `margin:14px 0 20px` + `padding:6px 22px 0` 复刻旧 form gap / padding，submit 用 `form="todo-project-form"`；
  - 嵌套 Collection / Tag Template 改为 Project Modal 之后的兄弟节点 + `layer="confirm"`（350 > 320）；
  - Retro 下原先不可见的 Project 标题由共享 head 的 paper 色规则显示（修复）；几何与旧版一致，仅文本 AA；Techwear close 1px；
  - QA：新增 `tasks-project`（Tasks 14→15，总 30→31），基线 `baseline-tasks-project/`；五主题各 15 张、0 renderer error；Project 重命名保存冒烟通过。
- **Task Settings / Dependency Modal 已迁移（Batch 5）**：
  - Project Modal 的 TASK TEMPLATE `PRIORITY` 从原生 `<select>` 换成 `TodoSelect`（Project Modal 内 `nativeSelects=0`），与 DEFAULT TASK GROUP / Collection / Tag Template 共用触发器和菜单材质；
  - Task Settings：720px / body 16×22 gap 15 / footer 12×22 细线；Dependency：640px / 同节奏；head / close 由 `TodoModal` 壳接管；
  - 删除两个 Modal 的 scoped 壳 CSS；Retro / Hangar 的 footer 主题材质仍由主题规则赢；
  - QA：新增 `tasks-dependency`（Tasks 15→16，总 31→32），Task Settings 基线 `baseline-tasks-task-settings/`，Dependency 基线 `baseline-tasks-dependency/`；五主题各 16 张、0 renderer error；Task Settings 标题 + footer CLOSE、Dependency footer CLOSE 冒烟通过。
  - 后续修复：Task Settings 的 TASK GROUP / PRIORITY 原生 select 改为 `TodoSelect`；`TodoSelect` 菜单 Teleport + fixed + z 380 + 视口翻转 / max-height，TASK GROUP 触发器保持 100% 宽。
- **Global Search 已迁移（Batch 6）**：
  - 1120×760 两栏壳；filters 行固定在 body 顶部，results / detail 继续内部滚动；head / close / overlay 由 `TodoModal` 接管；
  - overlay 保留 20px；Retro 的 gsearch scrim 仍是 paper 88%（高 specificity 规则压过通用 `.todo-modal__overlay`）；
  - QA：`tasks-search` 五主题对照仅文本 AA；Hangar 底部 6px、Techwear close 1px；基线 `baseline-tasks-search/`。
- **EDIT 视图字段（Batch 7）**：
  - Business / SciFi 右栏 TITLE → `UiInput`、GROUP NOTES → `UiTextarea`、PRIORITY → `UiSelect`（`:value` + `@change`）；
  - `:focus-ring="false"` 保留旧无焦点环；`.todo-field` / `.tsf-field` 补 `border-radius: 0`；字段配方 / 主题规则未删；
  - QA：`tasks-edit` 1440 / 1120 选中任务右栏对照，Business / SciFi / Retro / Techwear 0 diff，Hangar max 24 抗锯齿；标题保存 / 优先级切换冒烟通过；基线 `baseline-tasks-edit/`（1440 + 1120 默认页）。
- **KANBAN 视图（Batch 8）**：
  - 确认整张看板是 bespoke（列 / 卡 / 虚线 `+` tile 没有共享原语适配），主题材质保留在三个 `*-ui.css`；
  - 补列 `aria-label` / `role`、卡片 `focus-visible`，清理 Techwear `.kanban-column--overdue` 死规则；
  - 1440×920 + 1120×720 五主题基线 `baseline-tasks-kanban/`；1120 下横向滚动是有意行为；Tasks 五主题 16 张、0 renderer error。
- **CALENDAR 视图（Batch 9）**：
  - bespoke 月历 + 右侧选中日详情；无共享原语适配；
  - 修复 Retro-Futurism 黑色 toolbar 上月份导航 / TODAY / 月份标题的 ink-on-ink 对比度（paper 描边 + 文字，hover 红），hint 改 paper 62%；
  - 补月份导航 / 日期格 `focus-visible`；1440×920 + 1120×720 基线 `baseline-tasks-calendar/`；Business / SciFi / Hangar / Techwear 0 diff，Retro 仅 toolbar 981 px >40。
- **LOOP 编辑器字段（Batch 10）**：
  - TITLE → `UiInput`，NOTES → `UiTextarea`，PROJECT / TASK GROUP / PRIORITY / DAY OF MONTH → `UiSelect`（`:value` + `@change`，ROOT `''` ↔ `null`），START DATE / INTERVAL → `UiInput`（数字用 `:model-value` + `@update:model-value`）；
  - 保留 `.loop-field` 的 38px / 方角配方和 Hangar / Retro 字段主题规则；STATUS / FREQUENCY / WEEKDAYS 按钮组保持 bespoke；
  - 1440 / 1120 初始 + 滚动到底部逐像素对照：Business / SciFi / Retro / Techwear 0 diff，Hangar max 25；标题 / 优先级 / 月日 / 间隔 / 预览 / 保存冒烟通过；基线 `baseline-tasks-loop/`。
- **FLOW 属性面板（Batch 11）**：
  - 画布 / 节点 / 连线 / 时间线 / 只读信息保持 bespoke；选中节点后的 TASK DETAIL 中 TITLE → `UiInput`、PRIORITY → `UiSelect`；
  - 保留 `.flow-inspector__field` 28px / sunken / 方角，补 `border-radius: 0`；主题 `.flow-inspector__field input / select` 规则继续命中；
  - 新增 `tasks-flow-inspector` surface（Tasks 16→17，总 32→33），基线 `baseline-tasks-flow-inspector/`（1440 + 1120）；标题 / 优先级修改后节点即时更新冒烟通过。
- **GANTT 视图（Batch 12）**：
  - SCOPE 已用 `TodoSelect`、FROM / TO 已用 `TodoDatePicker`；左表 / 时间轴 / bars / 依赖线保持 bespoke，没有强行换 LENGTH / presets；
  - 补 LENGTH `aria-pressed`、segment / preset `focus-visible`、bar `aria-label`；
  - 1440×920 + 1120×720 五主题基线 `baseline-tasks-gantt/`；五主题 0 diff，Tasks 17 张、0 renderer error。
- **STATS 视图（Batch 13）**：
  - 纯只读图表页，没有共享原语可迁；保 bespoke；
  - 修复 Retro-Futurism 三张 stats board 黑标题条首列 `01 / OVERVIEW` 等黑底黑字（首列 paper、末列 paper 62%）；base `span:first-child` 比主题 head 规则更具体；
  - 1440×920 + 1120×720 五主题基线 `baseline-tasks-stats/`；Business / SciFi / Hangar / Techwear 0 diff，Retro 仅三条 header 文字（1370 px >40）；Tasks 17 张、0 renderer error。
- **阶段 D 视图层完成**；下一步进入阶段 E。
- **阶段 E 清理（Batch 14）**：
  - 只删可证明 dead 的 TODO 主题选择器：`.task-settings__field select`（TASK GROUP / PRIORITY 已改 TodoSelect）、`.gantt-grid`、`.tag-template-modal__section-head`、`.todo-date-picker__panel`、`.todo-date-focus-banner`；
  - Task Settings / Tag Template / GANTT 清理后对照 max ≤ 9、无 >40；其余 `.todo-*` / `.collection-modal*` / `.task-settings*` / `.dep-modal*` 仍是 bespoke 材质来源，保留；
  - `npm run test:module -- tasks` 180/180；`npm run qa:themes` 五主题 × 33 surfaces = 165 张，0 renderer error，theme-gate 通过。
- **阶段 E 完成**；EDIT 的行 / 筛选条 / 模式切换保持 bespoke。
- **成本复盘**：`docs/THEME-MIGRATION-COST.md` 记录 8 个 Modal scoped CSS 3172→2442（-730，-23%）、净代码 -193、7 个后续 Modal 主题新增 0 行、TODO 主题 selector 1146→1142（-0.3%）；结论是“新表面成本明显下降，新主题成本下降有限”。

### 2.3 文档、QA 与基线

- 文档：`README.md`、`docs/ARCHITECTURE.md`、`docs/desktop/theme-system.md`、`docs/THEME-DESIGN.md`、`docs/modules/files/*`、`docs/modules/notes/*`。
- QA：
  - `scripts/qa/capture.mjs` 的 Files / Tasks capture 更新；
  - `scripts/qa/notes.mjs` / `notes-matrix.mjs` 更新；
  - 所有 Electron QA 使用 display index `1`。
- 基线目录：
  - `devlog/screenshots/baseline-files/`
  - `devlog/screenshots/baseline-filepicker/`
  - `devlog/screenshots/baseline-notes-shell/`
  - `devlog/screenshots/baseline-tasks-modal/`
  - `devlog/screenshots/baseline-tasks-modal-fixed-footer/`（固定 footer 后的 1440×920 / 1120×720 基线）
  - `devlog/screenshots/baseline-tasks-collection/`（Collection Modal 五主题 1440×920 基线）
  - `devlog/screenshots/baseline-tasks-tag-template/`（Tag Template Modal 五主题 1440×920 基线）
  - `devlog/screenshots/baseline-tasks-trash/`（Trash Modal 五主题 1440×920 基线）
  - `devlog/screenshots/baseline-tasks-project/`（Project Modal 五主题 1440×920 基线）
  - `devlog/screenshots/baseline-tasks-task-settings/`（Task Settings Modal 五主题 1440×920 基线）
  - `devlog/screenshots/baseline-tasks-dependency/`（Dependency Modal 五主题 1440×920 基线）
  - `devlog/screenshots/baseline-tasks-search/`（Global Search 五主题 1440×920 基线）
  - `devlog/screenshots/baseline-tasks-edit/`（EDIT 视图五主题 1440×920 + 1120×720 默认页基线）
  - `devlog/screenshots/baseline-tasks-kanban/`（KANBAN 五主题 1440×920 + 1120×720 基线）
  - `devlog/screenshots/baseline-tasks-calendar/`（CALENDAR 五主题 1440×920 + 1120×720 基线）
  - `devlog/screenshots/baseline-tasks-loop/`（LOOP 五主题 1440×920 + 1120×720 初始与底部基线）
  - `devlog/screenshots/baseline-tasks-flow-inspector/`（FLOW 属性面板五主题 1440×920 + 1120×720 基线）
  - `devlog/screenshots/baseline-tasks-gantt/`（GANTT 五主题 1440×920 + 1120×720 基线）
  - `devlog/screenshots/baseline-tasks-stats/`（STATS 五主题 1440×920 + 1120×720 基线）
- 会话日志：
  - `devlog/202611121539.md`（主题原语 / Files / Notes）
  - `devlog/202611130152.md`（TODO 基线 / Task Modal 现状）
  - `devlog/202611130215.md`（TODO Modal 壳 / New Task Modal 固定 footer / 1b 字段 / Batch 2 Collection / Batch 3 Tag Template + Trash / Batch 4 Project / Batch 5 Task Settings + Dependency / Batch 6 Global Search / Batch 7 EDIT 字段 / Batch 8 KANBAN / Batch 9 CALENDAR / Batch 10 LOOP 字段 / Batch 11 FLOW 属性面板 / Batch 12 GANTT / Batch 13 STATS / Batch 14 阶段 E 清理与全量门禁）

### 2.4 提交

| 提交 | 内容 |
| --- | --- |
| `76dafed` | 共享 UI 原语与 Files 迁移 |
| `e9c90a5` | `UiInput` / `UiSelect` |
| `55c8fe7` | Media Viewer 外壳迁移 `UiModal` |
| `db7149a` | FilePicker 迁移 |
| `af13b92` | Notes 六个 Modal 迁移 `NotesModal` / `UiModal` |
| `2276871` | Notes Prompt 输入迁移 `UiInput` |
| `908ab19` | `NotesButton` 与 Notes 按钮迁移 |
| `0c39582` | Notes 工具栏下拉迁移 `UiSelect` |
| `69dfd79` | Notes 链接 / 数学输入迁移 `UiInput` |
| `3910467` | `UiSegmented separated` + Notes 设置分段控件 |
| `de468e8` | `UiRange` + Notes 字号 / TENSION / Tab 尺寸 |
| `1712c1d` | Notes 1120×720 门禁与 bespoke 边界文档 |
| `06c40e5` | Tasks New Task Modal 五主题基线 |
| `52ba6e9` | `TodoModal` 壳 + New Task Modal 固定 footer |
| `e81c620` | New Task Modal 字段迁移 `UiInput` / `UiSelect` / `UiTextarea` |
| `6a686bf` | Collection Modal 迁到 `TodoModal` + `tasks-collection` 基线 |
| `3036963` | Tag Template / Trash Modal 迁到 `TodoModal` + 两个 QA 基线 |
| `6ff75fd` | Project Modal 迁到 `TodoModal` + `tasks-project` 基线 |
| `e5f93fb` | Task Settings / Dependency 迁到 `TodoModal` + PRIORITY 下拉 + date picker 380 |
| `dc35f42` | Task Settings TASK GROUP / PRIORITY 改用 `TodoSelect`（Teleport 菜单） |
| `fd1d2ec` | Global Search 迁到 `TodoModal` + `tasks-search` 基线 |
| `4e2605d` | EDIT 视图字段迁到 `UiInput` / `UiTextarea` / `UiSelect` + `tasks-edit` 基线 |
| `eb82f79` | KANBAN bespoke 审计 + 1440/1120 基线 |
| `f43a2ca` | CALENDAR Retro toolbar 对比度 + focus + 1440/1120 基线 |
| `d491ce4` | LOOP 编辑器字段迁到 `UiInput` / `UiTextarea` / `UiSelect` + 1440/1120 基线 |
| `87e6c5b` | FLOW 属性面板字段迁到 `UiInput` / `UiSelect` + `tasks-flow-inspector` 基线 |
| `f0e9e8a` | GANTT bespoke 审计 + LENGTH / presets / bars 语义 + 1440/1120 基线 |
| `8af0747` | STATS Retro board header 对比度 + 1440/1120 基线 |
| `72eb9de` | 阶段 E dead selector cleanup + 180 tests / 33-surface gate |
| `4d2eb20` | `docs/THEME-MIGRATION-COST.md` 成本复盘 |

迁移收口的代码 / 文档 `HEAD = 4d2eb20`；本文件随收尾提交，不再游离。

---

## 3. 未完成推进与后续

### 3.1 TODO / Tasks（下一会话主线）

TODO 没有使用任何共享原语，且核心 Modal 的样式是 **scoped CSS + 大量主题专属覆盖**；不能照搬 Notes 的 `NotesModal` 迁移方式。建议按以下顺序：

#### 阶段 A：Task Modal 布局试点（已完成）

- 已选择**固定 footer**：footer 移出 form，submit 用 `form="todo-task-form"` 关联；1440×920 / 1120×720 下 footer 始终可见。
- 保真处理：滚动容器从 section 移到 `ui-modal__body` 会让整张 Modal 失去子像素抗锯齿；head / body / footer 补 `background-color: inherit` 后恢复。
- 旧 section 滚动条会让头部窄 9px；Business / Sci-Fi / Retro 用 `is-scroll-body` 给头部与 footer 补 31px 右沟槽，Hangar 保持 22px。

#### 阶段 B：其余 Modal / 字段（已完成）

- Collection / Tag Template / Trash / Project / Task Settings / Dependency / Global Search 已完成；EDIT 右栏字段、KANBAN、CALENDAR、LOOP 编辑器字段、FLOW 属性面板、GANTT、STATS 已完成（见 2.2）；阶段 D / E 已完成。
- EDIT 的行 / 筛选条 / 模式切换 / 只读信息保持 bespoke；KANBAN / CALENDAR / STATS 同样按 bespoke 处理，LOOP 的 STATUS / FREQUENCY / WEEKDAYS、FLOW 的画布 / 节点 / 连线 / 时间线、GANTT 的表格 / 时间轴也保留 bespoke；如无第二个消费者，不抽原语。
- `.collection-modal*` / `.tag-template-modal*` / `.todo-trash-modal*` / `.todo-project-modal*` / `.task-settings*` / `.dep-modal*` 材质规则仍保留：它们是 Hangar / Retro / Techwear 的 bespoke 材质来源；阶段 E 只删了已死的选择器。
- Task Modal 的 1b 字段迁移已完成（`UiInput` / `UiSelect` / `UiTextarea` + `todo.css` 字段配方）；类型切换与 footer 按钮仍未迁，见 1c。
- 字段材质归一化独立成批：先决定 TODO 是否采用共享 input 的 surface / 圆角 / 焦点环，再删 `todo.css` 字段配方与 Hangar / Retro 的 `.todo-modal__field` 规则。

#### 阶段 C：共享控件

- `TodoSelect`、`TodoDatePicker` 是自定义 combobox / popover，不是原生 `UiSelect` / `UiInput`；不要直接硬套。
- 若抽原语，应单独设计 `UiCombobox`（Teleport 面板、键盘导航、aria）和 `UiDatePicker`，而不是给 `UiSelect` 加 TODO 专用分支。
- 字段已在 1b 迁到 `UiInput` / `UiSelect` / `UiTextarea`；`TodoSelect` / `TodoDatePicker` 保持 bespoke。`TodoSelect` 已支持 `disabled`、Teleport + fixed 菜单（z 380、视口翻转 / max-height），Project 优先级与 Task Settings TASK GROUP / PRIORITY 均已使用；按钮 / 类型切换仍在后续批次。

#### 阶段 D：视图层（已完成）

七个模式各有独立布局与主题覆盖，按一次一个推进：

- EDIT / KANBAN / CALENDAR / LOOP / FLOW / GANTT / STATS 均已过一遍；
- EDIT 字段、LOOP 编辑器字段、FLOW 属性面板用共享 input / select；其余行、卡、工具栏、批量面板、依赖选择器、健康度面板保持 bespoke；
- 每个视图都有 1120×720 + 1440×920 基线（KANBAN / CALENDAR / LOOP / FLOW inspector / GANTT / STATS）。

#### 阶段 E：主题清理与全量门禁（已完成）

- 删除可证明 dead 的 TODO 选择器（见 2.2 Batch 14），保留仍服务 bespoke 表面的材质规则；
- `npm run test:module -- tasks` 180/180；
- `npm run qa:themes` 五主题 × 33 surfaces = 165 张，0 renderer error，theme-gate 通过。
- 1c（类型切换 / footer 按钮）与字段材质归一化仍未做，属于可选后续，不在阶段 E 强行改变外观。
- 不要在没有确认的情况下实现 `TODO.md` 的功能 backlog。

### 3.2 Notes 的刻意 bespoke

已记录在 `docs/THEME-DESIGN.md`，不要为了覆盖率强行迁移：

- 文件树行：缩进、chevron、拖拽、行内 actions、选中线；
- 字体选择器：自定义 combobox + Teleport 面板；
- 工具栏图标按钮；
- 树 footer；
- Canvas 节点 / 边 / 小地图。

如果未来出现第二个消费者，再抽 `UiTreeRow` / `UiCombobox`，而不是在 Notes 内造私有原语。

### 3.3 原语画廊（用户提过，未开始）

用户曾询问是否可以做单独页面观察每个主题的基础组件（TextBox、Label、List、Panel 等）。结论：可行，但不是当前任务。

建议实现方式：

- dev-only 路由 / 页面 `UiGallery`；
- 按主题切换五套；
- 展示每个原语的 default / hover / focus / disabled / empty / long-content；
- 复用现有截图门禁；
- 只在开发构建暴露，不进入普通用户导航。

### 3.4 残余差异 / 已知问题

- Files：18/25 零 diff；剩余为文字抗锯齿、Media Viewer footer、背景模糊噪声。
- Notes：Modal / 设置大多 0；conflict / canvas 1–3k px 边缘抗锯齿；Canvas range 原生绘制最大 ≤ 36。
- TODO：New Task Modal 壳已迁移并固定 footer；其余 Modal / 视图仅基线。
- 旧安装包数据风险见附录 A，优先级高于主题迁移。

### 3.5 下一会话启动检查

1. 迁移收口提交为 `4d2eb20`；本 handoff 文档已提交，`git status` 应干净。
2. 先读本文件、`devlog/202611130215.md`、`devlog/202611130152.md`。
3. Task Modal 壳已完成；下一步是控件迁移（1b）与其余 Modal，不要直接开始全模块迁移。
4. 任何 Electron QA 使用 `$env:DITTO_QA_DISPLAY_INDEX = '1'`。
5. 每批结束提交，并更新 `devlog/` 与本文档的“已完成 / 后续”状态。

---

## 附录 A：运行环境与数据风险（重要）

- 真实 Workspace：`D:\Projects\文档\Ditto`。
- 2026-11-12 曾发生 **旧版安装包** `E:\Program\Ditto\Ditto.exe`（schema25 时代）打开 schema27 Workspace 后把 `todos.json` 覆盖为空 schema25 的事故。
- 已从 `modules/todos.json.bak` 恢复：
  - schema27，16 个项目 / 123 个任务 / 20 条回收站 / 3 个 LOOP；
  - `workspace.json` 的 todos schema 已改回 27；
  - 空文件现场保存在 `D:\Projects\文档\Ditto\backups\manual-recovery-2026-11-12T14-38-54-338Z`。
- **不要启动 `E:\Program\Ditto\Ditto.exe`**，除非该安装版已更新到当前 schema27 代码；旧版会再次覆盖数据。
- 当前开发版用 `.ditto-data`；QA 用 `.qa/` 独立 fixture，不写真实 Workspace。
- 若再次发生覆盖：先停 Ditto 进程，再检查 `modules/todos.json.bak` 与 `backups/todos-*`，不要直接让旧版启动。

## 附录 B：常用命令

```powershell
npm run typecheck
npm run build

$env:DITTO_QA_DISPLAY_INDEX = '1'
npm run qa:module -- files
npm run qa:module -- tasks
npm run qa:notes
npm run qa:notes -- --width=1120 --height=720

npm run test:module -- tasks
npm run test:module -- notes
```

像素对照基线：

- `devlog/screenshots/baseline-files/`
- `devlog/screenshots/baseline-filepicker/`
- `devlog/screenshots/baseline-notes-shell/`
- `devlog/screenshots/baseline-tasks-modal/`
