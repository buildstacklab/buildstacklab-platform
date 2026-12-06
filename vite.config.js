import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const PDF_WORKER_SRC = resolve(import.meta.dirname, 'node_modules/pdfjs-dist/build/pdf.worker.min.js')

/**
 * Serves pdf.js's prebuilt worker from node_modules during dev/preview and emits it
 * into dist/ during production builds so we don't commit a 1MB generated bundle in git.
 */
function pdfJsWorkerPlugin() {
  const attachMiddleware = (middlewares) => {
    middlewares.use((req, res, next) => {
      if (req.url?.split('?')[0] === '/pdf.worker.min.js' && existsSync(PDF_WORKER_SRC)) {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
        res.end(readFileSync(PDF_WORKER_SRC))
        return
      }
      next()
    })
  }
  return {
    name: 'pdfjs-worker-asset',
    configureServer(server) {
      attachMiddleware(server.middlewares)
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares)
    },
    generateBundle() {
      if (!existsSync(PDF_WORKER_SRC)) {
        throw new Error(`Missing pdf.js worker asset at ${PDF_WORKER_SRC}`)
      }
      this.emitFile({
        type: 'asset',
        fileName: 'pdf.worker.min.js',
        source: readFileSync(PDF_WORKER_SRC),
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), pdfJsWorkerPlugin()],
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
