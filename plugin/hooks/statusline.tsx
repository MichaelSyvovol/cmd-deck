import { atom, read } from 'claude-code'
import type { On } from 'claude-code'

import { branchUrl } from './logic'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const usage = atom({ plugin: 'cmd-deck', key: 'usage' } as const, { limits: [] }, { shape: 'usage-1' })
const view = atom({ plugin: 'cmd-deck', key: 'view' } as const, { cwd: '' }, { shape: 'view-2' })

const color = (pct: number) => (pct < 50 ? 'green' : pct < 80 ? 'yellow' : 'red')

const bar = (pct: number, cells: number) => {
  const full = Math.max(0, Math.min(cells, Math.round((pct / 100) * cells)))
  return '▰'.repeat(full) + '▱'.repeat(cells - full)
}

const shortPath = (cwd: string) => {
  const parts = cwd.split(/[\\/]+/).filter(Boolean)
  const sep = cwd.includes('\\') ? '\\' : '/'
  return parts.slice(-2).join(sep)
}

// SGR codes come through from statusline.py; strip them to read its first segment (the model).
const plain = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '')

export const registerStatusLine = (on: On) => {
  // The status line takes no Buttons, only Links: the branch links to GitHub, the pane chips live in the band.
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    if (e.props.isManaged) return next(e)
    const { Box, Text, Link } = $.ui.resolve(e)
    const u = await read($, usage)
    const v = await read($, view)
    const model = plain(e.props.text ?? '').split(' · ')[0]?.trim() || 'Claude'
    const wide = e.props.columns >= 110
    const sep = <Text dimColor> │ </Text>

    const parts = [
      <Text color="magenta" bold>◆ {model}</Text>,
      <Text color="cyan">{shortPath(v.cwd)}</Text>,
    ]
    if (v.branch) {
      const href = branchUrl(v.remote, v.branch)
      parts.push(href ? <Link href={href} label={` ${v.branch} ↗`} /> : <Text color="blue"> {v.branch}</Text>)
    }
    if (u.ctx !== undefined) {
      parts.push(
        <Text>
          <Text dimColor>ctx </Text>
          <Text color={color(u.ctx)}>{bar(u.ctx, wide ? 10 : 5)} {Math.round(u.ctx)}%</Text>
        </Text>,
      )
    }
    if (u.cost !== undefined) parts.push(<Text color="green">${u.cost.toFixed(2)}<Text dimColor> est</Text></Text>)
    for (const l of u.limits) {
      const label = l.kind === 'five_hour' ? '5h' : l.kind === 'seven_day' ? '7d' : l.kind
      parts.push(
        <Text>
          <Text dimColor>{label} </Text>
          <Text color={color(l.pct)}>{wide ? bar(l.pct, 5) + ' ' : ''}{Math.round(l.pct)}%</Text>
        </Text>,
      )
    }

    return (
      <Box flexDirection="row">
        {parts.flatMap((p, i) => (i === 0 ? [p] : [sep, p]))}
      </Box>
    )
  })
}
