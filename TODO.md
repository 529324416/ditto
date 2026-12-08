# Ditto — TODO Module Backlog

> 仅保留尚未完成的事项。
> 已完成功能的细节见 `README.md`、`docs/ARCHITECTURE.md` 和 `devlog/`。
> 原则：本地优先、数据不丢失、总览必须轻、详细操作留在 Tasks。

---

## AI — wireclaw 集成（收尾）

> 已完成：附件宿主与迁移、Session 数据层、本地 ToolProvider、Notes 读写/diff/undo、Session runtime、AI 会话浮窗、Session 文件树/收藏、附件图片与 `notes_view_image`、DittoAIConfigure 与 thinking。细节见 `docs/tools/ai-*.md`、`docs/tools/wireclaw-gaps.md` 和 `devlog/`。

- [ ] **进行中会话的 system prompt 重写策略**
  - 当前只在 history 为空时应用 Configure 的系统提示；抽屉切换不会改写已有对话的 system message，需确定“重新应用提示”的交互与历史处理方式。

---

## Files — 资产库（独立模块）

> 数据层 + 页面 + 缩略图 + 拖拽 + FilePicker + Notes 多媒体 + Folder cloud 增量目录 + Git LFS + `.ditto` ZIP v2 已落地：`files/.ditto/files.json`（schema 2，含 `uploadedAt`）+ 内容寻址 blob + typed IPC + `ditto-file`（Range）/ `ditto-thumb` 渲染协议 + 文件夹 rail / 网格 / 详情 / 搜索 / 回收站 / 移动 / 引用扫描；Files 页面七主题已接入全量 `qa:themes`，FilePicker 与 Notes 多媒体已接入 Notes QA。Tasks picker、外部 URL 媒体与配额 UI 待接。

### 10. Files 收尾

- [ ] Git cloud 配额提示（`files/lfs` 对象大小 / 工作区 50 GB 超限 UI）
- [ ] Files 模块导入 / 合并 / 备份；引用计数与回收站清理 UI
- [ ] 迁移：扫描已有 Markdown 外链图片 / 附件，确认后导入 Files 并重写为 `files/ref` 引用

## Notes — 下一阶段（待确认）

> Notes 已完成基础编辑器、Visual Studio 经典 / RefinedVS OLED 代码高亮、代码块 COPY / 可搜索语言菜单 / Tab / Enter 缩进与语言切换、KaTeX、文件 / 文件夹图标、任意系统字体 / 代码字体 / Markdown 字号 / Tab 长度、Wide mode、按笔记启停的浮动大纲、系统文件管理器定位、Files 多媒体（图片 / 原生视频 / 文件卡片）、Workspace `.ditto` 导出导入、文件夹云同步与 Git cloud 同步、多 Panel 并排（原 Tab 已移除、宽度可拖拽）、只读 PDF 阅读，以及从 Files 引用 PDF（虚拟树行、树头 / 右键 / Files 入口与拖入导入）；以下条目按“数据完整性优先、编辑体验随后”的顺序排列，实际轮次由用户确认。

### 11. Notes 数据完整性

- 外部编辑器修改检测（文件监听 / 重新载入提示，不只依赖保存时的 mtime 冲突）
- Notes 级的三方合并 / 冲突选择（当前 Git cloud 与文件夹云同步都是整树 cloud-wins）
- 本地版本历史 / 快照与崩溃恢复（区分“保存时 mtime 冲突”和“误删 / 误覆盖”）
- Git 不跟踪空文件夹；如需跨 Git 保留空目录，需要在 `notes/.ditto/notes.json` 中额外记录 folders 清单

### 12. Notes 编辑体验

- Mermaid 图表（独立于已完成的 KaTeX）
- 本地笔记链接、反向链接与移动 / 重命名时的链接重写
- Notes 索引、文件排序与拖拽排序
- WYSIWYG 对更多 GFM / HTML / frontmatter 语法的保真与 source 模式双向同步
- 表格对齐、列宽；长文大纲的当前章节高亮 / 滚动跟随

---

## Scripts — v1 之后

> Phase 1–4 已落地（PythonEnv 工具层、Scripts 模块、`script.*` 命令与全局热键、LocalServer / MessageBox 脚本桥）；契约与实现见 `docs/modules/scripts/`、`docs/tools/python-env.md`、`docs/tools/local-server.md`、`docs/tools/message-box.md` 与 `devlog/`。以下只保留尚未完成的增强项。

- [ ] 常驻 Python worker 预热，把热键到执行的延迟从 ~100ms 降到 ~10ms
- [ ] 在 LocalServer 上增加 `/api/v1/context`，向脚本开放 Ditto 上下文（当前 Workspace / 选中 task / note）
- [ ] 非 Python 引擎（JS / Lua）与 `engine` adapter
- [ ] 脚本 stdin、定时执行、依赖锁文件
- [ ] Scripts / PythonEnv 接入单测与七主题截图门禁（`qa:module -- scripts` + fixture）
- [ ] 隐藏到托盘时的脚本失败改用原生通知，避免 notice 在窗口恢复前过期

---

## General Toolbar — 后续

> 框架已落地：原生 `selection-hook` 取词 + Ditto 内部 DOM 选区 → 不抢焦点浮层 → 动作 → 独立钉住的结果窗口；复制为真实动作，其余四个动作是占位内容。契约见 `docs/tools/general-toolbar.md`。

- [x] 翻译：接入百度翻译工具层（自有 APPID / 密钥，`#/tools/translate`）
- [x] 解释：独立的轻量 AI 对话窗口（系统提示词可配置、可换 Provider / 模型、新会话）
- [x] 搜索：用 Electron 内置 Chromium 打开搜索结果页（引擎跟随 Web Search 设置）
- [ ] 其余真实动作：保存（Notes 快速草稿）、加入任务（commands 桥）
- [ ] 动作可见性 / 顺序 / 自定义动作，以及结果卡内的追问入口
- [ ] 七主题材质收敛（Sci-Fi 方角、Hangar 黑标题条、Retro 墨线、Techwear 玻璃、Studio 12/6/2、Echo 方角、Paper 纸面）
- [ ] 进入截图门禁：用设置页 `PREVIEW` 作为 capture surface
- [ ] 翻译额度用尽后是否回落到 AI 翻译；翻译历史 / 术语表（待讨论）

---

## 后续实现顺序

1. Git LFS 配额 UI / Folder cloud 并发冲突细化
2. 每日自动备份
3. 通知
4. Dashboard 有限配置框架
5. Hot 今日资讯（独立会话）

---

## 已确认 / 仍需确认

- 已确认：Files 独立模块；内容寻址 + 清单虚拟树；`files/ref/<fileId>.<ext>`；`.ditto` ZIP v2 + Folder cloud 增量目录；Git LFS 分层；单文件 2 GB / 工作区 50 GB；回收站 30 天 / 200 条。
- 已确认（Scripts）：venv 走内置 base；脚本进 Workspace 并支持托管 / 链接外部文件两种模式；未知脚本必须人工确认；v1 不做 `/api/v1/context` 的 Ditto 上下文注入与非 Python 引擎；LocalServer URL / token / MessageBox endpoint 已注入；热键走 `runtime: 'main'` + `reveal: 'silent'`。
- 仍需确认：图片是否默认压缩 / 裁剪 EXIF，是否保留原始文件；动图、SVG、HEIC 的支持边界。
- 仍需确认：Git LFS 配额不足时是阻止同步并保留本地，还是允许“仅本地资产”；Files 删除时引用占用的确认策略。
- 未使用资产的清理宽限期、回收站保留时间与跨云删除策略。
- Dashboard 是只做显示/隐藏，还是允许固定槽位重排？
- 模式切换保持当前 9 个按钮，还是改成下拉 / 图标菜单？
- 每日备份数量与保留天数（回收站已定为 30 天）

---