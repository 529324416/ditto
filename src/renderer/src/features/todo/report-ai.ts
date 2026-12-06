import type { TodoDailyReport, TodoReportEvent, TodoReportProject } from './report'

/**
 * Prompt and response parsing for the REPORT AI review.
 *
 * The model only receives the data it needs to review one day: today's
 * completions (already filtered by the user's exclusion list), Project
 * backlogs, and the hour-level completion heat for the current day / last seven
 * days. There are no work sessions in the data, so the prompt explicitly tells
 * the model not to claim "slacking" or measure focus time.
 */

export interface TodoReportAiPrompt {
  system: string
  user: string
}

export interface TodoReportAiSections {
  overview: string
  advice: string
  /** Project id → summary body; only projects the model actually covered. */
  projectTextByProjectId: Record<string, string>
  /** True when the response did not follow the structure and is rendered whole. */
  fallback: boolean
}

const SYSTEM_PROMPT = `你是 Ditto 的工作复盘助手。请根据用户提供的当日完成事件、项目余量和最近七天的小时级完成热力，写一份中文日报复盘。

规则：
1. 只依据提供的数据。数据只有任务的完成时刻，没有工作开始 / 结束时间，也没有工时；不要断言用户在"摸鱼"，不要给出精确的专注时长；可以把完成间隔描述为"完成节奏"或明确标为推测。
2. 不做道德评判，不编造未提供的任务、项目、数字或活动。
3. 引用具体数字（完成数、项目数、间隔、余量）。
4. 严格按以下结构输出 Markdown，不要输出代码块、表格、一级标题或额外章节：
## 今日概览
（2–4 句）
## 项目摘要
### <项目名>
（2–3 句：已完成的内容 + 剩余任务量）
（每个项目一个小节，严格按输入顺序，不合并、不跳过）
## 工作模式建议
- （2–4 条，针对完成节奏、项目切换与余量，具体、可执行）
5. 全文不超过 600 字。
6. 只提及输入数据中存在的项目；不要提及被排除或未提供的项目。`

function sortEvents(events: readonly TodoReportEvent[]): TodoReportEvent[] {
  return [...events].sort((left, right) => {
    const leftTime = left.minutes ?? Number.POSITIVE_INFINITY
    const rightTime = right.minutes ?? Number.POSITIVE_INFINITY
    if (leftTime !== rightTime) return leftTime - rightTime
    return left.title.localeCompare(right.title)
  })
}

/**
 * Builds the one-shot prompt for the AI review. `projects` must already be
 * filtered by the exclusion list; the seven-day heat is filtered by the same
 * Project ids so an excluded Project contributes nothing.
 */
export function buildTodoReportAiPrompt(
  report: TodoDailyReport,
  projects: readonly TodoReportProject[]
): TodoReportAiPrompt {
  const allowed = new Set(projects.map((project) => project.projectId))
  const todayEvents = sortEvents(projects.flatMap((project) => project.events))
  const timed = todayEvents.filter((event) => event.minutes !== null)

  const halfHour = Array.from({ length: 48 }, () => 0)
  for (const event of timed) {
    if (event.minutes === null) continue
    halfHour[Math.min(47, Math.max(0, Math.floor(event.minutes / 30)))] += 1
  }

  let switches = 0
  for (let index = 1; index < timed.length; index += 1) {
    if (timed[index].projectId !== timed[index - 1].projectId) switches += 1
  }

  let longestGapMinutes = 0
  let longestGapFrom: string | null = null
  let longestGapTo: string | null = null
  for (let index = 1; index < timed.length; index += 1) {
    const previous = timed[index - 1].minutes
    const current = timed[index].minutes
    if (previous === null || current === null) continue
    const gap = current - previous
    if (gap > longestGapMinutes) {
      longestGapMinutes = gap
      longestGapFrom = timed[index - 1].timeLabel
      longestGapTo = timed[index].timeLabel
    }
  }

  const weekEvents = report.heatEvents.filter((event) => allowed.has(event.projectId))
  const weekHours = report.days168.map((day) => {
    const hours = Array.from({ length: 24 }, () => 0)
    for (const event of weekEvents) {
      if (event.date === day.date) hours[event.hour] += 1
    }
    return {
      date: day.date,
      weekday: day.weekday,
      isToday: day.isToday,
      hours
    }
  })

  const payload = {
    date: report.date,
    weekday: report.weekday,
    dataNote:
      'completedAt 只是任务完成时刻；没有工作开始 / 结束时间，也没有工时。hours[i] 是本地时间第 i 个小时（0 = 00:00–00:59）的完成数；halfHour[i] 是第 i 个 30 分钟桶（0 = 00:00–00:29）。',
    totals: {
      completed: todayEvents.length,
      projects: projects.length,
      switches,
      first: timed[0]?.timeLabel ?? null,
      last: timed[timed.length - 1]?.timeLabel ?? null,
      longestGapMinutes,
      longestGapFrom,
      longestGapTo
    },
    projects: projects.map((project) => ({
      title: project.title,
      archived: project.archived,
      completed: sortEvents(project.events).map((event) => ({
        title: event.title,
        time: event.timeLabel,
        milestone: event.milestone,
        version: event.versionTitle,
        tags: event.tagTitles.slice(0, 4)
      })),
      remaining: {
        open: project.remaining.open,
        overdue: project.remaining.overdue,
        dueToday: project.remaining.dueToday
      }
    })),
    heat: {
      todayHalfHour: halfHour,
      weekHours
    }
  }

  return {
    system: SYSTEM_PROMPT,
    user: `日期：${report.date}（${report.weekday}）\n以下 JSON 是唯一数据源：\n${JSON.stringify(
      payload
    )}`
  }
}

interface MarkdownSection {
  heading: string
  body: string
}

function splitLevel2(markdown: string): { sections: MarkdownSection[]; preamble: string } {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const sections: MarkdownSection[] = []
  const preamble: string[] = []
  let current: { heading: string; lines: string[] } | null = null

  for (const line of lines) {
    const match = /^\s*##\s+(.+)$/.exec(line)
    if (match) {
      if (current) {
        sections.push({ heading: current.heading, body: current.lines.join('\n').trim() })
      }
      current = { heading: match[1].trim(), lines: [] }
      continue
    }
    if (current) current.lines.push(line)
    else preamble.push(line)
  }
  if (current) {
    sections.push({ heading: current.heading, body: current.lines.join('\n').trim() })
  }
  return { sections, preamble: preamble.join('\n').trim() }
}

function splitLevel3(markdown: string): MarkdownSection[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: MarkdownSection[] = []
  let current: { heading: string; lines: string[] } | null = null

  for (const line of lines) {
    const match = /^\s*###\s+(.+)$/.exec(line)
    if (match) {
      if (current) {
        blocks.push({ heading: current.heading, body: current.lines.join('\n').trim() })
      }
      current = { heading: match[1].trim(), lines: [] }
      continue
    }
    if (current) current.lines.push(line)
  }
  if (current) {
    blocks.push({ heading: current.heading, body: current.lines.join('\n').trim() })
  }
  return blocks
}

function normalizeHeading(value: string): string {
  return value
    .replace(/^#+\s*/, '')
    .replace(/\*\*/g, '')
    .replace(/[:：]\s*$/, '')
    .trim()
    .toLowerCase()
}

function normalizeTitle(value: string): string {
  return value
    .replace(/^\s*#+\s*/, '')
    .replace(/\*\*/g, '')
    .replace(/^\s*\d+\s*[.、)]\s*/, '')
    .replace(/[:：]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/**
 * Splits the model response into overview / per-Project / advice. A response
 * that does not follow the requested headings is returned whole with
 * `fallback: true`, so the view can still show something useful.
 */
export function parseTodoReportAiReview(
  markdown: string,
  projects: readonly TodoReportProject[]
): TodoReportAiSections {
  const text = markdown.replace(/\r\n/g, '\n').trim()
  const empty: TodoReportAiSections = {
    overview: '',
    advice: '',
    projectTextByProjectId: {},
    fallback: true
  }
  if (!text) return empty

  const { sections, preamble } = splitLevel2(text)
  if (!sections.length) {
    return { ...empty, overview: text }
  }

  let overviewSection: MarkdownSection | null = null
  let projectSection: MarkdownSection | null = null
  let adviceSection: MarkdownSection | null = null

  for (const section of sections) {
    const heading = normalizeHeading(section.heading)
    if (!projectSection && /项目|project/.test(heading)) {
      projectSection = section
      continue
    }
    if (!overviewSection && /概览|overview|summary/.test(heading)) {
      overviewSection = section
      continue
    }
    if (!adviceSection && /建议|工作模式|advice|suggestion/.test(heading)) {
      adviceSection = section
      continue
    }
  }

  if (!overviewSection && !projectSection && !adviceSection) {
    return { ...empty, overview: text }
  }

  const overview = overviewSection?.body.trim() || preamble
  const advice = adviceSection?.body.trim() ?? ''
  const projectTextByProjectId: Record<string, string> = {}

  if (projectSection) {
    const blocks = splitLevel3(projectSection.body)
    if (blocks.length === projects.length && blocks.length > 0) {
      projects.forEach((project, index) => {
        const body = blocks[index]?.body.trim() ?? ''
        if (body) projectTextByProjectId[project.projectId] = body
      })
    } else if (blocks.length > 0) {
      const candidates = projects.map((project) => ({
        projectId: project.projectId,
        title: normalizeTitle(project.title)
      }))
      const used = new Set<string>()
      for (const block of blocks) {
        const body = block.body.trim()
        if (!body) continue
        const title = normalizeTitle(block.heading)
        let match = candidates.find(
          (candidate) => !used.has(candidate.projectId) && candidate.title === title
        )
        if (!match) {
          match = candidates.find(
            (candidate) =>
              !used.has(candidate.projectId) &&
              Boolean(candidate.title) &&
              (candidate.title.includes(title) || title.includes(candidate.title))
          )
        }
        if (!match) match = candidates.find((candidate) => !used.has(candidate.projectId))
        if (!match) continue
        projectTextByProjectId[match.projectId] = body
        used.add(match.projectId)
      }
    }
  }

  const hasContent =
    Boolean(overview) || Boolean(advice) || Object.keys(projectTextByProjectId).length > 0
  if (!hasContent) return { ...empty, overview: text }

  return {
    overview,
    advice,
    projectTextByProjectId,
    fallback: false
  }
}
