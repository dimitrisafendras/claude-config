export type StatusLine = { name: string; text: string }

declare module 'claude-code' {
  interface PluginState {
    'status-pane': { lines: Shaped<StatusLine[]> }
  }
}
