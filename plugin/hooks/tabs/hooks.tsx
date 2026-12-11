import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { HookRow } from '../../types'
import { EVENT_INFO } from '../logic'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const desc = atom({ plugin: 'cmd-deck', key: 'desc' } as const, {}, { shape: 'desc-1' })
const focus = atom({ plugin: 'cmd-deck', key: 'focus' } as const, '', { shape: 'focus-1' })
const hooks = atom({ plugin: 'cmd-deck', key: 'hooks' } as const, [], { shape: 'hooks-2' })
const off = atom({ plugin: 'cmd-deck', key: 'off' } as const, [], { shape: 'off-1' })

export type Els = Pick<ReturnType<EngineInterface['ui']['resolve']>, 'Box' | 'Text' | 'Button' | 'Link'>

export const hookCount = (rows: HookRow[], offIds: string[]) => {
  const n = rows.filter(r => offIds.includes(r.id)).length
  return { on: rows.length - n, total: rows.length, isAnyOff: n > 0 }
}

export async function hooksLabel($: EngineInterface) {
  const count = hookCount(await read($, hooks), await read($, off))
  return `Hooks ${count.on}/${count.total}`
}

export async function hooksBody($: EngineInterface, { Box, Text, Button }: Els, width: number) {
  const rows = await read($, hooks)
  const offIds = await read($, off)
  const descs = await read($, desc)
  const focusId = await read($, focus)
  const focused = rows.find(r => r.id === focusId)

  const toggle = async (row: HookRow) => {
    if (row.isLocked) {
      $.ui.toast('Career Hunter hooks are locked: the safety gate is never switched off.')
      return
    }
    const next = offIds.includes(row.id) ? offIds.filter(id => id !== row.id) : [...offIds, row.id]
    await $.store.set('off', next)
    await update($, off, () => next)
    // Asks the engine for a fresh merge, so a settings hook change can apply at once.
    await $.settings.read()
    $.ui.toast(row.isLive ? `${row.event}: ${next.includes(row.id) ? 'off' : 'on'}` : `${row.event}: applies after restart`)
  }

  if (rows.length === 0) return <Text dimColor>No hooks found.</Text>

  const sources = [...new Set(rows.map(r => r.source))]
  return (
    <Box flexDirection="column">
      <Text dimColor>1-4 switch tabs · Tab/arrows select · Enter or click toggles · ↻ = after restart · 🔒 = locked</Text>
      {focused ? (
        <Box flexDirection="column" borderStyle="round" paddingX={1} marginTop={1}>
          <Text bold>
            {focused.event}{focused.matcher ? `(${focused.matcher})` : ''}
            <Text dimColor> · {focused.source.startsWith('plugin:') ? focused.source.slice(7) : `settings: ${focused.source}`}</Text>
          </Text>
          <Text dimColor>{EVENT_INFO[focused.event] ?? 'Classic hook event.'}</Text>
          <Text>
            {descs[focused.id]?.text ?? 'No description yet: the weekly check writes one.'}
            <Text dimColor>{descs[focused.id]?.by === 'haiku' ? ` (auto, Haiku${descs[focused.id]?.at ? `, ${new Date(descs[focused.id]!.at!).toISOString().slice(0, 10)}` : ''})` : ''}</Text>
          </Text>
          <Text dimColor>$ {focused.what.length > width * 2 ? focused.what.slice(0, width * 2) + '…' : focused.what}</Text>
        </Box>
      ) : (
        <Text dimColor>Select a hook to see what it does.</Text>
      )}
      {sources.map(src => (
        <Box flexDirection="column" marginTop={1}>
          <Text bold color="cyan">{src.startsWith('plugin:') ? src.slice(7) : `settings: ${src}`}</Text>
          {rows.filter(r => r.source === src).map(r => {
            const isOff = offIds.includes(r.id)
            const head = `${r.event}${r.matcher ? `(${r.matcher})` : ''}`
            const room = Math.max(8, width - head.length - 11)
            const tail = r.what.length > room ? r.what.slice(0, room) + '…' : r.what
            if (r.isLocked) {
              return (
                <Button key={r.id} label={`locked ${head}`} plain dimColor onPress={() => toggle(r)}>
                  <Text dimColor>🔒 on  {head} {tail}</Text>
                </Button>
              )
            }
            return (
              <Button key={r.id} label={`${isOff ? 'off' : 'on'} ${head}`} plain onPress={() => toggle(r)}>
                <Text color={isOff ? 'red' : 'green'}>{isOff ? '○ off' : '● on '}</Text>
                <Text> {head} </Text>
                <Text dimColor>{tail}{r.isLive ? '' : ' ↻'}</Text>
              </Button>
            )
          })}
        </Box>
      ))}
    </Box>
  )
}
