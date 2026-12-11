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

// The last line that carries counts is the summary, so a rerun's result wins over an earlier one.
function lastCounts(output: string, line: RegExp): { failed: number; passed: number } | undefined {
  for (const l of output.split('\n').reverse()) {
    if (!line.test(l)) continue
    const failed = Number(/(\d+) failed/.exec(l)?.[1] ?? 0)
    const passed = Number(/(\d+) passed/.exec(l)?.[1] ?? 0)
    if (failed || passed) return { failed, passed }
  }
  return undefined
}

function lastNumber(output: string, re: RegExp): number {
  return Number([...output.matchAll(re)].at(-1)?.[1] ?? 0)
}

export function parseOutcome(label: string, output: string, isError: boolean): { outcome: TestRun['outcome']; summary?: string } {
  if (label === 'pytest' || label === 'npm test') {
    const c = lastCounts(output, label === 'pytest' ? /\d+ (failed|passed)/ : /Tests:? .*\d+ (failed|passed)/)
    if (c?.failed) return { outcome: 'failed', summary: `${c.failed} failed` }
    if (c && !isError) return { outcome: 'passed', summary: `${c.passed} passed` }
  } else if (label === 'plugin test') {
    const failed = lastNumber(output, /(\d+) fail\b/g)
    if (failed) return { outcome: 'failed', summary: `${failed} failed` }
    const passed = lastNumber(output, /(\d+) pass\b/g)
    if (passed && !isError) return { outcome: 'passed', summary: `${passed} passed` }
  } else if (label === 'linux gate') {
    const failed = output.lastIndexOf('Linux tests FAILED')
    const passed = output.lastIndexOf('Linux tests PASSED')
    if (failed > passed) return { outcome: 'failed', summary: 'failed' }
    if (passed >= 0) return { outcome: 'passed', summary: 'passed' }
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
