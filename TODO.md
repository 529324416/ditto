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

## P0 — 下一批

### 1. 每日自动备份

- 每日自动备份，保留最近 7–14 份
- 设置页提供备份恢复

### 2. Dashboard 有限配置框架

- 显示 / 隐藏区块
- 紧凑 / 舒适密度
- Today / Last 7 days 任务摘要范围
- `BRIEFING` / `FOCUS` / `BALANCED` 布局 preset
- 暂不做自由拖拽、任意尺寸、任意网格

### 3. Hot 今日资讯区域

- 由独立会话推进
- 通过 Dashboard Summary Widget 契约接入
- 不在当前 TODO 模块实现 Hot 内部逻辑

---

## P1 — 实用增强

### 5. 到期提醒 / 系统通知

- 今天到期
- 已逾期
- 今天预期开始
- 每日固定时间摘要
- 托盘显示 due / overdue 数量
- 点击通知打开对应 Task

---

## P2 — 更大或更晚

### 7. 快捷键与可访问性

- `N` 新建
- `E` 编辑
- `C` 完成 / reopen
- `Delete` 删除
- `J/K` 上下移动
- 日历方向键切换日期
- `Enter` 打开选中日期
- 弹层焦点返回
- 模式切换支持键盘

### 8. 性能与工程收尾

- Task 列表虚拟滚动
- 甘特图行虚拟化
- 全局搜索索引
- 大 Project 下减少全量计算
- 七个浏览模式各一条 E2E 冒烟测试
- 继续拆分 Business / SciFi 超大 view

### 9. 媒体查看器配置（工具层，待确认）

- 与 Icon Pool / AI Console 并列的工具配置入口
- 默认自动播放 / 循环 / 初始缩放 / 音频可视化，具体项待确认
- PDF / 文本内部预览、图库上一张 / 下一张

---

## Files — 资产库（独立模块）

> 数据层 + 页面 + 缩略图 + 拖拽 + FilePicker + Notes 多媒体 + Folder cloud 增量目录 + Git LFS + `.ditto` ZIP v2 已落地：`files/.ditto/files.json`（schema 2，含 `uploadedAt`）+ 内容寻址 blob + typed IPC + `ditto-file`（Range）/ `ditto-thumb` 渲染协议 + 文件夹 rail / 网格 / 详情 / 搜索 / 回收站 / 移动 / 引用扫描；Files 页面六主题已接入全量 `qa:themes`，FilePicker 与 Notes 多媒体已接入 Notes QA。Tasks picker、外部 URL 媒体与配额 UI 待接。

### 10. Files 收尾

- [ ] Git cloud 配额提示（`files/lfs` 对象大小 / 工作区 50 GB 超限 UI）
- [ ] Files 模块导入 / 合并 / 备份；引用计数与回收站清理 UI
- [ ] 迁移：扫描已有 Markdown 外链图片 / 附件，确认后导入 Files 并重写为 `files/ref` 引用

## Notes — 下一阶段（待确认）

> Notes 已完成基础编辑器、Visual Studio 经典代码高亮、代码块 Tab / Enter 缩进与语言切换、KaTeX、文件 / 文件夹图标、任意系统字体 / 代码字体 / Markdown 字号 / Tab 长度、Wide mode、按笔记启停的浮动大纲、系统文件管理器定位、Files 多媒体（图片 / 原生视频 / 文件卡片）、Workspace `.ditto` 导出导入、文件夹云同步与 Git cloud 同步；以下条目按“数据完整性优先、编辑体验随后”的顺序排列，实际轮次由用户确认。

### 11. Notes 数据完整性

- 外部编辑器修改检测（文件监听 / 重新载入提示，不只依赖保存时的 mtime 冲突）
- Notes 级的三方合并 / 冲突选择（当前 Git cloud 与文件夹云同步都是整树 cloud-wins）
- 本地版本历史 / 快照与崩溃恢复（区分“保存时 mtime 冲突”和“误删 / 误覆盖”）
- Git 不跟踪空文件夹；如需跨 Git 保留空目录，需要在 `notes/.ditto/notes.json` 中额外记录 folders 清单

### 12. Notes 编辑体验

- Mermaid 图表（独立于已完成的 KaTeX）
- 本地笔记链接、反向链接与移动 / 重命名时的链接重写
- Notes 索引、文件排序与拖拽排序；当前笔记内查找 / 替换（跨笔记全局搜索已完成）
- 代码块复制按钮 / 语言标签与更多代码主题
- WYSIWYG 对更多 GFM / HTML / frontmatter 语法的保真与 source 模式双向同步
- 表格对齐、列宽；长文大纲的当前章节高亮 / 滚动跟随

---

## Scripts — v1 之后

> Phase 1–3 已落地（PythonEnv 工具层、Scripts 模块、`script.*` 命令与全局热键）；契约与实现见 `docs/modules/scripts/`、`docs/tools/python-env.md` 与 `devlog/`。以下只保留尚未完成的增强项。

- [ ] 常驻 Python worker 预热，把热键到执行的延迟从 ~100ms 降到 ~10ms
- [ ] 以本地 HTTP server 向脚本开放 Ditto 上下文（当前 Workspace / 选中 task / note）；v1 只预留 `DITTO_*` 环境变量，不实现
- [ ] 非 Python 引擎（JS / Lua）与 `engine` adapter
- [ ] 脚本 stdin、定时执行、依赖锁文件
- [ ] Scripts / PythonEnv 接入单测与六主题截图门禁（`qa:module -- scripts` + fixture）
- [ ] 隐藏到托盘时的脚本失败改用原生通知，避免 notice 在窗口恢复前过期

---

## Ditto Link — 内部跳转与 Notes 链接 / 卡片（Phase 0–2 已落地，Phase 3 待确认）

> 地址：`ditto://<module>/<kind>/<id>`。工具层拥有语法、注册表、索引与跳转路由，模块只提供识别 / 定位 / 元数据 / 可写动作。Notes 里同一条目有两种形态：**行内链接**（与普通网址无异、带下划线、占一行内）和**块级卡片**（独占一行，类似图片），两者可互转；卡片按目标类型渲染，只有 Tasks 的目标能在卡片里直接改完成状态。
>
> Phase 0–2 已落地：地址契约、provider 注册表、目标索引、四模块 provider + 跨窗口 `ditto:link:open`、五处 `COPY LINK`、Notes 行内链接 / 块级卡片 / 插入选择器 / 链接⇄卡片转换、卡片内 TASK 勾选、卡片 `↑` / `↓` 与拖拽排序。契约、渲染格式与入口见 `docs/tools/ditto-links.md`；已落地的细节不再留在本文件。

### Phase 3 — 增强（可选）

- 把 Task / File 拖进笔记直接生成卡片。
- 反向链接面板（复用 `extractDittoLinks`）；AI 会话浮窗里的 ditto 链接可点击。
- Project 卡片支持 active / idle / archived 切换。

### v1 明确不做

- 不注册系统级协议，不处理外部浏览器 / 其他 App 打开 `ditto://`。
- 不跨 Workspace 跳转；链接只在当前 Workspace 有意义，目标不存在时显示 MISSING。
- 不做整篇笔记 / Canvas 节点的块级内嵌（transclusion），不做卡片里的重命名或正文编辑。
- 不做重命名 / 移动时的链接重写（路径寻址，后续再升级 docId）。
- 卡片勾选不进 Notes 的撤销栈（写的是 Tasks 数据）。

### 下轮开工顺序（Phase 3，待确认）

1. 把 Task / File 拖进笔记生成卡片
2. 反向链接面板（复用 `extractDittoLinks`）与 `REVEAL IN FILES`
3. AI 会话浮窗里的 ditto 链接可点击
4. Project 卡片 active / idle / archived 切换；`qa:notes` 补卡片 fixture 与六主题/1120 截图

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
- 已确认（Scripts）：venv 走内置 base；脚本进 Workspace 并支持托管 / 链接外部文件两种模式；未知脚本必须人工确认；v1 不做 Ditto 上下文注入与非 Python 引擎；热键走 `runtime: 'main'` + `reveal: 'silent'`。
- 仍需确认：图片是否默认压缩 / 裁剪 EXIF，是否保留原始文件；动图、SVG、HEIC 的支持边界。
- 仍需确认：Git LFS 配额不足时是阻止同步并保留本地，还是允许“仅本地资产”；Files 删除时引用占用的确认策略。
- 未使用资产的清理宽限期、回收站保留时间与跨云删除策略。
- Dashboard 是只做显示/隐藏，还是允许固定槽位重排？
- 模式切换保持当前 7 个按钮，还是改成下拉 / 图标菜单？
- 每日备份数量与保留天数（回收站已定为 30 天）

---