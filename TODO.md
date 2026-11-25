# Ditto — TODO Module Backlog

> 仅保留尚未完成的事项。
> 已完成功能的细节见 `README.md`、`docs/ARCHITECTURE.md` 和 `devlog/`。
> 原则：本地优先、数据不丢失、总览必须轻、详细操作留在 Tasks。

---

## AI — wireclaw 集成（未完成）

> 已落地：附件宿主与迁移、Session 数据层、本地 ToolProvider、Notes 读写/diff/undo、Session runtime、AI 会话浮窗、Session 文件树/收藏、附件图片与 `notes_view_image`。以下只保留未完成项；细节见 `docs/tools/ai-*.md` 和 `devlog/`。

- [ ] **Step 7 — 实机测试闸门**
  - 2 号屏实机跑：附件、Session 树、工具读写、`notes_view_image`、Provider/Model 切换、Workspace 切换、导出/云同步。
  - 记录 bug、数据丢失风险、wireclaw 缺口；修完再进 Step 8。

- [ ] **Step 8 — DittoAIConfigure**
  - `ai/configures.json`：id/name/systemPrompt/providerId/model/thinking/toolScope/permission/isDefault。
  - Session 创建时应用 Configure（system prompt、provider/model、工具范围）；Session 存配置快照。
  - 管理 UI：AI Console 的 CONFIGURES 区块 + 聊天抽屉快速切换；默认 Configure 首次创建。
  - 工具范围覆盖整个 App 的数据域，不按“只给 Notes”收窄。

- [ ] **Step 9 — 收尾**
  - 文档：`docs/tools/ai-configure.md`，同步 ARCHITECTURE / workspace / import-export / cloud / README。
  - 主题矩阵、打包、迁移/备份/恢复验证。
  - 维护 wireclaw 缺口清单，作为试验场反馈。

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

## Scripts — 用户脚本（规划，未开始）

> 定位：**独立功能模块**（用户自己的数据），不是命令系统的一部分；Python 执行环境属于**工具层**，配置跟随 `<userData>`。命令系统已预留 `origin: 'user'`、`runtime: 'main'` 与 CommandProvider 接口，本轮只留占位，不实现。

- [ ] Scripts 模块：管理用户的 Python 脚本集合；每个脚本可配置名称、脚本路径、参数、工作目录、超时、是否部署为命令；部署后通过 CommandProvider 动态出现在命令列表，id 使用 `script.<uuid>` 前缀。
- [ ] Python 运行时（工具层）：解析内置 `python-env` / 系统 `py -3` / `python3` / `python`；解释器路径、版本、超时与日志配置写入 `<userData>`；主进程 `spawn` 执行，渲染层不执行代码。
- [ ] 命令触发：脚本命令 `runtime: 'main'`，默认 `reveal: 'silent'`，可在 Ditto 未聚焦时直接运行；命令系统只负责触发与冲突管理。
- [ ] 安全：脚本不随 Workspace / 云同步 / `ditto-config` 自动导入；导入配置不得创建或覆盖脚本；首次运行确认；无 shell 拼接、环境变量白名单、超时与输出上限。
- [ ] 文档：实现时新增 `docs/modules/scripts/` 与 `docs/tools/python-runtime.md`，并在 `docs/tools/commands.md` 的 provider 契约上扩展。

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
- 仍需确认：图片是否默认压缩 / 裁剪 EXIF，是否保留原始文件；动图、SVG、HEIC 的支持边界。
- 仍需确认：Git LFS 配额不足时是阻止同步并保留本地，还是允许“仅本地资产”；Files 删除时引用占用的确认策略。
- 未使用资产的清理宽限期、回收站保留时间与跨云删除策略。
- Dashboard 是只做显示/隐藏，还是允许固定槽位重排？
- 模式切换保持当前 7 个按钮，还是改成下拉 / 图标菜单？
- 每日备份数量与保留天数（回收站已定为 30 天）

---

## 不做的事情

- 不把 Dashboard 做成完整自由布局编辑器
- 不为资产库新增独立账号系统
- 不把资产库做成通用网盘 / 文件管理器，也不把所有类型都强制内嵌渲染
- 不把 TODO 扩展成完整项目管理套件
- 不在 KANBAN 第一版做复杂拖拽和依赖线
