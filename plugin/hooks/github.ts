import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Issue } from '../types'

import { ghQueryArgv, parseGithub } from './gh-query'
import { firstLine } from './prs'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const armed = atom({ plugin: 'cmd-deck', key: 'armed' } as const, '', { shape: 'armed-1' })
const prMeta = atom({ plugin: 'cmd-deck', key: 'prMeta' } as const, {}, { shape: 'prmeta-1' })
const issues = atom({ plugin: 'cmd-deck', key: 'issues' } as const, [] as Issue[], { shape: 'issues-1' })
const prs = atom({ plugin: 'cmd-deck', key: 'prs' } as const, [], { shape: 'prs-2' })

// Reads open PRs through the gh CLI (its own login and token); returns how many are open, 0 on failure.
export async function refreshGithub($: EngineInterface): Promise<number> {
  try {
    let login = (await read($, prMeta)).login
    if (!login) {
      const who = await $.process.run(['gh', 'api', 'user', '--jq', '.login'])
      if (who.exitCode !== 0) throw new Error(firstLine(who.stderr) + ' (run `gh auth login`)')
      login = who.stdout.trim()
    }
    const r = await $.process.run(ghQueryArgv(login))
    if (r.exitCode !== 0) throw new Error(firstLine(r.stderr))
    const { prs: list, issues: found, issueTotal } = parseGithub(r.stdout)
    const at = await $.clock.now()
    await update($, prs, () => list)
    await update($, issues, () => found)
    await update($, prMeta, m => ({ ...m, login, at, issueTotal, error: undefined }))
    // A press armed on a PR that is gone no longer confirms anything.
    await update($, armed, id => (list.some(p => p.id === id) ? id : ''))
    return list.length
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    await update($, prMeta, m => ({ ...m, error: `GitHub: ${message}` }))
    return 0
  }
}
