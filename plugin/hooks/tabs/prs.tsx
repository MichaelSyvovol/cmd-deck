import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Pr } from '../../types'
import { refreshGithub } from '../github'
import { announceMerged } from '../merge-note'
import { checksBadge, firstLine, mergeArgv, reviewBadge, stateNote } from '../prs'
import type { Els } from './hooks'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const armed = atom({ plugin: 'cmd-deck', key: 'armed' } as const, '', { shape: 'armed-1' })
const prMeta = atom({ plugin: 'cmd-deck', key: 'prMeta' } as const, {}, { shape: 'prmeta-1' })
const prs = atom({ plugin: 'cmd-deck', key: 'prs' } as const, [], { shape: 'prs-3' })

export async function prsLabel($: EngineInterface) {
  const meta = await read($, prMeta)
  if (meta.error) return 'PRs !'
  const list = await read($, prs)
  const ready = list.filter(p => p.isReady).length
  return `PRs ${list.length}${ready ? ` · ${ready} ready` : ''}`
}

// The Pull requests tab: refresh, then each repo's open PRs with badges and a two-press merge.
export async function prsBody($: EngineInterface, { Box, Text, Button, Link }: Els, width: number) {
  const list = await read($, prs)
  const meta = await read($, prMeta)
  const armedId = await read($, armed)
  const press = async (pr: Pr) => {
    if (meta.busy) return
    if (armedId !== pr.id) {
      await update($, armed, () => pr.id)
      $.ui.toast(`Press again to ${pr.method}-merge ${pr.id}.`)
      return
    }
    await update($, armed, () => '')
    await update($, prMeta, m => ({ ...m, busy: pr.id }))
    try {
      const r = await $.process.run(mergeArgv(pr), { timeoutMs: 120_000 })
      $.ui.toast(r.exitCode === 0 ? `Merged ${pr.id}.` : `Merge failed for ${pr.id}: ${firstLine(r.stderr || r.stdout)}`)
      if (r.exitCode === 0) await announceMerged($, pr, 'pane', `Pressed merge on ${pr.id} in cmd-deck`)
    } catch (err) {
      $.ui.toast(`Merge failed for ${pr.id}: ${String(err)}`)
    }
    await update($, prMeta, m => ({ ...m, busy: undefined }))
    await refreshGithub($)
  }

  const head = (
    <Box flexDirection="row">
      <Text dimColor>
        {meta.login ? `Repos of ${meta.login}` : 'Your repos'}
        {meta.at !== undefined ? ` · updated ${new Date(meta.at).toTimeString().slice(0, 5)}` : ''}
        {' · '}
      </Text>
      <Button key="refresh" label="Refresh pull requests" hotkey="r" plain onPress={() => void refreshGithub($)}>
        <Text color="cyan">↻ refresh (r)</Text>
      </Button>
    </Box>
  )

  if (meta.error) {
    return (
      <Box flexDirection="column">
        {head}
        <Text color="red">{meta.error}</Text>
      </Box>
    )
  }
  if (list.length === 0) {
    return (
      <Box flexDirection="column">
        {head}
        <Text dimColor>{meta.at !== undefined ? 'No open pull requests.' : 'Loading…'}</Text>
      </Box>
    )
  }

  const repos = [...new Set(list.map(p => p.repo))]
  return (
    <Box flexDirection="column">
      {head}
      <Text dimColor>Merge asks for a second press · squash where the repo allows it</Text>
      {repos.map(repo => (
        <Box flexDirection="column" marginTop={1}>
          <Text bold color="cyan">{repo}</Text>
          {list.filter(p => p.repo === repo).map(pr => {
            const ci = checksBadge(pr.checks, pr.failed, pr.notRun)
            const rv = reviewBadge(pr.review)
            const note = stateNote(pr)
            const title = pr.title.length > width - 8 ? pr.title.slice(0, width - 9) + '…' : pr.title
            const isArmed = armedId === pr.id
            const isBusy = meta.busy === pr.id
            return (
              <Box flexDirection="column">
                <Link href={pr.url} label={`#${pr.number} ${title}`} />
                <Box flexDirection="row">
                  <Text color={ci.color} dimColor={!ci.color}>  {ci.text}</Text>
                  {pr.isReady ? <Text color="green"> · ready</Text> : null}
                  {rv ? <Text color={rv.color}> · {rv.text}</Text> : null}
                  {note ? <Text color="red"> · {note}</Text> : null}
                  <Text dimColor> · {pr.author} </Text>
                  {pr.canMerge ? (
                    <Button key={`merge:${pr.id}`} label={isBusy ? 'merging…' : isArmed ? `confirm ${pr.method} merge` : 'merge'} plain onPress={() => press(pr)}>
                      <Text color={isArmed ? 'red' : 'green'} bold={isArmed}>
                        {isBusy ? '[merging…]' : isArmed ? `[confirm ${pr.method} merge]` : '[merge]'}
                      </Text>
                    </Button>
                  ) : null}
                </Box>
              </Box>
            )
          })}
        </Box>
      ))}
    </Box>
  )
}
