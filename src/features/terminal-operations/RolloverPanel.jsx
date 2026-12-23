import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import apiClient from '../../services/apiClient'
import { timeVn } from './terminalService'
import { CARRIER_ROLES, DECISION, LINE_ROLE, STAGES, STATUS, rolloverStage, unpaidStorage } from './rolloverPresentation'

const base = '/node-api/terminal-departure-outcomes'
const money = v => `${Number(v || 0).toLocaleString('vi-VN')} đ`
const errorText = e => e?.response?.data?.message || e?.response?.data?.error?.message || e?.message || 'Không thực hiện được thao tác.'
const who = actor => actor?.name ? ` · ${actor.name}` : ''
// Giá trị cho <input type="datetime-local"> theo giờ Việt Nam
const localInput = date => {
  const d = new Date(new Date(date).getTime() + 7 * 3600000)
  return d.toISOString().slice(0, 16)
}
const fromLocalInput = value => value ? new Date(`${value}:00+07:00`).toISOString() : null

function Steps({ steps }) {
  return <ol className="tvo-rollover-timeline">{steps.map((s, i) => <li key={i} className={`is-${s.state}`}>
    <span className="tvo-rollover-dot" aria-hidden="true">{s.state === 'done' ? '✓' : i + 1}</span>
    <div><strong>{s.title}</strong><small>{s.detail}</small></div>
  </li>)}</ol>
}

/** Các mốc của luồng xử lý. Đi chuyến sau: rớt tàu → chủ hàng chọn → hãng tàu xác nhận → (phí). Lấy hàng về: tự duyệt → đặt lịch → (phí) → ra cổng. */
function Timeline({ item }) {
  const r = item.rollover
  const open = r && ['PENDING_LINE', 'APPROVED'].includes(r.status)
  const steps = [{ title: 'Tàu rời cảng, cont chưa được xếp', detail: timeVn(item.recordedAt), state: 'done' }]
  if (r?.status === 'APPROVED' && r.decision === 'TAKE_BACK') {
    const t = r.takeBack || {}, b = t.booking, unpaid = unpaidStorage(r)
    steps.push({ title: 'Chủ hàng chọn lấy hàng về · tự duyệt', detail: `${timeVn(r.decidedAt)}${who(r.decidedBy)}`, state: 'done' })
    steps.push(b
      ? { title: `Đã đặt lịch ${b.code} · ${b.plate}`, detail: `${b.driverName} · ${timeVn(b.appointmentStart)} – ${timeVn(b.appointmentEnd)}`, state: 'done' }
      : { title: 'Đặt lịch lấy cont, gán xe & tài xế', detail: `Hạn lấy cont ${timeVn(t.deadline)}`, state: t.completedAt ? 'done' : 'current' })
    if (r.payer === 'CARRIER') steps.push({
      title: `Phí lưu bãi${r.storageCharges?.total ? ` ${money(r.storageCharges.total)}` : ''}`,
      detail: unpaid > 0 ? `Còn ${money(unpaid)} chưa thanh toán · chưa được ra cổng` : 'Tính đến lúc xe ra cổng; khi xe đến lấy hệ thống tính bù phần ngày thêm',
      state: unpaid > 0 ? 'current' : (t.completedAt ? 'done' : 'todo'),
    })
    steps.push(t.completedAt
      ? { title: 'Xe đã lấy cont ra cổng', detail: timeVn(t.completedAt), state: 'done' }
      : { title: 'Xe lấy cont ra cổng', detail: b?.gatedIn ? 'Xe đang trong cảng' : 'Sau khi xe đến theo lịch', state: b?.gatedIn ? 'current' : 'todo' })
    return <Steps steps={steps} />
  }
  steps.push(open
    ? { title: `Chủ hàng chọn: ${DECISION[r.decision]}${r.toVoyage ? ` · ${r.toVoyage.voyageNumber}` : ''}`, detail: `${timeVn(r.requestedAt)}${who(r.requestedBy)}`, state: 'done' }
    : { title: 'Chủ hàng chọn hướng xử lý', detail: `Hạn ${timeVn(item.decisionDeadline)}`, state: 'current' })
  steps.push(r?.status === 'APPROVED'
    ? { title: 'Hãng tàu đã xác nhận', detail: `${timeVn(r.decidedAt)}${who(r.decidedBy)}`, state: 'done' }
    : { title: 'Hãng tàu xác nhận', detail: r?.status === 'PENDING_LINE' ? 'Đang chờ hãng tàu' : 'Sau khi chủ hàng gửi yêu cầu (chỉ với đi chuyến sau)', state: r?.status === 'PENDING_LINE' ? 'current' : 'todo' })
  if (r?.status === 'APPROVED' && Number(r.storageCharges?.total ?? r.storageFee) > 0) {
    const unpaid = unpaidStorage(r)
    steps.push({ title: `Thanh toán phí lưu bãi ${money(r.storageCharges?.total ?? r.storageFee)}`, detail: unpaid > 0 ? `Chưa thanh toán ${money(unpaid)} · chưa được xếp tàu` : 'Đã thanh toán', state: unpaid > 0 ? 'current' : 'done' })
  }
  return <Steps steps={steps} />
}

/** Lệnh lấy cont của nhánh "Lấy hàng về": hạn lấy, lịch hiện tại, và form đặt / đổi lịch cho công ty vận tải. */
function TakeBackPickup({ item, isCarrier, onChanged }) {
  const r = item.rollover, t = r.takeBack || {}, b = t.booking
  const canSchedule = isCarrier && !t.completedAt && !b?.gatedIn
  const [fleet, setFleet] = useState(null)
  const [driverId, setDriverId] = useState(b?.driverId || '')
  const [truckId, setTruckId] = useState(b?.truckId || '')
  const defaultStart = () => { const d = new Date(Date.now() + 2 * 3600000); d.setMinutes(0, 0, 0); return d }
  const [start, setStart] = useState(localInput(b?.appointmentStart || defaultStart()))
  const [end, setEnd] = useState(localInput(b?.appointmentEnd || new Date(defaultStart().getTime() + 2 * 3600000)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(!b)

  useEffect(() => {
    if (!canSchedule) return
    let alive = true
    apiClient.get(`${base}/${item.id}/take-back/fleet`)
      .then(res => { if (alive) setFleet(res.data?.data || { drivers: [], trucks: [] }) })
      .catch(e => { if (alive) { setFleet({ drivers: [], trucks: [] }); setError(errorText(e)) } })
    return () => { alive = false }
  }, [canSchedule, item.id])

  const submit = async () => {
    if (!driverId || !truckId) { setError('Chọn tài xế và xe.'); return }
    const appointmentStart = fromLocalInput(start), appointmentEnd = fromLocalInput(end)
    if (!appointmentStart || !appointmentEnd || appointmentEnd <= appointmentStart) { setError('Giờ kết thúc phải sau giờ bắt đầu.'); return }
    setBusy(true); setError('')
    try {
      await apiClient.post(`${base}/${item.id}/take-back/schedule`, { driverId, truckId, appointmentStart, appointmentEnd })
      setEditing(false); onChanged?.()
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  const pickTruckForDriver = id => {
    setDriverId(id)
    const own = fleet?.trucks?.find(x => x.driverId === id)
    if (own && !truckId) setTruckId(own.id)
  }

  return <div className="tvo-takeback">
    <div className="tvo-takeback-head">
      <h3>Lệnh lấy cont về</h3>
      {t.completedAt
        ? <span className="tvo-pill tvo-departed">Đã ra cổng {timeVn(t.completedAt)}</span>
        : <span className={`tvo-pill ${t.overdue ? 'tvo-cancelled_no_arrival' : 'tvo-scheduled'}`}>{t.overdue ? 'Quá hạn' : 'Hạn'} lấy cont: {timeVn(t.deadline)}</span>}
    </div>
    <p className="tvo-takeback-note">Căn cứ giao container là lệnh lấy hàng về đã duyệt (không cần e-D/O).{r.payer === 'CARRIER' ? ' Phí lưu bãi tính đến lúc xe ra cổng: khi xe đến lấy, hệ thống tính bù phần ngày phát sinh thêm và chỉ cho ra cổng khi đã thanh toán đủ.' : ' Không tính phí lưu bãi cho chủ hàng.'}</p>
    {b && <dl className="tvo-takeback-booking">
      <div><dt>Lịch lấy cont</dt><dd className="tvo-mono">{b.code}</dd></div>
      <div><dt>Xe · tài xế</dt><dd>{b.plate} · {b.driverName}</dd></div>
      <div><dt>Khung giờ</dt><dd>{timeVn(b.appointmentStart)} – {timeVn(b.appointmentEnd)}</dd></div>
      <div><dt>Trạng thái</dt><dd>{t.completedAt ? 'Đã ra cổng' : b.gatedIn ? 'Xe đã vào cảng' : 'Chờ xe đến'}</dd></div>
    </dl>}
    {unpaidStorage(r) > 0 && <p className="tvo-danger">Còn {money(unpaidStorage(r))} phí lưu bãi chưa thanh toán ({(r.storageCharges?.unpaidCodes || []).join(', ')}).{isCarrier && <> <Link to="/carrier-billing">Thanh toán ngay</Link></>}</p>}
    {canSchedule && !editing && <div className="tvo-rollover-actions"><button className="tvo-button" onClick={() => setEditing(true)}>Đổi lịch / xe / tài xế</button></div>}
    {canSchedule && editing && <div className="tvo-takeback-form">
      {fleet === null ? <p>Đang tải xe và tài xế…</p> : <>
        <label className="tvo-rollover-field">Tài xế
          <select value={driverId} onChange={e => pickTruckForDriver(e.target.value)}>
            <option value="">— Chọn tài xế —</option>
            {fleet.drivers.map(d => <option key={d.id} value={d.id}>{d.fullName}{d.phone ? ` · ${d.phone}` : ''}</option>)}
          </select></label>
        <label className="tvo-rollover-field">Xe đầu kéo
          <select value={truckId} onChange={e => setTruckId(e.target.value)}>
            <option value="">— Chọn xe —</option>
            {fleet.trucks.map(x => <option key={x.id} value={x.id}>{x.plateNumber}</option>)}
          </select></label>
        <label className="tvo-rollover-field">Đến từ<input type="datetime-local" value={start} onChange={e => setStart(e.target.value)} /></label>
        <label className="tvo-rollover-field">Đến trước<input type="datetime-local" value={end} onChange={e => setEnd(e.target.value)} /></label>
      </>}
      <div className="tvo-rollover-actions">
        <button className="tvo-button primary" disabled={busy || fleet === null} onClick={submit}>{b ? 'Lưu lịch mới' : 'Đặt lịch lấy cont'}</button>
        {b && <button className="tvo-button" disabled={busy} onClick={() => setEditing(false)}>Hủy</button>}
      </div>
    </div>}
    {error && <div className="tvo-alert" role="alert">{error}</div>}
  </div>
}

/**
 * Hướng xử lý cont rớt tàu còn tại cảng:
 *  - Công ty vận tải (chủ hàng): chọn đi chuyến sau (chờ hãng tàu xác nhận) hoặc lấy hàng về (duyệt ngay, mở lệnh lấy cont).
 *  - Hãng tàu: xác nhận hoặc từ chối (bắt buộc lý do) yêu cầu đi chuyến sau.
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
  const takeBack = r?.status === 'APPROVED' && r.decision === 'TAKE_BACK'

  if (item.outcome !== 'RETAINED_AT_PORT') {
    return <section className="tvo-panel"><div className="tvo-panel-heading"><h2>Hướng xử lý</h2></div>
      <div className="tvo-empty">Container chưa vào cảng khi tàu rời: hồ sơ của chuyến cũ đã hủy, cần đăng ký chuyến mới như bình thường.</div></section>
  }

  return <section className="tvo-panel tvo-rollover">
    <div className="tvo-panel-heading tvo-rollover-heading"><div><h2>Hướng xử lý</h2>
      <p>Chủ hàng chọn trong 3 ngày. Đi chuyến sau cần hãng tàu xác nhận; lấy hàng về được duyệt ngay. Phí lưu bãi tiếp tục phát sinh trong thời gian chờ.</p></div>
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

        {r && open && !takeBack && <div className="tvo-rollover-current">
          {r.toVoyage && <p>Chuyến mới: <strong>{r.toVoyage.vesselName} / {r.toVoyage.voyageNumber}</strong><small>ETD {timeVn(r.toVoyage.etd)} · cắt máng {timeVn(r.toVoyage.cyCutoff)}</small></p>}
          {r.note && <p>Ghi chú chủ hàng: {r.note}</p>}
          {r.decisionNote && <p>Ghi chú hãng tàu: {r.decisionNote}</p>}
          {r.status === 'APPROVED' && r.newBookingNo && <p>Hồ sơ xuất mới <strong className="tvo-mono">{r.newBookingNo}</strong> — container giữ nguyên ô bãi.</p>}
          {r.status === 'APPROVED' && (Number(r.storageCharges?.total ?? r.storageFee) > 0
            ? <p>Phí lưu bãi <strong>{money(r.storageCharges?.total ?? r.storageFee)}</strong> ({r.storageDays} ngày) — {unpaidStorage(r) > 0 ? 'chưa thanh toán' : 'đã thanh toán'}
              {isCarrier && unpaidStorage(r) > 0 && <> · <Link to="/carrier-billing">Thanh toán ngay</Link></>}</p>
            : <p>Không phát sinh phí lưu bãi cho chủ hàng.</p>)}
        </div>}
        {r?.status === 'REJECTED' && <p className="tvo-danger">Hãng tàu đã từ chối yêu cầu trước{r.decisionNote ? `: ${r.decisionNote}` : ''}. Chủ hàng cần chọn lại.</p>}
      </div>
    </div>

    {takeBack && <TakeBackPickup item={item} isCarrier={isCarrier} onChanged={onChanged} />}

    {canRequest && <div className="tvo-rollover-form">
      <h3>Chọn hướng xử lý</h3>
      <div className="tvo-rollover-choices" role="radiogroup" aria-label="Hướng xử lý">
        {Object.entries(DECISION).map(([k, label]) => <label key={k} className={decision === k ? 'is-active' : ''}>
          <input type="radio" name={`decision-${item.id}`} checked={decision === k} onChange={() => setDecision(k)} />
          <strong>{label}</strong>
          <small>{k === 'NEXT_VOYAGE' ? 'Giữ cont tại bãi, xếp lên chuyến khác của cùng hãng tàu (hãng tàu xác nhận)' : 'Duyệt ngay, mở lệnh lấy cont (hạn 3 ngày); đặt lịch, gán xe và tài xế'}</small>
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
      {decision === 'TAKE_BACK' && carrierPays && <p className="tvo-rollover-estimate">Phí lưu bãi tính từ khi hết 5 ngày miễn phí đến lúc xe lấy cont ra cổng; phải thanh toán trước khi xe ra cổng.</p>}
      <label className="tvo-rollover-field">Ghi chú (không bắt buộc)<input value={note} maxLength={500} onChange={e => setNote(e.target.value)} /></label>
      <div className="tvo-rollover-actions">
        <button className="tvo-button primary" disabled={busy || (decision === 'NEXT_VOYAGE' && !voyageId)} onClick={submit}>{decision === 'TAKE_BACK' ? 'Xác nhận lấy hàng về' : 'Gửi hãng tàu xác nhận'}</button>
      </div>
    </div>}
    {isCarrier && r?.status === 'PENDING_LINE' && <div className="tvo-rollover-actions tvo-rollover-pad"><button className="tvo-button" disabled={busy} onClick={() => act('/rollover/cancel')}>Hủy yêu cầu</button></div>}
    {isCarrier && !item.inYard && !open && <p className="tvo-danger tvo-rollover-pad">Container không còn ở bãi theo lượt tiếp nhận cũ nên không thể xử lý.</p>}

    {isLine && r?.status === 'PENDING_LINE' && <div className="tvo-rollover-form">
      <h3>Xác nhận yêu cầu của chủ hàng</h3>
      <label className="tvo-rollover-field">Ghi chú / lý do từ chối<input value={note} maxLength={500} onChange={e => setNote(e.target.value)} placeholder="Bắt buộc khi từ chối" /></label>
      <div className="tvo-rollover-actions">
        <button className="tvo-button primary" disabled={busy} onClick={() => decide(true)}>Xác nhận còn chỗ</button>
        <button className="tvo-button" disabled={busy} onClick={() => decide(false)}>Từ chối</button>
      </div>
    </div>}
    {isLine && (!r || ['REJECTED', 'CANCELLED'].includes(r.status)) && item.inYard && <p className="tvo-note tvo-rollover-pad">Hãng tàu không chọn thay chủ hàng. Khi công ty vận tải gửi yêu cầu đi chuyến sau, nút xác nhận / từ chối sẽ hiện tại đây; lấy hàng về được duyệt tự động và hãng tàu nhận thông báo.</p>}

    {error && <div className="tvo-alert tvo-rollover-pad" role="alert">{error}</div>}
    {item.rolloverHistory?.length > 1 && <details className="tvo-rollover-history"><summary>Lịch sử yêu cầu ({item.rolloverHistory.length})</summary>
      <ul>{item.rolloverHistory.map((h, i) => <li key={i}>{timeVn(h.requestedAt)}{h.requestedBy ? ` · ${h.requestedBy}` : ''} · {DECISION[h.decision]} → {STATUS[h.status]?.[0] || h.status}{h.decidedBy && h.status !== 'PENDING_LINE' ? ` (${h.decidedBy}${h.decidedAt ? `, ${timeVn(h.decidedAt)}` : ''})` : ''}{h.decisionNote ? ` — ${h.decisionNote}` : ''}</li>)}</ul>
    </details>}
  </section>
}
