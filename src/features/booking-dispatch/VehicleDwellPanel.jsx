import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { formatPlateNumber } from '../../utils/format'
import { getVehicleDwell, reviewVehicleDwell } from './dispatchService'
import Select from '../../components/ui/Select'
import './VehicleDwellPanel.css'

const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })
const paymentLabels = { PAID: 'Đã thanh toán', UNPAID: 'Chưa thanh toán', REVIEW: 'Chờ xác nhận phí', WAIVED: 'Đã miễn' }
const dateTime = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

function remaining(deadline, now) {
  const milliseconds = Date.parse(deadline) - now
  const exact = Math.floor(Math.abs(milliseconds) / 60_000)
  const minutes = exact < 30 ? exact : Math.floor(exact / 30) * 30
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  const duration = hours ? `${hours} giờ${rest ? ` ${rest} phút` : ''}` : minutes ? `${minutes} phút` : 'dưới 1 phút'
  return { label: `${milliseconds < 0 ? 'Quá' : 'Còn'} ${duration}`,
    detail: `${exact.toLocaleString('vi-VN')} phút thực tế`,
    tone: milliseconds < 0 ? 'overdue' : exact <= 15 ? 'due' : '' }
}

function estimatedFee(visit, now) {
  const seconds = Math.max(0, (now - Date.parse(visit.deadlineAt)) / 1000)
  const rate = Number(visit.rateVnd)
  if (!Number.isFinite(rate)) return '—'
  const rest = seconds % 3600
  return currency.format(Math.floor(seconds / 3600) * rate + (rest === 0 ? 0 : rest <= 1800 ? rate / 2 : rate))
}

function ReviewForm({ visit, onCancel, onSaved }) {
  const [action, setAction] = useState('confirm')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (busy || (action === 'waive' && !reason.trim())) return
    setBusy(true)
    setError('')
    try {
      await reviewVehicleDwell(visit, action === 'waive' ? 0 : visit.calculatedFeeVnd, action === 'waive' ? reason.trim() : 'Xác nhận thu theo biểu phí niêm yết')
      onSaved()
    } catch (err) {
      setError(err.response?.data?.message || 'Không lưu được điều chỉnh.')
      setBusy(false)
    }
  }

  return <form className="vehicle-dwell-review" onSubmit={submit} aria-label="Duyệt phí lưu trú">
    <label>Xử lý
      <Select size="sm" aria-label="Xử lý quá giờ" value={action} onChange={event => setAction(event.target.value)} disabled={busy}>
        <option value="confirm">Xác nhận thu theo biểu phí</option>
        <option value="waive">Miễn do lỗi cảng</option>
      </Select>
    </label>
    <strong>{currency.format(action === 'waive' ? 0 : visit.calculatedFeeVnd)}</strong>
    {action === 'waive' && <label>Lý do lỗi cảng
      <input value={reason} maxLength="500" required onChange={event => setReason(event.target.value)} disabled={busy} />
    </label>}
    <div className="vehicle-dwell-actions">
      <button type="submit" disabled={busy || (action === 'waive' && !reason.trim())}>{busy ? 'Đang lưu…' : 'Xác nhận'}</button>
      <button type="button" disabled={busy} onClick={onCancel}>Hủy</button>
    </div>
    {error && <span role="alert">{error}</span>}
  </form>
}

export default function VehicleDwellPanel({ session, onSelectBooking, view = 'active' }) {
  const [page, setPage] = useState(1)
  const [carrierId, setCarrierId] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('')
  const [companies, setCompanies] = useState([])
  const [review, setReview] = useState(null)
  const [now, setNow] = useState(Date.now)
  const active = view === 'active'
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['vehicle-dwell', session, view, page, carrierId, paymentStatus],
    queryFn: ({ signal }) => getVehicleDwell(view, page, signal, { carrierId, paymentStatus }),
    refetchInterval: 15_000,
    retry: false,
  })
  useEffect(() => { if (data?.companies) setCompanies(data.companies) }, [data?.companies])
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), 5_000)
    return () => clearInterval(timer)
  }, [active])

  return <section className="vehicle-dwell-panel" aria-labelledby="vehicle-dwell-title">
    <header>
      <h2 id="vehicle-dwell-title">{active ? 'Xe trong cảng' : 'Quá giờ lưu trú'}</h2>
    </header>
    {!active && <p>Các lượt đã ra cổng và phát sinh phí quá giờ.</p>}
    <div className="vehicle-dwell-filters">
      <label>Công ty vận tải
        <Select size="sm" aria-label="Công ty vận tải" value={carrierId} onChange={event => { setCarrierId(event.target.value); setPage(1); setReview(null) }}>
          <option value="">Tất cả công ty</option>
          {companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
        </Select>
      </label>
      {!active && <label>Trạng thái thanh toán
        <Select size="sm" aria-label="Trạng thái thanh toán" value={paymentStatus} onChange={event => { setPaymentStatus(event.target.value); setPage(1); setReview(null) }}>
          <option value="">Tất cả trạng thái</option>
          {Object.entries(paymentLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Select>
      </label>}
    </div>
    {isPending && <p role="status">Đang tải lượt xe…</p>}
    {isError && <p role="alert">Không cập nhật được lượt xe. <button type="button" onClick={() => void refetch()}>Thử lại</button></p>}
    {data?.visits?.length === 0 && <p>{carrierId || paymentStatus ? 'Không có lượt xe phù hợp với bộ lọc.' : active ? 'Chưa có lượt lưu trú.' : 'Chưa phát sinh phí quá giờ.'}</p>}
    {!!data?.visits?.length && <div className="vehicle-dwell-table">
      <table>
        <thead><tr><th>Biển số</th><th>Công ty vận tải</th><th>Cổng vào</th><th>{active ? 'Hạn lưu trú' : 'Cổng ra'}</th><th>{active ? 'Lưu trú' : 'Phí quá giờ'}</th>
          {active ? <th>Phí tạm tính</th> : <><th>Trạng thái thanh toán</th><th>Phê duyệt</th></>}</tr></thead>
        <tbody>{data.visits.map(visit => {
          const status = active ? remaining(visit.deadlineAt, now) : null
          const plate = formatPlateNumber(visit.vehiclePlate) || visit.bookingCode
          const timeFormat = dateTime
          return <tr key={visit.id}>
            <td>{active ? <button className="vehicle-dwell-link" type="button" onClick={() => onSelectBooking(visit.bookingId)}>
              {plate}</button> : plate}</td>
            <td>{visit.companyName || '—'}</td>
            <td>{timeFormat.format(new Date(visit.enteredAt))}</td>
            <td>{timeFormat.format(new Date(active ? visit.deadlineAt : visit.exitedAt))}</td>
            <td>{status ? <span title={status.detail} data-tone={status.tone}>{status.label}</span> :
              currency.format(visit.adjustedFeeVnd ?? visit.calculatedFeeVnd)}
              {!active && visit.adjustedFeeVnd !== null && visit.adjustedFeeVnd !== visit.calculatedFeeVnd &&
                <small className="vehicle-dwell-reason"><s>{currency.format(visit.calculatedFeeVnd)}</s></small>}
            </td>
            {active && <td>{estimatedFee(visit, now)}</td>}
            {!active && <td><span className="vehicle-dwell-status" data-status={visit.paymentStatus}>{paymentLabels[visit.paymentStatus] || '—'}</span></td>}
            {!active && <td>
              {!visit.revision && <button type="button" onClick={() => setReview(visit)}>Xử lý quá giờ</button>}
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
