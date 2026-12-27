import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'PORT')
  const backend = 'http://127.0.0.1:' + (env.PORT || '3001')
  return {
    plugins: [react(), tailwindcss()],
    server: { proxy: { '/api': backend, '/mcp': backend } },
  }
})
