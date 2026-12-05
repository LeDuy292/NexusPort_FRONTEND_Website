import { useState, useMemo } from 'react'
import { zoneViolation } from '../../features/yard-design/zoneRules'
import TienSaYardMapModal from './TienSaYardMapModal'
import tienSaLayout from '../../features/yard-design/tienSaLayout.json'

// Định nghĩa 7 Phân Khu Chuẩn Cảng Tiên Sa (Zone A ➔ G)
export const TIEN_SA_ZONES = [
  {
    code: 'A',
    label: 'Khu A',
    subtitle: 'Sau cầu 4–5',
    blockCount: 4,
    blockPrefix: 'A',
    description: 'Bãi gần cầu 4–5 (A01–A04 ưu tiên hàng xuất)',
    defaultTag: 'Hàng Xuất Gần Cầu 4–5'
  },
  {
    code: 'B',
    label: 'Khu B',
    subtitle: 'Bãi container 1',
    blockCount: 4,
    blockPrefix: 'B',
    description: 'B01–B02 sát mép nước cầu 1 (Xuất); B03–B04 bãi trong (Nhập)',
    defaultTag: 'B01–B02 Xuất Cầu 1 · B03–B04 Nhập'
  },
  {
    code: 'C',
    label: 'Khu C',
    subtitle: 'Bãi container 2',
    blockCount: 10,
    blockPrefix: 'C',
    description: 'C01–C03 gần cầu 2 (Xuất); C04–C10 bãi trong (Nhập)',
    defaultTag: 'C01–C03 Xuất Cầu 2 · C04–C10 Nhập'
  },
  {
    code: 'D',
    label: 'Khu D',
    subtitle: 'Bãi cont lạnh (Reefer)',
    blockCount: 2,
    blockPrefix: 'D',
    description: 'Bãi chuyên dụng container lạnh có trụ cắm điện 380V/440V',
    defaultTag: 'Khu Cont Lạnh (D01–D02)'
  },
  {
    code: 'E',
    label: 'Khu E',
    subtitle: 'Bãi tổng hợp 1',
    blockCount: 4,
    blockPrefix: 'E',
    description: 'Bãi tổng hợp và phân loại hàng nguy hiểm (DG)',
    defaultTag: 'Bãi Tổng Hợp & DG'
  },
  {
    code: 'F',
    label: 'Khu F',
    subtitle: 'Bãi tổng hợp 2',
    blockCount: 4,
    blockPrefix: 'F',
    description: 'Bãi hàng nhập gần cổng Gate 1 giao nhận xe ngoài',
    defaultTag: 'Hàng Nhập Gần Cổng 1'
  },
  {
    code: 'G',
    label: 'Khu G',
    subtitle: 'Bãi tổng hợp 3',
    blockCount: 4,
    blockPrefix: 'G',
    description: 'Bãi container rỗng và lưu kho phụ trợ',
    defaultTag: 'Bãi Cont Rỗng'
  }
]

export default function YardZoneBlockSelectorModal({
  isOpen,
  onClose,
  container,
  currentSlot,
  onSelectBlock,
}) {
  const currentBlockCode = useMemo(() => {
    if (!currentSlot) return ''
    const match = /^[A-G]\d{2}/i.exec(currentSlot.trim())
    return match ? match[0].toUpperCase() : currentSlot.split(/[-.]/)[0].trim().toUpperCase()
  }, [currentSlot])

  // Quy tắc phân khu: cont lạnh chỉ vào khu lạnh, cont thường không vào khu lạnh
  const [zoneWarning, setZoneWarning] = useState('')
  const allBlocks = useMemo(() => {
    const rawAreas = tienSaLayout.areas || tienSaLayout.blocks || []
    return rawAreas.map((a) => {
      const code = a.code || a.blockCode
      const rows = a.planning?.rows || 6
      const tiers = a.planning?.tiers || 4
      const modules = a.planning?.bayModules || 28
      return {
        blockCode: code,
        code,
        zone: a.zone || code[0],
        zonePrefix: code[0],
        bayModules: modules,
        maxRows: rows,
        maxTiers: tiers,
        capacity: modules * rows * tiers,
        planning: a.planning || { bayModules: modules, rows, tiers },
      }
    })
  }, [])

  const currentSlotDisplay = useMemo(() => {
    if (!currentSlot) {
      return {
        text: 'Chưa xếp vị trí bãi',
        posCode: 'CHƯA GÁN',
        tag: 'Chờ phân bổ',
      }
    }
    const parts = currentSlot.split(/[-.]/)
    const b = parts[0] || 'A01'
    const bay = parts[1] || '01'
    const row = parts[2] ? parts[2].replace(/[^0-9]/g, '') : '01'
    const tier = parts[3] ? parts[3].replace(/[^0-9]/g, '') : '1'

    const isRf = container?.isReefer || /RF|RH/.test(container?.isoType || container?.containerType || '')
    const exportBlocks = ['A01', 'A02', 'A03', 'A04', 'B01', 'B02', 'C01', 'C02', 'C03']
    const isExp = exportBlocks.includes(b)
    const tag = isRf ? 'Khu Cont Lạnh (D01–D02)' : isExp ? 'Hàng Xuất (Gần Cầu Tàu)' : 'Hàng Nhập (Bãi Trong)'

    return {
      text: `Block ${b} · Bay ${Number(bay)} · Tầng ${tier} · Hàng ${Number(row)}`,
      posCode: `POS: ${currentSlot}`,
      tag,
    }
  }, [currentSlot, container])

  if (!isOpen) return null

  const contNo = container?.containerNumber || container?.containerId || ''

  const handleOpenBlock = (blockCode) => {
    const target = allBlocks.find((b) => b.blockCode === blockCode) || {
      blockCode,
      code: blockCode,
      planning: { bayModules: 28, rows: 6, tiers: 4 },
    }
    const violation = zoneViolation(container, target.blockCode || target.code || blockCode)
    if (violation) {
      setZoneWarning(violation)
      return
    }
    setZoneWarning('')
    onSelectBlock?.(target)
  }

  return (
    <TienSaYardMapModal
      isOpen={isOpen}
      zIndexClass="z-[110]"
      onClose={onClose}
      title={contNo ? `Bản Đồ Bãi Cảng Tiên Sa · Cont ${contNo}` : 'Bản Đồ Bãi Cảng Tiên Sa'}
      badge={currentSlotDisplay.tag}
      subtitle="Bấm trực tiếp vào bất kỳ Block nào trên bản đồ để mở sơ đồ Bay × Row và chọn vị trí mới."
      headerActions={
        currentBlockCode ? (
          <button
            type="button"
            onClick={() => handleOpenBlock(currentBlockCode)}
            className="px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition flex items-center gap-1.5 shadow-2xs"
          >
            <span className="material-symbols-outlined text-sm">grid_view</span>
            <span>Mở Block {currentBlockCode} →</span>
          </button>
        ) : null
      }
      topContent={
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-semibold text-slate-500">Vị trí hiện tại:</span>
              <span className="font-mono font-bold text-slate-900">{currentSlotDisplay.text}</span>
              <span className="font-mono text-[11px] text-slate-500">({currentSlotDisplay.posCode})</span>
            </div>
          </div>
          {zoneWarning && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-800">
              {zoneWarning}
            </div>
          )}
        </div>
      }
      selectedCode={currentBlockCode}
      highlightBlocks={
        currentBlockCode
          ? { [currentBlockCode]: { count: 1, badgeText: 'Hiện tại' } }
          : null
      }
      onSelectArea={(area) => handleOpenBlock(area.code)}
    />
  )
}
