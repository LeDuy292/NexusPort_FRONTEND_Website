import { terminalCache } from './terminalCache.js'
import { getCurrentToken } from '../../services/sessionValidation.js'

export function rememberTerminalCall(call) {
  const key = `${getCurrentToken() || 'anonymous'}:${call.key}`
  const previous = terminalCache.peek(key)
  terminalCache.put(key, { ...call, ...(previous?.history ? { history: previous.history } : {}) })
}
export function preloadTerminalCall(discharge) {
  void import('./TerminalCall').catch(() => {})
  if (discharge) void import('../../pages/Yard/YardOperationsDashboard').catch(() => {})
}
