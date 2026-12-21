/**
 * Prompt / grouping helpers for the VERSION changelog generator.
 *
 * The generator is a one-shot AI call, not a Workspace document: the result is
 * written into the Version's release-notes `description`. Grouping is done
 * locally so the tag order is deterministic; the model only merges and writes
 * the release notes inside each group.
 */

export const TODO_VERSION_CHANGELOG_OTHER = '其他'
export type TodoVersionChangelogLanguage = 'zh' | 'en'

export interface TodoVersionChangelogTask {
  title: string
  notes: string
  /** Owning TaskGroup path, or `ROOT`. */
  group: string
  /** Resolved tag titles, in the Task's own tag order. */
  tags: readonly string[]
}

export interface TodoVersionChangelogGroup {
  tag: string
  tasks: Array<{ title: string; notes: string; group: string }>
}

export interface TodoVersionChangelogPrompt {
  system: string
  user: string
}

const SYSTEM_PROMPT_ZH = `你是 Ditto 的版本更新日志撰写助手。请根据输入的任务分组，为指定版本写一份简洁的更新日志。

规则：
1. 只依据输入的任务数据，不编造未提供的功能、修复、调整或数字。
2. 输入中的所有任务都已视为完成；不要提及未完成、进行中、计划中或待办状态。
3. 严格按输入 groups 的顺序输出分组。每个分组以 tag 名称单独一行开头（不加 #、粗体、冒号或编号），其下每条要点以 "- " 开头。
4. 同一分组内，将描述同一功能或同一改动的任务合并为一条要点；不要重复列出相关任务，也不要照搬任务标题里的“新增：”“修复：”“调整：”等前缀。
5. 每个分组至少输出一条要点；跳过没有任务的分组。
6. 使用简体中文，tag 名称保持输入原文，面向用户，简洁具体。
7. 不要输出版本号标题、任务 ID、任务状态、任务数量、备注原文、解释或代码块。
8. 全文不超过 2000 个字符。`

const SYSTEM_PROMPT_EN = `You are Ditto's release changelog writer. Write a concise English changelog for the specified version based only on the provided task groups.

Rules:
1. Use only the provided task data. Do not invent features, fixes, adjustments or numbers.
2. Treat every task as completed; never mention pending, in-progress, planned or TODO status.
3. Output the groups strictly in the provided order. Start each group with its tag name alone on one line (no #, bold, colon or numbering), then use "- " bullets. Translate common Chinese tags to natural English labels: 新增 -> Added, 调整 -> Changed, 优化 -> Improved, 修复 -> Fixed, 移除 -> Removed, 其他 -> Other. Keep a custom tag name in its original form when it has no clear English equivalent.
4. Inside a group, merge tasks that describe the same feature or change into one bullet; do not duplicate related tasks and do not repeat prefixes such as "新增：" or "修复：".
5. Every group must have at least one bullet; skip empty groups.
6. Write in English; keep product names and proper nouns as given; stay concise and user-facing.
7. Do not output a version heading, task ids, statuses, task counts, raw notes, explanations or code blocks.
8. Keep the whole changelog within 2000 characters.`

/** Keep the one-shot user message well below the shared AI message limit. */
const CHANGELOG_USER_MESSAGE_MAX = 90_000
const CHANGELOG_TASK_NOTES_MAX = 1200

function cleanTag(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Group tasks by their first tag, then order groups by the Project's tag
 * template order. Unknown tags keep first-seen order; untagged tasks go to
 * `其他` at the end.
 */
export function buildTodoVersionChangelogGroups(
  tasks: readonly TodoVersionChangelogTask[],
  tagOrder: readonly string[]
): TodoVersionChangelogGroup[] {
  const orderedTags: string[] = []
  const orderedSet = new Set<string>()
  for (const raw of tagOrder) {
    const tag = cleanTag(raw)
    if (!tag || tag === TODO_VERSION_CHANGELOG_OTHER || orderedSet.has(tag)) continue
    orderedSet.add(tag)
    orderedTags.push(tag)
  }

  const buckets = new Map<string, TodoVersionChangelogGroup['tasks']>()
  const firstSeen: string[] = []
  for (const task of tasks) {
    const tag =
      task.tags.map(cleanTag).find((value) => value.length > 0) ?? TODO_VERSION_CHANGELOG_OTHER
    const entry = {
      title: task.title,
      notes: task.notes,
      group: task.group || 'ROOT'
    }
    const bucket = buckets.get(tag)
    if (bucket) bucket.push(entry)
    else {
      buckets.set(tag, [entry])
      firstSeen.push(tag)
    }
  }

  const groups: TodoVersionChangelogGroup[] = []
  for (const tag of orderedTags) {
    const tasksInGroup = buckets.get(tag)
    if (tasksInGroup) groups.push({ tag, tasks: tasksInGroup })
  }
  for (const tag of firstSeen) {
    if (tag === TODO_VERSION_CHANGELOG_OTHER || orderedSet.has(tag)) continue
    const tasksInGroup = buckets.get(tag)
    if (tasksInGroup) groups.push({ tag, tasks: tasksInGroup })
  }
  const other = buckets.get(TODO_VERSION_CHANGELOG_OTHER)
  if (other) groups.push({ tag: TODO_VERSION_CHANGELOG_OTHER, tasks: other })
  return groups
}

export function buildTodoVersionChangelogPrompt(input: {
  projectTitle: string
  versionTitle: string
  tagOrder: readonly string[]
  tasks: readonly TodoVersionChangelogTask[]
  language: TodoVersionChangelogLanguage
}): TodoVersionChangelogPrompt {
  const groups = buildTodoVersionChangelogGroups(input.tasks, input.tagOrder)
  const english = input.language === 'en'
  let notesLimit = CHANGELOG_TASK_NOTES_MAX
  let user = ''
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const payload = {
      project: input.projectTitle,
      version: input.versionTitle,
      groups: groups.map((group) => ({
        tag: group.tag,
        tasks: group.tasks.map((task) => ({
          title: task.title,
          group: task.group,
          notes: notesLimit > 0 ? task.notes.slice(0, notesLimit) : ''
        }))
      }))
    }
    user = `${
      english
        ? `The JSON below is the only data source. Generate the changelog for version ${input.versionTitle}:`
        : `以下是唯一数据源，请据此生成版本 ${input.versionTitle} 的更新日志：`
    }\n${JSON.stringify(payload)}`
    if (user.length <= CHANGELOG_USER_MESSAGE_MAX || notesLimit === 0) break
    notesLimit = Math.floor(notesLimit * 0.7)
  }
  return {
    system: english ? SYSTEM_PROMPT_EN : SYSTEM_PROMPT_ZH,
    user
  }
}

/** Best-effort language of an existing description, used only to preset the UI. */
export function detectTodoVersionChangelogLanguage(
  text: string
): TodoVersionChangelogLanguage {
  const cjk = (text.match(/[\u3400-\u9fff\uf900-\ufaff]/g) ?? []).length
  if (cjk === 0) return 'en'
  const latin = (text.match(/[A-Za-z]/g) ?? []).length
  return cjk * 2 >= latin ? 'zh' : 'en'
}

/** Models sometimes wrap a whole answer in a code fence; keep the content only. */
export function normalizeTodoVersionChangelog(raw: string): string {
  let text = String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .trim()
  const fenced = /^```[^\n]*\n([\s\S]*?)\n```$/.exec(text)
  if (fenced) text = fenced[1].trim()
  return text.replace(/\n{3,}/g, '\n\n')
}
