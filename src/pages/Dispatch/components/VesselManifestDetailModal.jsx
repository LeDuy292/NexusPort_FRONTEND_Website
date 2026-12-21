import React, { useState, useMemo } from 'react'
import { yardReservationStore } from '../../../services/yardReservationStore'
import { formatYardPosition } from '../../../utils/yardPosition'

function formatWeight(kg) {
  const n = Number(kg)
  if (!Number.isFinite(n) || n <= 0) return '—'
  return `${n.toLocaleString('vi-VN')} kg`
}

export default function VesselManifestDetailModal({
  isOpen,
  manifest,
  onClose,
  onOpenYardPlanning,
}) {
  const [vesselDetailTab, setVesselDetailTab] = useState('containers')

  const containers = useMemo(() => (Array.isArray(manifest?.containers) ? manifest.containers : []), [manifest])

  const selectedVesselCargoStats = useMemo(() => {
    let gross = 0
    let rfCount = 0
    containers.forEach((c) => {
      const g = Number(c.grossWeightKg || 0)
      if (Number.isFinite(g) && g > 0) gross += g
      if (
        c.isRf ||
        Boolean(c.isReefer) ||
        String(c.isoType || c.containerType || '').toUpperCase().includes('RF') ||
        String(c.tempRequired || '').includes('-')
      ) {
        rfCount += 1
      }
    })
    return { count: containers.length, gross, rfCount }
  }, [containers])

  const selectedVesselBlGroups = useMemo(() => {
    const map = {}
    containers.forEach((c) => {
      const bl = (c.blNumber || '').trim() || 'Chưa khai báo B/L'
      if (!map[bl]) {
        map[bl] = {
          blNumber: bl,
          shipper: c.shipperName || '',
          consignee: c.consigneeName || '',
          totalGrossWeight: 0,
          pol: manifest?.pol || '',
          pod: manifest?.pod || '',
          containers: [],
        }
      }
      const gKg = Number(c.grossWeightKg || 0)
      if (Number.isFinite(gKg) && gKg > 0) {
        map[bl].totalGrossWeight += gKg
      }
      if (!map[bl].shipper && c.shipperName) map[bl].shipper = c.shipperName
      if (!map[bl].consignee && c.consigneeName) map[bl].consignee = c.consigneeName
      map[bl].containers.push(c)
    })
    return Object.values(map)
  }, [containers, manifest])

  if (!isOpen || !manifest) return null

  const isApproved =
    manifest.portApprovalStatus === 'PORT_APPROVED' ||
    manifest.status === 'PORT_APPROVED' ||
    manifest.status === 'DISCHARGING'

  const routeText =
    manifest.pol || manifest.pod
      ? `${manifest.pol?.split(',')[0] || '—'} → ${manifest.pod?.split(',')[0] || '—'}`
      : ''

  // Chỉ liệt kê các thông số thực sự có dữ liệu trong hệ thống (không bịa số mặc định)
  const vesselIdentityRows = [
    { label: 'Tên tàu', value: manifest.vesselName },
    { label: 'Số chuyến', value: manifest.voyageNumber },
    { label: 'Hãng tàu', value: manifest.shippingLine },
    { label: 'Số hiệu IMO', value: manifest.imoNumber },
    { label: 'Hô hiệu (Call Sign)', value: manifest.callSign },
    { label: 'Quốc tịch / Cờ', value: manifest.flag },
    { label: 'Loại tàu', value: manifest.vesselType },
  ].filter((row) => Boolean(row.value))

  const vesselSpecRows = [
    { label: 'Chiều dài (LOA)', value: manifest.loa ? `${manifest.loa} m` : '' },
    { label: 'Chiều rộng (Beam)', value: manifest.beam ? `${manifest.beam} m` : '' },
    { label: 'Mớn nước (Draft)', value: manifest.draft ? `${manifest.draft} m` : '' },
    { label: 'Trọng tải (DWT)', value: manifest.dwt ? `${Number(manifest.dwt).toLocaleString('vi-VN')} DWT` : '' },
    { label: 'Sức chở', value: manifest.nominalTeu ? `${Number(manifest.nominalTeu).toLocaleString('vi-VN')} TEU` : '' },
  ].filter((row) => Boolean(row.value))

  const berthScheduleRows = [
    { label: 'Mã bản khai', value: manifest.manifestNumber },
    { label: 'Mã NSW', value: manifest.nswRef },
    { label: 'Cầu bến', value: manifest.berth },
    { label: 'Cảng bốc hàng (POL)', value: manifest.pol },
    { label: 'Cảng dỡ hàng (POD)', value: manifest.pod },
    { label: 'Dự kiến cập (ETA)', value: manifest.eta },
    { label: 'Dự kiến rời (ETD)', value: manifest.etd },
  ].filter((row) => Boolean(row.value))

  const vesselCardsCount =
    (vesselIdentityRows.length > 0 ? 1 : 0) +
    (vesselSpecRows.length > 0 ? 1 : 0) +
    (berthScheduleRows.length > 0 ? 1 : 0)

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-5 print:p-0 print:bg-white"
      style={{ fontFamily: "'Inter', system-ui, -apple-system, sans-serif" }}
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-[96vw] xl:max-w-6xl max-h-[92vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden print:max-h-none print:shadow-none print:rounded-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <span className="material-symbols-outlined text-[22px]">directions_boat</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-bold text-slate-900 tracking-tight truncate">
                  Tàu {manifest.vesselName || '—'}
                </h3>
                {manifest.voyageNumber && (
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold text-xs border border-blue-200 tabular-nums">
                    Chuyến {manifest.voyageNumber}
                  </span>
                )}
                {manifest.shippingLine && (
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium text-xs">
                    {manifest.shippingLine}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500 mt-1.5 flex-wrap tabular-nums">
                {manifest.nswRef && (
                  <span>
                    NSW: <strong className="text-slate-800 font-semibold">{manifest.nswRef}</strong>
                  </span>
                )}
                {manifest.nswRef && manifest.berth && <span className="text-slate-300">•</span>}
                {manifest.berth && (
                  <span>
                    Cầu bến: <strong className="text-slate-800 font-semibold">{manifest.berth}</strong>
                  </span>
                )}
                {(manifest.nswRef || manifest.berth) && routeText && <span className="text-slate-300">•</span>}
                {routeText && (
                  <span>
                    Hành trình: <strong className="text-slate-800 font-semibold">{routeText}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 transition cursor-pointer shrink-0 print:hidden"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 bg-slate-50/50">
          {/* 4 KPI thực tế */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3.5 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Tổng container</span>
              <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                {selectedVesselCargoStats.count} <span className="text-sm font-medium text-slate-500">cont</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3.5 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Trọng lượng Gross</span>
              <div className="text-xl font-bold text-blue-700 mt-1 tabular-nums">
                {selectedVesselCargoStats.gross > 0
                  ? `${selectedVesselCargoStats.gross.toLocaleString('vi-VN')} kg`
                  : '—'}
              </div>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3.5 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Vận đơn (B/L)</span>
              <div className="text-xl font-bold text-amber-600 mt-1 tabular-nums">
                {selectedVesselBlGroups.length} <span className="text-sm font-medium text-slate-500">B/L</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-3.5 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Container lạnh</span>
              <div className="text-xl font-bold text-emerald-600 mt-1 tabular-nums">
                {selectedVesselCargoStats.rfCount} <span className="text-sm font-medium text-slate-500">cont</span>
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="border-b border-slate-200 flex items-center gap-1 overflow-x-auto bg-white rounded-t-xl px-2 pt-1">
            {[
              { id: 'containers', icon: 'inventory_2', label: `Danh sách container (${selectedVesselCargoStats.count})` },
              { id: 'bl', icon: 'receipt_long', label: `Theo vận đơn B/L (${selectedVesselBlGroups.length})` },
              { id: 'vessel', icon: 'directions_boat', label: 'Thông tin tàu & cầu bến' },
            ].map((t) => {
              const active = vesselDetailTab === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setVesselDetailTab(t.id)}
                  className={`flex items-center gap-2 px-4 py-3 border-b-2 text-[13px] font-semibold transition-colors cursor-pointer shrink-0 ${
                    active
                      ? 'border-blue-600 text-blue-700'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]">{t.icon}</span>
                  <span>{t.label}</span>
                </button>
              )
            })}
          </div>

          {/* TAB 1: DANH SÁCH CONTAINER */}
          {vesselDetailTab === 'containers' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[11px] tracking-wider">
                      <th className="py-3 px-4">Container &amp; Seal</th>
                      <th className="py-3 px-4">Vận đơn (B/L)</th>
                      <th className="py-3 px-4">Hàng hóa</th>
                      <th className="py-3 px-4 text-right">Trọng lượng Gross</th>
                      <th className="py-3 px-4">Loại hàng</th>
                      <th className="py-3 px-4">Vị trí bãi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {containers.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="py-10 text-center text-sm text-slate-500">
                          Chưa có container nào trong bản khai.
                        </td>
                      </tr>
                    ) : (
                      containers.map((c, idx) => {
                        const isReefer =
                          c.isRf ||
                          Boolean(c.isReefer) ||
                          String(c.isoType || c.containerType || '').toUpperCase().includes('RF') ||
                          String(c.tempRequired || '').includes('-')
                        const cKey = String(c.containerNumber || c.containerId || '').trim().toUpperCase()
                        const liveRes = cKey ? yardReservationStore.getReservation(cKey) : null
                        const liveSlotStr = liveRes && (liveRes.blockCode || liveRes.block)
                          ? (liveRes.coordinate || formatYardPosition(liveRes.blockCode || liveRes.block, liveRes.bay || 1, liveRes.row || 1, liveRes.tier || 1))
                          : ''
                        const gbMatch = Array.isArray(manifest?.generatedBookings)
                          ? manifest.generatedBookings.find(g => String(g.containerId || '').trim().toUpperCase() === cKey)
                          : null
                        const gbSlotStr = gbMatch?.autoYardSlot?.coordinate || gbMatch?.autoYardSlot?.slotName || gbMatch?.yardSlot || ''
                        const yardSlot = liveSlotStr || c.yardSlot || c.autoYardSlot?.coordinate || c.autoYardSlot?.slotName || c.reservedSlot || c.allocatedSlot || gbSlotStr || ''
                        const party = c.consigneeName || c.shipperName || ''

                        return (
                          <tr key={c.containerNumber || idx} className="hover:bg-slate-50/80 transition-colors">
                            {/* Container & Seal */}
                            <td className="py-3.5 px-4 align-middle">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-slate-900 tabular-nums">
                                  {c.containerNumber || '—'}
                                </span>
                                {(c.isoType || c.containerType) && (
                                  <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md text-[11px] font-semibold border border-slate-200">
                                    {c.isoType || c.containerType}
                                  </span>
                                )}
                              </div>
                              {c.sealNumber && (
                                <div className="text-xs text-slate-500 mt-1 tabular-nums">
                                  Seal: <span className="text-slate-700 font-medium">{c.sealNumber}</span>
                                </div>
                              )}
                            </td>

                            {/* Vận đơn B/L */}
                            <td className="py-3.5 px-4 align-middle">
                              <div className="font-semibold text-blue-700 tabular-nums">
                                {c.blNumber || '—'}
                              </div>
                              {party && (
                                <div className="text-xs text-slate-500 truncate max-w-[220px] mt-0.5">
                                  {party}
                                </div>
                              )}
                            </td>

                            {/* Hàng hóa */}
                            <td className="py-3.5 px-4 align-middle">
                              <div className="font-medium text-slate-800 line-clamp-2 max-w-[220px]">
                                {c.cargoDescription || '—'}
                              </div>
                              {Number(c.packageCount) > 0 && (
                                <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                  {Number(c.packageCount).toLocaleString('vi-VN')} {c.packageType || 'kiện'}
                                </div>
                              )}
                            </td>

                            {/* Trọng lượng Gross */}
                            <td className="py-3.5 px-4 align-middle text-right tabular-nums">
                              <div className="font-semibold text-slate-900">
                                {formatWeight(c.grossWeightKg)}
                              </div>
                              {Number(c.netWeightKg) > 0 && (
                                <div className="text-xs text-slate-500 mt-0.5">
                                  Net: {Number(c.netWeightKg).toLocaleString('vi-VN')} kg
                                </div>
                              )}
                            </td>

                            {/* Loại hàng */}
                            <td className="py-3.5 px-4 align-middle">
                              {isReefer ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200 whitespace-nowrap">
                                  <span className="material-symbols-outlined text-[14px]">ac_unit</span>
                                  {c.tempRequired || 'Cont lạnh'}
                                </span>
                              ) : c.dgClass ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                                  <span className="material-symbols-outlined text-[14px]">warning</span>
                                  {c.dgClass}
                                </span>
                              ) : (
                                <span className="text-slate-600 text-xs font-medium">Hàng thường</span>
                              )}
                            </td>

                            {/* Vị trí bãi */}
                            <td className="py-3.5 px-4 align-middle">
                              {yardSlot ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-50 text-orange-800 border border-orange-200 text-xs font-semibold tabular-nums whitespace-nowrap">
                                  <span className="material-symbols-outlined text-[14px] text-orange-600">location_on</span>
                                  {yardSlot}
                                </span>
                              ) : (
                                <span className="text-xs text-slate-400">Chưa xếp bãi</span>
                              )}
                              {c.customsStatus && (
                                <div className="mt-1">
                                  <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                                    {c.customsStatus}
                                  </span>
                                </div>
                              )}
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: TỔNG HỢP THEO VẬN ĐƠN B/L */}
          {vesselDetailTab === 'bl' && (
            <div className="space-y-4">
              {selectedVesselBlGroups.map((bg, bIdx) => (
                <div
                  key={bg.blNumber || bIdx}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-slate-50/70 border-b border-slate-200">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center font-bold text-xs tabular-nums">
                        {bIdx + 1}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">Vận đơn (B/L):</span>
                      <strong className="text-sm font-bold text-blue-800 tabular-nums">
                        {bg.blNumber}
                      </strong>
                      {manifest.shippingLine && (
                        <span className="text-xs text-slate-500">· {manifest.shippingLine}</span>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-slate-600 tabular-nums">
                      {bg.containers.length} container
                      {bg.totalGrossWeight > 0 ? ` · ${bg.totalGrossWeight.toLocaleString('vi-VN')} kg` : ''}
                    </span>
                  </div>

                  {(bg.shipper || bg.consignee || routeText) && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 px-5 py-3.5 text-xs border-b border-slate-100">
                      {bg.shipper && (
                        <div>
                          <span className="text-[11px] font-semibold text-slate-500 block">Người gửi (Shipper)</span>
                          <strong className="text-slate-900 font-semibold block mt-0.5">{bg.shipper}</strong>
                        </div>
                      )}
                      {bg.consignee && (
                        <div>
                          <span className="text-[11px] font-semibold text-slate-500 block">Người nhận (Consignee)</span>
                          <strong className="text-slate-900 font-semibold block mt-0.5">{bg.consignee}</strong>
                        </div>
                      )}
                      {routeText && (
                        <div>
                          <span className="text-[11px] font-semibold text-slate-500 block">Tuyến vận chuyển</span>
                          <strong className="text-slate-800 font-semibold block mt-0.5">{routeText}</strong>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[13px]">
                      <thead>
                        <tr className="bg-slate-50/60 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[11px]">
                          <th className="py-2.5 px-5">Mã Container</th>
                          <th className="py-2.5 px-4">Loại</th>
                          <th className="py-2.5 px-4">Số Seal</th>
                          <th className="py-2.5 px-4">Hàng hóa</th>
                          <th className="py-2.5 px-5 text-right">Trọng lượng Gross</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bg.containers.map((c, cIdx) => (
                          <tr key={c.containerNumber || cIdx} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-5 font-bold text-slate-900 tabular-nums">
                              {c.containerNumber || '—'}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600 font-medium">
                              {c.isoType || c.containerType || '—'}
                            </td>
                            <td className="py-2.5 px-4 text-slate-700 tabular-nums">
                              {c.sealNumber || '—'}
                            </td>
                            <td className="py-2.5 px-4 text-slate-700 truncate max-w-xs">
                              {c.cargoDescription || '—'}
                            </td>
                            <td className="py-2.5 px-5 text-right font-semibold text-slate-900 tabular-nums">
                              {formatWeight(c.grossWeightKg)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: THÔNG TIN TÀU & CẦU BẾN (chỉ hiển thị dữ liệu thực tế có trong hệ thống) */}
          {vesselDetailTab === 'vessel' && (
            <div
              className={`grid grid-cols-1 gap-4 ${
                vesselCardsCount >= 3 ? 'md:grid-cols-3' : vesselCardsCount === 2 ? 'md:grid-cols-2' : ''
              }`}
            >
              {vesselIdentityRows.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 shadow-2xs">
                  <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2 border-b border-slate-100 pb-2.5">
                    <span className="material-symbols-outlined text-blue-600 text-[18px]">directions_boat</span>
                    <span>Định danh tàu</span>
                  </h4>
                  <dl className="space-y-2.5 text-[13px]">
                    {vesselIdentityRows.map((row) => (
                      <div key={row.label} className="flex justify-between gap-3 py-1 border-b border-slate-50 last:border-0">
                        <dt className="text-slate-500">{row.label}</dt>
                        <dd className="font-semibold text-slate-900 text-right tabular-nums">{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {vesselSpecRows.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 shadow-2xs">
                  <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2 border-b border-slate-100 pb-2.5">
                    <span className="material-symbols-outlined text-teal-600 text-[18px]">straighten</span>
                    <span>Thông số kỹ thuật</span>
                  </h4>
                  <dl className="space-y-2.5 text-[13px]">
                    {vesselSpecRows.map((row) => (
                      <div key={row.label} className="flex justify-between gap-3 py-1 border-b border-slate-50 last:border-0">
                        <dt className="text-slate-500">{row.label}</dt>
                        <dd className="font-semibold text-slate-900 text-right tabular-nums">{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {berthScheduleRows.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 shadow-2xs">
                  <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2 border-b border-slate-100 pb-2.5">
                    <span className="material-symbols-outlined text-amber-600 text-[18px]">anchor</span>
                    <span>Cầu bến &amp; Lịch trình</span>
                  </h4>
                  <dl className="space-y-2.5 text-[13px]">
                    {berthScheduleRows.map((row) => (
                      <div key={row.label} className="flex justify-between gap-3 py-1 border-b border-slate-50 last:border-0">
                        <dt className="text-slate-500">{row.label}</dt>
                        <dd className="font-semibold text-slate-900 text-right tabular-nums">{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col sm:flex-row justify-between items-center gap-3 px-6 py-4 border-t border-slate-200 bg-white shrink-0 print:hidden">
          <div className="text-xs text-slate-500 tabular-nums">
            {manifest.manifestNumber && (
              <>
                Bản khai: <strong className="text-slate-800 font-semibold">{manifest.manifestNumber}</strong>
                {manifest.vesselName ? ' · ' : ''}
              </>
            )}
            {manifest.vesselName && (
              <>
                Tàu <strong className="text-slate-800 font-semibold">{manifest.vesselName}</strong>
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {!isApproved && onOpenYardPlanning && (
              <button
                type="button"
                onClick={() => {
                  onClose()
                  onOpenYardPlanning(manifest)
                }}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold text-xs shadow-2xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">grid_view</span>
                <span>Kiểm tra bãi &amp; Duyệt</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl font-semibold text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">print</span>
              <span>In bản khai</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-semibold text-xs transition-colors cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
