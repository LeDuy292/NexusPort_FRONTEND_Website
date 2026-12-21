import { useEffect, useMemo, useRef, useState } from 'react'
import { shippingLineApi } from '../api/shippingLineApi'

export default function ManifestContainerNumber({
  container,
  index,
  direction = 'EXPORT',
  usedContainerNumbers = [],
  onChange,
  onSelect,
  onResult,
  onRegister,
  fieldClass,
}) {
  const number = container.containerNumber.trim().toUpperCase().replace(/[\s-]+/g, '')
  const [retry, setRetry] = useState(0)
  const [open, setOpen] = useState(false)
  const [loadingList, setLoadingList] = useState(false)
  const [suggestions, setSuggestions] = useState([])
  const [activeIdx, setActiveIdx] = useState(-1)
  const wrapperRef = useRef(null)
  const lastSelectedRef = useRef('')

  const usedSet = useMemo(
    () => new Set(usedContainerNumbers.map(n => String(n || '').trim().toUpperCase()).filter(Boolean)),
    [usedContainerNumbers],
  )

  useEffect(() => {
    const handleOutside = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  // Tra cứu danh sách container chưa được dùng khớp theo mã đang nhập
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoadingList(true)
    const timer = setTimeout(async () => {
      try {
        const list = await shippingLineApi.searchAvailableManifestContainers(number, 20, direction)
        if (cancelled) return
        const filtered = (Array.isArray(list) ? list : []).filter(
          item => item?.containerNumber && !usedSet.has(item.containerNumber.toUpperCase()),
        )
        setSuggestions(filtered)
        setActiveIdx(filtered.length > 0 ? 0 : -1)
      } catch {
        if (!cancelled) setSuggestions([])
      } finally {
        if (!cancelled) setLoadingList(false)
      }
    }, 180)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [number, open, usedSet, direction])

  // Tra cứu chính xác khi người dùng tự gõ đủ 11 ký tự
  useEffect(() => {
    if (number.length !== 11) return
    if (lastSelectedRef.current === number && container.lookupStatus === 'found' && retry === 0) return
    let cancelled = false
    onResult(index, number, null, 'checking')
    const timer = setTimeout(async () => {
      try {
        const identity = await shippingLineApi.lookupManifestContainer(number, direction)
        if (!cancelled) onResult(index, number, identity, identity ? 'found' : 'missing')
      } catch (e) {
        if (!cancelled) onResult(index, number, null, 'error', e.message || 'Không thể tra cứu container. Vui lòng thử lại.')
      }
    }, 300)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [number, index, onResult, retry, direction])

  const pickSuggestion = (item) => {
    lastSelectedRef.current = item.containerNumber
    setOpen(false)
    if (onSelect) {
      onSelect(item)
    } else {
      onChange(item.containerNumber)
      onResult(index, item.containerNumber, item, 'found')
    }
  }

  const handleKeyDown = (e) => {
    if (!open || suggestions.length === 0) {
      if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false) }
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx(i => (i + 1) % suggestions.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx(i => (i <= 0 ? suggestions.length - 1 : i - 1))
    } else if (e.key === 'Enter' && activeIdx >= 0 && suggestions[activeIdx]) {
      e.preventDefault()
      pickSuggestion(suggestions[activeIdx])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
    }
  }

  const invalid = container.lookupStatus === 'missing' || container.lookupStatus === 'error'
  return <div ref={wrapperRef} className="relative">
    <label className="text-sm block">Số container *<input required maxLength={11} autoComplete="off" aria-invalid={invalid}
      aria-describedby={`manifest-container-hint-${index}`} aria-expanded={open} aria-autocomplete="list"
      className={`${fieldClass} ${invalid ? 'border-red-400' : ''}`}
      value={container.containerNumber}
      onFocus={() => setOpen(true)}
      onKeyDown={handleKeyDown}
      onChange={e => {
        lastSelectedRef.current = ''
        setOpen(true)
        onChange(e.target.value.toUpperCase().replace(/[\s-]+/g, ''))
      }}
      placeholder="Gõ mã để chọn container khả dụng (VD: MSCU...)" /></label>

    {open && (
      <div role="listbox" className="absolute left-0 right-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-chalk bg-white shadow-lg">
        <div className="sticky top-0 flex items-center justify-between border-b border-chalk bg-fog/80 px-3 py-1.5 text-[11px] font-semibold text-slate">
          <span>
            {direction === 'IMPORT'
              ? 'Container khả dụng đang nằm trong bãi (chiều nhập)'
              : 'Container khả dụng chưa vào bãi / chưa giữ vị trí (chiều xuất)'}
          </span>
          {loadingList && <span>Đang tìm…</span>}
        </div>
        {!loadingList && suggestions.length === 0 ? (
          <p className="px-3 py-2.5 text-xs text-slate">
            {number
              ? `Không tìm thấy container ${direction === 'IMPORT' ? 'đang nằm trong bãi' : 'chưa vào bãi / chưa giữ vị trí'} khớp "${number}".`
              : `Chưa có container khả dụng cho chiều ${direction === 'IMPORT' ? 'nhập' : 'xuất'}.`}
          </p>
        ) : (
          suggestions.map((item, idx) => (
            <button
              key={item.containerId || item.containerNumber}
              type="button"
              role="option"
              aria-selected={idx === activeIdx}
              onMouseDown={e => { e.preventDefault(); pickSuggestion(item) }}
              onMouseEnter={() => setActiveIdx(idx)}
              className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition ${
                idx === activeIdx ? 'bg-orange-50 text-ink' : 'hover:bg-fog/60'
              }`}
            >
              <span className="font-mono font-bold text-sm text-ink">{item.containerNumber}</span>
              <span className="flex items-center gap-1.5 text-slate">
                <span>{[item.isoSizeType, item.isoType].filter(Boolean).join(' · ')}</span>
                {item.isReefer && <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">❄ Lạnh</span>}
              </span>
            </button>
          ))
        )}
      </div>
    )}

    <div id={`manifest-container-hint-${index}`} aria-live="polite" className="mt-1 text-xs">
      {container.lookupStatus === 'checking' && <p className="text-slate">Đang kiểm tra container…</p>}
      {container.lookupStatus === 'missing' && <><p className="text-red-600">Container không tồn tại trong hệ thống.</p>
        <button type="button" className="mt-1 text-signal-orange underline font-semibold" onClick={() => onRegister(number)}>Khai báo container rồi quay lại vận đơn</button></>}
      {container.lookupStatus === 'error' && <><p className="text-red-600">{container.lookupError}</p><button type="button" className="mt-1 underline text-signal-orange" onClick={() => setRetry(n => n + 1)}>Thử tra cứu lại</button></>}
    </div>
  </div>
}
