import React from 'react'
import { pageWindow } from './pageWindow'
export default function Pagination({ total, size, page, onChange, label }) {
  const { current, pages, start, end } = pageWindow(total, size, page)
  if (!total) return null
  return <nav className="tvo-pagination" aria-label={label}>
    <span>{start + 1}–{end} / {total}</span>
    <div><button type="button" className="tvo-button" aria-label={`${label}: trang trước`} disabled={current === 1} onClick={() => onChange(current - 1)}>Trước</button>
      <span aria-live="polite">Trang {current} / {pages}</span>
      <button type="button" className="tvo-button" aria-label={`${label}: trang sau`} disabled={current === pages} onClick={() => onChange(current + 1)}>Sau</button></div>
  </nav>
}
