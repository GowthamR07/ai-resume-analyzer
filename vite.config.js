import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // Forward every /api/* request from the Vite dev server (port 5173)
      // to the Express backend (port 5001, set by backend/.env PORT=5001).
      // This removes the need to set VITE_API_BASE_URL during local dev.
      '/api': {
        target: 'http://localhost:5001',
        changeOrigin: true,
      },
    },
  },
})
