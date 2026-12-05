import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App.jsx'
import './index.css'
import { StoreProvider } from './store/index.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'

// Tự động reload khi có phiên bản build mới trên production (Vite chunk hash mismatch / 404 dynamic import)
window.addEventListener('vite:preloadError', () => {
  const storageKey = 'vite_chunk_preload_reload'
  const lastReload = sessionStorage.getItem(storageKey)
  if (!lastReload || Date.now() - Number(lastReload) > 10000) {
    sessionStorage.setItem(storageKey, String(Date.now()))
    window.location.reload()
  }
})

window.addEventListener('unhandledrejection', (event) => {
  const reason = event?.reason?.message || String(event?.reason || '')
  if (
    reason.includes('Failed to fetch dynamically imported module') ||
    reason.includes('error loading dynamically imported module') ||
    reason.includes('Importing a module script failed')
  ) {
    const storageKey = 'vite_chunk_preload_reload'
    const lastReload = sessionStorage.getItem(storageKey)
    if (!lastReload || Date.now() - Number(lastReload) > 10000) {
      sessionStorage.setItem(storageKey, String(Date.now()))
      window.location.reload()
    }
  }
})

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 30000,
    },
  },
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <StoreProvider>
          <App />
        </StoreProvider>
      </QueryClientProvider>
    </BrowserRouter>
  </ErrorBoundary>
)
