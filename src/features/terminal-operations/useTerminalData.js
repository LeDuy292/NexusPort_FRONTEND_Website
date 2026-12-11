import { useCallback, useEffect, useRef, useState } from 'react'
import { terminalError } from './terminalService'
export function useTerminalData(loader, identity) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const loaderRef = useRef(loader)
  const previousIdentity = useRef(identity)
  loaderRef.current = loader
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    if (previousIdentity.current !== identity) { setData(null); previousIdentity.current = identity }
    setError('')
    loaderRef.current(controller.signal).then(value => {
      if (!controller.signal.aborted) setData(value)
    }).catch(e => { if (!controller.signal.aborted) setError(terminalError(e)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [identity, refresh])
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') setRefresh(n => n + 1) }
    const timer = setInterval(tick, 60000)
    return () => clearInterval(timer)
  }, [identity])
  return { data, setData, error, loading, reload: useCallback(() => setRefresh(n => n + 1), []) }
}
