import type { Costs } from '../types'

// Dólares por millón de tokens, los mismos que usa Claude Code 2.1.335.
// Solo sirven para el reparto en % y para lo gastado antes de reanudar una sesión:
// lo demás lo calcula Claude Code. Si sale un modelo nuevo, añádelo aquí.
type Price = { input: number; output: number; write5m: number; write1h: number; read: number }

const price = (input: number, output: number, read: number): Price => ({
  input,
  output,
  read,
  write5m: input * 1.25,
  write1h: input * 2,
})

const OPUS_55 = price(4, 20, 0.2)

// Gana el primero que coincide con el principio del nombre: los más concretos, antes.
const PRICES: [string, Price][] = [
  ['claude-haiku-5-5', price(0.1, 0.5, 0.01)],
  ['claude-haiku-4-5', price(1, 5, 0.1)],
  ['claude-sonnet-5-5', price(2, 10, 0.1)],
  ['claude-sonnet-5', price(2, 10, 0.2)],
  ['claude-sonnet-4', price(3, 15, 0.3)],
  ['claude-opus-5-5', OPUS_55],
  ['claude-opus-5', price(5, 25, 0.5)],
  ['claude-opus-4-5', price(5, 25, 0.5)],
  ['claude-opus-4-6', price(5, 25, 0.5)],
  ['claude-opus-4-7', price(5, 25, 0.5)],
  ['claude-opus-4-8', price(5, 25, 0.5)],
  ['claude-opus-4', price(15, 75, 1.5)],
  ['claude-fable-5-2', price(8, 40, 0.2)],
  ['claude-fable-5-1', price(10, 50, 0.25)],
  ['claude-fable-5', price(10, 50, 1)],
]
// Haiku 5.5 sube de precio cuando el envío pasa de 100.000 tokens.
const HAIKU_55_LONG = price(0.5, 2.5, 0.05)

export type Usage = {
  input_tokens?: number
  output_tokens?: number
  cache_read_input_tokens?: number
  cache_creation_input_tokens?: number
  ephemeral_1h_input_tokens?: number
}

// Lo que cuesta una respuesta, en dólares y por tipo de token.
export function costOf(model: string, u: Usage): Costs {
  const input = u.input_tokens ?? 0
  const read = u.cache_read_input_tokens ?? 0
  const write = u.cache_creation_input_tokens ?? 0
  const write1h = Math.min(write, u.ephemeral_1h_input_tokens ?? 0)
  let p = PRICES.find(([name]) => model.startsWith(name))?.[1] ?? OPUS_55
  if (model.startsWith('claude-haiku-5-5') && input + read + write > 100_000) p = HAIKU_55_LONG
  return {
    input: (input * p.input) / 1e6,
    output: ((u.output_tokens ?? 0) * p.output) / 1e6,
    cacheRead: (read * p.read) / 1e6,
    cacheWrite: (write1h * p.write1h + (write - write1h) * p.write5m) / 1e6,
  }
}

export function addCosts(a: Costs, b: Costs): Costs {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
  }
}

export function sumCosts(c: Costs) {
  return c.input + c.output + c.cacheRead + c.cacheWrite
}

// Reparto del gasto en %, de mayor a menor. Suma siempre 100 (menos lo que no llega al 1 %).
export function reparto(c: Costs): { label: string; pct: number }[] {
  const sum = sumCosts(c)
  if (sum <= 0) return []
  const rows = [
    { label: 'caché leída', cost: c.cacheRead },
    { label: 'caché escrita', cost: c.cacheWrite },
    { label: 'salida', cost: c.output },
    { label: 'entrada', cost: c.input },
  ].map(p => {
    const exact = (p.cost / sum) * 100
    return { label: p.label, pct: Math.floor(exact), rest: exact - Math.floor(exact) }
  })
  // Los puntos que se pierden al redondear van a quien tenía más decimales.
  const missing = 100 - rows.reduce((a, r) => a + r.pct, 0)
  ;[...rows].sort((a, b) => b.rest - a.rest).slice(0, missing).forEach(r => { r.pct += 1 })
  return rows
    .filter(r => r.pct > 0)
    .sort((a, b) => b.pct - a.pct)
    .map(({ label, pct }) => ({ label, pct }))
}
