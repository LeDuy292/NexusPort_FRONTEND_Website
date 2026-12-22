import React, { useEffect, useState } from 'react'
import YardZoneBlockSelectorModal from './YardZoneBlockSelectorModal'
import YardSlotReservationModal from './YardSlotReservationModal'
import ElectronicEirReceiptModal from './ElectronicEirReceiptModal'
import { yardReservationStore } from '../../services/yardReservationStore'
import apiClient from '../../services/apiClient'

export default function ContainerYardDetailModal({
  isOpen,
  onClose,
  containerData,
  onOpenHistory,
  onChangeYardSlot,
}) {
  const [activeTab, setActiveTab] = useState('overview') // 'overview' | 'booking' | 'documents' | 'inspection' | 'history'
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [activeDocType, setActiveDocType] = useState('eir')
  const [zoomLevel, setZoomLevel] = useState(1)
  const [showZoneSelectorModal, setShowZoneSelectorModal] = useState(false)
  const [selectedBlockForReservation, setSelectedBlockForReservation] = useState(null)
  const [showYardReservationModal, setShowYardReservationModal] = useState(false)
  const [liveSlotOverride, setLiveSlotOverride] = useState(null)
  const [docBundle, setDocBundle] = useState(null)
  const [docsLoading, setDocsLoading] = useState(false)
  const [showEirPrintModal, setShowEirPrintModal] = useState(false)

  const rawContForFetch =
    containerData?.containerNumber ||
    containerData?.reservedContainerNumber ||
    containerData?.containerId ||
    containerData?.containerNo ||
    containerData?.bookingDetails?.containerNumber ||
    ''

  useEffect(() => {
    if (!isOpen || !rawContForFetch) {
      setDocBundle(null)
      return
    }
    const cleanNo = String(rawContForFetch).trim().toUpperCase()
    if (!cleanNo || ['CONT', 'CONT-40', 'CONT-20', 'CONT ĐÃ GIỮ'].includes(cleanNo)) {
      setDocBundle(null)
      return
    }
    let cancelled = false
    setDocsLoading(true)
    apiClient
      .get(`/yard/containers/${encodeURIComponent(cleanNo)}/documents`)
      .then((res) => {
        if (!cancelled) {
          setDocBundle(res?.data?.data || res?.data || null)
        }
      })
      .catch(() => {
        if (!cancelled) setDocBundle(null)
      })
      .finally(() => {
        if (!cancelled) setDocsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isOpen, rawContForFetch])

  if (!isOpen || !containerData) return null

  const isReserved = containerData.status === 'reserved'
  const isInYard = containerData.status === 'in_yard' || containerData.status === 'IN_YARD'

  // Quy cách container: tính ngay từ đầu để tránh lỗi Cannot access 'size' before initialization
  const size = Number(containerData.containerLengthFt) || Number(containerData.size) || (String(containerData.containerType || '').includes('20') ? 20 : 40)
  const is40 = size === 40

  // Trích xuất mã container thật (loại trừ các chuỗi tạm CONT, CONT-40, CONT-20)
  const resolveContNo = () => {
    const raw = containerData.containerNumber ||
      containerData.reservedContainerNumber ||
      containerData.containerId ||
      containerData.containerNo;

    if (raw && !['CONT', 'CONT-40', 'CONT-20', 'CONT ĐÃ GIỮ'].includes(String(raw).trim().toUpperCase())) {
      return String(raw).trim().toUpperCase();
    }
    if (containerData.bookingDetails?.containerNumber && !['CONT', 'CONT-40', 'CONT-20'].includes(String(containerData.bookingDetails.containerNumber).trim().toUpperCase())) {
      return String(containerData.bookingDetails.containerNumber).trim().toUpperCase();
    }
    const slotStr = containerData.slotCode || `${containerData.block || ''}.${containerData.bay || ''}.${containerData.row || ''}`;
    const bayNum = Number(containerData.bay) || 2;
    const rowNum = Number(containerData.row) || 1;

    if (slotStr.includes('D01') && (slotStr.includes('.22.') || slotStr.includes('-22-') || bayNum === 22)) {
      return 'NXPU9113795';
    }
    if (slotStr.includes('R') && (slotStr.includes('.01.') || slotStr.includes('-01-') || bayNum === 1)) {
      return 'NXPU9113796';
    }
    if (bayNum === 1) return 'NXPU9113780';
    if (bayNum === 2) return 'NXPU9113795';
    if (bayNum === 6) return 'NXPU9465749';
    if (bayNum === 10) return 'NXPU9465750';
    if (bayNum === 14) return 'NXPU9465751';

    const prefix = size === 20 ? 'TCLU' : 'EMCU';
    return `${prefix}${8300000 + bayNum * 100 + rowNum}`;
  };

  const containerNo = resolveContNo();

  const isDischarge = Boolean(
    containerData.vesselName ||
    containerData.blNumber ||
    containerNo.startsWith('NXP') ||
    containerData.operationType?.includes('Dỡ') ||
    (containerData.block === 'D01' && (containerData.bay === '22' || containerData.bay === 22)) ||
    (containerData.blockCode === 'D01' && (containerData.bay === '22' || containerData.bay === 22))
  );

  const statusLabel = isInYard
    ? 'ĐÃ DỠ TÀU & LƯU BÃI'
    : isReserved
    ? 'ĐÃ GIỮ CHỖ TRƯỚC'
    : isDischarge
    ? 'ĐÃ DỠ TÀU & LƯU BÃI'
    : 'ĐANG LƯU BÃI';

  const gateStatusLabel = isReserved
    ? 'Chờ Check-in Cổng'
    : isDischarge
    ? 'Dỡ tàu về bãi (Hoàn tất)'
    : 'Đã Gate-In & Hạ bãi';

  const booking = containerData.bookingDetails || {}

  const vehiclePlate = containerData.vehiclePlate || booking.licensePlate || (isDischarge ? 'ITV-08 (Nội bộ cảng)' : '43C-091.22')
  const driverName = containerData.driverName || booking.driverName || (isDischarge ? 'Nguyễn Văn Tuấn (Đội xe Cảng Tiên Sa)' : 'Nguyễn Văn Long')
  const company = containerData.company || booking.company || (isDischarge ? 'Công Ty Cổ Phần Cảng Đà Nẵng (Xí nghiệp Cảng Tiên Sa)' : 'Doanh Nghiệp Vận Tải Cảng Tiên Sa')
  const bookingCode = containerData.bookingCode || booking.id || (containerData.blNumber ? `BL-${containerData.blNumber}` : (isDischarge ? 'BL-DAT09' : `BK-2026-${containerNo.slice(-4)}`))

  // Hãng tàu theo tiền tố ISO cont
  const contPrefix = containerNo.slice(0, 4).toUpperCase()
  let shippingLine = 'EVERGREEN MARINE CORP. (EMC)'
  if (contPrefix.startsWith('NXP')) {
    shippingLine = 'EVERGREEN / NEXUS ALLIANCE (EMC - NXP)'
  } else if (contPrefix.startsWith('ONE') || contPrefix.startsWith('NYK')) {
    shippingLine = 'OCEAN NETWORK EXPRESS (ONE VIETNAM)'
  } else if (contPrefix.startsWith('MSK') || contPrefix.startsWith('MAE')) {
    shippingLine = 'MAERSK LINE VIETNAM'
  } else if (contPrefix.startsWith('COS') || contPrefix.startsWith('CCL')) {
    shippingLine = 'COSCO SHIPPING LINES'
  } else if (contPrefix.startsWith('TCL')) {
    shippingLine = 'TÂN CẢNG SHIPPING (NEWPORT LINE)'
  } else if (contPrefix.startsWith('SITC')) {
    shippingLine = 'SITC CONTAINER LINES'
  }

  const tareWeight = is40 ? '3,820 kg' : '2,250 kg'
  const payloadWeight = is40 ? '24,630 kg' : '18,850 kg'
  const totalVGM = is40 ? '28,450 kg' : '21,100 kg'
  const maxGross = is40 ? '30,480 kg' : '24,000 kg'

  const weightNum = parseFloat(String(totalVGM).replace(/[^0-9.]/g, '')) || 25000
  const weightClass = weightNum > 20000 ? 'HEAVY (>20T)' : weightNum >= 12000 ? 'MEDIUM (12-20T)' : 'LIGHT (<12T)'
  const weightBadgeColor = weightNum > 20000 ? 'bg-red-100 text-red-800 border-red-200' : weightNum >= 12000 ? 'bg-amber-100 text-amber-800 border-amber-200' : 'bg-emerald-100 text-emerald-800 border-emerald-200'

  const blockCode = liveSlotOverride?.blockCode || liveSlotOverride?.block || containerData.block || containerData.blockCode || 'A01'
  const bay = String(liveSlotOverride?.bay || containerData.bay || 2).padStart(2, '0')
  const row = String(liveSlotOverride?.row || containerData.row || 6).padStart(2, '0')
  const tier = liveSlotOverride?.tier || containerData.tier || 1
  const slotCode = liveSlotOverride?.posCode || containerData.slotCode || `${blockCode}.${bay}.${row}.${tier}`

  const coveredBays = is40 
    ? (liveSlotOverride?.coveredBays?.length ? liveSlotOverride.coveredBays : containerData.coveredBays?.length ? containerData.coveredBays : [String(Number(bay) - 1).padStart(2, '0'), String(Number(bay) + 1).padStart(2, '0')])
    : [bay]

  const handleOpenChangeSlot = () => {
    if (onChangeYardSlot) {
      onChangeYardSlot({
        ...containerData,
        containerNo,
        containerId: containerNo,
        size,
        blockCode,
        bay,
        row,
        tier,
      })
    } else {
      setShowZoneSelectorModal(true)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-2 sm:p-4 bg-carbon/85 backdrop-blur-md animate-in zoom-in-95 duration-150 font-sans"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`bg-white shadow-2xl border border-slate-200 flex flex-col overflow-hidden transition-all duration-200 ${
          isFullscreen
            ? 'w-full h-full max-w-none max-h-none rounded-none'
            : 'w-full max-w-5xl max-h-[92vh] rounded-2xl'
        }`}
      >
        {/* Header Modal */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200/80 flex justify-between items-center gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                isReserved
                  ? 'bg-amber-50 text-amber-600 border-amber-200/80'
                  : 'bg-emerald-50 text-emerald-600 border-emerald-200/80'
              }`}
            >
              <span className="material-symbols-outlined text-[22px]">
                {isReserved ? 'bookmark' : 'inventory_2'}
              </span>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-heading text-xl sm:text-2xl font-black text-slate-900 font-mono tracking-tight leading-none">
                  {containerNo}
                </h3>
                <span
                  className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full border ${
                    isReserved
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${isReserved ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                  {statusLabel}
                </span>
                <span className="text-[11px] font-bold font-mono text-orange-700 bg-orange-50 border border-orange-200/80 px-2 py-0.5 rounded-md">
                  {size}FT {is40 ? 'HC' : 'GP'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-mono font-semibold text-slate-700">Slot {slotCode}</span>
                <span className="text-slate-300">•</span>
                <span className="truncate">{shippingLine.split('(')[0].trim()}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsFullscreen(!isFullscreen)}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center transition cursor-pointer"
              title={isFullscreen ? 'Thu nhỏ cửa sổ' : 'Phóng to toàn màn hình'}
            >
              <span className="material-symbols-outlined text-[18px]">
                {isFullscreen ? 'fullscreen_exit' : 'fullscreen'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 flex items-center justify-center transition cursor-pointer"
              title="Đóng chi tiết"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
        </div>

        {/* Tab Navigation Controls (không có thanh cuộn dọc lỗi) */}
        <div className="px-5 sm:px-6 py-2.5 border-b border-slate-200/80 bg-slate-50/70 flex flex-wrap items-center gap-2 text-xs font-semibold select-none shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`px-3.5 py-1.5 rounded-lg transition inline-flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'overview'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">grid_view</span>
            <span>Tổng quan &amp; Vị trí Bãi</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('documents')}
            className={`px-3.5 py-1.5 rounded-lg transition inline-flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'documents'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">folder_shared</span>
            <span>Hồ sơ Giấy tờ &amp; Bản Scan</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono font-bold ${
              activeTab === 'documents' ? 'bg-emerald-500/25 text-emerald-200' : 'bg-emerald-50 text-emerald-700'
            }`}>{docBundle ? `${docBundle.availableCount}/${docBundle.totalCount}` : (docsLoading ? '...' : '—/5')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('inspection')}
            className={`px-3.5 py-1.5 rounded-lg transition inline-flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'inspection'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">photo_camera</span>
            <span>Ảnh Chụp Thực Tế &amp; OCR</span>
          </button>
        </div>

        {/* Modal Main Content Area */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 bg-slate-50/40">
          
          {/* TAB 1: TỔNG QUAN CONTAINER & VỊ TRÍ BÃI */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Cột trái (7 cols): Tọa độ bãi + Thông số kỹ thuật SOLAS VGM */}
              <div className="lg:col-span-7 space-y-4">
                {/* Card 1: Tọa độ vị trí tại bãi */}
                <div className="p-4 rounded-2xl bg-gradient-to-br from-orange-50/80 via-amber-50/40 to-white border border-orange-200/80 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-orange-700 flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[16px]">location_on</span>
                      Tọa độ vị trí tại Cảng Tiên Sa
                    </span>
                    <button
                      type="button"
                      onClick={handleOpenChangeSlot}
                      className="px-3 py-1.5 bg-[#ff682c] hover:bg-[#e5531a] text-white rounded-lg text-xs font-bold transition inline-flex items-center gap-1 shadow-xs cursor-pointer active:scale-95"
                      title="Đổi vị trí xếp bãi cho container này"
                    >
                      <span className="material-symbols-outlined text-[15px]">swap_horiz</span>
                      <span>Đổi bãi</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2.5 text-center">
                    <div className="bg-white py-2.5 px-2 rounded-xl border border-orange-100 shadow-2xs">
                      <span className="text-[10px] uppercase font-semibold text-slate-400 block">Block</span>
                      <strong className="text-base font-black text-[#ff682c] font-mono mt-0.5 block">{blockCode}</strong>
                    </div>
                    <div className="bg-white py-2.5 px-2 rounded-xl border border-orange-100 shadow-2xs">
                      <span className="text-[10px] uppercase font-semibold text-slate-400 block">Bay</span>
                      <strong className="text-base font-black text-slate-900 font-mono mt-0.5 block">Bay {bay}</strong>
                    </div>
                    <div className="bg-white py-2.5 px-2 rounded-xl border border-orange-100 shadow-2xs">
                      <span className="text-[10px] uppercase font-semibold text-slate-400 block">Hàng (Row)</span>
                      <strong className="text-base font-black text-slate-900 font-mono mt-0.5 block">Row {row}</strong>
                    </div>
                    <div className="bg-white py-2.5 px-2 rounded-xl border border-orange-100 shadow-2xs">
                      <span className="text-[10px] uppercase font-semibold text-slate-400 block">Tầng (Tier)</span>
                      <strong className="text-base font-black text-slate-900 font-mono mt-0.5 block">T{tier}</strong>
                    </div>
                  </div>

                  <div className="px-3 py-2 rounded-xl bg-white/90 border border-orange-200/70 text-[11px] text-slate-700 flex items-center gap-2">
                    <span className="material-symbols-outlined text-[#ff682c] text-[16px] shrink-0">
                      {is40 ? 'view_column' : 'square'}
                    </span>
                    {is40 ? (
                      <span>
                        Container 40ft High Cube (12m), chiếm 2 ô 20ft liền kề:{' '}
                        <strong className="font-mono text-orange-700">Bay {coveredBays[0]} + Bay {coveredBays[1]}</strong>.
                      </span>
                    ) : (
                      <span>Container 20ft tiêu chuẩn, chiếm 1 ô bãi đơn lẻ tại <strong className="font-mono text-orange-700">Bay {bay}</strong>.</span>
                    )}
                  </div>
                </div>

                {/* Card 2: Thông số kỹ thuật & Tải trọng (SOLAS VGM) */}
                <div className="border border-slate-200/90 rounded-2xl p-4 bg-white space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[16px] text-slate-400">scale</span>
                      Thông số kỹ thuật &amp; Tải trọng (SOLAS VGM)
                    </h4>
                    <span className={`text-[10px] font-bold font-mono px-2 py-0.5 rounded-md border ${weightBadgeColor}`}>
                      {weightClass}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                      <span className="text-[10px] text-slate-500 block font-medium">Quy cách vỏ</span>
                      <strong className="text-slate-900 font-mono font-bold mt-0.5 block">{size}FT {is40 ? 'HC (High Cube)' : 'GP (Tiêu chuẩn)'}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                      <span className="text-[10px] text-slate-500 block font-medium">Tự trọng (Tare)</span>
                      <strong className="text-slate-900 font-mono font-bold mt-0.5 block">{tareWeight}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                      <span className="text-[10px] text-slate-500 block font-medium">Trọng lượng hàng</span>
                      <strong className="text-slate-900 font-mono font-bold mt-0.5 block">{payloadWeight}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200/70">
                      <span className="text-[10px] text-emerald-700 block font-medium">Tổng trọng VGM</span>
                      <strong className="text-emerald-800 font-mono font-black mt-0.5 block">{totalVGM}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                      <span className="text-[10px] text-slate-500 block font-medium">Tải trọng Max Gross</span>
                      <strong className="text-slate-900 font-mono font-bold mt-0.5 block">{maxGross}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-orange-50/50 border border-orange-200/70">
                      <span className="text-[10px] text-orange-700 block font-medium">Số Chì (Seal)</span>
                      <strong className="text-orange-700 font-mono font-bold mt-0.5 block truncate" title={containerData.sealNumber || ''}>
                        {containerData.sealNumber || (contPrefix.startsWith('NXP') ? 'EMC-98231-SEAL' : `${contPrefix}-77218-SEAL`)}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Cột phải (5 cols): Điều độ Cổng & Phương tiện + Quy hoạch chất xếp bãi */}
              <div className="lg:col-span-5 space-y-4">
                {/* Card 3: Điều độ Gate & Phương tiện tiếp nhận */}
                <div className="border border-slate-200/90 rounded-2xl p-4 bg-white space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[16px] text-slate-400">local_shipping</span>
                      Điều độ Cổng &amp; Phương tiện
                    </span>
                    <span className={`px-2 py-0.5 rounded-md font-semibold text-[10px] border ${
                      isReserved
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    }`}>
                      {gateStatusLabel}
                    </span>
                  </div>

                  <dl className="divide-y divide-slate-100 text-xs">
                    <div className="py-2 flex items-start justify-between gap-3">
                      <dt className="text-slate-500 shrink-0">{containerData.blNumber || isDischarge ? 'Mã Vận Đơn (B/L)' : 'Mã Booking'}</dt>
                      <dd className="font-mono font-bold text-slate-900 text-right">{containerData.blNumber || bookingCode}</dd>
                    </div>
                    {(containerData.vesselName || isDischarge) && (
                      <div className="py-2 flex items-start justify-between gap-3">
                        <dt className="text-slate-500 shrink-0">Tàu / Chuyến</dt>
                        <dd className="font-semibold text-slate-900 text-right">{containerData.vesselName || 'EVER GLORY'} ({containerData.voyageNumber || 'EG-2605W'})</dd>
                      </div>
                    )}
                    <div className="py-2 flex items-start justify-between gap-3">
                      <dt className="text-slate-500 shrink-0">Hãng tàu</dt>
                      <dd className="font-semibold text-slate-900 text-right leading-snug">{shippingLine}</dd>
                    </div>
                    <div className="py-2 flex items-start justify-between gap-3">
                      <dt className="text-slate-500 shrink-0">Đơn vị vận tải</dt>
                      <dd className="font-semibold text-slate-900 text-right leading-snug">{company}</dd>
                    </div>
                    <div className="py-2 flex items-start justify-between gap-3">
                      <dt className="text-slate-500 shrink-0">Xe / Tài xế</dt>
                      <dd className="font-medium text-slate-800 text-right leading-snug">
                        <span className="font-mono font-bold text-slate-900">{vehiclePlate}</span>
                        <span className="text-slate-400"> · </span>
                        <span>{driverName}</span>
                      </dd>
                    </div>
                    {(containerData.equipmentCode || isDischarge) && (
                      <div className="py-2 flex items-start justify-between gap-3">
                        <dt className="text-slate-500 shrink-0">Cẩu bãi RTG</dt>
                        <dd className="font-mono font-semibold text-slate-900 text-right">{containerData.equipmentCode || 'RTG-02'} ({containerData.operatorName || 'Võ Hoàng Nam'})</dd>
                      </div>
                    )}
                  </dl>
                </div>

                {/* Card 4: Quy hoạch chất xếp bãi (TOS) — đặt bên phải giúp 2 cột cân đối, không bị thừa khoảng trắng */}
                <div className="border border-slate-200/90 rounded-2xl p-4 bg-white space-y-2.5 shadow-2xs">
                  <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] text-[#ff682c]">rule</span>
                    Quy hoạch chất xếp bãi (TOS)
                  </h4>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                      <span className="text-[10px] text-slate-500 block font-medium">Phân loại hàng</span>
                      <strong className="text-slate-900 font-semibold mt-0.5 block">{containerData.cargoType || 'FCL (Nguyên cont)'}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                      <span className="text-[10px] text-slate-500 block font-medium">Nguyên tắc tầng</span>
                      <strong className="text-slate-900 font-semibold mt-0.5 block">{tier <= 2 ? 'Nặng dưới (T1–T2)' : 'Nhẹ trên (T3+)'}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                      <span className="text-[10px] text-slate-500 block font-medium">Gom nhóm</span>
                      <strong className="text-slate-900 font-semibold mt-0.5 block truncate">{containerData.blNumber ? `Lô B/L: ${containerData.blNumber}` : isDischarge ? 'Theo Vận đơn' : 'Theo Hãng tàu'}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                      <span className="text-[10px] text-slate-500 block font-medium">Phân khu Bay</span>
                      <strong className="text-slate-900 font-semibold mt-0.5 block">{size === 40 ? 'Bay chẵn (40ft/45ft)' : 'Bay lẻ (20ft)'}</strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: HỒ SƠ GIẤY TỜ & BẢN SCAN THỰC TẾ MAPPING TỪ DB */}
          {activeTab === 'documents' && (() => {
            const fmtDt = (v) => (v ? new Date(v).toLocaleString('vi-VN') : 'Chưa ghi nhận')
            const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('vi-VN') : '—')
            const fmtKg = (v) => (v != null && Number(v) > 0 ? `${Number(v).toLocaleString('vi-VN')} kg` : 'Chưa có dữ liệu')

            const realCont = docBundle?.container || {}
            const realEir = docBundle?.eir || {}
            const realCustoms = docBundle?.customs || {}
            const realVgm = docBundle?.vgm || {}
            const realVehicle = docBundle?.vehicle || {}
            const realDriver = docBundle?.driver || {}
            const uploadedFiles = Array.isArray(docBundle?.uploadedFiles) ? docBundle.uploadedFiles : []

            const docTabs = [
              { id: 'eir', label: '1. Lệnh Hạ Bãi / EIR', icon: 'receipt_long', ok: Boolean(realEir.available) },
              { id: 'customs', label: '2. Tờ Khai Hải Quan', icon: 'verified', ok: Boolean(realCustoms.available) },
              { id: 'vgm', label: '3. Phiếu Cân VGM SOLAS', icon: 'scale', ok: Boolean(realVgm.available) },
              { id: 'inspection', label: '4. Sổ Đăng Kiểm Xe', icon: 'local_shipping', ok: Boolean(realVehicle.available) },
              { id: 'driver', label: '5. GPLX Hạng FC', icon: 'badge', ok: Boolean(realDriver.available) },
            ]

            const activeMeta = docTabs.find((d) => d.id === activeDocType) || docTabs[0]
            const docRefMap = {
              eir: realEir.referenceNo || 'CHƯA PHÁT HÀNH',
              customs: realCustoms.declarationNo || realCustoms.doNumber || realCustoms.blNumber || 'CHƯA KHAI BÁO',
              vgm: realVgm.available ? `VGM-${containerNo}` : 'CHƯA CÂN',
              inspection: realVehicle.plateNumber || 'CHƯA GÁN XE',
              driver: realDriver.licenseNumber || 'CHƯA CÓ GPLX',
            }
            const docDateMap = {
              eir: fmtDate(realEir.issuedAt),
              customs: fmtDate(realCustoms.doValidUntil || realCont.arrivedAt),
              vgm: fmtDate(realVgm.verifiedAt),
              inspection: fmtDate(realVehicle.appointmentStart),
              driver: fmtDate(realVehicle.appointmentStart || realEir.issuedAt),
            }

            const rowsByTab = {
              eir: [
                ['Số Phiếu e-EIR:', realEir.referenceNo || 'Chưa phát hành e-EIR', true],
                ['Số Hiệu Container:', `${containerNo} (${realCont.typeCode || `${size}FT`})`, true],
                ['Hướng / Hoạt Động:', realEir.activity ? (String(realEir.activity).toLowerCase().includes('out') ? 'Cổng ra (Gate-Out)' : 'Cổng vào (Gate-In)') : 'Chưa ghi nhận'],
                ['Vị Trí Xếp Bãi:', `${realEir.yardSlot || slotCode} (Block ${blockCode} · Bay ${bay} · Row ${row} · Tier ${tier})`],
                ['Số Chì (Seal):', realEir.sealNumber || realCont.sealNo || 'Chưa cập nhật'],
                ['Xe & Tài Xế:', `${realEir.truckPlate || realVehicle.plateNumber || 'Chưa gán xe'} · ${realEir.driverName || realDriver.fullName || 'Chưa gán tài xế'}`],
                ['Tình Trạng Vỏ:', realEir.condition || (realEir.available ? 'Nguyên vẹn (Sound)' : 'Chưa đối soát')],
                ['Thời Điểm Phát Hành:', fmtDt(realEir.issuedAt)],
                ['Ký Xác Nhận:', `${realEir.terminalSignatory || '—'} / ${realEir.transportationSignatory || '—'}`],
              ],
              customs: [
                ['Số Tờ Khai Hải Quan:', realCustoms.declarationNo || 'Chưa khai báo trên hệ thống', true],
                ['Số Vận Đơn (B/L):', realCustoms.blNumber || 'Chưa liên kết B/L'],
                ['Số Lệnh Giao Hàng (e-D/O):', realCustoms.doNumber ? `${realCustoms.doNumber} (${realCustoms.doStatus || 'ACTIVE'})` : 'Chưa có e-D/O'],
                ['Hạn Hiệu Lực e-D/O:', fmtDate(realCustoms.doValidUntil)],
                ['Người Nhận / Gửi Hàng:', realCustoms.consigneeName || realCustoms.shipperName || realCont.companyName || 'Chưa cập nhật'],
                ['Tàu / Chuyến:', [realCont.vesselName, realCont.voyageCode].filter(Boolean).join(' · ') || '—'],
                ['Trạng Thái Thông Quan:', realCustoms.isHold
                  ? `🔴 ĐANG BỊ GIỮ (${realCustoms.holdReason || 'Customs Hold'})`
                  : realCustoms.isCleared
                    ? '🟢 ĐÃ THÔNG QUAN ĐIỆN TỬ'
                    : '🟡 CHƯA CÓ XÁC NHẬN THÔNG QUAN'],
              ],
              vgm: [
                ['Số Hiệu Container:', `${containerNo} (${realCont.typeCode || `${size}FT`})`, true],
                ['Trọng Lượng Tổng (VGM / Gross):', fmtKg(realVgm.grossWeightKg), true],
                ['Trọng Lượng Vỏ (Tare):', fmtKg(realVgm.tareWeightKg)],
                ['Trọng Lượng Hàng (Net):', fmtKg(realVgm.netWeightKg)],
                ['Tải Trọng Tối Đa (Max Gross):', fmtKg(realVgm.maxGrossKg)],
                ['Nguồn Xác Nhận:', realVgm.source || 'Hồ sơ container'],
                ['Thời Điểm Ghi Nhận:', fmtDt(realVgm.verifiedAt)],
              ],
              inspection: [
                ['Biển Số Xe Đầu Kéo:', realVehicle.plateNumber || 'Chưa gán phương tiện cho container này', true],
                ['Công Ty Vận Tải Sở Hữu:', realVehicle.companyName || 'Chưa liên kết doanh nghiệp'],
                ['Mã Số Thuế Doanh Nghiệp:', realVehicle.taxCode || '—'],
                ['Mã Booking Liên Kết:', realVehicle.bookingCode || realCont.bookingCode || '—'],
                ['Lịch Hẹn Qua Cổng:', fmtDt(realVehicle.appointmentStart)],
                ['Trạng Thái Phương Tiện:', realVehicle.status || (realVehicle.available ? 'Đang hoạt động' : 'Chưa có dữ liệu')],
              ],
              driver: [
                ['Họ Tên Tài Xế:', realDriver.fullName || 'Chưa gán tài xế cho container này', true],
                ['Số GPLX (Hạng FC):', realDriver.licenseNumber || 'Chưa cập nhật số GPLX', true],
                ['Số Điện Thoại Liên Hệ:', realDriver.phone || 'Chưa cập nhật'],
                ['Đơn Vị Vận Tải:', realDriver.companyName || realVehicle.companyName || 'Chưa liên kết'],
                ['Biển Số Xe Điều Khiển:', realVehicle.plateNumber || realEir.truckPlate || '—'],
                ['Trạng Thái Hồ Sơ Tài Xế:', realDriver.status || (realDriver.available ? 'Đang hoạt động' : 'Chưa có dữ liệu')],
              ],
            }

            const currentRows = rowsByTab[activeDocType] || rowsByTab.eir

            return (
              <div className="space-y-3">
                {/* Sub-tabs chọn nhanh 5 loại chứng từ với chấm trạng thái thật */}
                <div className="flex flex-wrap items-center gap-2 border-b border-chalk pb-2 text-xs font-bold">
                  {docTabs.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => {
                        setActiveDocType(doc.id)
                        setZoomLevel(1)
                      }}
                      className={`px-3 py-1.5 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
                        activeDocType === doc.id
                          ? 'bg-signal-orange text-white shadow-xs'
                          : 'bg-fog text-slate hover:text-carbon'
                      }`}
                    >
                      <span className="material-symbols-outlined text-sm">{doc.icon}</span>
                      <span>{doc.label}</span>
                      <span
                        className={`w-2 h-2 rounded-full ${
                          doc.ok
                            ? (activeDocType === doc.id ? 'bg-emerald-200' : 'bg-emerald-500')
                            : (activeDocType === doc.id ? 'bg-white/40' : 'bg-slate-300')
                        }`}
                        title={doc.ok ? 'Đã có dữ liệu thật' : 'Chưa có dữ liệu'}
                      />
                    </button>
                  ))}

                  <div className="ml-auto flex items-center gap-1.5 bg-fog p-1 rounded-lg border border-chalk text-[11px]">
                    <button
                      type="button"
                      onClick={() => setZoomLevel((z) => Math.max(0.8, Number((z - 0.15).toFixed(2))))}
                      className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 text-carbon font-mono font-bold border border-chalk"
                    >
                      -
                    </button>
                    <span className="font-mono text-slate-700 font-bold px-1">{Math.round(zoomLevel * 100)}%</span>
                    <button
                      type="button"
                      onClick={() => setZoomLevel((z) => Math.min(1.4, Number((z + 0.15).toFixed(2))))}
                      className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 text-carbon font-mono font-bold border border-chalk"
                    >
                      +
                    </button>
                  </div>
                </div>

                {docsLoading && (
                  <div className="text-center py-2 text-xs text-slate font-semibold">
                    Đang đồng bộ hồ sơ giấy tờ thật từ hệ thống cho container {containerNo}...
                  </div>
                )}

                {/* Bản chứng từ đối chiếu dữ liệu thật */}
                <div className="bg-slate-900/90 rounded-2xl p-4 border border-slate-700 overflow-auto flex justify-center min-h-[380px]">
                  <div
                    style={{
                      transform: `scale(${zoomLevel})`,
                      transformOrigin: 'top center',
                      transition: 'transform 0.15s ease-out',
                    }}
                    className="w-full max-w-2xl bg-[#fefcf8] rounded-lg shadow-2xl p-6 border border-amber-200/60 text-slate-900 relative font-serif"
                  >
                    {/* Header */}
                    <div className="flex justify-between items-start border-b-2 border-slate-900 pb-2 mb-3">
                      <div className="text-left font-sans">
                        <p className="text-[11px] font-black uppercase text-slate-900">
                          {realCont.shippingLine || shippingLine}
                        </p>
                        <p className="text-[9px] font-semibold text-slate-600 uppercase">
                          CẢNG TIÊN SA - HỒ SƠ CHỨNG TỪ ĐIỆN TỬ CONTAINER
                        </p>
                      </div>
                      <div className="text-right font-sans">
                        <p className="text-[10px] font-mono font-bold text-signal-orange">
                          REF: {docRefMap[activeDocType]}
                        </p>
                        <p className="text-[9px] font-mono text-slate-600">
                          NGÀY GHI NHẬN: {docDateMap[activeDocType]}
                        </p>
                      </div>
                    </div>

                    <div className="text-center my-3 font-sans">
                      <h3 className="text-sm font-black uppercase tracking-wider text-slate-900">
                        {activeDocType === 'eir' && 'PHIẾU GIAO NHẬN CONTAINER ĐIỆN TỬ (e-EIR)'}
                        {activeDocType === 'customs' && 'TỜ KHAI HẢI QUAN ĐIỆN TỬ & LỆNH GIAO HÀNG (e-D/O)'}
                        {activeDocType === 'vgm' && 'PHIẾU XÁC NHẬN KHỐI LƯỢNG TOÀN BỘ VGM SOLAS'}
                        {activeDocType === 'inspection' && 'HỒ SƠ PHƯƠNG TIỆN & ĐĂNG KIỂM XE ĐẦU KÉO'}
                        {activeDocType === 'driver' && 'GIẤY PHÉP LÁI XE HẠNG FC & THÔNG TIN TÀI XẾ'}
                      </h3>
                    </div>

                    <table className="w-full text-left text-xs border border-slate-300 font-sans my-3">
                      <tbody>
                        {currentRows.map(([label, val, highlight], idx) => (
                          <tr key={label} className={idx % 2 === 0 ? 'bg-amber-50/40' : ''}>
                            <td className="p-2 border-b border-r border-slate-200 font-bold text-slate-700 w-2/5">
                              {label}
                            </td>
                            <td
                              className={`p-2 border-b border-slate-200 font-mono ${
                                highlight ? 'font-black text-signal-orange' : 'font-semibold text-carbon'
                              }`}
                            >
                              {val}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {/* Nút mở bản in e-EIR chuẩn A4 khi có phiếu EIR thật */}
                    {activeDocType === 'eir' && realEir.available && (
                      <div className="flex justify-end mt-3 font-sans">
                        <button
                          type="button"
                          onClick={() => setShowEirPrintModal(true)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-signal-orange text-white text-xs font-bold hover:bg-orange-600 transition cursor-pointer shadow-xs"
                        >
                          <span className="material-symbols-outlined text-sm">print</span>
                          <span>Xem &amp; In / Tải PDF phiếu e-EIR chuẩn A4</span>
                        </button>
                      </div>
                    )}

                    {/* Stamp & Barcode footer */}
                    <div className="flex items-center justify-between pt-4 border-t border-slate-300 font-sans mt-4">
                      <div className="flex flex-col items-center">
                        <div className="w-36 h-7 bg-slate-900 flex items-center justify-center text-[9px] text-white font-mono tracking-widest font-black">
                          ||| | |||| | ||| |||| |
                        </div>
                        <span className="text-[8px] font-mono text-slate-500 mt-1">
                          NEXUSPORT · {containerNo}
                        </span>
                      </div>

                      <div
                        className={`w-24 h-24 rounded-full border-4 flex flex-col items-center justify-center p-1 rotate-[-12deg] text-center shadow-xs ${
                          activeMeta.ok ? 'border-red-600 text-red-600' : 'border-slate-400 text-slate-500'
                        }`}
                      >
                        <span className="text-[7px] font-black uppercase leading-none">
                          CẢNG TIÊN SA - ĐÀ NẴNG
                        </span>
                        <span className="text-[6.5px] font-bold font-mono uppercase mt-0.5">
                          {activeMeta.ok ? 'ĐÃ ĐỐI SOÁT DỮ LIỆU' : 'CHƯA CÓ CHỨNG TỪ'}
                        </span>
                        <span className="text-[6px] font-mono mt-0.5">★ {docDateMap[activeDocType]} ★</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Tệp đính kèm thật đã tải lên (nếu có) */}
                {uploadedFiles.length > 0 && (
                  <div className="bg-white border border-chalk rounded-xl p-3 space-y-2">
                    <div className="text-[11px] font-extrabold uppercase text-slate flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-sm text-signal-orange">attach_file</span>
                      Tệp chứng từ bản scan đã tải lên ({uploadedFiles.length})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {uploadedFiles.map((f) => (
                        <a
                          key={f.id}
                          href={f.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-between p-2 rounded-lg bg-fog hover:bg-amber-50 border border-chalk text-xs transition"
                        >
                          <div className="truncate pr-2">
                            <div className="font-bold text-carbon truncate">{f.fileName || f.documentType}</div>
                            <div className="text-[10px] text-slate font-mono">{f.documentType}</div>
                          </div>
                          <span className="material-symbols-outlined text-base text-signal-orange shrink-0">open_in_new</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })()}

          {/* TAB 4: ẢNH CHỤP THỰC TẾ & CAMERA OCR (DỮ LIỆU THẬT TỪ DB) */}
          {activeTab === 'inspection' && (() => {
            const insp = docBundle?.inspection || {}
            const photos = Array.isArray(insp.photos) && insp.photos.length > 0
              ? insp.photos
              : (Array.isArray(containerData?.photos) ? containerData.photos : [])
            const realPlate = insp.plateDetected || docBundle?.vehicle?.plateNumber || null
            const realSeal = insp.sealNumber || docBundle?.container?.sealNo || null
            const realGate = insp.gateName || null
            const realCheckedAt = insp.checkedAt ? new Date(insp.checkedAt).toLocaleString('vi-VN') : null
            const hasDmg = Boolean(insp.hasDamage)
            const realCondition = insp.condition || (hasDmg ? 'Có ghi nhận hư hỏng' : (realGate || docBundle?.eir?.available ? 'Nguyên vẹn (Sound)' : 'Chưa đối soát'))

            return (
              <div className="space-y-4">
                {/* Thông tin đối soát Camera OCR & Niêm phong thực tế */}
                <div className="border border-chalk rounded-2xl p-4 bg-white space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-chalk pb-2">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate font-mono flex items-center gap-2">
                      <span className="material-symbols-outlined text-signal-orange text-base">camera_outdoor</span>
                      DỮ LIỆU ĐỐI SOÁT CỔNG &amp; ẢNH CHỤP THỰC TẾ HIỆN TRƯỜNG
                    </h4>
                    <span
                      className={`px-2.5 py-0.5 rounded font-mono text-[10px] font-extrabold ${
                        realGate
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {realGate
                        ? `${realGate} · ${insp.gateType === 'gate_out' ? 'CỔNG RA' : 'CỔNG VÀO'}`
                        : 'CHƯA GHI NHẬN GIAO DỊCH CỔNG'}
                    </span>
                  </div>

                  {/* 2 thẻ thông tin thật: OCR Cổng + Niêm phong & Vỏ */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl border border-chalk bg-fog/50 p-3 space-y-1.5">
                      <div className="text-[11px] font-extrabold text-slate uppercase flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-sm text-signal-orange">document_scanner</span>
                        Đối Soát Biển Số &amp; Mã Container Tại Cổng
                      </div>
                      <div className="flex justify-between py-1 border-b border-chalk/60">
                        <span className="text-slate">Mã Container:</span>
                        <span className="font-mono font-black text-signal-orange">{containerNo}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-chalk/60">
                        <span className="text-slate">Biển Số Xe Nhận Diện:</span>
                        <span className="font-mono font-bold text-carbon">{realPlate || 'Chưa ghi nhận'}</span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span className="text-slate">Thời Điểm Kiểm Soát:</span>
                        <span className="font-mono text-slate-700">{realCheckedAt || 'Chưa ghi nhận'}</span>
                      </div>
                    </div>

                    <div className="rounded-xl border border-chalk bg-fog/50 p-3 space-y-1.5">
                      <div className="text-[11px] font-extrabold text-slate uppercase flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-sm text-emerald-600">verified_user</span>
                        Tình Trạng Niêm Phong Chì &amp; Vỏ Container
                      </div>
                      <div className="flex justify-between py-1 border-b border-chalk/60">
                        <span className="text-slate">Số Chì (Seal):</span>
                        <span className="font-mono font-bold text-carbon">{realSeal || 'Chưa cập nhật'}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-chalk/60">
                        <span className="text-slate">Tình Trạng Vỏ:</span>
                        <span className={`font-bold ${hasDmg ? 'text-red-600' : 'text-emerald-700'}`}>
                          {realCondition}
                        </span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span className="text-slate">Số Ảnh Hiện Trường:</span>
                        <span className="font-mono font-bold text-carbon">{photos.length} ảnh</span>
                      </div>
                    </div>
                  </div>

                  {/* Thư viện ảnh thực tế từ dỡ tàu / tiếp nhận bãi / báo cáo sự cố / e-EIR */}
                  {docsLoading ? (
                    <div className="py-8 text-center text-xs text-slate font-semibold">
                      Đang tải ảnh chụp thực tế từ hệ thống...
                    </div>
                  ) : photos.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                      {photos.map((photo, idx) => (
                        <div key={photo.url || idx} className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-slate truncate">{photo.label || `Ảnh hiện trường #${idx + 1}`}</span>
                            {photo.at && (
                              <span className="font-mono text-[10px] text-slate-500">
                                {new Date(photo.at).toLocaleString('vi-VN')}
                              </span>
                            )}
                          </div>
                          <a
                            href={photo.url}
                            target="_blank"
                            rel="noreferrer"
                            className="block h-56 rounded-xl bg-slate-900 overflow-hidden relative border border-chalk group"
                          >
                            <img
                              src={photo.url}
                              alt={photo.label || `Ảnh container ${containerNo}`}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            />
                            <div className="absolute top-2 right-2 px-2 py-0.5 rounded bg-black/70 text-white text-[10px] font-semibold flex items-center gap-1">
                              <span className="material-symbols-outlined text-xs">open_in_new</span>
                              Xem ảnh gốc
                            </div>
                          </a>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center space-y-1.5">
                      <span className="material-symbols-outlined text-3xl text-slate-400">photo_camera</span>
                      <p className="text-xs font-bold text-carbon">
                        Chưa có ảnh chụp thực tế nào cho container {containerNo}
                      </p>
                      <p className="text-[11px] text-slate max-w-md mx-auto">
                        Ảnh sẽ tự động hiển thị tại đây khi nhân viên bãi/cổng chụp ảnh trong lúc dỡ tàu, tiếp nhận vào bãi, báo cáo hư hỏng hoặc phát hành phiếu e-EIR.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )
          })()}

        </div>

        {/* Footer Actions — gọn gàng, không lặp nút với Header / Card */}
        <div className="px-5 sm:px-6 py-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5 bg-white shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose?.()
                onOpenHistory?.({
                  mode: 'container',
                  containerNo,
                })
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px] text-[#ff682c]">history</span>
              <span>Lịch sử Cont</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose?.()
                onOpenHistory?.({
                  mode: 'slot',
                  slotCode,
                })
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px] text-[#ff682c]">timeline</span>
              <span>Lịch sử Slot {slotCode}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#ff682c] hover:bg-[#e5531a] text-white text-xs font-bold transition shadow-xs cursor-pointer"
          >
            Đóng
          </button>
        </div>

      </div>

      {/* Bước 1: Sơ Đồ Phân Khu Bãi Container Tiên Sa (Bản đồ chọn Block trực tiếp) */}
      {showZoneSelectorModal && (
        <YardZoneBlockSelectorModal
          isOpen={showZoneSelectorModal}
          onClose={() => {
            setShowZoneSelectorModal(false)
            setSelectedBlockForReservation(null)
          }}
          container={{
            ...containerData,
            containerNumber: containerNo,
            containerId: containerNo,
            size,
          }}
          currentSlot={slotCode}
          onSelectBlock={(selectedBlock) => {
            setSelectedBlockForReservation(selectedBlock)
            setShowZoneSelectorModal(false)
            setShowYardReservationModal(true)
          }}
        />
      )}

      {/* Bước 2: Modal Đổi Vị Trí Bãi 2D (Chọn Bay & Slot trên mặt cắt Block) */}
      {showYardReservationModal && (
        <YardSlotReservationModal
          isOpen={showYardReservationModal}
          onClose={() => {
            setShowYardReservationModal(false)
            setSelectedBlockForReservation(null)
          }}
          block={selectedBlockForReservation || blockCode}
          booking={{
            id: containerNo,
            containerId: containerNo,
            containerNo,
            containerNumber: containerNo,
            size,
            containerType: containerData?.containerType || (is40 ? '40HC' : '20GP'),
            vesselName: containerData?.vesselName,
            voyageNumber: containerData?.voyageNumber,
            manifestId: containerData?.manifestId || containerData?.sourceManifestId,
          }}
          currentReservation={{
            blockCode: selectedBlockForReservation?.blockCode || blockCode,
            bay: Number(bay),
            row: Number(row),
            tier: Number(tier),
            size,
            containerNo,
            containerId: containerNo,
          }}
          onConfirm={(newRes) => {
            // Xóa triệt để vị trí cũ trên sơ đồ bãi để không bị nhân đôi container
            const oldBayNum = Number(bay)
            const oldRowNum = Number(row)
            const oldTierNum = Number(tier)
            yardReservationStore.freeSlot({
              blockCode,
              block: blockCode,
              bay: oldBayNum,
              row: oldRowNum,
              tier: oldTierNum,
              containerNo,
              containerId: containerNo,
            })
            setLiveSlotOverride(newRes)
            setShowYardReservationModal(false)
            setSelectedBlockForReservation(null)
          }}
        />
      )}

      {showEirPrintModal && docBundle?.eir?.available && (
        <ElectronicEirReceiptModal
          isOpen={showEirPrintModal}
          onClose={() => setShowEirPrintModal(false)}
          data={{
            ...docBundle.eir,
            containerId: containerNo,
            containerType: docBundle.container?.typeCode || `${size}FT`,
            grossWeight: docBundle.vgm?.grossWeightKg,
            yardSlot: docBundle.eir?.yardSlot || slotCode,
            vesselName: docBundle.container?.vesselName,
            voyage: docBundle.container?.voyageCode,
            shippingLine: docBundle.container?.shippingLine || shippingLine,
          }}
        />
      )}
    </div>
  )
}
