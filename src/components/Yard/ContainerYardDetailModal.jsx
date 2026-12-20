import React, { useState } from 'react'
import YardZoneBlockSelectorModal from './YardZoneBlockSelectorModal'
import YardSlotReservationModal from './YardSlotReservationModal'
import { yardReservationStore } from '../../services/yardReservationStore'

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
    : 'CHỜ XÁC NHẬN HẠ BÃI';

  const gateStatusLabel = isReserved
    ? 'Chờ Check-in Cổng'
    : isInYard && isDischarge
    ? 'Dỡ tàu về bãi (Hoàn tất)'
    : isInYard ? 'Đã Gate-In & Hạ bãi' : 'Chưa xác nhận hạ bãi';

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
            }`}>5/5</span>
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
                        <dd className="font-semibold text-slate-900 text-right">{containerData.vesselName || 'Chưa liên kết tàu'}{containerData.voyageNumber ? ` (${containerData.voyageNumber})` : ''}</dd>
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

          {/* TAB 3: HỒ SƠ GIẤY TỜ & BẢN SCAN THỰC TẾ CÓ DẤU MỘC ĐỎ */}
          {activeTab === 'documents' && (
            <div className="space-y-3">
              {/* Sub-tabs chọn nhanh 5 loại chứng từ */}
              <div className="flex flex-wrap items-center gap-2 border-b border-chalk pb-2 text-xs font-bold">
                {[
                  { id: 'eir', label: '1. Lệnh Hạ Bãi / EIR', icon: 'receipt_long' },
                  { id: 'customs', label: '2. Tờ Khai Hải Quan', icon: 'verified' },
                  { id: 'vgm', label: '3. Phiếu Cân VGM SOLAS', icon: 'scale' },
                  { id: 'inspection', label: '4. Sổ Đăng Kiểm Xe', icon: 'local_shipping' },
                  { id: 'driver', label: '5. GPLX Hạng FC', icon: 'badge' },
                ].map((doc) => (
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

              {/* Bản scan giấy chứng từ sống động */}
              <div className="bg-slate-900/90 rounded-2xl p-4 border border-slate-700 overflow-auto flex justify-center min-h-[380px]">
                <div
                  style={{
                    transform: `scale(${zoomLevel})`,
                    transformOrigin: 'top center',
                    transition: 'transform 0.15s ease-out',
                  }}
                  className="w-full max-w-2xl bg-[#fefcf8] rounded-lg shadow-2xl p-6 border border-amber-200/60 text-slate-900 relative font-serif"
                >
                  {/* Watermark header */}
                  <div className="flex justify-between items-start border-b-2 border-slate-900 pb-2 mb-3">
                    <div className="text-left font-sans">
                      <p className="text-[11px] font-black uppercase text-slate-900">{shippingLine}</p>
                      <p className="text-[9px] font-semibold text-slate-600 uppercase">CẢNG TIÊN SA - TRẠM KIỂM SOÁT CỔNG CONTAINER</p>
                    </div>
                    <div className="text-right font-sans">
                      <p className="text-[10px] font-mono font-bold text-signal-orange">REF: EIR-TS-{containerNo}</p>
                      <p className="text-[9px] font-mono text-slate-600">NGÀY ĐỐI SOÁT: 05/11/2026</p>
                    </div>
                  </div>

                  <div className="text-center my-3 font-sans">
                    <h3 className="text-sm font-black uppercase tracking-wider text-slate-900">
                      {activeDocType === 'eir' && 'LỆNH GIAO NHẬN VỎ CONTAINER (EQUIPMENT INTERCHANGE RECEIPT - eEIR)'}
                      {activeDocType === 'customs' && 'TỜ KHAI HẢI QUAN ĐIỆN TỬ & MÃ VẠCH THÔNG QUAN CẢNG TIÊN SA'}
                      {activeDocType === 'vgm' && 'PHIẾU XÁC NHẬN KHỐI LƯỢNG TOÀN BỘ VGM SOLAS - TRẠM CÂN SỐ 02'}
                      {activeDocType === 'inspection' && 'GIẤY CHỨNG NHẬN KIỂM ĐỊNH AN TOÀN KỸ THUẬT XE ĐẦU KÉO & RƠ-MOÓC'}
                      {activeDocType === 'driver' && 'GIẤY PHÉP LÁI XE QUỐC GIA HẠNG FC & THẺ AN TOÀN BẾN CẢNG'}
                    </h3>
                  </div>

                  <table className="w-full text-left text-xs border border-slate-300 font-sans my-3">
                    <tbody>
                      <tr className="bg-amber-50/40">
                        <td className="p-2 border-b border-r border-slate-200 font-bold text-slate-700 w-1/3">Số Hiệu Container:</td>
                        <td className="p-2 border-b border-slate-200 font-mono font-black text-signal-orange">{containerNo} ({size}FT HC)</td>
                      </tr>
                      <tr>
                        <td className="p-2 border-b border-r border-slate-200 font-bold text-slate-700">Vị Trí Xếp Bãi:</td>
                        <td className="p-2 border-b border-slate-200 font-mono font-bold text-carbon">{slotCode} (Block {blockCode} · Bay {bay} · Row {row} · Tier {tier})</td>
                      </tr>
                      <tr className="bg-amber-50/40">
                        <td className="p-2 border-b border-r border-slate-200 font-bold text-slate-700">Xe & Tài Xế:</td>
                        <td className="p-2 border-b border-slate-200 font-mono font-bold text-carbon">{vehiclePlate} · {driverName}</td>
                      </tr>
                      <tr>
                        <td className="p-2 border-b border-r border-slate-200 font-bold text-slate-700">Trọng Lượng VGM:</td>
                        <td className="p-2 border-b border-slate-200 font-mono font-bold text-emerald-700">{totalVGM} (Hợp lệ IMO SOLAS)</td>
                      </tr>
                      <tr className="bg-amber-50/40">
                        <td className="p-2 border-slate-200 font-bold text-slate-700">Trạng Thái Hồ Sơ:</td>
                        <td className="p-2 border-slate-200 font-bold text-emerald-800">🟢 ĐÃ THÔNG QUAN ĐIỆN TỬ · ĐỦ ĐIỀU KIỆN QUA CỔNG</td>
                      </tr>
                    </tbody>
                  </table>

                  {/* Stamp & Barcode footer */}
                  <div className="flex items-center justify-between pt-4 border-t border-slate-300 font-sans mt-4">
                    <div className="flex flex-col items-center">
                      <div className="w-36 h-7 bg-slate-900 flex items-center justify-center text-[9px] text-white font-mono tracking-widest font-black">
                        ||| | |||| | ||| |||| |
                      </div>
                      <span className="text-[8px] font-mono text-slate-500 mt-1">VERIFIED NEXUSPORT 2026</span>
                    </div>

                    <div className="w-24 h-24 rounded-full border-4 border-red-600 flex flex-col items-center justify-center p-1 rotate-[-12deg] text-center shadow-xs">
                      <span className="text-[7px] font-black text-red-600 uppercase leading-none">
                        CẢNG TIÊN SA - ĐÀ NẴNG
                      </span>
                      <span className="text-[6.5px] font-bold text-red-700 font-mono uppercase mt-0.5">
                        ĐÃ ĐỐI SOÁT CHỨNG TỪ
                      </span>
                      <span className="text-[6px] font-mono text-red-600 mt-0.5">★ 05/11/2026 ★</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: ẢNH CHỤP THỰC TẾ & CAMERA OCR */}
          {activeTab === 'inspection' && (
            <div className="space-y-4">
              <div className="border border-chalk rounded-2xl p-4 bg-white space-y-3">
                <div className="flex items-center justify-between border-b border-chalk pb-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate font-mono flex items-center gap-2">
                    <span className="material-symbols-outlined text-signal-orange text-base">camera_outdoor</span>
                    HÌNH ẢNH NHẬN DIỆN CAMERA AI TẠI LÀN CỔNG TIÊN SA
                  </h4>
                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono text-[10px] font-extrabold">
                    AI OCR ĐỘ CHÍNH XÁC 99.8%
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Ảnh 1: Camera chụp nhận diện biển số & container */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-slate block">Ảnh Camera OCR Biển Số & Mã Container Làn Cổng:</span>
                    <div className="h-52 rounded-xl bg-slate-900 overflow-hidden relative border border-chalk flex items-center justify-center group">
                      <img
                        src="/images/container_ocr_camera.jpg"
                        alt="Camera OCR Cảng Tiên Sa"
                        className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition duration-300"
                        onError={(e) => {
                          e.target.style.display = 'none'
                          e.target.nextElementSibling.style.display = 'flex'
                        }}
                      />
                      <div className="hidden absolute inset-0 flex-col items-center justify-center text-slate-400 p-4 text-center">
                        <span className="material-symbols-outlined text-3xl mb-1 text-signal-orange">videocam</span>
                        <span className="text-xs font-mono">Camera Gate-02 Tiên Sa</span>
                        <span className="text-[10px] text-slate-500 font-mono">Xe: {vehiclePlate} • Cont: {containerNo}</span>
                      </div>
                      <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 text-white font-mono text-[10px] flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
                        CAM-02-LANE-IN · LIVE
                      </div>
                      <div className="absolute bottom-2 left-2 right-2 p-2 rounded-lg bg-black/75 backdrop-blur-xs text-white text-[11px] font-mono flex justify-between">
                        <span>PLATE: <strong>{vehiclePlate}</strong></span>
                        <span>CONT: <strong className="text-signal-orange">{containerNo}</strong></span>
                      </div>
                    </div>
                  </div>

                  {/* Ảnh 2: Kiểm tra lòng vỏ & Seal niêm phong */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-slate block">Ảnh Chụp Tình Trạng Niêm Phong Chì & Vỏ Cont:</span>
                    <div className="h-52 rounded-xl bg-slate-900 overflow-hidden relative border border-chalk flex items-center justify-center group">
                      <img
                        src="/container_cargo_interior.png"
                        alt="Inspection Cảng Tiên Sa"
                        className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition duration-300"
                        onError={(e) => {
                          e.target.style.display = 'none'
                          e.target.nextElementSibling.style.display = 'flex'
                        }}
                      />
                      <div className="hidden absolute inset-0 flex-col items-center justify-center text-slate-400 p-4 text-center">
                        <span className="material-symbols-outlined text-3xl mb-1 text-emerald-500">lock</span>
                        <span className="text-xs font-mono">Seal: EMC-98231-SEAL</span>
                        <span className="text-[10px] text-slate-500">Vỏ nguyên vẹn, không móp méo</span>
                      </div>
                      <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-emerald-950/80 text-emerald-300 font-mono text-[10px] border border-emerald-500/40">
                        ✓ SEAL NGUYÊN VẸN
                      </div>
                      <div className="absolute bottom-2 left-2 right-2 p-2 rounded-lg bg-black/75 backdrop-blur-xs text-white text-[11px] font-mono flex justify-between">
                        <span>SEAL: <strong>EMC-SEAL-OK</strong></span>
                        <span className="text-emerald-400 font-bold">TÌNH TRẠNG: TỐT</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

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
    </div>
  )
}
