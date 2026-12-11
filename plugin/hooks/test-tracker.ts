import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import type { TestRun } from '../types'
import { detectTest, median, parseOutcome } from './tests-run'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const testRun = atom({ plugin: 'cmd-deck', key: 'testRun' } as const, null as TestRun | null, { shape: 'testrun-1' })
const tick = atom({ plugin: 'cmd-deck', key: 'tick' } as const, 0, { shape: 'tick-1' })
const view = atom({ plugin: 'cmd-deck', key: 'view' } as const, { cwd: '' }, { shape: 'view-2' })

// shortcut: the interval handle lives in module memory, so a mod reload drops a run in flight; upgrade if reloads during test runs prove common.
let timer: { cancel: () => void } | undefined
// Overlapping runs: only the newest run owns the timer and the chip.
let current = 0

type Out = { stdout?: string; stderr?: string; interrupted?: boolean; backgroundTaskId?: string }

// The hook only watches: the command always runs through next, never from here.
async function track($: EngineInterface, e: any, next: (e: any) => Promise<any>) {
  const label = detectTest(String(e.command ?? ''))
  if (!label) return next(e)
  const id = ++current
  const before = await read($, testRun)
  const { cwd } = await read($, view)
  const root = (cwd ? (await $.vcs.detect({ path: cwd }))?.root : undefined) ?? cwd
  const key = `est:${root}|${label}`
  const saved = await $.store.get(key)
  const past = Array.isArray(saved) ? (saved as number[]) : []
  const startedAt = await $.clock.now()
  await update($, testRun, () => ({ label, startedAt, outcome: 'running' as const, estimateMs: median(past) }))
  timer?.cancel()
  timer = $.clock.every(1000, () => void update($, tick, n => n + 1))

  let r
  try {
    r = await next(e)
  } catch (err) {
    if (id === current) {
      timer?.cancel()
      timer = undefined
      const endedAt = await $.clock.now()
      await update($, testRun, () => ({ label, startedAt, endedAt, outcome: 'unknown' as const }))
    }
    throw err
  }

  if (id === current) {
    timer?.cancel()
    timer = undefined
  }
  if ('deny' in r && r.deny !== undefined) {
    if (id === current) await update($, testRun, () => before)
    return r
  }
  const endedAt = await $.clock.now()
  const out = ((r as { result?: unknown }).result ?? {}) as Out
  let run: TestRun
  if (out.backgroundTaskId) run = { label, startedAt, endedAt, outcome: 'background' }
  else if (out.interrupted) run = { label, startedAt, endedAt, outcome: 'interrupted' }
  else run = { label, startedAt, endedAt, ...parseOutcome(label, `${out.stdout ?? ''}\n${out.stderr ?? ''}`, Boolean((r as { isError?: boolean }).isError)) }
  if (id === current) await update($, testRun, () => run)
  if (run.outcome !== 'background' && run.outcome !== 'interrupted') await $.store.set(key, [...past, endedAt - startedAt].slice(-5))
  return r
}

export const registerTestTracker = (on: On) => {
  on('tool.call', { tool: 'Bash' }, ($, e, next) => track($, e, next))
  on('tool.call', { tool: 'PowerShell' }, ($, e, next) => track($, e, next))
}
