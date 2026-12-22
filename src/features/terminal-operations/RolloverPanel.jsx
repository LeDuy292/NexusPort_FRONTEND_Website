import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import apiClient from '../../services/apiClient'
import { timeVn } from './terminalService'

const base = '/node-api/terminal-departure-outcomes'
const CARRIER_ROLES = ['Transport Company', 'Carrier Staff', 'Carrier']
const money = v => `${Number(v || 0).toLocaleString('vi-VN')} đ`
const errorText = e => e?.response?.data?.message || e?.response?.data?.error?.message || e?.message || 'Không thực hiện được thao tác.'
import { DECISION, STATUS } from './rolloverPresentation'

/**
 * Hướng xử lý cont rớt tàu còn tại cảng:
 *  - Công ty vận tải (chủ hàng): chọn đi chuyến sau (chuyến cùng hãng, chưa cắt máng, cùng cảng dỡ) hoặc lấy hàng về; hủy khi đang chờ.
 *  - Hãng tàu: xác nhận hoặc từ chối (bắt buộc lý do).
 *  - Điều độ / khác: chỉ xem.
 * Mọi điều kiện được kiểm tra lại ở máy chủ; giao diện chỉ hướng dẫn.
 */
export default function RolloverPanel({ item, role, onChanged }) {
  const isCarrier = CARRIER_ROLES.includes(role)
  const isLine = role === 'Shipping Line'
  const r = item.rollover
  const open = r && ['PENDING_LINE', 'APPROVED'].includes(r.status)
  const [voyages, setVoyages] = useState(null)
  const [decision, setDecision] = useState('NEXT_VOYAGE')
  const [voyageId, setVoyageId] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const canRequest = isCarrier && item.outcome === 'RETAINED_AT_PORT' && item.inYard && !open
  const overdue = !open && new Date(item.decisionDeadline) < new Date()

  useEffect(() => {
    if (!canRequest) return
    let alive = true
    apiClient.get(`${base}/${item.id}/voyages`)
      .then(res => { if (alive) setVoyages(res.data?.data?.items || []) })
      .catch(e => { if (alive) { setVoyages([]); setError(errorText(e)) } })
    return () => { alive = false }
  }, [canRequest, item.id])

  const act = async (path, body) => {
    setBusy(true); setError('')
    try { await apiClient.post(`${base}/${item.id}${path}`, body); setNote(''); onChanged?.() }
    catch (e) { setError(errorText(e)) }
    finally { setBusy(false) }
  }
  const submit = () => {
    if (decision === 'NEXT_VOYAGE' && !voyageId) { setError('Chọn chuyến tàu thay thế.'); return }
    act('/rollover', { decision, toVoyageId: decision === 'NEXT_VOYAGE' ? voyageId : null, note: note.trim() || null })
  }
  const decide = approve => {
    if (!approve && !note.trim()) { setError('Nhập lý do từ chối để chủ hàng chọn lại.'); return }
    act('/rollover/decision', { approve, note: note.trim() || null })
  }
  const chosen = voyages?.find(v => v.id === voyageId)
  const payer = item.payerPreview

  if (item.outcome !== 'RETAINED_AT_PORT') {
    return <section className="tvo-panel"><div className="tvo-panel-heading"><h2>Hướng xử lý</h2></div>
      <div className="tvo-empty">Container chưa vào cảng khi tàu rời: hồ sơ của chuyến cũ đã hủy, cần đăng ký chuyến mới như bình thường.</div></section>
  }

  return <section className="tvo-panel">
    <div className="tvo-panel-heading"><div><h2>Hướng xử lý</h2>
      <p>Chủ hàng chọn trước {timeVn(item.decisionDeadline)}; hãng tàu xác nhận. Phí lưu bãi tiếp tục phát sinh trong thời gian chờ.</p></div>
      {r && <span className={STATUS[r.status]?.[1] || 'tvo-pill'}>{STATUS[r.status]?.[0] || r.status}</span>}
    </div>

    <dl className="tvo-outcome-facts">
      <div><dt>Bên chịu phí lưu bãi</dt><dd>{(r?.payer || payer?.payer) === 'CARRIER' ? 'Chủ hàng / Công ty vận tải' : 'Hãng tàu (không tính cho chủ hàng)'}
        <small>{((r?.payerCauses || payer?.causes) || []).join(', ') || 'Container đủ điều kiện nhưng không được xếp'}</small></dd></div>
      <div><dt>Container trong bãi</dt><dd>{item.inYard ? 'Còn tại bãi' : 'Không còn ở bãi theo lượt tiếp nhận cũ'}</dd></div>
      {overdue && <div><dt>Hạn quyết định</dt><dd className="tvo-danger">Đã quá hạn</dd></div>}
    </dl>

    {r && <div className="tvo-rollover-current">
      <p><strong>{DECISION[r.decision]}</strong>{r.toVoyage ? <> · chuyến <strong>{r.toVoyage.vesselName} / {r.toVoyage.voyageNumber}</strong> (ETD {timeVn(r.toVoyage.etd)}, cắt máng {timeVn(r.toVoyage.cyCutoff)})</> : null}</p>
      {r.note && <p>Ghi chú chủ hàng: {r.note}</p>}
      {r.decisionNote && <p>{r.status === 'REJECTED' ? 'Lý do từ chối' : 'Ghi chú hãng tàu'}: {r.decisionNote}</p>}
      {r.status === 'APPROVED' && r.newBookingNo && <p>Hồ sơ xuất mới: <strong className="tvo-mono">{r.newBookingNo}</strong>. Container giữ nguyên ô bãi, đã có trong danh sách xếp của chuyến mới.</p>}
      {r.status === 'APPROVED' && r.decision === 'TAKE_BACK' && <p>Chủ hàng đặt lịch lấy container ra khỏi cảng.</p>}
      {r.status === 'APPROVED' && (r.storageFee > 0
        ? <p>Phí lưu bãi: <strong>{money(r.storageFee)}</strong> ({r.storageDays} ngày · {r.storageChargeCode}) — {r.storageChargeStatus === 'PAID' ? 'đã thanh toán' : <>chưa thanh toán, {r.decision === 'NEXT_VOYAGE' ? 'chưa được xếp tàu' : 'chưa được ra cổng'}{isCarrier && <> · <Link to="/carrier-billing">Thanh toán</Link></>}</>}</p>
        : <p>Không phát sinh phí lưu bãi cho chủ hàng.</p>)}
    </div>}

    {canRequest && <div className="tvo-rollover-form">
      {r?.status === 'REJECTED' && <p className="tvo-danger">Hãng tàu đã từ chối yêu cầu trước. Vui lòng chọn lại.</p>}
      <div className="tvo-rollover-choices" role="radiogroup" aria-label="Hướng xử lý">
        {Object.entries(DECISION).map(([k, label]) => <label key={k}><input type="radio" name={`decision-${item.id}`} checked={decision === k} onChange={() => setDecision(k)} /> {label}</label>)}
      </div>
      {decision === 'NEXT_VOYAGE' && (voyages === null
        ? <p>Đang tải chuyến tàu thay thế…</p>
        : voyages.length === 0
          ? <p className="tvo-danger">Hãng tàu chưa có chuyến nào cùng cảng dỡ còn nhận hàng (chưa cắt máng). Có thể chọn lấy hàng về hoặc chờ hãng tàu mở chuyến.</p>
          : <label className="tvo-rollover-field">Chuyến tàu thay thế
            <select value={voyageId} onChange={e => setVoyageId(e.target.value)}>
              <option value="">— Chọn chuyến —</option>
              {voyages.map(v => <option key={v.id} value={v.id}>{v.vesselName} / {v.voyageNumber} · ETD {timeVn(v.etd)} · cắt máng {timeVn(v.cyCutoff)}</option>)}
            </select></label>)}
      {chosen && <p>Phí lưu bãi dự kiến cho chủ hàng: <strong>{money(chosen.estimatedStorageFee)}</strong>{chosen.storageDays ? ` (${chosen.storageDays} ngày)` : ''}. Số tiền chốt khi hãng tàu xác nhận.</p>}
      <label className="tvo-rollover-field">Ghi chú (không bắt buộc)<input value={note} maxLength={500} onChange={e => setNote(e.target.value)} /></label>
      <button className="tvo-button tvo-primary" disabled={busy || (decision === 'NEXT_VOYAGE' && !voyageId)} onClick={submit}>Gửi hãng tàu xác nhận</button>
    </div>}
    {isCarrier && r?.status === 'PENDING_LINE' && <button className="tvo-button" disabled={busy} onClick={() => act('/rollover/cancel')}>Hủy yêu cầu</button>}
    {isCarrier && !item.inYard && !open && <p className="tvo-danger">Container không còn ở bãi theo lượt tiếp nhận cũ nên không thể xử lý chuyển chuyến.</p>}

    {isLine && r?.status === 'PENDING_LINE' && <div className="tvo-rollover-form">
      <label className="tvo-rollover-field">Ghi chú / lý do từ chối<input value={note} maxLength={500} onChange={e => setNote(e.target.value)} placeholder="Bắt buộc khi từ chối" /></label>
      <div className="tvo-rollover-actions">
        <button className="tvo-button tvo-primary" disabled={busy} onClick={() => decide(true)}>Xác nhận {r.decision === 'NEXT_VOYAGE' ? 'còn chỗ' : 'cho lấy hàng về'}</button>
        <button className="tvo-button" disabled={busy} onClick={() => decide(false)}>Từ chối</button>
      </div>
    </div>}

    {error && <div className="tvo-alert" role="alert">{error}</div>}
    {item.rolloverHistory?.length > 1 && <details className="tvo-rollover-history"><summary>Lịch sử yêu cầu ({item.rolloverHistory.length})</summary>
      <ul>{item.rolloverHistory.map((h, i) => <li key={i}>{timeVn(h.requestedAt)} · {DECISION[h.decision]} · {STATUS[h.status]?.[0] || h.status}{h.decisionNote ? ` — ${h.decisionNote}` : ''}</li>)}</ul>
    </details>}
  </section>
}
