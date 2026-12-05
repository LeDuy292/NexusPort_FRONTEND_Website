import React, { useEffect, useRef, useState } from 'react'

const TURNSTILE_SCRIPT_ID = 'cf-turnstile-api-script'
const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

let scriptPromise = null

function loadTurnstileScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'))
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById(TURNSTILE_SCRIPT_ID)
    if (existing) {
      existing.addEventListener('load', () => resolve(window.turnstile), { once: true })
      existing.addEventListener('error', reject, { once: true })
      return
    }
    const script = document.createElement('script')
    script.id = TURNSTILE_SCRIPT_ID
    script.src = TURNSTILE_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve(window.turnstile)
    script.onerror = (err) => {
      scriptPromise = null
      reject(err)
    }
    document.head.appendChild(script)
  })
  return scriptPromise
}

export default function TurnstileWidget({ siteKey, resetKey = 0, onVerify, onExpire, onError }) {
  const containerRef = useRef(null)
  const widgetIdRef = useRef(null)
  const callbacksRef = useRef({ onVerify, onExpire, onError })
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    callbacksRef.current = { onVerify, onExpire, onError }
  }, [onVerify, onExpire, onError])

  useEffect(() => {
    let cancelled = false
    if (!siteKey) return undefined

    setLoading(true)
    setLoadFailed(false)

    loadTurnstileScript()
      .then((turnstile) => {
        if (cancelled || !containerRef.current || !turnstile) return
        if (widgetIdRef.current !== null) {
          try { turnstile.remove(widgetIdRef.current) } catch { /* ignore */ }
          widgetIdRef.current = null
        }
        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: 'dark',
          size: 'flexible',
          language: 'vi',
          callback: (token) => {
            setLoading(false)
            callbacksRef.current.onVerify?.(token)
          },
          'expired-callback': () => {
            callbacksRef.current.onExpire?.()
          },
          'error-callback': () => {
            setLoading(false)
            callbacksRef.current.onError?.()
          },
        })
        setLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setLoading(false)
        setLoadFailed(true)
        callbacksRef.current.onError?.()
      })

    return () => {
      cancelled = true
      if (widgetIdRef.current !== null && window.turnstile) {
        try { window.turnstile.remove(widgetIdRef.current) } catch { /* ignore */ }
        widgetIdRef.current = null
      }
    }
  }, [siteKey])

  useEffect(() => {
    if (resetKey > 0 && widgetIdRef.current !== null && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current)
      } catch { /* ignore */ }
    }
  }, [resetKey])

  if (loadFailed) {
    return (
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-[12px] text-amber-300">
        Không thể tải khung xác minh Cloudflare Turnstile. Vui lòng kiểm tra kết nối mạng hoặc tắt trình chặn quảng cáo.
      </div>
    )
  }

  return (
    <div className="w-full">
      {loading && (
        <div className="h-[65px] rounded-lg border border-white/12 bg-white/5 flex items-center justify-center text-[12px] text-white/45">
          Đang tải xác minh bảo mật Cloudflare...
        </div>
      )}
      <div ref={containerRef} className={loading ? 'hidden' : 'min-h-[65px] flex items-center'} />
    </div>
  )
}
