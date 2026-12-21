// Bật tính năng Azure AI Vision OCR đọc chứng từ Hải quan & ePort.
// Có thể tắt nhanh bằng cách đặt VITE_ENABLE_AI_DOCUMENT_SCAN=false trong file .env của web.
export const AI_DOCUMENT_SCAN_ENABLED = import.meta.env.VITE_ENABLE_AI_DOCUMENT_SCAN !== 'false'
