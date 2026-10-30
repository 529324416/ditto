import type { AiMessage } from '@shared/ai'
import type { TodoBriefSnapshot, TodoBriefTaskSnapshot } from './snapshot'

function clean(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function projectLine(project: TodoBriefSnapshot['projects'][number]): string {
  const parts = [
    `[${project.id}] ${clean(project.title)}`,
    project.collection ? `collection: ${clean(project.collection)}` : null,
    `open ${project.open} / done ${project.done}`,
    `overdue ${project.overdue} / due today ${project.dueToday} / next 7 days ${project.dueNext7}`,
    project.health === null ? 'health: N/A' : `health ${project.health}`
  ]
  return `- ${parts.filter(Boolean).join(' | ')}`
}

function taskLine(task: TodoBriefTaskSnapshot): string {
  const parts = [
    `[${task.id}] ${clean(task.title)}`,
    `project: ${clean(task.projectTitle)}`,
    task.groupPath ? `group: ${clean(task.groupPath)}` : null,
    `priority: ${task.priority}`,
    task.dueStartDate ? `start: ${task.dueStartDate}` : null,
    task.dueDate ? `due: ${task.dueDate}` : 'due: none',
    task.tags.length ? `tags: ${task.tags.map(clean).join(', ')}` : null
  ]
  return `- ${parts.filter(Boolean).join(' | ')}`
}

const SYSTEM_PROMPT = `你是 Ditto 的今日工作助理。你只根据用户提供的本地任务快照，生成今天的工作推荐和提醒。

规则：
1. 只使用快照中出现的 Project、Task 和 taskId。禁止编造任务、截止日期或 id。
2. 用中文，具体、克制、可执行；不要空泛鼓励，不要重复罗列全部任务。
3. recommendations 给 3–5 条今天值得优先做的事，优先 overdue、今天到期、未来 7 天到期和高优先级；每条说明为什么今天做。
4. reminders 只列今天确实需要注意的到期/逾期事项，最多 5 条；没有就给空数组。
5. 如果快照里没有 open 任务，recommendations 给一条“整理下一步”的建议，提醒可以为空。
6. headline 和 summary 只做定性判断，禁止写逾期/到期/待办的数量或百分比（日期可以保留）；具体数字由界面展示，不要自己统计。
7. taskId 只放在 taskIds 数组里；headline、summary、reason、title 中请直接写任务标题，不要出现 taskId。
8. 只输出一个 JSON 对象，不要 Markdown 代码块，不要额外说明。

JSON 结构：
{
  "headline": "不超过 40 字的定性判断，不含数量",
  "summary": "2–4 句总体说明，不含数量",
  "recommendations": [
    { "title": "行动标题", "reason": "为什么今天做", "taskIds": ["快照中的 taskId"], "priority": "high|normal|low" }
  ],
  "reminders": [
    { "title": "提醒标题", "dueDate": "YYYY-MM-DD 或 null", "taskIds": ["快照中的 taskId"] }
  ]
}`

export interface TodoBriefPrompt {
  messages: AiMessage[]
  includedTaskIds: Set<string>
}

export function buildTodoBriefPrompt(snapshot: TodoBriefSnapshot): TodoBriefPrompt {
  const includedTaskIds = new Set(snapshot.tasks.map((task) => task.id))
  const lines: string[] = [
    `今天是 ${snapshot.today}，${snapshot.weekday}。`,
    '',
    '全局统计：',
    `- 进行中 Project: ${snapshot.metrics.activeProjects}（已归档 ${snapshot.metrics.archivedProjects}）`,
    `- 任务: open ${snapshot.metrics.openTasks} / done ${snapshot.metrics.doneTasks} / total ${snapshot.metrics.totalTasks} / completion ${snapshot.metrics.completionPercent}%`,
    `- overdue ${snapshot.metrics.overdue} / due today ${snapshot.metrics.dueToday} / due next 7 days ${snapshot.metrics.dueNext7}`,
    `- expected start today ${snapshot.metrics.startingToday} / completed today ${snapshot.metrics.completedToday} / completed last 7 days ${snapshot.metrics.completedLast7}`,
    '',
    '进行中 Project：'
  ]

  if (snapshot.projects.length === 0) lines.push('- 无')
  else for (const project of snapshot.projects) lines.push(projectLine(project))

  lines.push('', `待办任务（按紧急度排序，最多 ${snapshot.tasks.length} 条）：`)
  if (snapshot.tasks.length === 0) lines.push('- 当前没有 open 任务')
  else for (const task of snapshot.tasks) lines.push(taskLine(task))

  if (snapshot.omittedOpenTasks > 0) {
    lines.push(`- 另有 ${snapshot.omittedOpenTasks} 条 open 任务未列出。`)
  }

  lines.push('', '最近 7 天完成：')
  if (snapshot.recentCompleted.length === 0) lines.push('- 无')
  else {
    for (const task of snapshot.recentCompleted) {
      lines.push(
        `- [${task.id}] ${clean(task.title)} | project: ${clean(task.projectTitle)} | completed: ${task.completedDate ?? 'unknown'}`
      )
    }
  }

  lines.push(
    '',
    '请依据以上快照输出 JSON。再次强调：recommendations / reminders 中的 taskId 必须来自上面出现的任务 id；不要使用已归档 Project 或未列出的任务。'
  )

  return {
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: lines.join('\n') }
    ],
    includedTaskIds
  }
}
