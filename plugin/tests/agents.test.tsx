import { expect, test } from 'claude-code/testing'

import { toAgentRows } from '../hooks/agents'

const PANE = {
  plugin: 'cmd-deck',
  component: 'Pane',
  requestId: 'cmd-deck',
  props: { title: 'cmd-deck', isFocused: true, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const
const BAND = { isCollapsed: false, isWorking: false, maxRows: 5, bodyColumns: 80, scroll: { offset: 0, bodyRows: 5 }, view: {} }

const agent = (id: string, status: string) => ({ id, description: `invented task ${id}`, type: 'Explore', status, startTime: 0 })

const engine = (on: (event: any, hook: (...a: any[]) => unknown) => unknown, list: unknown[]) => {
  on('agent.list', () => ({ value: list }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.now', () => ({ value: 65_000 }))
  on('clock.every', () => ({ value: { cancel: () => {} } }))
}

test('toAgentRows puts active agents first', () => {
  const rows = toAgentRows([agent('c', 'completed'), agent('r', 'running'), agent('f', 'failed'), agent('w', 'waiting')])
  expect(rows.map(r => r.status)).toEqual(['running', 'waiting', 'completed', 'failed'])
})

test('the Agents tab lists agents with status, on every surface', async ($, on) => {
  engine(on, [agent('a1', 'running'), agent('a2', 'completed')])
  await $.command.run({ command: 'agents-panel', args: '' } as never)

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface } as never)
    await ui.drawn()
    expect(await ui.find({ type: 'Text', text: /invented task a1/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /invented task a2/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /running/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /completed/ })).toBeTruthy()
    await ui.unmount()
  }
})

test('an empty agent list says so', async ($, on) => {
  engine(on, [])
  await $.command.run({ command: 'agents-panel', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: 'No subagents in this session.' })).toBeTruthy()
  await ui.unmount()
})

test('the agents chip shows only while one is active', async ($, on) => {
  engine(on, [agent('a1', 'running'), agent('a2', 'completed')])
  await $.command.run({ command: 'agents-panel', args: '' } as never)
  const band = await $.ui.mount({ plugin: 'cmd-deck', component: 'AbovePrompt', surface: 'terminal', props: { ...BAND, hasSurvey: false } } as never)
  await band.drawn()
  expect(await band.find({ key: 'open:agents' })).toBeTruthy()
  expect(await band.find({ type: 'Text', text: /⚙ agents 1/ })).toBeTruthy()
  await band.unmount()
})

test('with every agent finished there is no chip', async ($, on) => {
  engine(on, [agent('a1', 'completed')])
  await $.command.run({ command: 'agents-panel', args: '' } as never)
  const band = await $.ui.mount({ plugin: 'cmd-deck', component: 'AbovePrompt', surface: 'terminal', props: { ...BAND, hasSurvey: false } } as never)
  await band.drawn()
  expect(await band.find({ key: 'open:agents' })).toBeFalsy()
  await band.unmount()
})

test('the chip opens the Agents tab', async ($, on) => {
  engine(on, [agent('a1', 'running')])
  await $.command.run({ command: 'agents-panel', args: '' } as never)
  const band = await $.ui.mount({ plugin: 'cmd-deck', component: 'AbovePrompt', surface: 'terminal', props: { ...BAND, hasSurvey: false } } as never)
  await band.drawn()
  await band.press({ key: 'open:agents' })
  await band.unmount()

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.drawn()
  expect(await ui.find({ type: 'Text', text: /▸ 4 Agents/ })).toBeTruthy()
  await ui.unmount()
})
