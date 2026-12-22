import { useCallback, useEffect, useRef, useState } from 'react'
import { terminalError } from './terminalService'
import { getCurrentToken } from '../../services/sessionValidation'
import { terminalCache } from './terminalCache'
export function useTerminalData(loader, identity, { autoRefresh = true } = {}) {
  const key = `${getCurrentToken() || 'anonymous'}:${identity}`
  const [data, updateData] = useState(() => terminalCache.peek(key) || null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const loaderRef = useRef(loader)
  const previousIdentity = useRef(key)
  const setData = useCallback(value => updateData(previous => {
    const next = typeof value === 'function' ? value(previous) : value
    terminalCache.put(key, next)
    return next
  }), [key])
  loaderRef.current = loader
  useEffect(() => {
    let active = true
    setLoading(true)
    if (previousIdentity.current !== key) { updateData(terminalCache.peek(key) || null); previousIdentity.current = key }
    setError('')
    const load = loaderRef.current
    terminalCache.load(key, () => load()).then(value => {
      if (active) updateData(previous => previous?.version > value?.version ? previous : value)
    }).catch(e => { if (active) setError(terminalError(e)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [key, refresh])
  useEffect(() => {
    if (!autoRefresh) return undefined
    const tick = () => { if (document.visibilityState === 'visible') setRefresh(n => n + 1) }
    const invalidate = event => {
      const committed = event.detail?.call
      const committedKey = committed?.key ? `${getCurrentToken() || 'anonymous'}:${committed.key}` : null
      const retained = terminalCache.invalidate(committedKey, committed)
      if (committedKey === key && event.detail?.historyIncluded) {
        updateData(previous => previous?.version > retained?.version ? previous : retained)
        setError('')
      } else tick()
    }
    const timer = setInterval(tick, 10000)
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('terminal-operations-updated', invalidate)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('terminal-operations-updated', invalidate)
    }
  }, [key, autoRefresh])
  return { data: previousIdentity.current === key ? data : terminalCache.peek(key) || null, setData, error, loading, reload: useCallback(() => setRefresh(n => n + 1), []) }
}
