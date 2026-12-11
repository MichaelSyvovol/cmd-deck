import type { TestRun } from '../types'

export const TEST_PATTERNS: { name: string; re: RegExp }[] = [
  { name: 'pytest', re: /^(python3? -m )?pytest\b/ },
  { name: 'plugin test', re: /^claude plugin test\b/ },
  { name: 'npm test', re: /^(npm (run )?test|npx (vitest|jest))\b/ },
  // Called as `python <path>/linux_test.py run`, so it matches anywhere in the segment.
  { name: 'linux gate', re: /linux_test\.py run\b/ },
]

export function detectTest(command: string): string | undefined {
  for (const raw of command.split(/&&|\|\||[;|\n]/)) {
    const seg = raw.trim().replace(/^(\w+=\S*\s+)+/, '')
    const hit = TEST_PATTERNS.find(p => p.re.test(seg))
    if (hit) return hit.name
  }
  return undefined
}

const count = (text: string, re: RegExp) => Number(re.exec(text)?.[1] ?? 0)

export function parseOutcome(label: string, output: string, isError: boolean): { outcome: TestRun['outcome']; summary?: string } {
  if (label === 'pytest') {
    const failed = count(output, /(\d+) failed/)
    if (failed) return { outcome: 'failed', summary: `${failed} failed` }
    const passed = count(output, /(\d+) passed/)
    if (passed && !isError) return { outcome: 'passed', summary: `${passed} passed` }
  } else if (label === 'plugin test') {
    const failed = count(output, /(\d+) fail\b/)
    if (failed) return { outcome: 'failed', summary: `${failed} failed` }
    const passed = count(output, /(\d+) pass\b/)
    if (passed && !isError) return { outcome: 'passed', summary: `${passed} passed` }
  } else if (label === 'linux gate') {
    if (/Linux tests FAILED/.test(output)) return { outcome: 'failed', summary: 'failed' }
    if (/Linux tests PASSED/.test(output)) return { outcome: 'passed', summary: 'passed' }
  }
  return { outcome: isError ? 'failed' : 'unknown' }
}

export function median(ms: number[]): number | undefined {
  if (ms.length === 0) return undefined
  const s = [...ms].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round(((s[s.length / 2 - 1] ?? 0) + (s[s.length / 2] ?? 0)) / 2)
}

// Capped one cell short of full while running: the estimate is a guess, not a promise.
export function bar(elapsedMs: number, estimateMs: number, cells: number): string {
  const filled = Math.max(0, Math.min(cells - 1, Math.floor((elapsedMs / estimateMs) * cells)))
  return '▰'.repeat(filled) + '▱'.repeat(cells - filled)
}

const secs = (ms: number) => `${Math.round(ms / 1000)}s`

export function chipOf(run: TestRun, now: number): { text: string; color?: 'green' | 'red'; dim?: boolean } {
  const took = secs((run.endedAt ?? now) - run.startedAt)
  const { label, summary } = run
  switch (run.outcome) {
    case 'running':
      return { text: run.estimateMs ? `⧗ ${label} ${took} / ~${secs(run.estimateMs)} ${bar(now - run.startedAt, run.estimateMs, 8)}` : `⧗ ${label} ${took}` }
    case 'passed':
      return { text: `✓ ${label} ${summary ?? 'passed'} · ${took}`, color: 'green' }
    case 'failed':
      return { text: `✗ ${label} ${summary ?? 'failed'} · ${took}`, color: 'red' }
    case 'interrupted':
      return { text: `• ${label} interrupted · ${took}`, dim: true }
    case 'background':
      return { text: `⧗ ${label} → background`, dim: true }
    default:
      return { text: `• ${label} done · ${took}`, dim: true }
  }
}
