export type Status = 'idle' | 'working'

declare module 'claude-code' {
  interface PluginState {
    'mejorar-prompt': { draft: string; status: Status; original: string; improved: string }
  }
}
