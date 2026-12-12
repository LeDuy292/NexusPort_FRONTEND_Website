import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import './Toast.css'

// Shared version of the existing yard/dispatcher top-right, four-second toast.
export default function Toast({ message, onClose, duration = 4000 }) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!message) return undefined
    const timer = setTimeout(() => close.current?.(), duration)
    return () => clearTimeout(timer)
  }, [message, duration])
  if (!message) return null
  return createPortal(<div className="np-toast" role="status" aria-live="polite">
    <span className="material-symbols-outlined" aria-hidden="true">check_circle</span>
    <span>{message}</span>
    <button type="button" aria-label="Đóng thông báo" onClick={() => close.current?.()}><span className="material-symbols-outlined" aria-hidden="true">close</span></button>
  </div>, document.body)
}
