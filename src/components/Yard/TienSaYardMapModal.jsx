import React from 'react'
import TienSaMap from '../../features/yard-design/TienSaMap'
import '../../features/yard-design/TienSaMap.css'
import tienSaLayout from '../../features/yard-design/tienSaLayout.json'

/**
 * Modal Bản Đồ Bãi Cảng Tiên Sa dùng chung cho toàn bộ ứng dụng
 * (Trang Bản Đồ Bãi, Duyệt Tàu & Phân Bổ Bãi, Sơ Đồ Phân Khu Chọn Block, Đổi Vị Trí Container).
 * Đảm bảo 100% đồng nhất giao diện, thanh công cụ và mật độ bãi giữa mọi màn hình.
 */
export default function TienSaYardMapModal({
  isOpen = true,
  onClose,
  title = 'Bản Đồ Bãi Cảng Tiên Sa',
  badge = 'Sơ đồ toàn cảng Tiên Sa',
  subtitle = 'Bấm vào từng Block trên bản đồ để mở mặt bằng Bay × Row.',
  headerActions = null,
  topContent = null,
  selectedCode,
  onSelectArea,
  highlightBlocks = null,
  inventory = null,
  blockDensity = null,
  layout = tienSaLayout,
  zIndexClass = 'z-[95]',
  children = null,
}) {
  if (!isOpen) return null

  return (
    <div
      className={`fixed inset-0 bg-carbon/80 backdrop-blur-md ${zIndexClass} flex items-center justify-center p-2 sm:p-4`}
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white w-full max-w-6xl max-h-[96vh] rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xl border border-slate-200 overflow-y-auto animate-in zoom-in-95 duration-150 font-sans">
        {/* Header đồng nhất */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-orange-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <span className="material-symbols-outlined text-xl">map</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 font-heading truncate">
                  {title}
                </h3>
                {badge && (
                  <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                    {badge}
                  </span>
                )}
              </div>
              {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer transition shrink-0"
              title="Đóng bản đồ bãi"
            >
              <span className="material-symbols-outlined text-base">close</span>
            </button>
          </div>
        </div>

        {/* Nội dung bổ sung trên bản đồ (VD: Vị trí cont hiện tại hoặc danh sách Block ĐT) */}
        {topContent}

        {/* Khung Bản Đồ Bãi đồng nhất với /yard */}
        <div className="yard-design-preview rounded-2xl overflow-hidden border border-slate-200 shadow-inner bg-slate-50">
          {children || (
            <TienSaMap
              layout={layout}
              selectedCode={selectedCode}
              inventory={inventory}
              blockDensity={blockDensity}
              onSelectArea={onSelectArea}
              highlightBlocks={highlightBlocks}
            />
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-semibold cursor-pointer transition shadow-xs"
          >
            Đóng Bản Đồ Bãi
          </button>
        </div>
      </div>
    </div>
  )
}
