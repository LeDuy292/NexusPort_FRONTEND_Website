import React, { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import apiClient from '../../services/apiClient'
import { timeVn } from './terminalService'
import { useTerminalData } from './useTerminalData'
import { DataState, Icon, Status } from './TerminalOverview'
import Pagination from './Pagination'
import { pageWindow } from './pageWindow'
import RolloverPanel from './RolloverPanel'
import { rolloverSummary } from './rolloverPresentation'
import useAuth from '../../hooks/useAuth'
import './terminal.css'

const money = value => value == null ? 'Chờ xác định' : `${Number(value).toLocaleString('vi-VN')} đ`
const yardLocation = item => item.currentYardLocation || (item.outcome === 'CANCELLED_NO_ARRIVAL' ? 'Chưa vào cảng' : 'Chờ xác nhận vị trí bãi')
export default function DepartureOutcomes() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const container = params.get('exportContainerId')
  const [search, setSearch] = useState(''), [page, setPage] = useState(1)
  const { user } = useAuth()
  const { data, error, loading, reload } = useTerminalData(() =>
    apiClient.get(`/node-api/terminal-departure-outcomes${id ? `/${encodeURIComponent(id)}` : ''}`, {
      params: container ? { exportContainerId: container } : undefined,
    }).then(response => ({ items: id ? [response.data.data] : response.data.data.items })),
    `departure-outcomes:${id || ''}:${container || ''}`)
  const items = data?.items || []
  const visible = items.filter(item => `${item.containerNumber} ${item.vesselName} ${item.voyageNumber} ${item.bookingNumber}`.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi')))
  const { start, end } = pageWindow(visible.length, 10, page)
  return <div className="tvo-page tvo-outcomes">
    {id && <Link className="tvo-back" to="/departure-outcomes"><Icon name="arrow_back" />Container chưa xếp tàu</Link>}
    <header className="tvo-header"><div><span className="tvo-eyebrow">KẾT QUẢ XẾP TÀU</span><h1>Container chưa xếp tàu</h1></div><button className="tvo-button" onClick={reload} disabled={loading} aria-label="Tải lại kết quả"><Icon name="refresh" spinning={loading} /></button></header>
    {error && data && <div className="tvo-alert" role="alert">{error} <button onClick={reload}>Thử lại</button></div>}
    {!data && (loading || error) ? <DataState {...{ error, reload }} /> : <>
      {!id && <section className="tvo-panel">
        <div className="tvo-panel-heading"><h2>Container chưa xếp khi tàu rời cảng</h2><span className="tvo-count">{items.length}{items.length === 50 ? ' gần nhất' : ''}</span></div>
        <div className="tvo-loading-controls"><label className="tvo-search"><Icon name="search" /><input aria-label="Tìm container chưa xếp tàu" placeholder="Container, tàu, chuyến, booking…" value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} /></label></div>
        <div className="tvo-table-scroll"><table className="tvo-table"><thead><tr><th>Container</th><th>Tàu / Chuyến</th><th>Booking</th><th>Trạng thái</th><th>Vị trí hiện tại</th><th>Ghi nhận</th><th>Hướng xử lý</th><th /></tr></thead><tbody>{visible.slice(start, end).map(item => <tr key={item.id}><td><strong className="tvo-mono">{item.containerNumber}</strong></td><td>{item.vesselName}<small>{item.voyageNumber}</small></td><td>{item.bookingNumber}</td><td><Status status={item.outcome} /></td><td>{yardLocation(item)}</td><td>{timeVn(item.recordedAt)}</td><td>{rolloverSummary(item)}</td><td><Link className="tvo-button" to={`/departure-outcomes/${item.id}`}>Chi tiết</Link></td></tr>)}</tbody></table></div>
        {!visible.length && <div className="tvo-empty"><Icon name="inventory_2" /><strong>Không có container phù hợp</strong></div>}
        <Pagination total={visible.length} size={10} page={page} onChange={setPage} label="Container chưa xếp tàu" />
      </section>}
      {id && items.map(item => <React.Fragment key={item.id}>
        <section className="tvo-panel"><div className="tvo-panel-heading"><h2 className="tvo-mono">{item.containerNumber}</h2><Status status={item.outcome} /></div>
          <dl className="tvo-outcome-facts"><div><dt>Tàu / Chuyến</dt><dd>{item.vesselName}<small>{item.voyageNumber}</small></dd></div><div><dt>Booking</dt><dd>{item.bookingNumber}</dd></div><div><dt>Vị trí hiện tại</dt><dd>{yardLocation(item)}</dd></div><div><dt>Ghi nhận</dt><dd>{timeVn(item.recordedAt)}</dd></div></dl>
        </section>
        <RolloverPanel item={item} role={user?.role} onChanged={reload} />
        <section className="tvo-panel"><div className="tvo-panel-heading"><div><h2>Phí dịch vụ</h2><p>Tính đủ phí đã đăng ký.</p></div></div>
          {item.charges?.length ? <div className="tvo-table-scroll"><table className="tvo-table"><thead><tr><th>Đăng ký dịch vụ</th><th>Tổng phí</th><th>Đã thanh toán</th><th>Còn phải trả</th><th /></tr></thead><tbody>{item.charges.map(charge => <tr key={charge.orderId}><td>{charge.number}</td><td>{money(charge.total)}</td><td>{money(charge.paidAmount)}</td><td>{money(charge.amountDue)}</td><td><Link className="tvo-button" to={`/services?orderId=${encodeURIComponent(charge.orderId)}`}>Xem phí và thanh toán</Link></td></tr>)}</tbody></table></div> : <div className="tvo-empty">Chưa có đăng ký dịch vụ liên kết.</div>}
        </section>
      </React.Fragment>)}
    </>}
  </div>
}
