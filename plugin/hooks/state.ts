import type { EngineInterface } from 'claude-code'

// The atoms are declared in each file that reads or writes them (the engine's state scan needs that); only the store loader is shared.
export async function loadOff($: EngineInterface) {
  const v = await $.store.get('off')
  return Array.isArray(v) ? (v as string[]) : []
}
