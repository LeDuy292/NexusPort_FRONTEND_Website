import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import api from '../../services/expressApiClient'
import useAuth from '../../hooks/useAuth'
import PrimaryButton from '../../components/PrimaryButton'
import './CarrierBilling.css'
import BillingReceipt from './BillingReceipt'

const money = n => Number(n || 0).toLocaleString('vi-VN') + ' đ'
const date = v => v ? new Date(v).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'
const labels = { PAID: 'Đã thanh toán', SUCCEEDED: 'Đã thanh toán', PENDING: 'Chờ thanh toán', SUBMITTED: 'Đang xử lý', UNPAID: 'Chưa thanh toán', REVIEW: 'Chờ cảng xác nhận', WAIVED: 'Đã miễn do lỗi cảng', FAILED: 'Thất bại', CANCELLED: 'Đã hủy' }
function Icon({ name, className = '' }) {
  return <span className={`material-symbols-outlined ${className}`} aria-hidden="true">{name}</span>
}
function Status({ value }) {
  const tone = ['PAID', 'SUCCEEDED'].includes(value) ? 'paid' : ['PENDING', 'UNPAID'].includes(value) ? 'pending' : value === 'FAILED' ? 'failed' : value === 'REVIEW' || value === 'SUBMITTED' ? 'review' : 'neutral'
  return <span className={`carrier-billing-status ${tone}`}><i aria-hidden="true" />{labels[value] || value}</span>
}
function Empty({ extra }) {
  return <div className="carrier-billing-empty"><Icon name={extra ? 'receipt_long' : 'account_balance_wallet'} /><h3>{extra ? 'Chưa có chi phí phát sinh' : 'Chưa có giao dịch thanh toán'}</h3><p>{extra ? 'Các khoản quá giờ lưu trú, phí đảo container và phí hư hỏng container sẽ hiển thị tại đây.' : 'Các giao dịch của lịch cổng và đơn dịch vụ sẽ hiển thị tại đây.'}</p></div>
}

export default function CarrierBilling() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [receipt, setReceipt] = useState(null)
  useEffect(() => {
    if (params.get('tab') === 'extra') { setTab('extra'); setPage(1) }
    const id = params.get('chargeId')
    if (id) setReceipt({ kind: 'dwell', id })
  }, [params])
  const [tab, setTab] = useState('gate')
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const { data, isPending, isFetching, error, refetch } = useQuery({ queryKey: ['carrier-billing', user?.id, page], queryFn: () => api.get(`/carrier-billing?page=${page}`), refetchInterval: 30000 })
  const hasNext = tab === 'gate' ? data?.paymentHasNext : data?.extraHasNext
  const extra = tab === 'extra'
  const charges = [
    ...(data?.dwell || []).map(x => ({ ...x, kind: 'dwell', title: 'Quá giờ lưu trú' })),
    ...(data?.shifting || []).map(x => ({
      ...x,
      kind: 'shifting',
      title: (x.chargeKind === 'power' || String(x.code || '').startsWith('DN-'))
        ? 'Phí điện container lạnh'
        : (x.chargeKind === 'damage' || String(x.code || '').startsWith('HH-')) ? 'Phí hư hỏng container' : 'Đảo container',
    })),
  ]
  useEffect(() => {
    if (!user?.id) return
    const key = 'carrier-payment:' + user.id
    let pending
    try {
      const kind = params.get('paymentKind'), id = params.get('paymentId')
      if (['dwell', 'shifting'].includes(kind) && /^[0-9a-f-]{36}$/i.test(id || '')) {
        pending = { kind, id }
        sessionStorage.setItem(key, JSON.stringify(pending))
      } else pending = JSON.parse(sessionStorage.getItem(key) || 'null')
    } catch { return }
    if (!pending || !['dwell', 'shifting'].includes(pending.kind)) return
    let disposed = false, running = false, attempts = 0, timer
    const check = async () => {
      if (disposed || running || attempts >= 12) return
      running = true; attempts++
      try {
        const result = await api.post('/carrier-billing/' + pending.kind + '/' + pending.id + '/sync', {})
        if (disposed) return
        if (['PAID', 'CANCELLED'].includes(result.status)) {
          sessionStorage.removeItem(key)
          clearInterval(timer)
          setMessage({ ok: result.status === 'PAID', text: result.status === 'PAID' ? 'Thanh toán thành công.' : 'Thanh toán chưa hoàn tất. Bạn có thể thử lại.' })
          const next = new URLSearchParams(params)
          next.delete('paymentKind'); next.delete('paymentId')
          setParams(next, { replace: true })
          await refetch()
          window.dispatchEvent(new Event('cargo_notification_updated'))
        }
      } catch {
        if (!disposed && attempts >= 12) setMessage({ ok: false, text: 'Chưa kiểm tra được thanh toán. Vui lòng tải lại trang sau ít phút.' })
      } finally { running = false }
    }
    timer = setInterval(() => { if (attempts >= 12) clearInterval(timer); else void check() }, 5000)
    window.addEventListener('focus', check)
    void check()
    return () => { disposed = true; clearInterval(timer); window.removeEventListener('focus', check) }
  }, [user?.id, params, setParams, refetch])

  async function pay(charge) {
    if (busy) return
    setBusy(true); setMessage(null)
    try {
      const result = await api.post('/carrier-billing/' + charge.kind + '/' + charge.id + '/payment', {})
      if (result.status === 'PAID') {
        setMessage({ ok: true, text: 'Khoản phí này đã được thanh toán.' })
        await refetch()
        window.dispatchEvent(new Event('cargo_notification_updated'))
        return
      }
      if (!result.checkoutUrl) throw new Error('Chưa tạo được liên kết thanh toán. Vui lòng thử lại.')
      const url = new URL(result.checkoutUrl)
      if (url.protocol !== 'https:') throw new Error('Liên kết thanh toán không hợp lệ.')
      try { sessionStorage.setItem('carrier-payment:' + user.id, JSON.stringify({ kind: charge.kind, id: charge.id })) } catch { /* Return URL also identifies the payment. */ }
      window.location.assign(url.href)
    } catch (e) { setMessage({ ok: false, text: e.message }) }
    finally { setBusy(false) }
  }
  return <main className="carrier-billing-page">
    <header className="carrier-billing-heading">
      <div><h1>Chi phí &amp; thanh toán</h1><p>Theo dõi giao dịch, chi phí phát sinh và phiếu thanh toán theo từng lần.</p></div>
      <button type="button" className="carrier-billing-button" disabled={isFetching || busy} onClick={() => void refetch()}><Icon name="refresh" className={isFetching ? 'animate-spin' : ''} />Làm mới</button>
    </header>

    <div className="carrier-billing-overview">
      <section className="carrier-billing-balance" aria-label="Phí quá giờ chưa thanh toán">
        <div className="carrier-billing-card-label"><span>Quá giờ chưa thanh toán</span><span className="carrier-billing-icon"><Icon name="account_balance_wallet" /></span></div>
        <strong>{data ? money(data.totals.dwellUnpaid) : '—'}</strong>
        <p>Các khoản đã được cảng xác nhận thu phí</p>
      </section>

    </div>

    {error && <div className="carrier-billing-notice error" role="alert"><Icon name="error" /><span>{error.message}</span><button type="button" onClick={() => void refetch()}>Thử lại</button></div>}
    {message && <div className={`carrier-billing-notice ${message.ok ? 'success' : 'error'}`} role={message.ok ? 'status' : 'alert'}><Icon name={message.ok ? 'check_circle' : 'error'} /><span>{message.text}</span></div>}

    <section className="carrier-billing-ledger" aria-label="Danh sách chi phí và giao dịch">
      <div className="carrier-billing-ledger-top"><nav className="carrier-billing-tabs" aria-label="Loại chi phí">{[['gate', 'Thanh toán lịch cổng', 'payments'], ['extra', 'Chi phí phát sinh', 'receipt_long']].map(([key, label, icon]) => <button type="button" key={key} aria-pressed={tab === key} disabled={busy} onClick={() => { setTab(key); setPage(1) }}><Icon name={icon} />{label}</button>)}</nav></div>
      <div className="carrier-billing-table-title"><h2>{extra ? 'Chi phí phát sinh' : 'Lịch sử thanh toán'}</h2><p>{extra ? 'Phí quá giờ lưu trú và đảo container, kèm trạng thái xử lý.' : 'Giao dịch thanh toán lịch cổng và đơn dịch vụ ePort.'}</p></div>
      {isPending ? <div className="carrier-billing-loading" role="status"><Icon name="progress_activity" className="animate-spin" />Đang tải giao dịch…</div> : data ? <>
        {!extra && (!data.payments.length ? <Empty /> : <div className="carrier-billing-table-wrap"><table><thead><tr><th>Giao dịch</th><th>Đơn dịch vụ</th><th className="amount">Số tiền</th><th>Trạng thái</th><th>Thời gian</th><th>Phiếu thanh toán</th></tr></thead><tbody>{data.payments.map(p => <tr key={p.id}><td><strong className="carrier-billing-reference">{p.number}</strong></td><td><Link className="carrier-billing-link" to={`/services?orderId=${p.orderId}&tab=payments`}>{p.orderNumber}<Icon name="arrow_outward" /></Link></td><td className="amount"><strong>{money(p.amount)}</strong></td><td><Status value={p.status} /></td><td className="carrier-billing-date">{date(p.createdAt)}</td><td><button type="button" className="carrier-billing-button" onClick={() => setReceipt({ kind: 'gate', id: p.id })}><Icon name="receipt_long" />Xem phiếu</button></td></tr>)}</tbody></table></div>)}
        {extra && (!charges.length ? <Empty extra /> : <div className="carrier-billing-table-wrap"><table><thead><tr><th>Khoản phí / Booking</th><th>Xe / Container</th><th className="amount">Phí gốc</th><th className="amount">Phải trả</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{charges.map(p => <tr key={`${p.kind}:${p.id}`}><td><strong>{p.title}</strong><span className="carrier-billing-reference secondary">{p.code}</span>{p.reason && <small className="carrier-billing-reason">{p.reason}</small>}</td><td className="carrier-billing-reference">{p.plate}</td><td className="amount muted">{money(p.originalAmount ?? p.amount)}</td><td className="amount"><strong>{money(p.amount)}</strong></td><td><Status value={p.status} /></td><td><div className="carrier-billing-row-actions"><button type="button" className="carrier-billing-button" onClick={() => setReceipt({ kind: p.kind, id: p.id })}><Icon name="receipt_long" />Xem phiếu</button>{p.status === 'UNPAID' ? <div className="carrier-billing-row-actions"><PrimaryButton icon="payments" disabled={busy} onClick={() => pay(p)}>Thanh toán</PrimaryButton></div> : null}</div></td></tr>)}</tbody></table></div>)}
        <footer className="carrier-billing-footer"><span>Trang {page}</span><nav aria-label="Phân trang giao dịch"><button type="button" className="carrier-billing-button" disabled={page === 1 || busy} onClick={() => setPage(page - 1)}><Icon name="chevron_left" />Trước</button><button type="button" className="carrier-billing-button" disabled={!hasNext || busy} onClick={() => setPage(page + 1)}>Sau<Icon name="chevron_right" /></button></nav></footer>
      </> : <div className="carrier-billing-empty"><p>Chưa tải được dữ liệu giao dịch.</p></div>}
    </section>
    {receipt && <BillingReceipt kind={receipt.kind} id={receipt.id} onClose={() => setReceipt(null)} />}
  </main>
}
