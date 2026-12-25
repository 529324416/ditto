# Ditto

**个人桌面工作台：任务、笔记、文件与脚本。**

[English](README.md) · **简体中文**

Ditto 是一个本地优先的桌面应用，把日常会用到的几个小工具收进同一个窗口：
任务管理、Markdown 笔记、资产库、Python 脚本和 AI 助手。它面向个人使用设计——
没有账号，也没有托管服务；内容保存在你自己选择的 Workspace 文件夹里。界面提供
八套可切换主题。

> Ditto 是个人项目，仍在持续开发中；界面和数据格式可能随版本变化。

![Business 主题的 Ditto 仪表盘](docs/screenshots/main.png)

## 功能

- **任务** — Project、分组、标签、依赖、里程碑、供外部 AI 筛选的待完成标记、项目版本与循环任务（含可累积的每日增量）；
  EDIT / 看板 / 版本路线图 / 工作日报（7 天可滚动时间轴、168 小时热力与可选 AI 复盘）/
  统计 / 甘特图 / 日历 / Loop / Flow 九种视图。
- **版本路线图** — Project 内的版本号、release notes 与可选到期日；按天吸附的时间轴支持
  DAY / 3 DAY 到 YEAR 的七档密度、BRIEF / NORMAL / DETAIL 绘制模式、拖拽排期，任务按
  TaskGroup 分组（未分组归入 ROOT，可在抽屉里拖拽改组、也可在分组标题上直接新建任务），
  以及不用离开路线图就能完成 / 重开、编辑与复制任务，或直接删除版本（只清空任务的版本关联）
  的详情抽屉；抽屉底部可通过 `GENERATE CHANGELOG` 让 AI 按 tag 分组合并版本任务生成
  更新日志，支持切换 Provider / Model 与中文 / English 重新生成并写入版本描述；
  再次打开时只显示已有日志，点击 REGENERATE 才会重新生成。
- **笔记** — 原生 Markdown 文件树，支持多文档 Panel 并排（最多四个，同一篇也可两处查看，
  宽度可拖拽，把树行拖到 Panel 标题栏即可在左右新建 Panel）、把资产库 PDF 作为树行引用、
  可选中文字的只读 PDF 阅读（带目录抽屉）、可把所选文本写入当前 Markdown 并可回跳定位源区域的 PDF 摘录、
  带行内代码 / 公式快捷键的 WYSIWYG 与源码双模式、KaTeX、
  代码高亮（新建代码块默认沿用上次使用的语言）、图片 / 视频 / 文件附件、单篇笔记内的查找 / 替换（回车跳到匹配并聚焦文字），
  以及 Obsidian 兼容的 `.canvas` 画布（支持直接插入图片节点和可点击跳转的文档引用节点），
  全图片 Canvas 选区复制后可直接粘贴到 Markdown WYSIWYG / SOURCE，复用原 Files 资产引用，
  另有 Markdown 参考：正文上标引用按首次出现自动编号，
  文末生成不可直接编辑的参考列表；命名的保存视图可一键恢复 Panel 组合、宽度、编辑模式、
  Zen 与 AI 侧栏，保存时也可以通过下拉菜单覆盖已有视图。FILE TREE 标题栏用 Menu
  收纳保存视图、新建、搜索、刷新、Zen 和 Notes 设置，折叠后只保留 Menu 与
  展开按钮组成的窄栏；每个 Panel 标题栏提供 New Panel、侧栏开关，并用 Menu 收纳导出 PDF
  与 Markdown 单篇大纲开关；Markdown 选中文字后会出现浮动 `COMMENT` 按钮，可对任意选区添加纯文本批注，批注显示在编辑区
  右侧批注栏（由 Panel 标题栏的独立开关控制，区分未解决 / 已解决），保存在独立隐藏
  JSON sidecar 中而不是 Markdown 正文，AI 读取文档时会一并返回并可添加 / 编辑；
  垂直 Timeline 也可分页导出 A4 PDF。Ditto `.timeline`
  文件把里程碑节点渲染到一根由首尾里程碑、区域
  或时间标记日期推导、前后各扩展 5% 的主时间轴上，支持水平 / 垂直方向、比例 / 固定间隔渲染
  模式、范围括号贴近时间轴且居中标题 / 描述放在外侧的时间区域（冲突的里程碑只
  向外拉伸牵引线，不再横向平移或改用斜线）、为里程碑让路的短虚线时间标记（新建
  Timeline 自带一个「现在」标记）、里程碑的「重要 / 次重要」标记、可开关且
  按 月 / 3 个月 / 半年 / 年绘制的分割线，以及右键创建；里程碑卡片可以压缩宽度、
  在高度上限内随内容增高（到极限后用省略号简化文本），整个视图按 125% 显示，
  超出视口时使用正常滚动（水平方向禁用垂直滚动，滚轮直接横向滚动；固定间隔模式
  额外提供 2 周 / 3 周尺度）。
- **集合与标签** — 可将文件夹标记为「集合」，点击后在当前 Panel 内打开卡片导航列，
  右侧继续显示当前文档，其他 Panel 仍可正常浏览文档；子文件夹以可进入的文件夹卡片
  呈现，Canvas / Timeline / PDF 以类型占位卡片参与集合并可打标签。每个文档的标签
  跟随文档：Markdown 写入开头 YAML frontmatter（WYSIWYG 隐藏、SOURCE 可编辑），
  Canvas / Timeline 写入各自 JSON，PDF 引用写入引用元数据；收藏、状态和普通标签
  共用同一套标签索引与跨文件夹标签视图（系统标签保留 `___systag___` 前缀）。
  卡片支持筛选、排序、多选、批量打标签 / 收藏 / 移动 / 删除、拖到文件树文件夹，
  以及用现有 Panel 并排打开多个文档。文件夹集合 rail 顶部提供 A / B 模式切换
  （A 为默认）：B 在当前 rail 内进入子文件夹，A 在右侧打开嵌套的文件夹 rail
  （最多六层）。右键单击文档卡片会切换其复选框选中状态，不会打开系统右键菜单。
- **浮动窗口** — 草稿浮窗、AI 会话浮窗与 Notes 浏览器都是独立且始终置顶的窗口。
  Notes 浏览器把只用于浏览切换的 Notes 文件树与完整的 Markdown / Canvas /
  Timeline / PDF 文档视图放在一起，让第三份文档可以放到另一块屏幕；可从 FILE
  TREE 标题栏的窗口按钮、Notes Menu 或命令面板的 `Notes panel` 打开。
- **文件** — 内容寻址的资产库，带缩略图、共享 FilePicker、稳定的 `files/ref`
  引用和回收站；相同内容只存一份、只列一条，从笔记插入的图片 / 视频进入隐藏的
  笔记附件区并提供只读查看入口，不会占满资产库；移除笔记里的引用后附件会自动清理。
- **脚本** — 存放在 Workspace 里的 Python 脚本，可部署为带全局快捷键的命令；
  已批准的脚本可调用本地 MessageBox API。
- **AI 工具** — 本地 / 远程模型对话（首轮完成后自动命名会话）、联网搜索、
  面向外部客户端的 MCP 路由、媒体查看器、KaTeX 公式渲染与自动跟随的 thinking
  流，以及阅读 PDF：助手可以读取你在笔记里正在看的那一页和选中的文字。
  Canvas 会作为 JSON Canvas 文档读取（包含全部节点与连线、文档引用的标题与路径、
  可供助手查看的图片引用），并可通过需审批的节点级工具修改；`.timeline` 文件会
  以结构化文档读取 / 比较差异，并可通过需审批的工具添加 / 修改 / 删除里程碑、
  区域与时间标记；Markdown 读取会附带该笔记的批注，AI 也可以添加、编辑、标记
  已解决或删除批注。
- **本地服务** — 只绑定 127.0.0.1 的 HTTP 端点与 Bearer token；MCP、消息盒与 ditto CLI 是第一批路由。
- **消息盒** — 通过 Local Server API 创建的可配置多窗口弹窗；翻译卡片、闹钟等可以同时存在。
- **划词工具栏** — 在任意应用里选中文字（包括 Ditto 内部）后在选区旁弹出动作栏；
  取词链路已打通（原生可访问性 API + 可选剪贴板兜底，Ditto 内部走 DOM 选区），
  复制与翻译已是真实动作（翻译使用你自己的百度翻译 APPID / 密钥，在 设置 → 翻译 配置），
  解释会打开独立的轻量 AI 对话窗口（临时会话，不进入默认 AI 会话列表，关闭后丢弃），
  搜索会用 Electron 内置 Chromium 打开搜索引擎结果页。剪贴板兜底默认关闭，
  只有手动开启后选区抓取才会临时改写剪贴板。结果、解释与搜索窗口始终保持在最上层。
- **主题** — Business、Sci-Fi、Hangar、Retro-Futurism、Techwear、Studio、Echo、Paper。
  Paper 是明 / 暗双模式的纸面制图主题：无组件边框、软阴影、单规格 24px 网格；
  暗色模式保留暖纸隐喻，用暖炭纸面与亮纸对比块。

## 截图

| 仪表盘 / Sci-Fi | 任务 / Hangar |
| --- | --- |
| ![Sci-Fi 主题的仪表盘](docs/screenshots/dashboard-scifi.png) | ![Hangar 主题的任务页](docs/screenshots/todo-hangar.png) |
| **笔记 / Hangar** | **文件 / Business** |
| ![Hangar 主题的笔记页](docs/screenshots/notes-hangar.png) | ![Business 主题的文件页](docs/screenshots/business-dark-files-library.png) |
| **AI 控制台 / Hangar** | **任务设置 / Hangar** |
| ![Hangar 主题的 AI 控制台](docs/screenshots/ai-console-hangar.png) | ![Hangar 主题的任务设置](docs/screenshots/tasks-details-hangar.png) |
| **仪表盘 / Echo** | **任务 / Echo** |
| ![Echo 主题的仪表盘](docs/screenshots/dashboard-echo.png) | ![Echo 主题的任务页](docs/screenshots/todo-echo.png) |

## 快速开始

### 环境要求

- Node.js `^20.19.0` 或 `>=22.12.0`，以及 npm
- 主要开发和打包目标是 Windows 10 / 11

### 开发模式

```bash
npm install
npm run dev
```

开发配置写入仓库根目录的 `.ditto-data/`。如果安装时 Electron 二进制没有自动
下载：

```bash
node node_modules/electron/install.js
```

### 构建

```bash
npm run typecheck   # 可选：类型检查
npm run build       # 生产构建，输出到 out/
npm run start       # 预览生产构建
```

生成 Windows 安装包：

```bash
npm run dist:win
# 或使用批处理入口：
build.bat            # 使用 package.json 里的当前版本
build.bat -v 0.1.2   # 先设置版本，再打包
```

`-v` / `--version` 会先更新 `package.json` 与 `package-lock.json`，因此应用元数据、安装包文件名和
`release/Ditto-<version>-Setup.exe` 都使用指定版本；不传参数则使用 `package.json` 中的版本。

打包会先准备内置 Python base，然后依次执行类型检查、生产构建和
electron-builder。产物为 `release/Ditto-<version>-Setup.exe`（NSIS，x64，
per-machine）：安装程序为所有用户安装，并且始终要求管理员权限（UAC）。
安装包未签名，首次运行时 Windows SmartScreen 可能提示未知发布者。

### ditto CLI

仓库还提供一个无额外依赖的 Node CLI，把当前 Workspace 开放给本地 AI 代理：

```bash
npm link        # 在仓库根目录执行一次
ditto --help
ditto project list --json
```

它要求 Ditto 正在运行且 Local Server 已启用；`Ditto CLI` 路由默认开启，可在
设置 → Local Server 中切换。当前提供 TODO 工具以及 Notes 的读取 / 差异 / 编辑命令
（Timeline 文件支持读取 / 差异 / 添加 / 修改 / 删除）；
命令与连接方式见
[docs/tools/ditto-cli.md](docs/tools/ditto-cli.md)。

## 技术栈

Electron 45 · Vue 3 · TypeScript · Vite / electron-vite · Tiptap · CodeMirror 6 ·
KaTeX · wireclaw

## 开发文档

架构与模块文档见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)；面向贡献者与
AI 编码助手的工程约定见 [AGENTS.md](AGENTS.md)。

## 作者

**王子饼干（PrinceBiscuit）**

## 许可证

[MIT](LICENSE)
