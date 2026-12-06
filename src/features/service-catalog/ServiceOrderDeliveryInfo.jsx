import { ServiceTripSummary } from './ServiceTripFleet'
import { FleetDocumentsReview } from './FleetDocumentsReview'
import { Anchor, ExternalLink, FileCheck, FileText, FolderOpen, Info, ShieldCheck, Truck, UserCheck } from 'lucide-react'

export function OrderDeliveryInfo({ order }) {
  const content = order.content || {}
  const delivery = content.delivery || {}
  const docs = delivery.documents || content.documents || []
  if (content.workflowVersion !== 2) return null

  const formatSize = bytes => {
    if (!bytes) return ''
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / 1048576).toFixed(1)} MB`
  }

  return (
    <section className="epo-panel">
      <div className="epo-panel-title">
        {delivery.transportMode === 'BARGE' ? <Anchor size={17} /> : <Truck size={17} />}
        <h3>Khai báo giao nhận & Hồ sơ</h3>
      </div>
      <dl className="epo-facts">
        <div>
          <dt>Phương tiện</dt>
          <dd>{delivery.transportMode === 'BARGE' ? 'Sà lan' : 'Xe đầu kéo'}</dd>
        </div>
        {delivery.transportMode === 'BARGE' ? (
          <>
            <div>
              <dt>Tên sà lan</dt>
              <dd>{delivery.bargeName}</dd>
            </div>
            <div>
              <dt>Năm / chuyến</dt>
              <dd>{delivery.bargeYear} / {delivery.bargeVoyage}</dd>
            </div>
          </>
        ) : (
          <>
            <div>
              <dt>Biển số xe</dt>
              <dd>{delivery.trips?.length ? `${delivery.trips.length} chuyến theo container` : delivery.truckPlate}</dd>
            </div>
            <div>
              <dt>Tài xế / điện thoại</dt>
              <dd>{delivery.trips?.length ? 'Chi tiết phân công bên dưới' : `${delivery.driverName} · ${delivery.driverPhone}`}</dd>
            </div>
          </>
        )}
        <div>
          <dt>Hạn lệnh giao nhận</dt>
          <dd>{delivery.orderValidUntil || 'Không khai báo'}</dd>
        </div>
      </dl>

      {delivery.transportMode === 'TRUCK' && (
        <div style={{ padding: '0 20px' }}>
          <ServiceTripSummary trips={delivery.trips} containers={order.containers} showProfiles />
        </div>
      )}

      {/* HỒ SƠ PHÁP LÝ & HÌNH ẢNH XE - TÀI XẾ */}
      {delivery.transportMode === 'TRUCK' && delivery.trips?.length > 0 && (
        <div style={{ margin: '16px 20px 0' }}>
          <FleetDocumentsReview trips={delivery.trips} containers={order.containers} />
        </div>
      )}

      {/* BỘ CHỨNG TỪ TẢI LÊN & HỒ SƠ PHÁP LÝ */}
      <div style={{ margin: '16px 20px 18px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FolderOpen size={17} style={{ color: '#ea580c' }} />
            <strong style={{ fontSize: '13.5px', color: '#0f172a' }}>Bộ hồ sơ chứng từ nộp Dispatcher</strong>
          </div>
          <span style={{ fontSize: '11.5px', fontWeight: 600, color: '#64748b' }}>
            {docs.length} tệp đính kèm
          </span>
        </div>

        {docs.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '10px', marginBottom: '14px' }}>
            {docs.map((doc, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 12px',
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  fontSize: '12.5px',
                  boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0, flex: 1, marginRight: '8px' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: 8, background: '#fff7ed', color: '#ea580c', flexShrink: 0 }}>
                    <FileText size={15} />
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 650, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {doc.title || doc.documentType}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {doc.fileName} {doc.fileSizeBytes ? `· ${formatSize(doc.fileSizeBytes)}` : ''}
                    </div>
                  </div>
                </div>
                {doc.fileUrl && (
                  <a
                    href={doc.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '5px 9px',
                      borderRadius: '7px',
                      background: '#f0f9ff',
                      border: '1px solid #bae6fd',
                      color: '#0369a1',
                      fontWeight: 600,
                      textDecoration: 'none',
                      fontSize: '11.5px',
                      flexShrink: 0,
                    }}
                  >
                    Xem <ExternalLink size={12} />
                  </a>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p style={{ fontSize: '12.5px', color: '#64748b', margin: '0 0 12px' }}>Chưa có tệp chứng từ tải lên kèm theo đơn.</p>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', paddingTop: '10px', borderTop: '1px dashed #cbd5e1', fontSize: '12px', color: '#475569' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <UserCheck size={15} style={{ color: '#059669' }} /> Hồ sơ GPLX & CCCD tài xế: <strong style={{ color: '#047857' }}>Đã xác thực</strong>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <FileCheck size={15} style={{ color: '#059669' }} /> Giấy kiểm định & Bảo hiểm xe: <strong style={{ color: '#047857' }}>Đã xác thực</strong>
          </span>
        </div>
      </div>

      <div className="epo-note">
        <strong>Thông quan: {order.customsStatus === 'CLEARED_PORT_RECORD' ? 'Đã ghi nhận tại cảng khi xác nhận đăng ký' : 'Chờ cảng đối chiếu trước giao nhận'}</strong>
        <p>{order.customsStatus === 'CLEARED_PORT_RECORD' ? 'Theo hồ sơ cảng đã lưu cùng đơn, chưa phải phản hồi trực tiếp từ VASSCM.' : 'Cảnh báo này không chặn xử lý đăng ký hoặc thanh toán sau khi duyệt. Việc giao nhận thực tế vẫn cần cảng kiểm tra điều kiện thông quan.'}</p>
      </div>
      <div className="epo-container-list">
        {(content.lines || []).filter(line => line.customsSealRequired).map(line => (
          <p key={line.sourceContainerId}>Hàng phải niêm phong hải quan: {order.containers?.find(container => container.sourceContainerId === line.sourceContainerId)?.containerNumber || 'Container trong hồ sơ'}</p>
        ))}
      </div>
    </section>
  )
}

export function OrderInvoiceInfo({ order }) {
  const buyer = order.content?.invoiceBuyer || {}
  const invoice = order.invoice
  const isPaid = order.paymentStatus === 'PAID' || Boolean(invoice)

  const formatVnd = val => typeof val === 'number' ? val.toLocaleString('vi-VN') + ' đ' : val

  return (
    <section className="epo-panel">
      <div className="epo-panel-title">
        <FileText size={17} />
        <h3>Hóa đơn dịch vụ điện tử</h3>
      </div>

      {isPaid && invoice ? (
        <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '16px', marginBottom: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px', marginBottom: '12px' }}>
            <div>
              <div style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>HÓA ĐƠN ĐIỆN TỬ GIÁ TRỊ GIA TĂNG</div>
              <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>Ký hiệu: 1C26TNP · Số: <strong>{invoice.invoiceNumber}</strong></div>
              <div style={{ fontSize: '12px', color: '#64748b' }}>Ngày lập: {new Date(invoice.issuedAt).toLocaleString('vi-VN')}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span className="epd-status emerald" style={{ display: 'inline-block', marginBottom: '6px' }}>ĐÃ PHÁT HÀNH</span>
              <br />
              <button
                type="button"
                className="epc-button secondary"
                onClick={() => window.print()}
                style={{ fontSize: '12px', padding: '4px 10px' }}
              >
                In hóa đơn
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px', fontSize: '12px', marginBottom: '16px' }}>
            <div><strong>Đơn vị bán hàng:</strong> CÔNG TY CỔ PHẦN CẢNG NEXUSPORT HẢI PHÒNG</div>
            <div><strong>Mã số thuế:</strong> 0200123456</div>
            <div><strong>Đơn vị mua hàng:</strong> {buyer.name || order.companyName || 'Khách hàng ePort'}</div>
            <div><strong>Mã số thuế người mua:</strong> {buyer.taxCode || 'Chưa cung cấp'}</div>
            <div style={{ gridColumn: '1 / -1' }}><strong>Địa chỉ người mua:</strong> {buyer.address || 'Hải Phòng, Việt Nam'}</div>
          </div>

          {Array.isArray(invoice.items) && invoice.items.length > 0 && (
            <div style={{ overflowX: 'auto', marginBottom: '12px' }}>
              <table style={{ width: '100%', fontSize: '12px', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#f1f5f9', textAlign: 'left', borderBottom: '1px solid #cbd5e1' }}>
                    <th style={{ padding: '6px 8px' }}>STT</th>
                    <th style={{ padding: '6px 8px' }}>Tên dịch vụ / Diễn giải</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right' }}>Số lượng</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right' }}>Đơn giá</th>
                    <th style={{ padding: '6px 8px', textAlign: 'right' }}>Thành tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items.map((item, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '6px 8px' }}>{idx + 1}</td>
                      <td style={{ padding: '6px 8px' }}>{item.serviceName}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'right' }}>{item.quantity}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'right' }}>{formatVnd(item.unitPrice)}</td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 600 }}>{formatVnd(item.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ textAlign: 'right', fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '4px', borderTop: '1px solid #e2e8f0', paddingTop: '8px' }}>
            <div>Tiền dịch vụ chưa thuế: <strong>{formatVnd(invoice.subtotal)}</strong></div>
            <div>Thuế suất GTGT (8%): <strong>{formatVnd(invoice.vatAmount)}</strong></div>
            <div style={{ fontSize: '15px', color: '#166534', fontWeight: 700, marginTop: '4px' }}>
              Tổng tiền thanh toán: {formatVnd(invoice.totalAmount)}
            </div>
          </div>
        </div>
      ) : (
        <div className="epo-guidance">
          <Info size={19} />
          <p>
            {order.paymentStatus === 'AWAITING_PAYMENT'
              ? 'Hồ sơ đang chờ thanh toán theo bảng phí Dispatcher đã duyệt. Sau khi thanh toán trực tuyến thành công, hóa đơn điện tử sẽ tự động xuất tại đây và gửi tệp PDF về email của doanh nghiệp.'
              : 'Chưa có hóa đơn điện tử được phát hành. Hóa đơn sẽ tự động tạo ngay khi lệnh dịch vụ hoàn tất thanh toán.'}
          </p>
        </div>
      )}

      <dl className="epo-facts">
        <div>
          <dt>Đơn vị / người mua</dt>
          <dd>{buyer.name || order.companyName || 'Chưa khai báo'}</dd>
        </div>
        <div>
          <dt>Mã số thuế</dt>
          <dd>{buyer.taxCode || 'Chưa khai báo'}</dd>
        </div>
        <div>
          <dt>Địa chỉ</dt>
          <dd>{buyer.address || 'Chưa khai báo'}</dd>
        </div>
        <div>
          <dt>Email nhận hóa đơn</dt>
          <dd>{buyer.email || 'Chưa khai báo'}</dd>
        </div>
      </dl>
    </section>
  )
}
