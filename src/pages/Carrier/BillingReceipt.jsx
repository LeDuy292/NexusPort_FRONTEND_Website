import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import api from '../../services/expressApiClient'
import useAuth from '../../hooks/useAuth'
import CatalogDialog from '../../features/service-catalog/CatalogDialog'
import printElement from '../../utils/printElement'
import printCss from './BillingReceipt.css?inline'
import './BillingReceipt.css'

const money = n => Number(n || 0).toLocaleString('vi-VN') + ' đ'
const time = v => v ? new Date(v).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—'
const states = { PAID: 'Đã thanh toán', SUCCEEDED: 'Đã thanh toán', WAIVED: 'Đã miễn', REVIEW: 'Chờ cảng xác nhận', UNPAID: 'Chưa thanh toán', PENDING: 'Chờ thanh toán', SUBMITTED: 'Đang xử lý', FAILED: 'Thất bại', CANCELLED: 'Đã hủy' }
export default function BillingReceipt({ kind, id, onClose }) {
  const { user } = useAuth()
  const paper = useRef(null)
  const [printing, setPrinting] = useState(false)
  const [printError, setPrintError] = useState('')
  const { data, isPending, error, refetch } = useQuery({ queryKey: ['billing-receipt', user?.id, kind, id], queryFn: () => api.get(`/carrier-billing/receipts/${kind}/${id}`), retry: false })
  async function print() {
    setPrinting(true); setPrintError('')
    try { await printElement(paper.current, data.number, printCss) }
    catch (e) { setPrintError(e.message) }
    finally { setPrinting(false) }
  }
  return createPortal(<CatalogDialog className="billing-receipt-dialog" labelledBy="billing-receipt-title" onClose={onClose}>
    <header className="billing-receipt-controls"><div><h2 id="billing-receipt-title">Phiếu thanh toán</h2><p>Xem từng khoản, in hoặc lưu PDF qua hộp thoại in.</p></div><button type="button" data-dialog-initial-focus onClick={onClose} aria-label="Đóng phiếu">×</button></header>
    <div className="billing-receipt-scroll">
      {isPending && <p role="status">Đang tải phiếu…</p>}
      {error && <p role="alert">{error.message} <button type="button" onClick={() => refetch()}>Thử lại</button></p>}
      {data && <article ref={paper} className="billing-receipt-paper">
        <header><strong>NEXUSPORT</strong><span>BẢN DEMO</span></header>
        <h1>PHIẾU THANH TOÁN</h1><p className="billing-receipt-number">{data.number}</p>
        <div className="billing-receipt-state">{states[data.status] || data.status}</div>
        <dl><div><dt>Đơn vị thanh toán</dt><dd>{data.buyer?.name || '—'}</dd></div><div><dt>Mã số thuế</dt><dd>{data.buyer?.taxCode || '—'}</dd></div><div><dt>Địa chỉ</dt><dd>{data.buyer?.address || '—'}</dd></div><div><dt>Booking / Đơn dịch vụ</dt><dd>{data.bookingCode}</dd></div><div><dt>Thời điểm phát sinh</dt><dd>{time(data.createdAt)}</dd></div>{data.plate && <div><dt>Xe / Container</dt><dd>{data.plate}</dd></div>}</dl>
        {kind === 'dwell' && <section><h3>Chi tiết lượt vào cảng</h3><dl><div><dt>Cổng vào</dt><dd>{time(data.enteredAt)}</dd></div><div><dt>Hạn lưu trú</dt><dd>{time(data.deadlineAt)}</dd></div><div><dt>Cổng ra</dt><dd>{time(data.exitedAt)}</dd></div><div><dt>Quá hạn</dt><dd>{Number(data.overdueMinutes).toLocaleString('vi-VN')} phút</dd></div><div><dt>Biểu phí</dt><dd>{money(data.rateVnd)} / giờ; phần lẻ đến 30 phút tính nửa giờ</dd></div></dl></section>}
        <table><thead><tr><th>Nội dung</th><th>Phí gốc</th><th>Phải trả</th></tr></thead><tbody><tr><td>{data.title}</td><td>{money(data.originalAmount)}</td><td>{money(data.amount)}</td></tr></tbody></table>
        <div className="billing-receipt-total"><span>Tổng phải thanh toán</span><strong>{money(data.amount)}</strong></div>
        {data.reason && <p className="billing-receipt-note">Ghi chú: {data.reason}</p>}
        <dl><div><dt>Thanh toán lúc</dt><dd>{time(data.paidAt)}</dd></div><div><dt>Tham chiếu thanh toán</dt><dd>{data.reference || 'Chưa ghi nhận thanh toán'}</dd></div></dl>
        <footer>{data.notice}</footer>
      </article>}
    </div>
    <footer className="billing-receipt-controls"><span>{printError && <span role="alert">{printError}</span>}</span><button type="button" disabled={!data || printing} onClick={print}>{printing ? 'Đang chuẩn bị…' : 'In / Lưu PDF'}</button></footer>
  </CatalogDialog>, document.body)
}
