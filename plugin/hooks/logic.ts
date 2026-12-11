import type { HookRow } from '../types'

// Career Hunter's guard hooks are never switchable (owner rule: the gate is never bypassed).
export const LOCKED_PLUGINS = ['career-hunter']

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000

export type Entry = {
  matcher?: string
  command?: string
  prompt?: string
  url?: string
  server?: string
  tool?: string
  type?: string
  hooks?: Entry[]
}

// What each classic event means, shown above a hook's own description.
export const EVENT_INFO: Record<string, string> = {
  PreToolUse: 'Runs before a tool call; can allow, ask or block it.',
  PostToolUse: 'Runs after a tool call; can add context or warnings, cannot undo it.',
  UserPromptSubmit: 'Runs when you send a prompt; can add context or block the prompt.',
  SessionStart: 'Runs when a session starts, resumes, clears or compacts; can add context.',
  SessionEnd: 'Runs when the session ends; cleanup only.',
  Stop: 'Runs when Claude finishes a turn; can block the stop to make it continue.',
  SubagentStart: 'Runs when a subagent starts; can add context to it.',
  SubagentStop: 'Runs when a subagent finishes; can make it continue.',
  Notification: 'Runs when Claude Code shows a notification.',
  PreCompact: 'Runs before the conversation is compacted.',
}

export const what = (h: Entry) =>
  h.command ?? h.prompt ?? h.url ?? (h.server ? `${h.server}/${h.tool}` : (h.type ?? '?'))

export const rowId = (source: string, event: string, matcher: string | undefined, text: string) =>
  `${source}|${event}|${matcher ?? ''}|${text}`

// Flattens a settings.json / hooks.json `hooks` object into one row per distinct hook.
export const flatten = (source: string, obj: unknown, root?: string): HookRow[] => {
  const rows: HookRow[] = []
  const isPlugin = source.startsWith('plugin:')
  for (const [event, groups] of Object.entries((obj ?? {}) as Record<string, unknown>)) {
    if (!Array.isArray(groups)) continue
    for (const g of groups as Entry[]) {
      for (const h of g?.hooks ?? []) {
        const text = what(h)
        const id = rowId(source, event, g.matcher, text)
        // Same command under one event and matcher (only an `if` differs) is one switch, as the engine lists it.
        if (rows.some(r => r.id === id)) continue
        rows.push({
          id,
          source,
          event,
          matcher: g.matcher,
          what: text,
          root,
          isLive: !isPlugin,
          isLocked: isPlugin && LOCKED_PLUGINS.includes(source.slice(7)),
        })
      }
    }
  }
  return rows
}

// Drops switched-off hooks from one source's `hooks` object, keeping its shape.
export const prune = (source: string, obj: unknown, offIds: string[]) => {
  const out: Record<string, Entry[]> = {}
  for (const [event, groups] of Object.entries((obj ?? {}) as Record<string, unknown>)) {
    if (!Array.isArray(groups)) continue
    const kept = (groups as Entry[])
      .map(g => ({ ...g, hooks: (g?.hooks ?? []).filter(h => !offIds.includes(rowId(source, event, g.matcher, what(h)))) }))
      .filter(g => g.hooks.length > 0)
    if (kept.length > 0) out[event] = kept
  }
  return out
}

// Rebuilds the merged `hooks` from the settings layers minus switched-off entries; policy and plugin layers stay whole.
export const mergeLayers = (
  layers: readonly { source: string; settings: Readonly<Record<string, unknown>> }[],
  offIds: string[],
) => {
  const out: Record<string, Entry[]> = {}
  for (const layer of layers) {
    const kept = layer.source === 'policy' || layer.source === 'plugin'
      ? ((layer.settings.hooks ?? {}) as Record<string, Entry[]>)
      : prune(layer.source, layer.settings.hooks, offIds)
    for (const [event, groups] of Object.entries(kept)) {
      if (Array.isArray(groups)) out[event] = [...(out[event] ?? []), ...groups]
    }
  }
  return out
}

// The plugin's hooks that stay on; a locked plugin keeps all of them.
export const keepPluginHooks = <H extends { event: string; matcher?: string }>(name: string, list: readonly H[], offIds: string[]) =>
  LOCKED_PLUGINS.includes(name)
    ? list
    : list.filter(h => !offIds.includes(rowId(`plugin:${name}`, h.event, h.matcher, what(h as Entry))))

// Script files a hook command names, resolved against the plugin root.
export const scriptPaths = (command: string, root?: string) => {
  const found = command.match(/[A-Za-z]:[\\/][^"'\s]+?\.(?:py|sh|cmd|js|mjs|cjs|ts|ps1)\b|[$\w{}./\\-]+?\.(?:py|sh|cmd|js|mjs|cjs|ts|ps1)\b/g) ?? []
  const out: string[] = []
  for (const raw of found) {
    let p = raw.replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, root ?? '')
    if (!/^[A-Za-z]:|^\//.test(p)) {
      if (!root) continue
      p = `${root}/${p.replace(/^\.?[\\/]/, '')}`
    }
    if (!out.includes(p)) out.push(p)
  }
  return out
}

// `owner/repo` of a GitHub remote URL (https or ssh form).
// shortcut: GitHub remotes only; other hosts get no link. Add their URL patterns if needed.
export const repoOf = (remote: string | undefined) => {
  const m = remote?.match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/)
  return m ? `${m[1]}/${m[2]}` : undefined
}

// `gh browse` opens the repo (or one branch) in the browser; the terminal can't draw OSC 8 links, so a Button runs this.
export const browseArgv = (repo: string, branch?: string) => ['gh', 'browse', '-R', repo, ...(branch ? ['-b', branch] : [])]

// Opens the branch's pull request in the browser; gh exits non-zero when the branch has none.
export const prWebArgv = (repo: string, branch: string) => ['gh', 'pr', 'view', branch, '-R', repo, '--web']

// FNV-1a: a cheap fingerprint to notice that a hook's command or script changed.
export const hash = (text: string) => {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16)
}

export type Shipped = { source: string; event: string; matcher?: string; match: string; text: string }

// The hand-written description for a row: same source and event, matcher if given, command containing `match`.
export const shippedFor = (row: HookRow, list: readonly Shipped[]) =>
  list.find(d =>
    d.source === row.source &&
    d.event === row.event &&
    (d.matcher === undefined || d.matcher === (row.matcher ?? '')) &&
    row.what.includes(d.match),
  )?.text
