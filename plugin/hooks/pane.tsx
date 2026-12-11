import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import { refreshGithub } from './github'
import type { Tab } from '../types'
import { hooksBody, hooksLabel } from './tabs/hooks'
import type { Els } from './tabs/hooks'
import { agentsBody, agentsLabel } from './tabs/agents'
import { issuesBody, issuesLabel } from './tabs/issues'
import { prsBody, prsLabel } from './tabs/prs'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const tab = atom({ plugin: 'cmd-deck', key: 'tab' } as const, 'hooks' as Tab, { shape: 'tab-1' })

// One pane with a tab per kind of list; /panels and the per-tab commands all open it.
export const PANE = 'cmd-deck'
const TITLE = 'cmd-deck'

// The engine follows $ only into named function declarations, never through a stored function,
// so tab content is dispatched by id here instead of through function fields on the spec.
export type TabSpec = { id: Tab; hotkey: string }

export const TABS: TabSpec[] = [
  { id: 'hooks', hotkey: '1' },
  { id: 'prs', hotkey: '2' },
  { id: 'issues', hotkey: '3' },
  { id: 'agents', hotkey: '4' },
]

function tabLabel($: EngineInterface, id: Tab) {
  if (id === 'agents') return agentsLabel($)
  if (id === 'issues') return issuesLabel($)
  return id === 'prs' ? prsLabel($) : hooksLabel($)
}

function tabBody($: EngineInterface, id: Tab, els: Els, width: number) {
  if (id === 'agents') return agentsBody($, els, width)
  if (id === 'issues') return issuesBody($, els, width)
  return id === 'prs' ? prsBody($, els, width) : hooksBody($, els, width)
}

// Docks the pane; below 110 columns a docked pane waits, so the full-window seat is the fallback (Escape closes it).
async function openPane($: EngineInterface, name: string) {
  const docked = await $.ui.open({ id: PANE, title: TITLE, focus: true })
  if (docked.isPlaced) return { text: `${name} pane opened.` }
  const full = await $.ui.open({ id: PANE, title: TITLE, focus: true, placement: 'full', closeOnEscape: true })
  return {
    text: full.isPlaced
      ? `${name} pane opened full-window (terminal too narrow to dock it). Escape closes it.`
      : `${name} pane is open but not drawn: ${full.reason}`,
  }
}

export async function showPane($: EngineInterface, to?: Tab) {
  if (to) await update($, tab, () => to)
  const now = await read($, tab)
  // The pane opens first (it shows "Loading…"), then the list is fetched.
  const out = await openPane($, now === 'prs' ? 'Pull requests' : now === 'issues' ? 'Issues' : now === 'agents' ? 'Agents' : 'Hooks')
  if (to === 'prs' || to === 'issues') await refreshGithub($)
  return out
}

export const registerPane = (on: On) => {
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Link } = $.ui.resolve(e)
    const current = await read($, tab)
    const width = Math.max(30, e.props.bodyColumns - 4)

    // Active tab: marker, bold and color, so it never rests on color alone.
    const tabButton = (id: Tab, hotkey: string, text: string) => {
      const isActive = current === id
      return (
        <Button key={`tab:${id}`} label={`${text} tab`} hotkey={hotkey} plain onPress={() => update($, tab, () => id)}>
          <Text bold={isActive} color={isActive ? 'cyan' : undefined} dimColor={!isActive}>
            {isActive ? `▸ ${hotkey} ${text} ` : `  ${hotkey} ${text} `}
          </Text>
        </Button>
      )
    }
    const buttons: JSX.Element[] = []
    for (const t of TABS) {
      if (buttons.length > 0) buttons.push(<Text dimColor> </Text>)
      buttons.push(tabButton(t.id, t.hotkey, await tabLabel($, t.id)))
    }
    const tabBar = (
      <Box flexDirection="column">
        <Box flexDirection="row">{buttons}</Box>
        <Text dimColor>{'─'.repeat(width)}</Text>
      </Box>
    )

    return (
      <Box flexDirection="column">
        {tabBar}
        {await tabBody($, current, { Box, Text, Button, Link }, width)}
      </Box>
    )
  })
}
