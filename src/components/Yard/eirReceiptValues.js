export const receiptWeight = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null
export const formatReceiptWeight = value => value === null ? '—' : `${value.toLocaleString('vi-VN')} kg`
export const receiptTime = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('vi-VN') : '—'
