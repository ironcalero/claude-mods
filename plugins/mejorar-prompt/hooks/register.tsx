import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Status } from '../types'

const draft = atom({ plugin: 'mejorar-prompt', key: 'draft' } as const, '')
const status = atom({ plugin: 'mejorar-prompt', key: 'status' } as const, 'idle' as Status)
// El texto que había antes de mejorarlo, para poder deshacer.
const original = atom({ plugin: 'mejorar-prompt', key: 'original' } as const, '')
const improved = atom({ plugin: 'mejorar-prompt', key: 'improved' } as const, '')

const MIN_CHARS = 12

const SYSTEM = `Eres un experto en escribir prompts para Claude Code, un asistente de programación.
Reescribe el borrador del usuario como un prompt claro y completo, en el mismo idioma en que está escrito.

Usa este formato, una sección por línea, con la etiqueta en negrita y sin otras cabeceras:
**Tarea:** qué hay que hacer, concreto y en una o dos frases.
**Contexto:** proyecto, tecnologías, público o situación que el borrador menciona o deja claros.
**Requisitos:** restricciones, herramientas o skills a usar, estilo. Omite la sección si no hay ninguno.
**Pregúntame primero:** las dudas que de verdad cambian el resultado y el borrador no resuelve. Omite la sección si no hay ninguna.
**Resultado esperado:** qué entregable debe salir y cómo se sabrá que está bien.

Reglas:
- No inventes datos: lo que falte va a "Pregúntame primero", nunca como un hecho.
- Conserva todo lo que el usuario pidió, sus nombres, rutas y términos exactos.
- Sé breve: nada de relleno ni frases de cortesía.
- Si el borrador es solo conversación (un saludo, un agradecimiento, una pregunta corta), devuélvelo corregido y mejor redactado, sin formato de secciones.
- Responde únicamente con el prompt reescrito, sin introducción ni comentarios.`

async function improve($: EngineInterface) {
  if ((await read($, status)) === 'working') return
  const text = ((await $.prompt.read()).text || (await read($, draft))).trim()
  if (text.length < MIN_CHARS) return

  await update($, status, () => 'working' as Status)
  const result = await $.model.complete({
    model: 'sonnet',
    effort: 'low',
    maxTokens: 1500,
    timeoutMs: 60_000,
    system: SYSTEM,
    prompt: `Borrador del usuario:\n<borrador>\n${text}\n</borrador>`,
  })

  if (!result.isAnswered || !result.text.trim()) {
    await update($, status, () => 'idle' as Status)
    $.ui.toast('No se pudo mejorar el prompt. Inténtalo de nuevo.')
    return
  }

  const better = result.text.trim()
  await update($, original, () => text)
  await update($, improved, () => better)
  await $.prompt.fill({ text: better, mode: 'replace' })
  await update($, draft, () => better)
  await update($, status, () => 'idle' as Status)
}

async function undo($: EngineInterface) {
  const before = await read($, original)
  if (!before) return
  await $.prompt.fill({ text: before, mode: 'replace' })
  await update($, draft, () => before)
  await update($, improved, () => '')
}

export const register: Register = on => {
  on('prompt.edit', async ($, e, next) => {
    const box = await next(e)
    await update($, draft, () => box.text)
    return box
  })

  on('prompt.change', async ($, e, next) => {
    await update($, draft, () => e.text)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || e.props.isWorking) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)

    if ((await read($, status)) === 'working') {
      return (
        <Box>
          <Text dimColor>✨ Mejorando el prompt…</Text>
        </Box>
      )
    }

    const text = (await read($, draft)).trim()
    const after = await read($, improved)
    const canUndo = after !== '' && text === after.trim()

    if (text.length < MIN_CHARS && !canUndo) return next(e)

    return (
      <Box gap={1}>
        {canUndo ? (
          <Button key="undo" label="Deshacer mejora" hotkey="u" onPress={() => undo($)} />
        ) : (
          <Button key="improve" label="✨ Mejorar prompt" hotkey="e" variant="primary" onPress={() => improve($)} />
        )}
      </Box>
    )
  })
}
