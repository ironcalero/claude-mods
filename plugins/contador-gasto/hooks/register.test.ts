import { expect, mock, test } from 'claude-code/testing'

const reply = (id: string, extra = {}) =>
  JSON.stringify({
    type: 'assistant',
    sessionId: 's1',
    ...extra,
    message: {
      id,
      model: 'claude-opus-5-5',
      usage: {
        input_tokens: 0,
        output_tokens: 50_000,
        cache_read_input_tokens: 5_000_000,
        cache_creation_input_tokens: 125_000,
        cache_creation: { ephemeral_1h_input_tokens: 125_000 },
      },
    },
  })

const BAND = {
  plugin: 'contador-gasto',
  component: 'AbovePrompt',
  surface: 'desktop',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 9 },
    view: {},
  },
} as const

test('al reanudar cuenta toda la sesión, sin repetidos, y sigue sumando', async ($, on) => {
  // "a" está repetida, como la escribe Claude Code; "b" viene de la sesión que esta continúa.
  const log = [reply('a'), reply('a'), reply('b', { requestSessionId: 's0' })].join('\n')
  let cost = 7 // Claude Code ya llevaba algo en su propia cuenta: no debe sumarse dos veces.
  mock.clock(on)
  mock.store(on)
  on('session.id', () => ({ value: 's1' }))
  on('session.info', () => ({ value: { transcriptPath: '/p/s1.jsonl' } as never }))
  on('session.usage', () => ({ value: { startedAt: 1, context: {}, rateLimits: [], cost: { usd: cost } } as never }))
  on('fs.exists', (_, e) => ({ value: e.path.endsWith('s1.jsonl') }))
  on('fs.stat', () => ({ value: { kind: 'file', size: log.length, mtimeMs: 0, isLink: false } }))
  on('fs.read', () => ({ value: log }))
  on('command.register', () => ({ value: { command: 'gasto' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BAND)
  // 2 respuestas x (1 $ salida + 1 $ caché leída + 1 $ caché escrita) = 6 $ = 5,52 €
  expect((await ui.find({ type: 'Text', text: /€/ }))?.text).toBe('💶 5,520 €')
  expect((await ui.find({ type: 'Text', text: /tokens/ }))?.text).toBe('· 10,35 M tokens')
  expect((await ui.find({ type: 'Text', text: /Gasto/ }))?.text).toBe(
    'Gasto: caché leída 34 % · caché escrita 33 % · salida 33 %',
  )

  // Claude Code suma 1 $ más; recargar el mod no vuelve a leer ni pierde nada.
  cost = 8
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect((await ui.find({ type: 'Text', text: /€/ }))?.text).toBe('💶 6,440 €')
  await ui.unmount()
})
