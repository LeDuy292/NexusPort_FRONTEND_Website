import React, { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useParams } from 'react-router-dom'
import Toast from '../../components/ui/Toast'
import { terminalService, terminalError, timeVn, loadingLabels } from './terminalService'
import { useTerminalData } from './useTerminalData'
import { DataState, Icon, Status } from './TerminalOverview'
import './terminal.css'
const YardOperationsDashboard = lazy(() => import('../../pages/Yard/YardOperationsDashboard'))

function ConfirmDialog({ confirmation, busy, error, onClose, onSubmit, call }) {
  const dialog = useRef(null)
  const [reason,setReason] = useState('')
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close() }, [])
  const { action, ids } = confirmation
  const titles = { arrive: 'Xác nhận tàu cập cảng', load: 'Xác nhận container đã lên tàu', exclude: 'Không xếp container chuyến này', depart: 'Xác nhận tàu rời cảng' }
  return createPortal(<dialog ref={dialog} className="tvo-dialog" aria-label={titles[action]} onCancel={e => { e.preventDefault(); if (!busy) onClose() }}>
    <form onSubmit={e => { e.preventDefault(); onSubmit(reason) }}><div className="tvo-dialog-head"><div className="tvo-icon orange"><Icon name={action==='depart' ? 'sailing' : 'fact_check'} /></div><button type="button" aria-label="Đóng xác nhận" className="tvo-button" disabled={busy} onClick={onClose}><Icon name="close" /></button></div>
      <h2>{titles[action]}</h2><p>{call.vesselName} · Chuyến {call.voyageNumber}</p>
      {ids.length > 0 && <><strong>{ids.length} container đã chọn</strong><div className="tvo-selected-list">{call.exports.filter(c => ids.includes(c.id)).map(c => <span key={c.id} className="tvo-mono">{c.containerNumber}</span>)}</div></>}
      {action==='load' && <p>Ghi nhận đã lên tàu, kết thúc đúng lượt lưu bãi và giải phóng vị trí hiện tại. Chỉ xác nhận sau khi đã đối soát thực tế.</p>}
      {action==='arrive' && <p>Ghi nhận giờ cập cảng thực tế. Container nhập tiếp tục được xử lý trong phần dỡ tàu và hạ bãi.</p>}
      {action==='depart' && <div className="tvo-reconcile"><span>Đã lên tàu<strong>{call.counts.loaded}</strong></span><span>Không xếp chuyến này<strong>{call.counts.excluded}</strong></span><span>Chưa xếp / chưa xử lý<strong>{call.counts.exports-call.counts.loaded-call.counts.excluded}</strong></span><p>Container không xếp tiếp tục ở vị trí hiện tại. Hệ thống không tự ghi nhận chúng đã rời cảng.</p></div>}
      {action==='exclude' && <label className="tvo-reason">Lý do không xếp <textarea required minLength={3} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} placeholder="Ví dụ: chưa thông quan, khách hàng đổi chuyến…" /><small>Giữ nguyên container, vị trí và lượt lưu bãi hiện tại.</small></label>}
      {error && <div className="tvo-alert" role="alert">{error}</div>}
      <div className="tvo-dialog-actions"><button type="button" className="tvo-button" disabled={busy} onClick={onClose}>Quay lại</button><button className="tvo-button primary" disabled={busy || (action==='exclude' && reason.trim().length<3)}>{busy ? 'Đang lưu…' : 'Xác nhận'}</button></div>
    </form>
  </dialog>, document.body)
}
export default function TerminalCall({ discharge = false }) {
  const { callKey } = useParams()
  const location = useLocation()
  const { data: call, setData, error, loading, reload } = useTerminalData(signal => terminalService.call(callKey, signal), callKey)
  const [selected,setSelected] = useState([])
  const [mode,setMode] = useState('load')
  const [filter,setFilter] = useState('ALL')
  const [search,setSearch] = useState('')
  const [confirmation,setConfirmation] = useState(null)
  const [busy,setBusy] = useState(false)
  const [actionError,setActionError] = useState('')
  const [notice,setNotice] = useState('')
  const requestRef = useRef(null)
  useEffect(() => { setSelected([]); setConfirmation(null); setNotice('') }, [callKey])
  useEffect(() => { setSelected([]) }, [call?.version])
  const canSelect = c => !call.departed && (mode==='load' ? c.loadingStatus==='READY' : c.id && c.active && !['Loaded','Excluded','Rolled'].includes(c.status))
  const visible = (call?.exports || []).filter(c => filter==='ALL' || c.loadingStatus===filter).filter(c => `${c.containerNumber} ${c.bookingNumber || ''} ${c.blNumber || ''}`.toLowerCase().includes(search.toLowerCase()))
  const eligible = visible.filter(canSelect)
  const allSelected = eligible.length>0 && eligible.every(c => selected.includes(c.id))
  const toggle = id => setSelected(prev => prev.includes(id) ? prev.filter(x => x!==id) : [...prev,id])
  const open = action => { setNotice(''); setActionError(''); requestRef.current=null; setConfirmation({ action, ids: ['load','exclude'].includes(action) ? [...selected] : [], version: call.version }) }
  const submit = async reason => {
    if (busy) return
    const body = { requestId: requestRef.current || crypto.randomUUID(), callKey, expectedVersion: confirmation.version, action: confirmation.action, containerIds: confirmation.ids, reason }
    requestRef.current=body.requestId
    setBusy(true); setActionError('')
    try {
      const result = await terminalService.act(body)
      // Use the committed version immediately; the history refresh must not leave
      // a window in which a rapid next action submits the previous version.
      setData(previous => ({ ...result.call, history: previous?.history || [] }))
      setNotice(({ arrive: 'Đã xác nhận tàu cập cảng.', load: `Đã xác nhận ${body.containerIds.length} container lên tàu.`, exclude: `Đã ghi nhận ${body.containerIds.length} container không xếp chuyến này.`, depart: 'Đã xác nhận tàu rời cảng.' })[body.action])
      setConfirmation(null); setSelected([]); reload()
      window.dispatchEvent(new CustomEvent('terminal-operations-updated'))
    } catch (e) {
      setActionError(terminalError(e))
      if (e.response?.status === 409) { setConfirmation(null); setSelected([]); reload() }
    }
    finally { setBusy(false) }
  }
  const remaining = call ? call.counts.exports-call.counts.loaded-call.counts.excluded : 0
  return <div className="tvo-page">
    <Link className="tvo-back" to={`/dispatcher/terminal-operations${location.search}`}><Icon name="arrow_back" /> Điều độ tàu & bãi</Link>
    {!call ? <DataState {...{ loading, error, reload }} /> : <>
      <header className="tvo-header"><div><span className="tvo-eyebrow">{discharge ? 'KẾ HOẠCH DỠ TÀU' : 'KẾ HOẠCH XẾP TÀU'}</span><h1>{call.vesselName}</h1><p><span className="tvo-mono">{call.voyageNumber}</span> · {call.berth || 'Chưa phân cầu bến'} · {discharge ? 'ETA' : 'ETD'} {timeVn(discharge ? call.eta : call.etd)}</p></div><div className="tvo-header-actions"><Status status={call.status} /><button className="tvo-button" onClick={reload} disabled={busy || loading} aria-label="Tải lại chuyến"><Icon name="refresh" spinning={loading} /></button>{!call.arrived && <button className="tvo-button primary" disabled={busy} onClick={() => open('arrive')}><Icon name="anchor" /> Xác nhận cập cảng</button>}{!discharge && call.arrived && !call.departed && <button className="tvo-button primary" disabled={busy || remaining>0 || call.imports.some(c => !['IN_YARD','GATED_OUT','DELIVERED'].includes(c.dischargeStatus))} onClick={() => open('depart')}><Icon name="sailing" /> Xác nhận tàu rời cảng</button>}</div></header>
      <Toast message={notice} onClose={() => setNotice('')} />
      {actionError && !confirmation && <div className="tvo-alert" role="alert">{actionError}</div>}
      {error && <div className="tvo-alert" role="alert">{error} <button onClick={reload}>Thử lại</button></div>}
      <div className="tvo-milestones"><span className={call.arrived ? 'done' : ''}><Icon name="anchor" />{call.arrived ? `Đã cập cảng${call.arrivedAt ? ' · '+timeVn(call.arrivedAt) : ''}` : 'Chờ tàu cập cảng'}</span><span className={call.counts.loaded>0 ? 'done' : ''}><Icon name="inventory_2" />{call.counts.loaded}/{call.counts.exports} container đã lên tàu</span><span className={call.departed ? 'done' : ''}><Icon name="sailing" />{call.departed ? `Đã rời cảng${call.departedAt ? ' · '+timeVn(call.departedAt) : ''}` : 'Chờ đối soát & rời cảng'}</span></div>
      {discharge ? <>
        {!call.manifestIds.length && <div className="tvo-empty"><Icon name="description" /><strong>Chuyến chưa có bản khai nhập gửi cảng</strong><span>Phần dỡ tàu sẽ có dữ liệu sau khi hãng tàu gửi bản khai.</span></div>}
        {call.manifestIds.length>0 && <Suspense fallback={<DataState />}><YardOperationsDashboard key={call.key} initialPlanId={call.imports[0]?.manifestId || call.manifestIds[0]} initialVesselName={call.vesselName} initialVoyageNumber={call.voyageNumber} /></Suspense>}
      </> : <>
        <div className="tvo-kpis compact">{[['Dự kiến xếp',call.counts.exports],['Sẵn sàng xếp',call.counts.ready],['Đã lên tàu',call.counts.loaded],['Không xếp chuyến này',call.counts.excluded]].map(([label,value]) => <article className="tvo-kpi" key={label}><span>{label}</span><strong>{value}</strong></article>)}</div>
        {!call.exportVoyageId && <div className="tvo-alert"><Icon name="info" />Chưa có chuyến xuất chính thức liên kết với booking. Danh sách bản khai chỉ dùng đối chiếu, chưa thể xác nhận lên tàu.</div>}
        {!call.departed && remaining>0 && <div className="tvo-note"><Icon name="info" />Còn {remaining} container chưa xử lý. Xác nhận đã lên tàu hoặc ghi lý do không xếp để hoàn tất đối soát trước khi tàu rời cảng.</div>}
        <section className="tvo-panel"><div className="tvo-panel-heading"><div><h2>Danh sách container xuất</h2><p>Chọn container đã đối soát thực tế để xác nhận lên tàu.</p></div><Link className="tvo-button" to="/yard"><Icon name="grid_view" />Sơ đồ bãi</Link></div>
          <div className="tvo-loading-controls"><div className="tvo-tabs"><button className={mode==='load' ? 'active' : ''} aria-pressed={mode==='load'} onClick={() => { setMode('load');setSelected([]) }}>Xác nhận lên tàu</button><button className={mode==='exclude' ? 'active' : ''} aria-pressed={mode==='exclude'} onClick={() => { setMode('exclude');setSelected([]) }}>Không xếp chuyến này</button></div><label className="tvo-search"><Icon name="search" /><input aria-label="Tìm container, vận đơn hoặc booking" placeholder="Container, vận đơn, booking…" value={search} onChange={e => { setSearch(e.target.value);setSelected([]) }} /></label><select className="tvo-input" aria-label="Lọc trạng thái container" value={filter} onChange={e => { setFilter(e.target.value);setSelected([]) }}><option value="ALL">Tất cả trạng thái</option>{Object.entries(loadingLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></div>
          <div className="tvo-table-scroll"><table className="tvo-table"><thead><tr><th><input type="checkbox" aria-label="Chọn tất cả container phù hợp đang hiển thị" checked={allSelected} disabled={!eligible.length || busy} onChange={() => setSelected(allSelected ? [] : eligible.map(c => c.id))} /></th><th>Container / Cỡ loại</th><th>Booking / Vận đơn</th><th>Vị trí bãi</th><th>Trạng thái & điều kiện</th><th>Giờ lên tàu</th></tr></thead><tbody>{visible.map(c => <tr key={c.id || c.containerNumber} className={selected.includes(c.id) ? 'selected' : ''}><td><input type="checkbox" aria-label={`Chọn ${c.containerNumber}`} checked={!!c.id && selected.includes(c.id)} disabled={busy || !canSelect(c)} onChange={() => toggle(c.id)} /></td><td><strong className="tvo-mono">{c.containerNumber}</strong><small>{c.isoType || 'Chưa rõ cỡ loại'} · Seal {c.sealNumber || '—'}</small></td><td>{c.bookingNumber || '—'}<small>{c.blNumber || 'Chưa phát hành B/L'}</small></td><td>{c.status==='Loaded' ? 'Đã rời bãi' : c.yardSlot || c.reservedSlot || 'Chưa có vị trí thực tế'}</td><td><Status status={c.loadingStatus} />{c.loadingStatus==='BLOCKED' && <small className="tvo-blocked-reason">{c.blockedReason}</small>}{c.exclusion_reason && <small>{c.exclusion_reason}</small>}</td><td>{c.loadedAt ? timeVn(c.loadedAt) : '—'}</td></tr>)}</tbody></table></div>
          {!visible.length && <div className="tvo-empty"><Icon name="inventory_2" /><strong>Không có container phù hợp</strong><span>{call.counts.exports ? 'Thử thay đổi tìm kiếm hoặc trạng thái.' : 'Chưa có container xuất được khai báo cho chuyến này.'}</span></div>}
          <div className="tvo-selection-bar"><span><strong>{selected.length}</strong> đã chọn · {visible.length} đang hiển thị</span><div><button className="tvo-button" onClick={() => setSelected([])} disabled={!selected.length || busy}>Bỏ chọn</button><button className="tvo-button primary" disabled={!selected.length || busy || call.departed} onClick={() => open(mode)}><Icon name={mode==='load' ? 'task_alt' : 'remove_circle_outline'} />{mode==='load' ? 'Xác nhận đã lên tàu' : 'Ghi nhận không xếp'}{selected.length>0 ? ` (${selected.length})` : ''}</button></div></div>
        </section>
      </>}
      <section className="tvo-panel tvo-history"><h2>Lịch sử xác nhận</h2>{!call.history?.length ? <p>Chưa có xác nhận từ màn điều độ này.</p> : <ol>{call.history.map((event,i) => <li key={`${event.occurredAt}-${i}`}><Icon name="check_circle" /><div><strong>{({arrive:'Tàu cập cảng',load:`${event.count} container đã lên tàu`,exclude:`${event.count} container không xếp chuyến này`,depart:'Tàu rời cảng'})[event.action]}</strong><span>{event.actor} · {timeVn(event.occurredAt)}{event.reason ? ` · ${event.reason}` : ''}</span></div></li>)}</ol>}</section>
      {confirmation && <ConfirmDialog key={`${confirmation.action}-${confirmation.version}`} {...{ confirmation, busy, call }} error={actionError} onClose={() => setConfirmation(null)} onSubmit={submit} />}
    </>}
  </div>
}
