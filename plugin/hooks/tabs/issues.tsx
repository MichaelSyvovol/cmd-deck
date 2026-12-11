import { atom, read } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Issue } from '../../types'
import { refreshGithub } from '../github'
import { groupByStatus, issueSearch } from '../issues'
import type { Els } from './hooks'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const issues = atom({ plugin: 'cmd-deck', key: 'issues' } as const, [] as Issue[], { shape: 'issues-1' })
const prMeta = atom({ plugin: 'cmd-deck', key: 'prMeta' } as const, {}, { shape: 'prmeta-1' })

export async function issuesLabel($: EngineInterface) {
  if ((await read($, prMeta)).error) return 'Issues !'
  return `Issues ${(await read($, prMeta)).issueTotal ?? (await read($, issues)).length}`
}

// The Issues tab: view and click-through only; the project status is moved elsewhere.
export async function issuesBody($: EngineInterface, { Box, Text, Button, Link }: Els, width: number) {
  const list = await read($, issues)
  const meta = await read($, prMeta)

  const head = (
    <Box flexDirection="row">
      <Text dimColor>
        {meta.login ? `Assigned to ${meta.login}` : 'Assigned to you'}
        {meta.at !== undefined ? ` · updated ${new Date(meta.at).toTimeString().slice(0, 5)}` : ''}
        {' · '}
      </Text>
      <Button key="refresh" label="Refresh issues" hotkey="r" plain onPress={() => void refreshGithub($)}>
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
        <Text dimColor>{meta.at !== undefined ? 'No open issues assigned to you.' : 'Loading…'}</Text>
      </Box>
    )
  }

  const total = meta.issueTotal ?? list.length
  return (
    <Box flexDirection="column">
      {head}
      {groupByStatus(list).map(group => (
        <Box flexDirection="column" marginTop={1}>
          <Text bold color="cyan">{group.status} ({group.items.length})</Text>
          {group.items.map(i => {
            const title = i.title.length > width - 8 ? i.title.slice(0, width - 9) + '…' : i.title
            return (
              <Box flexDirection="column">
                <Link href={i.url} label={`#${i.number} ${title}`} />
                <Text dimColor>  {i.repo}{i.labels.length ? ` · ${i.labels.join(', ')}` : ''}</Text>
              </Box>
            )
          })}
        </Box>
      ))}
      {total > list.length ? (
        <Box flexDirection="row" marginTop={1}>
          <Text dimColor>showing {list.length} of {total} · </Text>
          <Link href={`https://github.com/issues?q=${encodeURIComponent(issueSearch(meta.login ?? ''))}`} label="more on GitHub" />
        </Box>
      ) : null}
    </Box>
  )
}
