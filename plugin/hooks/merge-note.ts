import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Pr } from '../types'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const announced = atom({ plugin: 'cmd-deck', key: 'announced' } as const, [] as string[], { shape: 'announced-1' })

export const mergedText = (pr: Pr, where: 'pane' | 'github') =>
  `PR ${pr.id} "${pr.title}" was merged ${where === 'pane' ? `(${pr.method}) from the cmd-deck pane` : 'on GitHub'}.`

// PRs open in the old list and absent from the new one.
export const vanished = (before: Pr[], after: Pr[]) => before.filter(p => !after.some(a => a.id === p.id))

// Tells the session a PR was merged; marked first so a second refresh never repeats it.
export async function announceMerged($: EngineInterface, pr: Pr, where: 'pane' | 'github', consent?: string) {
  if ((await read($, announced)).includes(pr.id)) return
  await update($, announced, ids => [...ids, pr.id])
  // A rejected submit must not leave the PR marked as sent.
  $.prompt.submit(consent ? { text: mergedText(pr, where), consent } : { text: mergedText(pr, where) })
    .catch(() => update($, announced, ids => ids.filter(id => id !== pr.id)))
}
