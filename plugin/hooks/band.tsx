import { atom, read } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import type { AgentRow, Issue, TestRun } from '../types'
import { activeCount } from './agents'
import { toggleDictation } from './dictation'
import { browseArgv, prWebArgv, repoOf } from './logic'
import { showPane } from './pane'
import { ensureStarted } from './register'
import { hookCount } from './tabs/hooks'
import { chipOf } from './tests-run'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const hooks = atom({ plugin: 'cmd-deck', key: 'hooks' } as const, [], { shape: 'hooks-2' })
const off = atom({ plugin: 'cmd-deck', key: 'off' } as const, [], { shape: 'off-1' })
const prMeta = atom({ plugin: 'cmd-deck', key: 'prMeta' } as const, {}, { shape: 'prmeta-1' })
const issues = atom({ plugin: 'cmd-deck', key: 'issues' } as const, [] as Issue[], { shape: 'issues-1' })
const agents = atom({ plugin: 'cmd-deck', key: 'agents' } as const, [] as AgentRow[], { shape: 'agents-1' })
const prs = atom({ plugin: 'cmd-deck', key: 'prs' } as const, [], { shape: 'prs-3' })
const testRun = atom({ plugin: 'cmd-deck', key: 'testRun' } as const, null as TestRun | null, { shape: 'testrun-1' })
const view = atom({ plugin: 'cmd-deck', key: 'view' } as const, { cwd: '' }, { shape: 'view-2' })
const tick = atom({ plugin: 'cmd-deck', key: 'tick' } as const, 0, { shape: 'tick-1' })
const dictation = atom({ plugin: 'cmd-deck', key: 'dictation' } as const, '' as '' | 'uk' | 'en', { shape: 'dictation-1' })

async function browse($: EngineInterface, repo: string, branch?: string) {
  try {
    const r = await $.process.run(browseArgv(repo, branch), { timeoutMs: 15_000 })
    if (r.exitCode !== 0) await $.ui.toast(`Couldn't open GitHub: ${r.stderr.split('\n')[0]}`)
  } catch (err) {
    await $.ui.toast(`Couldn't open GitHub: ${String(err).split('\n')[0]}`)
  }
}

// The branch's pull request, or the branch itself when it has none.
async function openBranch($: EngineInterface, repo: string, branch: string) {
  try {
    const r = await $.process.run(prWebArgv(repo, branch), { timeoutMs: 15_000 })
    if (r.exitCode === 0) return
  } catch {
    // fall through to the branch page
  }
  await browse($, repo, branch)
}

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
    const where = await read($, view)
    const lang = await read($, dictation)
    ensureStarted($, where.cwd)
    const busy = activeCount(await read($, agents))
    await read($, tick) // read so the running chip redraws each second
    if (where.cwd === '' && rows.length === 0 && meta.at === undefined && !meta.error && !run && busy === 0) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const ready = list.filter(p => p.isReady).length
    const chip = run ? chipOf(run, await $.clock.now()) : { text: '' }
    const count = hookCount(rows, await read($, off))
    const repo = repoOf(where.remote)
    return (
      <Box flexDirection="column">
        {where.cwd !== '' && (
          <Box flexDirection="row">
            <Button key="place:deck" label="Open the cmd-deck panels" plain onPress={() => showPane($)}>
              <Text color="magenta">▤ panels</Text>
            </Button>
            {lang !== '' && <Text dimColor>   </Text>}
            {lang !== '' && (
              <Button key="place:dictation" label="Switch dictation language (Alt+S)" plain onPress={() => toggleDictation($)}>
                {lang === 'uk' ? <Text color="green">🎙 UA</Text> : <Text dimColor>🎙 EN</Text>}
              </Button>
            )}
            {where.branch && repo && <Text dimColor>   </Text>}
            {where.branch && repo && (
              <Button key="place:branch" label={`Open the pull request for ${where.branch}, or the branch if it has none`} plain onPress={() => openBranch($, repo, where.branch!)}>
                <Text color="blue">⎇ {where.branch} ↗</Text>
              </Button>
            )}
            {where.branch && !repo && <Text dimColor>   ⎇ {where.branch}</Text>}
            {repo && <Text dimColor>   </Text>}
            {repo && (
              <Button key="place:repo" label={`Open ${repo} on GitHub`} plain onPress={() => browse($, repo)}>
                <Text color="cyan">⌂ {repo} ↗</Text>
              </Button>
            )}
          </Box>
        )}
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
            : <Text color={open.length > 0 ? 'yellow' : undefined} dimColor={open.length === 0}>◎ issues {meta.issueTotal ?? open.length}</Text>}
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
      </Box>
    )
  })
}
