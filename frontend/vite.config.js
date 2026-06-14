import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // 以 /api 开头的请求，自动转发到后端（localhost:3001）
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
})
