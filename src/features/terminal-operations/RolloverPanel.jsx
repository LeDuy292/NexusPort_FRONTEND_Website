import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import apiClient from '../../services/apiClient'
import { timeVn } from './terminalService'
import { CARRIER_ROLES, DECISION, LINE_ROLE, STAGES, STATUS, rolloverStage } from './rolloverPresentation'

const base = '/node-api/terminal-departure-outcomes'
const money = v => `${Number(v || 0).toLocaleString('vi-VN')} đ`
const errorText = e => e?.response?.data?.message || e?.response?.data?.error?.message || e?.message || 'Không thực hiện được thao tác.'
const who = actor => actor?.name ? ` · ${actor.name}` : ''

/** Các mốc của luồng xử lý: rớt tàu → chủ hàng chọn → hãng tàu xác nhận → (thanh toán phí). */
function Timeline({ item }) {
  const r = item.rollover
  const open = r && ['PENDING_LINE', 'APPROVED'].includes(r.status)
  const steps = [
    { title: 'Tàu rời cảng, cont chưa được xếp', detail: timeVn(item.recordedAt), state: 'done' },
    open
      ? { title: `Chủ hàng chọn: ${DECISION[r.decision]}${r.toVoyage ? ` · ${r.toVoyage.voyageNumber}` : ''}`, detail: `${timeVn(r.requestedAt)}${who(r.requestedBy)}`, state: 'done' }
      : { title: 'Chủ hàng chọn hướng xử lý', detail: `Hạn ${timeVn(item.decisionDeadline)}`, state: 'current' },
    r?.status === 'APPROVED'
      ? { title: 'Hãng tàu đã xác nhận', detail: `${timeVn(r.decidedAt)}${who(r.decidedBy)}`, state: 'done' }
      : { title: 'Hãng tàu xác nhận', detail: r?.status === 'PENDING_LINE' ? 'Đang chờ hãng tàu' : 'Sau khi chủ hàng gửi yêu cầu', state: r?.status === 'PENDING_LINE' ? 'current' : 'todo' },
  ]
  if (r?.status === 'APPROVED' && r.storageFee > 0) {
    const paid = r.storageChargeStatus === 'PAID'
    steps.push({ title: `Thanh toán phí lưu bãi ${money(r.storageFee)}`, detail: paid ? 'Đã thanh toán' : `Chưa thanh toán · ${r.decision === 'NEXT_VOYAGE' ? 'chưa được xếp tàu' : 'chưa được ra cổng'}`, state: paid ? 'done' : 'current' })
  }
  return <ol className="tvo-rollover-timeline">{steps.map((s, i) => <li key={i} className={`is-${s.state}`}>
    <span className="tvo-rollover-dot" aria-hidden="true">{s.state === 'done' ? '✓' : i + 1}</span>
    <div><strong>{s.title}</strong><small>{s.detail}</small></div>
  </li>)}</ol>
}

/**
 * Hướng xử lý cont rớt tàu còn tại cảng:
 *  - Công ty vận tải (chủ hàng): chọn đi chuyến sau (chuyến cùng hãng, chưa cắt máng, cùng cảng dỡ) hoặc lấy hàng về; hủy khi đang chờ.
 *  - Hãng tàu: chỉ xác nhận hoặc từ chối (bắt buộc lý do) yêu cầu chủ hàng đã gửi.
 *  - Điều độ / khác: chỉ xem.
 * Mọi điều kiện được kiểm tra lại ở máy chủ; giao diện chỉ hướng dẫn.
 */
export default function RolloverPanel({ item, role, onChanged }) {
  const isCarrier = CARRIER_ROLES.includes(role)
  const isLine = role === LINE_ROLE
  const r = item.rollover
  const open = r && ['PENDING_LINE', 'APPROVED'].includes(r.status)
  const stage = STAGES[rolloverStage(item)]
  const [voyages, setVoyages] = useState(null)
  const [decision, setDecision] = useState('NEXT_VOYAGE')
  const [voyageId, setVoyageId] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const canRequest = isCarrier && item.outcome === 'RETAINED_AT_PORT' && item.inYard && !open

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
  const payerInfo = r && open ? { payer: r.payer, causes: r.payerCauses } : item.payerPreview
  const carrierPays = payerInfo?.payer === 'CARRIER'

  if (item.outcome !== 'RETAINED_AT_PORT') {
    return <section className="tvo-panel"><div className="tvo-panel-heading"><h2>Hướng xử lý</h2></div>
      <div className="tvo-empty">Container chưa vào cảng khi tàu rời: hồ sơ của chuyến cũ đã hủy, cần đăng ký chuyến mới như bình thường.</div></section>
  }

  return <section className="tvo-panel tvo-rollover">
    <div className="tvo-panel-heading tvo-rollover-heading"><div><h2>Hướng xử lý</h2>
      <p>Chủ hàng chọn trong 3 ngày; hãng tàu xác nhận. Phí lưu bãi tiếp tục phát sinh trong thời gian chờ.</p></div>
      <span className={`tvo-pill ${stage.tone}`}>{stage.label}</span>
    </div>

    <div className="tvo-rollover-body">
      <Timeline item={item} />

      <div className="tvo-rollover-side">
        <div className={`tvo-rollover-payer ${carrierPays ? 'is-carrier' : ''}`}>
          <span>Bên chịu phí lưu bãi</span>
          <strong>{carrierPays ? 'Chủ hàng / Công ty vận tải' : 'Hãng tàu'}</strong>
          <small>{(payerInfo?.causes || []).join(', ') || 'Container đủ điều kiện nhưng không được xếp — không tính phí cho chủ hàng'}</small>
        </div>

        {r && open && <div className="tvo-rollover-current">
          {r.toVoyage && <p>Chuyến mới: <strong>{r.toVoyage.vesselName} / {r.toVoyage.voyageNumber}</strong><small>ETD {timeVn(r.toVoyage.etd)} · cắt máng {timeVn(r.toVoyage.cyCutoff)}</small></p>}
          {r.note && <p>Ghi chú chủ hàng: {r.note}</p>}
          {r.decisionNote && <p>Ghi chú hãng tàu: {r.decisionNote}</p>}
          {r.status === 'APPROVED' && r.newBookingNo && <p>Hồ sơ xuất mới <strong className="tvo-mono">{r.newBookingNo}</strong> — container giữ nguyên ô bãi.</p>}
          {r.status === 'APPROVED' && r.decision === 'TAKE_BACK' && <p>Chủ hàng đặt lịch lấy container ra khỏi cảng.</p>}
          {r.status === 'APPROVED' && (r.storageFee > 0
            ? <p>Phí lưu bãi <strong>{money(r.storageFee)}</strong> ({r.storageDays} ngày · {r.storageChargeCode}) — {r.storageChargeStatus === 'PAID' ? 'đã thanh toán' : 'chưa thanh toán'}
              {isCarrier && r.storageChargeStatus !== 'PAID' && <> · <Link to="/carrier-billing">Thanh toán ngay</Link></>}</p>
            : <p>Không phát sinh phí lưu bãi cho chủ hàng.</p>)}
        </div>}
        {r?.status === 'REJECTED' && <p className="tvo-danger">Hãng tàu đã từ chối yêu cầu trước{r.decisionNote ? `: ${r.decisionNote}` : ''}. Chủ hàng cần chọn lại.</p>}
      </div>
    </div>

    {canRequest && <div className="tvo-rollover-form">
      <h3>Chọn hướng xử lý</h3>
      <div className="tvo-rollover-choices" role="radiogroup" aria-label="Hướng xử lý">
        {Object.entries(DECISION).map(([k, label]) => <label key={k} className={decision === k ? 'is-active' : ''}>
          <input type="radio" name={`decision-${item.id}`} checked={decision === k} onChange={() => setDecision(k)} />
          <strong>{label}</strong>
          <small>{k === 'NEXT_VOYAGE' ? 'Giữ cont tại bãi, xếp lên chuyến khác của cùng hãng tàu' : 'Hủy xuất, đặt lịch lấy container ra khỏi cảng'}</small>
        </label>)}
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
      {chosen && <p className="tvo-rollover-estimate">Phí lưu bãi dự kiến: <strong>{money(chosen.estimatedStorageFee)}</strong>{chosen.storageDays ? ` (${chosen.storageDays} ngày)` : ''}. Số tiền chốt khi hãng tàu xác nhận.</p>}
      <label className="tvo-rollover-field">Ghi chú (không bắt buộc)<input value={note} maxLength={500} onChange={e => setNote(e.target.value)} /></label>
      <div className="tvo-rollover-actions">
        <button className="tvo-button primary" disabled={busy || (decision === 'NEXT_VOYAGE' && !voyageId)} onClick={submit}>Gửi hãng tàu xác nhận</button>
      </div>
    </div>}
    {isCarrier && r?.status === 'PENDING_LINE' && <div className="tvo-rollover-actions tvo-rollover-pad"><button className="tvo-button" disabled={busy} onClick={() => act('/rollover/cancel')}>Hủy yêu cầu</button></div>}
    {isCarrier && !item.inYard && !open && <p className="tvo-danger tvo-rollover-pad">Container không còn ở bãi theo lượt tiếp nhận cũ nên không thể xử lý chuyển chuyến.</p>}

    {isLine && r?.status === 'PENDING_LINE' && <div className="tvo-rollover-form">
      <h3>Xác nhận yêu cầu của chủ hàng</h3>
      <label className="tvo-rollover-field">Ghi chú / lý do từ chối<input value={note} maxLength={500} onChange={e => setNote(e.target.value)} placeholder="Bắt buộc khi từ chối" /></label>
      <div className="tvo-rollover-actions">
        <button className="tvo-button primary" disabled={busy} onClick={() => decide(true)}>Xác nhận {r.decision === 'NEXT_VOYAGE' ? 'còn chỗ' : 'cho lấy hàng về'}</button>
        <button className="tvo-button" disabled={busy} onClick={() => decide(false)}>Từ chối</button>
      </div>
    </div>}
    {isLine && (!r || ['REJECTED', 'CANCELLED'].includes(r.status)) && item.inYard && <p className="tvo-note tvo-rollover-pad">Hãng tàu không chọn chuyến thay chủ hàng. Khi công ty vận tải gửi yêu cầu, nút xác nhận / từ chối sẽ hiện tại đây.</p>}

    {error && <div className="tvo-alert tvo-rollover-pad" role="alert">{error}</div>}
    {item.rolloverHistory?.length > 1 && <details className="tvo-rollover-history"><summary>Lịch sử yêu cầu ({item.rolloverHistory.length})</summary>
      <ul>{item.rolloverHistory.map((h, i) => <li key={i}>{timeVn(h.requestedAt)}{h.requestedBy ? ` · ${h.requestedBy}` : ''} · {DECISION[h.decision]} → {STATUS[h.status]?.[0] || h.status}{h.decidedBy && h.status !== 'PENDING_LINE' ? ` (${h.decidedBy}${h.decidedAt ? `, ${timeVn(h.decidedAt)}` : ''})` : ''}{h.decisionNote ? ` — ${h.decisionNote}` : ''}</li>)}</ul>
    </details>}
  </section>
}
