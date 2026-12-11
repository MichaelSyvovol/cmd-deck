import { atom, read } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { AgentRow } from '../../types'
import type { Els } from './hooks'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const agents = atom({ plugin: 'cmd-deck', key: 'agents' } as const, [] as AgentRow[], { shape: 'agents-1' })

const LOOK: Record<string, { glyph: string; color?: string; dim?: boolean }> = {
  running: { glyph: '●', color: 'yellow' },
  pending: { glyph: '◌', color: 'yellow' },
  waiting: { glyph: '◌', color: 'yellow' },
  completed: { glyph: '✓', color: 'green' },
  finished: { glyph: '✓', dim: true },
  failed: { glyph: '✗', color: 'red' },
  killed: { glyph: '✗', color: 'red' },
  idle: { glyph: '○', dim: true },
}

const ACTIVE = new Set(['pending', 'running', 'waiting'])

const elapsed = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
}

export async function agentsLabel($: EngineInterface) {
  return `Agents ${(await read($, agents)).length}`
}

export async function agentsBody($: EngineInterface, { Box, Text }: Els, width: number) {
  const list = await read($, agents)
  if (list.length === 0) return <Text dimColor>No subagents in this session.</Text>
  const now = await $.clock.now()
  return (
    <Box flexDirection="column">
      {list.map((a, i) => {
        const look = LOOK[a.status] ?? { glyph: '·', dim: true }
        const text = a.description.length > width - 28 ? a.description.slice(0, Math.max(1, width - 29)) + '…' : a.description
        return (
          <Box flexDirection="row">
            <Text dimColor>{String(i + 1).padStart(String(list.length).length)}. </Text>
            <Text color={look.color} dimColor={look.dim}>{look.glyph} {a.status} </Text>
            <Text>{text}</Text>
            <Text dimColor> {a.type}{a.startTime !== undefined && ACTIVE.has(a.status) ? ` · ${elapsed(now - a.startTime)}` : ''}</Text>
          </Box>
        )
      })}
    </Box>
  )
}
