import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { claudeHome } from './collect'
import { isUkrainian, nextLanguage, withLanguage } from './language'

// Declared per file: the engine's state scan follows an atom only when it is written in the file that uses it. Keep the shapes in step across files.
const dictation = atom({ plugin: 'cmd-deck', key: 'dictation' } as const, '' as '' | 'uk' | 'en', { shape: 'dictation-1' })

export async function loadDictation($: EngineInterface): Promise<void> {
  try {
    const language = await $.settings.read({ key: 'language' })
    await update($, dictation, () => (isUkrainian(language) ? 'uk' : 'en'))
  } catch (err) {
    // the button stays hidden; the start path goes on
    $.ui.log(`cmd-deck: dictation language not read: ${String(err)}`)
  }
}

export async function toggleDictation($: EngineInterface): Promise<void> {
  try {
    // claudeHome would give `undefined/.claude` here; refuse rather than write into the current folder.
    if (!(await $.env.get('CLAUDE_CONFIG_DIR')) && !(await $.env.get('USERPROFILE')) && !(await $.env.get('HOME'))) {
      throw new Error('no Claude config folder (CLAUDE_CONFIG_DIR, USERPROFILE and HOME are not set)')
    }
    const path = `${await claudeHome($)}/settings.json`
    let text = ''
    let version = 0
    try {
      version = (await $.fs.stat(path)).version ?? 0
      text = await $.fs.read(path)
    } catch {
      // a missing file is created
      text = ''
      version = 0
    }
    // An existing but empty file may be mid-write by another process.
    if (version !== 0 && text.trim() === '') throw new Error('settings.json is empty, try again')
    let current: unknown
    try {
      current = text.trim() === '' ? undefined : JSON.parse(text).language
    } catch {
      // withLanguage rejects the broken file below
    }
    const next = nextLanguage(current)
    const out = await $.fs.write(path, withLanguage(text, next), { ifVersion: version })
    if (!out.isSet) throw new Error('settings.json changed meanwhile, try again')
    await update($, dictation, () => (next ? 'uk' : 'en'))
    await $.ui.toast(`Dictation: ${next ? 'Ukrainian' : 'English'}`)
  } catch (err) {
    await $.ui.toast(`Couldn't switch dictation: ${(err instanceof Error ? err.message : String(err)).split('\n')[0]}`)
  }
}

// Alt+S at the prompt takes the key at once (the engine lets a key through after 50 ms); the toggle runs off the hook.
export async function dictationKey(toggle: () => unknown, e: { key: string; meta?: boolean; ctrl?: boolean }, next: (e: any) => Promise<any>) {
  if (e.key !== 's' || !e.meta || e.ctrl) return next(e)
  toggle()
  return {}
}
