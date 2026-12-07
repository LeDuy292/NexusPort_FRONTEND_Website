// Bật/tắt các tính năng chưa hoàn thiện. AI đọc chứng từ đang được ẩn để xử lý sau.
// Bật lại bằng cách đặt VITE_ENABLE_AI_DOCUMENT_SCAN=true trong file .env của web.
export const AI_DOCUMENT_SCAN_ENABLED = import.meta.env.VITE_ENABLE_AI_DOCUMENT_SCAN === 'true'
