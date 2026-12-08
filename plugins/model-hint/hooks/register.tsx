import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { suggest } from './suggest'

const draft = atom({ plugin: 'model-hint', key: 'draft' } as const, '')

type Model = 'Haiku' | 'Sonnet' | 'Opus'
type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
type Rule = [RegExp, string, Effort]
type Pick = { model: Model; effort: Effort; why: string }

const ICON = { Haiku: '⚡', Sonnet: '◆', Opus: '★' } as const
const EFFORT_ES = { low: 'bajo', medium: 'medio', high: 'alto', xhigh: 'muy alto', max: 'máximo' } as const

async function labelFor($: EngineInterface) {
  let text = await read($, draft)
  if (!text) text = (await $.prompt.read()).text
  const pick = suggest(text)
  if (!pick) return null
  return `${ICON[pick.model]} Sugerido: ${pick.model} · esfuerzo ${EFFORT_ES[pick.effort]} (${pick.why})`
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

  // Terminal: al final de la línea gris bajo el prompt.
  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || !e.props.isDraft || e.props.isWorking) return next(e)
    const label = await labelFor($)
    if (!label) return next(e)
    return next({ ...e, props: { ...e.props, tail: ` · ${label}` } })
  })

  // App de escritorio, VS Code y móvil: franja justo encima del prompt.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface === 'terminal' || e.props.hasSurvey || e.props.isWorking) return next(e)
    const label = await labelFor($)
    if (!label) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box>
        <Text dimColor>{label}</Text>
      </Box>
    )
  })
}
