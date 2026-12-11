// Dictation language logic: pure, no engine calls. Edits the user's settings.json text.

const UKRAINIAN_TAGS = ['uk', 'ukrainian', 'українська']

export const isUkrainian = (value: unknown) => {
  if (typeof value !== 'string') return false
  const tag = value.trim().toLowerCase()
  return UKRAINIAN_TAGS.includes(tag) || tag.startsWith('uk-')
}

export const nextLanguage = (current: unknown): 'Ukrainian' | undefined =>
  isUkrainian(current) ? undefined : 'Ukrainian'

// shortcut: re-serialises the whole object, so key order and number formatting may change; upgrade to a surgical edit if that matters.
export const withLanguage = (text: string, value: 'Ukrainian' | undefined) => {
  let obj: Record<string, unknown> = {}
  if (text.trim() !== '') {
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = undefined
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('settings.json is not a JSON object')
    }
    obj = parsed as Record<string, unknown>
  }
  if (value === undefined) delete obj.language
  else obj.language = value
  const indent = text.match(/^([ \t]+)\S/m)?.[1] ?? '  '
  const trailingNewline = text === '' || text.endsWith('\n')
  return JSON.stringify(obj, null, indent) + (trailingNewline ? '\n' : '')
}
