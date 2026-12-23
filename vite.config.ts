import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  define: {
    'import.meta.env.VITE_SHARED_PORTAL': JSON.stringify(
      process.env.VERCEL_ENV === 'production' && !!process.env.DATABASE_URL ? '1' : '0'
    )
  },
  plugins: [react()],
  server: {
    host: true,
    port: 3000,
    open: false
  }
})
