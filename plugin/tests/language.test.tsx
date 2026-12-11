import { expect, test } from 'claude-code/testing'

import { isUkrainian, nextLanguage, withLanguage } from '../hooks/language'

test('isUkrainian accepts the Ukrainian tags, trimmed and case-blind', () => {
  expect(isUkrainian('Ukrainian')).toBe(true)
  expect(isUkrainian('uk')).toBe(true)
  expect(isUkrainian(' Українська ')).toBe(true)
  expect(isUkrainian('uk-UA')).toBe(true)
  expect(isUkrainian(undefined)).toBe(false)
  expect(isUkrainian('')).toBe(false)
  expect(isUkrainian('English')).toBe(false)
  expect(isUkrainian('French')).toBe(false)
})

test('nextLanguage toggles Ukrainian on and off', () => {
  expect(nextLanguage('Ukrainian')).toBeUndefined()
  expect(nextLanguage(undefined)).toBe('Ukrainian')
  expect(nextLanguage('French')).toBe('Ukrainian')
})

test('withLanguage removes language and keeps the file indent and trailing newline', () => {
  expect(withLanguage('{\n    "a": 1,\n    "language": "Ukrainian",\n    "b": [1]\n}\n', undefined))
    .toBe('{\n    "a": 1,\n    "b": [\n        1\n    ]\n}\n')
})

test('withLanguage adds language without a trailing newline when the input had none', () => {
  expect(withLanguage('{\n  "a": 1\n}', 'Ukrainian')).toBe('{\n  "a": 1,\n  "language": "Ukrainian"\n}')
})

test('withLanguage on empty text writes a fresh object with a trailing newline', () => {
  expect(withLanguage('', 'Ukrainian')).toBe('{\n  "language": "Ukrainian"\n}\n')
})

test('withLanguage refuses text that is not a JSON object', () => {
  expect(() => withLanguage('{ broken', 'Ukrainian')).toThrow(/not a JSON object/)
  expect(() => withLanguage('[1]', 'Ukrainian')).toThrow(/not a JSON object/)
})
