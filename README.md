# Ditto

一个给自己用的桌面工具载体。Electron + Vue 3 + TypeScript，三层架构：

1. **载体界面**：窗口、Dashboard、模块路由、主题引擎。
2. **工具层**：JSON 文档、文件、AI、通知等跨模块通用能力。
3. **功能层**：按模块实现具体功能，当前真实模块是 Tasks / TODO、Notes / Markdown 编辑器与 Files / 资产库。

> 开发 / AI 协作前请先读 [AGENTS.md](AGENTS.md)、[主题设计逻辑](docs/THEME-DESIGN.md) 与 [架构记录](docs/ARCHITECTURE.md)。任何 UI 改动都必须通过五主题检查：`npm run qa:themes`。

## 当前体验集

当前开放五套主题，其他五套作为代码检查点保留，不出现在切换器、设置页或命令面板中。

| 主题 | 状态 | 模式 | 覆盖范围 |
| --- | --- | --- | --- |
| Business | 默认 | Dark / Light | Dashboard、Library、Settings、Module Shell、Tasks、Notes、Files |
| Sci-Fi | 当前 Reference | Dark / Light | Dashboard、Library、Settings、Module Shell、Tasks、Notes、Files、全局浮层 |
| Hangar | 实验性 / Armor | Light only | 专属 Dashboard、HeaderBar、Library / Settings 表面、完整 Tasks 工作流、Notes 与 Files；Module Shell 复用共享页面 |
| Retro-Futurism | Engineering Paper | Light only | 专属 Dashboard、HeaderBar、完整 Tasks 表面、Notes 与 Files；Library / Settings 共享页面经 `retro-futurism-pages.css` 换肤 |
| Techwear | 新 / Tactical Glass | Dark only | 专属 Dashboard + 全局可替换背景图 + 磨砂玻璃 SVG 面板；HeaderBar、完整 Tasks、Notes、Files、Library / Settings / Module Shell / WorkerHub / AI Console / Icon Pool 全部覆盖 |

Sci-Fi 的 Dark / Light 是同一套 HUD 的反色版本：结构、字体、间距、红色信号都保持不变，只翻转黑白明度。

Hangar 是亮色单模式主题：白色装甲板、近黑结构条、85% 灰面、粗 45° 斜线与软灰阴影，并只用一支 `#0066ec` 强调色。强调色只用于选中态、主操作、焦点环和关键数据，黑白结构仍是主体；Dashboard 是可切换模块 bay 的装甲规格页。它由 `HANGAR_THEME_ENABLED` 总开关控制，回滚方式见下方「主题契约」。

Retro-Futurism 是亮色单模式的「工程图纸 / 复古未来」主题：做旧米黄底纸、纯黑结构与一支 `#d9341b` 信号红，只用 Anton 的超大标题、IBM Plex Mono 的参数标签、1px 制图规则线和方角控件组织信息。没有圆角卡片、软阴影或渐变；红色只做选中、焦点、关键数据与 CTA。

## 预览

### Dashboard

| Sci-Fi / Dark | Sci-Fi / Light |
| --- | --- |
| ![Sci-Fi dark](docs/screenshots/dashboard-scifi.png) | ![Sci-Fi light](docs/screenshots/dashboard-scifi-light.png) |

Sci-Fi 整合了参考图里的黑底点阵、白色描边大字、斜切 access 菜单、boot/加密面板、指纹、halftone 矩阵和线框地形。整页只有黑白灰，`#ad1723` 只保留给 ACCESS POINT 标签、选中标记、CRACKING LOCK 异常条和地形标记；没有全局 vignette，也没有滚动扫描光。

### Today Brief / Dashboard

| Business / Dark | Sci-Fi / Dark |
| --- | --- |
| ![Today brief business](docs/screenshots/todo-brief.png) | ![Today brief scifi](docs/screenshots/todo-brief-scifi.png) |

| Hangar / Light — technical poster edition |
| --- |
| ![Today brief hangar](docs/screenshots/todo-brief-hangar.png) |

TODO 的 AI 今日建议现在整合为 Dashboard 上的单一信息面板，替代原来 EDIT 顶部的常驻卡片：

- Business / Sci-Fi 保留原有蓝色顶区（报头、日期、标题、总述），下方改成无边框的纵向任务列表：编号 + 标题 + 理由依次排列；列表宽度压到面板的一半，字体透明度 70%，文本换行后行高自然增加
- 剩余高度不足一整组“标题 + 描述”时，该组不再渲染，只在列表末尾显示一个省略号 label；不再显示 OVERDUE / DUE TODAY / OPEN 指标、`ON THE DESK`、双栏短讯和卡片外框
- 推荐最多 5 条；紧凑尺寸压缩间距并隐藏任务理由，tiny 尺寸同样按完整组测量，放不下的条目以省略号代替
- Hangar 保持独立机能风海报版不变：`WORKLOG` 报头、黑色横条、`ALPHA` / `BETA` 技术段落、黑底 `NEXT_ACTION` 块、chevron 阵列、task matrix、barcode、扫描线与角标；窄尺寸自动收敛，优先保留海报质感
- Retro-Futurism 把同一份 brief 压成工程日志：单色 masthead、Anton headline 与无边框编号列表；推荐理由和任务标题按 mono / body 两级排列，列表宽度 100%，放不下的条目继续用省略号收起
- 整个面板是 KANBAN 入口：点击 / Enter / Space 直接进入 Tasks 的 KANBAN；Business / Sci-Fi 用 RouterLink，Hangar / Retro-Futurism 用可聚焦 section
- Business 的蓝底 focus tile、Sci-Fi 的右侧 focus 槽、Hangar 的 focus plate、Retro-Futurism 的 brief 面板复用同一个 `DashboardTodoBriefWidget`
- `tasks-brief` 通过 Dashboard Summary Widget 契约注册；旧的 `tasks-focus` widget 仍保留注册但不再默认挂载
- 刷新规则：默认 60 分钟；只有“到达间隔 + 输入指纹变化”才调用 AI；跨天允许重新生成
- Dashboard 面板只负责渲染；生成由 app 级 WorkerRuntime 执行，主进程 WorkerScheduler 提供可靠唤醒；Dashboard 是否打开不影响 Worker 是否工作
- 数据独立存于 `<workspace-folder>/modules/todo-brief.json`（schema 2），不修改 `todos.json` 的 schema（当前 25）；Provider / Model / 间隔 / 电量模式 / 日调用上限都在 WorkerHub 配置
- AI 输出固定 JSON，taskId 必须来自本次输入；指标与日期始终由本地 `stats` 计算；headline 中的数量论断会被本地定性 headline 替换；任务备注不会发送
- AI 不可用时 Business / Sci-Fi 仍显示本地 focus fallback 任务块与状态，Hangar / Retro-Futurism 保持自己的 fallback；面板始终可点击，AI 永远不写回任务数据

### Hangar / 实验性亮色主题

| Dashboard | Tasks |
| --- | --- |
| ![Hangar dashboard](docs/screenshots/dashboard-hangar.png) | ![Hangar tasks](docs/screenshots/todo-hangar.png) |

| Settings / Theme slots | Theme switcher |
| --- | --- |
| ![Hangar settings](docs/screenshots/settings-hangar.png) | ![Hangar switcher](docs/screenshots/theme-switcher-hangar.png) |

| Module Library / 1440 | Module Library / 1120 |
| --- | --- |
| ![Hangar library](docs/screenshots/module-library-hangar.png) | ![Hangar library 1120](docs/screenshots/module-library-hangar-1120.png) |

| Task selected | Task group selected | Task modal |
| --- | --- | --- |
| ![Hangar task selected](docs/screenshots/task-selected-hangar.png) | ![Hangar group selected](docs/screenshots/task-group-hangar.png) | ![Hangar task modal](docs/screenshots/task-modal-hangar.png) |

| Project modal | Worker Hub | Worker config | AI Console |
| --- | --- | --- | --- |
| ![Hangar project modal](docs/screenshots/project-modal-hangar.png) | ![Hangar Worker Hub](docs/screenshots/worker-hub-hangar.png) | ![Hangar Worker config](docs/screenshots/worker-config-hangar.png) | ![Hangar AI Console](docs/screenshots/ai-console-hangar.png) |

| Kanban | Stats | Gantt | Calendar |
| --- | --- | --- | --- |
| ![Hangar Kanban](docs/screenshots/tasks-kanban-hangar.png) | ![Hangar Stats](docs/screenshots/tasks-stats-hangar.png) | ![Hangar Gantt](docs/screenshots/tasks-gantt-hangar.png) | ![Hangar Calendar](docs/screenshots/tasks-calendar-hangar.png) |

Hangar 的当前方向不是“更锐利的赛博 HUD”，而是更接近工业设计样机：

- **Library / Settings 已接入同一表面系统**：Module Library 的卡片是 6px 白板 + 黑色标题条 + 黑色图标块；Settings 的 Panel / Workspace Data / Cloud Sync 使用同款黑头条、白色板与软阴影。主题槽位、模式卡、Token 预览、Architecture、About 与 Modules 入口都按 Hangar 的黑白蓝规则重排；逻辑仍然是共享页面，不复制数据状态。

- **全表面无边框收口**：Task / Project / Tag / Collection / Trash Modal 的输入框、选择器、分段控件、字段说明与次级按钮统一为白底 + 6px 圆角 + 软阴影，不再画 1px 外框；Command Palette、Theme / Workspace popover、WorkerHub、Worker config、AI Console 与 Notice 也使用黑标题条 + 白板材质。焦点态使用 3px 蓝色软环，而不是默认 outline。

- **结构双色 + 一支强调色 + 一支警戒色**：结构色为 `#ffffff` 与 `#1a1a21`，灰面为 `#d9d9d9`；`#0066ec` 是通用彩色强调，只服务状态，不作为大面积底色；`--hg-alert: #b13c45` 只作为异常警戒信号，当前只用于 KANBAN 的 `OVERDUE` 列标题条，列体保持白色，不参与删除 / 选中 / 主操作
- **软灰阴影**：接触阴影 + 环境阴影，不再使用 0 模糊的黑色偏移影
- **圆角钝角走线**：`HangarPlate` 按面板实际尺寸生成 SVG path；四角是 45° 钝角切线，四边只使用 120° 侧壁的凹陷 / 梯形突出，位置和长度都是固定像素，所有断点使用统一的 6px 半径倒圆
- **严格排列**：走线可以有个性，但底部统计条、黑色信息条和面板间距都落在同一条基线上；统计卡等宽、等高、顶对齐，不再上下错位
- **分层装配**：底层网格/点阵、白色装甲板、悬浮黑色标题条、85% 灰块、粗斜线与独立模块，允许压边和出界
- **机能标注**：点阵、斜线组、连接线、圆形节点、条码与规格书微缩文字；示意图只使用圆、矩形、靶环、刻度和正交连线，不使用随机多边形
- **淡化细节**：条形码、灰色 45° 斜线、圆点点阵和尺寸线只作为低对比细节层出现；点阵只放在面板顶部或被内容压住，不再浮在面板之间
- **厚重灰块与粗斜线**：`--hg-gray-85: #d9d9d9` 灰面，粗 45° 条纹使用 11/22px 左右的宽间距。斜线只允许一种颜色，另一种必须是所在面板的颜色：黑面板用白线，灰面板用黑线，白面板用黑线；不让面板阴影把条纹混成第三种灰。flat panel 不带阴影，条纹块既有长条也有方形
- **单一强调色的变量层**：`--hg-accent` 以及 hover / soft / soft-strong / ink 衍生值集中定义；选择态使用浅蓝底 + 3px 左侧结构线 + 深色文字，主操作、当前 mode / filter、焦点环、热力图与 Calendar 选中日共用同一支蓝色
- **分段进入动态**：进入 Dashboard 时背景先浮现，Header 下落，Project rail 从左侧滑入，Stage 从下方带轻微缩放进入；Spec bar / 内容 / 底部信息条 / 统计卡 / 右侧 TASK FOCUS 与 SIGNAL / 菜单行再依次错峰出现。全部只改变 transform + opacity，不改变最终布局，`prefers-reduced-motion` 下直接显示终态。

Dashboard 的模块栏是真正的 bay 选择器，单击切换规格页，双击或 `SORTIE` 进入模块；右侧 `TASK FOCUS` 和底部统计读取真实 TODO 数据。HeaderBar 与完整 Tasks 工作流（EDIT / KANBAN / STATS / GANTT / CALENDAR / LOOP / FLOW、Project rail、详情面板、筛选与 Modal）已经接入同一套 6px 白色板、黑色标题条和软阴影表面系统。强调色用于选中任务 / 任务组的浅色底与左侧结构线、主操作按钮、当前 mode / filter、完成勾选、热力图与 Calendar 选中日；`SORTIE`、`OPEN KANBAN` 和 stage 负载条也使用同一个 `--hg-accent`。

Hangar 的粗斜线最终采用“单色 + 面板色”：黑底白线、灰底黑线、白底黑线，且尽量放在面板内部，避免被面板的环境阴影叠加成第三种灰。Dashboard 的 stage 不再放黑白斜线方块；粗斜线带移到左侧 Project rail 底部，作为加宽的 50% 灰底白线条带，左右保留短距留白。Tasks 的 Project header、侧栏底部、Kanban / Stats / Calendar header 复用了同一组语言。

### Retro-Futurism / 工程图纸

| Dashboard | Tasks |
| --- | --- |
| ![Retro-Futurism dashboard](docs/screenshots/dashboard-retro-futurism.png) | ![Retro-Futurism tasks](docs/screenshots/todo-retro-futurism.png) |

| Kanban | Stats | Gantt | Calendar |
| --- | --- | --- | --- |
| ![Retro-Futurism Kanban](docs/screenshots/tasks-kanban-retro-futurism.png) | ![Retro-Futurism Stats](docs/screenshots/tasks-stats-retro-futurism.png) | ![Retro-Futurism Gantt](docs/screenshots/tasks-gantt-retro-futurism.png) | ![Retro-Futurism Calendar](docs/screenshots/tasks-calendar-retro-futurism.png) |

| Settings | Theme switcher | Library |
| --- | --- | --- |
| ![Retro-Futurism settings](docs/screenshots/settings-retro-futurism.png) | ![Retro-Futurism switcher](docs/screenshots/theme-switcher-retro-futurism.png) | ![Retro-Futurism library](docs/screenshots/module-library-retro-futurism.png) |

Retro-Futurism 的规则是「先制图，再排版」：

- **三色封顶**：米黄纸底 `#e7dfcc`、纯黑 `#111111`、信号红 `#d9341b`；不引入第四种灰，也不用渐变或柔光
- **超大 Anton 标题 + 等宽参数**：`BUILD THE NEXT SYSTEM.`、`WE DON'T ADD AI.` 使用 Anton；坐标、SVC 编号、日期、字段名与状态全部使用 IBM Plex Mono
- **1px 制图规则线**：区块由 ink 线与 48–120px 网格分割，不使用圆角卡片和投影；只有弹层允许硬偏移阴影
- **黑底结构条**：Dashboard 的 statement band、Tasks 的 Project rail、面板标题与 Modal 头部使用纯黑底 + 纸色文字
- **红色只做信号**：选中行（ink 底 + 红色左侧线）、主操作、焦点环、超期数据、里程碑与 CTA；红色不做大面积底色
- **制图细节**：十字定位符、坐标、刻度尺、点阵、雷达环、斜线填充、`[ 01 ]` 选框与 `SVC.01` 编号；不使用具象复古设备插画
- **响应式**：1440×920 与 1120×720 都保持单屏；小高度下收起 PROJECT INDEX、雷达与列表说明，优先保留标题、服务列表、brief 与 CTA

### Techwear / 暗色战术玻璃

| Dashboard | Tasks |
| --- | --- |
| ![Techwear dashboard](docs/screenshots/dashboard-techwear.png) | ![Techwear tasks](docs/screenshots/todo-techwear.png) |

| Kanban | Stats | Gantt | Calendar |
| --- | --- | --- | --- |
| ![Techwear Kanban](docs/screenshots/tasks-kanban-techwear.png) | ![Techwear Stats](docs/screenshots/tasks-stats-techwear.png) | ![Techwear Gantt](docs/screenshots/tasks-gantt-techwear.png) | ![Techwear Calendar](docs/screenshots/tasks-calendar-techwear.png) |

| FLOW | Global Search | Batch | Task Settings |
| --- | --- | --- | --- |
| ![Techwear FLOW](docs/screenshots/tasks-flow-techwear.png) | ![Techwear search](docs/screenshots/tasks-search-techwear.png) | ![Techwear batch](docs/screenshots/tasks-batch-techwear.png) | ![Techwear Task Settings](docs/screenshots/tasks-details-techwear.png) |

| Settings | Module Library | Worker Hub | AI Console |
| --- | --- | --- | --- |
| ![Techwear settings](docs/screenshots/settings-techwear.png) | ![Techwear library](docs/screenshots/module-library-techwear.png) | ![Techwear WorkerHub](docs/screenshots/worker-hub-techwear.png) | ![Techwear AI Console](docs/screenshots/ai-console-techwear.png) |

Techwear 是 Dark-only 的「装甲板 / 磨砂玻璃」主题，也是第一套把可替换背景图作为全局底层的正式主题。本轮已把 Dashboard、Header / Footer、Settings、Module Library、WorkerHub、AI Console、Icon Pool 与 TODO 全部页面统一到同一套中性装甲板规则。

- **Layer 0 全局自定义背景**：默认背景仍由共享 wallpaper store 注入 `--tw-wallpaper`，使用原创 `assets/wallpapers/techwear-default.svg`；Settings → Appearance → Theme Slots 下方的 `TECHWEAR BACKDROP` 可选取 PNG / JPG / JPEG / WEBP 并 `RESET`。自定义图写入本机 localStorage（`ditto:techwear:backdrop`），由 ThemeAtmosphere 提升到 root，整个 Techwear 主题共用；面板之外按原图显示，不加黑色遮罩或网格，也不进入 Workspace / `.ditto` 导出。
- **Layer 1 装甲板 + 玻璃**：Dashboard 大卡使用 `TechwearPanel.vue` 的手写 SVG Path；全站页面的结构面板使用 `corner-shape: bevel` + `18px 2px 18px 2px` 非对称切角，卡片 / 统计 / 主题槽使用 `12px 2px 12px 2px`，保留 1px 边框和阴影。共享玻璃为纯 `rgba(15,15,15,.58)`，Dashboard hero 为 `.52`，没有渐变。
- **Layer 2 中性战术结构**：纯黑 / 深灰场、灰度工具栏、条形码、准星、刻度线、斜线带与 `[ ]` / `GEN.05` / `SECTOR 05` 微缩标注；不使用绿色走线、绿色背景纹理或绿色面板底色。异常只保留局部红色。
- **绿色使用规则**：`--accent` 已改为中性灰，普通数据条、统计、进度、勾选、链接、状态点和背景只走白 / 灰；`#CCFF00` 通过显式 `--tw-neon` 出现在实心主按钮、激活指示线和 focus ring，以及明确指定的语义点：EDIT / STATS 完成热力图、Kanban 高优先级标记、Calendar 选中日期数字、WorkerHub Worker 标题、FLOW 里程碑节点顶部粗边线。其余数据保持中性。
- **Header / Footer**：标题栏和状态栏改为半透明近黑玻璃，移除绿色下划线、绿色状态点和绿色键帽，控件压到 2px 微圆角；自定义背景会从半透明 chrome 后面透出。
- **Dashboard**：`OPERATE WITH INTENT.` hero 为 1440 下 `660×200`、1120 下 `100% × 200` 的左侧卡片，标题强制单行，数字统计与两个操作共用一行；Operator Log / Project Index 是无面板白字文本列。
- **完整覆盖**：Tasks 的 EDIT / KANBAN / STATS / GANTT / CALENDAR / LOOP / FLOW、全部 Modal、Global Search、Batch、Task Settings、Project Health、Calendar、Gantt、Flow；Library / Settings / Workspace Data / Cloud Sync / Module Shell / WorkerHub / Worker config / AI Console / Icon Pool 都已统一到中性装甲板与绿色预算。不复制工作流。
- **响应式**：1440×920 与 1120×720 保持单屏，1120 下压缩标题、隐藏次要坐标 / Module Bay 中文名。

### Module Library

| Dark | Light |
| --- | --- |
| ![Library dark](docs/screenshots/module-library-scifi.png) | ![Library light](docs/screenshots/module-library-scifi-light.png) |

模块库现在使用 access registry 的版式：描边标题、斜切搜索框、模块 dossier 和 registry status。搜索、清空与进入模块保持可用。

### Settings Center

设置从单页堆叠改为常驻左侧导航的配置中心：`/settings/:section?` 对应 `Appearance` / `Data & Storage` / `System & About` 三个配置域 + Tools 快捷入口，不设独立的总览卡片页，左侧导航本身就是配置列表。Command Palette 的现有配置入口不改，Tools 组是额外入口。

- **Data & Storage**：Workspace 列表、LOCAL / CLOUD 标记、选中即激活；Git cloud 的绑定 / 解绑 / SYNC NOW / token / SSH key / NETWORK PROXY、Folder Sync、模块备份恢复、Workspace 与 Module Data 导入导出全部收进 Data 页
- **Appearance**：主题 / 模式 / Techwear 背景；**System & About**：Runtime、快捷键、架构、About、Developer tokens
- 共享 `styles/settings.css`：功能性标签 ≥10px、正文 13–14px、控件 34–36px、标题 28–42px，不再使用窄侧栏 6–8px 配置字体
- Business / Hangar / Retro-Futurism / Techwear 复用共享 shell，Sci-Fi 保留薄 HUD shell；五个活跃主题都做材质覆盖

### Notice / 全局 MessageBox

| Business / Dark | Hangar / Light |
| --- | --- |
| ![Notice business](docs/screenshots/notice.png) | ![Notice hangar](docs/screenshots/notice-hangar.png) |

Notice 是基座级 util，不属于任何模块：

- 渲染层任意位置可调用 `notify()`，MessageBox 固定出现在 App 右上角，2 秒后自动消失；右上角关闭按钮可提前关闭
- 同一时间只显示一条，其他 Notice 进入短队列依次展示；`info` / `success` / `warning` / `error` 共用同一套图标和语义色
- 主进程 `NoticeBus` 的 Worker 失败提醒通过 `window.ditto.notices` 进入同一个队列，Worker 不需要知道 UI 的存在
- 视觉全部读取主题 token：`surface-raised`、`line-strong`、`accent / success / warm / danger`、`radius-card`、`shadow-popover`、display / body / mono 字体，因此 Business、Sci-Fi、Hangar、Retro-Futurism、Techwear 的圆角、表面、阴影和字体会自动变化；另加 Hangar hairline、Retro-Futurism 方角墨线、Techwear 玻璃模糊与 Sci-Fi 字距的轻微主题修正
- 使用 `role="status"` / 错误时 `role="alert"` 与底部 2 秒进度条；Notice 不写入 Workspace，也不进入 `.ditto`

```ts
import { notify } from '@renderer/stores/notices'

notify('Workspace saved')
notify({
  level: 'warning',
  title: 'Worker binding missing',
  message: 'Select a provider and model in Worker Hub.',
  source: 'todo-ai-helper'
})
```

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

Tasks 是第一个真实功能模块。Business、Sci-Fi、Hangar、Retro-Futurism 与 Techwear 共用同一份 TODO store 与本地文档，只替换呈现方式；Hangar、Retro-Futurism 与 Techwear 当前复用 Business 的 Tasks 页面，不复制第三套工作流：

- 任务页左侧新增竖向 `PROJECT` 栏：项目切换、新建、编辑名称/简介、删除、归档与查看归档项目都在这里
- Project 支持一个可选、扁平的 `Collection` 分类：Project Modal 可选择、内联新建、重命名 / 删除；Collection 不包含 Task，也不支持嵌套
- Project 栏顶部新增 `COLLECTION` 筛选（默认 `ALL COLLECTIONS`），只影响 Project 列表；删除 Collection 时其 Project 回到未分组而不是被删除
- 新 Project 默认跟随当前 Collection 筛选；未分组的 Project 始终出现在 `ALL COLLECTIONS` 中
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
- 筛选栏新增 `TAGS` 多选菜单：可跨模板选择 tag，支持 `ANY` / `ALL` 匹配；筛选状态写入 `todos.json` 根部并在重启后恢复
- 删除 tag 条目 / 模板时，会自动把该 tag 从当前筛选里移除，避免筛选空列表
- 旧 schema 的 TODO 数据迁移后统一进入一个普通 Project（不承诺恢复旧结构）
- 点击 `NEW TASK` / `NEW NODE` 打开 Modal；至少填写标题，Enter 添加，Esc 退出
- Modal 顶部可在 `TASK` / `TASK GROUP` 之间切换；Task 有优先级与截止日期，TaskGroup 只有标题、备注和子节点
- 新建 Task 若会被优先级 / 文本筛选隐藏，会自动清空筛选并滚动到新行；新建 TaskGroup 保持当前筛选，并自动打开 `SHOW FINISHED` 让空的 Group 立即可见
- 从 Group 属性栏的 `ADD SUBTASK` 打开子级 Modal，type 仍可切换，因此 TaskGroup 可以继续嵌套 TaskGroup
- Modal 新增 `PROJECT` 与 `TASK GROUP` 两个下拉：TaskGroup 按项目层级扁平为 `A/A1` 路径；EDIT 的 `NEW TASK` 固定 Project、TaskGroup 可选，`ADD SUBTASK` 两者固定，KANBAN 的新增入口两者都可编辑
- 点击 Group 行会选中它并展开/折叠；折叠后子节点隐藏，Group 行保留类型标记和叶子任务总数；筛选生效时仍可手动折叠（改筛选会先统一展开一次）
- Group 行不再显示文件夹图标，改用整行强调底色 + 主题色标题 + `GROUP` 标记来区分
- Group 内的叶子任务全部完成时，Group 行显示实心圆 + `√` 的完成标记；空 Group 在 `SHOW FINISHED` 打开时显示
- 默认隐藏内部任务全部完成或为空的 TaskGroup；筛选栏 `SHOW FINISHED` / `HIDE FINISHED` 可以切换显示。`DONE` 筛选与完成日视图仍会显示已完成的 Group；新建空 TaskGroup 会自动打开该开关
- Group 只负责结构，不写入也不派生完成状态；没有完成 checkbox，也没有 priority / dueDate
- 拖拽行可排序；拖到 Group 中部进入该 Group，拖到行上/下边缘做前后排序，拖到根投放区移出 Group
- 列表超过一屏时，把行拖到列表上下边缘会自动滚动，长列表可以一次拖到任意位置；根投放区是悬浮层，拖拽开始不会改变列表高度
- Group 不能被拖进自己的后代；拖拽只改 `parentId` 和兄弟顺序，子树会跟随移动
- 拖出 Group 后节点成为根任务；拖入 Group 后归入该 Group 的分支
- 筛选栏：字符串、完成状态、优先级与 tag 可组合过滤；TaskGroup 不受 `ALL` / `OPEN` / `DONE` 的任务状态修剪，但默认隐藏空 Group 和全部完成的 Group，任务级筛选仍会修剪不匹配的 Group
- Filter 下拉改为主题内自定义深色菜单，选项更大；筛选状态写入 `todos.json` 根部并在重启后恢复；右侧 `FILTER STATE` 面板提供 `REFRESH` 重置
- 任务行在 NOTES 非空时显示一行灰色小字备注预览，最长 160 字符，超出显示省略号
- 选中具体 Task / TaskGroup 时右侧只保留属性编辑器，隐藏 `FILTER STATE` 与 `LOCAL PROGRESS`，避免页面和右侧栏过长
- 输入框字符串只过滤任务，不再承担新增职责
- 功能性文字、行高和 Modal 以长期使用为目标整体放大约 25–30%；装饰性大标题保持原比例
- Tasks 列表行最多两行：标题、优先级标记、日期在同一行，备注预览在下一行；不通过缩小文字来换密度
- Task 快速属性栏只保留标题、优先级、截止日期、TAGS 与依赖；NOTES / LINK 以只读摘要放在标题下（空则隐藏），完整编辑在 `TASK SETTINGS` Modal
- 属性栏头部 `DETAILS` 打开完整属性 Modal：CONTENT（标题 / 里程碑 / 日历提醒 / 备注 / 链接 / TaskGroup）、SCHEDULE（优先级 / 期望开始 / 截止）、RELATIONS（TAGS / 依赖）与 METADATA（项目 / 创建 / 完成日期）
- `TASK SETTINGS` 的 `TASK GROUP` 可直接把 Task 移到同 Project 的任意 Group 或 Project 根；TaskGroup 行不提供该编辑；移动复用 `moveNode` 的项目 / 环校验
- `CALENDAR REMINDER` 是 Task 的 Boolean `markCalendar`（schema 25，默认 false），用于生日 / 会议等日期型提醒；在 `TASK SETTINGS` 中开关
- 标题回车/失焦保存，优先级与日期变更立即保存；Modal 中备注 Ctrl+Enter/失焦、链接 Enter/失焦保存，关闭 Modal 时回写并刷新属性栏草稿
- 属性栏不再显示 CREATED / COMPLETED 信息板与底部 COMPLETE 按钮：完成 / 重新打开走行首 checkbox，已完成卡片保留 `REOPEN TO EDIT`
- 右侧属性栏自身可滚动，页面不会因属性面板变高再出现第二条滚动条；日期选择器弹层改为 Teleport fixed，避免被滚动容器裁切
- `dueStartDate` 是手动设置的预期开始日期；为空时甘特图回退到 `createdDate`，在 `TASK SETTINGS` Modal 的 SCHEDULE 中编辑
- `dueDate` 是预期完成日期；为空时甘特图回退到 `completedDate`
- 已完成 Task 的属性栏切换为只读信息卡片，展示 title、notes、priority、Project、链接和日期；修改前必须先 `REOPEN TO EDIT`
- `updateNode` 也会拒绝直接修改已完成 Task 的属性，避免绕开 UI
- 完成 / 重新打开、删除、清理已完成；删除 Group 会级联删除后代
- 删除 Task / TaskGroup 不再直接丢弃：整棵子树快照进入任务回收站，同时弹出 9 秒 `UNDO` toast
- 回收站按工作区汇总所有 Project 的删除记录，支持恢复、彻底删除、清空；条目保留 30 天后自动清理
- `CLEAR COMPLETED` 作为一次批量删除进入回收站，撤销时整批恢复
- 删除 Project 会同时清理该 Project 的回收站条目，避免留下无法恢复的孤儿快照
- Task 支持多个同 Project 的前置依赖 `dependsOn`：新建 Task 时可直接勾选；属性栏新增 `DEPENDENCIES` 入口，打开管理器查看、增加、移除或清空依赖
- 依赖只允许同 Project 的 Task；自身、会形成循环的 Task 以及任何跨 Project 目标都会被拒绝，每个 Task 最多 50 个前置依赖
- 完成 Task 前会检查全部直接前置依赖是否已完成；仍有未完成依赖时拒绝完成，并通过全局 Notice 显示 `TASK BLOCKED` 与具体依赖标题
- Task 可标记为 `MILESTONE`：这是一个 Boolean 字段，不改变完成语义；在 `TASK SETTINGS` 的 CONTENT 中开关，属性栏与已完成卡片仅在为 true 时显示图标池里的 star + `MILESTONE` 标记
- 已完成 Task 以只读列表展示依赖；删除 Task / TaskGroup / Clear Completed 会清理其他 Task 对它的引用，跨 Project 移动会丢弃越界依赖
- 外部链接 `link` 只接受 http(s)，NEW TASK 弹窗和 `TASK SETTINGS` Modal 都可填写；属性栏以链接 chip 只读展示，点击即用系统浏览器打开
- 行内链接 chip 只显示去掉 `www.` 的域名（如 `zhihu.com`），完整 URL 放在 tooltip；链接失效时不影响任务本身
- 已完成 Task 的只读卡片同样显示链接；TaskGroup 没有链接字段
- 实时 OPEN / DONE / TOTAL、完成率、到期与逾期统计；统计只计算叶子 Task
- Tasks 顶部标题区新增完成热力图：最近 12 个月、每月一个 7 天/列的顺序填充月块，统计所有 Project；方形点阵按当天完成数 / 12 个月最大单日完成数分级，Sci-Fi 使用红色并带轻微 Bloom
- 热力图数据构建与渲染组件分离，可复用于 Dashboard；当前数据窗口会在跨月后自动向前滚动
- Tasks 支持 `EDIT` / `KANBAN` / `STATS` / `GANTT` / `CALENDAR` / `LOOP` / `FLOW` 七种浏览模式，切换控件位于顶部栏右侧；模式写入 localStorage，不进入 Workspace 数据
- `FLOW` 是单 Project 的依赖画布：隐藏 Tasks Header / Project rail / 属性栏，左上浮动面板切换 Project 并提供 `BACK TO EDIT`；Canvas 网格背景可横向 / 纵向自由拖拽平移，不显示滚动条；右键空白用共享 Task Modal 创建节点；鼠标滚轮暂时不参与滚动或 Zoom
- FLOW 按 Project 记住视口偏移，并在 localStorage 记录上次浏览的 Project（`ditto:tasks:flow-viewports` / `ditto:tasks:flow-project`）：重启、切换 Project 或离开再进入 FLOW 都会恢复上次的 Project 与位置；卸载 / 关闭窗口前会 flush 未落盘的视口。首次进入（或保存的视口内已没有可见节点）时，自动把第一个可见节点定位到画布左上可视区；两者都是 UI 状态，不写入 `todos.json`
- 浮动面板提供连接线样式 `CURVED / STRAIGHT / ELBOW`、`SNAP GRID`（32px 对齐所有节点、拖动与创建坐标）与 `HIDE FREE`（隐藏输入 / 输出均为 0 的节点，不重排其他节点）；三个偏好写入 localStorage
- FLOW 节点显示标题、两行描述、优先级 / 日期 / 分组、IN / OUT 数量与 FREE NODE；里程碑节点按主题突出显示。节点可拖动（含负坐标，向四个方向都能拖出原点），坐标写入 `todos.json` 的 `flowX` / `flowY`（schema 23），刷新和导出后保留
- 选中节点会显示明确标记：Business / SciFi / Retro-Futurism 使用强调色外环；Hangar 不使用边框，改为 Path 填充的淡蓝底 + `SELECTED` 标签
- 点击节点在右侧打开浮动属性栏，复用 EDIT 紧凑属性栏的标题 / 优先级 / 日期 / tags / 依赖 / 描述链接摘要；`DETAILS` 打开同一个全量 Task Settings Modal，`MANAGE` 打开依赖 Modal；属性栏提供 `COMPLETE TASK`，可直接在 FLOW 完成任务，完成后显示已完成卡片与 `REOPEN TO EDIT`
- 左上浮动面板的 `TIMELINE` 打开右上角里程碑时间线：只列当前 Project 的 milestone Task，按完成时间 / due date 排序；完成项使用强调色节点与时间，未完成项使用空心节点；每条显示标题、描述、完成时间和去重后的相关任务组标题，超过 4 个组显示省略号。时间线打开时属性栏左移，右上角 × 关闭
- reopen 已完成的前置任务会递归 reopen 所有已完成的下游任务（包括穿过 open 中间节点的情况），并显示 `DEPENDENTS REOPENED` Notice，避免出现“前置未完成、后置已完成”的非法状态
- FLOW 专属 `FIXED IN FLOW` 开关（Task `fixed`，schema 24，默认 false）：固定节点仍可选中和编辑，但不可拖动；仅 FLOW 属性栏暴露该字段
- 从节点尾部输出拖到空白处会弹出创建菜单，选择 `NEW TASK + LINK` 后新节点落在该位置并自动依赖源节点
- 右击节点打开节点菜单；`DELETE TASK` 调用现有回收站删除，任务及其上下连接关系一并移除，其他任务对它的 `dependsOn` 引用会被清理；FLOW 内提供 Undo Toast
- 节点左侧为输入、右侧为输出：从输出拖到另一节点输入表示“目标依赖源”；反向拖拽表示“源依赖目标”。连线经过现有 `setTaskDependencies`，同样禁止跨 Project、自依赖和环，非法连接通过 `CANNOT LINK` Notice 提示；点击连线可移除依赖
- Hangar 的 FLOW 节点使用 Path：左上 / 右下斜切、右上 / 左下 6px 圆角、较深的左内凹 / 右外凸钝角、无 CSS 外框；节点高度 150（比 token 节点扁 25%），去掉描述、底部 IN/OUT 与 footer，只保留标题与元信息。普通节点叠加淡点阵 / 灰斜切线 / 几何线，里程碑节点顶部叠加粗白色警戒斜线阵列；里程碑使用黑底反白
- Dashboard 的 focus 槽使用模块自带的 `TODAY BRIEF` Summary Widget：今日 headline 与最多 5 组推荐；Business / Sci-Fi 使用无边框纵向列表且不再显示指标，Hangar / Retro-Futurism 保留自己的呈现，整个面板是 KANBAN 单一入口。Business 沿用原 Task Focus 的蓝色 focus tile，Sci-Fi / Hangar / Retro-Futurism 各自复用原有 focus 槽位
- Dashboard Summary Widget 契约：模块提供组件，Dashboard 只负责槽位和主题 variant；当前默认挂载 `tasks-brief`，`tasks-focus` 仍保留注册但不再挂载，Hot 摘要尚未接入
- `KANBAN` 全局看板：按截止时间分为 OVERDUE / TODAY / NEXT 3 DAYS / NEXT 7 DAYS / LATER / NO DATE，列内按优先级与紧迫度混合评分排序；点击卡片进入 EDIT
- KANBAN 卡片支持跨列拖拽改期：拖到 TODAY / NEXT 3 DAYS / NEXT 7 DAYS / LATER 会把 `dueDate` 设为今天 `+0` / `+3` / `+7` / `+14` 天，拖到 NO DATE 会清空 `dueDate`；OVERDUE 只能作为拖出源，不能作为拖入目标，其他列之间均可互相拖拽
- KANBAN 的 TODAY / NEXT 3 DAYS / NEXT 7 DAYS / LATER 列底部提供 `+` 新增入口，复用同一个任务 Modal；Project / TaskGroup 可选，dueDate 默认按列偏移 `+0` / `+3` / `+7` / `+15` 天
- 看板与 Dashboard Focus 只覆盖未归档 Project；看板的混合评分为 `priorityWeight * 2 + urgencyWeight`
- `LOOP` 周期任务配置视图：左侧模板列表，右侧编辑器；可配置 title / notes / priority / tags、目标 Project / TaskGroup、频率、间隔、周几 / 每月日期与起始日期
- 周期规则支持每天、每 X 天、每周（可多选周几）、每 X 周、每月第 N 天、每 X 月；短月没有该日期时跳过，生成任务的 `dueDate` 设为本次周期日
- 刷新：应用启动与每分钟日期检查都会调用 `refreshTodoLoops`；每个模板每天最多评估一次并记录 `lastCheckedOn`，跨天且没有未完成实例时生成一条，错过多个周期只补最近一次
- 同一模板最多保留一个未完成实例；目标 Project 归档时暂停生成；删除模板不会删除已生成的任务，任务保留 `loopTemplateId`
- 每个模板可以 `ENABLED` / `PAUSED`：暂停只停止生成，模板、历史与已生成任务都保留；重新开启会立即按最近到期周期评估一次，但 `lastGeneratedOn` 不会倒退，因此刚完成并暂停的同一次周期不会重复生成
- 完成一条由模板生成的任务时，该任务会被**彻底删除**（不进入回收站），模板的 `completedCount` +1；完成历史仍会写入 `todo-health`，但任务列表、DONE 计数和回收站都不会保留这条重复实例
- 周期模板存于 `todos.json` 的 `loops`，生成任务通过 `loopTemplateId` 关联；Merge 会重建模板 / TaskGroup / tag / 依赖引用

| Business / LOOP | Hangar / LOOP |
| --- | --- |
| ![Business LOOP](docs/screenshots/tasks-loop-business.png) | ![Hangar LOOP](docs/screenshots/tasks-loop-hangar.png) |
- `STATS` 全局统计模式：顶部大尺寸热力图，三块信息板（总量与完成率、单日/7 日峰值与 streak、7 日滑窗活跃度），最近 10 个有任务活动 Project 的柱状图，以及未归档 Project 的完成度排名（前 10 + 展开全部）
- 统计页的 Project 排名可直接点击进入对应 Project 的 EDIT 视图
- 热力图日期可点击：进入该日完成任务的筛选结果（跨 Project 选择有完成记录的项目，`COMPLETED ON` 条可清除）
- 甘特图 bar 与日历任务卡片都可直接点击，跳到对应 Task 的 EDIT 视图；筛选会保留，只有会隐藏目标任务时才重置
- 统计还包含 DUE TODAY / OVERDUE、ACTIVE DAYS、30 天日均完成、7 日趋势等辅助指标
- `GANTT` 甘特图模式：只读时间线，支持全局 Project 分组与单 Project、`PLANNED` / `ACTUAL` 两种长度逻辑、可自由选择的日期范围与快捷范围；按天定位
- GANTT 依赖线：从直接前置 Task 的 bar 末端画正交折线到依赖 Task 的 bar 起点，箭头指向依赖方；只绘制两端都在当前范围 / 模式 / Project 过滤中可见的依赖，数量显示在 footer
- 依赖线只读取 `dependsOn`，不支持拖拽或调整；颜色跟随主题 `--accent`（Business 蓝灰、Sci-Fi 红、Hangar 蓝、Retro-Futurism 信号红）
- 甘特图占满 Tasks 页剩余高度：标题与工具栏固定，任务行在卡片内部纵向滚动，页面本身不再被长列表撑出滚动条
- Gantt 的 `PLANNED` 使用 `dueStartDate → dueDate`（分别回退到 `createdDate` / `completedDate`），`ACTUAL` 使用 `createdDate → completedDate` 且只显示已完成任务
- `CALENDAR` 日历模式：左侧当前月大日历，右侧选中日期的信息栏；每格显示 START / END / DONE 三个数量，右侧显示状态汇总与任务卡片（title + notes），卡片列表内部滚动
- 日历切换月份时重新生成完整的 5 / 6 周日期格；相邻月份只做弱化展示，不参与计数；日期 key 保持唯一
- 日历统计所有 Project（含归档）：START = `dueStartDate ?? createdDate`，END = `dueDate`，DONE = `completedDate`；同一任务命中多个指标时只生成一张带多个标签的卡片
- `markCalendar` Task 在 `dueDate ?? dueStartDate` 格子上显示标题，并给格子加淡强调色背景；同一天最多显示 3 条，按优先级与标题排序；没有 dueDate / dueStartDate 的 Task 不产生日期标记
- Project 新增 `lastActivityAt`：仅由任务完成/重新打开、新增和删除更新，不响应标题、备注等普通编辑；统计柱状图按它排序
- 健康度的活跃度不直接等于 `lastActivityAt`：它取 Project 的 `lastActivityAt / createdAt / updatedAt` 与所有节点的 `createdAt / updatedAt / completedAt` 的最晚日期，因此普通编辑也会被视为活动
- 数据按扁平节点列表存储，每个节点带 `projectId` 和 `parentId`；渲染时递归成树
- 任务节点上的旧 `collection` 字段已在 schema 9 移除：任务分层统一用 Project + TaskGroup 表达，旧文档里的值在迁移时丢弃
- Project Collection 是 schema 17 新增的独立概念（Project 的扁平分类），与已移除的任务 `collection` 字段无关
- 空 TaskGroup 会作为节点保留
- JSON 持久化在 `<workspace-folder>/modules/todos.json`，当前 schema version 25
- 完成历史独立存于 `<workspace-folder>/modules/todo-health.json`，不写入 `todos.json`：按本地日期和 Project 聚合，首次启用时从当前已完成任务 seed；完成 +1，重新打开 -1，清理已完成任务不会删除历史；保留最近 400 天
- 同一健康文档还保存每个未归档 Project 最近 7 天的每日综合健康度（`healthDays`，schema 2），旧 schema 1 文档按空历史加载；同一天只保留一条，分数变化时覆盖当天条目
- 项目健康度是纯计算层：`calculateProjectHealth(project, nodes, completionDays, today, weights)` 返回 `calculatedOn`、`overall`、`coverage` 与六个维度的 0–100 分；默认权重为 activity 22 / staleOpen 18 / overdue 23 / dueWeek 14 / scheduling 10 / completionTrend 13，允许传自定义权重
- 健康度六维采用绝对口径：活跃度与滞留 open task 用 14 / 30 / 60 天分段衰减，逾期与本周到期用 `1 - 数量 / open`，scheduling 用 open 任务里有 dueDate 的占比，完成趋势用 `(recent7 + 1) / (recent7 + prev7 + 2)`；无完成历史时该维度为 `N/A` 并从加权分母剔除，空 Project 返回 `insufficient` 而不是满分
- 应用启动、日期变化与任务数据变化时重新计算；每日综合分会写回健康文档的当天条目，跨午夜由一分钟一次的时钟触发重算与记录
- EDIT 视图右侧 Project 属性栏中展示 `PROJECT HEALTH`：综合健康度大号数字置顶，下面按行列出六维分数与细条；健康板紧贴 `LOCAL PROGRESS`，不再沉底；空 TaskDetail 信息板已移除。分数颜色由 `--health-low` / `--health-high` 以 0–100 插值，五个主题各自定义红绿端点
- 综合分右侧显示 7 日趋势：今日综合分减去过去 6 天的加权平均（昨天权重 6、六天前 1）。`> +10` 显示两个绿色↑，`+5 ~ +10` 一个绿色↑，`-5 ~ +5` 无符号，`-10 ~ -5` 一个红色↓，`< -10` 两个红色↓；不足两天记录时不显示
- STATS 视图的 Project 排名拆成两列：左侧是原有完成度排名，右侧是 Project Health Ranking，默认高分到低分，可切换 `LOW → HIGH`；两栏都点击进入对应 Project 的 EDIT
- 健康度颜色端点：Business `#a84c43 → #53765a`（dark `#cf7d72 → #8fae91`）、Sci-Fi `#8d1019 → #3f6f4a`（dark `#ad1723 → #9ccf9f`）、Hangar `#b0463d → #4c7a55`、Retro-Futurism `#b83322 → #3f6b4a`
- Dashboard、Library 卡片和全局 ticker 使用真实任务统计，不再显示假数字；统计只覆盖未归档 Project

#### GLOBAL SEARCH / 全局搜索

模式切换按钮右侧新增放大镜入口，打开跨 Project 的 Task 搜索 Modal。

| Business / Dark | Sci-Fi / Dark |
| --- | --- |
| ![Global search business](docs/screenshots/tasks-search-business.png) | ![Global search scifi](docs/screenshots/tasks-search-scifi.png) |

| Hangar / Light | Retro-Futurism / Light |
| --- | --- |
| ![Global search hangar](docs/screenshots/tasks-search-hangar.png) | ![Global search retro](docs/screenshots/tasks-search-retro-futurism.png) |

- `SCOPE` 决定 Project 范围：`ALL PROJECTS` 包含归档 Project，`OPEN PROJECTS` 只看未归档 Project；完成状态与 `ALL` 筛选相互独立
- 其余筛选是标题（不区分大小写的包含匹配）、`ALL / OPEN / DONE`、`ALL / HIGH / NORMAL / LOW` 与 tag 多选（`ANY` / `ALL`）；默认全量，`RESET` 一次恢复
- 结果按 OPEN → 未归档 Project → 优先级 → 截止日期 → 标题排序；行内显示状态、Project / `ARCHIVED`、TaskGroup 路径、截止日期与最多 3 个 tag
- 选中结果后，右侧只读详情卡展示标题、里程碑 / 优先级、Project / TaskGroup、创建 / 期望开始 / 期望截止 / 完成日期、notes、tags、链接与前置依赖
- `FOCUS TASK` 关闭 Modal、切回 `EDIT` 并选中目标 Project 与 Task；归档 Project 自动进入 `ARCHIVED` 视图，目标所在 TaskGroup 会自动展开
- 若目标会被当前 EDIT 筛选隐藏（`DONE` 筛选 + OPEN 任务，或 `OPEN` 筛选 + DONE 任务），跳转时把筛选重置为 `ALL`，保证任务可见；能被当前筛选展示时保留用户筛选
- 搜索只覆盖 Task，不搜索 TaskGroup；搜索筛选是会话状态，不写入 `todos.json`，也不会改变任务数据

#### TASK SETTINGS / DETAILS

| Business / Dark | Hangar / Light | Retro-Futurism / Light |
| --- | --- | --- |
| ![Task settings business](docs/screenshots/tasks-details-business.png) | ![Task settings hangar](docs/screenshots/tasks-details-hangar.png) | ![Task settings retro](docs/screenshots/tasks-details-retro-futurism.png) |

`TASK SETTINGS` 现在同时承担结构移动与日期提醒：`TASK GROUP` 下拉把 Task 移到同 Project 的任意 Group 或根节点，`CALENDAR REMINDER` 打开 `markCalendar`，对应日期会在 Calendar 月格中显示标题。

#### BATCH OPERATIONS / 批量操作

| Business / Dark | Sci-Fi / Dark |
| --- | --- |
| ![Batch business](docs/screenshots/tasks-batch-business.png) | ![Batch scifi](docs/screenshots/tasks-batch-scifi.png) |

| Hangar / Light | Retro-Futurism / Light |
| --- | --- |
| ![Batch hangar](docs/screenshots/tasks-batch-hangar.png) | ![Batch retro](docs/screenshots/tasks-batch-retro-futurism.png) |

- 单击 Task 仍是单选；`Ctrl / Cmd + 点击` 追加或移除，`Shift + 点击` 选择锚点到目标之间的全部可见 Task，方向无关，区间内的 DONE Task 也会被选中
- 选择两个及以上 Task 后，右侧换成 `BATCH SELECTION` 面板，不再显示 `DETAILS`；TaskGroup 仍保持单选的展开 / 折叠行为
- 批量修改包括 `PRIORITY`、`DUE`、`TAGS`、`DEPENDENCIES` 四项；只作用于选中的 OPEN Task，DONE Task 可参与选择和批量删除，但属性保持只读
- `PRIORITY` / `DUE` 显示 `MIXED` 表示选中任务取值不同；选择新值后写入全部 OPEN Task
- `TAGS` 以选中任务的共同 tag 为起点，点击 tag 会把“新增 / 移除”应用到全部选中任务；SINGLE 项目仍遵守单 tag 规则
- `DEPENDENCIES` 支持给全部选中任务添加同一前置、从全部移除共同前置、清空全部；仍受同 Project、无环和最多 50 条约束，部分任务被跳过时用全局 Notice 提示
- `DELETE N TASKS` 把整批任务作为一条回收站记录；Undo 会一次恢复全部任务
- 切换 Project 或筛选隐藏已选 Task 时选择会收缩；全部隐藏后自动退出批量模式；归档 Project 的批量面板只读

#### TODAY BRIEF

TODO 的 AI 今日建议已移到 Dashboard，作为单一 KANBAN 入口；EDIT 页面不再显示 brief 面板或配置。刷新、数据边界和 Dashboard 呈现见上方「Today Brief / Dashboard」。

### Notes / Markdown 编辑器

Notes 是继 Tasks 之后的第二个真实功能模块，第一阶段完成基础编辑器：左侧可拖宽 / 可折叠的原生文件树，右侧 WYSIWYG 编辑器，并且可以在 WYSIWYG / SOURCE 之间切换。当前还加入了 Visual Studio 经典配色的代码高亮、KaTeX 行内 / 块级公式、从图标池为文件 / 文件夹指定自定义图标、任意系统字体 / 代码字体 / 全局 Markdown 字号 / 代码 Tab 长度设置，以及 Workspace 导出导入与两种云同步对 Notes 的完整覆盖。

| Business / Dark | Sci-Fi / Dark | Hangar / Light |
| --- | --- | --- |
| ![Notes business](docs/screenshots/notes-business.png) | ![Notes scifi](docs/screenshots/notes-scifi.png) | ![Notes hangar](docs/screenshots/notes-hangar.png) |

| Retro-Futurism / Light | Techwear / Dark | SOURCE / Business |
| --- | --- | --- |
| ![Notes retro](docs/screenshots/notes-retro-futurism.png) | ![Notes techwear](docs/screenshots/notes-techwear.png) | ![Notes source](docs/screenshots/notes-source-business.png) |

| Notes Settings / Hangar | 1120×720 / Business | Conflict / Business |
| --- | --- | --- |
| ![Notes settings](docs/screenshots/notes-settings-hangar.png) | ![Notes 1120](docs/screenshots/notes-business-1120.png) | ![Notes conflict](docs/screenshots/notes-conflict-business.png) |

| Icon pool / Business | Business / Light |
| --- | --- |
| ![Notes icon picker](docs/screenshots/notes-icon-picker-business.png) | ![Notes business light](docs/screenshots/notes-business-light.png) |

| Outline / Business | Outline / Hangar |
| --- | --- |
| ![Notes outline](docs/screenshots/notes-outline-business.png) | ![Notes outline Hangar](docs/screenshots/notes-outline-hangar.png) |

| Multimedia / Business | File picker / Business | Context menu / Business |
| --- | --- | --- |
| ![Notes multimedia](docs/screenshots/notes-business-dark-multimedia.png) | ![File picker](docs/screenshots/notes-business-dark-file-picker.png) | ![Multimedia context menu](docs/screenshots/notes-business-dark-multimedia-menu.png) |

- **多媒体**：图片按标准 `![alt](files/ref/<id>.<ext>)` 存储；视频按 `ditto-video` fenced block 存储并渲染原生 `<video controls>`；`files/ref` 链接渲染为缩略图 + 类型徽标 + 边框文件卡片。右键图片 / 视频 / 文件卡片可 `DELETE`，空 `ditto-video` fence 在加载时清理。Notes 的图片 / 视频 / 文件三入口都走共享 FilePicker。
- **数据边界**：Notes 是 `<workspace-folder>/notes/` 下的真实 `.md` / `.markdown` 文件与文件夹，不是 JSON 模块文档；不写入 `workspace.json` 的 modules 表。Workspace `.ditto` ZIP v2、Folder cloud 与 Git cloud 都包含 `notes/` 与 `.ditto/notes.json` 图标元数据。
- **文件树**：新建笔记 / 文件夹、重命名、删除到系统回收站、拖拽移动到文件夹或根；树宽、折叠状态、展开的文件夹、上次打开文件与编辑器模式写入 localStorage。
- **编辑器**：Tiptap 3 + `@tiptap/markdown`，支持标题、粗体 / 斜体 / 删除线、行内代码、代码块、引用、有序 / 无序 / 任务列表、链接、表格与分隔线；SOURCE 模式使用 CodeMirror 6，语法高亮只消费主题 token。
- **代码主题**：代码块由 `CodeBlockLowlight` + lowlight 高亮，使用 Visual Studio 经典 Light / Dark 调色板（关键字、字符串、注释、数字、函数、类型、变量），代码块背景固定为 `#ffffff` / `#1e1e1e`；这是刻意独立于 Ditto 主题的“代码编辑器”表面。
- **代码块交互**：代码块内 `Tab` / `Shift+Tab` 缩进 / 反缩进，`Enter` 保留当前行前导缩进；工具栏在光标进入代码块时显示语言选择器，可切换 JavaScript / TypeScript / HTML / CSS / JSON / Bash / Python / SQL / YAML 等 lowlight 语言。
- **KaTeX**：Tiptap `Mathematics` 扩展渲染 `$...$` 行内公式与 `$$...$$` 块级公式；工具栏 `Σ` / `ƒx` 可插入，点击公式可编辑或删除，解析 / 序列化都走 Markdown。块级公式无边框、无背景，直接融入正文；容器与公式本身居中，超宽时容器横向滚动。KaTeX CSS 与字体随 Notes 懒加载 chunk 打包。
- **字体 / 字号**：正文字体与代码字体是自由文本输入框，可输入任意已安装字体名；`font-list` 在主进程枚举系统字体并提供 datalist 补全，`THEME` 按钮清空回主题字体。字号 12–24px 缩放全部 Markdown 文本；代码 Tab 长度可选 2 / 4 / 6。设置实时生效并写入 `localStorage` 的 `ditto:notes:editor`。
- **Wide mode / 大纲**：文档头可切换 Wide mode（正文 780 → 1180px，SOURCE 920 → 1400px，并减少左右留白）；文档头的 outline 按钮按笔记启用 / 关闭 hover 大纲（默认开启，短笔记可关闭）。启用时在 Settings 指定的左/右边缘出现虚线 handle，hover 显示、移出自动隐藏；面板固定 300px 宽、正文 13.5px，内容自适应高度并限制到 `min(60vh, 520px)`（超出滚动），垂直居中，按 `#` / `##` / `###` 等生成章节，点击可在 WYSIWYG / SOURCE 中跳转。大纲左右位置和每个笔记的开关写入 localStorage。
- **文件位置**：文件 / 文件夹右键 `SHOW IN FOLDER` 通过 `shell.showItemInFolder` 打开系统文件浏览器并选中对应条目。
- **数据 / 云同步**：Workspace `.ditto` ZIP v2 包含 Notes 文件、空文件夹、mtime 与 `.ditto/notes.json`，导入时路径 / 大小 / 图标元数据全部校验；Folder cloud 与 Git cloud 也纳入 Notes。Git 远端只接受 `notes/**/*.md` 与 `notes/.ditto/notes.json`，并受文件数 / 5MB 单文件 / 60MB 总量限制；Git 不跟踪空文件夹，这是 Git 本身的限制。
- **文件 / 文件夹图标**：树右键 `SET ICON` 打开图标池选择器；选择结果写入 `notes/.ditto/notes.json`，重命名 / 移动会同步迁移图标键，删除会清理对应条目；无自定义图标时回退到默认文件 / 文件夹图标。
- **保存**：800ms 防抖自动保存 + `Ctrl+S`；切换文件 / 工作区 / 隐藏窗口前 flush；保存时用 mtime 检测外部修改，冲突时暂停自动保存并提示 `RELOAD FROM DISK` / `OVERWRITE`，文件被外部删除时提示 `RECREATE` / `DISCARD`。
- **安全**：只接受 `<workspace>/notes` 内的相对路径；拒绝绝对路径、`..`、反斜杠、隐藏项、符号链接和 Windows 保留名；单文件 5MB；写入走临时文件 + rename；删除走系统回收站。
- **链接**：普通链接只允许 http(s)，点击用系统浏览器打开；`files/ref` 链接打开 Files 文件并渲染卡片；本地链接与 Mermaid 留到后续轮次。
- **编辑器偏好**：字体 / 字号 / Wide mode / 大纲左右位置 / 当前笔记的 hover 大纲开关是本地 UI 偏好，写入 `localStorage`，不写入 Markdown 文件，也不进入 `.ditto` / Git；正文设置只影响正文，标题保留主题 display face，代码字体作用于代码块、行内代码与 SOURCE。
- **测试**：`npm run test:module -- notes`（36 条）；`npm run qa:notes` 只渲染 Notes，使用只含 `notes/` 的专用 fixture，不读取 TODO 或其他模块数据；五主题 × 13 surfaces（含图标池 / 编辑器 / 大纲 / Settings / 冲突 / FilePicker / 多媒体 / 右键菜单），另有 Sci-Fi / Business Light 与 1120×720 截图。

### Files / 资产库

| Library / Business | Details / Business | Search / Business | Trash / Business |
| --- | --- | --- | --- |
| ![Files library](docs/screenshots/business-dark-files-library.png) | ![Files details](docs/screenshots/business-dark-files-details.png) | ![Files search](docs/screenshots/business-dark-files-search.png) | ![Files trash](docs/screenshots/business-dark-files-trash.png) |

Files 是独立的 Workspace 模块，不是 Notes 的附件目录；Notes / Tasks 只保存 `files/ref/<fileId>.<ext>` 引用。当前页面、数据层、typed IPC、缩略图、拖拽与只读渲染协议已落地。

- **页面**：左侧文件夹 rail（`ALL FILES` + 嵌套文件夹）、中间网格 / 列表、右侧详情；上传、新建文件夹、重命名、移动、回收站、打开、另存为、在文件夹中显示、复制引用、引用扫描、F2 / Delete / Esc。
- **缩略图**：图片 / 视频 / PDF 生成最长边 320px 的预览，存 `<userData>/files-thumbnails/<workspaceId>/<fileId>/<hash>.png`；不进入 Workspace、`.ditto`、Folder cloud 或 Git。失败写入 `<hash>.failed` 避免重试；无缩略图回退类型图标。
- **拖拽**：OS 拖入文件通过 `webUtils.getPathForFile` + `importPaths` 导入当前文件夹；内部拖拽使用 `application/x-ditto-files`，拖到 rail 行 / 文件夹卡 / 根区域移动。
- **清单** `<workspace>/files/.ditto/files.json`（schema 2）：文件夹 / 文件 / 回收站；名称、扩展名、MIME、大小、SHA-256、`uploadedAt` 秒级时间。旧 schema 1 读取时由 `createdAt` 派生并写回。
- **内容寻址**：`files/blobs/<2 hex>/<sha256>`（≤5 MB）与 `files/lfs/<2 hex>/<sha256>`（>5 MB）；同内容只存一份，写入走临时文件 + rename。
- **稳定引用**：`files/ref/<fileId>.<ext>`；改名、移动、替换内容都不改变链接；绝对路径不会写入用户数据。
- **删除**：先进入模块回收站（30 天 / 200 条），永久删除后才按引用清理 blob；`refs` 按需扫描 Notes 与模块 JSON 中的引用。
- **限制**：单文件 2 GB、工作区 50 GB、50,000 条目；`ditto-file://asset/<fileId>` 与 `ditto-thumb://asset/<fileId>` 只用于渲染。
- **云 / 导出**：Folder cloud 使用增量目录快照；Git cloud 将 Files 纳入同步，>5 MB 对象使用 Git LFS；`.ditto` ZIP v2 包含 `files/` manifest、blobs 与 lfs，并逐个 blob 校验 SHA-256。
- **测试**：`npm run test:module -- files` 22 条；`npm run qa:module -- files` 五主题 × 4 surfaces，全量 `qa:themes` 含 Files 四屏。

### FilePicker / 文件选择器

FilePicker 是共享组件（`components/FilePicker.vue`），不依赖 Files 页面 store，只通过 `window.ditto.files` 取数；Notes 的图片 / 视频 / 文件三个入口是第一批消费者。

- **过滤器**：标题搜索 + 类型约束（ALL / IMAGES / VIDEOS / PDF / DOCUMENTS / SHEETS / ARCHIVES / AUDIO / CODE / OTHER）。
- **排序**：标题匹配度 exact 100 / prefix 60 / contains 30，标题权重高于类型；同分按 `uploadedAt` 倒序。
- **列表**：缩略图 + 文件名 + 类型 + 上传日期；无缩略图回退类型图标。
- **ImagePicker**：`mode="image"` 固定 IMAGES、移除类型控件并切换为图片网格；视频入口锁定 VIDEOS。
- **测试**：`tests/files-picker.test.ts` 5 条；Notes QA 含 `file-picker` surface。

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
  notes/                  # Notes Markdown tree + .ditto/notes.json
  files/
    .ditto/files.json     # schema 2
    blobs/<2 hex>/<sha256>
    lfs/<2 hex>/<sha256>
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
- 全量导出现在是 `.ditto` ZIP v2：`bundle.json`（formatVersion 2 元数据）+ `workspace.json` + `modules/` + `notes/`（含空文件夹）+ `files/`（manifest / blobs / lfs）
- 导出时才记录 Workspace 名称；Workspace 文件夹本身不保存名称
- 导入先选择 `.ditto` 文件（ZIP v2 或旧 JSON v1），再选择一个空文件夹；目录名成为新 Workspace 名
- ZIP v2 导入会校验 ZIP 路径 / 数量 / 大小、workspace.json、模块 envelope、Notes 路径 / 图标元数据，以及 Files manifest 与每个 blob / LFS 对象的 SHA-256；旧 JSON v1 继续走原有迁移链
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
- 当前 Cloud Sync 有 **Folder adapter**（OneDrive / Dropbox 等同步文件夹，手动 Push / Pull）与 **Git cloud**（GitHub / Gitee，外部 Git 目录 + 云端覆盖策略）两种；Folder adapter 只对 `LOCAL` Workspace 开放，Git cloud 使用下方 `GIT CLOUD` 模式
- 云同步状态包括 Local Only / Clean / Local Ahead / Cloud Ahead / Conflict；Push / Pull 都有原生确认
- Pull 会先把当前模块 / 笔记与 Files manifest 备份到 Workspace 的 `backups/sync-<timestamp>/`
- 手动修改 JSON 视为非法操作；格式损坏或结构不合法时应用会报错，不承诺自动修复
- 当前阶段尚未实现云厂商 API、后台自动同步与冲突自动合并
- **Folder cloud 增量目录**：云文件夹中的 `ditto-workspace-<id>/` 包含 `snapshot.json` + `workspace.json` + `modules/` + `notes/` + `files/`；push 只复制内容变化的模块 / 笔记和缺失的 Files blob，`snapshot.json` 最后原子写；pull 增量应用并先备份到 `backups/sync-<stamp>/`。旧单文件 `.ditto` 快照仍可读取。

### Git Cloud Sync / 云端 Workspace

Workspace 现在有两种存储模式：`LOCAL` 与 `GIT CLOUD`。模式保存在本机 registry，不是 Workspace 文档的一部分；同一个 Workspace 文件夹始终是工作副本，Git 元数据放在 `<userData>/workspaces/git/<workspace-id-hash>/`，用户目录里不会出现 `.git` 或 `.gitignore`。

| 操作 | 输入 | 结果 |
| --- | --- | --- |
| `PUBLISH TO EMPTY REPO` | 当前本地 Workspace + 空的 GitHub / Gitee 仓库 + HTTPS token 或 SSH key | 基线 commit + push，Workspace 变为 `GIT CLOUD` |
| `ADD CLOUD WORKSPACE` | 已有的云端仓库 + 空的本地文件夹 | checkout 到该文件夹并注册为新的 `GIT CLOUD` Workspace（新设备入口） |
| `RECONNECT REPOSITORY` | 本地 Workspace + 属于它的已有仓库 | 云端数据覆盖本地，先备份；重新绑定 |
| `DISCONNECT` | 当前 `GIT CLOUD` Workspace | 解绑并删除本机 Git 目录；本地文件夹与远端仓库都保留 |

- **认证模型**：URL → Provider（GitHub / Gitee）→ AuthOption → AuthStrategy（HTTPS token / SSH key）→ Engine（credential helper / SSH）。`shared/git-providers.ts` 是唯一的 provider / option 元数据来源；连接表单只显示与 URL transport 匹配且可用的 option。
  - GitHub：HTTPS PAT（推荐 fine-grained，单仓库 Contents RW；classic PAT 是账号级）、SSH deploy key（repository scope，推荐，Ditto 每 Workspace 生成）、SSH account key（account scope，明确警告）。
  - Gitee：HTTPS 私人令牌、SSH account key；Gitee deploy key 只读，标记为不可用于同步。
  - 应用无法验证 PAT 的实际 scope 或 SSH 公钥被加到 deploy key 还是账号；UI 提供最小权限路径和明确说明。`x-access-token` 只适用于 GitHub App installation token，不是 PAT 用户名。
- **Git 引擎**：系统 Git CLI；HTTPS token 通过环境变量交给 credential helper，不出现在命令行；SSH 使用 Git for Windows / Windows OpenSSH，独立 known_hosts、`BatchMode=yes`、`IdentitiesOnly=yes`。
- **SSH key**：Generated Ed25519 私钥用 `safeStorage` 加密存 `<userData>/workspaces/git/keys/`，Git 操作时解密到临时文件（Windows 上用 `icacls` 收紧 ACL，否则 OpenSSH 会拒绝）、GIT_SSH_COMMAND 执行后删除。Imported key 只存路径，不复制；带 passphrase 时必须已在 OpenSSH agent 中。首次 SSH 连接必须确认 SHA256 host-key 指纹，之后 `StrictHostKeyChecking=yes`；host key 变化时阻断。
- **网络代理**：Data & Storage → `NETWORK / PROXY`，机器级保存到 `<userData>/workspaces/git-proxy.json`；支持 HTTP / HTTPS / SOCKS5，不允许代理认证 URL。HTTPS 用 Git `http.proxy` / `https.proxy`；SSH 用 Git for Windows 的 `connect.exe` 作为 `ProxyCommand`；host-key 扫描在代理场景改用一次性 `ssh` 探针 + 临时 known_hosts。
- **同步范围**：`workspace.json` + `modules/*.json` + `notes/**` + `files/**`；排除 `todo-brief.json`、`backups/`、`*.bak`、`*.tmp`、`files/tmp/`。pull 后删除本地 brief，让 Worker 重新生成。
- **Git LFS**：`files/lfs/**` 中 >5 MB 的对象通过 LFS clean filter 写成 pointer；`installLfs` 写 `$GIT_DIR/info/attributes`（`filter=lfs diff=lfs merge=lfs -text`）与 `filter.lfs.*`，push 前 `git lfs push --all origin`，pull / adopt / reconnect 先 `git lfs fetch origin <branch>` 再 reset。没有 LFS 对象时不强制安装；缺少 git-lfs 时返回 `GIT_LFS_MISSING`。
- **自动同步**：只同步当前 Workspace；启动、切换到 cloud Workspace、窗口聚焦、系统 resume、手动 `SYNC NOW`、默认 5 分钟（1–60）间隔；非当前 cloud Workspace 在切过去时同步。
- **同步策略（v1）**：远端无变化 + 本地有改动 → commit + push；远端有变化 + 本地无改动 → 校验后 reset + reload；双方都改 → 云端整份覆盖，本地先备份到 `backups/sync-<stamp>/`，不推送；push 被拒时重新 fetch 并按双方都改处理。远端分支丢失 / 为空时报错，不静默重推。
- **远端校验**：pull 前只接受普通文件形式的 `workspace.json`、`modules/<key>.json`、Notes 文件、`files/.ditto/files.json`、`files/blobs/<2>/<sha256>` 与 `files/lfs/<2>/<sha256>`，拒绝 symlink / submodule / executable / 未知文件 / `todo-brief.json`。Files manifest 必须可 sanitize 且每个记录有对应 blob；LFS pointer 的 `oid sha256` / `size` 必须匹配 manifest，原文件 >5 MB；普通 blob ≤5 MB 且 size 匹配；任何失败都不动本地数据。
- **崩溃恢复**：reset 前写 journal；启动或下一次同步先完成未完成的 pull；远端对象不可用时回退到 `backups/sync-*`。
- **安全**：只接受 GitHub / Gitee 的 HTTPS 与 SSH URL，拒绝 userinfo / HTTP / 自建 host / 非 `git` SSH 用户；HTTPS token 与 generated SSH private key 加密存储，不返回 renderer、不进日志、Workspace、备份或 `.ditto` 导出；同一仓库不能绑定两个 Workspace；disconnect 不删远端 deploy key。
- **当前边界**：不做任务级 JSON merge、云端删除、自建 Git 托管、非当前 Workspace 的后台同步；Gitee 部署公钥只读，SSH push 只能账号 key；代理暂不支持认证；Git 未安装 / token 失效 / SSH key 被移除 / 仓库被重写时停留在可恢复错误状态。
- **验证**：`npm run typecheck`；定向测试 `git-lfs` 6 条、`folder-cloud` 2 条、`workspace-archive` 2 条、`git-sync` 21 条；Notes 36 条、Files 22 条。按本轮要求未重跑全量 `npm test` / `qa:themes`。

### AI 工具层 / AI Console

| Providers / Config | Test Run / Stream |
| --- | --- |
| ![AI console](docs/screenshots/tools-ai.png) | ![AI console run](docs/screenshots/tools-ai-run.png) |

AI 工具层是 Icon Library 之后的第二个工具层能力，入口是 `#/tools/ai` 或 `Ctrl K → AI Console`。它只提供无状态的 provider 调用，不是聊天 Session：

- 内置三套 provider：Ollama（原生 `/api/tags` + `/api/chat`）、DeepSeek（OpenAI-compatible `/v1`）、Custom Relay（任意 OpenAI-compatible 中转站）；每套都能单独修改 Base URL、API Key 与 Model
- Provider 配置保存在 `<userData>/ai/config.json`，属于应用级设置，不进入 Workspace、不随 `.ditto` 导出；当前按需求明文保存 API Key
- 网络请求全部在主进程完成，渲染层只通过 typed preload `window.ditto.ai` 传递消息；Ollama 因此不受 renderer CORS 影响，密钥也不会出现在页面网络请求里
- 调用契约是 `messages: AiMessage[] → AiChatResult`，支持 system / user / assistant、`temperature` / `maxTokens` / JSON mode / Ollama `think` 开关与单次模型覆盖；流式 token、thinking、usage、finishReason 通过带 `requestId` 的事件返回，`abort(requestId)` 可中断
- 模型列表按 provider 拉取；Ollama 会标出 embedding / non-chat 模型并禁止选择，避免把非对话模型发给 `/api/chat`
- 工具页可以 TEST CONNECTION、拉取模型、执行一次流式 TEST RUN 并查看 thinking / usage；它只验证工具层，不保存会话历史
- 当前不包含 Session、上下文压缩、工具调用循环或对话 UI；TODO 今日建议已经作为第一个 Worker 调用方接入，Hot 资讯后续接入时同样不需要知道 provider 细节
- 主进程提供 per-provider 请求队列与最近一次可用状态：Ollama 单并发阻塞，DeepSeek / Custom 有独立并发；AI Console 会显示 `AI STATUS — AVAILABLE / UNAVAILABLE`，WorkerHub 复用同一状态
- Worker 的 AI 调用带 `consumerId`，主进程按 Worker 的每日上限统一扣次数；超额请求在 AI 层直接拒绝并记录为 `QUOTA`

### Worker Hub / Background Services

| Worker Hub | Worker config / log |
| --- | --- |
| ![Worker Hub](docs/screenshots/workers.png) | ![Worker config](docs/screenshots/worker-config.png) |

Worker 是“隐式后台服务”：没有独立模块页面，按配置为主进程或渲染层提供数据。当前第一个 Worker 是 `todo-ai-helper`：

- **双进程分工**：主进程 `WorkerScheduler` 负责可靠时间、eco / realtime 电量模式、每日额度、机械日志与 NoticeBus；渲染层 `WorkerRuntime` 负责读 TODO store、构建 prompt、调用 AI、写 Workspace 输出。主进程不读取 TODO schema，不需要为了 Worker 重构 TODO
- **配置**：`<userData>/workers/workers.json`，应用级；包含 enabled、interval、powerMode、maxCallsPerDay、Provider / Model binding、options。Provider 连接仍只在 AI Console 的 `ai/config.json`
- **调度**：主进程在窗口隐藏 / 最小化时暂停 eco Worker；realtime Worker 在托盘也准时；系统 resume 时补跑；渲染层收到 tick 后自行判断 fingerprint / interval / 额度，主进程只负责唤醒
- **状态与日志**：`<userData>/workers/state.json` 保存每日调用计数、连续失败、下次运行时间；`<userData>/workers/logs.json` 保存最近 500 条 / 30 天机械日志，包含 trigger、状态、AI 调用次数、Provider / Model、耗时、token、HTTP / 错误摘要，**不保存 AI 输出文本**
- **失败策略**：连续失败不会暂停 Worker；主进程把重试间隔按 2 的幂延长，上限 12 小时，并通过 NoticeBus 发全局提醒，右上角 NoticeMessageBox 已接入。用户可随时在 WorkerHub 手动 Run Now 或关闭
- **UI**：`#/workers` 与 Settings 同级，不常驻 HeaderBar，只通过 `Ctrl K` Command Palette 进入（紧随 Settings，不归入 TOOLS）；点击 Worker 打开配置 Modal，包含启用、电量模式、间隔、Provider / Model、每日上限、Run Now 和日志
- **输出**：`todo-ai-helper` 写 `<workspace>/modules/todo-brief.json`（schema 2）；Dashboard 只读 Worker 输出，未就绪时用 TODO store 的机械规则兜底
- Worker 配置是机器级配置，当前不随 `.ditto` Workspace 导出；日志也不进入 Workspace

### 主题切换器

切换器显示 Business、Sci-Fi、Hangar、Retro-Futurism 与 Techwear。Sci-Fi 支持 Quick Toggle 进入反色 Light；Hangar 与 Retro-Futurism 是 Light-only，对应的 DARK 卡片会显示为锁定；Techwear 是 Dark-only，LIGHT 卡片锁定，Quick Toggle 禁用。

| Dark | Light |
| --- | --- |
| ![Switcher dark](docs/screenshots/theme-switcher-two.png) | ![Switcher light](docs/screenshots/theme-switcher-two-light.png) |

| Hangar / Light | Retro-Futurism / Light | Techwear / Dark |
| --- | --- | --- |
| ![Hangar switcher](docs/screenshots/theme-switcher-hangar.png) | ![Retro switcher](docs/screenshots/theme-switcher-retro-futurism.png) | ![Techwear switcher](docs/screenshots/theme-switcher-techwear.png) |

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
npm run qa:themes   # 五主题矩阵：Business / Sci-Fi / Hangar / Retro-Futurism / Techwear 全量截图
npm run qa:notes    # Notes 专用门禁：五主题 × Notes surfaces，使用 notes-only fixture
npm run qa:flows    # 行为回归：Modal / 完成态 / 筛选 / 拖拽 / Project / 图标池 / tag
```

> 开发模式下 Chromium 的 profile 会写到项目根目录的 `.ditto-data/`，方便隔离和清理。

## 测试与截图验证

三层验证都不引入运行时依赖：

- `npm run test`：`tsc -p tsconfig.test.json` 把纯逻辑模块和 `tests/` 编译到 `.test-build/`，再用 Node 自带的 `node:test` 跑。此前全量 303 条；本轮新增 10 条定向测试，未重跑全量，覆盖 Tasks 的 `model`、完成历史、健康度、tag、回收站、窗口状态、热力图、Focus / Kanban、周期任务、Gantt、FLOW、Calendar、迁移链、链接、AI provider、Today Brief、Worker、图标、搜索、批量选择、模块 Merge，以及 Git cloud 的 HTTPS / SSH URL、Provider / AuthOption、token 加密、generated SSH key 生成/加密/`ssh-keygen` 预检、SSH command builder / 错误分类、代理 URL / 存储 / ProxyCommand、pull / push 状态机、远端校验、备份、journal、adopt / reconnect。Notes 另有 36 条，覆盖路径 / 文件名校验、树排序、移动守卫、损坏输入、mtime 冲突、缺失文件、BOM、回收站删除、符号链接、图标 ID、图标元数据迁移、字体 / 字号 / Tab 校验、大纲解析、Notes archive 与 Workspace 导出导入，以及图片 / 视频 / 文件卡片的解析与序列化；Files 有 22 条；Git cloud 另有一条 Notes 同步测试。
- `npm run qa:shots`：fixture 重建 `.qa/runtime/`，启动 `out/`，通过 DevTools 协议截取 Dashboard、Tasks 七种模式、搜索 Modal、批量选择、TASK SETTINGS、Settings Appearance / Data（含 NETWORK / PROXY 与下半区）/ System（含下半区）、HTTPS Modal、SSH Modal、生成 key 界面，以及 Files 四屏。Notes 由 `qa:notes` 独立截图，不在这个 TODO fixture 中运行。
- `npm run qa:themes`：主题门禁，五主题 × 24 surfaces（Dashboard + Tasks 七种模式 + 搜索 + 批量 + TASK SETTINGS + Settings 五屏 + HTTPS / SSH Modal + generated key + NETWORK / PROXY + Files 四屏）；任一主题有 renderer error 即非 0 退出。`--width` / `--height` 非默认尺寸时文件名带 `-<width>x<height>` 后缀。
- `npm run qa:notes`：Notes 专用主题门禁，五主题 × 13 surfaces（WYSIWYG / 大纲 / SOURCE / Settings / Context Menu / 图标池 / 应用后图标 / 折叠树 / 新建笔记 / 冲突 Modal / FilePicker / 多媒体 / 右键菜单）；fixture 只写 `<workspace>/notes/`，不生成 TODO 文档；还会在 SOURCE 模式写入一段临时文本，验证自动保存落盘后 WYSIWYG 重新渲染同一文本，并用外部写入触发 mtime 冲突 Modal；图标流程会从图标池选择图标、保存并校验 `.ditto/notes.json`；Settings 中验证字体 / 字号 / Tab / 大纲左右位置实时生效、`localStorage` 持久化与 RESET；WYSIWYG 还会点击已有公式验证弹层回填、通过工具栏插入行内公式、切换代码块语言并验证 Tab 缩进 / Enter 保留缩进，以及按笔记启停大纲、悬停边缘显示 / 移出隐藏、Wide mode 宽度、大纲左右移动。`npm run qa:notes:shots -- --theme=scifi --mode=light` 可补跑单主题 / 单模式，`--width=1120 --height=720` 用于最小窗口。
- `npm run qa:flows`：同一套 launcher 驱动真实界面做行为回归，覆盖单测够不到的流程——Project Modal / 任务链接 / 回收站 / 批量 / tag / Collection / 搜索 / FLOW 恢复 / TaskGroup / Calendar reminder 等；当前共 100 条检查，失败会存 `devlog/screenshots/qa-flows-failure.png` 并非 0 退出。
- 按模块限定的验证（推荐给单模块会话，避免跑到其他模块）：
  - `npm run test:module -- notes`：只跑 Notes 的 5 个测试文件（36 条）
  - `npm run test:module -- files`：只跑 Files 的 3 个测试文件（22 条）
  - 数据 / 同步定向：`git-lfs` 6 条、`folder-cloud` 2 条、`workspace-archive` 2 条、`git-sync` 21 条；需先 `npm run test:build`，再对 `.test-build/tests/*.test.js` 执行 `node --test`
  - `npm run qa:shots -- --theme=business --module=tasks`：只截该模块的表面；`--module` 支持 `dashboard` / `tasks` / `settings` / `files` 及逗号组合
  - `npm run qa:module -- tasks`：五主题 × 只该模块，替代全量 `qa:themes`
  - `npm run qa:module -- files`：五主题 × Files 四屏
  - `npm run qa:notes`：Notes 使用自己的 fixture 与 `notes` 截图组，避免读写 TODO 或其他模块数据

```bash
npm run qa:shots                      # business / dark
npm run qa:shots:scifi                # scifi / dark
npm run qa:shots -- --theme=scifi --mode=light
npm run qa:shots -- --theme=hangar --mode=light
npm run qa:shots -- --theme=retro-futurism --mode=light
npm run qa:shots -- --theme=retro-futurism --width=1120 --height=720
npm run qa:shots -- --theme=business --module=tasks   # Tasks only
npm run qa:notes                      # Notes / 五主题
npm run qa:module -- files             # Files / 五主题
npm run qa:notes -- --width=1120 --height=720
npm run qa:notes:shots -- --theme=scifi --mode=light  # Notes / 单主题
```

模块范围注册在 `scripts/qa/capture.mjs` 的 `MODULE_GROUPS`（dashboard / tasks / settings / files）；未知模块名会直接报错退出，不会静默跳过。新增模块时把 capture 段包进 `if (include('<module>'))` 并登记到该列表。Notes 是例外：它有自己的 `scripts/qa/notes.mjs` / `notes-matrix.mjs` 与 notes-only fixture，避免为了截图而读取 TODO 数据。全量 `npm test` / `npm run qa:themes` 只在改动共享层（`src/shared/*`、`src/main/tools/*`、`preload`、`stores`）或被明确要求时运行。

多显示器环境下，可以设置 `DITTO_QA_DISPLAY_INDEX=1`（或 `2`）让 QA 窗口落在副屏，并使用 `showInactive` 启动，避免遮挡或抢走主屏焦点；不设置时行为不变。

截图文件名固定为 `<theme>-<mode>-<surface>.png`（Notes 使用 `notes-<theme>-<mode>-<surface>.png`），fixture 的时间全部相对于“今天”生成，所以统计与热力图每天都有数据。截图与报告属于本地产物（顶栏时钟每张都不同，进 git 只会制造噪音），因此 `devlog/screenshots/` 已被忽略，需要时本地重跑即可。

> Chromium 的多进程 IPC 依赖命名管道，在受限沙箱里无法启动；脚本已经带上 `--no-sandbox`，但仍需要在普通用户会话里执行。

## 系统托盘

- 启动后常驻系统托盘，应用可以一直在后台运行
- 关闭窗口（标题栏关闭按钮 / `Alt + F4`）只会隐藏到托盘，不会退出应用
- 左键单击托盘图标恢复并聚焦窗口
- 右键单击托盘图标打开菜单：`Show Ditto` 恢复窗口，`Quit Ditto` 真正退出应用
- 托盘图标资源位于 `build/tray.png`，构建时随主进程产物一起打包

## 窗口状态

- 应用会记录上次的窗口尺寸与是否最大化，保存在 `<userData>/window-state.json`
- 调整大小、最大化 / 取消最大化、关闭到托盘和退出时都会更新记录
- 再次启动时：上次最大化则直接最大化，否则恢复上次尺寸
- 尺寸会按主屏工作区裁剪，并遵守最小尺寸 `1120 × 720`；不记录窗口位置
- 开发模式下该文件位于项目根目录的 `.ditto-data/window-state.json`

## 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl + K` | 打开全局命令面板 |
| `Ctrl + Shift + L` | 在支持双模式的皮肤中切换明暗 |
| `Esc` | 关闭命令面板 / 主题面板 |

> Business 与 Sci-Fi 支持 Dark / Light，Hangar 与 Retro-Futurism 只支持 Light，Techwear 只支持 Dark。其余主题处于 reserved 状态，不参与切换。

## 目录

```text
src/
├─ main/               # 主进程：窗口、IPC、配置、主题背景
│  ├─ tools/           # Workspace / JSON 文档 / Notes 文件存储 / 图标池 / AI provider
│  │  ├─ notes-store.ts # <workspace>/notes 原生 Markdown 文件树（原子写入 / mtime 冲突 / 回收站）
│  │  └─ git-sync/     # Git CLI / manager / auth strategies / SSH tools / key store / host key / proxy / 校验 / 备份 / journal
│  └─ workers/         # Worker 配置、调度、状态、日志、NoticeBus
├─ preload/            # contextBridge 能力门面
├─ renderer/
│  ├─ public/          # 首屏主题注入，避免白闪
│  └─ src/
│     ├─ components/   # 标题栏、切换器、氛围层、命令面板、Git cloud 面板 / 认证 Modal
│     ├─ data/         # 模块展示数据 / telemetry fixtures
│     ├─ features/     # feature store、model、feature view registry
│     │  ├─ notes/     # Notes store / model / repository / editor-fonts / 数据 archive；
│     │  └─ todo/      # Tasks workflow + loop.ts（周期规则）+ health/（完成历史、健康度）+ brief/（AI 今日建议纯逻辑）
│     ├─ router/       # Hash 路由
│     ├─ stores/       # 外观 / UI / workspace / cloudSync / gitSync 状态
│     ├─ styles/       # base.css + settings.css（Settings 可读性字号与配置面板）
│     ├─ themes/       # token、ThemeExperience 页面契约
│     ├─ tools/        # 渲染进程的工具客户端，例如 documents / ai
│     ├─ workers/      # app 级 WorkerRuntime + todo-ai-helper 定义
│     └─ views/
│        ├─ dashboards/ # 各代 Dashboard；Business 是当前默认，含 Hangar / Retro-Futurism
│        ├─ notes/      # Notes 文件树 / WYSIWYG / SOURCE / 设置 Modal
│        ├─ scifi/      # Sci-Fi Library / Settings / Module Shell
│        ├─ settings/   # Settings center：section registry / nav / Appearance / Data / System
│        ├─ todo/       # Business / Sci-Fi TODO 页面（含 LOOP 配置视图；Hangar / Retro-Futurism 复用 Business）
│        └─ workers/    # WorkerHub 配置 Modal
└─ shared/             # 主题、模块领域 registry、文档 / Notes / AI / Worker / Notice / git-sync 契约、git-providers / git-proxy、IPC 常量
```

## 主题契约

- `src/shared/theme.ts` 注册主题 id、模式、generation 与 `available / reserved` 状态。
- 只有 `AVAILABLE_THEMES` 会进入主题切换器、设置页和命令面板。
- `sanitizeSettings` 会把 reserved 主题回退到 Business，不会写入不可用状态。
- `src/renderer/src/themes/experiences.ts` 提供正式的 `ThemeExperience`：
  Dashboard + 可选的 Library / Settings / Module Shell。
- 页面 host 通过 `themePage()` 挂载体验，不再出现主题 if 分支；没有覆盖的页面回落 Business。
- Sci-Fi 的 Dark / Light token 在 `src/renderer/src/themes/scifi.css`，组件只消费语义 token。
- Hangar 的语义 token / 基础 chrome 在 `src/renderer/src/themes/hangar.css`；强调色变量 `--hg-accent`（当前 `#0066ec`）以及 `--hg-accent-hover` / `--hg-accent-soft` 也在这里，改一个值即可整体换色；警戒信号 `--hg-alert`（当前 `#b13c45`）只用于异常语义，不映射 `--danger`。HeaderBar、Tasks 浏览模式、Project rail、详情面板与 Modal 的扩展表面在 `src/renderer/src/themes/hangar-ui.css`；Module Library 与 Settings 共享页面的表面迁移在 `src/renderer/src/themes/hangar-pages.css`；专属 Dashboard 是 `views/dashboards/HangarDashboard.vue`。
- Dashboard 的面板由 `components/HangarPlate.vue` 生成：按真实尺寸计算带圆角钝角切线的 SVG path，填充、1px 描边和软阴影都跟随轮廓；`components/HangarSchematic.vue` 是低对比技术场，只保留圆、矩形框、靶环、尺寸线、点阵、斜线和条形码，不再包含机甲或中央模块堆栈。舞台顶部有一条测量线 + 点阵 + 条形码，三张白色统计卡分别带点阵、斜线和条码。
- Hangar 是 Light-only：`modes: ['light']`，`sanitizeSettings` 会把请求的 Dark 落到 Light；切换器、设置页与状态栏都按单模式显示。
- Retro-Futurism 的 token / 基础 chrome 在 `src/renderer/src/themes/retro-futurism.css`：`--rtf-paper: #e7dfcc`、`--rtf-ink: #111111`、`--rtf-red: #d9341b`，方角、零软阴影、硬偏移弹层阴影；Tasks 的表面扩展在 `retro-futurism-ui.css`，Library / Settings / WorkerHub / AI Console 在 `retro-futurism-pages.css`。专属 Dashboard 是 `views/dashboards/RetroFuturismDashboard.vue`，字体为 Anton + IBM Plex Mono。
- Retro-Futurism 也是 Light-only：`modes: ['light']`，`sanitizeSettings` 会把 Dark 请求落到 Light；它是 generation 4 / 切换器的 `ARCHIVE` 槽位。
- Techwear 是 Dark-only 的 generation 5 / 切换器 `LATEST` 槽位：token / chrome 在 `src/renderer/src/themes/techwear.css`，Tasks 与 Modal 在 `techwear-ui.css`，共享页面在 `techwear-pages.css`；专属 Dashboard 是 `views/dashboards/TechwearDashboard.vue`，大面积异形面板由 `components/TechwearPanel.vue` 动态生成硬切角 SVG Path。默认背景通过共享 wallpaper store 注入 `--tw-wallpaper`；Techwear 全局自定义背景由 Settings 的背景行写入 localStorage（`ditto:techwear:backdrop`），属于本机 UI 偏好，不进入 Workspace。
- 回滚 Hangar：把 `src/shared/theme.ts` 的 `HANGAR_THEME_ENABLED` 改为 `false`（主题立即从 `AVAILABLE_THEMES` 消失，旧选择自动回退 Business），或删除 `hangar` 主题条目、`themes/hangar.css`、`themes/hangar-ui.css`、`themes/hangar-pages.css`、`HangarDashboard.vue`、`HangarPlate.vue`、`HangarSchematic.vue`，以及 `main.ts` / `experiences.ts` / `features/index.ts` 中的对应注册行。
- 回滚 Retro-Futurism：删除 `retro-futurism` 主题条目、`themes/retro-futurism.css`、`themes/retro-futurism-ui.css`、`themes/retro-futurism-pages.css`、`RetroFuturismDashboard.vue`，以及 `main.ts` / `experiences.ts` / `features/index.ts` 中的对应注册行；旧选择经 `sanitizeSettings` 回退 Business。
- 回滚 Techwear：删除 `techwear` 主题条目、`themes/techwear.css`、`themes/techwear-ui.css`、`themes/techwear-pages.css`、`TechwearDashboard.vue`、`TechwearPanel.vue`、`assets/wallpapers/techwear-default.svg`，以及 `main.ts` / `experiences.ts` / `features/index.ts` / QA allow-list 中的对应注册；`ThemeGeneration` 可回退到 `1 | 2 | 3 | 4`。
- 其他五套主题的文件保留，但从 active imports、构建产物和运行时入口中移除。

主题世代和设计取舍记录在 [主题世代记录](docs/THEME-GENERATIONS.md)。每个主题的材质规则、Surface 覆盖矩阵与新增页面的强制检查表见 [主题设计逻辑](docs/THEME-DESIGN.md)。

## 架构与工具层

Stage 1 完成主题页面契约、模块领域/展示数据分离和最小工具层；Stage 2 已完成第一个功能模块 TODO；Stage 3 / 4 之后又加入 Hangar 完整主题作为主题引擎压力测试，并补上完成历史 / Project 健康度；Stage 5 / 6 加入无状态 AI provider 工具层与 Today Brief；之后把 Today Brief 收进 WorkerHub，新增主进程调度 + 渲染层 runtime 的隐式后台服务层；随后加入 generation 4 的 Retro-Futurism 工程图纸主题，本轮再加入 generation 5 的 Techwear 战术玻璃主题与 Notes / Markdown 模块：

```text
Renderer / Theme + Base shell（NoticeMessageBox / Command Palette）
      ↓
Feature Layer（Tasks / TODO + completion history + project health + brief 纯逻辑；Notes / Markdown）
      ↕ 窄接口
Worker Layer（WorkerScheduler 主进程 + WorkerRuntime 渲染层 + WorkerHub UI）
      ↓ 使用窄接口
Tool Layer（WorkspaceManager + JsonDocumentStore + IconLibrary + AI provider + queue）
      ↓
Main process adapters + typed preload IPC
```

健康度数据流：

```text
Task 完成 / reopen
      ↓
todo-health.json（按日 / Project 聚合的完成历史）
      ↓
health/model.ts（六维绝对分 + 权重）
      ↓
EDIT 右栏 PROJECT HEALTH / STATS Health Ranking
```

- 模块领域数据在 `src/shared/modules.ts`：只有 id、名称、描述、tags 和路由。
- 展示数据（icon、指标、demo telemetry）在 `src/renderer/src/data/modules.ts`。
- TODO 的 schema、repository、store 在 `src/renderer/src/features/todo/`；完成历史与健康度计算在 `features/todo/health/`（`model` / `repository` / `store`）；Today Brief 的纯逻辑在 `features/todo/brief/`（snapshot / fingerprint / prompt / model），执行器在 `workers/definitions/todo-ai-helper.ts`，调度与状态在 `src/main/workers/`，Dashboard 呈现是 `views/dashboards/widgets/DashboardTodoBriefWidget.vue`。
- Notes 的纯逻辑、store 与 bridge 在 `src/renderer/src/features/notes/`；主进程文件存储在 `src/main/tools/notes-store.ts`，共享契约在 `src/shared/notes.ts`，页面在 `views/notes/`。Notes 直接读写 `<workspace>/notes/` 的原生 Markdown 文件，不经过 `JsonDocumentStore`，也不写入 `workspace.json` 的 modules 表；图标元数据存于 `notes/.ditto/notes.json`（schema 1）。
- Notes 的编辑器是 Tiptap 3 + `@tiptap/markdown`（WYSIWYG）与 CodeMirror 6（SOURCE）；代码块用 `CodeBlockLowlight` + lowlight，公式用 `Mathematics` + KaTeX，代码块配色在 `views/notes/notes-code.css`，KaTeX CSS 随 Notes chunk 打包。Markdown 文本是唯一持久化形式。文件树、最近文件、展开状态、树宽与模式属于本机 UI 偏好，写入 localStorage；文件本身只属于 Workspace。
- Notes 的文件 / 文件夹图标通过 `NotesTreeIcon` 统一渲染：有自定义 `iconId` 时用图标池 `AppIcon`，否则回落默认 Lucide 文件 / 文件夹图标；设置入口是树右键 `SET ICON` 与 `IconPicker`。
- Today Brief 只读 TODO store 与健康度快照，通过 `window.ditto.ai` 调用模型；配置写入 `<userData>/workers/workers.json`，结果独立写入 `<workspace>/modules/todo-brief.json`，不向 `todos.json` 增加字段，也不执行模型返回的任何写操作。
- WorkerHub 页面是 `views/WorkersView.vue` + `views/workers/WorkerConfigModal.vue`，路由 `#/workers`；主进程 scheduler 只发 tick / 收 report / 管配额和日志，不读取 TODO 数据。
- 模块 feature view 契约在 `src/renderer/src/features/index.ts`，Tasks 为 Business / Sci-Fi 各提供一个页面，Hangar、Retro-Futurism 与 Techwear 复用 Business 页面；Notes 为五个主题复用同一个 Notes 页面（按需异步加载，避免把编辑器依赖打进首屏）。
- Workspace 数据层在 `src/main/tools/workspace-manager.ts`，负责 registry、当前 Workspace、模块目录、备份与全量导入导出。
- 模块 schema 迁移链在 `src/renderer/src/features/data/module-migrations.ts`，TODO 的 v1→v2→v3 迁移在 `features/todo/migration.ts`。
- 文档工具契约在 `src/shared/documents.ts`，主进程实现是受控的 `JsonDocumentStore`：
  - 根目录为当前 Workspace 的 `modules/`，拒绝路径穿越
  - `todos.json` 与独立的 `todo-health.json` 都走同一套原子写入 / 备份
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
  - 图标池有独立页面（`#/tools/icons`，也可从命令面板 `Ctrl K` → `Icon Pool` 打开）管理图标：上传文件、拖拽、粘贴 SVG、改名、删除和预览。工具层不再共用一个页面：AI 使用独立路由 `#/tools/ai`。
- 图标 id 会写进模块数据（例如后续的 tag 模板）；用户图标不随 `.ditto` 工作区导出，缺失时由 `AppIcon` 显示兜底图标。
- AI 工具层属于工具层 provider 能力，与 Workspace 数据无关：
  - 契约在 `src/shared/ai.ts`（provider 配置、消息、选项、结果、流事件、sanitize、URL / endpoint 与模型列表解析），流解析在 `src/shared/ai-stream.ts`；
  - 主进程实现分为 `tools/ai/config-store.ts`（`<userData>/ai/config.json`）、`tools/ai/adapters.ts`（Ollama 原生 / OpenAI-compatible 两套 adapter）与 `tools/ai/service.ts`（provider 选择、超时、AbortController、错误归一）；
  - 渲染层只通过 `window.ditto.ai` 使用；AI Console 页面在 `#/tools/ai`，可编辑三套 provider 的 Base URL / API Key / Model、测试连接、拉取模型并执行一次流式 TEST RUN；
  - 调用是无状态的：调用方传 `AiMessage[]`，得到一次 `AiChatResult`；不保存会话、不做上下文压缩、不自动执行 tool calls。未来对话系统在同一个 provider 之上加 Session，而不是重写 provider；
  - 流式 token / thinking / usage / finishReason 通过带 `requestId` 的 IPC 事件返回，`abort(requestId)` 可中断；主进程超时为模型列表 15 秒、对话 5 分钟。

完整说明见 [架构记录](docs/ARCHITECTURE.md)。

开发日志在 `devlog/`：每个开发会话一个 `YYYYMMDDHHmm.md`（文件名取会话开始时间），会话结束时统一整理该会话的全部改动；不要在会话中为单次改动另建文件。固定格式为 `# 任务列表`（`- [x]` 条目）、`# 总结`、`# 值得注意的点`、`# 后续`；后两节没有内容时可以省略。

## 安全基线

- `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`
- 渲染进程只通过 preload 暴露的 `window.ditto` 访问主进程能力
- 外部链接只能通过 `shell.openExternal` 打开，并限制为 http/https
- Task 链接在写入数据、渲染层点击和主进程 `openExternal` 三处分别校验；`javascript:`、`file:`、`data:` 和带 user-info 的 URL 都会被拒绝
- 主题配置存放在主进程 userData 下，渲染进程通过 IPC 更新
- AI 请求只在主进程发起，渲染层通过 typed `window.ditto.ai` 传递消息；API Key 明文存放在 `<userData>/ai/config.json`，不写入 Workspace、不进入 `.ditto` 导出，也不出现在渲染层网络请求中
- Worker 配置、每日计数和日志都在 `<userData>/workers/`，不进入 Workspace 导出；日志只记录机械数据（触发、状态、调用次数、Provider / Model、耗时、token、HTTP / 错误），不保存 AI 输出
- Techwear 默认背景图走共享 wallpaper store（`<userData>/wallpaper.json`）；Techwear 全局自定义背景在 Settings 中通过文件选择器读取，自动降采样到最长边 1920 并重新编码为 WebP / JPEG 后写入 localStorage 的 `ditto:techwear:backdrop`（输入上限 30 MB，存储前目标小于 3.5 M 字符），不进入 Workspace 或 `.ditto` 导出
- Git cloud 的 HTTPS token 与 generated SSH private key 用 `safeStorage` 加密（`<userData>/workspaces/git.json` / `keys/`）；imported SSH key 只存路径；renderer 拿不到明文；生成的临时私钥在 Windows 上用 `icacls` 收紧 ACL，Git / ssh 使用后删除；Host key 使用独立 known_hosts 并要求首次指纹确认；网络代理是机器级 `git-proxy.json`，不接受带认证的 URL
- 文档工具只接受扁平 key，拒绝路径穿越，并把数据限制在当前 Workspace 的 modules 目录下
- Notes 只接受 `<workspace>/notes` 内的相对路径；拒绝绝对路径、`..`、反斜杠、隐藏项、符号链接与 Windows 保留名；只列 `.md` / `.markdown`，单文件 5MB，写入临时文件后 rename，删除走系统回收站；编辑器链接只允许 http(s)
- 生产构建通过自定义 `ditto://` 安全协议加载资源，避免 `file://` 下 ES Module 与 CORS 限制

## 本阶段边界

- 当前暴露 Business、Sci-Fi、实验性的 Hangar、Retro-Futurism 与 Techwear；其余五套主题处于 reserved，不进入 UI，也不进入 active imports。
- Hangar 与 Retro-Futurism 只提供 Light 模式，复用 Business 工作流但已完整换肤；Hangar 的 Library / Settings 已接入 Hangar 表面系统，Retro-Futurism 的 Library / Settings 与 WorkerHub / AI Console 已接入工程图纸表面系统，Module Shell 仍复用共享页面。
- Techwear 只提供 Dark 模式，复用 Business 工作流；Dashboard、HeaderBar、Tasks、全部 Modal、Library / Settings / Module Shell / WorkerHub / AI Console / Icon Pool 均已换肤，背景图与应用级 wallpaper 偏好不写入 Workspace。
- Stage 1 已完成主题页面契约、模块数据分层和 JSON 文档工具；Stage 2 已完成 Tasks / TODO；Stage 3 已完成 Workspace 数据层、迁移/备份与全量导入导出；Stage 4 完成模块导入导出、Workspace 重定位/移除、备份恢复与 Folder Cloud Sync；Stage 5 完成无状态 AI provider 工具层与 AI Console；Stage 6 完成 TODO 的 AI 今日建议；Stage 7 完成 WorkerHub 后台服务层、Worker 化迁移与基座 NoticeMessageBox；Stage 8 完成 generation 5 的 Techwear 战术玻璃主题与可替换背景图；Stage 9 完成 LOCAL / GIT CLOUD Workspace、Git CLI 同步、云端覆盖 + 本地备份、远端校验与 journal 恢复、Settings 配置中心、Provider / AuthOption / AuthStrategy、GitHub SSH deploy key、本机网络代理与 Windows SSH ACL 处理；Stage 10 完成 Notes / Markdown 第一阶段：原生文件树、WYSIWYG / SOURCE 编辑器、自动保存与冲突处理、Notes 五主题表面与专属 QA 门禁。
- Git cloud 当前支持 GitHub / Gitee 的 HTTPS 与 SSH；不做自建 Git 托管、云端删除、任务级 JSON merge、非当前 Workspace 的后台同步；Gitee 部署公钥只读；代理不支持认证 URL。Folder Cloud Sync 与 Git cloud 互斥，Git cloud 模式会隐藏 Folder 面板。Settings 的 Data 页采用“选中即激活”。
- Tasks 与 Notes 是两个真实功能模块；Reminders、Focus、Files、System 仍是占位外壳。AI 已接入 TODO 今日建议，Hot 资讯仍待接入。
- Tasks 现已支持 Project 外层分组、Project Collection、tag 模板、任务 tag、tag 多选筛选、任务回收站、任务外部链接、任务依赖、里程碑、日期型 `markCalendar` 任务、周期任务、FLOW 流程图视图（重启恢复 Project 与视口）、跨 Project 全局搜索、批量选择 / 批量属性修改 / 整批删除、Details 中的 TaskGroup 移动与 AI 今日建议；任务数据存于 `todos.json` schema 25，今日建议输出独立存于 `todo-brief.json`。
- Notes 当前是第一阶段：原生 `notes/` 文件夹、文件树、WYSIWYG / SOURCE、Visual Studio 经典代码高亮、KaTeX 行内 / 块级公式、文件 / 文件夹自定义图标、任意系统字体 / 代码字体 / Markdown 字号 / 代码 Tab 设置、Wide mode、浮动大纲、在系统文件管理器中显示文件、自动保存、mtime 冲突、回收站删除与五主题表面已可用。Notes 已随 Workspace `.ditto` 导出导入、文件夹云同步与 Git cloud 同步；还没有 Mermaid、本地链接、图片附件；这些留到后续轮次。WYSIWYG 与 Typora 的完全一致是长期目标，当前只承诺基础 Markdown 的可用编辑体验。
- WorkerHub 与 Settings 同级：主进程调度器负责唤醒、功耗、日限、日志和 NoticeBus；渲染层 WorkerRuntime 负责执行。Worker 配置和日志是机器级文件，不随 Workspace 导出；第一个 Worker 是 `todo-ai-helper`。
- Sci-Fi 是参考图的整合还原，不是 1:1 复刻某一张图。
- Hangar 是「白色装甲 + 近黑结构 + 85% 灰块 + 粗斜线阵列 + 软灰阴影 + 单一蓝色强调」的原创整合，结构色为 `#ffffff / #1a1a21`，灰面为 `#d9d9d9`，强调色为 `#0066ec`；Dashboard 的图示是没有主体的技术场（靶环、尺寸线、点阵、斜线、条码），不含具象机甲、中央模块堆栈或具体作品标识；字体使用已安装的 Chakra Petch 而非参考图中的棱角字型。
- Retro-Futurism 是「做旧纸底 + 超大 Anton 标题 + 黑色结构条 + 单一信号红」的原创整合，`#e7dfcc / #111111 / #d9341b` 三色封顶；Dashboard 用工程蓝图、坐标、刻度尺、点阵与重复词带构成，不含参考图中的 CRT 设备插画；Library / Settings / Tasks 统一使用方角、1px 墨线与 mono 参数标签。
- Techwear 是「可替换战术背景 + 暗色装甲板 + 磨砂玻璃」的原创整合，`#050505 / #0a0a0a / #f5f5f2` 构成主体；`--accent` 已中性化，`#ccff00` 只通过显式 `--tw-neon` 出现在主按钮和极少数激活指示线上，局部 `#ff7455` 只做异常信号。Dashboard 大卡由 `TechwearPanel` 生成手写硬切角 SVG Path；全站结构面板使用 `corner-shape: bevel` 非对称切角。自定义背景在面板外保持原图，不复制参考图中的角色或品牌标识。
- Dashboard 使用 `HangarPlate` 的 6px 圆角钝角 / 120° 边中凹陷或突出 path 与软阴影；HeaderBar 和完整 Tasks 工作流已迁移到同一套白色 6px 板 + 黑色标题条 + 软阴影表面系统。Hangar、Retro-Futurism 与 Techwear 的 Settings / Module Library 由各自的 `-pages.css` 覆盖共享页面，不复制页面组件。
- 没有动态加载第三方模块，也没有任意文件系统写入能力；AI 工具层只允许主进程向用户配置的 http(s) provider 发起请求，不执行模型返回的代码或工具调用；Worker 只执行静态注册定义的只读业务逻辑
- 已接入 electron-builder Windows NSIS 分发；`build.bat` 与 `npm run dist:win` 都会生成安装包；当前构建未做代码签名。

## Windows Distribution

- 构建命令：在项目根目录运行 `build.bat`（等价于 `npm run dist:win`）
- `build.bat` 依次执行 `typecheck` → `electron-vite build` → `electron-builder --win nsis --x64`
- 输出：`release/Ditto-0.1.0-Setup.exe`
- 目标：Windows x64、per-user NSIS 安装包
- 安装包未签名，Windows SmartScreen 可能提示未知发布者
- `release/win-unpacked/Ditto.exe` 作为 packaged app 使用 `ditto://app/` 协议加载
- 卸载时保留 `%APPDATA%/Ditto` 数据
- Workspace 文件夹本身不会被安装器管理；删除文件夹由用户自行操作
- 安装包 SHA-256 见 `release/Ditto-0.1.0-Setup.exe.sha256`

## License

MIT
