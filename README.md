# Ditto

一个给自己用的桌面工具载体。Electron + Vue 3 + TypeScript，三层架构：

1. **载体界面**：窗口、Dashboard、模块路由、主题引擎。
2. **工具层**：JSON 文档、文件、AI、通知等跨模块通用能力。
3. **功能层**：按模块实现具体功能，当前第一个真实模块是 Tasks / TODO。

## 当前体验集

初期只开放两套主题，其他五套作为代码检查点保留，不出现在切换器、设置页或命令面板中。

| 主题 | 状态 | 模式 | 覆盖范围 |
| --- | --- | --- | --- |
| Business | 默认 | Dark / Light | Dashboard、Library、Settings、Module Shell、Tasks |
| Sci-Fi | 当前 Reference | Dark / Light | Dashboard、Library、Settings、Module Shell、Tasks、全局浮层 |

Sci-Fi 的 Dark / Light 是同一套 HUD 的反色版本：结构、字体、间距、红色信号都保持不变，只翻转黑白明度。

## 预览

### Dashboard

| Sci-Fi / Dark | Sci-Fi / Light |
| --- | --- |
| ![Sci-Fi dark](docs/screenshots/dashboard-scifi.png) | ![Sci-Fi light](docs/screenshots/dashboard-scifi-light.png) |

Sci-Fi 整合了参考图里的黑底点阵、白色描边大字、斜切 access 菜单、boot/加密面板、指纹、halftone 矩阵和线框地形。整页只有黑白灰，`#ad1723` 只保留给 ACCESS POINT 标签、选中标记、CRACKING LOCK 异常条和地形标记；没有全局 vignette，也没有滚动扫描光。

### Module Library

| Dark | Light |
| --- | --- |
| ![Library dark](docs/screenshots/module-library-scifi.png) | ![Library light](docs/screenshots/module-library-scifi-light.png) |

模块库现在使用 access registry 的版式：描边标题、斜切搜索框、模块 dossier 和 registry status。搜索、清空与进入模块保持可用。

### Settings

| Dark | Light |
| --- | --- |
| ![Settings dark](docs/screenshots/settings-scifi.png) | ![Settings light](docs/screenshots/settings-scifi-light.png) |

设置页也是完整的 Sci-Fi 控制台：两套主题、Dark / Light 反色选择、runtime、shortcuts、三层架构和 initial set 信息。切换主题或模式会立即更新整个载体。

### Module Shell

| Dark | Light |
| --- | --- |
| ![Shell dark](docs/screenshots/module-shell-scifi.png) | ![Shell light](docs/screenshots/module-shell-scifi-light.png) |

模块外壳被重做成 HUD 工作区：outlined module 标题、mount point、contract、capabilities 和行动入口；无匹配模块时也有 Sci-Fi 的 404 状态。

### Tasks / TODO

| Business / Dark | Sci-Fi / Dark | Sci-Fi / Light |
| --- | --- | --- |
| ![TODO business](docs/screenshots/todo-business.png) | ![TODO sci-fi](docs/screenshots/todo-scifi.png) | ![TODO light](docs/screenshots/todo-scifi-light.png) |

| Priority = LOW 筛选 | Task Group Modal |
| --- | --- |
| ![TODO filter](docs/screenshots/todo-filter.png) | ![TODO modal](docs/screenshots/todo-modal.png) |

| Business / Task Groups | Sci-Fi / Task Groups | Sci-Fi / Light |
| --- | --- | --- |
| ![TODO business groups](docs/screenshots/todo-business-groups.png) | ![TODO sci-fi groups](docs/screenshots/todo-scifi-groups.png) | ![TODO sci-fi groups light](docs/screenshots/todo-scifi-groups-light.png) |

Tasks 是第一个真实功能模块。Business 与 Sci-Fi 共用同一份 TODO store 与本地文档，只替换呈现方式：

- 任务页左侧新增竖向 `PROJECT` 栏：项目切换、新建、编辑名称/简介、删除、归档与查看归档项目都在这里
- Project 全部由用户创建与命名，没有内置/受保护的默认 Project；删掉最后一个 Project 后主面板提示先建项目
- Project 支持拖拽上下排序，顺序写入 `todos.json`
- 每个 Project 独立存放自己的 Task / TaskGroup；切换 Project 会切换任务列表、统计与属性面板
- Task / TaskGroup 可以直接拖拽到另一个 Project，子树会整体迁移；Project 栏在拖拽经过时会高亮；移动后可以立即继续拖拽，不会卡住拖拽状态
- Project 归档后从活动列表移入 `ARCHIVED` 视图，任务只读；可随时 `RESTORE` 恢复编辑
- 每个 Project 绑定一个 tag 模板：内置「程序开发」（新增/修复/移除/优化/调整）、写作、设计、会议协作、个人事务、质量保障，或自定义模板；新建项目默认使用上一次选择的模板
- Tag 模板由一组 tag 组成（标题 + 图标 + 颜色）；内置模板只读、可复制为自定义模板，模板管理器支持新建、编辑条目（`IconPicker` + 调色板）与删除
- 删除自定义模板时，绑定它的项目回退到内置模板，并在删除前显示占用该模板的项目数
- Task 可挂多个 tag：新建任务时从当前项目模板勾选，任务详情可随时增删；行内 tag 显示在标题前（小型彩色 chip，最多 3 个 + 数量）
- 每个 Project 可以选择 `SINGLE` / `MULTIPLE` tag 模式：模板提供参考默认值（程序开发默认 SINGLE），新建项目继承该值，Project Modal 里的选择是最终规则
- `SINGLE` 模式下选择另一个 tag 会替换当前 tag，点击已选 tag 仍是移除；把项目切换为 `SINGLE` 会把已有任务的 tag 收敛为第一个
- 切换项目模板会保留任务上已有的 tag；删除模板条目时先显示使用量并确认，再从任务中清理引用
- 旧 schema 的 TODO 数据迁移后统一进入一个普通 Project（不承诺恢复旧结构）
- 点击 `NEW TASK` / `NEW NODE` 打开 Modal；至少填写标题，Enter 添加，Esc 退出
- Modal 顶部可在 `TASK` / `TASK GROUP` 之间切换；Task 有优先级与截止日期，TaskGroup 只有标题、备注和子节点
- 新建 Task 若会被优先级 / 文本筛选隐藏，会自动清空筛选并滚动到新行；新建 TaskGroup 不受筛选影响，保持当前筛选
- 从 Group 属性栏的 `ADD SUBTASK` 打开子级 Modal，type 仍可切换，因此 TaskGroup 可以继续嵌套 TaskGroup
- 点击 Group 行会选中它并展开/折叠；折叠后子节点隐藏，Group 行保留类型标记和叶子任务总数；筛选生效时仍可手动折叠（改筛选会先统一展开一次）
- Group 行不再显示文件夹图标，改用整行强调底色 + 主题色标题 + `GROUP` 标记来区分
- Group 内的叶子任务全部完成时，Group 行显示实心圆 + `√` 的完成标记；空 Group 不显示
- Group 只负责结构，不写入也不派生完成状态；没有完成 checkbox，也没有 priority / dueDate
- 拖拽行可排序；拖到 Group 中部进入该 Group，拖到行上/下边缘做前后排序，拖到根投放区移出 Group
- 列表超过一屏时，把行拖到列表上下边缘会自动滚动，长列表可以一次拖到任意位置；根投放区是悬浮层，拖拽开始不会改变列表高度
- Group 不能被拖进自己的后代；拖拽只改 `parentId` 和兄弟顺序，子树会跟随移动
- 拖出 Group 后节点成为根任务；拖入 Group 后归入该 Group 的分支
- 筛选栏：字符串、完成状态、优先级可组合过滤；TaskGroup 不受 `ALL` / `OPEN` / `DONE` 状态筛选影响、始终显示，优先级与文本筛选仍会修剪不匹配的 Group
- Filter 下拉改为主题内自定义深色菜单，选项更大；筛选状态写入 `todos.json` 根部并在重启后恢复；右侧 `FILTER STATE` 面板提供 `REFRESH` 重置
- 任务行在 NOTES 非空时显示一行灰色小字备注预览，最长 160 字符，超出显示省略号
- 选中具体 Task / TaskGroup 时右侧只保留属性编辑器，隐藏 `FILTER STATE` 与 `LOCAL PROGRESS`，避免页面和右侧栏过长
- 输入框字符串只过滤任务，不再承担新增职责
- 功能性文字、行高和 Modal 以长期使用为目标整体放大约 25–30%；装饰性大标题保持原比例
- Tasks 列表行最多两行：标题、优先级标记、日期在同一行，备注预览在下一行；不通过缩小文字来换密度
- Task 属性改为自动保存：标题回车/失焦保存，备注 Ctrl+Enter/失焦保存，优先级、预期开始、截止日期变更立即保存；标题为空会回退并提示
- Task 日期字段（`YYYY-MM-DD`）：`createdDate`、`dueStartDate`、`dueDate`、`completedDate`；完成时写入完成日期，reopen 时清除，并在右侧属性栏展示
- `dueStartDate` 是手动设置的预期开始日期；为空时甘特图回退到 `createdDate`
- `dueDate` 是预期完成日期；为空时甘特图回退到 `completedDate`
- 已完成 Task 的属性栏切换为只读信息卡片，只展示 title、notes、priority、Project 和日期；修改前必须先 `REOPEN TO EDIT`
- `updateNode` 也会拒绝直接修改已完成 Task 的属性，避免绕开 UI
- 完成 / 重新打开、删除、清理已完成；删除 Group 会级联删除后代
- 实时 OPEN / DONE / TOTAL、完成率、到期与逾期统计；统计只计算叶子 Task
- Tasks 顶部标题区新增完成热力图：最近 12 个月、每月一个 7 天/列的顺序填充月块，统计所有 Project；方形点阵按当天完成数 / 12 个月最大单日完成数分级，Sci-Fi 使用红色并带轻微 Bloom
- 热力图数据构建与渲染组件分离，可复用于 Dashboard；当前数据窗口会在跨月后自动向前滚动
- Tasks 支持 `EDIT` / `KANBAN` / `STATS` / `GANTT` / `CALENDAR` 五种浏览模式，切换控件位于顶部栏右侧；模式写入 localStorage，不进入 Workspace 数据
- Dashboard 使用模块自带的 Summary Widget：Tasks 提供粗略的 `TASK FOCUS`（Overdue / Due today / Start today / Done today + 最多 3 条待办）；整个块是单一链接，点击进入 KANBAN
- Dashboard Summary Widget 契约：模块提供组件，Dashboard 只负责槽位和主题 variant；当前注册 `tasks-focus`，Hot 摘要尚未接入
- `KANBAN` 全局看板：按截止时间分为 OVERDUE / TODAY / NEXT 3 DAYS / NEXT 7 DAYS / LATER / NO DATE，列内按优先级与紧迫度混合评分排序；点击卡片进入 EDIT
- 看板与 Dashboard Focus 只覆盖未归档 Project；看板的混合评分为 `priorityWeight * 2 + urgencyWeight`
- `STATS` 全局统计模式：顶部大尺寸热力图，三块信息板（总量与完成率、单日/7 日峰值与 streak、7 日滑窗活跃度），最近 10 个有任务活动 Project 的柱状图，以及未归档 Project 的完成度排名（前 10 + 展开全部）
- 统计还包含 DUE TODAY / OVERDUE、ACTIVE DAYS、30 天日均完成、7 日趋势等辅助指标
- `GANTT` 甘特图模式：只读时间线，支持全局 Project 分组与单 Project、`PLANNED` / `ACTUAL` 两种长度逻辑、可自由选择的日期范围与快捷范围；按天定位
- Gantt 的 `PLANNED` 使用 `dueStartDate → dueDate`（分别回退到 `createdDate` / `completedDate`），`ACTUAL` 使用 `createdDate → completedDate` 且只显示已完成任务
- `CALENDAR` 日历模式：左侧当前月大日历，右侧选中日期的信息栏；每格显示 START / END / DONE 三个数量，右侧显示状态汇总与任务卡片（title + notes），卡片列表内部滚动
- 日历切换月份时重新生成完整的 5 / 6 周日期格；相邻月份只做弱化展示，不参与计数；日期 key 保持唯一
- 日历统计所有 Project（含归档）：START = `dueStartDate ?? createdDate`，END = `dueDate`，DONE = `completedDate`；同一任务命中多个指标时只生成一张带多个标签的卡片
- Project 新增 `lastActivityAt`：仅由任务完成/重新打开、新增和删除更新，不响应标题、备注等普通编辑；统计柱状图按它排序
- 数据按扁平节点列表存储，每个节点带 `projectId` 和 `parentId`；渲染时递归成树
- `collection` 字段已在 schema 9 移除：分层统一用 Project + TaskGroup 表达，旧文档里的值在迁移时丢弃
- 空 TaskGroup 会作为节点保留
- JSON 持久化在 `<workspace-folder>/modules/todos.json`，当前 schema version 13
- Dashboard、Library 卡片和全局 ticker 使用真实任务统计，不再显示假数字；统计只覆盖未归档 Project

### Workspace / Data

| Workspace Switcher | Settings / Data | Sci-Fi / Light |
| --- | --- | --- |
| ![Workspace switcher](docs/screenshots/workspace-switcher.png) | ![Workspace settings](docs/screenshots/workspace-settings.png) | ![Workspace settings light](docs/screenshots/workspace-settings-scifi-light.png) |

| Cloud Sync / Folder Adapter |
| --- |
| ![Cloud sync](docs/screenshots/workspace-cloud-sync.png) |

Workspace 是数据访问层的逻辑边界，不是某个具体数据库。每个 Workspace 就是用户选择的一个文件夹；文件夹名就是 Workspace 名，应用不额外保存名称字段。

```text
<用户选择的文件夹>/
  workspace.json
  modules/
    todos.json
  backups/
```

- 首次启动且没有 Workspace 时，自动创建 `<userData>/workspaces/Local Workspace`
- 旧版 `<userData>/documents` 下的模块文档会自动导入默认 Workspace，原文件保留
- `OPEN / NEW FOLDER` 打开文件夹选择器：
  - 空文件夹：初始化为新 Workspace
  - 含合法 `workspace.json` 的文件夹：直接打开并加入 registry
  - 非空且不是合法 Workspace：拒绝并显示原因
- 标题栏显示当前 Workspace 名称与切换入口；Settings 提供同一套 Data 面板
- Settings 的功能字号、标签、Runtime/Module Data 文本与按钮已整体放大约 15–20%，保留原有面板密度
- registry 位于 `<userData>/workspaces/registry.json`，只记录 Workspace 的 rootPath 和最近打开时间
- 移动或重命名 Workspace 文件夹由用户负责；通过 `OPEN / NEW FOLDER` 重新选择该文件夹即可重新注册
- 路径丢失的 Workspace 不会被悄悄删除；它会保留在列表中标记为 `LOCATE`，点击后选文件夹重新绑定
- 非当前 Workspace 可以从 registry 移除；移除只停止跟踪，不删除文件夹或数据。当前 Workspace 需要先切换
- 每个 Workspace 的模块数据位于 `<workspace-folder>/modules/`；当前 TODO 使用 `modules/todos.json`
- 模块内部的单文件/文件夹布局由模块适配层决定，App 只负责 Workspace 边界与模块目录
- `window.ditto.documents` 自动作用于当前 Workspace；切换前会 flush 待写入数据，切换后重载模块
- 全量导出格式为 `.ditto` JSON bundle，包含 Workspace 名称、模块 schemaVersion、updatedAt 和 data
- 导出时才记录 Workspace 名称；Workspace 文件夹本身不保存名称
- 导入先选择 `.ditto` 文件，再选择一个空文件夹；目录名成为新 Workspace 名
- 导入支持已知的旧模块 schema，通过迁移链升级；未知模块、未来版本、损坏文件或非空目标目录直接失败
- Settings 的 `MODULE DATA` 支持 TODO 单模块导出为 `.ditto-module`
- 模块导入会询问 `Merge` 还是 `Replace`：
  - Merge：保留当前数据，把 incoming 树追加进来，并为 incoming 节点重新生成 ID / 重映射 parentId
  - Replace：完全替换当前 Workspace 的该模块
  - 两种模式都会先备份当前模块
- Settings 的 `BACKUPS` 会列出当前 Workspace 的模块备份；恢复前会再次备份当前模块
- 模块 schema 升级写入前会自动保存一份带版本的备份到 Workspace 的 `backups/`
- Workspace registry 与单 Workspace manifest 都带独立 schemaVersion
- Windows 固定 `appId = dev.ditto.desktop`、`productName = Ditto`，升级安装不会改变 userData 身份
- 本地存储通过 `WorkspaceRepository` 接口封装；云端同步通过 `CloudSyncAdapter` 接口接入
- 当前 Cloud Sync 是 **Folder adapter**：支持 OneDrive / Dropbox 等同步文件夹，手动 Push / Pull
- 云同步状态包括 Local Only / Clean / Local Ahead / Cloud Ahead / Conflict；Push / Pull 都有原生确认
- Pull 会先把当前模块目录整体备份到 Workspace 的 `backups/cloud-<timestamp>/`
- 手动修改 JSON 视为非法操作；格式损坏或结构不合法时应用会报错，不承诺自动修复
- 当前阶段尚未实现云厂商 API、后台自动同步与冲突自动合并

### 主题切换器

切换器只显示 Business 与 Sci-Fi。Sci-Fi 支持 Quick Toggle 进入反色 Light。

| Dark | Light |
| --- | --- |
| ![Switcher dark](docs/screenshots/theme-switcher-two.png) | ![Switcher light](docs/screenshots/theme-switcher-two-light.png) |

### Business / 默认

| Dark | Light |
| --- | --- |
| ![Business dark](docs/screenshots/dashboard-dark.png) | ![Business light](docs/screenshots/dashboard-light.png) |

Business 仍是默认体验：编辑式卡片 Dashboard + 共享模块库 / 设置页 / 模块外壳。

## 运行

```bash
npm install
npm run dev
```

如果 Electron 二进制没有自动下载，可以手动触发：

```bash
node node_modules/electron/install.js
```

其他命令：

```bash
npm run typecheck   # 主进程 + 渲染进程类型检查
npm run test        # 纯逻辑单元测试（tsc + node:test）
npm run build       # 生成 out/ 产物
npm run start       # 预览构建产物
npm run qa:shots    # 启动 out/ 产物截图 + 检查渲染层错误
npm run qa:flows    # 行为回归：Modal / 完成态 / 筛选 / 拖拽 / Project / 图标池 / tag 模板
```

> 开发模式下 Chromium 的 profile 会写到项目根目录的 `.ditto-data/`，方便隔离和清理。

## 测试与截图验证

三层验证都不引入运行时依赖：

- `npm run test`：`tsc -p tsconfig.test.json` 把纯逻辑模块和 `tests/` 编译到 `.test-build/`，再用 Node 自带的 `node:test` 跑。当前覆盖 Tasks 的 `model`（sanitize / 日期）、tag 模板与 tag 净化、任务 tag 净化、完成热力图、全局统计、Focus + Kanban 评分、Gantt 计划/实际与裁剪、Calendar 月格与计数、v1→v13 迁移链、图标 SVG 净化器（脚本 / 事件属性 / 外链 / 畸形标记 / 大小上限）以及模块 Merge。
- `npm run qa:shots`：先按 fixture 重建 `.qa/runtime/`（独立 profile + 独立 workspace，永不触碰真实数据），再启动 `out/` 产物，通过 DevTools 协议依次截取 Dashboard 与 Tasks 的 EDIT / KANBAN / STATS / GANTT / CALENDAR，写到 `devlog/screenshots/`。渲染层出现任何 console error 或页面没渲染出来，脚本都会以非 0 退出。
- `npm run qa:flows`：同一套 launcher 驱动真实界面做行为回归，覆盖单测够不到的流程——Project Modal 的两段式 Esc、`OPEN` 筛选下完成任务的选中态、KANBAN → EDIT 的筛选处理、Group 折叠与状态筛选、长列表拖拽与边缘滚动、Project 排序与删除、命令面板打开工具层页面、图标池的导入 / 真实 SVG 渲染 / 预览 / 拒绝 / 持久化 / 内置目录展开 / 删除、tag 模板的复制 / 编辑 / 绑定 / 新项目默认模板 / 模板默认的 tag 模式 / 删除回退、任务 tag 的创建 / 详情切换 / 刷新保留 / SINGLE 模式收敛与替换 / 条目删除清理。分区独立执行，失败会存 `devlog/screenshots/qa-flows-failure.png` 并非 0 退出。

```bash
npm run qa:shots                      # business / dark
npm run qa:shots:scifi                # scifi / dark
npm run qa:shots -- --theme=scifi --mode=light
```

截图文件名固定为 `<theme>-<mode>-<surface>.png`，fixture 的时间全部相对于“今天”生成，所以统计与热力图每天都有数据。截图与报告属于本地产物（顶栏时钟每张都不同，进 git 只会制造噪音），因此 `devlog/screenshots/` 已被忽略，需要时本地重跑即可。

> Chromium 的多进程 IPC 依赖命名管道，在受限沙箱里无法启动；脚本已经带上 `--no-sandbox`，但仍需要在普通用户会话里执行。

## 系统托盘

- 启动后常驻系统托盘，应用可以一直在后台运行
- 关闭窗口（标题栏关闭按钮 / `Alt + F4`）只会隐藏到托盘，不会退出应用
- 左键单击托盘图标恢复并聚焦窗口
- 右键单击托盘图标打开菜单：`Show Ditto` 恢复窗口，`Quit Ditto` 真正退出应用
- 托盘图标资源位于 `build/tray.png`，构建时随主进程产物一起打包

## 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl + K` | 打开全局命令面板 |
| `Ctrl + Shift + L` | 在支持双模式的皮肤中切换明暗 |
| `Esc` | 关闭命令面板 / 主题面板 |

> Business 与 Sci-Fi 都支持 Dark / Light。其余主题处于 reserved 状态，不参与切换。

## 目录

```text
src/
├─ main/               # 主进程：窗口、IPC、配置、主题背景
├─ preload/            # contextBridge 能力门面
├─ renderer/
│  ├─ public/          # 首屏主题注入，避免白闪
│  └─ src/
│     ├─ components/   # 标题栏、切换器、氛围层、命令面板
│     ├─ data/         # 模块展示数据 / telemetry fixtures
│     ├─ features/     # feature store、model、feature view registry
│     ├─ router/       # Hash 路由
│     ├─ stores/       # 外观 / UI 状态
│     ├─ themes/       # token、ThemeExperience 页面契约
│     ├─ tools/        # 渲染进程的工具客户端，例如 documents
│     └─ views/
│        ├─ dashboards/ # 各代 Dashboard；Business 是当前默认
│        ├─ scifi/      # Sci-Fi Library / Settings / Module Shell
│        └─ todo/       # Business / Sci-Fi TODO 页面
└─ shared/             # 主题、模块领域 registry、文档契约、IPC 常量
```

## 主题契约

- `src/shared/theme.ts` 注册主题 id、模式、generation 与 `available / reserved` 状态。
- 只有 `AVAILABLE_THEMES` 会进入主题切换器、设置页和命令面板。
- `sanitizeSettings` 会把 reserved 主题回退到 Business，不会写入不可用状态。
- `src/renderer/src/themes/experiences.ts` 提供正式的 `ThemeExperience`：
  Dashboard + 可选的 Library / Settings / Module Shell。
- 页面 host 通过 `themePage()` 挂载体验，不再出现主题 if 分支；没有覆盖的页面回落 Business。
- Sci-Fi 的 Dark / Light token 在 `src/renderer/src/themes/scifi.css`，组件只消费语义 token。
- 其他五套主题的文件保留，但从 active imports、构建产物和运行时入口中移除。

主题世代和设计取舍记录在 [主题世代记录](docs/THEME-GENERATIONS.md)。

## 架构与工具层

Stage 1 完成主题页面契约、模块领域/展示数据分离和最小工具层；Stage 2 已完成第一个功能模块 TODO：

```text
Renderer / Theme
      ↓
Feature Layer（Tasks / TODO 已实现）
      ↓ 使用窄接口
Tool Layer（WorkspaceManager + JsonDocumentStore 已实现）
      ↓
Main process adapters + typed preload IPC
```

- 模块领域数据在 `src/shared/modules.ts`：只有 id、名称、描述、tags 和路由。
- 展示数据（icon、指标、demo telemetry）在 `src/renderer/src/data/modules.ts`。
- TODO 的 schema、repository、store 在 `src/renderer/src/features/todo/`。
- 模块 feature view 契约在 `src/renderer/src/features/index.ts`，Tasks 为 Business / Sci-Fi 各提供一个页面。
- Workspace 数据层在 `src/main/tools/workspace-manager.ts`，负责 registry、当前 Workspace、模块目录、备份与全量导入导出。
- 模块 schema 迁移链在 `src/renderer/src/features/data/module-migrations.ts`，TODO 的 v1→v2→v3 迁移在 `features/todo/migration.ts`。
- 文档工具契约在 `src/shared/documents.ts`，主进程实现是受控的 `JsonDocumentStore`：
  - 根目录为当前 Workspace 的 `modules/`，拒绝路径穿越
  - 扁平 key，2 MB 限制
  - schema version、`.bak` 与原子写入
- 渲染进程只通过 `window.ditto.documents` 访问当前 Workspace，不直接接触 `fs`。
- 图标池属于工具层资产，与 Workspace 无关：
  - 内置目录是根目录的 `icons.json`（1856 个 Lucide 图标），构建时由主进程持有、只读；
  - 用户图标保存在 `<userData>/icons/`（`index.json` + 每个图标一个 `.svg`），跨 Workspace 共享；
  - 导入的 SVG 走白名单净化（只允许基础形状/路径/本地渐变，拒绝 script、style、事件属性、外链），存入前和读取时各校验一次；
  - 渲染层通过 `window.ditto.icons` + `AppIcon` 使用图标，尺寸/颜色由 CSS 控制，不改写尺寸；
  - 对外提供 `IconPicker`（锚定式 popup，不是 Modal）：搜索、浏览全部图标、键盘上下 + Enter、Esc、点击外部关闭，并区分用户/内置；tag 模板等表单直接复用；
  - 单色 SVG（所有 `fill`/`stroke` 同一种颜色）会归一化为 `currentColor`，跟随主题/tag 颜色；多色或含渐变/引用的图标保留原色；
  - 图标池有独立页面（`#/tools/icons`，也可从命令面板 `Ctrl K` → `Icon Pool` 打开）管理图标：上传文件、拖拽、粘贴 SVG、改名、删除和预览。工具层不再共用一个页面：未来 AI 这类重型工具会各占独立路由（如 `/tools/ai`）。
- 图标 id 会写进模块数据（例如后续的 tag 模板）；用户图标不随 `.ditto` 工作区导出，缺失时由 `AppIcon` 显示兜底图标。

完整说明见 [架构记录](docs/ARCHITECTURE.md)。

开发日志在 `devlog/`：每个开发会话一个 `YYYYMMDDHHmm.md`（文件名取会话开始时间），会话结束时统一整理该会话的全部改动；不要在会话中为单次改动另建文件。固定格式为 `# 任务列表`（`- [x]` 条目）、`# 总结`、`# 值得注意的点`、`# 后续`；后两节没有内容时可以省略。

## 安全基线

- `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`
- 渲染进程只通过 preload 暴露的 `window.ditto` 访问主进程能力
- 外部链接只能通过 `shell.openExternal` 打开，并限制为 http/https
- 主题配置存放在主进程 userData 下，渲染进程通过 IPC 更新
- 文档工具只接受扁平 key，拒绝路径穿越，并把数据限制在当前 Workspace 的 modules 目录下
- 生产构建通过自定义 `ditto://` 安全协议加载资源，避免 `file://` 下 ES Module 与 CORS 限制

## 本阶段边界

- 当前只暴露 Business 与 Sci-Fi；其余五套主题处于 reserved，不进入 UI，也不进入 active imports。
- Stage 1 已完成主题页面契约、模块数据分层和 JSON 文档工具；Stage 2 已完成 Tasks / TODO；Stage 3 已完成 Workspace 数据层、迁移/备份与全量导入导出；Stage 4 完成模块导入导出、Workspace 重定位/移除、备份恢复与 Folder Cloud Sync。
- Tasks 是第一个真实功能模块；Reminders、Notes、Focus、Files、System 仍是占位外壳。
- Tasks 现已支持 Project 外层分组、tag 模板与任务 tag；Project 与任务数据同存于 `todos.json` schema 13。
- Sci-Fi 是参考图的整合还原，不是 1:1 复刻某一张图。
- 没有动态加载第三方模块，也没有 AI / 任意文件系统写入能力。
- 已接入 electron-builder Windows NSIS 分发；当前构建未做代码签名。

## Windows Distribution

- 构建命令：`npm run dist:win`
- 输出：`release/Ditto-0.1.0-Setup.exe`
- 目标：Windows x64、per-user NSIS 安装包
- 安装包未签名，Windows SmartScreen 可能提示未知发布者
- `release/win-unpacked/Ditto.exe` 作为 packaged app 使用 `ditto://app/` 协议加载
- 卸载时保留 `%APPDATA%/Ditto` 数据
- Workspace 文件夹本身不会被安装器管理；删除文件夹由用户自行操作
- 安装包 SHA-256 见 `release/Ditto-0.1.0-Setup.exe.sha256`

## License

MIT
