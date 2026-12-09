import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    strictPort: true,
    proxy: Object.fromEntries(
      ['/api', '/demo', '/uploads'].map(path => [
        path, process.env.API_PROXY_TARGET ?? 'http://localhost:8080',
      ]),
    ),
  },
})
