import type { Issue } from '../types'

type Node = {
  number?: number
  title?: string
  url?: string
  repository?: { nameWithOwner?: string }
  labels?: { nodes?: { name?: string }[] }
  projectItems?: { nodes?: { fieldValueByName?: { name?: string } | null }[] }
}

export const issueSearch = (login: string) => `is:issue is:open archived:false assignee:${login} sort:updated-desc`

export const parseIssueNodes = (nodes: unknown[]): Issue[] =>
  (nodes as Node[])
    .filter(n => typeof n?.number === 'number' && n.repository?.nameWithOwner)
    .map(n => ({
      id: `${n.repository!.nameWithOwner}#${n.number}`,
      repo: n.repository!.nameWithOwner!,
      number: n.number!,
      title: n.title ?? '',
      url: n.url ?? '',
      labels: (n.labels?.nodes ?? []).flatMap(l => (l?.name ? [l.name] : [])),
      status: n.projectItems?.nodes?.map(i => i?.fieldValueByName?.name).find(Boolean),
    }))

export const NO_STATUS = 'No project status'

// Projects' order of first appearance; issues without a status go last.
export const groupByStatus = (list: Issue[]): { status: string; items: Issue[] }[] => {
  const groups: { status: string; items: Issue[] }[] = []
  for (const i of list) {
    const status = i.status ?? NO_STATUS
    const g = groups.find(x => x.status === status)
    if (g) g.items.push(i)
    else groups.push({ status, items: [i] })
  }
  return [...groups.filter(g => g.status !== NO_STATUS), ...groups.filter(g => g.status === NO_STATUS)]
}
