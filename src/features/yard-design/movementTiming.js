export function movementElapsedSeconds(startTime, now = Date.now()) {
  const start = Date.parse(startTime)
  return Number.isFinite(start) ? Math.max(0, Math.floor((now - start) / 1000)) : 0
}

export function movementDurationMinutes(startTime, now = Date.now()) {
  return Math.max(1, Math.round(movementElapsedSeconds(startTime, now) / 60))
}
