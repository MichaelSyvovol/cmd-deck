export type HookRow = {
  id: string
  source: string
  event: string
  matcher?: string
  what: string
  root?: string
  isLive: boolean
  isLocked: boolean
}

export type Desc = { text: string; by: 'claude' | 'haiku'; at?: number }

export type Usage = {
  ctx?: number
  cost?: number
  limits: { kind: string; pct: number }[]
}

export type View = { cwd: string; branch?: string; remote?: string }

export type Tab = 'hooks' | 'prs' | 'issues' | 'agents'

export type MergeMethod = 'squash' | 'merge' | 'rebase'

export type Pr = {
  id: string
  repo: string
  number: number
  title: string
  url: string
  author: string
  isDraft: boolean
  checks: string
  review: string
  mergeState: string
  canMerge: boolean
  method: MergeMethod
  isReady: boolean
  failed: string[]
  // Checks GitHub never started (billing or no runner), kept apart from real failures.
  notRun: string[]
}

export type Issue = { id: string; repo: string; number: number; title: string; url: string; labels: string[]; status?: string }

export type AgentRow = { id: string; description: string; type: string; status: string; startTime?: number }

export type PrMeta = { login?: string; at?: number; error?: string; busy?: string; issueTotal?: number }

export type TestRun = {
  label: string
  startedAt: number
  endedAt?: number
  outcome: 'running' | 'passed' | 'failed' | 'unknown' | 'interrupted' | 'background'
  summary?: string
  estimateMs?: number
}

declare module 'claude-code' {
  interface PluginState {
    'cmd-deck': {
      hooks: Shaped<HookRow[]>
      off: Shaped<string[]>
      usage: Shaped<Usage>
      view: Shaped<View>
      desc: Shaped<Record<string, Desc>>
      focus: Shaped<string>
      prs: Shaped<Pr[]>
      issues: Shaped<Issue[]>
      agents: Shaped<AgentRow[]>
      prMeta: Shaped<PrMeta>
      armed: Shaped<string>
      announced: Shaped<string[]>
      tab: Shaped<Tab>
      testRun: Shaped<TestRun | null>
      tick: Shaped<number>
      dictation: Shaped<'' | 'uk' | 'en'>
    }
  }
}
