import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Costs, SessionRecord, Tokens } from '../types'
import { addCosts, costOf, reparto, sumCosts } from './precios'
import { addLine, addUsage, newLedger, totals } from './registro'
import type { Ledger } from './registro'

// Cambio fijo USD → EUR. Edítalo si quieres otro.
const EUR_PER_USD = 0.92

const PANE = 'historial-gasto'
const HISTORY_KEY = 'sesiones'
const MAX_SESSIONS = 300
const CHUNK = 2 * 1024 * 1024

const ZERO: Tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
const FREE: Costs = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
// Sesión de la que son las cifras de abajo ('' hasta la primera lectura).
const sid = atom({ plugin: 'contador-gasto', key: 'sid' } as const, '')
const tokens = atom({ plugin: 'contador-gasto', key: 'tokens' } as const, ZERO)
const costs = atom({ plugin: 'contador-gasto', key: 'costs' } as const, FREE)
const usd = atom({ plugin: 'contador-gasto', key: 'usd' } as const, 0)
const title = atom({ plugin: 'contador-gasto', key: 'title' } as const, '')
// Coste total = lo gastado antes (priorUsd, sacado del registro de la sesión)
// + lo que Claude Code ha sumado desde entonces (su coste actual - baseUsd).
const priorUsd = atom({ plugin: 'contador-gasto', key: 'priorUsd' } as const, 0)
const baseUsd = atom({ plugin: 'contador-gasto', key: 'baseUsd' } as const, 0)
// Tokens estimados que se están generando ahora mismo (aún sin cifra real).
const live = atom({ plugin: 'contador-gasto', key: 'live' } as const, 0)

// Datos de la sesión que no hace falta redibujar.
let sessionCwd = ''
let startedAt = 0
let loading: Promise<void> | undefined

function total(t: Tokens) {
  return t.input + t.output + t.cacheWrite + t.cacheRead
}

// 1234567 -> "1,23 M"; 45200 -> "45,2 k"; 812 -> "812"
function short(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2).replace('.', ',')} M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace('.', ',')} k`
  return String(n)
}

function euros(dollars: number) {
  const eur = dollars * EUR_PER_USD
  return `${eur.toFixed(eur < 10 ? 3 : 2).replace('.', ',')} €`
}

function two(n: number) {
  return n < 10 ? `0${n}` : String(n)
}

function when(ms: number) {
  const d = new Date(ms)
  return `${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`
}

async function loadHistory($: EngineInterface): Promise<SessionRecord[]> {
  const raw = await $.store.get(HISTORY_KEY)
  return Array.isArray(raw) ? (raw as SessionRecord[]) : []
}

// Lee un registro por trozos: puede pesar decenas de MB.
async function readLedgerFile($: EngineInterface, path: string, ledger: Ledger) {
  const { size } = await $.fs.stat(path)
  let rest = ''
  for (let offset = 0; offset < size; offset += CHUNK) {
    const lines = (rest + (await $.fs.read(path, { offset, length: Math.min(CHUNK, size - offset) }))).split('\n')
    rest = lines.pop() ?? ''
    for (const line of lines) addLine(ledger, line)
  }
  addLine(ledger, rest)
}

// Los subagentes tienen su propio registro en una carpeta con el nombre de la sesión.
async function readLedgerFolder($: EngineInterface, folder: string, ledger: Ledger, depth: number) {
  if (depth === 0 || !(await $.fs.exists(folder))) return
  for (const entry of await $.fs.list(folder)) {
    const path = `${folder}/${entry.name}`
    if (entry.kind === 'dir') await readLedgerFolder($, path, ledger, depth - 1)
    else if (entry.kind === 'file' && entry.name.endsWith('.jsonl')) await readLedgerFile($, path, ledger)
  }
}

async function loadSession($: EngineInterface, id: string) {
  const ledger = newLedger()
  try {
    const { transcriptPath } = await $.session.info()
    if (transcriptPath && (await $.fs.exists(transcriptPath))) {
      await readLedgerFile($, transcriptPath, ledger)
      await readLedgerFolder($, `${transcriptPath.replace(/\.jsonl$/, '')}/subagents`, ledger, 4)
    }
  } catch {
    // Sin registro legible vale lo que hubiera en el historial.
  }
  const past = totals(ledger)
  const list = await loadHistory($)
  const saved = list.find(s => s.id === id)
  const useSaved = saved !== undefined && total(saved.tokens) > total(past.tokens)

  // Esta sesión continúa otras y ya incluye su gasto: fuera del historial para no sumarlo dos veces.
  if (list.some(s => ledger.parents.has(s.id))) {
    await $.store.set(HISTORY_KEY, list.filter(s => !ledger.parents.has(s.id)))
  }

  const now = (await $.session.usage()).cost?.usd ?? 0
  const before = Math.max(sumCosts(past.costs), saved?.usd ?? 0)
  await update($, tokens, () => (useSaved ? saved.tokens : past.tokens))
  await update($, costs, () => past.costs)
  await update($, priorUsd, () => before)
  await update($, baseUsd, () => now)
  await update($, usd, () => before)
  await update($, title, () => saved?.title ?? '')
  await update($, live, () => 0)
  await update($, sid, () => id)
}

// Deja listas las cifras de la sesión actual: al abrirla, al reanudarla y tras un /clear.
async function ensureSession($: EngineInterface) {
  const id = await $.session.id()
  if ((await read($, sid)) === id) return
  loading ??= loadSession($, id).finally(() => { loading = undefined })
  await loading
}

async function refreshCost($: EngineInterface) {
  const dollars = (await $.session.usage()).cost?.usd
  if (typeof dollars !== 'number') return
  const prior = await read($, priorUsd)
  const base = await read($, baseUsd)
  await update($, usd, () => prior + Math.max(0, dollars - base))
}

async function saveSession($: EngineInterface) {
  await ensureSession($)
  const id = await read($, sid)
  const t = await read($, tokens)
  const dollars = await read($, usd)
  if (total(t) === 0 && dollars === 0) return

  const record: SessionRecord = {
    id,
    title: (await read($, title)) || 'Sesión sin título',
    cwd: sessionCwd,
    startedAt: startedAt || (await $.clock.now()),
    updatedAt: await $.clock.now(),
    tokens: t,
    usd: dollars,
  }
  const others = (await loadHistory($)).filter(s => s.id !== id)
  await $.store.set(HISTORY_KEY, [record, ...others].slice(0, MAX_SESSIONS))
}

async function openHistory($: EngineInterface) {
  await saveSession($)
  await $.ui.open({ id: PANE, title: 'Gasto por sesión' })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    sessionCwd = e.cwd
    startedAt = (await $.session.usage()).startedAt
    await $.command.register({
      name: 'gasto',
      description: 'Abre el historial de gasto (tokens y €) por sesión',
    })
    await ensureSession($)
    await refreshCost($)
    return next(e)
  })

  on('command.run', { command: 'gasto' }, async $ => {
    await openHistory($)
    return { text: 'Historial de gasto abierto.' }
  })

  // Título de la sesión: el principio del primer mensaje.
  on('prompt.submit', async ($, e, next) => {
    await ensureSession($)
    if (!(await read($, title)) && e.text.trim()) {
      const first = e.text.trim().split('\n')[0] ?? ''
      await update($, title, () => (first.length > 60 ? `${first.slice(0, 57)}…` : first))
    }
    return next(e)
  }).catch(($, e, next) => next(e)) // si algo falla aquí, el mensaje se envía igual

  // Cada petición al modelo (mía o de un subagente): mientras llega la respuesta se va
  // estimando lo que se escribe (~4 caracteres por token) y al acabar se suman los tokens reales.
  on('turn.step', async function* ($, e, next) {
    await ensureSession($)
    const stream = next(e)
    let chars = 0
    let shown = 0
    for await (const chunk of stream) {
      if (chunk.kind === 'text' || chunk.kind === 'thinking') {
        chars += chunk.text.length
        // Redibuja cada ~50 tokens, no en cada trocito.
        if (chars - shown >= 200) {
          const added = (chars - shown) / 4
          shown = chars
          await update($, live, n => n + added)
        }
      }
      yield chunk
    }
    const result = await stream.result

    await update($, live, n => Math.max(0, n - shown / 4))
    const u = result.usage
    if (u) {
      await update($, tokens, t => addUsage(t, u))
      await update($, costs, c => addCosts(c, costOf(u.model, u)))
    }
    await refreshCost($)
    return result
  })

  on('turn.complete', async ($, e, next) => {
    if (!e.agentId) await update($, live, () => 0)
    await refreshCost($)
    await saveSession($)
    return next(e)
  })

  // Franja fija encima del prompt, siempre visible.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const t = await read($, tokens)
    const dollars = await read($, usd)
    const writing = await read($, live)
    const split = reparto(await read($, costs)).map(p => `${p.label} ${p.pct} %`).join(' · ')

    return (
      <Box gap={1}>
        <Text bold color="warning">💶 {euros(dollars)}</Text>
        <Text bold>· {short(total(t))} tokens</Text>
        {writing > 0 && <Text color="success">✍ +~{short(Math.round(writing))} generándose</Text>}
        {split !== '' && <Text dimColor>Gasto: {split}</Text>}
        <Button key="historial" label="Historial" hotkey="h" onPress={() => openHistory($)} />
      </Box>
    )
  })

  // Orden de la franja: gasto arriba, mejorar prompt después, sugerencia de modelo al final.
  on('ui.render', { component: 'AbovePromptList' }, async ($, e, next) => {
    const rank = (plugin: string) => {
      const name = plugin.split('@')[0] ?? plugin
      if (name === 'contador-gasto') return 0
      if (name === 'mejorar-prompt') return 1
      if (name === 'model-hint') return 3
      return 2
    }
    const rows = [...e.props.rows].sort((a, b) => rank(a.plugin) - rank(b.plugin))
    return next({ ...e, props: { ...e.props, rows } })
  })

  // Panel con el histórico de sesiones.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const list = await loadHistory($)
    const current = await read($, sid)
    const room = Math.max(3, (e.viewport?.rows ?? 30) - 8)
    const sumUsd = list.reduce((a, s) => a + s.usd, 0)
    const sumTokens = list.reduce((a, s) => a + total(s.tokens), 0)

    return (
      <Box flexDirection="column" gap={1}>
        <Text bold>
          Total: {euros(sumUsd)} · {short(sumTokens)} tokens · {list.length} sesiones
        </Text>
        {list.length === 0 && <Text dimColor>Aún no hay sesiones guardadas.</Text>}
        {list.slice(0, room).map(s => (
          <Box flexDirection="column">
            <Text bold={s.id === current}>
              {s.id === current ? '▶ ' : ''}
              {euros(s.usd)} · {short(total(s.tokens))} tokens · {when(s.updatedAt)}
            </Text>
            <Text dimColor>
              entrada {short(s.tokens.input)} · salida {short(s.tokens.output)} · caché escrita {short(s.tokens.cacheWrite)} · caché leída {short(s.tokens.cacheRead)}
            </Text>
            <Text dimColor>{s.title}</Text>
          </Box>
        ))}
        <Text dimColor>
          Coste estimado por Claude Code en USD, pasado a € con un cambio fijo de {String(EUR_PER_USD).replace('.', ',')}. La factura real puede variar. Al reanudar una sesión se cuenta también lo anterior, leyendo su registro.
        </Text>
      </Box>
    )
  })
}
