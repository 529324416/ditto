# Ditto — TODO Module Backlog

> 仅保留尚未完成的事项。  
> 已完成功能的细节见 `README.md`、`docs/ARCHITECTURE.md` 和 `devlog/`。  
> 原则：本地优先、数据不丢失、总览必须轻、详细操作留在 Tasks。

---

## P0 — 下一批

### 0. 扫描发现，尚未处理

- 行内删除与 `CLEAR COMPLETED` 都没有确认（暂不单独处理，并入第 1 项回收站 + Undo 一起解决）

### 1. 任务回收站 + Undo

- 删除 Task / TaskGroup 后进入回收站
- 删除后出现 Undo toast
- 回收站支持恢复和彻底删除
- 自动清理超过 N 天的内容
- 批量删除、Clear Completed 也支持 Undo
- 每日自动备份，保留最近 7–14 份
- 设置页提供备份恢复

### 2. 全局搜索 / Command Palette

- 跨所有 Project 搜索 title、notes
- 包含归档 Project，并标记 ARCHIVED
- 结果直接跳到 Task 或 Project
- `Ctrl/Cmd K` 打开
- 命令动作：New Task、Go to Project、Switch Mode、Today、Complete / Reopen

### 3. 剩余跨模式跳转

- 待完成：
  - 热力图某天 → 该日完成任务的筛选结果
  - 统计页 Project 排名 → 该 Project
  - 甘特图 bar → 对应 Task
  - 日历任务卡片 → 对应 Task

### 4. Tasks tag 系统（图标池已就绪）

- tag 由模板决定：内置模板 + 自定义模板；模板条目包含标题、图标（图标池 id）、颜色
- 自定义模板随工作区写入 `todos.json`（schema 11）
- 任务可挂多个 tag；tag 渲染时按模板实时解析，改模板即全量生效
- 删除模板 / 条目时先显示使用量并确认，再清理任务引用
- 设置页管理模板；图标选择复用图标池（`AppIcon` / 选择器）
- 任务行内 tag 展示单独设计，避免挤压现有的两行结构
- 按 tag 筛选可后置

### 5. Dashboard 有限配置框架

- 显示 / 隐藏区块
- 紧凑 / 舒适密度
- Today / Last 7 days 任务摘要范围
- `BRIEFING` / `FOCUS` / `BALANCED` 布局 preset
- 暂不做自由拖拽、任意尺寸、任意网格

### 6. Hot 今日资讯区域

- 由独立会话推进
- 通过 Dashboard Summary Widget 契约接入
- 不在当前 TODO 模块实现 Hot 内部逻辑

---

## P1 — 实用增强

### 7. 日期筛选与保存筛选

- Due Today
- Overdue
- Has Due Date
- No Due Date
- Start This Week
- Completed This Week
- Created This Week
- 保存为 Filter Preset：`MY WEEK`、`DEEP WORK`、`OVERDUE`、`SOMEDAY`

### 8. 到期提醒 / 系统通知

- 今天到期
- 已逾期
- 今天预期开始
- 每日固定时间摘要
- 托盘显示 due / overdue 数量
- 点击通知打开对应 Task

### 9. 重复任务

- 每天 / 每周 / 每月 / 每 N 天
- 完成后自动生成下一条 open Task
- 原完成记录保留
- 新任务继承 title、notes、priority 和日期偏移

### 10. 批量操作

- 多选 Task
- 批量完成 / reopen
- 批量删除 / 移到回收站
- 批量移动 Project
- 批量改 priority / dueDate

### 11. Task 归档 / Someday

- 单任务归档，不删除
- `SOMEDAY` 状态或过滤条件
- 归档任务不进入活跃列表与活跃统计
- 可恢复

### 12. Project 健康度

- 最近 14 / 30 天没有活动的 Project
- 有 open Task 但长期没有完成的 Project
- 逾期任务最多的 Project
- 本周预计到期量
- 完成速度趋势

---

## P2 — 更大或更晚

### 13. 任务依赖 / 里程碑

- `blockedBy` / `blocks`
- 甘特图依赖线
- 里程碑
- 依赖未完成提示
- 暂不做拖拽改期

### 14. Markdown 笔记 / 链接 / 附件

- 链接自动识别
- 轻量 Markdown
- 本地文件 / 附件
- 不扩展成完整文档编辑器

### 15. 快捷键与可访问性

- `N` 新建
- `E` 编辑
- `C` 完成 / reopen
- `Delete` 删除
- `J/K` 上下移动
- 日历方向键切换日期
- `Enter` 打开选中日期
- 弹层焦点返回
- 模式切换支持键盘

### 16. 性能与工程收尾

- Task 列表虚拟滚动
- 甘特图行虚拟化
- 全局搜索索引
- 大 Project 下减少全量计算
- 日期 / 统计 / 迁移单元测试
- 五个浏览模式各一条 E2E 冒烟测试
- 继续拆分 Business / SciFi 超大 view

---

## 后续实现顺序

1. 任务回收站 + Undo
2. 全局搜索 / Command Palette
3. 剩余跨模式跳转
4. 每日自动备份
5. 通知 / 重复任务
6. Dashboard 有限配置框架
7. Hot 今日资讯（独立会话）

---

## 需要先确认的设计问题

- Dashboard 是只做显示/隐藏，还是允许固定槽位重排？
- 模式切换保持当前 5 个按钮，还是改成下拉 / 图标菜单？
- 重复任务生成的新任务是否默认继承原任务的 expected start / due date 偏移？
- 回收站保留天数与每日备份数量
- 全局搜索是否需要搜索已归档 Project 的 notes

---

## 不做的事情

- 不把 Dashboard 做成完整自由布局编辑器
- 不在本轮引入云端同步 / 账号系统
- 不把 TODO 扩展成完整项目管理套件
- 不在 KANBAN 第一版做复杂拖拽和依赖线
