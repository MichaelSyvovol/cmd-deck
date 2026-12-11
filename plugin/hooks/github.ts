import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Issue, Pr } from '../types'

import { failingRunIds, ghQueryArgv, notesArgv, parseGithub, parseNotes } from './gh-query'
import { repoOf } from './logic'
import { announceMerged, vanished } from './merge-note'
import { firstLine } from './prs'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const armed = atom({ plugin: 'cmd-deck', key: 'armed' } as const, '', { shape: 'armed-1' })
const prMeta = atom({ plugin: 'cmd-deck', key: 'prMeta' } as const, {}, { shape: 'prmeta-1' })
const issues = atom({ plugin: 'cmd-deck', key: 'issues' } as const, [] as Issue[], { shape: 'issues-1' })
const view = atom({ plugin: 'cmd-deck', key: 'view' } as const, { cwd: '' }, { shape: 'view-2' })
const prs = atom({ plugin: 'cmd-deck', key: 'prs' } as const, [], { shape: 'prs-3' })

let running: Promise<number> | undefined

// Reads open PRs through the gh CLI (its own login and token); returns how many are open, 0 on failure.
// A refresh already running is shared, so a poll and a button press never start two gh processes.
export function refreshGithub($: EngineInterface): Promise<number> {
  running ??= fetchGithub($).finally(() => { running = undefined })
  return running
}

async function fetchGithub($: EngineInterface): Promise<number> {
  try {
    let login = (await read($, prMeta)).login
    if (!login) {
      const who = await $.process.run(['gh', 'api', 'user', '--jq', '.login'])
      if (who.exitCode !== 0) throw new Error(firstLine(who.stderr) + ' (run `gh auth login`)')
      login = who.stdout.trim()
    }
    const r = await $.process.run(ghQueryArgv(login))
    if (r.exitCode !== 0) throw new Error(firstLine(r.stderr))
    const { prs: list, issues: found, issueTotal } = parseGithub(r.stdout, await fetchNotes($, r.stdout))
    const at = await $.clock.now()
    const before = await read($, prs)
    await update($, prs, () => list)
    await update($, issues, () => found)
    await update($, prMeta, m => ({ ...m, login, at, issueTotal, error: undefined }))
    // A press armed on a PR that is gone no longer confirms anything.
    await update($, armed, id => (list.some(p => p.id === id) ? id : ''))
    await announceVanished($, before as Pr[], list)
    return list.length
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    await update($, prMeta, m => ({ ...m, error: `GitHub: ${message}` }))
    return 0
  }
}

// A PR gone from the list may have been merged on GitHub; tell the session when it was in this session's repo.
async function announceVanished($: EngineInterface, before: Pr[], after: Pr[]) {
  try {
    const here = repoOf((await read($, view)).remote)
    for (const pr of vanished(before, after).filter(p => p.repo === here)) {
      const r = await $.process.run(['gh', 'pr', 'view', String(pr.number), '-R', pr.repo, '--json', 'state'])
      if (r.exitCode === 0 && JSON.parse(r.stdout).state === 'MERGED') $.clock.after(0, () => announceMerged($, pr, 'github')) // outside a command.run hook, which would reject the submit
    }
  } catch {}
}

// Annotations of the failing runs; a failed call only means every red check counts as a real failure.
async function fetchNotes($: EngineInterface, json: string): Promise<Record<string, string>> {
  try {
    const ids = failingRunIds(json)
    if (!ids.length) return {}
    const r = await $.process.run(notesArgv(ids))
    return r.exitCode === 0 ? parseNotes(r.stdout) : {}
  } catch {
    return {}
  }
}
