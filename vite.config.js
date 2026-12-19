import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('react-dom') || id.includes('react-router') || /[/\\]react[/\\]/.test(id)) return 'vendor-react'
          if (id.includes('lucide-react')) return 'vendor-icons'
          if (id.includes('socket.io-client') || id.includes('@microsoft/signalr') || id.includes('axios')) return 'vendor-network'
          if (id.includes('recharts') || id.includes('chart.js') || id.includes('d3-')) return 'vendor-charts'
          if (id.includes('xlsx') || id.includes('jspdf') || id.includes('html2canvas')) return 'vendor-export'
          return 'vendor-misc'
        },
      },
    },
  },
  server: {
    port: 5173,
    warmup: { clientFiles: ['./src/features/terminal-operations/TerminalOverview.jsx'] },
    proxy: {
      '/socket.io': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        ws: true,
      },
      // C# owns Booking/Gate/Identity; chuyển tiếp qua Backend Express (:3001) để tới C# Core Railway
      '/api/v1': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      // Chuyển tiếp /api/* (bao gồm cả /api/shipping) sang Backend Express (:3001)
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      // TypeScript Node Core (:4000) nếu có
      '/node-api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/node-api/, '/api/v1'),
      },
    },
  },
})
