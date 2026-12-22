import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import './terminal.css'

export default function DetailDialog({ title, onClose, children }) {
  const dialog = useRef(null)
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])
  return createPortal(<dialog ref={dialog} className="tvo-dialog tvo-detail-dialog" aria-label={title}
    onCancel={event => { event.preventDefault(); onClose() }}>
    <div className="tvo-detail-heading"><h2>{title}</h2><button type="button" autoFocus className="tvo-button" aria-label="Đóng chi tiết" onClick={onClose}><span className="material-symbols-outlined" aria-hidden="true">close</span></button></div>
    {children}
  </dialog>, document.body)
}
