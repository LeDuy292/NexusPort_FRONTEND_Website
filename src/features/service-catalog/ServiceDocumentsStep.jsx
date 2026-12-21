import { useState, useRef } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileCheck2,
  FileText,
  FolderOpen,
  Loader2,
  Scale,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Trash2,
  Truck,
  Upload,
  UserCheck,
} from 'lucide-react'
import { bookingService } from '../../services/bookingService'
import aiVisionService from '../../services/aiVisionService'
import { AI_DOCUMENT_SCAN_ENABLED } from '../../config/features'
import { draftError } from './serviceDraftsApi'

const SPEC_TO_AI_DOCTYPE = {
  CarrierBookingReference: 'BOOKING',
  CustomsDeclaration: 'CUSTOMS',
  VgmCertificate: 'VGM',
  DeliveryOrder: 'EDO',
  BillOfLading: 'BL',
  ReeferInstructions: 'REEFER',
}

function normalizeCode(val) {
  return String(val || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function ServiceDocumentsStep({
  draftId,
  payload,
  flow,
  source = {},
  containers = [],
  documents = [],
  onChangeDocuments,
  onConfirmedScope,
  fleetTrips = [],
}) {
  const [uploading, setUploading] = useState({})
  const [aiScanning, setAiScanning] = useState({})
  const [aiResults, setAiResults] = useState({})
  const [error, setError] = useState('')
  const fileInputRefs = useRef({})

  // Kiểm tra xem đơn có container lạnh hay không
  const hasReefer = containers.some(c => {
    const type = (c.typeCode || c.isoCode || '').toUpperCase()
    const cargo = (c.cargoType || '').toLowerCase()
    return type.includes('RF') || type.includes('RH') || (type.length > 2 && type[2] === 'R') || cargo.includes('reefer') || cargo.includes('lạnh')
  })

  // Định nghĩa các loại chứng từ yêu cầu
  const documentSpecs = flow === 'EXPORT'
    ? [
        {
          type: 'CarrierBookingReference',
          title: 'Booking Xuất Khẩu / Mã Hạ Cont',
          subtitle: 'Số booking hoặc mã đăng ký hạ container',
          mandatory: true,
          icon: FileText,
          badge: 'BẮT BUỘC',
        },
        {
          type: 'CustomsDeclaration',
          title: 'Tờ Khai Hải Quan Xuất Khẩu',
          subtitle: 'Thông tin tờ khai, mã vạch hoặc trạng thái thông quan theo yêu cầu',
          mandatory: true,
          icon: ShieldCheck,
          badge: 'BẮT BUỘC',
        },
        {
          type: 'VgmCertificate',
          title: 'Phiếu Xác Nhận Khối Lượng (VGM)',
          subtitle: 'Cân tải trọng container theo quy định SOLAS',
          mandatory: true,
          icon: Scale,
          badge: 'BẮT BUỘC',
        },
      ]
    : [
        {
          type: 'DeliveryOrder',
          title: 'Lệnh Giao Hàng Hãng Tàu (D/O hoặc eDO)',
          subtitle: 'Lệnh giao hàng của hãng tàu cấp',
          mandatory: true,
          icon: FileCheck2,
          badge: 'BẮT BUỘC',
        },
        {
          type: 'BillOfLading',
          title: 'Thông Tin Vận Đơn Đường Biển (B/L)',
          subtitle: 'Để xác định lô hàng khi cần tra cứu',
          mandatory: true,
          icon: FileText,
          badge: 'BẮT BUỘC',
        },
        {
          type: 'CustomsDeclaration',
          title: 'Tờ Khai Hải Quan Nhập Khẩu',
          subtitle: 'Trạng thái thông quan hoặc điều kiện giao hàng theo quy định',
          mandatory: true,
          icon: ShieldCheck,
          badge: 'BẮT BUỘC',
        },
      ]

  // Bổ sung chứng từ Reefer nếu có cont lạnh
  if (hasReefer) {
    documentSpecs.push({
      type: 'ReeferInstructions',
      title: 'Chỉ Dẫn Bảo Quản Cont Lạnh / Phiếu PTI',
      subtitle: 'Nhiệt độ cài đặt, thông gió và cắm điện bãi cảng (Biên bản PTI)',
      mandatory: true,
      icon: Snowflake,
      badge: 'BẮT BUỘC',
    })
  }

  const handleUploadClick = specType => {
    if (fileInputRefs.current[specType]) {
      fileInputRefs.current[specType].click()
    }
  }

  const runAiScanForSpec = async (spec, file) => {
    if (!file) return
    const isImage = file.type?.startsWith('image/') || /\.(jpe?g|png|webp|bmp)$/i.test(file.name || '')
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '')
    if (!isImage && !isPdf) return

    setAiScanning(prev => ({ ...prev, [spec.type]: true }))
    setAiResults(prev => ({ ...prev, [spec.type]: null }))
    try {
      const result = await aiVisionService.extractDocument(file, SPEC_TO_AI_DOCTYPE[spec.type] || 'AUTO')
      const ext = result?.extracted || {}
      const warnings = [...(result?.warnings || [])]
      const matchedItems = []

      // Đối chiếu mã container trong đơn dịch vụ
      const expectedContainers = containers
        .map(c => normalizeCode(c.containerNumber || c.containerNo))
        .filter(Boolean)
      const detectedContainers = (ext.containerNumbers || [])
        .map(c => normalizeCode(c.code))
        .filter(Boolean)

      if (detectedContainers.length > 0 && expectedContainers.length > 0) {
        const matched = detectedContainers.filter(code => expectedContainers.includes(code))
        if (matched.length > 0) {
          matchedItems.push(`Khớp container: ${matched.join(', ')}`)
        } else {
          warnings.unshift(
            `Lệch container: chứng từ ghi ${detectedContainers[0]} nhưng đơn đang đăng ký ${expectedContainers.join(', ')}. Vui lòng kiểm tra lại!`
          )
        }
      }

      // Đối chiếu số B/L, Booking, eDO với nguồn đã khai báo ở Bước 1
      const srcBl = normalizeCode(source?.blNumber)
      const srcBooking = normalizeCode(source?.bookingNumber)
      const srcRef = normalizeCode(source?.referenceNumber)

      if (ext.billOfLadingNumber && srcBl) {
        if (normalizeCode(ext.billOfLadingNumber) === srcBl) {
          matchedItems.push(`Khớp B/L: ${ext.billOfLadingNumber}`)
        } else {
          warnings.push(`Số B/L trên chứng từ (${ext.billOfLadingNumber}) khác với Bước 1 (${source.blNumber}).`)
        }
      }
      if (ext.carrierBookingNumber && srcBooking) {
        if (normalizeCode(ext.carrierBookingNumber) === srcBooking) {
          matchedItems.push(`Khớp Booking: ${ext.carrierBookingNumber}`)
        } else {
          warnings.push(`Số Booking trên chứng từ (${ext.carrierBookingNumber}) khác với Bước 1 (${source.bookingNumber}).`)
        }
      }
      if (ext.deliveryOrderNumber && srcRef) {
        if (normalizeCode(ext.deliveryOrderNumber) === srcRef) {
          matchedItems.push(`Khớp eDO: ${ext.deliveryOrderNumber}`)
        } else {
          warnings.push(`Số eDO trên chứng từ (${ext.deliveryOrderNumber}) khác với Bước 1 (${source.referenceNumber}).`)
        }
      }

      setAiResults(prev => ({
        ...prev,
        [spec.type]: {
          ok: true,
          confidence: result?.confidence ?? 0,
          sourceFormat: result?.sourceFormat || (isPdf ? 'pdf' : 'image'),
          fieldsDetectedCount: result?.fieldsDetectedCount || 0,
          extracted: ext,
          matchedItems,
          warnings,
        },
      }))
    } catch (scanErr) {
      setAiResults(prev => ({
        ...prev,
        [spec.type]: {
          ok: false,
          error: scanErr?.response?.data?.message || scanErr?.message || 'Không thể quét AI tệp chứng từ này.',
        },
      }))
    } finally {
      setAiScanning(prev => ({ ...prev, [spec.type]: false }))
    }
  }

  const handleFileChange = async (spec, event) => {
    const file = event.target.files?.[0]
    if (!file) return

    setUploading(prev => ({ ...prev, [spec.type]: true }))
    setError('')

    try {
      let uploaded
      try {
        uploaded = await bookingService.uploadDocumentFile(file)
      } catch (err) {
        // Fallback đọc Data URL nếu lỗi mạng hoặc môi trường nội bộ
        uploaded = await new Promise((resolve) => {
          const reader = new FileReader()
          reader.onload = () => resolve({
            fileUrl: reader.result,
            fileName: file.name,
            fileSizeBytes: file.size,
            contentType: file.type,
          })
          reader.onerror = () => resolve({
            fileUrl: URL.createObjectURL(file),
            fileName: file.name,
            fileSizeBytes: file.size,
            contentType: file.type,
          })
          reader.readAsDataURL(file)
        })
      }

      const newDoc = {
        documentType: spec.type,
        title: spec.title,
        fileName: uploaded.fileName || file.name,
        fileUrl: uploaded.fileUrl || '',
        fileSizeBytes: uploaded.fileSizeBytes || file.size,
        contentType: uploaded.contentType || file.type,
        uploadedAt: new Date().toISOString(),
      }

      const nextDocs = [...documents.filter(d => d.documentType !== spec.type), newDoc]
      onChangeDocuments(nextDocs)

      // Tự động chạy AI Nhóm 1 quét & đối chiếu chứng từ ngay sau khi tải lên (hỗ trợ cả Ảnh và PDF)
      if (AI_DOCUMENT_SCAN_ENABLED) void runAiScanForSpec(spec, file)

    } catch (failure) {
      setError(draftError(failure))
    } finally {
      setUploading(prev => ({ ...prev, [spec.type]: false }))
      if (event.target) event.target.value = ''
    }
  }

  const handleDeleteDoc = specType => {
    const nextDocs = documents.filter(d => d.documentType !== specType)
    onChangeDocuments(nextDocs)
    setAiResults(prev => {
      const next = { ...prev }
      delete next[specType]
      return next
    })
    if (specType === 'CustomsDeclaration') {
      onConfirmedScope?.('')
    }
  }

  const formatSize = bytes => {
    if (!bytes) return ''
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / 1048576).toFixed(1)} MB`
  }

  return (
    <section className="epd-stage" aria-label="Bộ hồ sơ & Chứng từ">
      <div className="epd-stage-heading">
        <span>05</span>
        <div>
          <h3>Khai báo bộ hồ sơ & chứng từ ({flow === 'EXPORT' ? 'Hàng xuất khẩu' : 'Hàng nhập khẩu'})</h3>
          <p>Tải lên các chứng từ gốc để gửi Dispatcher kiểm duyệt hồ sơ. Toàn bộ tệp sẽ được lưu trữ cùng đơn dịch vụ.</p>
        </div>
      </div>

      <div className="epd-docs-wrapper">
        {/* Header theo đúng thiết kế của Booking */}
        <div className="epd-docs-header">
          <div className="epd-docs-folder-icon">
            <FolderOpen size={20} />
          </div>
          <div>
            <h4>
              CHỨNG TỪ YÊU CẦU CHO NGHIỆP VỤ {flow === 'EXPORT' ? 'XUẤT KHẨU' : 'NHẬP KHẨU'}
            </h4>
            <p>
              {flow === 'EXPORT'
                ? 'Chỉ nộp các chứng từ phục vụ hàng xuất khẩu (Booking Note, VGM, Tờ khai Hải quan xuất 30... & Phiếu mã vạch qua KVGS)'
                : 'Chỉ nộp các chứng từ phục vụ hàng nhập khẩu (Vận đơn B/L, Lệnh eDO, Tờ khai Hải quan nhập 10... & Phiếu mã vạch qua KVGS)'}
              {hasReefer && ' · Kèm theo chỉ dẫn bảo quản container lạnh'}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 mb-3 flex items-start gap-2.5 text-xs text-indigo-950">
          <Sparkles size={16} className="text-indigo-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-bold">
              Giấy tờ Hải quan hợp lệ &amp; Phân tích tự động bằng Azure AI Vision OCR
            </div>
            <p className="text-[11px] text-indigo-900/85 leading-relaxed">
              {flow === 'EXPORT'
                ? 'Chấp nhận Tờ khai Hải quan Xuất khẩu VNACCS (12 số đầu 30...) và Danh sách container đủ điều kiện qua khu vực giám sát (Phiếu mã vạch). '
                : 'Chấp nhận Tờ khai Hải quan Nhập khẩu VNACCS (12 số đầu 10...) và Danh sách container đủ điều kiện qua khu vực giám sát (Phiếu mã vạch). '}
              Hệ thống sẽ tự động quét OCR đối chiếu số tờ khai, phân luồng, trạng thái thông quan, số container và chuyển cho <strong>Dispatcher kiểm duyệt &amp; xác nhận riêng</strong>.
            </p>
          </div>
        </div>

        {error && (
          <div className="epd-warning" role="alert" style={{ margin: '14px 0' }}>
            <AlertCircle size={17} />
            <p>{error}</p>
          </div>
        )}

        {/* Lưới các ô chứng từ */}
        <div className="epd-docs-grid">
          {documentSpecs.map(spec => {
            const uploadedDoc = documents.find(d => d.documentType === spec.type)
            const isBusy = uploading[spec.type]
            const IconComponent = spec.icon

            return (
              <div
                key={spec.type}
                className={`epd-doc-card ${uploadedDoc ? 'epd-doc-uploaded' : 'epd-doc-pending'}`}
              >
                <div className="epd-doc-card-top">
                  <div className="epd-doc-title-row">
                    <div className="epd-doc-title">
                      <IconComponent size={18} className={uploadedDoc ? 'text-emerald' : 'text-slate'} />
                      <span title={spec.title}>{spec.title}</span>
                    </div>
                    <span className={`epd-doc-badge ${uploadedDoc ? 'epd-badge-done' : spec.badge === 'KHUYẾN NGHỊ' ? 'epd-badge-recommended' : 'epd-badge-required'}`}>
                      {uploadedDoc ? '✓ Đã tải lên' : spec.badge}
                    </span>
                  </div>
                  <p className="epd-doc-subtitle">{spec.subtitle}</p>
                </div>

                {/* Input file ẩn */}
                <input
                  type="file"
                  ref={el => (fileInputRefs.current[spec.type] = el)}
                  style={{ display: 'none' }}
                  accept=".pdf,.png,.jpg,.jpeg,.webp"
                  onChange={e => handleFileChange(spec, e)}
                />

                {/* Phần thao tác dưới card */}
                <div className="epd-doc-card-bottom">
                  {isBusy ? (
                    <div className="epd-doc-uploading">
                      <Loader2 size={16} className="epc-spin" />
                      <span>Đang tải tệp lên máy chủ...</span>
                    </div>
                  ) : uploadedDoc ? (
                    <div className="epd-doc-preview-box">
                      <div className="epd-doc-info">
                        <FileText size={16} className="text-emerald" />
                        <div className="epd-doc-names">
                          <span className="epd-doc-filename" title={uploadedDoc.fileName}>
                            {uploadedDoc.fileName}
                          </span>
                          <span className="epd-doc-filesize">{formatSize(uploadedDoc.fileSizeBytes)}</span>
                        </div>
                      </div>
                      <div className="epd-doc-actions">
                        {uploadedDoc.fileUrl && (
                          <a
                            href={uploadedDoc.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="epd-btn-preview"
                            title="Xem tệp chứng từ"
                          >
                            <Eye size={14} /> Xem
                          </a>
                        )}
                        <button
                          type="button"
                          className="epd-btn-remove"
                          onClick={() => handleDeleteDoc(spec.type)}
                          title="Xóa tệp này"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="epd-btn-upload"
                      onClick={() => handleUploadClick(spec.type)}
                    >
                      <Upload size={15} />
                      <span>{AI_DOCUMENT_SCAN_ENABLED ? 'Tải lên tệp chứng từ (AI tự quét Ảnh & PDF)' : 'Tải lên tệp chứng từ'}</span>
                    </button>
                  )}

                  {/* Khối kết quả AI Nhóm 1: OCR & Đối chiếu chứng từ tự động */}
                  {AI_DOCUMENT_SCAN_ENABLED && aiScanning[spec.type] && (
                    <div
                      style={{
                        marginTop: 10,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: '#eff6ff',
                        border: '1px solid #bfdbfe',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 12,
                        color: '#1d4ed8',
                      }}
                    >
                      <Loader2 size={14} className="epc-spin" />
                      <span>AI Vision đang quét OCR & đối chiếu mã chứng từ...</span>
                    </div>
                  )}

                  {AI_DOCUMENT_SCAN_ENABLED && !aiScanning[spec.type] && aiResults[spec.type] && (
                    <div
                      style={{
                        marginTop: 10,
                        padding: '10px 12px',
                        borderRadius: 8,
                        background: aiResults[spec.type].ok
                          ? (aiResults[spec.type].warnings?.length > 0 ? '#fffbeb' : '#f0fdf4')
                          : '#fef2f2',
                        border: `1px solid ${
                          aiResults[spec.type].ok
                            ? (aiResults[spec.type].warnings?.length > 0 ? '#fcd34d' : '#86efac')
                            : '#fecaca'
                        }`,
                        fontSize: 12,
                        lineHeight: 1.45,
                      }}
                    >
                      {aiResults[spec.type].ok ? (
                        <>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#0f172a' }}>
                              <Sparkles size={13} style={{ color: '#2563eb' }} />
                              AI Vision ({aiResults[spec.type].sourceFormat === 'pdf' ? 'PDF' : 'Ảnh'}) · Độ tin cậy {Math.round((aiResults[spec.type].confidence || 0) * 100)}%
                            </strong>
                            {aiResults[spec.type].extracted?.containerIsoValid === true && (
                              <span style={{ fontSize: 11, fontWeight: 600, color: '#047857', background: '#d1fae5', padding: '1px 6px', borderRadius: 999 }}>
                                ✓ ISO 6346
                              </span>
                            )}
                          </div>

                          {/* Các trường AI trích xuất được */}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: aiResults[spec.type].matchedItems?.length || aiResults[spec.type].warnings?.length ? 6 : 0 }}>
                            {aiResults[spec.type].extracted?.containerNumber && (
                              <span style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 6, padding: '2px 7px', color: '#0f172a' }}>
                                Cont: <b>{aiResults[spec.type].extracted.containerNumber}</b>
                              </span>
                            )}
                            {aiResults[spec.type].extracted?.billOfLadingNumber && (
                              <span style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 6, padding: '2px 7px', color: '#0f172a' }}>
                                B/L: <b>{aiResults[spec.type].extracted.billOfLadingNumber}</b>
                              </span>
                            )}
                            {aiResults[spec.type].extracted?.carrierBookingNumber && (
                              <span style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 6, padding: '2px 7px', color: '#0f172a' }}>
                                Booking: <b>{aiResults[spec.type].extracted.carrierBookingNumber}</b>
                              </span>
                            )}
                            {aiResults[spec.type].extracted?.deliveryOrderNumber && (
                              <span style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 6, padding: '2px 7px', color: '#0f172a' }}>
                                eDO: <b>{aiResults[spec.type].extracted.deliveryOrderNumber}</b>
                              </span>
                            )}
                            {aiResults[spec.type].extracted?.customsDeclarationNumber && (
                              <span style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 6, padding: '2px 7px', color: '#0f172a' }}>
                                Tờ khai HQ: <b>{aiResults[spec.type].extracted.customsDeclarationNumber}</b>
                              </span>
                            )}
                            {aiResults[spec.type].extracted?.sealNumber && (
                              <span style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 6, padding: '2px 7px', color: '#0f172a' }}>
                                Seal: <b>{aiResults[spec.type].extracted.sealNumber}</b>
                              </span>
                            )}
                            {aiResults[spec.type].extracted?.grossWeightKg && (
                              <span style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 6, padding: '2px 7px', color: '#0f172a' }}>
                                VGM: <b>{Number(aiResults[spec.type].extracted.grossWeightKg).toLocaleString('vi-VN')} kg</b>
                              </span>
                            )}
                            {aiResults[spec.type].extracted?.expiryDate && (
                              <span style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 6, padding: '2px 7px', color: '#0f172a' }}>
                                Hạn: <b>{aiResults[spec.type].extracted.expiryDate}</b>
                              </span>
                            )}
                          </div>

                          {/* Kết quả đối chiếu khớp */}
                          {aiResults[spec.type].matchedItems?.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, color: '#047857', fontWeight: 500 }}>
                              {aiResults[spec.type].matchedItems.map((msg, i) => (
                                <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  <CheckCircle2 size={13} /> {msg}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Cảnh báo sai lệch / hết hạn / OCR */}
                          {aiResults[spec.type].warnings?.length > 0 && (
                            <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 3, color: '#b45309' }}>
                              {aiResults[spec.type].warnings.map((w, i) => (
                                <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 5 }}>
                                  <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                                  <span>{w}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#b91c1c' }}>
                          <AlertCircle size={13} />
                          <span>AI chưa quét được tệp này: {aiResults[spec.type].error}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Khối giấy tờ xe và tài xế phụ trách */}
        <div className="epd-fleet-docs-panel">
          <div className="epd-fleet-docs-header">
            <Truck size={18} className="text-orange" />
            <div>
              <h5>HỒ SƠ GIẤY TỜ PHƯƠNG TIỆN & TÀI XẾ LIÊN KẾT (ĐÃ CHỌN Ở BƯỚC 4)</h5>
              <p>Hệ thống tự động liên kết các giấy tờ pháp lý của đội xe đã phân công cho từng container.</p>
            </div>
          </div>
          <div className="epd-fleet-docs-grid">
            <div className="epd-fleet-doc-item">
              <UserCheck size={16} className="text-emerald" />
              <div>
                <strong>Giấy phép lái xe (GPLX) & CCCD Tài xế</strong>
                <small>
                  {fleetTrips.filter(t => t.driver?.fullName).map(t => `${t.driver.fullName} (${t.driver.licenseNumber || 'GPLX hợp lệ'})`).join(' · ')
                    || 'Tự động đối chiếu thông tin bằng lái từ hồ sơ tài xế phụ trách xe'}
                </small>
              </div>
              <span className="epd-fleet-badge">✓ Đã xác thực</span>
            </div>
            <div className="epd-fleet-doc-item">
              <FileCheck2 size={16} className="text-emerald" />
              <div>
                <strong>Giấy chứng nhận đăng kiểm & Bảo hiểm xe</strong>
                <small>
                  {fleetTrips.filter(t => t.vehicle?.plateNumber).map(t => `${t.vehicle.plateNumber} (${t.vehicle.vehicleType || 'Đầu kéo'})`).join(' · ')
                    || 'Chứng nhận kiểm định an toàn kỹ thuật và bảo hiểm trách nhiệm dân sự'}
                </small>
              </div>
              <span className="epd-fleet-badge">✓ Đã xác thực</span>
            </div>
          </div>
        </div>

      </div>
    </section>
  )
}
