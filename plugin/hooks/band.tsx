import { atom, read } from 'claude-code'
import type { On } from 'claude-code'

import type { AgentRow, Issue, TestRun } from '../types'
import { activeCount } from './agents'
import { showPane } from './pane'
import { hookCount } from './tabs/hooks'
import { chipOf } from './tests-run'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const hooks = atom({ plugin: 'cmd-deck', key: 'hooks' } as const, [], { shape: 'hooks-2' })
const off = atom({ plugin: 'cmd-deck', key: 'off' } as const, [], { shape: 'off-1' })
const prMeta = atom({ plugin: 'cmd-deck', key: 'prMeta' } as const, {}, { shape: 'prmeta-1' })
const issues = atom({ plugin: 'cmd-deck', key: 'issues' } as const, [] as Issue[], { shape: 'issues-1' })
const agents = atom({ plugin: 'cmd-deck', key: 'agents' } as const, [] as AgentRow[], { shape: 'agents-1' })
const prs = atom({ plugin: 'cmd-deck', key: 'prs' } as const, [], { shape: 'prs-2' })
const testRun = atom({ plugin: 'cmd-deck', key: 'testRun' } as const, null as TestRun | null, { shape: 'testrun-1' })
const tick = atom({ plugin: 'cmd-deck', key: 'tick' } as const, 0, { shape: 'tick-1' })

export const registerBand = (on: On) => {
  // One row above the prompt: clickable chips that open the pane on a tab. No hotkeys here:
  // a band Button's digit hotkey answers a digit typed into an empty prompt.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const rows = await read($, hooks)
    const list = await read($, prs)
    const meta = await read($, prMeta)
    const open = await read($, issues)
    const run = await read($, testRun)
    const busy = activeCount(await read($, agents))
    await read($, tick) // read so the running chip redraws each second
    if (rows.length === 0 && meta.at === undefined && !meta.error && !run && busy === 0) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const ready = list.filter(p => p.isReady).length
    const chip = run ? chipOf(run, await $.clock.now()) : { text: '' }
    const count = hookCount(rows, await read($, off))
    return (
      <Box flexDirection="row">
        <Button key="open:hooks" label={`Open hooks tab, ${count.on} of ${count.total} on`} plain onPress={() => showPane($, 'hooks')}>
          <Text color={count.isAnyOff ? 'yellow' : 'green'}>● hooks {count.on}/{count.total}</Text>
        </Button>
        <Text dimColor>   </Text>
        <Button key="open:prs" label={`Open pull requests tab, ${list.length} open`} plain onPress={() => showPane($, 'prs')}>
          {meta.error
            ? <Text color="red">⇅ PRs !</Text>
            : <Text color={list.length > 0 ? 'yellow' : undefined} dimColor={list.length === 0}>⇅ PRs {list.length}{ready ? ` (${ready} ready)` : ''}</Text>}
        </Button>
        <Text dimColor>   </Text>
        <Button key="open:issues" label={`Open issues tab, ${open.length} assigned`} plain onPress={() => showPane($, 'issues')}>
          {meta.error
            ? <Text color="red">◎ issues !</Text>
            : <Text color={open.length > 0 ? 'yellow' : undefined} dimColor={open.length === 0}>◎ issues {open.length}</Text>}
        </Button>
        {busy > 0 && <Text dimColor>   </Text>}
        {busy > 0 && (
          <Button key="open:agents" label={`Open agents tab, ${busy} active`} plain onPress={() => showPane($, 'agents')}>
            <Text color="yellow">⚙ agents {busy}</Text>
          </Button>
        )}
        {run && <Text dimColor>   </Text>}
        {run && <Text color={chip.color} dimColor={chip.dim}>{chip.text}</Text>}
      </Box>
    )
  })
}
