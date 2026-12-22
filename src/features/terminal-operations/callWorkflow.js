export const terminalView = value => ['all', 'active', 'done'].includes(value) ? value : 'active'

export const arrivalComplete = call => !!call.arrived && (call.importsComplete ??
  (call.imports ? call.imports.every(c => ['IN_YARD', 'GATED_OUT', 'DELIVERED'].includes(c.dischargeStatus))
    : call.counts.inYard >= call.counts.imports))

export function matchesCallView(call, outgoing, view) {
  const arrived = arrivalComplete(call)
  if (outgoing && !call.departed && !arrived) return false
  const complete = outgoing ? !!call.departed : arrived
  if (view === 'all') return true
  return view === 'done' ? complete : !call.departed && !complete
}
