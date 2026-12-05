import apiClient from './apiClient'
import { compressImageToDataUrl } from './yardIncidentService'

async function toDataUrl(fileOrDataUrl) {
  if (typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('data:image/')) {
    return fileOrDataUrl
  }
  return compressImageToDataUrl(fileOrDataUrl)
}

export const aiVisionService = {
  /**
   * AI IDP: Quét ảnh chứng từ ePort (B/L, eDO, Booking Note, Tờ khai Hải quan, Cà vẹt, GPLX)
   * và trích xuất tự động các trường kèm kiểm tra ISO 6346 & cảnh báo hết hạn.
   */
  async extractDocument(fileOrDataUrl, docType = 'AUTO') {
    const imageBase64 = await toDataUrl(fileOrDataUrl)
    const res = await apiClient.post('/ai/extract-document', { imageBase64, docType }, { timeout: 25000 })
    return res.data?.data
  },

  /**
   * AI Giám định vỏ Container & Seal hỗ trợ lập biên bản EIR tự động.
   */
  async inspectContainerCondition(fileOrDataUrl, { expectedContainerNo = '', expectedSealNo = '' } = {}) {
    const imageBase64 = await toDataUrl(fileOrDataUrl)
    const res = await apiClient.post(
      '/ai/inspect-container-condition',
      { imageBase64, expectedContainerNo, expectedSealNo },
      { timeout: 25000 }
    )
    return res.data?.data
  },
}

export default aiVisionService
