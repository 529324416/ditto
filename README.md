# Ditto

Ditto 是一个给自己用的个人杂项桌面软件：Electron + Vue 3 + TypeScript。

- **载体界面**：窗口、Dashboard、模块路由、主题引擎。
- **工具层**：Workspace、JSON 文档、文件、媒体查看器、AI、通知、命令系统等跨模块能力。
- **功能层**：当前真实模块是 Tasks / TODO、Notes / Markdown、Files / 资产库与 Scripts / 脚本。

> 开发前请先读 [AGENTS.md](AGENTS.md)、[架构索引](docs/ARCHITECTURE.md) 与 [主题设计逻辑](docs/THEME-DESIGN.md)。架构按四层拆成四个文档文件夹（`docs/desktop/`、`docs/tools/`、`docs/modules/`、`docs/workers/`），按需阅读对应文档即可。[TODO.md](TODO.md) 只是未来事项清单，确认需求前不要直接实现。

## 快速开始

```bash
npm install
npm run dev
```

如果 Electron 二进制没有自动下载：

```bash
node node_modules/electron/install.js
```

| 命令 | 用途 |
| --- | --- |
| `npm run typecheck` | 主进程 + 渲染进程类型检查 |
| `npm test` | 全量纯逻辑单元测试（tsc + node:test） |
| `npm run test:module -- tasks` | 只跑一个模块的单元测试（`tasks` / `notes` / `files`） |
| `npm run test:studio` | 只跑 Studio 主题单测（registry + token CSS） |
| `npm run qa:module -- tasks` | 六主题 × 单模块截图（`dashboard` / `tasks` / `settings` / `files`） |
| `npm run qa:studio` | Studio 单主题门禁：明暗 × 全表面 1440，Dashboard / Tasks 1120，Notes 明暗 |
| `npm run qa:studio:palette` | Studio 三主题色配置 smoke（改色 / 派生文字色 / 持久化 / reset） |
| `npm run qa:studio:notes-dashboard` | Studio Dashboard 最近 Notes 列表 + 点击打开 Notes smoke（Notes fixture） |
| `npm run qa:repository` | Project Repository 功能 smoke（建文件夹 / 改状态 / 删文件夹） |
| `npm run qa:notes` | Notes 专用六主题截图门禁（独立 fixture） |
| `npm run qa:notes:mode` | Notes WYSIWYG / SOURCE `Ctrl+/` 切换 smoke |
| `npm run qa:themes` | 全量六主题门禁；共享层改动或发布前使用 |
| `npm run qa:flows` | 真实界面行为回归 |
| `npm run qa:panel` | 外部面板单功能检查（打开、置顶、自动保存、OPEN IN NOTES） |
| `npm run qa:panel:themes` | 外部面板专用六主题截图（不是全项目门禁） |
| `npm run qa:ai` | AI 会话浮窗实机门禁（Session 树 / 流式 / 工具读写 / `notes_view_image` / 模型与 Workspace 切换 / 导出与 Folder cloud） |
| `npm run qa:ai:themes` | AI 会话浮窗六主题截图（composer 焦点态 + Provider 弹层） |
| `npm run qa:ai:configure` | DittoAIConfigure 实机 smoke（默认配置 / 记忆 Provider 与 Model / 思考选项 / 抽屉切换 / CRUD） |
| `npm run qa:ai:configure:themes` | Configure 表面六主题截图（AI Console + 聊天抽屉） |
| `npm run build` / `npm run start` | 生成 / 预览生产产物 |
| `npm run python:fetch` | 下载并校验 Python 内置 base 到 `vendor/python-env/`（打包前执行，已存在时跳过） |

- 开发模式的 Chromium profile 写到项目根目录 `.ditto-data/`，方便隔离和清理。
- Electron QA 使用 `DITTO_QA_DISPLAY_INDEX=1`（2 号屏）；`--width` / `--height` 可补最小窗口截图。
- 截图与报告写在 `devlog/screenshots/`，属于本地产物，不进 git。

## 当前能力

| 模块 | 状态 | 概要 |
| --- | --- | --- |
| **Tasks / TODO** | 已实现 | Project / Collection、Project Repository Modal（仓库文件树 / 拖拽 / Project active-idle-archived 状态，左侧 Project 栏只显示 active；含 IN PROGRESS 任务的项目使用强调底色与 IN PROGRESS 标记）、tag 模板与筛选、Project 任务模板（默认组 / 优先级 / tags / 相对到期日）、任务依赖、里程碑、软完成 `IN PROGRESS` 状态（不进入 AI Helper 总结）、回收站、批量操作；`EDIT` / `KANBAN` / `STATS` / `GANTT` / `CALENDAR` / `LOOP` / `FLOW` 七种模式；EDIT 双击任务行打开 TASK SETTINGS 细节；FLOW 右键拖拽平移；LOOP 每日 06:00 刷新且完成实例不计入当天完成总量；健康度纳入任务日期改动次数；记住当前 Workspace 上次所在的浏览视图（随 `todos.json` 保存与同步），← / → 循环切换视图，Dashboard 的 Tasks / Today Brief 入口统一直接进入并沿用该视图；AI 今日建议独立写入 `todo-brief.json`。 |
| **Notes** | 已实现 | `<workspace>/notes/` 原生 Markdown 文件树；FileTree 多选（`Shift` 选择可见行范围、`Ctrl/Cmd` 追加 / 取消单个条目）；Tiptap WYSIWYG + CodeMirror SOURCE（`Ctrl+/` 切换）；Zen 沉浸模式（`F11` 进入 / `Esc` 退出，只保留编辑器、极窄拖拽条与退出按钮）；PDF 导出（A4 浅色打印样式，图片 / KaTeX / 表格 / 代码块保留，视频不导出）；Visual Studio 经典 Light / RefinedVS OLED 深色代码配色（全量 highlight.js 语言；深色代码块背景 / 边框跟随主题；代码块右上角 COPY / 可搜索语言菜单；无语言代码块固定 plaintext、不自动识别；Ctrl+A 限制当前代码块；回车按语言规则自动缩进）、KaTeX、文件图标、主题化字体选择器与按角色 fallback / 字号 / 文字透明度与颜色亮度 / Tab、Wide mode、浮动大纲；格式工具栏与 `/` 插入菜单可分别关闭；块级 / 行内公式原地编辑；自动保存与 mtime 冲突；WYSIWYG / SOURCE 切换、切换笔记与离开页面保留滚动位置；直接粘贴剪贴板图片（先导入 Files，再插入 `files/ref`，不写 base64）；图片 / 视频 / 文件附件，双击媒体、`EXPAND` 或视频原生全屏按钮打开 Media Viewer；图片 / 视频可 `COPY` 到系统剪贴板（图片按原始尺寸转 PNG，视频写成系统文件列表）；支持从 Files / 系统拖拽或粘贴多媒体到 WYSIWYG 与 Canvas；外部草稿浮窗（`Ctrl+Alt+N`）复用 Tiptap 编辑器，支持历史草稿、自动保存、置顶、草稿目录配置与 `OPEN IN NOTES`；全局搜索（顶部搜索按钮 / `Ctrl+Shift+F`，异步流式返回文件分组与匹配词）；右侧栏框架（AI Chat 内嵌，与独立 AI Panel 同会话镜像；Zen / Canvas 显示、宽度可拖拽、不自动收起文件树）。另支持 Obsidian 兼容的 `.canvas` JSON 画布：富文本卡片（所见即所得编辑 + `/` 插入菜单，标题 / 列表 / 表格 / 代码 / 链接 / KaTeX / 图片 / 视频）、列表卡片（可增删的行 + 行级端口，可整块折叠或按行收纳子树）、四向端口连线、三次贝塞尔曲线、缩放（固定档位 25–250%，100% 精确回滚）与 minimap、SNAP 网格吸附、框选多选、卡片改尺寸、节点复制粘贴（`Ctrl/Cmd+C` / `V`，支持多选与内部连线；节点右键 COPY、画布右键 PASTE CARDS；复制内容落在当前鼠标位置）、`Ctrl/Cmd+D` 复制选中节点、撤销 / 重做（200 步）、右键删除连线 / 收缩下游子树、独立的 Canvas 设置。 |
| **Files** | 已实现 | 独立资产库：内容寻址 blob + 清单虚拟树；缩略图（PNG / JPEG / WebP / GIF / AVIF / 视频首帧 / PDF）、拖拽、FilePicker、回收站、引用扫描、`files/ref` 稳定引用、多选（Shift 连选 / Ctrl 切换）与批量移动 / 删除；双击 / `OPEN` 媒体进入 Media Viewer；FilePicker 图片网格支持方向键 / Enter，页脚可直接上传新文件；Notes 粘贴的系统剪贴板图片也会先进入 Files（`origin: 'paste'`）；单文件 2 GB、工作区 50 GB、回收站 30 天。 |
| **Scripts** | 已实现 | `<workspace>/scripts/` 脚本树 + 本机信任账本：托管脚本（Ditto 保存源码，也可导入 `.py`）与链接脚本（只引用本机文件）；CodeMirror Python 编辑器、参数 / 工作目录 / 环境变量 / 超时；用 Ditto 自带 Python venv 运行，输出、退出码与运行历史；来自同步 / 导入的脚本默认 `UNKNOWN`，需勾选风险声明后才能运行；`CHECK IMPORTS` 报出缺失第三方库；`DEPLOY TO COMMANDS` 后进入命令面板，可在 Settings → Commands 绑定 App / System 快捷键。 |
| **Tools** | 已实现 | AI Console（`#/tools/ai`，wireclaw Provider：Ollama / DeepSeek / MiniMax / Qwen；附件存储目录可配置并迁移；`MCP SERVER` 面板启动 loopback Streamable HTTP + bearer token，向外部 AI 客户端暴露只读工具面）、Web Search（`#/tools/web-search`，工具层独立配置：LOCAL BROWSER 与 DEEPSEEK 两个可选 provider，输出 `web_search` / `web_fetch`，供 AI 会话、MCP 与后续 Hot 资讯共用）、AI 会话浮窗（`Ctrl/Cmd+Alt+A`，Session 文件树 / 收藏过滤 / 右键重命名与删除 / Markdown 消息 / 工具卡参数摘要 / 工具审批 / 图片附件与 `notes_view_image` / Provider 与 Model 切换 / Token 统计；可与 Notes 右侧栏同会话镜像，发送侧是唯一 controller，另一侧运行中只读并禁用停止 / 审批；独立设置面板可调消息字体 / fallback / 字号、磨砂玻璃开关与 Panel 背景半透明（Windows 11 Acrylic；文字保持不透明），并与 Footer 的 `WEB` 开关共享联网工具许可）、DittoAIConfigure（系统提示 / 工具范围 / 权限 / 思考与等级；会话保存配置快照，新会话沿用上次 Provider 与 Model）、Icon Pool（`#/tools/icons`）、Media Viewer（工具层 Modal；打开视频时暂停内联播放，同一窗口只播放一个视频）、外部面板子系统（无边框独立窗口）；Python Environment（`#/tools/python`：内置 base + 用户手动初始化 / 修复 / 重建 `<userData>/python/env` venv、pip 库安装与卸载、操作日志；pip 安装隔离本机 `pip.ini`）；WorkerHub（`#/workers`）管理后台 Worker。 |
| **Commands** | 已实现 | 工具层命令注册表：内置命令由模块声明、不可删除；`Ctrl+K` 面板、导航 / 主题 / 模块命令统一列表；Settings → Commands 支持按标题 / id / 关键词过滤，录制 / 清除 / 恢复默认键位、`APP` / `SYSTEM` 范围切换；系统级快捷键经 `globalShortcut` 在隐藏到托盘时仍生效。脚本命令由 Scripts 模块部署后动态出现，可绑定 App / System 范围。 |
| **Workspace** | 已实现 | `LOCAL` / `GIT CLOUD` 两种模式；Folder cloud、模块导入导出、备份恢复、`.ditto` ZIP v2；Git cloud 云端覆盖 + 本地备份。 |

- **Ditto Link（内部链接）**：任务 / Project / 笔记 / 文件 / 文件夹 / 脚本都有内部地址 `ditto://<module>/<kind>/<id>`；上述位置都能 `COPY LINK`，粘进 Notes 后是带下划线的内部链接——点任务切到 EDIT 并选中，点笔记直接打开，点文件打开所属文件夹并选中，点脚本切到该脚本。`/` → `Ditto 内容` 可按目标插入**块级卡片**（独占一行，任务卡可直接勾选完成；笔记卡在头部下方展示正文前 200 字，Project 卡展示任务列表，超出 200px 滚动并可在卡片上折叠），卡片与行内链接可互转，卡片可用 `↑` / `↓` 或抓手拖动排序；源码里卡片是 `ditto-card` 围栏 + 一行链接。细节见 [docs/tools/ditto-links.md](docs/tools/ditto-links.md)。

- **跳转栈**：标题栏 `←` / `→`（或 `Alt+←` / `Alt+→`，可在 Settings → Commands 改）在模块、Tasks 的 Project / 浏览视图、Notes 文档之间后退 / 前进；和浏览器一样，后退后再跳转会丢弃前进历史，历史只在本次会话内保存。细节见 [docs/desktop/navigation.md](docs/desktop/navigation.md)。

- **Web Search**：`#/tools/web-search` 是独立的工具层页面，`web_search` / `web_fetch` 由 main 进程的 `WebSearchService` 提供，默认 `LOCAL BROWSER (Bing) → DEEPSEEK`，失败自动降级并在 `attempts` 里保留每个 provider 的错误。本地引擎支持 Bing / Google / DuckDuckGo / Baidu；DuckDuckGo 先走 Lite 再回退 HTML。`PROXY` 支持 `SYSTEM` / `DIRECT` / `MANUAL`；本地隐藏浏览器与 DeepSeek 共用 `persist:ditto-search` session，手动代理同时覆盖两个 provider 和 `web_fetch`。查询原样透传 `site:` / `-site:` / 引号，Bing 按查询语言切 `en-US` / `zh-CN` market；网络错误重试一次；每个搜索独占一个隐藏窗口并在抽取后校验页面 URL 的 query；带操作符或事实类（日期 / 人口 / 统计 / 发布）的查询优先 DeepSeek，并对 `site:` / `-site:` / 引号做结果校验；英文 Bing 落到 `cn.bing.com` 时回退，英文查询会过滤 CJK / 日文 / 韩文结果（`site:` 指定中文站点时除外）；浏览器结果还要过版本号 / 事实数字 / 首页占比 / 查询词覆盖率的相关性门槛，不过门槛才回退 DeepSeek。结果按规范 URL 去重、默认只回 snippet（事实类查询自动带 DeepSeek summary，`detail: true` 可强制其他查询带）。隐藏窗口使用独立 `persist:ditto-search` 分区，`SHOW BROWSER WINDOW` 可手动过验证码；`web_fetch` 拒绝 loopback / 私有地址。配置在 `<userData>/web-search.json`（provider 链 / 本地引擎 / DeepSeek 子对象 / proxy），不进入 AI Provider 配置；旧布局升级时把 `settings.json` 的 `webSearch` 与 `ai/config.json` 的搜索 key 一次性迁入，之后完全独立。细节见 [docs/tools/web-search.md](docs/tools/web-search.md)。

- **MCP Server**：AI Console → `MCP SERVER` 启动只绑 `127.0.0.1` 的 Streamable HTTP MCP server，外部 AI 客户端（Claude Desktop / Cursor 等）用 bearer token 连接；当前只暴露 `readOnlyHint` 工具（Notes 读 / diff / 图片 + `web_search` / `web_fetch`），`notes_replace` 等写入工具在 Ditto 内确认流程落地前不出现。配置与 token 在 `<userData>/mcp.json`，不进入 Workspace / `.ditto` / App `ditto-config`。细节见 [docs/tools/mcp-server.md](docs/tools/mcp-server.md)。

数据契约、IPC、同步状态机与各模块完整行为按层拆分，从 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) 索引入口进入 `docs/desktop/`、`docs/tools/`、`docs/modules/`、`docs/workers/`。

## 截图

| Dashboard / Sci-Fi | Tasks / Hangar | Notes / Hangar |
| --- | --- | --- |
| ![Dashboard](docs/screenshots/dashboard-scifi.png) | ![Tasks](docs/screenshots/todo-hangar.png) | ![Notes](docs/screenshots/notes-hangar.png) |

| Files / Business | Media Viewer / Notes | Task Settings / Hangar |
| --- | --- | --- |
| ![Files](docs/screenshots/business-dark-files-library.png) | ![Media Viewer](docs/screenshots/notes-media-viewer-video-business.png) | ![Task Settings](docs/screenshots/tasks-details-hangar.png) |

| Notes `/` insert menu / Business | Notes insertion settings / Business |
| --- | --- |
| ![Slash menu](docs/screenshots/notes-slash-menu.png) | ![Notes settings](docs/screenshots/notes-settings-insertion.png) |

## 主题

当前开放六套主题；其余五套作为代码检查点保留，不出现在切换器、设置页或命令面板中。

| 主题 | 模式 | 设计概要 |
| --- | --- | --- |
| **Business** | Dark / Light | 默认编辑式卡片、低对比中性表面、细边框。 |
| **Sci-Fi** | Dark / Light | 黑白 HUD + 单支信号红；方角、点阵、切角与微缩标注。 |
| **Hangar** | Light only | 白色装甲板 + 近黑结构条 + 85% 灰面 + 软灰阴影，单一 `#0066ec` 强调色。 |
| **Retro-Futurism** | Light only | 做旧纸底 + 纯黑结构 + 信号红；Anton 标题、mono 参数、1px 制图线。 |
| **Techwear** | Dark only | 暗色装甲板 + 磨砂玻璃 + 可替换背景；中性 `--accent`，`--tw-neon` 只用于主操作与少量激活指示。 |
| **Studio** | Dark / Light | 圆角扁平商务风；近黑 / 纯白底、无网格、12px 卡片 / 6px 控件 / 2px 小按钮三级圆角；primary 蓝、accent 珊瑚、secondary 薄荷三色；深色 Notes 文本区域为无 hue 中性灰阶（正文约 70%），其余 UI 保持原色。 |

- 单模式主题由 `sanitizeSettings` 强制落到支持的模式；Hangar 还受 `HANGAR_THEME_ENABLED` 总开关控制。
- Studio 的三主题色可在 Settings → Appearance → `STUDIO PALETTE` 按当前明暗模式调整；柔色 / hover / focus / 文字色自动派生。颜色只保存在本机 `localStorage`，不写入 Workspace、备份或 `.ditto`，但会随 App `ditto-config` 导出 / 导入。
- Settings → Appearance → `INTERFACE FONT` 可分别覆盖界面 `BODY` / `MONO` 字体，并各配一个 fallback；设置不跟随主题切换，清除后回到当前主题字体。Notes 正文 / 代码与主题艺术标题不受影响。偏好保存在 `<userData>/settings.json`，随 App `ditto-config` 导出。
- Studio Dashboard 是紧凑 12 列网格：Tasks tile + 左右两个独立 Notes panel（workspace 入口 / 最近 5 个文档）+ Module Matrix + Settings / Files / AI / Workers + Library；点击最近文档直接打开对应 Notes 文件。
- 共享 UI 原语层：`src/renderer/src/ui/` 提供 Panel / Header / Button / Search / Segmented / NavRow / Card / Modal / Input / Select / FontPicker，基础材质在 `styles/ui.css`，主题材质在 `themes/ui/<theme>.css`。Files 页面、三个 Modal、Media Viewer 外壳、FilePicker 与六个 Notes Modal 已迁移；新模块直接组合原语，主题 CSS 不再为原语表面写模块专用规则。Studio 的原语材质在 `themes/ui/studio.css`，工作流与页面材质分别在 `themes/studio-ui.css` / `studio-pages.css`。
- TODO Modal 开始迁移：New Task Modal、Project Modal、Collection Modal、Tag Template Modal、Trash Modal、Task Settings Modal、Dependency Modal 与 Global Search Modal 使用 `views/todo/TodoModal.vue`（`UiModal` 薄包装）+ `views/todo/todo.css` 布局层；New Task 表单控件已迁到 `UiInput` / `UiSelect` / `UiTextarea`，字段材质暂留 `todo.css`；EDIT 视图右栏 TITLE / GROUP NOTES / PRIORITY 与 LOOP 编辑器的 TITLE / NOTES / PROJECT / TASK GROUP / PRIORITY / START DATE / INTERVAL / DAY OF MONTH 也已使用这些原语；行、卡、筛选条、模式切换与只读视图仍保留 bespoke 布局，按批次推进。KANBAN / CALENDAR 已按 bespoke 视图处理并补 1440×920 / 1120×720 基线（CALENDAR 修复了 Retro-Futurism 黑色 toolbar 的月份导航对比度）；FLOW 的属性面板 TITLE / PRIORITY 已使用 `UiInput` / `UiSelect`，画布 / 节点 / 连线仍保持 bespoke，并新增 `tasks-flow-inspector` surface；GANTT 已按 bespoke 视图审计并补 1440×920 / 1120×720 基线（SCOPE / FROM / TO 本就用 `TodoSelect` / `TodoDatePicker`）；STATS 是纯只读图表页，已补基线并修复 Retro-Futurism stats board 黑标题条首列文字对比度。阶段 E 已清理可证明 dead 的 TODO 主题选择器，`test:module -- tasks` 186/186、当时 `qa:themes` 五主题 × 33 surfaces 全部通过；剩余 1c（类型切换 / footer 按钮）与字段材质归一化属于可选后续。
- 每个主题的材质规则、Surface 覆盖矩阵与新增页面检查表见 [docs/THEME-DESIGN.md](docs/THEME-DESIGN.md)；主题世代与回滚细节见 [docs/THEME-GENERATIONS.md](docs/THEME-GENERATIONS.md) 与 [主题系统](docs/desktop/theme-system.md)。
- Techwear 的自定义背景是本机 UI 偏好（`localStorage`），Techwear 默认壁纸与应用级 wallpaper 偏好不进入 Workspace。

## 数据与工作区

```text
<Workspace>/
  workspace.json
  modules/
    todos.json
    todo-health.json
    todo-brief.json
  notes/                  # 原生 Markdown 树 + .ditto/notes.json
  ai/
    sessions/             # wireclaw Session 树 + .ditto/sessions.json
      <group>/<sessionId>.json
  scripts/                # Scripts 模块树（不是模块文档）
    .ditto/scripts.json   # 脚本定义（schema 1）
    <scriptId>/
      main.py             # 托管入口 + 同目录 helper 文件
  files/
    .ditto/files.json     # schema 2
    blobs/<2 hex>/<sha256>
    lfs/<2 hex>/<sha256>
  .wireclaw/              # AI 附件（wireclaw）；默认根，第一版不参与同步/导出
    <sessionId>/
      <sha256>
      <sha256>.json
  backups/
```

- Workspace 就是一个用户选择的文件夹，文件夹名即 Workspace 名；registry 在 `<userData>/workspaces/registry.json`。
- Tasks / Notes / Files / Scripts 相对独立：Tasks 与健康度是 JSON 文档，Notes 是原生 Markdown 文件，Files 是内容寻址资产库，Scripts 是脚本定义 + 代码树；AI Session 是 `ai/sessions/` 下的原生 JSON 树。它们都随 Workspace 导出与云同步移动（`.wireclaw` 附件除外）。
- `.ditto` 导出为 ZIP v2（`workspace.json` + `modules/` + `notes/` + `ai/sessions/` + `files/` + `scripts/`）；模块导入支持 Merge / Replace，写入前会备份。
- Folder cloud 使用增量目录快照；Git cloud 采用云端覆盖 + 本地备份，`files/lfs` 中 >5 MB 的对象走 Git LFS。
- AI provider 配置、Web Search 配置（`<userData>/web-search.json`，含本地浏览器 / DeepSeek / 代理）、DittoAIConfigure、Worker 配置 / 日志、界面字体、MCP server 配置与 token（`<userData>/mcp.json`）、外部面板 bounds / 置顶、窗口状态、Python 环境（`<userData>/python`）与脚本信任账本 / 链接 / 运行历史（`<userData>/scripts`）在 `<userData>`；Techwear 自定义背景、Studio 三主题色、AI 对话外观 / 联网开关与 Notes 侧栏布局是本机偏好。它们都不进入 Workspace 或 `.ditto`（Web Search 配置目前不随 `ditto-config` 导出；MCP token 不导出）。
- Scripts 的信任是按内容指纹记账的本机数据：从同步 / 导入到达的脚本为 `UNKNOWN`，需在页面里批准后才能运行或部署为命令；链接脚本的绝对路径也只保存在本机，不进入 Workspace。
- AI 附件默认位于 `<workspace>/.wireclaw/<sessionId>/<sha256>`；AI Console → `ATTACHMENT STORAGE` 可改到本机文件夹，换目录会复制并校验旧文件后删除旧目录。第一版 `.wireclaw` 不进入 Git cloud、Folder cloud 或 `.ditto` 导出。
- AI Session 存在 `<workspace>/ai/sessions/<group>/<sessionId>.json`，随 `.ditto`、Folder cloud 与 Git cloud 同步；文件内含 Ditto envelope 与 wireclaw `SessionData`，不含 API Key。
- Settings → DATA → Configure 可分别或整体导出 / 导入 App（主题 / 界面字体 / 壁纸 / Techwear 背景 / Studio 三主题色）、WorkerHub（Worker + AI Provider / API Key + DittoAIConfigure）与 Notes / Tasks / Files 的模块配置；格式为 `ditto-config` JSON，包含明文 API Key，不包含任何 Workspace 文档或用户内容。

## 测试与验证

三层验证都不引入运行时依赖：

- **单测**：`npm run test` 运行全量；`test:module -- notes` 80 条（10 个文件，含 Notes 搜索 10 条与共享 Media Viewer 6 条）、`test:module -- files` 28 条、`test:studio` 3 条（主题 registry / settings / token CSS）。
- **主题 QA**：`npm run qa:module -- <module>` 只跑一个模块的六主题；Notes 使用自己的 `qa:notes` 与 notes-only fixture，不读取 TODO 数据。全量 `qa:themes` 只在共享层改动、发布前或明确要求时运行；Studio 可用 `npm run qa:studio` 单独验收。
- **行为回归**：`npm run qa:flows` 驱动真实界面，覆盖 Modal、完成态、筛选、拖拽、Project、图标池、tag 等流程。外部面板使用 `npm run qa:panel` 单功能检查与 `npm run qa:panel:themes` 面板专用六主题截图；两者都不等同于全项目主题门禁。AI 会话浮窗使用 `npm run qa:ai`：在独立 fixture 上驱动 Session 树（含删除）、真实流式、工具读写审批、`notes_view_image`、Provider / Model 与 Workspace 切换，以及 `.ditto` 导出 / 导入与 Folder cloud push / pull（原生对话框与回收站通过 QA 专用 `DITTO_QA_*` 钩子旁路，未设置时行为不变）；面板材质用 `npm run qa:ai:themes` 在六主题下单独截图。Notes 右侧栏与 AI 双宿主目前有六主题空态截图、1440×920 / 1120×720 挂载 smoke、同 session 双宿主 smoke 与运行中镜像只读 / controller stop smoke；Zen / Canvas 与完整流式对话留作人工验收。Notes 滚动记忆与剪贴板图片粘贴目前也由本地 smoke 验证，尚未接入 `qa:notes`。DittoAIConfigure 的数据路径用 `npm run qa:ai:configure` 验证，AI Console 与聊天抽屉的配置表面用 `npm run qa:ai:configure:themes` 覆盖六主题。独立的 Web Search 页面（`#/tools/web-search`）与 AI Console 的 `MCP SERVER` 面板目前没有独立截图脚本，按新 surface 人工检查六主题。
- QA 失败会以非 0 退出并记录 renderer error；完整 harness、fixture 与截图清单见 [QA harness](docs/desktop/qa-harness.md)，单测层见 [testing](docs/desktop/testing.md)。
- Scripts 与 Python 环境目前只有 `typecheck` / `build` 与手动验收，还没有单元测试文件、截图 capture group 或 fixture；接入方式见 [TODO.md](TODO.md)。

## 应用行为与快捷键

- 关闭窗口只隐藏到托盘；左键托盘恢复，右键菜单提供 `Show Ditto` / `Quit Ditto`。
- 记录上次窗口尺寸与最大化状态（不记录位置），保存在 `<userData>/window-state.json`。

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl + K` | 打开全局命令面板 |
| `Ctrl + Alt + N` | 显示 / 隐藏 Notes 草稿浮窗（系统级；可在 Settings → Commands 修改） |
| `Ctrl + Alt + Shift + N` | 新建草稿并打开 Notes 草稿浮窗（系统级） |
| `Ctrl + Alt + D` | 显示 / 关闭 Ditto（系统级；窗口已聚焦时再次按下隐藏到托盘；可在 Settings → Commands 修改） |
| `Ctrl + Shift + F` | Notes 全局搜索（仅 Notes 模块内） |
| `Alt + ←` / `Alt + →` | 后退 / 前进（跳转栈；可在 Settings → Commands 修改） |
| `F11` | Notes Zen 沉浸模式（`Esc` 退出） |
| `Ctrl + Shift + L` | 在支持双模式的皮肤中切换明暗 |
| `Ctrl/Cmd + Z` | 撤销当前模块 / 视图的最近一次操作（焦点在输入框或编辑器内时交给编辑器自身） |
| `← / →` | Tasks 内循环切换浏览视图（输入框 / 下拉 / 弹层打开时不触发） |
| `Ctrl/Cmd + Shift + Z`（或 `Ctrl + Y`） | 重做当前模块 / 视图的最近一次撤销 |
| `Esc` | 关闭命令面板 / 主题面板 / 当前 Modal |

Undo 是工具层的 `tools/undo.ts`：Notes 的 `.canvas` 画布使用 200 步快照栈；Tasks 的每个浏览模式（EDIT / KANBAN / CALENDAR / LOOP / FLOW / GANTT / STATS）各有一条独立序列，FLOW 的节点拖动不会在 EDIT 或 KANBAN 中被撤销。Notes 的 `.canvas` 内另有 `/` 插入菜单与 `Esc` 取消编辑 / 关闭菜单。

## 安全基线

- `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`；渲染层只通过 preload 暴露的 `window.ditto` 访问主进程能力。
- 外部链接只允许 http(s)，统一走 `shell.openExternal`。
- 文档 / Notes / Files 的路径与文件名逐段校验，写入走临时文件 + rename，删除走系统回收站；渲染层不接触宿主绝对路径。
- AI Key、Worker 配置 / 日志、窗口状态在 `<userData>`；Techwear 自定义背景、Studio 三主题色、AI 会话外观 / 联网开关与 Notes 侧栏宽度 / 开关在 localStorage。它们都不进入 Workspace 或 `.ditto`。
- MCP server 只绑定 `127.0.0.1`，使用 `<userData>/mcp.json` 中的 bearer token；只暴露 `readOnlyHint` 工具，`notes_replace` 等写工具在 Ditto 内确认流程落地前不开放。
- Git cloud 的 HTTPS token 与生成的 SSH private key 用 `safeStorage` 加密；imported key 只存路径；Host key 首次连接需确认。
- 生产构建通过自定义 `ditto://` 协议加载资源，避免 `file://` 下的 ES Module / CORS 限制。

## Windows 分发

- `build.bat`（等价于 `npm run dist:win`）依次执行 `python:fetch` → `typecheck` → `electron-vite build` → `electron-builder --win nsis --x64`。Python base 通过 `extraResources` 进入安装包，运行时不再下载。
- 输出 `release/Ditto-0.1.0-Setup.exe`，目标 Windows x64 per-user NSIS；安装包未签名，SmartScreen 可能提示未知发布者。
- 安装 / 升级不改变 `appId = dev.ditto.desktop`；卸载保留 `%APPDATA%/Ditto`，Workspace 文件夹由用户自行管理。

## 进一步阅读

- [AGENTS.md](AGENTS.md)：开发入口、UI / 主题门禁与模块级验证规则。
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)：架构索引入口，只做分层路由与阅读指引，不含细节。
- `docs/desktop/`：桌面载体层——窗口 / 托盘、主题系统、Workspace 数据层与导入导出、Folder / Git cloud、IPC 与安全边界、测试与 QA harness、分发。
- `docs/tools/`：工具层——AI Console、DittoAIConfigure、AI Session / Chat、Web Search、MCP Server、wireclaw 缺口清单、Icon Pool、Media Viewer、外部链接、Undo、命令系统、Python 环境、外部面板。
- `docs/modules/`：模块层——Tasks / Notes / Files / Scripts 各自的文档。
- `docs/workers/`：Worker 层——WorkerHub 与 TODO AI Helper。
- [docs/THEME-DESIGN.md](docs/THEME-DESIGN.md)：六主题材质规则与 Surface 覆盖矩阵。
- [docs/THEME-GENERATIONS.md](docs/THEME-GENERATIONS.md)：主题世代与回滚记录。
- [TODO.md](TODO.md)：尚未完成的未来事项（确认后再动手）。
- `devlog/`：每个开发会话一个 `YYYYMMDDHHmm.md`，记录最终的重要改动。

## License

MIT
