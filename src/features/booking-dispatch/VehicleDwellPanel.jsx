import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { formatPlateNumber } from '../../utils/format'
import { getVehicleDwell, reviewVehicleDwell } from './dispatchService'
import './VehicleDwellPanel.css'

const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })
const clock = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' })
const dateTime = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

function remaining(deadline, now) {
  const milliseconds = Date.parse(deadline) - now
  const minutes = Math.ceil(Math.abs(milliseconds) / 60_000)
  if (milliseconds < 0) return { label: `Quá ${minutes} phút`, tone: 'overdue' }
  return { label: `Còn ${minutes} phút`, tone: minutes <= 15 ? 'due' : '' }
}

function ReviewForm({ visit, onCancel, onSaved }) {
  const [action, setAction] = useState('waive')
  const [amount, setAmount] = useState(visit.adjustedFeeVnd || visit.calculatedFeeVnd)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (busy || !reason.trim()) return
    setBusy(true)
    setError('')
    try {
      await reviewVehicleDwell(visit, action === 'waive' ? 0 : Number(amount), reason.trim())
      onSaved()
    } catch (err) {
      setError(err.response?.data?.message || 'Không lưu được điều chỉnh.')
      setBusy(false)
    }
  }

  return <form className="vehicle-dwell-review" onSubmit={submit} aria-label="Duyệt phí lưu trú">
    <label>Xử lý
      <select value={action} onChange={event => setAction(event.target.value)} disabled={busy}>
        <option value="waive">Miễn phí quá giờ</option>
        <option value="adjust">Điều chỉnh phí</option>
      </select>
    </label>
    {action === 'adjust' && <label>Mức phí (đồng)
      <input type="number" required min="0" max={visit.calculatedFeeVnd} step="1"
        value={amount} onChange={event => setAmount(event.target.value)} disabled={busy} />
    </label>}
    <label>Lý do
      <input value={reason} maxLength="500" required onChange={event => setReason(event.target.value)} disabled={busy} />
    </label>
    <div className="vehicle-dwell-actions">
      <button type="submit" disabled={busy || !reason.trim()}>{busy ? 'Đang lưu…' : 'Duyệt'}</button>
      <button type="button" disabled={busy} onClick={onCancel}>Hủy</button>
    </div>
    {error && <span role="alert">{error}</span>}
  </form>
}

export default function VehicleDwellPanel({ session, onSelectBooking }) {
  const [view, setView] = useState('active')
  const [page, setPage] = useState(1)
  const [review, setReview] = useState(null)
  const [now, setNow] = useState(Date.now)
  const active = view === 'active'
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['vehicle-dwell', session, view, page],
    queryFn: ({ signal }) => getVehicleDwell(view, page, signal),
    refetchInterval: 15_000,
    retry: false,
  })
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), 5_000)
    return () => clearInterval(timer)
  }, [active])
  function switchView(tab) {
    setNow(Date.now())
    setView(tab)
    setPage(1)
    setReview(null)
  }

  return <section className="vehicle-dwell-panel" aria-labelledby="vehicle-dwell-title">
    <header>
      <h2 id="vehicle-dwell-title">Lưu trú phương tiện</h2>
      <div className="vehicle-dwell-actions" aria-label="Lọc lượt xe">
        <button type="button" aria-pressed={active} onClick={() => switchView('active')}>Trong cảng</button>
        <button type="button" aria-pressed={!active} onClick={() => switchView('fees')}>Phí quá giờ</button>
      </div>
    </header>
    {isPending && <p role="status">Đang tải lượt xe…</p>}
    {isError && <p role="alert">Không cập nhật được lượt xe. <button type="button" onClick={() => void refetch()}>Thử lại</button></p>}
    {data?.visits?.length === 0 && <p>{active ? 'Chưa có lượt lưu trú.' : 'Chưa phát sinh phí quá giờ.'}</p>}
    {!!data?.visits?.length && <div className="vehicle-dwell-table">
      <table>
        <thead><tr><th>Biển số</th><th>Cổng vào</th><th>{active ? 'Hạn lưu trú' : 'Cổng ra'}</th><th>{active ? 'Lưu trú' : 'Phí quá giờ'}</th>
          {!active && <th>Phê duyệt</th>}</tr></thead>
        <tbody>{data.visits.map(visit => {
          const status = active ? remaining(visit.deadlineAt, now) : null
          const plate = formatPlateNumber(visit.vehiclePlate) || visit.bookingCode
          const timeFormat = active ? clock : dateTime
          return <tr key={visit.id}>
            <td>{active ? <button className="vehicle-dwell-link" type="button" onClick={() => onSelectBooking(visit.bookingId)}>
              {plate}</button> : plate}</td>
            <td>{timeFormat.format(new Date(visit.enteredAt))}</td>
            <td>{timeFormat.format(new Date(active ? visit.deadlineAt : visit.exitedAt))}</td>
            <td>{status ? <span data-tone={status.tone}>{status.label}</span> :
              currency.format(visit.adjustedFeeVnd ?? visit.calculatedFeeVnd)}
              {!active && visit.adjustedFeeVnd !== null && visit.adjustedFeeVnd !== visit.calculatedFeeVnd &&
                <small className="vehicle-dwell-reason"><s>{currency.format(visit.calculatedFeeVnd)}</s></small>}
            </td>
            {!active && <td>
              <button type="button" onClick={() => setReview(visit)}>{visit.revision ? 'Điều chỉnh' : 'Duyệt phí'}</button>
              {visit.reviewReason && <small className="vehicle-dwell-reason">
                {visit.adjustedFeeVnd === 0 ? 'Đã miễn' : 'Đã duyệt'} · {visit.reviewReason}</small>}
            </td>}
          </tr>
        })}</tbody>
      </table>
    </div>}
    {(page > 1 || data?.hasNext) && <nav className="vehicle-dwell-actions" aria-label="Phân trang lưu trú">
      <button type="button" disabled={page <= 1} onClick={() => { setReview(null); setPage(page - 1) }}>Trước</button>
      <span>{page}</span>
      <button type="button" disabled={!data?.hasNext} onClick={() => { setReview(null); setPage(page + 1) }}>Sau</button>
    </nav>}
    {review && <ReviewForm key={review.id} visit={review} onCancel={() => setReview(null)}
      onSaved={() => { setReview(null); void refetch() }} />}
  </section>
}
