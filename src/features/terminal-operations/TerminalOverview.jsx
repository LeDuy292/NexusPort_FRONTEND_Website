import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { terminalService, timeVn, todayVn } from './terminalService'
import { useTerminalData } from './useTerminalData'
import './terminal.css'
import Pagination from './Pagination'
import { callState, compareCalls } from './callPriority'
import { matchesCallView, terminalView } from './callWorkflow'
import { pageWindow } from './pageWindow'
import { rememberTerminalCall, preloadTerminalCall } from './terminalNavigation'

export const Icon = ({ name, spinning = false, ...props }) => <span aria-hidden="true" className={`material-symbols-outlined${spinning ? ' tvo-spin-icon' : ''}`} {...props}>{name}</span>
export const Status = ({ status }) => <span className={`tvo-pill tvo-${status.toLowerCase()}`}>{({ SCHEDULED: 'Chờ cập cảng', OPERATING: 'Đang khai thác', DEPARTED: 'Đã rời cảng', READY: 'Sẵn sàng xếp', BLOCKED: 'Chưa đủ điều kiện', LOADED: 'Đã xếp tàu', CANCELLED_NO_ARRIVAL: 'Đã hủy — chưa vào cảng', RETAINED_AT_PORT: 'Chưa xếp tàu — còn tại cảng', EXCLUDED: 'Đã đóng kế hoạch cũ' })[status] || status}</span>
export function DataState({ error, reload }) {
  return <div className="tvo-data-state" role={error ? 'alert' : 'status'}>{error ? <Icon name="cloud_off" /> : <span className="tvo-spinner" aria-hidden="true" />}<strong>{error || 'Đang tải dữ liệu khai thác…'}</strong>{error && <button className="tvo-button" onClick={reload}>Thử lại</button>}</div>
}
const count = n => Number(n || 0).toLocaleString('vi-VN')
function Progress({ done, total, orange = false }) {
  return <div className={`tvo-progress ${orange ? 'orange' : ''}`} aria-label={`${done} trên ${total}`}><span style={{ width: `${total ? Math.min(100, done / total * 100) : 0}%` }} /></div>
}
function FlowDrawing({ totals: t }) {
  return <section className="tvo-flow" aria-label="Sơ đồ luồng khai thác trong ngày">
    <div className="tvo-flow-caption"><span className="tvo-eyebrow">NHỊP KHAI THÁC TRONG NGÀY</span></div>
    <svg viewBox="0 0 1000 155" role="img" aria-labelledby="terminal-flow-title">
      <title id="terminal-flow-title">Luồng nhập: tàu đến, dỡ về bãi. Luồng xuất: container từ bãi lên tàu và rời cảng.</title>
      <defs><pattern id="terminal-water" width="32" height="12" patternUnits="userSpaceOnUse"><path d="M0 6 Q8 0 16 6 T32 6" fill="none" stroke="#d5e9f3" strokeWidth="1.5" /></pattern></defs>
      <rect x="10" y="103" width="225" height="44" fill="url(#terminal-water)" rx="12" /><rect x="765" y="103" width="225" height="44" fill="url(#terminal-water)" rx="12" />
      <g fill="#e2edf5" stroke="#49738b" strokeWidth="2"><path d="M50 84 H211 L190 112 H80 Z" /><path d="M790 84 H951 L930 112 H820 Z" /></g>
      {[75,110,145,815,850,885].map((x,i) => <g key={x}><rect x={x} y="55" width="30" height="27" rx="3" fill={i < 3 ? '#bdd6e8' : '#fed0ae'} /><path d={`M${x+8} 59v19 m7-19v19 m7-19v19`} stroke={i < 3 ? '#86aec8' : '#eba77a'} /></g>)}
      <path d="M180 52 V24 H275 L250 44 M180 30 L250 44 V75 M820 52 V24 H725 L750 44 M820 30 L750 44 V75" fill="none" stroke="#8095a4" strokeWidth="3" />
      <path className="tvo-flow-path" d="M260 102 H390 M610 102 H740" fill="none" stroke="#94b5cb" strokeWidth="3" strokeDasharray="6 8" />
      <path d="m380 96 8 6-8 6 M730 96l8 6-8 6" fill="none" stroke="#5e829c" strokeWidth="3" />
      <rect x="405" y="37" width="190" height="94" rx="12" fill="#fff" stroke="#d8e1e8" />
      {[0,1,2,3,4,5,6,7].map(i => <rect key={i} x={421+(i%4)*40} y={54+Math.floor(i/4)*32} width="34" height="25" rx="3" fill={i%3===0 ? '#fed0ae' : '#dce8e1'} />)}
      <text x="500" y="119" textAnchor="middle" fill="#607285" fontSize="11" fontFamily="Inter, sans-serif">BÃI CONTAINER</text>
    </svg>
    <div className="tvo-flow-labels"><a href="#terminal-arrivals"><strong>{count(t.imports)} cont nhập</strong><span>{count(t.inYard)} đã hạ bãi</span></a><Link to="/yard"><strong>Phân bổ bãi</strong><span>{count(t.allocated)} cont nhập đã có vị trí <Icon name="arrow_outward" /></span></Link><a href="#terminal-departures"><strong>{count(t.exports)} cont xuất</strong><span>{count(t.loaded)} đã xếp tàu</span></a></div>
  </section>
}
function CallList({ calls, outgoing, search, view, query }) {
  const [page, setPage] = useState(1)
  useEffect(() => { setPage(1) }, [search, view, query])
  // Arrival schedules include vessels coming to load exports, even without imports.
  const list = calls.filter(c => `${c.vesselName} ${c.voyageNumber}`.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi')))
    .filter(c => matchesCallView(c, outgoing, view))
    .sort((a,b) => compareCalls(a,b,outgoing))
  const { start, end } = pageWindow(list.length, 5, page)
  return <section id={outgoing ? 'terminal-departures' : 'terminal-arrivals'} className="tvo-panel">
    <div className="tvo-panel-heading"><div className={`tvo-icon ${outgoing ? 'orange' : 'blue'}`}><Icon name={outgoing ? 'upload' : 'download'} /></div><div><h2>{outgoing ? 'Xếp hàng & rời cảng' : 'Dỡ hàng & cập cảng'}</h2></div><span className="tvo-count">{list.length}</span></div>
    {!list.length && <div className="tvo-empty"><Icon name="sailing" /><strong>Không có chuyến phù hợp</strong><span>Thử đổi ngày hoặc bộ lọc đang chọn.</span></div>}
    <div className="tvo-call-list">{list.slice(start, end).map(c => {
      const total = outgoing ? c.counts.exports : c.counts.imports, done = outgoing ? c.counts.loaded : c.counts.inYard
      return <Link className="tvo-call-card" key={c.key} onClick={() => rememberTerminalCall(c)} onPointerEnter={() => preloadTerminalCall(!outgoing, c)} onFocus={() => preloadTerminalCall(!outgoing)} to={`/dispatcher/terminal-operations/${outgoing ? 'loading' : 'discharge'}/${encodeURIComponent(c.key)}${query}`}>
        <div className="tvo-call-top"><div><h3>{c.vesselName || 'Chưa có tên tàu'}</h3><span className="tvo-mono">{c.voyageNumber}</span></div><span className={`tvo-pill tvo-${callState(c,outgoing).status.toLowerCase()}`}>{callState(c,outgoing).label}</span></div>
        <div className="tvo-call-meta"><span><Icon name="schedule" />{outgoing ? 'ETD' : 'ETA'}: {timeVn(outgoing ? c.etd : c.eta)}</span></div>
        <div className="tvo-actual">{(outgoing ? c.departedAt : c.arrivedAt) ? `Thực tế: ${timeVn(outgoing ? c.departedAt : c.arrivedAt)}` : '\u00a0'}</div>
        {total > 0 ? <><div className="tvo-card-progress"><span>{outgoing ? 'Đã xếp tàu' : 'Đã hạ bãi'}</span><strong>{count(done)} <small>/ {count(total)} cont</small></strong></div><Progress done={done} total={total} orange={outgoing} /></> : <div className="tvo-card-progress"><span>{outgoing ? c.counts.imports > 0 ? 'Chuyến nhập khẩu' : 'Không có hàng xuất' : c.counts.exports > 0 ? 'Chuyến xuất khẩu' : 'Không có hàng nhập'}</span></div>}
        <div className="tvo-card-footer"><span>{total > 0 && (outgoing ? `${count(c.counts.exports-c.counts.loaded-c.counts.excluded)} chờ xếp · ${count(c.counts.excluded)} không xếp` : `${count(c.counts.allocated)} đã phân bổ bãi`)}</span><strong>{total === 0 ? 'Chi tiết chuyến' : outgoing ? 'Kế hoạch xếp hàng' : 'Kế hoạch dỡ hàng'} <Icon name="arrow_forward" /></strong></div>
      </Link>
    })}</div>
    <Pagination total={list.length} size={5} page={page} onChange={setPage} label={outgoing ? 'Danh sách tàu rời cảng' : 'Danh sách tàu cập cảng'} />
  </section>
}
export default function TerminalOverview() {
  const [params, setParams] = useSearchParams()
  const date = params.get('date') || todayVn(), search = params.get('q') || '', view = terminalView(params.get('view'))
  const update = (key, value) => setParams(prev => { const next = new URLSearchParams(prev); next.set(key,value); return next }, { replace: true })
  const { data, error, loading, reload } = useTerminalData(signal => terminalService.overview(date, signal), date)
  const query = `?${new URLSearchParams({ date, q: search, view })}`
  const t = data?.totals
  return <div className="tvo-page">
    <header className="tvo-header"><div><span className="tvo-eyebrow">ĐIỀU PHỐI KHAI THÁC</span><h1>Điều độ tàu & bãi</h1></div><div className="tvo-header-actions"><button className="tvo-button" disabled={loading} onClick={reload} aria-label="Tải lại dữ liệu"><Icon name="refresh" spinning={loading} /></button><button className="tvo-button" onClick={() => update('date',todayVn())}>Hôm nay</button><input aria-label="Ngày khai thác" className="tvo-input" type="date" value={date} onChange={e => e.target.value && update('date',e.target.value)} /></div></header>
    {error && data && <div className="tvo-alert" role="alert">{error} <button onClick={reload}>Thử lại</button></div>}
    {(!data && (loading || error)) ? <DataState {...{ loading, error, reload }} /> : data && <>
      <div className="tvo-kpis">{[
        ['directions_boat','Tàu cập cảng',t.arrivals,`${count(t.arrived)} đã cập · ${count(t.arrivals-t.arrived)} còn chờ`,'blue'],
        ['sailing','Tàu rời cảng',t.departures,`${count(t.departed)} đã rời · ${count(t.departures-t.departed)} còn chờ`,'orange'],
        ['move_to_inbox','Container nhập',t.imports,`${count(t.inYard)} đã hạ bãi · ${count(t.imports-t.inYard)} còn lại`,'blue'],
        ['outbox','Container xuất',t.exports,`${count(t.loaded)} đã xếp tàu · ${count(t.exports-t.loaded-t.excluded)} còn lại · ${count(t.excluded)} không xếp`,'orange'],
      ].map(([icon,label,value,note,color]) => <article className="tvo-kpi" key={label}><div className="tvo-kpi-title"><span>{label}</span><div className={`tvo-icon ${color}`}><Icon name={icon} /></div></div><strong>{count(value)}</strong><p>{note}</p></article>)}</div>
      <FlowDrawing totals={t} />
      {data.berths && <div className="tvo-call-meta" role="status"><Icon name="anchor" /><span>Tàu tại bến: <strong>{data.berths.occupied}/{data.berths.capacity}</strong></span></div>}
      <div className="tvo-toolbar"><div className="tvo-tabs" aria-label="Lọc tiến độ">{[['active','Cần xử lý'],['all','Tất cả'],['done','Hoàn tất']].map(([key,label]) => <button key={key} className={view===key ? 'active' : ''} aria-pressed={view===key} onClick={() => update('view',key)}>{label}</button>)}</div><label className="tvo-search"><Icon name="search" /><input aria-label="Tìm tàu hoặc số chuyến" placeholder="Tìm tên tàu, số chuyến…" value={search} onChange={e => update('q',e.target.value)} /></label></div>
      <div className="tvo-columns"><CallList calls={data.arrivals} outgoing={false} {...{ search, view, query }} /><CallList calls={data.departures} outgoing {...{ search, view, query }} /></div>
      {data.unscheduled.length > 0 && <section className="tvo-panel tvo-unscheduled"><h2><Icon name="event_busy" /> {data.unscheduled.length} chuyến chưa có lịch tại cảng</h2>{data.unscheduled.map(c => <Link key={c.key} to={`/dispatcher/terminal-operations/${c.loadingAllowed || c.departed ? 'loading' : 'discharge'}/${encodeURIComponent(c.key)}${query}`}>{c.vesselName} · {c.voyageNumber}<Icon name="arrow_forward" /></Link>)}</section>}

    </>}
  </div>
}
