import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import apiClient from '../../services/apiClient'
import { useTerminalData } from './useTerminalData'
import { DataState, Icon, Status } from './TerminalOverview'
import Pagination from './Pagination'
import { pageWindow } from './pageWindow'
import DetailDialog from './DetailDialog'
import { searchDepartureOutcomes } from './departureRows'
import RolloverPanel from './RolloverPanel'
import { rolloverSummary } from './rolloverPresentation'
import useAuth from '../../hooks/useAuth'
import './terminal.css'

const money = value => value == null ? 'Chờ xác định' : `${Number(value).toLocaleString('vi-VN')} đ`
const historyTime = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
const time = value => value && Number.isFinite(new Date(value).getTime()) ? historyTime.format(new Date(value)) : 'Chưa ghi nhận'
const yardLocation = item => item.currentYardLocation || (item.outcome === 'CANCELLED_NO_ARRIVAL' ? 'Chưa vào cảng' : 'Chờ xác nhận vị trí bãi')
const cargoNames = { general: 'Hàng thông thường', dry: 'Hàng khô', reefer: 'Hàng lạnh', dangerous: 'Hàng nguy hiểm', oversized: 'Hàng quá khổ' }
const tripNames = { Assigned: 'Đã phân công', Acknowledged: 'Đã nhận lệnh', 'Vehicle Picked Up': 'Đã nhận xe', 'Container Picked Up': 'Đã nhận container', 'Gate In': 'Đã vào cổng', 'In Transit': 'Đang vận chuyển', 'Arrived at Yard': 'Đã đến bãi', 'Container Delivered': 'Đã giao container', 'Gate Out Completed': 'Đã ra cổng', 'Vehicle Returned': 'Đã trả xe', Completed: 'Hoàn tất', Cancelled: 'Đã hủy' }

function Facts({ fields }) {
  return <dl className="tvo-outcome-facts">{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value == null || value === '' ? 'Chưa ghi nhận' : value}</dd></div>)}</dl>
}

function OutcomeDetail({ outcomeId, onClose }) {
  const { user } = useAuth()
  const { data: item, error, loading, reload } = useTerminalData(() => apiClient.get(`/node-api/terminal-departure-outcomes/${encodeURIComponent(outcomeId)}`).then(response => response.data.data), `departure-detail:${outcomeId}`, { autoRefresh: false })
  const cargo = item?.cargo || {}, voyage = item?.voyage || {}
  return <DetailDialog title={item ? `${item.containerNumber} · ${item.bookingNumber}` : 'Chi tiết booking rớt tàu'} onClose={onClose}>
    {!item ? <DataState error={error} reload={reload} /> : <div className="tvo-page tvo-outcomes tvo-detail-content" aria-busy={loading}>
      {error && <div className="tvo-alert" role="alert">{error} <button onClick={reload}>Thử lại</button></div>}
      <section className="tvo-panel"><div className="tvo-panel-heading"><h2>Booking đã đối soát</h2><Status status={item.outcome} /></div>
        <Facts fields={[
          ['Booking xuất', item.bookingNumber], ['Container', item.containerNumber], ['Ghi nhận đối soát', time(item.recordedAt)],
          ['Vị trí lúc đối soát', item.recordedYardLocation || (item.outcome === 'CANCELLED_NO_ARRIVAL' ? 'Chưa vào cảng' : 'Chưa ghi nhận')],
          ['Vị trí hiện tại của lượt bãi', yardLocation(item)], ['Lý do', item.reason],
        ]} />
      </section>
      <RolloverPanel item={item} role={user?.role} onChanged={reload} />
      <section className="tvo-panel"><div className="tvo-panel-heading"><h2>Thông tin hàng hóa của booking</h2></div>
        <Facts fields={[
          ['Mô tả hàng', cargo.commodity], ['Cỡ / loại container', cargo.type], ['Loại hàng', cargoNames[cargo.cargoType] || cargo.cargoType],
          ['Seal', cargo.seal], ['VGM', cargo.vgmKg == null ? null : `${Number(cargo.vgmKg).toLocaleString('vi-VN')} kg`],
          ['Nhiệt độ yêu cầu', cargo.temperature == null ? null : `${cargo.temperature} °C`], ['Mã UN / Nhóm nguy hiểm', [cargo.unNumber, cargo.dgClass].filter(Boolean).join(' / ')], ['Vận đơn', cargo.blNumber],
        ]} />
      </section>
      <section className="tvo-panel"><div className="tvo-panel-heading"><h2>Chuyến tàu của booking</h2></div>
        <Facts fields={[
          ['Tàu', item.vesselName], ['Chuyến', item.voyageNumber], ['Cảng xếp', voyage.portOfLoading], ['Cảng dỡ', voyage.portOfDischarge],
          ['ETD', time(voyage.etd)], ['ETA', time(voyage.eta)], ['CY cut-off', time(voyage.cutoff)], ['Tàu rời cảng thực tế', time(item.departedAt)], ['Container vào cảng', time(voyage.gateInAt)],
        ]} />
      </section>
      <section className="tvo-panel"><div className="tvo-panel-heading"><div><h2>Booking cổng & chuyến xe trong quá khứ</h2><p>Chuyến xe và lệnh xe liên kết với lần đối soát này; lịch sử đến thời điểm {time(item.recordedAt)}.</p></div></div>
        {item.gateBookings?.map(booking => <Facts key={booking.id} fields={[
          ['Booking cổng', booking.bookingNumber], ['Tạo lúc', time(booking.createdAt)], ['Lịch hẹn từ', time(booking.appointmentStart)], ['Lịch hẹn đến', time(booking.appointmentEnd)],
        ]} />)}
        {item.trips?.map(trip => <div className="tvo-past-trip" key={trip.id}>
          <h3>{trip.code || 'Chuyến xe'} · {trip.plate || 'Chưa lưu biển số'}</h3>
          <Facts fields={[
            ['Container', trip.containerNumber], ['Tạo chuyến', time(trip.createdAt)], ['Vào cổng', time(trip.gateInAt)],
            ['Giao container', time(trip.deliveredAt)], ['Hoàn tất', time(trip.completedAt)],
          ]} />
          {trip.history?.length > 0 && <ol className="tvo-trip-history">{trip.history.map((event, index) => <li key={`${event.at}-${index}`}><strong>{tripNames[event.status] || event.status}</strong><span>{time(event.at)}{event.note ? ` · ${event.note}` : ''}</span></li>)}</ol>}
        </div>)}
        {item.vehicles?.length > 0 && <div className="tvo-table-scroll"><table className="tvo-table"><thead><tr><th>Biển số đã cấp lệnh</th><th>Cấp lệnh lúc</th><th>Hiệu lực từ</th><th>Hiệu lực đến</th></tr></thead><tbody>{item.vehicles.map((vehicle, index) => <tr key={`${vehicle.issuedAt}-${index}`}><td><strong>{vehicle.plate}</strong></td><td>{time(vehicle.issuedAt)}</td><td>{time(vehicle.validFrom)}</td><td>{time(vehicle.validUntil)}</td></tr>)}</tbody></table></div>}
        {!item.trips?.length && !item.vehicles?.length && <div className="tvo-empty">Chưa có thông tin chuyến xe được lưu cho booking này.</div>}
      </section>
      <section className="tvo-panel"><div className="tvo-panel-heading"><div><h2>Phí dịch vụ</h2><p>Tính đủ phí đã đăng ký.</p></div></div>
        {item.charges?.length ? <div className="tvo-table-scroll"><table className="tvo-table"><thead><tr><th>Đăng ký dịch vụ</th><th>Tổng phí</th><th>Đã thanh toán</th><th>Còn phải trả</th><th /></tr></thead><tbody>{item.charges.map(charge => <tr key={charge.orderId}><td>{charge.number}</td><td>{money(charge.total)}</td><td>{money(charge.paidAmount)}</td><td>{money(charge.amountDue)}</td><td><Link className="tvo-button" to={`/services?orderId=${encodeURIComponent(charge.orderId)}`}>Xem phí và thanh toán</Link></td></tr>)}</tbody></table></div> : <div className="tvo-empty">Chưa có đăng ký dịch vụ liên kết.</div>}
      </section>
    </div>}
  </DetailDialog>
}

export default function DepartureOutcomes({ title = 'Cont rớt tàu' }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const container = params.get('exportContainerId')
  const [search, setSearch] = useState(''), [page, setPage] = useState(1)
  const [arrival, setArrival] = useState('arrived')
  const [selected, setSelected] = useState(null)
  const { data, error, loading, reload } = useTerminalData(() =>
    apiClient.get('/node-api/terminal-departure-outcomes', {
      params: { arrival, ...(container ? { exportContainerId: container } : {}) },
    }).then(response => response.data.data), `departure-outcomes:${arrival}:${container || ''}`, { autoRefresh: false })
  const items = data?.items || []
  const visible = searchDepartureOutcomes(items, search)
  const { start, end } = pageWindow(visible.length, 10, page)
  const selectedId = id || selected
  return <div className="tvo-page tvo-outcomes">
    <header className="tvo-header"><div><span className="tvo-eyebrow">KẾT QUẢ XẾP TÀU</span><h1>{title}</h1><p>Container rớt tàu, gồm cả container chưa vào cảng. Sắp xếp theo thời điểm ghi nhận từ mới đến cũ.</p></div><button className="tvo-button" onClick={reload} disabled={loading} aria-label="Tải lại kết quả"><Icon name="refresh" spinning={loading} /></button></header>
    {error && data && <div className="tvo-alert" role="alert">{error} <button onClick={reload}>Thử lại</button></div>}
    {!data ? <DataState error={error} reload={reload} /> : <section className="tvo-panel" aria-busy={loading}>
      <div className="tvo-panel-heading"><h2>Container chưa xếp khi tàu rời cảng</h2><span className="tvo-count">{items.length}{items.length === 50 ? ' gần nhất' : ''}</span></div>
      <div className="tvo-loading-controls tvo-outcome-controls">
        <label className="tvo-search"><Icon name="search" /><input aria-label="Tìm container chưa xếp tàu" placeholder="Container, tàu, chuyến, booking…" value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} /></label>
        <label className="tvo-arrival-filter">Tình trạng vào cảng<select className="tvo-input" aria-label="Tình trạng vào cảng" value={arrival} onChange={e => { setArrival(e.target.value); setPage(1) }}><option value="arrived">Đã vào cảng</option><option value="not-arrived">Chưa vào cảng</option><option value="all">Tất cả</option></select></label>
      </div>
      <div className="tvo-table-scroll"><table className="tvo-table"><thead><tr><th>Container</th><th>Tàu / Chuyến</th><th>Booking</th><th>Trạng thái</th><th>Vị trí hiện tại</th><th>Ghi nhận</th><th>Hướng xử lý</th><th /></tr></thead><tbody>{visible.slice(start, end).map(item => <tr key={item.id}><td><strong className="tvo-mono">{item.containerNumber}</strong></td><td>{item.vesselName}<small>{item.voyageNumber}</small></td><td>{item.bookingNumber}</td><td><Status status={item.outcome} /></td><td>{yardLocation(item)}</td><td>{time(item.recordedAt)}</td><td>{rolloverSummary(item)}</td><td><button className="tvo-button" onClick={() => setSelected(item.id)}>Chi tiết</button></td></tr>)}</tbody></table></div>
      {!visible.length && <div className="tvo-empty"><Icon name="inventory_2" /><strong>Không có container phù hợp</strong></div>}
      <Pagination total={visible.length} size={10} page={page} onChange={setPage} label="Container chưa xếp tàu" />
    </section>}
    {selectedId && <OutcomeDetail key={selectedId} outcomeId={selectedId} onClose={() => { setSelected(null); if (id) navigate(`/departure-outcomes${params.size ? `?${params}` : ''}`, { replace: true }) }} />}
  </div>
}
