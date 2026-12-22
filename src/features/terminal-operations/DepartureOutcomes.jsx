import React, { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import apiClient from '../../services/apiClient'
import { terminalError, timeVn } from './terminalService'
import { Icon, Status } from './TerminalOverview'
import './terminal.css'

const money = value => value == null ? 'Chờ cảng xác nhận biểu phí đã đăng ký' : `${Number(value).toLocaleString('vi-VN')} đ`
export default function DepartureOutcomes() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const container = params.get('exportContainerId')
  const [items,setItems] = useState([]), [error,setError] = useState(''), [loading,setLoading] = useState(true)
  useEffect(()=>{
    const abort=new AbortController()
    setLoading(true);setError('')
    apiClient.get(`/node-api/terminal-departure-outcomes${id?`/${encodeURIComponent(id)}`:''}`,{
      params:container?{exportContainerId:container}:undefined,signal:abort.signal,
    }).then(response=>setItems(id?[response.data.data]:response.data.data.items))
      .catch(e=>{if(!abort.signal.aborted)setError(terminalError(e))})
      .finally(()=>{if(!abort.signal.aborted)setLoading(false)})
    return ()=>abort.abort()
  },[id,container])
  return <div className="tvo-page">
    <Link className="tvo-back" to="/departure-outcomes"><Icon name="arrow_back" />Container chưa xếp tàu</Link>
    <header className="tvo-header"><div><span className="tvo-eyebrow">KẾT QUẢ ĐỐI SOÁT TÀU RỜI CẢNG</span><h1>Container chưa được xếp tàu</h1><p>Trạng thái tiếp nhận, hàng lưu tại cảng và phí đăng ký được theo dõi riêng.</p></div></header>
    {loading && <p role="status">Đang tải kết quả đối soát…</p>}
    {error && <div className="tvo-alert" role="alert">{error}</div>}
    {!loading && !error && !items.length && <div className="tvo-empty">Chưa có kết quả phù hợp.</div>}
    {items.map(item=><article className="tvo-panel" key={item.id}>
      <div className="tvo-panel-heading"><h2>{item.containerNumber}</h2><Status status={item.outcome} /></div>
      <p>{item.vesselName} · Chuyến {item.voyageNumber} · Booking {item.bookingNumber}</p>
      <p>{item.reason}</p><p>Ghi nhận: {timeVn(item.recordedAt)}</p>
      {item.outcome==='RETAINED_AT_PORT' && <p>Vị trí hiện tại: <strong>{item.currentYardLocation || (item.physicalStatus==='in_yard'?'Cần điều độ đối soát vị trí':'Chưa có vị trí lưu bãi hiện tại')}</strong>{item.recordedYardLocation && ` · Khi đối soát: ${item.recordedYardLocation}`}. Việc tàu rời cảng không kết thúc lượt lưu bãi của container này.</p>}
      <div className="tvo-alert"><strong>Giữ nguyên toàn bộ phí dịch vụ đã đăng ký.</strong><p>Cả trường hợp chưa vào cảng và đã vào nhưng chưa xếp tàu đều không được tự động miễn hoặc hoàn phí. Các khoản đã thanh toán vẫn được ghi nhận.</p></div>
      {item.charges?.length ? <div className="tvo-table-scroll"><table className="tvo-table"><thead><tr><th>Đăng ký dịch vụ</th><th>Tổng phí</th><th>Đã thanh toán</th><th>Còn phải trả</th><th /></tr></thead><tbody>{item.charges.map(charge=><tr key={charge.orderId}><td>{charge.number}</td><td>{money(charge.total)}</td><td>{money(charge.paidAmount)}</td><td>{money(charge.amountDue)}</td><td><Link to={`/services?orderId=${encodeURIComponent(charge.orderId)}`}>Xem phí và thanh toán</Link></td></tr>)}</tbody></table></div> : <p>Chưa có đăng ký dịch vụ liên kết để hiển thị số tiền. Nghĩa vụ phí đăng ký vẫn được giữ nguyên.</p>}
      {!id && <Link className="tvo-button" to={`/departure-outcomes/${item.id}`}>Xem chi tiết</Link>}
    </article>)}
  </div>
}
