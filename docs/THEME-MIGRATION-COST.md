# TODO 主题模块化成本复盘

这份文档只回答一件事：这次 TODO 主题模块化，是否真的降低了主题 / 表面开发成本，降了多少。

比较基线是 `06c40e5`（TODO Modal 迁移前的 Tasks 五主题基线），终点是 `72eb9de`（阶段 E 完成）。统计只包含 `06c40e5..72eb9de` 的 TODO 迁移提交；行数来自 `git show` / `git diff --numstat`，不是人工估算。

## 1. Modal 壳的重复代码

8 个 Modal 的 scoped style 行数：

| Modal | 迁移前 | 迁移后 | 变化 |
| --- | ---: | ---: | ---: |
| New Task | 441 | 255 | -186 |
| Collection | 253 | 179 | -74 |
| Tag Template | 469 | 412 | -57 |
| Trash | 255 | 177 | -78 |
| Project | 508 | 417 | -91 |
| Task Settings | 342 | 247 | -95 |
| Dependency | 239 | 149 | -90 |
| Global Search | 665 | 606 | -59 |
| **合计** | **3172** | **2442** | **-730 (-23.0%)** |

8 个 Modal 的整文件净减少是 **738 行**（含模板 / 脚本；scoped style 减少 730 行）。

一次性的共享投入：

| 共享文件 / 代码 | 新增行 |
| --- | ---: |
| `views/todo/TodoModal.vue` | 89 |
| `views/todo/todo.css` | 370 |
| `ui/UiTextarea.vue` + `styles/ui.css` | 86 |
| **合计** | **545** |

所以净代码变化约为 **-193 行**（-738 + 545）。这不是最大的收益；更大的收益是 8 个 Modal 不再各写一遍 overlay / head / close / body / footer / field 配方。

## 2. 每批 Modal 的边际成本

Modal 迁移提交里，组件净行数（不把共享文件算进单个 Modal）：

| 提交 | Modal | 组件净行数 |
| --- | --- | ---: |
| `6a686bf` | Collection | -75 |
| `3036963` | Tag Template + Trash | -143 |
| `6ff75fd` | Project | -80 |
| `e5f93fb` | Task Settings + Dependency | -184 |
| `fd1d2ec` | Global Search | -69 |

8 个 Modal 平均每个净减少 **92 行**；其中前 7 个后续 Modal（不含 New Task 的首次壳 / 字段投入）平均每个约 **77 行**。这 7 个 Modal 迁移的 **主题文件新增 0 行**：`.todo-modal*` 的共享壳已经由 3 个 `*-ui.css` 里约 **27 条 shell selector** 承担（Hangar 12 / Retro 9 / Techwear 6）。新 Modal 直接复用这些规则，不再为每个主题补一套 head / body / footer 材质。

第一个 Modal（New Task）承担了共享壳 + 字段的 545 行投入；从第二个 Modal 开始，壳和字段的材质已经复用。

## 3. 主题文件本身有没有变小

TODO 主题 selector 行数（`hangar-ui.css` / `retro-futurism-ui.css` / `techwear-ui.css`）：

| 主题文件 | 迁移前 | 迁移后 | 变化 |
| --- | ---: | ---: | ---: |
| Hangar | 484 | 480 | -4 |
| Retro-Futurism | 346 | 349 | +3 |
| Techwear | 316 | 313 | -3 |
| **合计** | **1146** | **1142** | **-4 (-0.3%)** |

结论很重要：**这次迁移没有减少 TODO 的主题专属规则总量**。阶段 E 只删除了可证明不再命中的 selector（例如 Task Settings 的 `select`、Gantt `gantt-grid`、Tag Template section-head、DatePicker `__panel`、DateFocusBanner），保留了所有仍服务 bespoke 表面的材质规则。

因此要区分两种“主题开发成本”：

- **新增一个表面**（Modal / 字段）：成本明显下降。壳、字段、fixed footer、z-index、overlay、响应式 gutter 都已共享；新增 Modal 只需要内容结构和自己的 QA capture。7 个 Modal 的实际主题新增代码是 0 行。
- **新增一个主题**：成本下降有限。新主题仍然要处理 TODO 的 bespoke 行 / 卡 / 日历 / 看板 / 图表 / 侧栏等表面；TODO 主题 selector 仍有约 **381 条/主题**（1142 / 3），共享壳只占其中约 **9 条/主题**（27 / 3），约 **2.4%**。没有字段材质归一化之前，TODO 自己的字段配方和主题覆盖也仍然存在。

## 4. 质量与 QA 成本

| 指标 | 迁移前 | 迁移后 |
| --- | ---: | ---: |
| Tasks surface | 11 | 17 |
| 全量 surface / 主题 | 32 | 33 |
| 五主题全量截图 | — | 165 |
| renderer error | — | 0 |
| TODO 单测 | — | 180 / 180 |

新增的 surface 覆盖了 Project / Collection / Tag Template / Trash / Dependency / Flow Inspector 等此前没有独立基线的状态。主题审计还发现并修复了两个真实对比度问题：Retro Calendar toolbar（月份导航黑底黑字）和 Retro Stats board header（首列黑底黑字）。

## 5. 结论

- **表面开发成本：确实下降。** 8 个 Modal 的 scoped CSS 减少 730 行（-23%），后续每个 Modal 平均少写约 92 行；共享壳 / 字段是一次性投入 545 行，净代码减少约 193 行。新增 Modal 的主题新增代码趋近 0，因为 `.todo-modal*` 壳和 `UiInput/UiSelect/UiTextarea` 字段已经覆盖。
- **主题新增成本：下降有限。** TODO 主题 selector 从 1146 到 1142，几乎不变；新主题仍需处理 bespoke 视图和 TODO 字段配方。按 selector 估算，共享壳只覆盖约 2.4% 的 TODO 主题规则，不能宣称“新主题成本降低了一半”。
- **一致性 / QA 成本：明显改善。** 17 个 Tasks surface × 5 主题、165 张全量截图、0 renderer error；fixed footer、z-index、overlay、字段行为不再各 Modal 一套。
- **下一步要真正降低“新主题”成本**，需要继续做字段材质归一化（决定 TODO 是否使用共享 input 的 surface / 圆角 / 焦点环），并在兼容期结束后删除旧的 per-Modal 主题 selector；这两项都会改变现有外观，必须单独确认。
