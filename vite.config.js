import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: true,
    watch: {
      ignored: [
        '**/problem-service/**',
        '**/learner/**',
        '**/data/**',
        '**/*.db',
        '**/*.mv.db',
        '**/*.lock.db',
        '**/*.trace.db',
        '**/target/**',
        '**/dist/**',
        '**/.buildstacklab/**',
      ],
    },
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/v3/api-docs': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/swagger-ui': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
})
