export function committedTerminalCall(result, previous) {
  if (previous?.version > result.call.version) return previous
  const history = previous?.history || []
  const event = result.event
  return { ...result.call, history: event
    ? [event, ...history.filter(item => item.occurredAt !== event.occurredAt || item.action !== event.action || item.actor !== event.actor)].slice(0, 30)
    : history }
}
