export const DENSITY_THRESHOLDS = { medium: 45, high: 90 }

export function getDensityTheme(info) {
  if (!info?.count) return null
  if (info.percent >= DENSITY_THRESHOLDS.high) {
    return { level: 'high', stroke: '#dc2626', badgeBg: '#dc2626', label: 'Mức cao (≥ 90%)' }
  }
  if (info.percent >= DENSITY_THRESHOLDS.medium) {
    return { level: 'medium', stroke: '#eab308', badgeBg: '#a16207', label: 'Cảnh báo (45% – dưới 90%)' }
  }
  return { level: 'low', stroke: '#166534', badgeBg: '#15803d', label: 'Ổn định (< 45%)' }
}

export function formatDensityPercent(percent) {
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(Number(percent) || 0)}%`
}
