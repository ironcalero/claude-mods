import type { Costs, Tokens } from '../types'
import { addCosts, costOf } from './precios'
import type { Usage } from './precios'

type Reply = { model: string; usage: Usage }

// Lo que se va sacando del registro de una sesión. `replies` va por id de respuesta:
// Claude Code escribe cada respuesta en varias líneas con el mismo consumo, y solo cuenta una vez.
export type Ledger = { replies: Map<string, Reply>; parents: Set<string> }

export function newLedger(): Ledger {
  return { replies: new Map(), parents: new Set() }
}

export function addLine(ledger: Ledger, line: string) {
  if (!line.includes('"usage"') || !line.includes('"assistant"')) return
  let row: any
  try {
    row = JSON.parse(line)
  } catch {
    return
  }
  const m = row?.message
  if (row?.type !== 'assistant' || !m?.usage || !m.id || m.model === '<synthetic>') return
  const u = m.usage
  ledger.replies.set(m.id, {
    model: String(m.model ?? ''),
    usage: {
      input_tokens: u.input_tokens,
      output_tokens: u.output_tokens,
      cache_read_input_tokens: u.cache_read_input_tokens,
      cache_creation_input_tokens: u.cache_creation_input_tokens,
      ephemeral_1h_input_tokens: u.cache_creation?.ephemeral_1h_input_tokens,
    },
  })
  // Al continuar una conversación con otro id, sus respuestas anteriores se copian aquí.
  if (row.requestSessionId && row.requestSessionId !== row.sessionId) ledger.parents.add(row.requestSessionId)
}

export function addUsage(t: Tokens, u: Usage): Tokens {
  return {
    input: t.input + (u.input_tokens ?? 0),
    output: t.output + (u.output_tokens ?? 0),
    cacheRead: t.cacheRead + (u.cache_read_input_tokens ?? 0),
    cacheWrite: t.cacheWrite + (u.cache_creation_input_tokens ?? 0),
  }
}

export function totals(ledger: Ledger): { tokens: Tokens; costs: Costs } {
  let tokens: Tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  let costs: Costs = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  for (const { model, usage } of ledger.replies.values()) {
    tokens = addUsage(tokens, usage)
    costs = addCosts(costs, costOf(model, usage))
  }
  return { tokens, costs }
}
