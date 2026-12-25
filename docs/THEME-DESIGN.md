# 主题设计逻辑 / Theme Design Logic

> 这份文档是 UI 改动的强制检查表，不是可选的背景资料。
> 任何新增页面、面板、卡片、表单、弹层或列表行，都必须在这里找到对应主题的处理方式。

## 先看哪里

1. `docs/desktop/theme-system.md` — `Theme` / `ThemeExperience` 契约与页面归属。
2. 本文件 — 每个主题的材质、边界、排版与覆盖位置。
3. `src/renderer/src/themes/README.md` — token 清单与主题注册步骤。

## 分层：先 token，再覆盖

```
shared/theme.ts                 主题 id / 模式 / generation / available
themes/<theme>.css              语义 token、基础 chrome（HeaderBar / StatusBar / 共享页）
themes/<theme>-ui.css           Tasks 工作流、Modal、新视图的材质覆盖（Hangar / Retro-Futurism）
views/**                        只消费语义 token；不写死主题色
themes/<theme>-pages.css        Library / Settings 表面迁移（Hangar / Retro-Futurism）
```

**只有 Business 与 Sci-Fi 的默认表面由组件 scoped 样式 + 语义 token 直接承担。**
Hangar、Retro-Futurism、Techwear 与 Studio 不是“换色”，而是另一套材质系统：新视图即使颜色能靠 token 看，
圆角、边框、阴影、标题条、控件高度与选中态通常仍然不对，必须显式检查。
Studio 以 `studio.css` 定义 token，以 `themes/ui/studio.css` 承担原语，以 `studio-ui.css` /
`studio-pages.css` 承担工作流与共享页面；它不改变数据或页面结构。

## UI 原语层（Files 试点）

- `src/renderer/src/ui/` 是共享语义原语：`UiPanel` / `UiPanelHead` / `UiButton` /
  `UiSearchField` / `UiSegmented` / `UiNavRow` / `UiCard` / `UiModal` / `UiInput` /
  `UiSelect`。原语负责材质与交互，模块只保留布局和领域组合。
- `src/renderer/src/styles/ui.css` 是主题无关的基础材质；
  `src/renderer/src/themes/ui/<theme>.css` 只覆盖 `ui-*` 类。主题 token 可以携带
  材质值（例如 SciFi 的 `--ui-label-tracking`）。
- **新 surface 默认组合原语**。主题 CSS 不再为“由原语组成的面板 / 按钮 / Modal /
  Select / 行 / 卡片”写模块专用规则；需要结构性差异时，走主题专属大组件
  （Dashboard、FLOW、Notes Canvas、Gantt / Calendar 等），而不是把原语改造成统一外观。
- Files 页面与 prompt / confirm / trash Modal 已迁移；FilePicker 与 Media Viewer
  仍使用旧的 Files 覆盖，下一轮再迁移。迁移验收以多主题截图像素对照为准（顶部时钟除外）。
- 回退是纯源码操作：没有 Workspace / schema 变更；还原 `files.css`、三个
  `*-ui.css` 的 Files 段和 `main.ts` 的导入即可。

## 八个主题的设计逻辑

### Business（默认）

- 编辑式卡片、低对比中性表面、细边框、2px 小圆角。
- 强调色用于状态与主操作；列表与面板可带轻微背景层级。
- 新视图先在这里成立：语义 token 正确、信息层级清楚、1440 / 1120 都能用。
- 共享页面（Library / Settings / Module Shell）默认即为 Business。

### Sci-Fi（参考 HUD）

- 黑白灰 + `#ad1723` 单支红色信号；Light 是同一骨架的反色。
- 方角、细线、点阵、切角与 HUD 微缩标注；不使用圆角投影。
- 红色只用于选中、关键标签、异常与少量强调；大面积保持黑白。
- Light / Dark 两套都要看；不要把白色或黑色写死。
- 新视图要检查：方角是否被 `border-radius` 破坏、红色是否过量、Light 下文字是否丢失对比。

### Hangar（白色装甲 / 黑色结构）

- 结构色：`#ffffff` 纸面 + `#1a1a21` 墨线；灰面 `--hg-gray-85: #d9d9d9`。
- 通用强调色：`--hg-accent: #0066ec`（含 hover / soft / soft-strong）；强调只做状态，不做大面积底色。
- 警戒色：`--hg-alert: #b13c45`（含 hover / soft / soft-strong / ink）。只用于异常语义的局部标记，当前仅 KANBAN 的 `OVERDUE` 列：只把标题条改为警戒红，列体保持与其它列一致的白色，其余五列仍是黑标题条。它**不映射到 `--danger`**，也不用于删除、高优先级、选中态等通用语义；蓝色仍是唯一通用强调色，红色不是第二套主题色。
- 材质规则（2026-10-31 起明确为“无装饰边框 + 软阴影”）：
  - 面板：白纸面 + **6px** 圆角 + `--hg-shadow-panel` 软阴影，**不画 1px 外框**；面板之间的层级靠阴影和留白，不靠 outline。
  - 标题条：黑底 `--hg-ink` + 白字；Modal / 面板头部优先用这个结构。
  - 控件（筛选、分段、按钮、日期）：白底或透明 + 6px 以内圆角 + `--hg-shadow-control`，不画外框；focus 用蓝色 `box-shadow: 0 0 0 3px var(--hg-accent-soft-strong)`。
  - 选中态：浅蓝 `--hg-accent-soft` 底 + 3px 左侧蓝线 + 深色文字；不要黑底反白。
  - 卡片 / 列表行：6px 圆角 + `--hg-shadow-control`；hover 提升到 panel shadow。列表行之间、Gantt 网格、表格列可以保留结构分隔线，它们不是“面板边框”。
  - 空状态 / 说明：白底或 `--hg-soft-2`；需要轮廓时用软阴影/浅底色，不用 dashed 或 1px outline。
  - 例外：Dashboard 的 `HangarPlate` 是装甲板轮廓，1px 描边是它的结构语言；Tasks / Gantt / LOOP 等普通面板不画外框。
- 常见错误：
  - 只用 token 后仍是 1px 黑框、0 圆角、无阴影 —— 这是 Business 的骨架，不是 Hangar。
  - 给新面板/新控件加 1px `--hg-hair` 外框；Hangar 的面板与控件应以“白底 + 软阴影”成形。只有结构分隔线、头像/复选框、标签 chip 这类小语义元素可以保留线。
  - 用 `--success` / `--danger` 表达绿 / 红：Hangar 把这两个 token 映射成墨色，健康箭头之类必须改用 `--health-high` / `--health-low`。
  - 把 `--hg-alert` 当第二强调色铺开：它只承担警戒 / 异常信号，新增用法前先确认语义确实是“需要被注意的异常”。
  - 把蓝色用于大面积背景，或把黑色结构条误当普通边框。
  - 面向菜单的容器被 `overflow: hidden` 裁掉锚定弹层。
- 覆盖位置：`themes/hangar.css`（token / chrome）、`themes/hangar-ui.css`（Tasks 与共享组件）、`themes/hangar-pages.css`（Library / Settings）。
- 2026-10-31 全表面扫描：Task / Project / Tag / Collection / Trash Modal、Command Palette、Theme / Workspace popover、Settings、WorkerHub、Worker config、AI Console、Notice 已统一到“白纸面 / 黑标题条 / 6px / 软阴影 / 蓝色选中态”；表单 input / select / textarea 与次级按钮不再画 1px 外框，focus 使用 3px 蓝色软环。滚动条也改为浅色细条。
- FLOW 节点是独立的 HangarPath 表面：左上 / 右下大斜切，右上 / 左下 6px 普通圆角；左侧入口是内凹钝角斜切，右侧出口是外凸钝角走线，转折处以 6px 圆角过渡。节点高 150（比 token 节点扁 25%），不显示描述、底部 IN/OUT 与 footer；入口 / 出口宽度 38、深度 9。里程碑节点用 ink 底反白，普通节点用 paper 底；连接点保留黑 / 蓝小圆点。不要在节点上再加 1px 外框或普通圆角卡片。
- Hangar 选中态不能使用边框：选中时只改变 Path 填充（淡蓝 / 里程碑蓝黑混合）并显示 `SELECTED` 标签；不要用 outline / stroke / box-shadow ring 模拟选中。
- Hangar 节点表面加入与 Dashboard 同源的轻机能装饰：普通节点用低透明度点阵、灰色斜切线和角部几何线；里程碑节点只在顶部标题区加**粗白色警戒斜线**（约 6px 白条 / 8px 间隙），不铺满整块黑面。装饰层 `pointer-events: none`，位于内容下方、端口下方，不参与拖拽 / 连线命中。
- FLOW Canvas 不出现原生滚动条，平移由 `translate3d` 完成；浮动面板的 LINE 分段控件与 SNAP / HIDE 开关使用白纸面 + 黑色标题条 + 蓝色选中底，开关的 ON 态不再额外画线框。

### Retro-Futurism（工程图纸 / 印刷系统）

- 三色封顶：纸面 `#e7dfcc`（`--rtf-paper`）、墨色 `#111111`（`--rtf-ink`）、信号红 `#d9341b`（`--rtf-red`）。不引入第四种灰，不使用渐变、柔光或大面积红色底。
- 材质：**方角 + 1px 墨线 + 硬偏移阴影**；`--radius-card` / `--radius-control` / `--radius-chip` 都是 0，普通面板没有阴影，只有弹层使用 `6px 6px 0` 硬阴影。
- 字体：Anton 承担超大标题（`--font-display`），Space Grotesk 承担正文，IBM Plex Mono 承担坐标 / SVC 编号 / 日期 / 字段名 / 状态。中文标题回落到系统 CJK 字体，因为 Anton 不含中文字形。
- 结构条：Dashboard statement band、Tasks Project rail、面板标题、Modal / Search / Task Settings 头部使用纯黑底 + 纸色文字；其余内容区是纸色 + 墨线。
- 红色只做信号：选中行左侧 3px 线、主操作、焦点环、超期数字、里程碑、热力图高等级、CTA；不要用红色铺满整块面板。
- 选中态：ink 底 + 纸色文字 + 红色左侧线；KANBAN `OVERDUE` 列用红色标题条，列体保持纸色。
- Tag 不跟随数据颜色：统一压成 `[TAG]` mono 文字，避免出现第五种颜色。
- 覆盖位置：`themes/retro-futurism.css`（token / chrome）、`themes/retro-futurism-ui.css`（Tasks / Modal / FLOW）、`themes/retro-futurism-pages.css`（Library / Settings / WorkerHub / AI Console）。
- Dashboard 的视觉是“制图场 + 印刷排版”，不是复古设备插画：十字定位符、坐标、刻度尺、点阵、雷达环、斜线填充、`[ 01 ]` 选框与重复词带；不要加入具象 CRT / 键盘 / 机箱图片。

### Techwear（暗色装甲板 / 磨砂玻璃）

- 结构色：纯黑场 `#050505`、战术条 `#070a0a`、文字 `#eff6ee`；玻璃底为纯
  `rgba(15,15,15,.52)` + `blur(18px)`，不使用面板渐变。`#ff7455` 只做局部异常 / 超期警示。
- **绿色预算**：`#CCFF00` 只允许用于实心主按钮、少量标题 / 关键状态文字、激活指示线、警戒 /
  告警 / 危险语义，以及明确指定的语义点：EDIT / STATS 完成热力图、Kanban 高优先级标记、
  Calendar 选中日期数字、WorkerHub Worker 标题、FLOW 里程碑节点顶部粗边线。**禁止**用于
  面板填充、普通边框、走线、背景图、背景渐变、普通进度条、普通图标或大面积文字。
- **装甲板轮廓**：Dashboard 面板由 `TechwearPanel.vue` 生成手写 SVG Path：
  - 左上 / 右下大切角，右上 / 左下 `3px` 微圆角；
  - 顶部低而宽的梯形凸出、右侧沿垂直边的长而薄梯形凸出、底部浅梯形凹槽；
  - 1px 半透明白色外框；所有面板轮廓必须走 SVG Path，不允许用大 `border-radius` 或
    简单 `clip-path` 多边形。
  - `detail="signature"` 用于 hero；`detail="plain"` 仅用于 Module Bay dock。Dashboard 右栏的
    Operator Log / Project Index 不使用 `TechwearPanel`，而是裸文本列：无玻璃、无边框、无阴影。
- **阴影**：用独立 SVG 粗描边 + `feDropShadow` 投影；不要把实心黑色路径铺在玻璃后面，
  否则会遮住 `backdrop-filter` 可采样的背景，玻璃会变成一块死黑。
- **背景**：Dashboard 默认用灰度化背景图 + 黑色遮罩 + 中性网格，禁止绿色背景晕影；Dashboard
  隐藏绿色 ThemeAtmosphere，其他页面在迁移前仍保留旧外观。自定义背景入口固定在 Settings →
  Appearance → `TECHWEAR BACKDROP`：文件读取后自动降采样到最长边 1920 并重新编码为
  WebP / JPEG，再写入 localStorage `ditto:techwear:backdrop`（输入上限 30 MB，存储目标
  小于 3.5 M 字符），不写入 Workspace；Dashboard 用 `--tw-custom-backdrop` 按原图满透明度
  应用，**不加黑色遮罩、不加网格**，只有面板自身玻璃与阴影覆盖；`RESET` 清除该 key。
- 标题条 / 结构条：近黑底 + 浅色文字 + 1px 白色 hairline；标签 / kicker / 坐标 / 状态使用
  IBM Plex Mono；标题用 Chakra Petch。控制件用 2px 微圆角，面板形态由 SVG Path 负责。
- 选中态：不要把荧光绿铺成选中底色；使用 1px 白线 / 浅灰底 / 左侧细线。主操作可以是
  荧光绿实底 + 深色文字，但一屏只保留一个主绿色。
- **Dashboard 版式**：hero 收敛为左上小卡片（1440 为 `660×200`，1120 为 `100% × 200`），
  仅保留 kicker、强制单行标题、单行说明、内联统计和两个操作；数字与按钮共用同一行。
  卡片之外的左栏留给背景图。右栏取消面板，用纯白文本 + 细分隔线表达 Operator Log /
  Project Index，背景图直接透出。不要把右栏重新做回玻璃卡片，也不要把 hero 拉回整栏高度。
- **当前范围**：Dashboard、Header / Footer、Settings、Module Library、Workspace Data、
  Cloud Sync、Module Shell、WorkerHub、AI Console、Icon Pool 与 TODO 全部模式 / Modal 已统一。
  `--accent` 为中性灰，绿色只在显式 `--tw-neon` 的主按钮、焦点与激活线上出现。
- 常见错误：把绿色混进黑色背景形成黄绿泥；给面板 / 走线 / 进度条上绿色；用大圆角矩形
  替代 SVG 轮廓；把 `backdrop-filter` 与实心阴影 / `filter` 放在同一层；在浅色玻璃上沿用
  白色文字而不做对比调整。

### Studio（圆角扁平商务）

- 双模式，ground 只有近黑 `#08090c` 与纯白 `#ffffff`；浅色不是米白 / 暖纸，深色不是蓝黑渐变。
- 恰好三种主题色，挂在局部变量层：
  - `--st-primary`：交互蓝，映射 `--accent` / `--accent-fill` / `--accent-focus`；
  - `--st-accent`：珊瑚红，映射 `--danger` / `--health-low`，用于超期、删除与需要被注意的信号；
  - `--st-secondary`：薄荷绿，映射 `--success` / `--health-high`，用于完成、健康与第二数据序列。
- 材质：三级圆角 —— 卡片 12px、控件 6px、内部小按钮 / 标签 2px；平面底色、1px 柔和分隔线、没有背景网格、没有大面积渐变和重投影。`--warm` 映射到 secondary，但页面底色不允许任何暖色偏移。
- 文本色：Studio chrome 保持原有蓝白文本；只有 Studio Dark 的 Notes 内容使用无 hue 的中性快照：`--notes-theme-text #f5f5f5`（标题）、`--notes-theme-text-soft #dddddd`（正文）、`--notes-theme-text-muted #b3b3b3`、`--notes-theme-text-faint #8c8c8c`。这些快照仍经过 Notes TEXT BRIGHTNESS，默认 100% 下正文约 70%、标题约 80%；Light 不变。
- 选中态：柔和的 primary 底色 / primary 边框，不使用 Business 的 inset 左边线，也不使用 Hangar 的蓝黑反白；危险语义只使用 accent。
- Dashboard：`StudioDashboard.vue` 使用 Business 式紧凑 view bar + 12 列网格。Tasks 只保留一个 4×2 tile（open / overdue / completion + 到期排序的 6 条任务）；右侧 8×2 区域上半是左右两个独立 Notes panel：左侧是 Markdown workspace 主入口，右侧是最近编辑的 5 个 `.md` / `.canvas` 文档；下半是 3×2 的 Module Matrix（Tasks / Files / AI Console / Icon Pool / Worker Hub / Module Library）。下一行是 Settings / Files / AI / Workers 四个模块说明卡；底部为 Library 条。1120×720 下两个 Notes panel 与 Module Matrix 都保留双栏 / 3×2 结构，只压缩次要文案。
- 覆盖位置：`themes/studio.css`（token / chrome / body）、`themes/ui/studio.css`（UI 原语）、`themes/studio-ui.css`（Tasks / Notes / Files）、`themes/studio-pages.css`（Module Library / Settings）。
- 自定义色：Settings → Appearance → `STUDIO PALETTE` 按当前 Dark / Light 模式分别保存 primary / accent / secondary；`stores/studio-colors.ts` 负责 localStorage、运行时变量覆盖与柔色 / hover / focus / 文字色派生，Reset 只清除当前模式。未自定义时仍使用 `studio.css` 内置明暗色。改色 / 持久化 / reset smoke 用 `npm run qa:studio:palette`。
- 单主题门禁：`npm run qa:studio`（明暗 × 1440 全表面；Dashboard / Tasks × 1120；Notes 明暗）；单测：`npm run test:studio`。不要为了 Studio 跑 `qa:themes` 的全量矩阵。
- 常见错误：
  - 所有表面都套 12px，或所有按钮都套 6px；Studio 的识别度来自 12px 卡片 / 6px 控件 / 2px 小按钮的层级，而不是单一圆角。
  - 把 accent 当主按钮底色铺开；主操作必须是 primary，accent 只承担异常 / 危险 / 强调数据。
  - 浅色主题用米白、暖灰或带黄的环境光；Studio Light 必须从纯白开始。
  - 给卡片加大面积渐变 / 彩色阴影；Studio 是扁平材质，靠留白、圆角和 1px 分隔线分层。
  - 在 Notes / Canvas 里给代码块或媒体舞台套主题色；代码块仍使用独立的 Light VS 经典 / Dark RefinedVS 配色（背景随主题），媒体舞台保持黑底。

### Echo（深空遥测 / 印刷）

- 单色信号：void `#060607` / print `#e9e4db` / signal `#ba466b`，dark-only。界面只允许「黑场 + 米白印刷字 + 一支灰洋红」；不引入绿色，成功语义映射为 `--text-soft`，危险 / 超期用同色系的 `#cf6083`。
- 材质：方角（所有 radius token 为 0）+ 1px hairline + 近黑面板（`surface` / `surface-raised` / `surface-sunken` 三层）；不使用软阴影、渐变底色、玻璃或大圆角。面板层级靠 hairline、留白和背景亮度，不靠投影。
- 字体：Anton 承担页面标题 / 数字 / 弹层标题，Space Grotesk 承担正文，IBM Plex Mono 承担坐标、状态、表格与 7–9px 微标签；CJK 回落到系统字体。
- 信号：`--accent` / `--accent-fill` = `#ba466b`；`--accent-focus` = `#cf6083`（focus、选中文字、小号状态字提亮一档）；`--on-accent` 为近黑 `#120208`。大面积洋红只用于主操作、危险确认、警戒条和选中底；正文与长列表保持米白。
- 选中态：`--accent` 8–10% 底 + 2px inset 左线（`ui-nav-row` / 项目卡 / 任务行 / Notes 树行 / Files rail / 文件卡），不做整行反色。表格行 hover 用 5% 洋红 tint。
- Dashboard：`EchoDashboard.vue` 是专属体验。hero 用 Anton `BEYOND / HUMAN`、coordinate / signal / orbit 三块遥测卡和真实 OPEN / OVERDUE / DONE / COMPLETE 数字；下方 TASK FOCUS、SYSTEM MODULES、ARCHIVE 三块面板，底部 hazard + barcode。1440×920 单屏；1120×720 收掉 orbit、ARCHIVE 与 footer，保留 hero + focus + modules。
- 背景：`echo.css` 的 body 网格（88px）+ 2px scanline + 顶部洋红暗角；装饰只存在于背景和 Dashboard，不铺到正文 / 每张卡片。
- 覆盖位置：`themes/echo.css`（token / chrome / 背景）、`themes/ui/echo.css`（原语）、`echo-ui.css`（Tasks / Notes / Files / AI chat）、`echo-pages.css`（Library / Settings / WorkerHub / AI Console / Icon Pool）。
- 单主题验证：`npm run qa:echo`（dark-only：main 1440×920 全表面、1120×720 Dashboard + Tasks、Notes 1440×920）。不要为了 Echo 跑其他主题的门禁。
- 常见错误：
  - 把洋红铺满整块面板 / 正文 / 进度条：Echo 的洋红是信号，不是第二套底色。
  - 给面板 / 控件加回大圆角、软阴影或玻璃：Echo 的结构语言是方角、hairline 和黑场。
  - 在正文 / 每张卡片上铺 scanline / 噪点：纹理只属于背景与 Dashboard。
  - 用绿色表达成功 / 健康：Echo 没有绿色，完成与健康都用米白层级。
  - 让小号洋红文字落在 4.0:1 以下：`#ba466b` 只用于填充 / 大字号；小号状态字优先 `#cf6083`。

### Paper（纸面 / 工程制图，Light + Dark）

- Light / Dark，generation 8。`modes: ['light', 'dark']`；两个模式都可切换，状态栏显示 `PAPER.LIGHT` / `PAPER.DARK`。
- Light：三档纸色 + 石墨 ink + 氧化红信号：`#f1f0ea` / `#f7f6f1` / `#e7e5dc`、`#1c1d19`、`#a4492f`。Dark：暖炭纸面 `#161614` / 面板 `#1d1d1a` / raised `#24241f` / 对比亮纸 `#ece9e0` / 提亮信号 `#c76a4c`。ink 是唯一通用强调色；红色只用于危险 / 超期。
- **无组件边框**：面板、按钮、输入、菜单、Modal 只靠纸色明度差 + 软阴影；6px 面板 / 3px 控件 / 2px chip。`--line` 接近不可见，`--line-strong` 只留给滚动条等结构。
- 工程制图感：单规格 24px 网格（3.2% ink）；Notes WYSIWYG 与 AI chat messages 内部用同规格 24px、2.4% ink 的淡网格；Dashboard 的 SVG 圆心 / 尺寸线 / barcode / mono 标注只做装饰，不变成组件边线。
- 字体：Space Grotesk + IBM Plex Mono。
- 覆盖位置：`themes/paper.css`（tokens / body / chrome）、`themes/ui/paper.css`（共享原语）、`paper-ui.css`（Tasks / Notes / Files / AI chat）、`paper-pages.css`（Library / Settings / WorkerHub / AI Console / Icon Pool）、`views/dashboards/PaperDashboard.vue`。Tasks / Notes / Files / Settings 使用 shared pages + Paper tokens；实机与截图 QA 未跑，不能把当前状态当作最终验收。
- 验证：Paper 尚未进入 `qa:themes` 的 allow-list；当前用 `npm run typecheck` / `npm run build`，Dashboard 实机看 1440×920 / 1120×720。

## 新页面 / 新视图检查表（强制）

1. **先定 surface**：它是内容面板、控件、行、卡片、弹层还是装饰？分别对应不同的材质规则。
2. **Business 先成立**：只使用 `--bg` / `--surface*` / `--line*` / `--text*` / `--accent*` / `--radius*` / `--font*`；不写死颜色。
3. **Sci-Fi**：检查方角、红色信号、Light / Dark 反色是否都成立。
4. **Hangar**：在 `hangar-ui.css` 中为新 class 补白板 / 黑头条 / 6px / hairline / 软阴影 / 蓝色选中态。不要假设 token 会自动完成材质。
5. **Retro-Futurism**：在 `retro-futurism-ui.css` / `retro-futurism-pages.css` 中补方角 / 1px 墨线 / 黑结构条 / mono 标签 / 红色信号。不要继承 Business 的圆角、细边框或软阴影。
6. **Techwear**：Dashboard 大卡复用 `TechwearPanel.vue` 的硬切角 SVG Path；共享页面的结构面板用 `corner-shape: bevel` + 非对称切角（TL/BR 大、TR/BL 2px），卡片 / 统计 / 主题槽 12px 级切角。`--accent` 必须保持中性灰，绿色只能通过显式 `--tw-neon` 出现在主按钮 / 焦点 / 激活线；禁止普通数据、进度、勾选、链接、背景和面板填充上绿。默认背景交给 `--tw-wallpaper`，自定义背景通过 Settings 的背景行写入 localStorage；自定义图在面板外保持原图。
7. **Studio**：先确认底色是中性的近黑 / 纯白，再检查 12px 卡片 / 6px 控件 / 2px 小按钮圆角、扁平表面和无背景网格；三色只允许 primary / accent / secondary。原语在 `themes/ui/studio.css`，工作流在 `studio-ui.css`，Library / Settings 在 `studio-pages.css`。单主题验证用 `npm run qa:studio`。
8. **Echo**：先确认底色是黑场而不是蓝黑，再检查方角 / hairline / 无软阴影、`#ba466b` 只做信号、`#cf6083` 只做小号文字与 focus；原语在 `themes/ui/echo.css`，工作流在 `echo-ui.css`，Library / Settings 在 `echo-pages.css`。单主题验证用 `npm run qa:echo`。
9. **状态全覆盖**：默认、hover、active / selected、focus-visible、disabled、empty、error、loading、长文本、窄容器。
10. **两种窗口**：1440×920 与 1120×720。新增视图还要看内部滚动 / footer 是否被裁切。
11. **七主题截图**：`npm run qa:themes`（Notes 用 `npm run qa:notes`），并人工看 `devlog/screenshots/`；Studio 用单主题 `npm run qa:studio`，Echo 用单主题 `npm run qa:echo`，再看一次 1120 的最小窗口。
12. **文档**：如果新增了 surface，更新本文的覆盖矩阵；如果修复了主题缺口，也在开发日志记录。

`qa:themes` 会依次跑 Business / Sci-Fi / Hangar / Retro-Futurism / Techwear / Studio / Echo 的 Dashboard、Tasks 七种浏览模式（VERSION / REPORT 尚未接入自动截图）+ Project Repository Modal + FLOW 属性面板 + Task Settings + Global Search + Batch + Project / New Task / Collection / Tag Template / Trash / Dependency Modal、Files 五屏（library / details / media viewer / search / trash）、Settings center 的 Appearance / Commands / Configure / Data & Storage（含下半区）/ System & About（含下半区）页面、NETWORK / PROXY 展开、HTTPS / SSH 认证 Modal 与生成 SSH key 界面，并在渲染层出现 console error 时非 0 退出。每个主题当前 37 个 surface。Notes 不在这个 TODO fixture 中：它由 `npm run qa:notes` 使用只含 `notes/` 与最小 Files 资产的专用 fixture，跑七主题 × 27 surfaces（含 WYSIWYG / 悬停大纲 / 图标池 / 应用后图标 / SOURCE / Settings / Context Menu / 折叠树 / 新建笔记 / 冲突 Modal / FilePicker / 多媒体 / Media Viewer 图片与视频 / 多媒体右键菜单 / 空笔记光标 / 表格编辑 / `/` 插入菜单 / 全局搜索 / Canvas 六态）。Studio 的单独验收用 `npm run qa:studio`，Echo 的单独验收用 `npm run qa:echo`，两者都只跑自己，不触发其他主题。

外部面板窗口不在 `qa:themes` / `qa:notes` 的页面列表里：它是独立的 BrowserWindow。面板专用检查 `npm run qa:panel:themes` 现配置七主题（business / scifi / hangar / retro-futurism / techwear / studio / echo），只截取草稿面板；既有六主题截图已跑过，Echo 已加入 CASES 但本轮未实跑。`qa:panel` 另外覆盖草稿面板的锁定置顶、自动保存、隐藏/恢复、`OPEN IN NOTES` 与 Notes 设置中的 DRAFT PANEL 段，并打开 Notes 浏览器窗口、切换文档、编辑自动保存及检查其锁定置顶状态。Notes 浏览器窗口复用 Notes 现有材质，尚未加入 `qa:panel:themes`，需按新表面人工检查七主题与 1120×720。AI chat 面板由 `npm run qa:ai:themes` 截取 composer 与 Provider 弹层并检查 renderer error（Echo 已加入 CASES，本轮未实跑），`npm run qa:ai` 另外跑完整会话流程；AI Console 的 CONFIGURES 区块与聊天抽屉的 CONFIGURE 行由 `npm run qa:ai:configure:themes` 截图，`npm run qa:ai:configure` 覆盖配置行为。AI chat settings 偏好面板（含 AI tools / WEB SEARCH 分段开关）没有独立截图脚本，按新 surface 人工检查各主题。这些面板检查都不等同于全项目主题门禁。

## Notes 模块表面

- 以下 Notes 表面刻意保留模块专属，不强行原语化：文件树行（缩进、chevron、拖拽、行内 actions、选中线、多选选中行）、工具栏图标按钮、树 footer，以及 Canvas 节点 / 边 / 小地图。它们的状态和跨主题材质差异大，且目前只有 Notes 一个消费者；出现第二个消费者时再抽原语。字体选择器已有第二个消费者，已抽为 `UiFontPicker`。
- 文件树多选：普通点击文件打开并重置选择，点击文件夹只展开 / 收起；`Ctrl/Cmd` 追加或取消单个条目，`Shift` 从锚点选到目标的所有可见行（含文件夹，折叠子项不参与）。选中行用 `--accent` 8% tint + 2px inset 左线；Hangar 用蓝色、Retro 用红色、Techwear 用中性 6% 白 + `--text-soft` 线、Studio 用 primary 8% tint + 6px 圆角无左线、Echo 用洋红 8% tint + 2px 左线。打开中的笔记仍走 `is-active`，与多选 `is-selected` 是两个独立状态。
- 全局搜索：`NotesModal` 的 780px 宽变体 `notes-modal--search`，上半部是搜索输入 + 状态行，下半部是文件分组 / 匹配行 / 空状态。全部使用语义 token（`surface-raised` / `line-soft` / `text*` / `accent`），高亮为 `--accent` 28% 混合；不写主题专用布局，不引入第四色。验证：`qa:notes` 的 `search` surface。
- Notes 的两个并排表面：左侧文件树、右侧文档；它们是独立面板，不是一张卡片的两个区域。两侧都必须有自己的材质收口。
- Notes 批注是 Markdown Panel 内部的右侧独立列，只在 WYSIWYG 生效；选中文字后，选区上方出现复用 `UiButton` 的浮动 `COMMENT` 按钮，格式工具栏启用时也有同一入口；Panel 标题栏有独立开关。批注卡片使用 `surface-raised` / `line` / `radius-control`，选区高亮走 `--accent` 混合；Hangar / Retro-Futurism / Techwear 的纸面 / 墨线 / 玻璃材质与 Studio / Echo / Paper 的圆角 / 方角 / 软阴影分别在对应 `*-ui.css` 的 Notes 段。该表面尚未加入自动截图矩阵，按新表面人工检查七主题与 1120×720。
- Notes 的六个 Modal（prompt / confirm / conflict / settings / icon / canvas settings）共用 `views/notes/NotesModal.vue`（`UiModal` 的薄包装）：遮罩用 `var(--overlay)` + blur 3，宽度 520 / 560 / 540，`notes-modal__head/body/actions` 的紧凑间距与 32px 无边框关闭按钮由包装层保持。Modal 外壳材质走 `ui-modal` 与 `themes/ui/*.css`，Prompt 名称输入用 `UiInput`（`size="lg"` / `tone="sunken"` / 无 focus ring），通用按钮用 `NotesButton`（`UiButton` + 14px Notes padding / `--accent-fill` 主色）；Notes 只保留 title / kicker / message 的排版与字段 / 内容样式。Timeline 的里程碑 / 区域 / TIMEPIN 编辑 Modal 额外使用 `notes-timeline-form-modal` 的 1.5 倍表单尺度（780px 宽、放大标题 / 标签 / 输入 / 选择 / 按钮），复用同一 Modal 外壳与语义 token，不新增主题覆盖。
- 文件树：行、chevron、文件 / 文件夹图标、选中态、拖拽目标、根投放条与底部新建按钮。选中态使用“浅强调底 + 左侧 3px 强调线”，不要整行反色（Techwear 使用中性白线 / 灰底，不使用绿色底；Studio 使用 primary 浅底 + 圆角，不画左线）。
- 文件树标题栏使用 `NotesMenuButton` 打开 Menu（新建 / Saved Views / 搜索 / 刷新 / Zen / 设置）；折叠后保留 36px rail（Menu + 展开），窄栏复用文件树卡片材质；Panel Menu 复用同一 `NotesMenuButton` 和 `.notes-menu`，收纳 Export PDF 与大纲开关。没有新增主题专用材质，Hangar / Retro-Futurism / Techwear / Studio / Echo 由 `.notes-tree-head` / `.notes-menu` 现有覆盖承担。
- Markdown 参考：正文上标 `[n]` 使用 `--accent` 与编辑器等宽字体；文末 `参考` 标题栏使用 `--notes-editor-display-font`、`--line-strong` 顶线和 `--text` / `--text-faint`，条目标题 / URL 走正文与等宽字体。全部使用 token + `notes.css`，没有新增主题专用覆盖；本轮未跑主题截图。
- 文档：文档头（面包屑、保存状态、Wide、New Panel、WYSIWYG / SOURCE 切换、Panel Menu）、工具栏、正文、底部字数条。正文标题使用 `--notes-editor-display-font`，正文使用 `--notes-editor-font` / `--notes-editor-size`；代码、表格、引用、任务列表都要有主题材质。
- SOURCE 模式是 CodeMirror 6：语法高亮只能使用语义 token。Retro-Futurism 不允许出现蓝 / 紫等第四色；Techwear 不允许把普通代码高亮成绿色。自定义 `HighlightStyle` 已按 `--text` / `--text-soft` / `--text-faint` / `--accent` / `--danger` 定义。
- 文件 / 文件夹图标集中在 `NotesTreeIcon`；有自定义 `iconId` 时渲染图标池 `AppIcon`，否则使用默认 Lucide 图标。设置入口是树右键 `SET ICON` + `NotesIconModal` + 共享 `IconPicker`；`body.notes-icon-picker-open` 把共享图标面板提到 Notes Modal 之上。
- 编辑器字体 / 字号 / 文字透明度与颜色亮度在 Notes 设置 Modal 中：TYPOGRAPHY 分为 `BODY` / `CODE` 两个子组，每组一个 `FONT` 与一个 `FALLBACK`，四项都用主题化字体选择器；另有两个滑块：`TEXT OPACITY`（30–100%，正文文字透明度）与 `TEXT BRIGHTNESS`（0–100%，真正改 HSL 亮度，暗色主题 100% = 80% / 0% = 20%，亮色主题反向；保留色相 / 饱和度与文字层级）。两者独立叠加，作用于 WYSIWYG / SOURCE / Canvas 节点与代码块文字；图片 / 媒体 / 文件树 / 文档头 / Notes chrome 不变。代码 Tab 长度 2 / 4 / 6，大纲左右位置，12–24px 全局 Markdown 字号，实时生效并写入 `localStorage`。FALLBACK 只补主字体缺的字形，之后才回落到主题字体快照（`--font-theme-body` / `--font-theme-mono`）；正文字体作用于正文，标题保留 `--notes-editor-display-font`；代码字体作用于行内代码、代码块与 SOURCE；字号由 `--notes-editor-size` 统一缩放。不要在组件里写死具体字体或 px。INSERTION 组用两个独立 OFF / ON 控制格式工具栏与 `/` 插入菜单，两者可以同时开启，也可以只留一个。OUTLINE SIDE / OFF / ON 使用 `UiSegmented` 的 `separated` 变体（51×27、4px 间距、独立边框），Tab 尺寸用同变体的 `size="sm"`（32×27），字号与 Canvas TENSION 用 `UiRange`。
- Wide mode 是文档头 toggle，正文 780 → 1180px、SOURCE 920 → 1400px，同时收窄左右 padding；以 token 材质为准，不引入新颜色。
- 大纲是文档内的浮动覆盖层：固定 300px 宽、正文 13.5px、内容自适应高度并限制到 `min(60vh, 520px)`，使用 `surface-raised` / `line-strong` / `shadow-popover` / `radius-card`；垂直居中，源侧边缘有细虚线 handle，hover 显示、移出隐藏。Panel Menu 的 `SHOW OUTLINE` / `HIDE OUTLINE` 项按笔记启停这套 hover 交互（默认开启），关闭时 handle 和面板都移除；可在 Settings 切到左侧或右侧。H1–H6 用缩进与字重区分，不使用额外色相。
- 深色 Notes 正文去色相：除 Sci-Fi 外，深色主题的 Notes 内容层把 `--notes-theme-text*` 的快照用相对 `hsl()` 饱和度置 0，保留原 lightness 层级、TEXT OPACITY 与 TEXT BRIGHTNESS；Business / Techwear / Echo / Paper 的暖色 / 纸色只留在外围 chrome，Light 主题保持纸面暖色，Sci-Fi 保留自身 HUD 文本。
- 代码块使用独立的代码配色（`views/notes/notes-code.css`）：浅色保持 Visual Studio 经典 Light，主编辑器保留白色代码块表面（Canvas 卡片与草稿浮窗用自身主题表面）；深色使用 RefinedVS OLED 的语法 token（来源 `src/tokens.json`），但代码块背景与边框交还当前 Ditto 主题（Business / Sci-Fi / Studio 的 `surface-sunken`、Hangar 的 `hg-soft`、Retro-Futurism 的 `paper-lo`、Techwear 的半透明黑），Canvas 卡片与 Notes 草稿浮窗共用同一套 token。这是**唯一**刻意独立于 Ditto 主题 token 的正文配色；深色不要再加固定编辑器背景。代码块右上角工具条（`COPY` / `LANGUAGE`）使用 `UiButton`，语言搜索菜单使用 `UiInput` + `surface-raised` / `line` / `shadow-popover` 语义表面；块样式选择器继续复用 `UiSelect`；`Ctrl+A` / Enter 自动缩进是行为层，不引入新材质。
- 链接弹层输入与数学就地编辑输入复用 `UiInput`（`size="sm"` / `tone="sunken"` / `mono` / 无 focus ring）。数学编辑器由 Tiptap Extension 直接创建 DOM，必须同步加 `ui-input` 类和 `data-size` / `data-tone` / `data-focus-ring` / `data-mono`；行内与块级的尺寸覆盖仍留在 Notes CSS。
- KaTeX 公式使用主题文本色；块级公式无边框、无背景、无 hover 底色，直接融入正文。行内公式保持正文节奏并保留 hover 高亮；块级公式容器与公式本身居中，超宽时容器横向滚动。行内公式点击后在原位置换成小型输入框；块级公式点击后在块内展开 textarea + 实时预览；提交 / 取消 / REMOVE 复用 popover 输入与按钮材质，不再弹右侧面板。图标 Modal、图标池面板、公式编辑控件与排版设置控件都要检查七主题。
- 可读性基线：文件树行名 13.5px，模式切换 / 工具栏 / 菜单 / Modal 标签约 9–9.5px，底栏 9px；编辑器正文由用户字号控制（默认 15px，范围 12–24px），不要用 UI chrome 的字号去反向限制正文。
- Techwear 例外：全局 `:focus-visible` 使用 `--tw-neon`，但 Notes 正文 contenteditable 是文字表面，不应出现绿色 focus 边框；`techwear-ui.css` 必须显式把 `.notes-prose:focus` / `:focus-visible` 的 outline 置空。
- 新表面检查：默认、hover、active / selected、focus-visible、disabled、空文件树、冲突 / 缺失文件提示、长文件名、长正文、折叠树、1440×920 与 1120×720 都必须看。

### Notes 集合与标签

- 集合 rail 是 Notes Panel 内部的左侧独立列（卡片导航 / 搜索 / 排序 / 面包屑 / 多选条 / 标签编辑 / 标签索引），基础结构在 `views/notes/notes.css` 的 `notes-collection*` / `notes-tag*`；卡片、标签 chip、标签编辑 Modal 与标签索引 Modal 全部使用 `surface*` / `line*` / `text*` / `accent` / `radius-*` 语义 token。
- A 模式的子 rail 复用同一材质（`.notes-collection.is-child` 略窄），根 rail 的 A/B 切换复用 `notes-icon-button` 的 active 状态；超过显示宽度的 rail 栈在 Panel 内横向滚动。
- 集合 rail 的底色与 Notes 文件树一致（base 使用 `--surface`；Hangar 使用 `--hg-paper`，Retro-Futurism 使用 `--rtf-paper`，Techwear 使用 `--tw-glass`），不单独叠加深色；A/B 默认值为 A。
- Business / Sci-Fi 用 token；Sci-Fi 需要检查方角、Light 反色与红色信号是否只落在 accent / 选中态。
- Hangar 用白纸卡片 + 6px + 软阴影、黑标题条、蓝色选中；Retro-Futurism 用纸面 + 1px 墨线 + 方角 + 红左线；Techwear 用玻璃 + hairline + 中性选中（不使用 `--tw-neon`）；这些覆盖在对应 `*-ui.css` 的 Notes collection / tags 段。
- Studio / Echo / Paper 走共享 token 的圆角 / 方角 / 纸面 / 洋红信号与卡片层级，本轮未新增模块专用规则；标记为 token-only 决策，实机主题验收仍需检查。
- 状态检查：卡片默认 / hover / active（当前文档）/ 多选选中 / 右键选中 / 长标题 / 长摘录 / 多标签换行 / 空集合 / 仅非 Markdown 或仅子文件夹 / 面包屑导航 / 标签编辑 / 标签索引 / 批量条 / 1120×720 窄 Panel。
- 第一版不做卡片动画；卡片列表按每页 80 条渲染，标签扫描按文档内容缓存，避免一次性挂载全部卡片。

### Notes PDF 摘录

- 选区浮动 `EXCERPT` 按钮、Markdown 摘录卡片（`notes-pdf-excerpt*`）与 PDF 定位高亮（`notes-pdf__focus-*`）都走 `surface` / `line` / `text-*` / `accent` / `radius-card` 语义 token；按钮复用 `UiButton`，不新增主题材质。
- Techwear 仅在 `techwear-ui.css` 覆盖 `.notes-pdf-excerpt:focus-visible`，避免把正文摘录卡片画成 neon 主操作；Hangar / Retro-Futurism / Studio / Echo / Paper 为 token-only。
- 尚未加入 `qa:notes`；人工检查 Business / Sci-Fi 明暗 / Hangar / Retro-Futurism / Techwear / Studio / Echo / Paper 以及 1440×920 / 1120×720 下的选区按钮、卡片长文本、焦点态与定位高亮。

## 字体选择器表面（Notes / Appearance 共用）

- 共享组件 `src/renderer/src/ui/UiFontPicker.vue`，类名 `ui-font-picker*`；Notes 排版设置与 Settings → Appearance → Interface font 使用同一份实现。结构：按钮触发器（显示当前家族，空值为 `Theme default` / `None`）打开一个传送到 `body` 的浮层；浮层内是独立搜索框 + 过滤后的家族列表 + 自定义 `USE "<typed>"` 行。搜索框与取值分离，输入不会与选择互相抢焦点；↑ / ↓ / Enter / Esc 与点击外部关闭都在这一个组件里。
- 基础材质：`surface-raised` / `line-strong` / `text*` / `surface-sunken` / `surface-hover` / `accent` / `radius-card` / `shadow-popover`，浮层 `z-index: 380`；贴底时向上翻转，滚动时跟随触发器。
- Hangar：白纸面板 + 6px + 软阴影，选项 hover 用 `--hg-soft-hover`，当前项 / 勾选 `--hg-accent`；Retro-Futurism：纸面 + 1px 墨线 + 方角 + 硬偏移阴影，选项 active 为墨底纸字，当前项 / 勾选 `--rtf-red`；Techwear：`--tw-glass-strong` + hairline + 2px，选项 hover 9% 白，当前项用中性 `--accent`，不使用 neon；Studio：trigger / search 6px、panel 12px、option / check 2px；Business / Sci-Fi 走 token。
- 状态：关闭 / 打开、hover、键盘 active、当前项、空结果、长字体名（ellipsis）、滚动、向上翻转、1440×920 与 1120×720。Notes 验证：`qa:notes` 的 `font-picker` surface；Appearance 的新栏随 Settings 七主题门禁检查。

## Interface font 覆盖（Appearance）

- Settings → Appearance → Interface font 提供 BODY / MONO 两组 FONT + FALLBACK；空 FONT = 当前主题默认，CLEAR 清空该组并恢复主题字体。设置是机器级偏好，不跟随主题切换，不写入 Workspace。
- 渲染层在 `<html>` 上 inline 覆盖 `--font-body` / `--font-mono`；fallback 按“主字体 → 用户 fallback → 系统 / CJK 尾巴”解析。
- 保护核心内容：Notes 编辑器正文与代码分别回落到 `--font-theme-body` / `--font-theme-mono`（主题字体快照）；`--font-display` 艺术标题、代码块、Media Viewer 舞台与 PDF 打印不参与覆盖。

## Notes `/` 插入菜单表面

- 触发：非代码段输入 `/`；菜单锚定光标下方，宽度 300px，最大高度 `min(360px, 100vh - 24px)`。打开后键盘仍在编辑器里，↑ / ↓ 移动高亮，Enter 执行，Esc 或点击菜单外关闭并删除 `/query`。
- 结构：搜索条（`/` + query 或提示 + ESC）、分组列表（基本区块 / 媒体 / 公式）、行（中文标签 + 说明 + 右侧英文 id）、空结果、底部关闭项。过滤只看英文 id / 关键词，中文标签不参与匹配。
- 基础材质：`surface-raised` / `line-strong` / `text*` / `accent-soft` / `radius-card` / `shadow-popover`。Hangar 用白纸 + 黑搜索条 + 6px + 软阴影；Retro-Futurism 用纸面 + 1px 墨线 + 方角 + 硬偏移阴影；Techwear 用玻璃 + hairline + 不对称 bevel，选中态为中性 9% 白，不使用 neon 填充。Business / Sci-Fi 走 token。
- 状态：默认、hover、active、键盘 active、空结果、长 id / 长标签、滚动、1440×920 与 1120×720。菜单是工具层 popover，不改变 Notes 文档头 / 文件树的布局。

## Files 模块表面

- Files 是三个独立面板：左侧文件夹 rail、中间文件网格 / 列表、右侧详情。它们是独立材质收口，不是一张卡片的三个区域。
- 文件夹 rail：`ALL FILES` + 嵌套文件夹；选中态使用“浅强调底 + 左侧 3px 强调线”。Hangar 用白板 / 黑头条 / 蓝色；Retro-Futurism 用 ink 底 + 红左线；Techwear 用中性白 9% 底 + 中性左线，不使用绿色底。
- 中间区域：面包屑、搜索、网格 / 列表切换、文件卡 / 行、加载 / 错误 / 空状态。网格卡是 96px 预览区 + 名称 / 类型 / 大小；图片 / 视频 / PDF 使用生成的缩略图，没有可用缩略图时回退到类型 glyph。长名称必须 ellipsis，不能撑破卡片；1120 下退到两列。
- 详情面板：顶部预览区（1440 为 140px、1120 为 120px），下面是类型、大小、SHA-256 摘要、创建 / 更新时间、`files/ref/<id>` 引用、打开 / 另存为 / 在文件夹中显示 / 复制链接 / 重命名 / 移动 / 删除。没有缩略图时预览区不渲染。操作按钮在 1440 为两列，1120 退为单列，面板自身滚动，不撑高页面。
- 打开：网格双击与详情 `OPEN` 对图片 / 视频 / 音频打开工具层 Media Viewer，非媒体类型仍交给系统应用；媒体按钮使用 `Maximize2`，其他类型使用 `ExternalLink`，查看器内保留 `OPEN EXTERNALLY`。
- 回收站、新建文件夹 / 重命名 Prompt、删除确认都是共享 Modal：Hangar 白纸 + 黑头条 + 6px + 软阴影；Retro-Futurism 纸面 + 1px 墨线 + 硬阴影 + 方角；Techwear 切角玻璃 + 中性控制；主操作才使用 `--tw-neon`。
- Notes attachments（只读）：rail 末尾的 `NOTES ATTACHMENTS` 打开共享 `UiModal`；行由 `files.css` 的 `files-attachments-*` 承担（38px 预览 / 类型 glyph、名称、类型 / 大小、引用路径、`OPEN`），没有重命名 / 移动 / 删除 / 上传。Hangar 白纸卡片 + 软阴影，Retro 纸面 + 1px 墨线 + 方角，Techwear 玻璃 + hairline；Business / Sci-Fi / Studio / Echo 走 token。删除入口在来源笔记里移除引用，不在此面板。
- 多选：卡片沿用 `UiCard.is-selected` 的强调色边框 + 浅强调底；顶部批量条使用 `--accent-soft` 底、`--line` 分隔、`--accent` 计数与 mono 文案，`MOVE TO` 复用 `UiSelect`，`DELETE` / `CLEAR` 复用 `UiButton`。无效的移动目标（选中文件夹自身及其子树）在下拉里禁用。批量条在 1280 以下隐藏统计文案并允许换行，不挤压网格。
- 状态检查：默认、hover、selected、多选、批量条、focus-visible、disabled、空库、搜索无结果、加载、错误、长文件名、长引用、回收站空 / 非空、附件面板空 / 非空 / 长引用、1440×920 与 1120×720。
- 验证：`npm run qa:module -- files` 七主题 × 5 surfaces（含 `files-media-viewer`）；全量 `qa:themes` 默认包含 Files 五屏（30 surfaces / 主题）。拖拽上传 / 移动的落点状态（rail 行、文件夹卡、主区域）使用强调色虚线 + 浅底，七主题都继承 accent。Notes attachments 面板本轮尚未进入自动截图矩阵，由实机验收。

## FilePicker 表面

- FilePicker 是共享 Modal：head、filter bar、文件列表 / 图片网格、footer。它不依赖 Files 页面 store，Notes 等消费者只通过 `@select` 接收 `FilesEntry`。
- 文件模式：标题搜索 + 类型下拉 + 56px 行列表；每行显示 42px 缩略图、文件名、类型与上传日期。选中态使用强调色边框 + 浅强调底。
- ImagePicker 模式：隐藏类型下拉，固定 IMAGES，改为 3 列左右的图片网格；图片框 120px（1120 为 100px），文件名在下方两行内截断。
- 排序不在视觉层：标题 exact > prefix > contains，标题权重高于类型；同分按 `uploadedAt` 倒序，再按名称。
- 材质：Modal 外壳 / 标题 / 关闭按钮由 `UiModal` 承担，搜索框 / 类型下拉 / footer 按钮分别由 `UiSearchField`（`tone="strong"`）/ `UiSelect` / `UiButton` 承担；行、图片网格、缩略图与 filter bar 的材质仍由 `*-ui.css` 的 `files-picker__*` 覆盖。Hangar 黑头条 / 白纸 / 6px / 软阴影；Retro-Futurism 黑头条 / 纸面 / 1px 墨线 / 方角 / 红主操作；Techwear 近黑头条 / 玻璃 / bevel / 中性选中，仅 SELECT 使用 `--tw-neon`。
- 状态检查：默认、hover、selected、focus-visible、disabled、loading、error、空列表、长文件名、无缩略图回退、文件模式 / 图片模式、1440×920 与 1120×720。
- 验证：Notes QA 的 `file-picker` surface 覆盖文件模式的七主题；迁移后 5 张中 4 张逐像素一致，Hangar 仅剩搜索图标的亚像素抗锯齿（415 px、最大 5/255）。ImagePicker 模式复用同一套材质，Notes 图片入口已接入；视频入口使用锁定的 VIDEOS 类型。

## Notes 多媒体表面

- 图片：块级图片，最大宽 100% / 高 70vh，居中；基础为 1px `--line` + `--radius-card`，Hangar 去边框 + 6px + 面板阴影，Retro 1px 墨线 + 方角，Techwear hairline + bevel。
- 视频：原生 `<video controls>`，最大高 320px，基础 1px 边框 + 黑色 letterbox；Hangar 面板阴影，Retro 墨线 / 方角，Techwear hairline / bevel。控件是浏览器原生 UI，不重新绘制。
- 文件卡片：`files/ref` 链接渲染为内联卡片，42px 缩略图 + 类型徽标 + 1px 边框 + 表面底色；无缩略图时协议返回透明图，CSS 叠加 document 图标回退层，不出现 broken image。普通 http(s) 链接保持下划线链接。
- 放大：图片 / 视频右上角的 `.notes-media__expand`（hover / `focus-visible` 显示）打开工具层 Media Viewer；双击图片 / 视频、点击视频原生全屏按钮也进入查看器。图片同样具备 FIT 与 1–4× 缩放。按钮只是媒体节点的 DOM 附加层，不改变 Markdown 序列化；上下文菜单仍通过 `.notes-media` 包装定位节点。
- 右键菜单：图片 / 视频 / 文件卡片共用 Notes 的 `.notes-menu` 表面，`DELETE` 为 danger 项；Hangar 白纸 + 黑头条 + 软阴影，Retro 纸面 + 墨线 + 方角 + 红字，Techwear 玻璃 + hairline + 中性危险色（不使用 neon 填充）。
- 空 `ditto-video` fence 在加载时清理；无效 `src` 的 video 节点不渲染播放器，避免零长度视频破坏排版。
- 状态检查：图片加载 / 缺失、视频 metadata / seek、卡片缩略图 / 回退图标、右键菜单打开 / DELETE、长文件名、1440×920 与 1120×720。
- 验证：`qa:notes` 的 `multimedia` 与 `multimedia-menu` surfaces；Business / Sci-Fi Light / Hangar / Retro-Futurism / Techwear 均已人工检查。

## Notes Zen 表面

- Zen 不是新主题，也不是新页面：它只保留 30px 顶部条（`ZEN` / 标题 / 保存态 / NEW PANEL / sidebar 开关 / SAVE VIEW / `EXIT ZEN`）和正文；AppTitleBar、AppStatusBar、ThemeAtmosphere、文件树、文档头、大纲把手、格式工具栏和页脚全部不渲染。多 Panel 保留：每个 Panel 仍有自己的标题栏和关闭按钮，宽度不足时尾部 Panel 折叠成 `…` 条，最大化视野下仍可并排对照。
- 顶部条本身是无边框窗口的拖拽区（`-webkit-app-region: drag`），`EXIT ZEN` 与 split / sidebar 按钮是 `no-drag` 控件；按钮复用 `--surface` / `--line` / `--radius-control`，因此七主题继承各自控件材质，没有为 Zen 复制一套页面。Hangar 在 `hangar-ui.css` 里把退出按钮改成白纸面、无边框、软阴影与蓝色 hover，内部 `kbd` 也去边框。
- 正文背景使用 `--bg`，`notes-doc` 的边框 / 圆角 / 主题面板阴影在 Zen 下清零；WYSIWYG 固定 960px 居中阅读栏（40px 页边），SOURCE 1000px，不与持久化的 Wide mode 联动。
- Hangar / Retro-Futurism / Techwear / Studio 的差异只来自现有 token 与 `-ui.css` 里的 Notes 基础材质；Hangar 只额外覆盖了 Zen 退出控件的无边框 / 软阴影，没有新增页面分支。代码块 Light VS 经典 / Dark RefinedVS，背景随主题。
- 状态检查：进入 / 退出、Esc 退出、长标题、保存中 / 未保存 / 冲突、1120×720、1440×920、七主题；不运行 `qa:notes` 时必须在开发日志中注明未做主题截图验证。
- PDF 导出不是主题表面：`notes.css` 的 `@media print` 强制 A4 浅色、白底黑字、固定打印字体栈，不读取当前主题的底色 / 强调色 / 装饰层；因此不需要为七主题分别维护 PDF 材质。

## Media Viewer 表面

- Media Viewer 是工具层 Modal（`components/MediaViewer.vue` + `styles/media-viewer.css`），不属于 Files / Notes。外壳组合共享 `UiModal`，标题 / 关闭按钮 / 面板材质来自 `styles/ui.css` + `themes/ui/*.css`；媒体舞台固定黑底，媒体内容本身不参与主题换色。
- head：kicker、文件名、`类型 · 大小 · 扩展名`、缩放控件、`OPEN EXTERNALLY` 与关闭按钮。文件名默认使用 display face；**Sci-Fi 例外**用 `--font-body`（Michroma 在 20px 下过宽），meta 与控件始终用 mono。
- stage：图片 FIT 占满可用区域并保持比例，`−` / `FIT` / `+` 在 1–4× 缩放，缩放后舞台内部滚动而非整页滚动；视频使用原生 `<video controls autoplay>`；音频是居中 glyph 卡 + 原生 `<audio controls autoplay>`。打开视频查看器会先暂停来源内联视频；同一窗口内只允许一个 video 播放（音频不参与）。
- 入口：Notes 的 `EXPAND`、图片 / 视频双击、视频原生全屏按钮（透明 hotspot 覆盖在 Chromium 控件上），以及 Files 的双击 / `OPEN`；`EXPAND` 始终保留，原生全屏按钮不再进入浏览器全屏。
- footer：`files/ref` 与 Esc / 点击遮罩提示，mono 8px；1440 与 1120 均不换行、不撑破。
- 材质：Business / Sci-Fi 走共享 `UiModal` 材质；Hangar / Retro-Futurism / Techwear 的 Modal 外壳、标题条与关闭按钮来自 `themes/ui/*.css`，舞台 / 工具 / 缩放 / 音频 / footer 仍由 `*-ui.css` 的 `media-viewer__*` 规则控制（Hangar 白纸 + 6px + 软阴影；Retro 纸面 + 方角 + 硬偏移阴影；Techwear 玻璃 + 不对称 bevel，不使用 `--tw-neon`）。
- Notes 的 `.notes-media__expand` 是媒体表面的一部分：默认透明，hover / `focus-visible` 显示；Hangar 白纸 + 软阴影，Retro 方角墨线 + 硬阴影，Techwear 玻璃 + hairline，Business / Sci-Fi 走 token。
- 状态检查：图片 FIT / 放大 / 长文件名；视频播放 / 暂停 / 进度 / 失败；音频；加载失败时 `OPEN EXTERNALLY` 回退；1120×720 下头部、footer 与舞台不裁切；Esc、点击遮罩、关闭按钮都能退出，关闭后焦点回到原触发点。
- 验证：`qa:notes` 的 `media-viewer` / `media-viewer-video` / `empty-note-caret`，`qa:module -- files` 的 `files-media-viewer`；全量 `qa:themes` 的 Files 五屏也包含查看器。

## 当前覆盖矩阵（新增 surface 时更新）

> 下表保留前五个主题的逐 surface 记录（历史基线）；Studio 是第六主题、Echo 是第七主题，覆盖单独列在表末。

| Surface | Business | Sci-Fi | Hangar | Retro-Futurism | Techwear |
| --- | --- | --- | --- | --- | --- |
| Notes PDF 摘录（PDF 选区浮动 `EXCERPT` 按钮 / Markdown 摘录卡片 / 定位高亮与滚动） | 共享 token + `views/notes/notes.css`（`notes-pdf-excerpt*` / `notes-pdf__focus-*` / `notes-pdf__excerpt-action`）；卡片用 `surface` / `line` / `accent`；**token-only** | 共享 token（方角 / 红信号 / Light 反色；**token-only，无专属覆盖**） | 共享 token（白纸 / 6px / 软阴影由 token 成立；**token-only，无专属覆盖**） | 共享 token（纸面 / 方角 / 墨线由 token 成立；**token-only，无专属覆盖**） | 共享 token；`techwear-ui.css` 仅把 `.notes-pdf-excerpt:focus-visible` 从 neon 改回中性 accent，其余 token-only |
| Notes 集合与标签（集合 rail / 卡片 / 标签 chip / 标签编辑与索引） | 共享 token + `notes.css` | 共享 token（方角 / 红信号 / Light 反色） | `hangar-ui.css`（白纸 / 6px / 软阴影 / 黑标题条 / 蓝色选中） | `retro-futurism-ui.css`（纸面 / 1px 墨线 / 方角 / 红左线） | `techwear-ui.css`（玻璃 / hairline / 2px / 中性选中，无 neon） |
| Dashboard | 共享 | 专属 | 专属 | 专属 | 专属：`TechwearPanel` SVG 轮廓 + 可替换背景 + Operator Log |
| Header / Status / Command Palette | 共享 | 共享 | 专属 chrome + `hangar-ui.css`（黑头条 / 软阴影） | `retro-futurism.css` + `-ui.css`（黑结构条 / 方角 / 红信号） | `techwear.css`（中性玻璃 chrome / 无绿色信号） |
| Theme / Workspace popover | 共享 | 共享 | `hangar-ui.css`（黑头条 / 软阴影 / 蓝选中） | `retro-futurism.css`（纸面 / 1px 墨线 / 硬阴影 / 红选中） | `techwear.css`（玻璃 / 中性选中 / 软阴影） |
| Tasks EDIT / KANBAN / STATS / GANTT（含依赖线）/ CALENDAR（右侧 `+` 新建瓦片与 KANBAN `+` 同材质） | 共享 | 专属 | `hangar-ui.css` 覆盖 Business；KANBAN `OVERDUE` 列使用 `--hg-alert` 警戒红；CALENDAR `markCalendar` 使用 accent tint + 标题列表；EDIT 的 `IN PROGRESS` 徽标 / play-pause 与 Task Settings 的 soft 按钮使用 accent token | `retro-futurism-ui.css` 覆盖 Business；ink 底选中行 + 红左线；OVERDUE 红标题条；热力图 ink / 红分级；soft 状态使用红色 accent | `techwear-ui.css` 覆盖 Business；玻璃行 + 中性选中；OVERDUE 红条；热力图荧光分级；soft 状态使用中性 accent |
| Tasks AI PENDING（EDIT 标题行 quick toggle / TASK DETAIL chip / TASK SETTINGS toggle / VERSION DETAIL `AI` chip / EDIT + Global Search filter） | 共享 token + `TodoBusinessView.vue` / `TodoTaskSettingsModal.vue` / `TodoVersionView.vue` scoped；开启态只用 accent / 语义 token，不新增材质 | 共享 token；`TodoSciFiView.vue` 走同一套 accent，方角 / Light 反色 | `hangar-ui.css`：compact chip 白纸 + 软阴影，active 走 `hg-accent-soft`；VERSION `AI` chip 用 `hg-soft-2` / `hg-accent-soft`；Task Settings 复用 milestone 材质 | `retro-futurism-ui.css`：VERSION `AI` chip 方角墨线 + 红开启态；Task Settings 复用 milestone 材质；其余走 token | `techwear-ui.css`：VERSION `AI` chip hairline + 中性 fill；Task Settings 复用 milestone 材质；其余走 token |
| Tasks FLOW（自由平移画布 / 节点 / 连线 / 浮动面板 / LINE / SNAP / HIDE FREE / 节点删除菜单） | 共享 | 专属 | `hangar-ui.css` + HangarPlate Path 节点（无 Header、无滚动条） | `retro-futurism-ui.css`（纸网格画布 / 方角节点 / 红端口 / 墨色连线） | `techwear-ui.css`（32px 网格画布 / 玻璃节点 / 中性端口与连线） |
| Tasks FLOW 浮动属性栏（标题 / 优先级 / 日期 / tags / 依赖 / COMPLETE / fixed） | 共享 | 专属 | 白纸面 + 黑标题条 + 蓝色 COMPLETE / fixed | 纸面 + 黑标题条 + 红色 COMPLETE / fixed | 玻璃 + 近黑标题条 + 中性 COMPLETE / fixed |
| Tasks FLOW 里程碑时间线（右上浮动面板 / 完成态 / 组标题） | 共享 | 专属 | 白纸面 + 黑标题条 + 蓝色完成节点 | 纸面 + 黑标题条 + 红色完成节点 | 玻璃 + 近黑标题条 + 中性完成节点 |
| Tasks Global Search（触发按钮 / Modal / 筛选 / 结果列表 / 详情卡 / Focus） | 共享 | 专属 | `hangar-ui.css`（黑标题条 / 白纸面 / 蓝选中与蓝 Focus） | `retro-futurism-ui.css`（黑标题条 / 纸面结果 / ink 选中 / 红 Focus） | `techwear-ui.css`（玻璃 Modal / 中性选中与 Focus） |
| Tasks Batch Selection（多选行 / 批量面板 / 属性 / tags / dependencies / delete） | 共享 | 专属 | `hangar-ui.css`（黑头条 / 白纸面 / 蓝色选中 / 墨色删除） | `retro-futurism-ui.css`（黑头条 / 纸面 / ink 选中 / 红删除） | `techwear-ui.css`（玻璃 / 中性选中 / 红色删除） |
| Tasks LOOP | 共享 | 共享 | `hangar-ui.css`（白板 / 黑头条 / 蓝选中） | `retro-futurism-ui.css`（纸面 / 黑头条 / 红选中） | `techwear-ui.css`（玻璃 / 中性选中） |
| Tasks VERSION（左栏 Project / backlog / EDIT（常驻可收纳）、NEW VERSION / NEW TASK、DETAIL FLOATING / DOCKED 单 Toggle、BRIEF / NORMAL / DETAIL 绘制模式、纵向日吸附时间轴（轴顶预留 320px 滚动空间）/ 七档密度 DAY / 3 DAY / WEEK / MONTH / QUARTER / HALF YEAR / YEAR / 刻度 / TODAY、版本块拖拽改 dueDate、同侧重排与斜线连接（牵引线到标题栏中心）、显式标题栏（完成版本圆形勾选图标）、UNSCHEDULED 条、点击版本块打开 DETAIL 抽屉 / 标题 / 描述 / 按 TaskGroup 分组（版本块与抽屉，含 ROOT）/ 分组标题里的 `+` 新建任务 / 拖拽把手改组 / 任务完成开关 / 点击任务标题打开 TASK SETTINGS Modal / 任务移除 / COPY / 底部 `GENERATE CHANGELOG` + AI 更新日志 Modal（Provider / Model 选择、重新生成、只读结果、错误/截断态；复用 `TodoModal` + `.todo-modal__field` + `UiButton`，无新增主题规则）） | 共享 token + `TodoVersionView.vue` scoped（版本块使用 `surface-raised` 提升对比；标题栏用 5% `text` tint + `line` hairline，完成图标 = `success` 实心圆 + `surface` 勾；DETAIL 任务行的完成开关是 28×16 圆角 track + 10px knob，走 `line` / `surface-sunken` / `accent` / `accent-contrast`；分组标题用 `font-body` 13px/600（块内 12px/600，均大于任务行）、`line` hairline + 6% `text` tint，drop 态用虚线 `accent` outline + 10% tint，拖拽把手走 `text-faint` / hover `accent`；分组标题右侧的 `+` 是 20×20 无边框 tint chip，hover 走 `accent`；拖拽时若 ROOT 没有任务，抽屉底部出现 `MOVE TO ROOT` 虚线投放行（`line-strong` 虚线 → drop 态 `accent`）；任务标题是无边框可点击文本，hover 走 `accent`；左栏与 DOCKED 属性栏的折叠条都是 36px 竖向 mono 条，DOCKED 是 `line` 边框 + `radius-card` 的第三张卡片，FLOATING 保留 `shadow-popover` 浮层） | 专属 | `hangar-ui.css`（纸板 / 软阴影 / 黑结构头 / 蓝选中 / 无边框块与按钮；版本块标题栏 `hg-soft-2` + `hg-hair`；完成开关无边框 + `hg-soft-2` 底 / 蓝色开启态；分组标题无边框 + `hg-soft-2` 底 / 软阴影；DOCKED 属性栏与左栏同材质 `hg-paper` + `hg-shadow-panel`；顶部 Toggle 无边框 + 蓝开启态） | `retro-futurism-ui.css`（纸面 / 1px 墨线 / 方角 / 红信号；版本块标题栏 `rtf-paper-lo` + ink；完成开关方角墨线 + 红色开启态；分组标题方角墨线 + `rtf-paper-lo`；DOCKED 属性栏与左栏同材质墨线 + `rtf-paper`，无阴影；Toggle 方角，开启态红底） | `techwear-ui.css`（玻璃 / hairline / 中性选中 / 无 neon 填充；版本块标题栏黑 18% + hairline；完成开关 2px 圆角 + 中性 fill 开启态，不使用 neon；分组标题 hairline + 中性 fill；DOCKED 属性栏与版本块改用 KANBAN 列同款 `--tw-glass` 磨砂玻璃（hairline + blur 20px / 138% 饱和），不再用 3% 透明底；Toggle 开启态走 neon 描边） |
| Tasks REPORT（页面头报告日 / 固定 168px 热力面板 / 可拖拽的 7 天滚动 timeline（sticky 日期头、24px 逐小时热力渐变轴带（空天全淡、小时连续过渡）、每小时完成点（带计数）、按小时合并的常驻信息块（小时头 + 任务行）+ 斜牵引线、`TASKS` / `HEAT` Toggle（HEAT 只留轴带）、NOW 线）/ 右栏报纸 + AI bar / `TODAY` / `GO TO TODAY` 回滚 / 报告日午夜冻结 / 空态） | 共享 token + `TodoReportView.vue` scoped（报告日 session 不随午夜前进；热力面板固定 168px、内容左对齐（54px 标签 + 6px gap + 10px padding），148px 热力块填满 panel 内宽；timeline 宽度 24–40% 可拖拽；时间轴 / 报纸走 `surface` / `line` / `text-*` / `accent`；热力 4 级复用 `--heat-color` 的 26 / 48 / 72% + `--heat-hot`；轴带按每小时 0–4 级热力取色并在小时中心之间连续过渡，无完成的小时 / 天全淡；每小时一个带计数的 dot，信息块左右交替（宽度不足时单侧右列）并按时间下推，SVG 斜牵引线连接；`TASKS` / `HEAT` Toggle 走 `UiButton` + accent 开启态，HEAT 隐藏 dots / blocks / leaders 并把日段压回 420 + 16；sticky day head 用 `surface`；chip 走 `line` + `radius-chip`；分隔条 8px 无视觉热区；瓷砖 6×4 行优先（00–05 / 06–11 / 12–17 / 18–23）、固定 13px 保持正方形；AI bar 走 3% text tint，AI 块 2px accent 左线 + 3% tint，CONFIG 浮层用 `surface-raised` + `shadow-popover`） | 共享 token + `.is-scifi` scoped（描边页面标题 / `--heat-hot: --accent-focus`；方角 / 红信号 / Light 反色；AI bar / 浮层 / AI 块走同一套 token；无主题文件专属覆盖） | `hangar-ui.css`（纸板 + 软阴影 / panel head 走 `hg-soft-2` / sticky day head 走 `hg-paper` / 无边框 chip / 热力与轴带走蓝色 accent / `GO TO TODAY` 蓝；信息块无边框 + 白纸 + 软阴影，牵引线 `hg-hair-strong`；AI bar / 浮层 / AI 块同前） | `retro-futurism-ui.css`（纸面 / 1px 墨线 / 方角 / 红信号；sticky day head 走 `rtf-paper` + ink；完成点、瓷砖、信息块与 timeline 按钮方角；信息块 `rtf-paper-hi` + 2px 硬偏移阴影，牵引线 ink；AI bar / 浮层 / AI 块同前） | `techwear-ui.css`（KANBAN 列同款 `--tw-glass` 磨砂玻璃 + hairline；sticky day head 深色 blur；热力、legend、REPORT 框选、`GO TO TODAY`、轴带与 AI 标记走 `--tw-neon`，完成点与 NOW 线保持中性 accent；信息块玻璃 + neon hover，牵引线白色 24%；AI bar / 浮层 / AI 块同前） |
| Project Repository Modal（标题 / 文件夹树 / Project 属性 / 状态切换 / 右键菜单） | 共享 token；base 在 `TodoRepositoryView.vue` | 专属 | `hangar-ui.css`：黑标题条 + 纸色说明 / 统计；无外边框、14px 圆角、软阴影；树 / 属性为圆角软阴影白板，按钮与状态 chip 去边框 | `retro-futurism-ui.css`：ink 结构头 + 纸色文字、ink 选中行 / 红左线 | `techwear-ui.css`：玻璃结构头、clipped 按钮、中性选中行 |
| Notes（文件树 / Panel 标题栏（拖放新建 Panel 的左/右指示） / WYSIWYG / 代码块 / 代码块工具条 / 代码语言搜索菜单 / KaTeX / SOURCE / 图标池 / 设置 Modal / 系统字体输入 / Tab 长度 / 插入开关 / Wide mode / 浮动大纲 / 菜单 / 内文查找替换（复用 `.notes-menu` 材质） / 冲突提示） | 共享 token + `views/notes/notes.css`；代码块 `notes-code.css` Light VS 经典 / Dark RefinedVS（深色背景随主题）；工具条 `UiButton` / `UiInput` + 语义表面；Panel 标题栏 drop 态是左/右 3px `accent` 竖线 + 7% tint（token-only，专属主题不需要覆盖） | 共享 token（方角 / 红信号 / Light 反色 / SOURCE 高亮走 token）；代码块 Light VS 经典 / Dark RefinedVS（深色背景随主题） | `hangar-ui.css`（白板 / 黑头条 / 6px / 软阴影 / 蓝色选中；SOURCE 语法色走 token；字体输入 / select 白纸阴影；大纲面板无边框 + 软阴影 + 黑标题栏）；代码块 Light VS 经典 / Dark RefinedVS（深色背景随主题） | `retro-futurism-ui.css`（纸面 / 1px 墨线 / 黑头条 / 方角 / 红选中；SOURCE 不引入第四色；字体输入 / select 方角墨线）；代码块 Light VS 经典 / Dark RefinedVS（深色背景随主题） | `techwear-ui.css`（玻璃 / bevel / 中性选中；仅主操作 `--tw-neon`；SOURCE 中性高亮；字体输入 / select 玻璃）；代码块 Light VS 经典 / Dark RefinedVS（深色背景随主题） |
| Notes 批注（选区浮动 `COMMENT` 按钮（复用 `UiButton`）/ WYSIWYG 选区高亮 / 右侧批注栏 / 悬浮卡片 / 新建与编辑 / 已解决与未解决 / 删除确认 / 未定位态 / Panel 标题栏开关） | 共享 token + `views/notes/notes.css`（`notes-comments*` / `notes-comment*` / `notes-comment-anchor` / `notes-selection-comment`）；批注栏是 Panel 内部右侧列，卡片用 `surface-raised` / `line` / `radius-control`，未解决 / 已解决用 `accent` / `text-faint` 区分 | 共享 token（方角 / 红信号 / Light 反色；**token-only，无专属覆盖**） | `hangar-ui.css`（白纸批注栏 / 黑标题条 / 无边框卡片 + 软阴影 / 蓝色选中与高亮） | `retro-futurism-ui.css`（纸面 / 1px 墨线 / 方角 / 活动卡片硬偏移阴影 / 红色高亮） | `techwear-ui.css`（玻璃批注栏 + hairline / 2px 卡片 / 中性选中，不使用 `--tw-neon`） |
| Notes Zen（隐藏 App 外壳 / 文件树 / 页头 / 页脚 / 格式栏；保留多 Panel 与折叠条；30px 拖拽条 + NEW PANEL / sidebar 开关 + EXIT ZEN + 960px 阅读栏） | 共享 token + `views/notes/notes.css` 的 `.notes-view.is-zen` | 共享 token（方角 / 红信号 / Light 反色；App 外壳隐藏） | 共享 token + `.notes-zen-bar` 白纸底 / 1px hairline / 无边框软阴影退出控件（`hangar-ui.css`）；`.notes-doc` 去掉 Hangar 面板阴影与黑头条 | 共享 token + 纸面底 / 1px 墨线 / 方角退出控件；不使用黑结构条 | 共享 token + hairline / 中性退出控件；无 neon 填充，正文保留中性排版 |
| Notes `/` 插入菜单（搜索 / 分组 / 键盘 active / 空结果 / 关闭项） | 共享 token + `views/notes/notes.css` | 共享 token（方角 / 红信号 / Light 反色） | `hangar-ui.css`（白纸 + 黑搜索条 + 6px + 软阴影 / 蓝选中） | `retro-futurism-ui.css`（纸面 + 1px 墨线 + 方角 + 硬偏移阴影 / ink 选中） | `techwear-ui.css`（玻璃 + hairline + 不对称 bevel / 中性 9% 选中；无 neon 填充） |
| Notes 全局搜索（搜索输入 / 状态行 / 文件分组 / 匹配行 / 高亮 / 空状态） | 共享 token + `views/notes/notes.css`（`notes-search*`） | 共享 token（方角 / 红信号 / Light 反色） | 共享 `ui-modal` 白板 + 黑标题条；结果行使用 token，高亮为蓝色 accent 混合 | 共享 `ui-modal` 纸面 + 墨线；高亮为红色 accent 混合 | 共享 `ui-modal` 玻璃 + hairline；高亮为中性 accent 混合，不使用 neon |
| Files（文件夹 rail / 网格 / 列表 / 缩略图 / 详情 / 搜索 / 回收站 / 笔记附件（只读）/ 上传 / 移动 / 引用） | 共享 UI 原语 + `views/files/files.css`（页面 / Modal）；FilePicker / Media Viewer 仍走旧 token 样式 | 共享 UI 原语 token（方角 / 红信号 / Light 反色） | `themes/ui/hangar.css`（原语）+ `hangar-ui.css`（FilePicker / Media Viewer / 附件行） | `themes/ui/retro-futurism.css`（原语）+ `retro-futurism-ui.css`（FilePicker / Media Viewer / 附件行） | `themes/ui/techwear.css`（原语）+ `techwear-ui.css`（FilePicker / Media Viewer / 附件行） |
| FilePicker（标题搜索 / 类型过滤 / 缩略图列表 / ImagePicker 网格 / 页脚 UPLOAD） | 共享 `UiModal` / `UiButton` / `UiSearchField` / `UiSelect` + `styles/file-picker.css`（filters / rows / grid） | 共享原语 token（方角 / 红信号 / Light 反色） | `themes/ui/hangar.css`（外壳 / 控件）+ `hangar-ui.css`（filters / rows / grid） | `themes/ui/retro-futurism.css`（外壳 / 控件）+ `retro-futurism-ui.css`（filters / rows / grid） | `themes/ui/techwear.css`（外壳 / 控件）+ `techwear-ui.css`（filters / rows / grid；仅主操作 `--tw-neon`） |
| Notes 多媒体（图片 / 原生视频 / 文件卡片 + 缩略图 / 边框 / 右键 DELETE） | 共享 token + `views/notes/notes.css` + Notes `.notes-menu` | 共享 token（方角 / 红信号 / Light 反色） | `hangar-ui.css`（去媒体边框 + 面板阴影 / 白纸文件卡 / 黑头条菜单） | `retro-futurism-ui.css`（1px 墨线 / 方角 / 红类型徽标 / 纸面菜单） | `techwear-ui.css`（hairline / bevel / 玻璃卡片 / 中性菜单；无 neon） |
| Notes Ditto Link（行内链接 / 块级卡片 / 完成勾选 / 悬停操作 / 插入选择器 / MISSING 态） | 共享 token + `views/notes/notes.css`（`notes-ditto-card*` / `notes-ditto-picker*`）；选择器外壳复用 `UiModal` / `UiInput`；卡片文字用 `--notes-theme-*` 快照，不随 TEXT OPACITY / BRIGHTNESS 变暗 | 共享 token（方角 / 红信号 / Light 反色；卡片不引入第四色） | 共享 token（白纸 / 6px / 软阴影由 token 成立；**token-only，无专属覆盖**） | 共享 token（纸面 / 方角 / 墨线由 token 成立；**token-only，无专属覆盖**） | 共享 token（玻璃 / bevel 由 token 成立；**token-only，不使用 `--tw-neon`**） |
| Notes Canvas（`.canvas` 画布 / 富文本卡片 + 图片 / 视频 / 公式 / 卡片 WYSIWYG 编辑与头部 WYSIWYG / SOURCE 开关 / 列表卡片行与行端口 / 行收纳按钮与 `(n)` 计数 / 四向端口 / 贝塞尔连线与箭头 / 折叠桩 / 浮动工具栏与撤销 / 重做按钮 / 文档引用节点与图片节点 / 引用文档与插入图片菜单 / 文档选择器（复用 `.notes-ditto-picker` 与 UiModal） / Canvas 设置 Modal） | 共享 token + `views/notes/notes-canvas.css`（文档卡片与图片节点用 `currentColor` / token） | 共享 token（方角 / 红信号 / Light 反色） | `hangar-ui.css`（白纸卡片 / 黑标题条 / 6px / 蓝色连线与箭头 / 软阴影工具栏；新卡片复用既有 node-body 材质） | `retro-futurism-ui.css`（纸面 / 1px 墨线 / 方角 / 硬偏移阴影 / 墨色连线，黑标题条；新卡片复用既有 node-body 材质） | `techwear-ui.css`（玻璃 + bevel / 中性连线与箭头，不使用 `--tw-neon`；新卡片复用既有 node-body 材质） |
| Notes Timeline（`.timeline` 主时间轴 / 首尾里程碑、区域与 TIMEPIN 端点 110% 延展 / 比例或固定间隔（日 / 周 / 2 周 / 3 周 / 月 / 3 月 / 半年 / 年）/ 水平或垂直方向 / 125% 基础缩放 + 原生滚动（不缩放画布）/ 工具栏 / 内容居中 / 水平方向禁用垂直滚动且滚轮横向滚动 / 里程碑卡片宽度可按时间间距压缩、高度随内容增长到上限，极限时文本省略号，冲突时只外移拉伸牵引线 / 里程碑重要级别（重要 = `--accent`、次重要 = `--warm`）/ 区域贴近时间轴的范围括号与外侧居中标题描述 / 同侧冲突节点只外移 / TIMEPIN 短虚线标题标记（自动「现在」/ 避让区域与节点 / 节点冲突时横向让路与斜线）/ 分割线开关与尺度（月 / 3 月 / 半年 / 年；月尺度末端 `YYYY年MM月`）/ 自适应或区间日期刻度 / 右键菜单 / 里程碑、区域与 TIMEPIN 编辑 Modal / 删除确认 / 空态 / 垂直 PDF 导出走固定浅色打印 token） | 共享 token + `views/notes/notes-timeline.css`（轴 / 刻度 / 卡片 / 点 / 连线 / 分割线 / 区域括号 / TIMEPIN 虚线用 `surface-raised` / `line-strong` / `accent` / `warm` / `text*`；节点牵引线保持垂直，TIMEPIN 虚线可旋转为斜线）；工具栏字段用 `UiSelect` / `UiButton`，其余 bar 走 token | 共享 token（方角 / 红信号 / Light 反色；工具栏 `UiSelect` / `UiButton` 走原语；重要 = accent 信号，次重要 = warm；**token-only，无专属覆盖**） | 共享 token（白纸卡片 / 软阴影由 token 成立；工具栏 `UiSelect` / `UiButton` 走 `hangar-ui.css`；复用 `.notes-menu` / `notes-modal` 材质；**无专属 Timeline 覆盖**） | 共享 token（纸面 / 墨线 / 方角由 token 成立；工具栏 `UiSelect` / `UiButton` 走 `retro-futurism-ui.css`；复用 `.notes-menu` / `notes-modal`；**无专属 Timeline 覆盖**） | 共享 token（玻璃 / bevel 由 token 成立；工具栏 `UiSelect` / `UiButton` 走 `techwear-ui.css`；复用 `.notes-menu` / `notes-modal`；**无专属 Timeline 覆盖，不使用 `--tw-neon`**） |
| Notes 侧边栏（第三列框架 / 宽度拖拽 / 嵌入 AI Chat / 会话 drawer / 镜像横幅 / Footer selectors） | 共享 token + `features/notes/sidebar/NotesSidebar.vue` + `AiChatShell.vue`；AI 内容复用 `AiChatPanel` scoped 材质 | 共享 token（方角 / 红信号 / Light 反色；**token-only，无专属覆盖**） | `hangar-ui.css`（6px 纸板 + 面板阴影 + 黑结构头 / SIDE PANEL + 嵌入 AI subheader 黑条；按钮 paper 色） | 共享 token（纸面 / 方角 / 墨线；**token-only，无专属覆盖**） | 共享 token（玻璃 / bevel / hairline；**token-only，不使用 `--tw-neon`**） |
| Notes 多 Panel（每个 Panel 一个文档 / 标题栏面包屑 + 保存态 + Wide + New Panel + 模式 + Panel Menu + 关闭按钮 / 文件树右键 `OPEN IN NEW PANEL` / 4 Panel 上限 / Panel 间 6px 无视觉分隔条的拖拽热区（仅 col-resize 光标、双击复位、最小 220px） / 宽度不足时尾部折叠为 `…` 条 / 独立卡片与焦点描边 / 文件树与侧栏各自独立边框） | 共享 token + `views/notes/notes.css`（`notes-panes` / `notes-pane` / `notes-pane-resizer` / `notes-pane-gap` / `notes-pane__collapsed` / `.notes-surface` 6px 间距）；不引入新颜色 | 共享 token（方角 / 红信号 / Light 反色；**token-only，无专属覆盖**） | 共享 token（白纸独立卡片 / 6px / 软阴影由 token 成立；**token-only，无专属覆盖**） | 共享 token（纸面独立卡片 / 方角 / 墨线由 token 成立；**token-only，无专属覆盖**） | 共享 token（玻璃独立卡片 / hairline / bevel 由 token 成立；**token-only，不使用 `--tw-neon`**） |
| Notes 文件树 Menu / 折叠窄栏 / Panel Menu（FILE TREE 头部 Menu；新建 / Saved Views / 搜索 / 刷新 / Zen / 设置；折叠后 36px 仅 Menu + 展开；Panel Menu 收纳 Export PDF / Show-Hide Outline） | 共享 token + `views/notes/notes.css`（`notes-tree-head` / `notes-tree-pane.is-collapsed` / `notes-menu`）；触发器为 `NotesMenuButton`，菜单复用 `.notes-menu` | 共享 token（方角 / 红信号 / Light 反色；**token-only，无专属覆盖**） | 复用 `.notes-tree-head` 黑头条 / `.notes-menu` 白纸 + 软阴影（`hangar-ui.css` 已覆盖，本轮无新增） | 复用 `.notes-tree-head` 黑结构条 / `.notes-menu` 纸面 + 方角 + 硬偏移（`retro-futurism-ui.css` 已覆盖，本轮无新增） | 复用 `.notes-tree-head` 玻璃条 / `.notes-menu` 玻璃 + hairline（`techwear-ui.css` 已覆盖，本轮无新增；不使用 `--tw-neon`） |
| Notes Saved Views（文件树 Menu 的 `SAVED VIEWS` 分组 / 模板行（标题 + 面板数 / ZEN / AI 徽标）/ 重命名与删除 / SAVE CURRENT VIEW… / Zen 栏保存按钮 / 覆盖与删除确认 Modal） | 共享 token + `views/notes/notes.css`（`notes-view-menu*`）；浮层外壳复用 Notes `.notes-menu`，Modal 复用 `NotesModal` | 共享 token（方角 / 红信号 / Light 反色；**token-only，无专属覆盖**） | 复用 `.notes-menu` 白纸 + 黑头条 + 软阴影 / 6px（`hangar-ui.css` 已覆盖，本轮无新增）；Modal 走 `ui-modal` | 复用 `.notes-menu` 纸面 + 1px 墨线 + 方角 + 硬偏移（`retro-futurism-ui.css` 已覆盖，本轮无新增） | 复用 `.notes-menu` 玻璃 + hairline（`techwear-ui.css` 已覆盖，本轮无新增；不使用 `--tw-neon`） |
| Notes 参考（正文上标 `[n]` / 文末生成的 `参考` 标题栏 / 参考条目 / 标题 + URL 对话框） | 共享 token + `views/notes/notes.css`；上标与 URL 用 `--accent`，列表用 `--line-strong` / `--text` / `--text-faint`，标题用 `--notes-editor-display-font`（**token-only，无专属覆盖**） | 共享 token（方角 / 红信号 / Light 反色；**token-only，无专属覆盖**） | 共享 token（参考列表是正文内容，不套面板黑头条；**token-only，无专属覆盖**） | 共享 token（纸面 / 墨线 / 方角；**token-only，无专属覆盖**） | 共享 token（玻璃 / hairline；**token-only，不使用 `--tw-neon`**） |
| Notes PDF 阅读器（工具栏 / 目录抽屉（原生书签 + 页面标题兜底，复用 `.notes-outline` 材质）/ 页码 / 缩放 / FIT W / FIT P / 懒加载页面画布 / 加载与错误态） | 共享 token + `views/notes/notes.css`（`notes-pdf*`）；页面画布固定白底，目录抽屉定位走 `notes-pdf__outline*`，其余走 `surface` / `line` / `text-*` / `accent` | 共享 token（方角 / 红信号；目录抽屉复用 `notes-outline` 的 Hangar 材质，**无新增覆盖**） | 共享 token（纸面 / 墨线 / 方角由 token 成立；目录抽屉只做定位，**token-only，无专属覆盖**） | 共享 token（玻璃 / hairline / bevel；目录抽屉只做定位，**token-only，不使用 `--tw-neon`**） |
| Notes PDF 引用（文件树虚拟行 / PDF 徽标 / `REFERENCE PDF HERE` 菜单项 / 树头取用按钮 / OS 拖入整树高亮） | 共享 token + `views/notes/notes.css`（`notes-tree-row__badge` / `notes-entry-icon--pdf` / `.notes-tree.is-file-drag`）；徽标与图标用 `--danger` 与 `--accent` 混合，不新增颜色 | 共享 token（方角 / 红信号 / Light 反色；**token-only，无专属覆盖**） | 共享 token（白纸树行 / 6px / 蓝色 accent 拖入描边由 token 成立；**token-only，无专属覆盖**） | 共享 token（纸面 / 1px 墨线 / 红色徽标由 token 成立；**token-only，无专属覆盖**） | 共享 token（玻璃 / hairline；**token-only，不使用 `--tw-neon`**） |
| Media Viewer（图片 FIT / 1–4× 缩放 / 视频 / 音频 / OPEN EXTERNALLY / Notes EXPAND + 双击 + 原生全屏热点） | 共享 `UiModal` + `styles/media-viewer.css`（舞台 / 工具 / footer） | 共享 `UiModal` + `scifi.css` 文件名 mono（Michroma 20px 过宽） | `themes/ui/hangar.css`（外壳）+ `hangar-ui.css`（工具 / 缩放 / 音频 / footer） | `themes/ui/retro-futurism.css`（外壳）+ `retro-futurism-ui.css`（工具 / 缩放 / 音频 / footer） | `themes/ui/techwear.css`（外壳）+ `techwear-ui.css`（工具 / 缩放 / 音频 / footer；无 neon） |
| Task / Project / Tag / Trash / Collection Modal；Project Modal 右侧 TASK TEMPLATE 面板与 VERSIONS 列表；New Task 的 VERSION 下拉（复用 fields / TodoSelect / TodoTagPicker） | 共享 | 共享 | `hangar-ui.css`（无边框表单 + 软阴影） | `retro-futurism-ui.css`（方角 / 1px 墨线 / 硬阴影） | `techwear-ui.css`（切角玻璃 / 软阴影） |
| Task dependencies（属性栏入口 / 管理 Modal / 选择器） | 共享 | 共享（`TodoSciFiView`） | `hangar-ui.css`（白板 / 黑头条 / 6px / 蓝色选中态） | `retro-futurism-ui.css`（纸面 / 墨线 / 红色选中） | `techwear-ui.css`（玻璃 / 中性选中态） |
| Task 紧凑属性栏 / TASK SETTINGS Modal / 日期弹层 / 里程碑标记 / TaskGroup 选择器 / Calendar Reminder | 共享 | 共享（`TodoSciFiView`） | `hangar-ui.css`（白板 / 黑头条 / 6px / 蓝色选中态） | `retro-futurism-ui.css`（纸面 / 墨线 / 红色信号） | `techwear-ui.css`（切角玻璃 / 中性信号） |
| Module Library / Settings | 共享 | 专属 | `hangar-pages.css` | `retro-futurism-pages.css`（黑标题条 / 白纸卡片 / 红图标块） | `techwear-pages.css`（玻璃卡片 / 中性图标块） |
| Settings center：常驻左侧导航 / Appearance / Commands / Configure / Data & Storage / System & About / Git modal | 共享 `styles/settings.css` + 语义 token；字号与控件高度不随主题缩小；Configure 复用 settings-card / settings-button，仅新增两列网格；Commands 行复用 `settings-command*` + `settings-badge`，只走 token（Business / Sci-Fi 与 1120 已验证；Hangar / Retro / Techwear / Studio 另有页面材质） | 共享面板 + SciFi shell；token 方角 / 红色 active / 黑色 panel head | `hangar-pages.css`（白板 / 黑头条 / 6px / 软阴影 / 蓝色主操作；nav active 淡蓝） | `retro-futurism-pages.css`（纸面 / 1px 墨线 / 黑头条 / 方角 / 红主操作 / hard shadow Modal） | `techwear-pages.css`（玻璃 / 2px 控制 / 中性 active 线 / 仅主操作 `--tw-neon`；Modal 切角） |
| Settings → Appearance → Interface font（BODY / MONO × FONT + FALLBACK + CLEAR） | 共享 `settings.css` 行布局 + `UiFontPicker`；只覆盖 UI `--font-body` / `--font-mono`，Notes 编辑器使用主题快照 | 共享 token（方角 / 单红信号） | `themes/ui/hangar.css`（白纸 / 软阴影 / 蓝色选中） | `themes/ui/retro-futurism.css`（纸面 / 墨线 / 方角 / 红选中） | `themes/ui/techwear.css`（玻璃 / hairline / 2px / 中性选中） |
| External panel window（Notes Draft）：38px Header / Body / 30px Footer | 共享 `styles/panel.css` + 语义 token；不加载 ThemeAtmosphere / 壁纸；不透明方形窗口，原生阴影、无外边框 | 共享 token（方角 / 单一强调色） | `hangar-ui.css`：黑标题条 + paper 文字 / 图标，无 header 边框；body / footer 仍为白纸 | 共享 token；纸面 / 墨线材质 | 共享 token；玻璃材质在 `--bg` 不透明底上合成，不显示壁纸 |
| External panel window（AI chat）：Header / session drawer / message body / input / approval / float toolbar | 共享 `styles/panel.css` + `AiChatPanel.vue` scoped 语义 token；唯一 glass 面板：Windows 11 Acrylic BrowserWindow（不设置 transparent，以保留原生圆角与阴影）+ `--ai-chat-panel-alpha` 只调 shell / body 背景，文字、header / footer 与内容保持不透明；Markdown 用 marked 且禁用 raw HTML；Provider / Model / Thinking 为自定义弹层并复用 `.ai-chat__context` 材质；WEB 为 Footer 内的两态开关；drawer 内 CONFIGURE 行复用抽屉行材质；composer 不画 focus ring；float toolbar 半透明 + backdrop blur | 共享 token（方角 / 红信号 / Light 反色） | `hangar-ui.css`（黑标题条 / 白纸 drawer / 6px / 软阴影 / 蓝选中 / 无边框输入 + 上向软阴影分隔；附件图与消息操作按钮同样无边框 + 软阴影；composer focus 无蓝环） | `retro-futurism-ui.css`（黑头条 / 纸面 / 1px 墨线 / 方角 / 硬阴影 / 红色主操作；composer focus 无红环；float 半透明纸面） | `techwear-ui.css`（玻璃 drawer / hairline / 2px / 中性选中 / 仅主操作与审批用 `--tw-neon`；composer focus 无描边；float 半透明玻璃） |
| External panel window（AI chat settings）：Header / 大标题 section / 字体行 / 字号滑杆 / AI tools 分段开关 / Panel 背景 alpha / footer | 共享 `styles/panel.css` + `AiChatSettingsPanel.vue` scoped token；section 组用 `--surface-raised` / `--line`，字体 / 滑杆 / 按钮原语来自 `themes/ui/*`；不加载 ThemeAtmosphere | 共享 token（方角 / 红信号 / Light 反色） | PanelShell 黑标题条 + 白纸组 / 6px / 软阴影；`themes/ui/hangar.css` 控件 | 纸面 / 1px 墨线组 / 方角；`themes/ui/retro-futurism.css` 控件 | 玻璃组 / hairline / 2px；`themes/ui/techwear.css` 控件，仅主操作 `--tw-neon` |
| Git cloud Settings 面板 / 连接 Modal / auth method cards / SSH public key / host key / NETWORK PROXY / Workspace CLOUD badge | 共享 token；面板先用语义 token 成立 | 共享 token（方角 / 红色主操作 / 方角输入） | `hangar-pages.css`（白板 / 黑头条 / 6px / 软阴影 / 蓝色主操作；Modal 同材质；public-key 代码块白纸；proxy input 方角） | `retro-futurism-pages.css`（纸面 / 1px 墨线 / 黑头条 / 方角 / 红主操作；Modal 硬偏移阴影；public-key 纸面；proxy input 墨线） | `techwear-pages.css`（玻璃 / 切角 Modal / 中性控制 / 仅主操作 `--tw-neon`；public-key 玻璃；proxy input 玻璃） |
| Module Shell | 共享 | 专属 | 共享 token | `retro-futurism-pages.css`（纸面 / 墨线 / 方角） | `techwear-pages.css` + token（切角玻璃面板 / 中性图标） |
| WorkerHub / Worker config / AI Console / Notice | 共享 `ai-*` scoped token；AI Console 的 CONFIGURES 列表 / 编辑器与 MCP SERVER 面板复用 `ai-panel` / `ai-field` / `ai-mini`，不写主题专用规则 | 共享 | `hangar-ui.css`（白板 / 黑头条 / 软阴影） | `retro-futurism-pages.css` + `retro-futurism.css`（纸面 / 黑头条 / 红色状态） | `techwear-pages.css` + `techwear.css`（玻璃 / 中性状态 / 红色异常） |
| Web Search 工具页（PROXY / LOCAL BROWSER / DEEPSEEK 子对象 / CHAIN / TEST） | 共享 `UiPanel` / `UiButton` / `UiInput` / `UiSelect` + 页面语义 token；**token-only，无主题专用规则** | 共享原语 token（方角 / 红信号 / Light 反色） | 共享原语 token（白纸 / 6px / 软阴影；无专属覆盖） | 共享原语 token（纸面 / 方角 / 墨线；无专属覆盖） | 共享原语 token（玻璃 / bevel；无专属覆盖，不使用 `--tw-neon`） |
| Local Server 工具页（LISTENER / endpoint / token / port / routes / recent requests） | 共享 `UiPanel` / `UiButton` / `UiInput` + `views/LocalServerView.vue` scoped 语义 token；**token-only，无主题专用规则** | 共享原语 token（方角 / 红信号 / Light 反色） | 共享原语 token（白纸 / 6px / 软阴影；无专属覆盖） | 共享原语 token（纸面 / 方角 / 墨线；无专属覆盖） | 共享原语 token（玻璃 / bevel；无专属覆盖，不使用 `--tw-neon`） |
| Message Box 设置页（profiles / appearance / behavior / position / recent / API） | 共享 `UiPanel` / `UiButton` / `UiInput` / `UiSelect` + `views/MessageBoxView.vue` scoped 语义 token；**token-only，无主题专用规则** | 共享原语 token（方角 / 红信号 / Light 反色） | 共享原语 token（白纸 / 6px / 软阴影；无专属覆盖） | 共享原语 token（纸面 / 方角 / 墨线；无专属覆盖） | 共享原语 token（玻璃 / bevel；无专属覆盖，不使用 `--tw-neon`） |
| Python Environment 工具页（BASE / ENV 状态卡、INITIALIZE / REPAIR / REBUILD、库列表与安装、pip 设置、操作日志） | 共享 `UiPanel` / `UiButton` / `UiInput` + `views/PythonEnvView.vue` scoped 语义 token；页面自身不写主题专用规则（token-only 决策，待逐主题截图验收） | 共享 token（方角 / 红信号 / Light 反色） | 原语材质由 `themes/ui/hangar.css` 承担；页面无模块覆盖 | 原语材质由 `themes/ui/retro-futurism.css` 承担；页面无模块覆盖 | 原语材质由 `themes/ui/techwear.css` 承担；页面无模块覆盖 |
| Scripts 模块（列表 rail / 信任徽标 / CodeMirror Python 编辑器 / 参数与环境变量 / 运行输出 / 批准声明） | 共享 `UiPanel` / `UiButton` / `UiInput` / `UiTextarea` + `views/scripts/ScriptsView.vue` scoped 语义 token；CodeMirror 高亮只用 `--text*` / `--accent` / `--danger`（token-only 决策，待逐主题截图验收） | 共享 token（方角 / 红信号 / Light 反色） | 原语材质由 `themes/ui/hangar.css` 承担；页面无模块覆盖 | 原语材质由 `themes/ui/retro-futurism.css` 承担；页面无模块覆盖 | 原语材质由 `themes/ui/techwear.css` 承担；页面无模块覆盖 |
| General Toolbar（划词浮层 / 动作栏 / 钉住结果窗口 / Settings → General Toolbar） | 共享 token + `styles/general-toolbar.css`：**默认独立中性配色**（`--gt-*`，同 Message Box 的独立外观决策），`followTheme` 打开后才改用主题 token；透明窗口 10px gutter、28px 中文文字胶囊、钉住结果窗口可拖拽；`shadow` 控制在 gutter 内；**未逐主题验证** | 共享 token（方角 / 红信号）：只有 `followTheme` 打开时才吃主题；独立配色仍是 7px 圆角，与 Sci-Fi 方角规则冲突，待收敛 | 共享 token：`followTheme` 时白纸材质由 token 成立，黑标题条未接入 | 共享 token：`followTheme` 时纸面 / 墨线由 token 成立，方角未接入 | 共享 token：`followTheme` 时玻璃材质由 token 成立，bevel / hairline 未接入 |

Task AI PENDING controls in Studio / Echo / Paper follow the same semantic tokens; Paper and Studio add the 2px chip radius to the new `.todo-ai-pending` chip. No other module-specific theme rules were added.

### Studio 覆盖（第六主题）

| Surface | Studio |
| --- | --- |
| Notes PDF 摘录（选区 `EXCERPT` / Markdown 摘录卡片 / 定位高亮） | 共享 `notes.css` + `themes/ui/studio.css`；token-only，12 / 6 / 2 圆角与 primary 选中 |
| Notes 集合与标签 | 共享 `notes.css` + `themes/ui/studio.css` + `studio-ui.css`；12 / 6 / 2 圆角与 primary 选中，本轮 token-only |
| Dashboard | 专属 `StudioDashboard.vue`：紧凑 Tasks tile / Notes 左入口 + 右最近文档 / 6 模块 Matrix / Settings / Files / AI / Workers 说明卡 / Library 条 |
| Header / Status / Command Palette / Theme popover | `studio.css` + token；近黑 / 纯白 chrome，扁平、无背景网格 |
| Tasks EDIT / KANBAN / VERSION / REPORT / STATS / GANTT / CALENDAR / LOOP / FLOW + 全部 Modal | 共享 Business 页面 + `studio-ui.css`；12px 卡片 / 6px 控件 / 2px 小按钮、soft primary 选中、accent 危险态、secondary 完成态；VERSION 版本块用 `surface-raised` 提升对比；REPORT 纸面与 24h 热力走 token |
| Notes（文件树 / 文件树 Menu / 折叠窄栏 / Panel Menu / WYSIWYG / SOURCE / 搜索 / 多媒体 / 参考 / Canvas / Timeline / Zen / Modal） | 共享 `notes.css` + `themes/ui/studio.css` + `studio-ui.css`；树 Menu / 折叠窄栏 / Panel Menu 复用 `.notes-menu` 与 12 / 6 / 2 圆角 token；参考列表 / 上标走共享 token；代码块 Light VS 经典 / Dark RefinedVS（背景随主题）；Zen 只保留 token 化拖拽条与阅读栏 |
| Notes 侧边栏 + 嵌入 AI Chat（第三列 / 会话 drawer / 镜像横幅 / Footer） | 共享 `notes.css` / `AiChatShell.vue` / `AiChatPanel.vue` token；12px 卡片 / 6px 控件 / 2px 小按钮，无模块专用覆盖 |
| Notes 批注（选区高亮 / 右侧批注栏 / 卡片 / 编辑 / 已解决） | 共享 `notes.css` + `studio-ui.css`；12px 卡片、2px 操作按钮、primary 选中与高亮 |
| Files（rail / 网格 / 列表 / 详情 / 回收站 / FilePicker / 笔记附件） | 共享原语 + `themes/ui/studio.css` + `studio-ui.css` |
| Module Library / Settings / WorkerHub / AI Console / Icon Pool | 共享页面 + `studio-pages.css`；设置导航、卡片、按钮与主题槽使用 Studio 材质 |
| Python Environment 工具页 | 共享页面 + `themes/ui/studio.css` 原语；12 / 6 / 2 圆角与三色 token；页面无模块专用覆盖 |
| Web Search 工具页 | 共享页面 + `themes/ui/studio.css` 原语；12 / 6 / 2 圆角与三色 token；页面无模块专用覆盖 |
| Local Server 工具页 | 共享页面 + `themes/ui/studio.css` 原语；12 / 6 / 2 圆角与三色 token；页面无模块专用覆盖 |
| Message Box 设置页 | 共享页面 + `themes/ui/studio.css` 原语；12 / 6 / 2 圆角与三色 token；页面无模块专用覆盖 |
| Scripts 模块 | 共享页面 + `themes/ui/studio.css` 原语；12 / 6 / 2 圆角与三色 token；CodeMirror 高亮走 token；页面无模块专用覆盖 |
| General Toolbar（划词浮层 / 动作栏 / 钉住结果窗口 / 设置页） | 共享 token + `styles/general-toolbar.css`；默认独立配色，`followTheme` 打开后走 Studio token；7px 胶囊圆角未接入 Studio 的 12 / 6 / 2 体系，**待收敛** |
| Settings → Appearance → Interface font | 共享行布局 + `UiFontPicker`；`themes/ui/studio.css` 的 6px / 12px / 2px 圆角与三色 token |
| Media Viewer / external panel | 共享 `UiModal` / `styles/panel.css` + Studio token；`panel/main.ts` 同时加载 `studio.css` / `themes/ui/studio.css` / `studio-ui.css`，Draft / AI chat 面板沿用 12/6/2 圆角与三色语义，Studio palette 通过 localStorage + `storage` 事件同步；舞台保持黑底，UNSAVED 状态在 Studio 下保持中性色而不是 secondary 绿 |
| AI chat external panel（Header / session drawer / message body / input / approval / float toolbar） | 共享 `styles/panel.css` + `AiChatPanel.vue` scoped token；Markdown 用 marked 且禁用 raw HTML；12px 卡片 / 6px 控件 / 2px 小按钮；Provider / Model / Thinking 弹层复用 `.ai-chat__context` 材质；WEB 为 Footer 两态开关；drawer CONFIGURE 行 6px；composer 无 focus ring；float toolbar 半透明 + blur |
| AI chat settings external panel（header / numbered sections / font picker / ranges / AI tools segmented switch / footer） | 共享 PanelShell + `UiFontPicker` / `UiRange` / `UiButton` + `AiChatSettingsPanel.vue` token；12px 组 / 6px 控件 / 2px 小按钮；组底走 studio token；不加载 ThemeAtmosphere |
| Notes browser external panel（PanelShell / browse-only tree / NotesDocumentPane） | 复用 `notes.css`、`NotesDocumentPane` 与 `styles/panel.css` 的 Studio token 和 12 / 6 / 2 圆角；没有新增主题规则；尚未加入 `qa:panel:themes`，待人工检查七主题与 1120×720 |

### Echo 覆盖（第七主题）

| Surface | Echo |
| --- | --- |
| Notes PDF 摘录（选区 `EXCERPT` / Markdown 摘录卡片 / 定位高亮） | 共享 `notes.css` + `themes/ui/echo.css`；方角、hairline 与洋红信号 token-only |
| Notes 集合与标签 | 共享 `notes.css` + `themes/ui/echo.css` + `echo-ui.css`；方角、hairline 与洋红选中左线，本轮 token-only |
| Dashboard | 专属 `EchoDashboard.vue`：`BEYOND / HUMAN` Anton hero、coordinate / signal / orbit 遥测卡、真实 OPEN / OVERDUE / DONE / COMPLETE、TASK FOCUS / SYSTEM MODULES / ARCHIVE 三面板、hazard + barcode footer；1120 收掉 orbit / ARCHIVE / footer |
| Header / Status / Command Palette / Theme popover | `echo.css`：黑场 chrome + 方角 + hairline；信号点 / 选中左线 / focus 走 `#ba466b`，小号文字提亮到 `#cf6083` |
| Tasks EDIT / KANBAN / VERSION / REPORT / STATS / GANTT / CALENDAR / LOOP / FLOW + 全部 Modal | 共享 Business 页面 + `echo-ui.css`；方角面板、2px 洋红选中左线、约 8% 选中 tint、mono 标签、Anton 页面标题 / 统计数字；KANBAN OVERDUE / TODAY 继续走 `--danger` / `--accent`；REPORT 热力走 accent，纸面方角 |
| Notes（文件树 / 文件树 Menu / 折叠窄栏 / Panel Menu / WYSIWYG / SOURCE / 搜索 / 多媒体 / 参考 / Canvas / Timeline / Zen / Modal） | 共享 `notes.css` + `themes/ui/echo.css` + `echo-ui.css`；树 Menu / 折叠窄栏 / Panel Menu 复用 `.notes-menu` 的方角与 hairline；参考列表 / 上标走共享 token；方角独立面板、洋红树行选中、mono chrome、Anton 文档标题；代码块 Light VS 经典 / Dark RefinedVS（背景随主题）；正文 contenteditable 不画 focus ring |
| Notes 侧边栏 + 嵌入 AI Chat | 共享 `notes.css` / `AiChatShell.vue` / `AiChatPanel.vue` token + `echo-ui.css`；方角 drawer / 气泡 / context 弹层；主发送与审批用 `--accent-fill` |
| Notes 批注（选区高亮 / 右侧批注栏 / 卡片 / 编辑 / 已解决） | 共享 `notes.css` + `echo-ui.css`；方角卡片与操作按钮、洋红高亮与选中左线 |
| Files（rail / 网格 / 列表 / 详情 / 回收站 / FilePicker / 笔记附件） | 共享原语 + `themes/ui/echo.css` + `echo-ui.css`；方角卡片 / 预览 / picker，rail 选中 2px 洋红左线 |
| Module Library / Settings / WorkerHub / AI Console / Icon Pool | 共享页面 + `echo-pages.css`；设置导航、卡片、主题槽、Worker / AI 面板方角化，选中走洋红 tint + 左线 |
| Python Environment / Web Search / Local Server / Message Box / Scripts | 共享原语 + `themes/ui/echo.css`；token-only，无模块专用规则；CodeMirror 高亮只走语义 token |
| General Toolbar（划词浮层 / 动作栏 / 钉住结果窗口 / 设置页） | 共享 token + `styles/general-toolbar.css`；默认独立配色，`followTheme` 打开后走 Echo token；方角与洋红信号未接入，**待收敛** |
| Settings → Appearance → Interface font | 共享行布局 + `UiFontPicker`；`themes/ui/echo.css` 的方角与洋红 focus；Echo swatch 走 `#060607 / #ba466b / #e9e4db / #514c47` |
| Media Viewer / external panel | 共享 `UiModal` / `styles/panel.css` + Echo token；`panel/main.ts` / `message-box/main.ts` 加载 `echo.css` / `themes/ui/echo.css` / `echo-ui.css`；舞台保持黑底，Draft / AI chat 面板方角化 |
| Notes browser external panel（PanelShell / browse-only tree / NotesDocumentPane） | 复用 `notes.css`、`NotesDocumentPane` 与 `styles/panel.css` 的 Echo 方角 / hairline；没有新增主题规则；尚未加入 `qa:panel:themes`，待人工检查七主题与 1120×720 |
| Notes Zen | 共享 token + `echo.css` / `echo-ui.css`；Zen 只保留 token 化拖拽条与阅读栏，不复制页面 |

Echo 是 dark-only 主题，`npm run qa:echo` 覆盖 main 1440×920 全表面、1120×720 Dashboard + Tasks、Notes 1440×920；它不会渲染其他主题。`qa:themes` / `qa:notes` 已把 Echo 加入 allow-list，未来全量门禁可以覆盖，但单主题开发时只跑 `qa:echo`。

Files 页面、三个 Modal、Media Viewer 外壳与 FilePicker 的材质已由 `src/renderer/src/styles/ui.css` + `themes/ui/*.css` 承担；上表 Files 行中的旧选择器只保留 FilePicker 的 filters / rows / grid、Media Viewer 的舞台 / 工具 / 缩放 / footer。迁移验收使用逐像素对照（排除顶部时钟）：25 张截图中 18 张完全一致，其余为文字抗锯齿 / 背景模糊噪声（Media Viewer footer 为亚像素文本差异，布局与 bbox 一致；FilePicker 4/5 张 0 diff，Hangar 最大 5/255）。

已知边界：Hangar 的 Module Shell 仍复用共享页面；Retro-Futurism 的 Module Shell 只做了表面覆盖，没有复制布局；Techwear 与 Studio 的 Module Shell 也是表面覆盖。Hangar、Retro-Futurism 与 Techwear 的 WorkerHub / AI Console 都已做材质覆盖，不再依赖共享 token 的基础外观；Studio 通过 token + `studio-pages.css` 覆盖共享页面。

Techwear 现在已覆盖 Dashboard、Header / Footer、全部 TODO 模式 / Modal、Library / Settings center / Workspace Data / Cloud Sync / Git cloud（HTTPS / SSH auth cards、public key、host key、NETWORK / PROXY）/ Module Shell / WorkerHub / AI Console / Icon Pool。矩阵描述的是最终的中性切角玻璃材质，不再保留旧的绿色面板标准。
Local Server 工具页是 token-only 页面，已用本地六主题 smoke 截图（1440×920）检查；尚未加入 `qa:themes` / `qa:module` 的 capture group。页面只组合 `UiPanel` / `UiButton` / `UiInput`，不写主题专用规则。
Message Box 设置页同样是 token-only 页面，已用六主题 1440×920 + Hangar 1120×720 截图检查；尚未加入正式 capture group。Message Box 窗口本身由 profile 驱动（背景 / 文字 / 强调色不来自主题），`baseTheme` 只提供字体 fallback，因此不做六主题窗口材质覆盖；translate / alarm / 自定义渐变三张窗口截图用于验收。
General Toolbar 是工具层浮层：窗口透明、用 `showInactive` 出现（点击动作时才会激活窗口，因为 Windows 会吞掉不可激活窗口的 mouse-down），默认使用独立中性配色（与 Message Box 一致），`followTheme` 打开后才读主题 token。材质全部在 `styles/general-toolbar.css`，窗口保留 10px 透明 gutter 给阴影，阴影超出会被窗口边缘裁掉；钉住的结果窗口复用同一套变量，可拖拽、只由关闭按钮收起。它不在任何截图矩阵里——工具栏只在真实选区后出现，验收用设置页的 `PREVIEW` 按钮固定在鼠标位置弹出，再切换 Appearance 的独立 / 跟随主题与深浅色，并用「翻译」动作检查结果窗口的钉住 / 拖拽 / 重译位置不变；七个主题的方角 / 黑标题条 / 玻璃材质收敛仍待实机截图。
Notes 的七个主题由 `qa:notes` 单独验证，不进入 `qa:themes` 的 TODO fixture；它的材质覆盖写在 `hangar-ui.css` / `retro-futurism-ui.css` / `techwear-ui.css` / `studio-ui.css` 的 Notes 段，基础结构在 `views/notes/notes.css`。Notes 侧边栏 / 嵌入 AI Chat 目前没有独立 QA surface，按新表面人工检查七主题与 1120×720；Hangar 的纸板 / 黑结构头在 `hangar-ui.css`，其余主题走共享 token；后续接入 `qa:notes`。图片 / 视频 / 文件卡片、右键菜单与 `EXPAND` 按钮使用 `multimedia` / `multimedia-menu` surface，Media Viewer 自身使用 `media-viewer` / `media-viewer-video` surface，空笔记的光标列、表格编辑与 `/` 插入菜单使用 `empty-note-caret` / `table-editing` / `slash-menu` surface。Techwear 的全局 `:focus-visible` 绿色轮廓不能落到 Notes 正文 contenteditable 上，`techwear-ui.css` 需要显式把 `.notes-prose` 的 outline 置空。
Files 的七个主题由全量 `qa:themes` 覆盖（library / details / media viewer / search / trash）；基础结构在 `views/files/files.css`，材质覆盖写在 `hangar-ui.css` / `retro-futurism-ui.css` / `techwear-ui.css` / `studio-ui.css` 的 Files 段。
FilePicker 的七个主题由 `qa:notes` 的 `file-picker` surface 覆盖；基础结构在 `styles/file-picker.css`，材质覆盖写在对应 `*-ui.css` 的 FilePicker 段；Studio 的原语材质在 `themes/ui/studio.css`。ImagePicker 模式复用同一套材质，Notes 图片入口已接入。
Media Viewer 的基础结构在 `styles/media-viewer.css`，Hangar / Retro-Futurism / Techwear / Studio 的材质覆盖写在对应 `*-ui.css` 的 Media viewer 段；Sci-Fi 的显示字体修正在 `scifi.css`。它是工具层 Modal，不属于任何模块的页面表面。
Tasks KANBAN 是刻意保留的 bespoke 视图：列 / 卡 / 虚线 `+` tile 的结构与悬停 / 拖拽 / 空列状态都在 `TodoKanbanView.vue`，Hangar / Retro-Futurism / Techwear / Studio 的材质分别写在对应 `*-ui.css` 的 KANBAN 段；没有强行套共享原语。1440×920 与 1120×720 都有基线，1120 下六列保持 `minmax(200px, 1fr)` 并横向滚动，这是有意的响应式行为。

CALENDAR 同样是 bespoke 视图：月份网格、日期格、右侧选中日详情都在 `TodoCalendarView.vue`。Retro-Futurism 的 `.calendar-toolbar` 是 ink 黑底，因此月份导航按钮、月份标题和 hint 必须用 paper 系列颜色（hover 用红色），不能沿用 ink 字；1440×920 与 1120×720 都有基线。

Tasks FLOW 的画布 / 节点 / 连线 / 时间线保持 bespoke；选中节点后的 TASK DETAIL 属性面板是表单，TITLE / PRIORITY 已使用 `UiInput` / `UiSelect`，其余只读信息 / tags / dependencies / COMPLETE / FIXED 保持原有结构。属性面板有独立 QA surface `tasks-flow-inspector`（1440×920 + 1120×720 基线），不要把它和整张 FLOW 画布混在一起判断。

Tasks GANTT 没有原生表单字段：SCOPE 是 `TodoSelect`，FROM / TO 是 `TodoDatePicker`，LENGTH / presets 是看板自己的分段按钮；左表 / 时间轴 / bars / 依赖线全部保持 bespoke。1440×920 与 1120×720 的基线覆盖七主题；不要为了共享原语覆盖率硬换这些控件。

Tasks STATS 是纯只读图表页：热力图、三张指标板、项目活动 / 排名都由数据驱动，没有表单控件可迁。Retro-Futurism 的 `.stats-board__head` 是 ink 黑底，首列标题必须显式使用 paper，因为 base scoped 的 `span:first-child` 比主题 head 规则更具体；1440×920 与 1120×720 都有基线。

Tasks VERSION 是新的 bespoke 视图：左侧 backlog、纵向时间轴、版本块与拖拽吸附、BRIEF / NORMAL / DETAIL 三种绘制模式（BRIEF 只画版本号与描述）、同侧碰撞下移与 SVG 斜线连接、NEW VERSION 表单、NEW TASK 入口与点击版本块打开的 DETAIL 抽屉都在 `TodoVersionView.vue`，布局计算在纯函数 `version-timeline.ts` 与视图的估算布局里。左栏与属性栏都可收纳成 36px 竖向 mono 条；属性栏有 FLOATING（浮层，点其它区域关闭）与 DOCKED（第三张卡片，常驻可收纳）两种渲染模式，由 stage bar 上的单个 Toggle 切换，DOCKED 时 Timeline 会被两侧挤窄。DOCKED 面板沿用左栏的卡片材质：Hangar 是 `hg-paper` + `hg-shadow-panel`，Retro-Futurism 是墨线 + `rtf-paper` 无阴影，Techwear 是 KANBAN 列同款 `--tw-glass` 磨砂玻璃 + hairline，版本块同样走这层玻璃，Business / Sci-Fi / Studio / Echo 走 `line` + `radius-card`；切换按钮在三个专属主题里分别走无边框蓝开启态 / 方角红开启态 / neon 描边。时间轴有七档密度（DAY 48px/天、3 DAY 30px/天、WEEK 12px/天、MONTH、QUARTER、HALF YEAR、YEAR）；版本块与 DETAIL 抽屉按 TaskGroup 分组，分组数据来自纯函数 `version.ts` 的 `todoVersionTaskSections`，抽屉里每个分组标题都是拖拽放置目标，行首把手可把 Task 移到别的分组或 ROOT。DETAIL 抽屉的任务行带一个完成 / 重开开关（28×16），Business / Sci-Fi / Studio 走语义 token；Hangar 是无边框 + `hg-soft-2` 白纸底 + 蓝色开启态，Retro-Futurism 是方角 + 1px 墨线 + 红色开启态，Techwear 是 2px 圆角 + hairline + 中性 fill（不用 neon）。分组标题在 Business / Sci-Fi / Studio / Echo 走 `font-body`（块内 12px/600、抽屉 13px/600，都大于 11–12px 的任务行）+ `line` hairline + 6% `text` tint，drop 态用虚线 `accent` outline；抽屉空闲时只渲染有任务的分组，拖拽时若 ROOT 没有任务会出现一条 `MOVE TO ROOT` 虚线投放行，走 `line-strong` / `accent` token。Hangar 是 `hg-soft-2` 软阴影块，Retro-Futurism 是方角墨线 + `rtf-paper-lo`，Techwear 是 hairline + 中性 fill，三者的 drop 态 outline 仍然可见。七个主题共用这套结构；Hangar / Retro-Futurism / Techwear 的纸板 / 黑结构头 / 墨线 / 玻璃材质写在对应 `*-ui.css` 的 VERSION 段，Studio 与 Sci-Fi 走 token + scoped 样式。Business / Studio 的版本块使用 `surface-raised` 与背景区分；Hangar 的 VERSION 按钮（刻度、NORMAL / DETAIL、NEW VERSION / NEW TASK、表单按钮、DETAIL 操作）一律无边框。VERSION 还没有自动截图 capture group，验收时至少看 Business / Sci-Fi 的 1440×920 与 1120×720。

阶段 E 之后，TODO 主题文件里仍保留 `.todo-*` / `.collection-modal*` / `.task-settings*` / `.dep-modal*` 材质规则：它们仍服务 EDIT / KANBAN / CALENDAR / LOOP / FLOW / GANTT / STATS / VERSION 的 bespoke 结构。已删除的只有不再命中的选择器（`.task-settings__field select`、`.gantt-grid`、`.tag-template-modal__section-head`、`.todo-date-picker__panel`、`.todo-date-focus-banner`）。不要在没有字段材质归一化的前提下把剩余规则当“重复”整体删掉。

这次 TODO 模块化的行数、selector 与 QA 成本对比写在 [THEME-MIGRATION-COST.md](THEME-MIGRATION-COST.md)；它同时说明了“新表面成本下降”和“新主题成本下降有限”这两个不同结论。

新增视图时，如果选择“只靠 token”而不加 `-ui.css`，请在矩阵中明确写出，而不是默默略过。

## 给 AI 的阅读约定

根目录 `AGENTS.md` 已把本文件列为 UI 改动的必读项。每次让 AI 做 UI 任务时，建议在需求开头加一句：

> 先读 `AGENTS.md`、`docs/THEME-DESIGN.md` 和对应主题 CSS，再改代码；完成后跑 `npm run qa:themes` 并说明七个主题的处理（Studio / Echo 可单独跑 `npm run qa:studio` / `npm run qa:echo`）。

如果新的 AI 工具不自动读取 `AGENTS.md`，就把这句作为固定前置指令；本文件是项目内的单一事实来源，不依赖某一次会话的记忆。
