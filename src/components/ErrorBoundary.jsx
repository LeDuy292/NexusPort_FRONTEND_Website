import React from 'react'

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo)
    const msg = error?.message || String(error || '')
    if (
      msg.includes('Failed to fetch dynamically imported module') ||
      msg.includes('error loading dynamically imported module') ||
      msg.includes('Importing a module script failed')
    ) {
      const storageKey = 'vite_chunk_preload_reload'
      const lastReload = sessionStorage.getItem(storageKey)
      if (!lastReload || Date.now() - Number(lastReload) > 10000) {
        sessionStorage.setItem(storageKey, String(Date.now()))
        window.location.reload()
      }
    }
  }

  render() {
    if (this.state.hasError) {
      const isChunkLoadError = Boolean(
        this.state.error?.message?.includes('Failed to fetch dynamically imported module') ||
        this.state.error?.message?.includes('error loading dynamically imported module') ||
        this.state.error?.message?.includes('Importing a module script failed')
      )

      return (
        <div style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#f8fafc',
          padding: '24px',
          fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
        }}>
          <div style={{
            maxWidth: '560px',
            width: '100%',
            backgroundColor: '#ffffff',
            borderRadius: '16px',
            boxShadow: '0 10px 25px -5px rgba(0,0,0,0.08)',
            padding: '32px',
            border: `1px solid ${isChunkLoadError ? '#fed7aa' : '#fee2e2'}`
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
              <div style={{
                width: '44px',
                height: '44px',
                borderRadius: '50%',
                backgroundColor: isChunkLoadError ? '#ffedd5' : '#fee2e2',
                color: isChunkLoadError ? '#ea580c' : '#dc2626',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '22px',
                fontWeight: 'bold'
              }}>
                {isChunkLoadError ? '🔄' : '!'}
              </div>
              <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#1e293b', margin: 0 }}>
                {isChunkLoadError ? 'Hệ thống vừa cập nhật phiên bản mới' : 'Hệ thống gặp sự cố hiển thị'}
              </h2>
            </div>
            <p style={{ fontSize: '14px', color: '#64748b', lineHeight: 1.6, marginBottom: '20px' }}>
              {isChunkLoadError
                ? 'Một bản cập nhật mới vừa được triển khai trên máy chủ. Trình duyệt của bạn đang lưu bộ nhớ đệm (cache) của bản cũ. Vui lòng bấm nút bên dưới để tải lại phiên bản mới nhất.'
                : 'Một lỗi tạm thời đã xảy ra trong quá trình kết xuất giao diện. Bạn có thể bấm nút bên dưới để tải lại hoặc trở về trang trước.'}
            </p>
            {this.state.error?.message && !isChunkLoadError && (
              <pre style={{
                padding: '12px',
                backgroundColor: '#f1f5f9',
                borderRadius: '8px',
                fontSize: '12px',
                color: '#b91c1c',
                overflowX: 'auto',
                marginBottom: '20px'
              }}>
                {this.state.error.message}
              </pre>
            )}
            <div style={{ display: 'flex', gap: '12px' }}>
              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{
                  flex: 1,
                  padding: '12px 18px',
                  backgroundColor: '#ea580c',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '10px',
                  fontWeight: 700,
                  fontSize: '14px',
                  cursor: 'pointer'
                }}
              >
                {isChunkLoadError ? 'Tải lại phiên bản mới (F5)' : 'Tải lại trang (F5)'}
              </button>
              <button
                type="button"
                onClick={() => { this.setState({ hasError: false, error: null }); window.location.href = '/' }}
                style={{
                  padding: '12px 18px',
                  backgroundColor: '#f1f5f9',
                  color: '#475569',
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  fontWeight: 600,
                  fontSize: '14px',
                  cursor: 'pointer'
                }}
              >
                Về Trang chủ
              </button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
