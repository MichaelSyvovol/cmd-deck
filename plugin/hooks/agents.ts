import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { AgentRow } from '../types'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const agents = atom({ plugin: 'cmd-deck', key: 'agents' } as const, [] as AgentRow[], { shape: 'agents-1' })

export const ACTIVE = ['pending', 'running', 'waiting']
const POLL_MS = 3_000

export const toAgentRows = (list: readonly AgentRow[]): AgentRow[] => {
  const rows = list.map(a => ({ id: a.id, description: a.description, type: a.type, status: a.status, startTime: a.startTime }))
  return [...rows.filter(a => ACTIVE.includes(a.status)), ...rows.filter(a => !ACTIVE.includes(a.status))]
}

// Every agent seen this session: the engine's list drops finished agents, so rows it no longer has are kept.
// One that left the list while still active has ended without a known result: it shows as `finished`.
export const mergeAgents = (prev: readonly AgentRow[], list: readonly AgentRow[]): AgentRow[] => {
  const ids = new Set(list.map(a => a.id))
  const gone = prev.filter(a => !ids.has(a.id)).map(a => (ACTIVE.includes(a.status) ? { ...a, status: 'finished' } : a))
  return toAgentRows([...list, ...gone])
}

// shortcut: the handle lives in module memory, so a reload drops it; the next spawn or turn restarts it.
let timer: { cancel: () => void } | undefined

export async function refreshAgents($: EngineInterface): Promise<void> {
  try {
    const list = await $.agent.list()
    const rows = await update($, agents, prev => mergeAgents(prev, list))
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
