import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Tab } from '../types'

import { PANE, registerPane, showPane } from './pane'
import { registerBand } from './band'
import { registerStatusLine } from './statusline'
import { registerTestTracker } from './test-tracker'
import { collect, describe, refreshBranch } from './collect'
import { refreshAgents } from './agents'
import { refreshGithub } from './github'
import { keepPluginHooks, mergeLayers } from './logic'
import { loadOff } from './state'
import { dictationKey, loadDictation, toggleDictation } from './dictation'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const focus = atom({ plugin: 'cmd-deck', key: 'focus' } as const, '', { shape: 'focus-1' })
const off = atom({ plugin: 'cmd-deck', key: 'off' } as const, [], { shape: 'off-1' })
const prs = atom({ plugin: 'cmd-deck', key: 'prs' } as const, [], { shape: 'prs-3' })
const tab = atom({ plugin: 'cmd-deck', key: 'tab' } as const, 'hooks' as Tab, { shape: 'tab-1' })
const usage = atom({ plugin: 'cmd-deck', key: 'usage' } as const, { limits: [] }, { shape: 'usage-1' })
const view = atom({ plugin: 'cmd-deck', key: 'view' } as const, { cwd: '' }, { shape: 'view-2' })

const TITLE = 'cmd-deck'
const PR_POLL_MS = 60_000

// shortcut: module state resets on reload, which is when a re-run is wanted
let started = false
let starting: Promise<void> | undefined

// A mod loaded by /reload-plugins never sees session.start; the first render without a folder runs it.
export function ensureStarted($: EngineInterface, cwd: string) {
  if (cwd !== '' || started) return
  started = true
  void $.clock.after(0, async () => {
    try {
      await start($, await $.session.cwd())
    } catch (err) {
      started = false
      starting = undefined
      $.ui.log(`cmd-deck: start failed: ${String(err)}`)
    }
  })
}

// Every caller awaits the same run, so a draw and session.start never start twice.
export function start($: EngineInterface, cwd: string) {
  started = true
  starting ??= run($, cwd)
  return starting
}

async function run($: EngineInterface, cwd: string) {
  await $.command.register({ name: 'panels', description: 'Open the cmd-deck pane (Hooks, PRs, Issues, Agents)' })
  await $.command.register({ name: 'hooks-panel', description: 'Show every hook of this session with on/off switches' })
  await $.command.register({ name: 'prs-panel', description: 'Show open pull requests in your GitHub repos, with merge buttons' })
  await $.command.register({ name: 'agents-panel', description: "Show this session's subagents and teammates" })
  await $.command.register({ name: 'issues-panel', description: 'Show open GitHub issues assigned to you' })
  const stored = await loadOff($)
  await update($, off, () => stored)
  await update($, view, v => ({ ...v, cwd }))
  await refreshBranch($, cwd)
  await loadDictation($)
  await collect($, cwd)
  try {
    await describe($, false)
    // The weekly check runs off the start path so the session isn't held up.
    $.clock.after(10_000, () => describe($, true))
  } catch (err) {
    $.ui.log(`cmd-deck: descriptions failed: ${String(err)}`)
  }
  await refreshAgents($)
  void $.ui.open({ id: PANE, title: TITLE })
  // gh calls stay off the start path; with a PR ready to merge, the pane starts on the PR tab.
  $.clock.after(2_000, async () => {
    await refreshGithub($)
    if ((await read($, prs)).some(p => p.isReady)) await update($, tab, () => 'prs')
  })
  $.clock.every(PR_POLL_MS, () => void refreshGithub($))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await start($, e.cwd)
    return next(e)
  })

  on('ui.focus', { requestId: PANE }, async ($, e, next) => {
    const el = e.element
    if (el) await update($, focus, () => el)
    return next(e)
  })

  on('ui.key', { component: 'Prompt', key: 's' }, async ($, e, next) => dictationKey(() => $.clock.after(0, () => toggleDictation($)), e, next))

  on('command.run', { command: 'panels' }, async $ => showPane($))
  on('command.run', { command: 'hooks-panel' }, async $ => showPane($, 'hooks'))
  on('command.run', { command: 'prs-panel' }, async $ => showPane($, 'prs'))
  on('command.run', { command: 'issues-panel' }, async $ => showPane($, 'issues'))
  on('command.run', { command: 'agents-panel' }, async $ => {
    await refreshAgents($)
    return showPane($, 'agents')
  })

  on('agent.spawn', async ($, e, next) => {
    const out = await next(e)
    await refreshAgents($)
    return out
  })
  on('turn.complete', async ($, e, next) => {
    const out = await next(e)
    await refreshAgents($)
    return out
  })

  on('session.measure', async ($, e, next) => {
    await update($, usage, () => ({
      ctx: e.context.percent,
      cost: e.cost?.usd,
      limits: e.rateLimits.map(r => ({ kind: r.kind, pct: r.percentUsed })),
    }))
    return next(e)
  })

  on('session.state', async ($, e, next) => {
    if (e.status === 'idle') {
      const { cwd } = await read($, view)
      if (cwd) await refreshBranch($, cwd)
    }
    return next(e)
  })

  // Settings hooks: the merged settings leave out switched-off entries, source by source.
  on('settings.read', async ($, e, next) => {
    const merged = await next(e)
    if (e.source) return merged
    const offIds = await loadOff($)
    if (offIds.length === 0) return merged
    return { ...merged, hooks: mergeLayers(e.layers, offIds) }
  }).catch(($, e, next) => (next.called ? undefined : next(e)))

  // Plugin hooks: a switched-off entry stays out when the plugin loads (next session start).
  on('plugin.register', async ($, e, next) => {
    const keep = keepPluginHooks(e.name, e.provides.hooks, await loadOff($))
    if (keep.length === e.provides.hooks.length) return next(e)
    return next({ ...e, provides: { ...e.provides, hooks: keep } })
  }).catch(($, e, next) => (next.called ? next(e) : { allow: true }))


  registerStatusLine(on)
  registerBand(on)
  registerPane(on)
  registerTestTracker(on)
}
