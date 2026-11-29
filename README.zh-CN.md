# Ditto

**个人桌面工作台：任务、笔记、文件与脚本。**

[English](README.md) · **简体中文**

Ditto 是一个本地优先的桌面应用，把日常会用到的几个小工具收进同一个窗口：
任务管理、Markdown 笔记、资产库、Python 脚本和 AI 助手。它面向个人使用设计——
没有账号，也没有托管服务；内容保存在你自己选择的 Workspace 文件夹里。界面提供
六套可切换主题。

> Ditto 是个人项目，仍在持续开发中；界面和数据格式可能随版本变化。

![Business 主题的 Ditto 仪表盘](docs/screenshots/main.png)

## 功能

- **任务** — Project、分组、标签、依赖、里程碑与循环任务；EDIT / 看板 / 日历 /
  甘特图 / 统计 / Loop / Flow 七种视图。
- **笔记** — 原生 Markdown 文件树，WYSIWYG 与源码双模式，支持 KaTeX、代码高亮、
  图片 / 视频 / 文件附件，以及 Obsidian 兼容的 `.canvas` 画布。
- **文件** — 内容寻址的资产库，带缩略图、共享 FilePicker、稳定的 `files/ref`
  引用和回收站。
- **脚本** — 存放在 Workspace 里的 Python 脚本，可部署为带全局快捷键的命令；
  已批准的脚本可调用本地 MessageBox API。
- **AI 工具** — 本地 / 远程模型对话、联网搜索、面向外部客户端的 MCP 路由，
  以及媒体查看器。
- **本地服务** — 只绑定 127.0.0.1 的 HTTP 端点与 Bearer token；MCP 与消息盒是第一批路由。
- **消息盒** — 通过 Local Server API 创建的可配置多窗口弹窗；翻译卡片、闹钟等可以同时存在。
- **主题** — Business、Sci-Fi、Hangar、Retro-Futurism、Techwear、Studio。

## 截图

| 仪表盘 / Sci-Fi | 任务 / Hangar |
| --- | --- |
| ![Sci-Fi 主题的仪表盘](docs/screenshots/dashboard-scifi.png) | ![Hangar 主题的任务页](docs/screenshots/todo-hangar.png) |
| **笔记 / Hangar** | **文件 / Business** |
| ![Hangar 主题的笔记页](docs/screenshots/notes-hangar.png) | ![Business 主题的文件页](docs/screenshots/business-dark-files-library.png) |
| **AI 控制台 / Hangar** | **任务设置 / Hangar** |
| ![Hangar 主题的 AI 控制台](docs/screenshots/ai-console-hangar.png) | ![Hangar 主题的任务设置](docs/screenshots/tasks-details-hangar.png) |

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
# 等价于
build.bat
```

打包会先下载并校验内置 Python base，然后依次执行类型检查、生产构建和
electron-builder。产物为 `release/Ditto-<version>-Setup.exe`（NSIS，x64，
per-user）。安装包未签名，首次运行时 Windows SmartScreen 可能提示未知发布者。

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
