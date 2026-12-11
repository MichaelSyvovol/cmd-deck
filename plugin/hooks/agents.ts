import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { AgentRow } from '../types'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const agents = atom({ plugin: 'cmd-deck', key: 'agents' } as const, [] as AgentRow[], { shape: 'agents-1' })

export const ACTIVE = ['pending', 'running', 'waiting']
const POLL_MS = 3_000

const toRow = (a: AgentRow): AgentRow => ({ id: a.id, description: a.description, type: a.type, status: a.status, startTime: a.startTime })

// Every agent seen this session, in the order first seen (the tab numbers them so).
// The engine's list drops finished agents, so rows it no longer has are kept; one that left
// while still active has ended without a known result and shows as `finished`.
export const mergeAgents = (prev: readonly AgentRow[], list: readonly AgentRow[]): AgentRow[] => {
  const now = new Map(list.map(a => [a.id, a]))
  const seen = new Set(prev.map(a => a.id))
  const kept = prev.map(a => {
    const fresh = now.get(a.id)
    return fresh ? toRow(fresh) : ACTIVE.includes(a.status) ? { ...a, status: 'finished' } : a
  })
  return [...kept, ...list.filter(a => !seen.has(a.id)).map(toRow)]
}

// shortcut: the handle lives in module memory, so a reload drops it; the next spawn or turn restarts it.
let timer: { cancel: () => void } | undefined

export async function refreshAgents($: EngineInterface): Promise<void> {
  try {
    const list = await $.agent.list()
    // Kept with the conversation: a reload, resume or compaction brings the history back; /clear starts without it.
    const rows = await update($, agents, prev => mergeAgents(prev, list), { lasts: 'transcript' })
    const isActive = rows.some(a => ACTIVE.includes(a.status))
    if (isActive && !timer) timer = $.clock.every(POLL_MS, () => void refreshAgents($))
    if (!isActive && timer) {
      timer.cancel()
      timer = undefined
    }
  } catch (err) {
    $.ui.log(`cmd-deck: agent list failed: ${String(err)}`)
  }
}

export const activeCount = (rows: readonly AgentRow[]) => rows.filter(a => ACTIVE.includes(a.status)).length
