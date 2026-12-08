export type Draft = string

declare module 'claude-code' {
  interface PluginState {
    'model-hint': { draft: Draft }
  }
}
