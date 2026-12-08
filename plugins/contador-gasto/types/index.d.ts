export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number }

// Dólares por tipo de token.
export type Costs = { input: number; output: number; cacheRead: number; cacheWrite: number }

export type SessionRecord = {
  id: string
  title: string
  cwd: string
  startedAt: number
  updatedAt: number
  tokens: Tokens
  usd: number
}

declare module 'claude-code' {
  interface PluginState {
    'contador-gasto': {
      sid: string
      tokens: Tokens
      costs: Costs
      usd: number
      priorUsd: number
      baseUsd: number
      title: string
      live: number
    }
  }
}
