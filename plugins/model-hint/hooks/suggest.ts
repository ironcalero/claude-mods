export type Model = 'Haiku' | 'Sonnet' | 'Opus'
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type Pick = { model: Model; effort: Effort; why: string }
type Rule = [RegExp, string, Effort]

// Palabras completas: no casa "api" dentro de "rápido" ni "función" dentro de "funciona".
// Un \p{L}* al final de una palabra deja pasar sus terminaciones (implementa, implementar...).
function words(...list: string[]): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.join('|')})(?![\\p{L}\\p{N}])`, 'iu')
}

const OPUS: Rule[] = [
  [words('arquitectura', 'architecture', 'dise[ñn]\\p{L}* (?:el|un|una|la) sistema', 'system design'), 'diseño de arquitectura', 'high'],
  [words('refactori[zc]\\p{L}* (?:todo|completo|grande|el proyecto|el repo)', 'migra\\p{L}*', 'migrat\\p{L}*'), 'refactor o migración grande', 'xhigh'],
  [words('race conditions?', 'condici[oó]n de carrera', 'deadlocks?', 'memory leaks?', 'fugas? de memoria', 'intermitente\\p{L}*', 'flaky'), 'depuración difícil', 'xhigh'],
  [words('seguridad', 'vulnerab\\p{L}*', 'security', 'auditor[ií]a', 'audita\\p{L}*', 'audit'), 'seguridad o auditoría', 'xhigh'],
  [words('investiga\\p{L}*', 'research', 'compara\\p{L}* (?:opciones|alternativas)', 'trade-?offs?', 'estrategia', 'strategy'), 'análisis o investigación', 'high'],
  [words('planifica\\p{L}*', 'roadmap', 'plan de \\p{L}+'), 'planificación', 'high'],
  [words('rendimiento', 'performance', 'algoritmos?', 'algorithms?', 'concurrencia', 'concurrency'), 'rendimiento o algoritmos', 'high'],
  [words('todo el (?:repo|proyecto|c[oó]digo)', 'entire (?:repo|codebase)', 'desde cero', 'from scratch'), 'trabajo amplio', 'xhigh'],
]

const SONNET: Rule[] = [
  [words('arregl\\p{L}*', 'corrig\\p{L}*', 'correg\\p{L}*', 'fix\\p{L}*', 'bugs?', 'errores', 'error', 'falla', 'fallo', 'no funciona', 'se rompe', 'crash\\p{L}*'), 'corrección de errores', 'high'],
  [words('implement\\p{L}*', 'crea', 'crear', 'cr[eé]ame', 'a[ñn]ad\\p{L}*', 'agreg\\p{L}*', 'escrib\\p{L}*', 'haz', 'hazme', 'hacer', 'desarroll\\p{L}*', 'build', 'write', 'add', 'create', 'cambia\\p{L}*', 'modific\\p{L}*'), 'implementación', 'medium'],
  [words('tests?', 'pruebas? (?:unitarias|de integraci[oó]n)', 'testea\\p{L}*'), 'tests', 'medium'],
  [words('componentes?', 'components?', 'funci[oó]n', 'funciones', 'functions?', 'endpoints?', 'api', 'apis', 'scripts?', 'c[oó]digo', 'code', 'clases?', 'class', 'mod', 'web', 'app'), 'código', 'medium'],
]

const HAIKU: Rule[] = [
  [/^(?:traduce|translate)(?![\p{L}])/iu, 'traducción', 'low'],
  [/^(?:resume|res[uú]meme|resumen|summari[sz]e|tl;?dr)(?![\p{L}])/iu, 'resumen', 'low'],
  [words('renombr\\p{L}*', 'rename', 'typos?', 'erratas?'), 'cambio mínimo', 'low'],
  [/^(?:formatea|format)(?![\p{L}])/iu, 'formato', 'low'],
  [/^¿?\s*(?:qu[eé] (?:es|son|significa)|what (?:is|are)|define)(?![\p{L}])/iu, 'pregunta rápida', 'low'],
  [/^(?:convierte|convert)(?![\p{L}])/iu, 'conversión simple', 'low'],
]

// Hablar con Claude: saludos, opiniones, reacciones, preguntas sobre lo que ha hecho.
const CHAT = words(
  'hola', 'buenas', 'gracias', 'vale', 'ok', 'okay', 'genial', 'perfecto', 'guay', 'entendido',
  'contigo', 'te parece', 'qu[eé] opinas', 'crees que', 'me gusta', 'no me gusta', 'por qu[eé]',
  'd[oó]nde', 'c[oó]mo (?:se|lo|la|funciona)', 'expl[ií]ca\\p{L}*', 'cu[eé]ntame',
  'thanks', 'hello', 'hi', 'what do you think', 'why',
)

const DEEPER = words('a fondo', 'exhaustiv\\p{L}*', 'con cuidado', 'minucios\\p{L}*', 'en detalle', 'thorough\\p{L}*', 'carefully', 'pi[eé]nsalo bien', 'think hard')
const LIGHTER = words('r[aá]pido', 'quick\\p{L}*', 'brevemente', 'en una l[ií]nea', 'solo dime', 'just tell')

const LEVELS: Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']
function bump(e: Effort, by: number): Effort {
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, LEVELS.indexOf(e) + by))] ?? e
}

function first(rules: Rule[], text: string): Rule | undefined {
  return rules.find(([re]) => re.test(text))
}

export function suggest(raw: string): Pick | null {
  const text = raw.trim()
  if (text.length < 4 || text.startsWith('/')) return null

  const lines = text.split('\n').filter(l => l.trim()).length
  const steps = (text.match(/^\s*(?:\d+[.)]|[-*•])\s/gm) ?? []).length
  const isBig = text.length > 600 || steps >= 4 || lines >= 10

  const opus = first(OPUS, text)
  const sonnet = first(SONNET, text)
  const haiku = first(HAIKU, text)
  const isChat = CHAT.test(text)

  let pick: Pick
  if (opus) {
    pick = { model: 'Opus', why: opus[1], effort: isBig ? bump(opus[2], 1) : opus[2] }
  } else if (isBig) {
    pick = { model: 'Opus', why: 'petición larga o con muchos pasos', effort: 'high' }
  } else if (haiku && text.length < 300) {
    pick = { model: 'Haiku', why: haiku[1], effort: haiku[2] }
  } else if (sonnet && sonnet[1] === 'código' && (isChat || text.includes('?'))) {
    // Solo nombra cosas de código en una pregunta o comentario: es conversación.
    pick = { model: 'Haiku', why: 'pregunta o comentario', effort: 'low' }
  } else if (sonnet) {
    pick = { model: 'Sonnet', why: sonnet[1], effort: sonnet[2] }
  } else if (isChat || text.length < 80) {
    pick = { model: 'Haiku', why: 'conversación', effort: 'low' }
  } else {
    pick = { model: 'Sonnet', why: 'tarea general', effort: 'medium' }
  }

  if (DEEPER.test(text)) pick.effort = bump(pick.effort, 1)
  else if (LIGHTER.test(text)) pick.effort = bump(pick.effort, -1)
  return pick
}
