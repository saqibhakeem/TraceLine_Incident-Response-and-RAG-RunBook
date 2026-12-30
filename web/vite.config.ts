import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // Inlined fonts would be blocked by the Content-Security-Policy in vercel.json
  build: { assetsInlineLimit: 0 },
  server: {
    port: 5173,
  },
})
