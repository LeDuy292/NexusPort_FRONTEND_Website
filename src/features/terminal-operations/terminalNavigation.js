import { terminalCache } from './terminalCache.js'
import { getCurrentToken } from '../../services/sessionValidation.js'

export function rememberTerminalCall(call) {
  if (call.summary) return
  const key = `${getCurrentToken() || 'anonymous'}:${call.key}`
  const previous = terminalCache.peek(key)
  terminalCache.put(key, { ...call, ...(previous?.history ? { history: previous.history } : {}) })
}
export function preloadTerminalCall(discharge, call) {
  void import('./TerminalCall').catch(() => {})
  if (discharge) void import('../../pages/Yard/YardOperationsDashboard').catch(() => {})
  if (call?.summary) {
    const key = `${getCurrentToken() || 'anonymous'}:${call.key}`
    if (!terminalCache.peek(key)) void terminalCache.load(key, async () => {
      const { terminalService } = await import('./terminalService.js')
      return terminalService.call(call.key)
    }).catch(() => {})
  }
}
