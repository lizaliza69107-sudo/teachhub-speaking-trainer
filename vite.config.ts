// @ts-nocheck — server/createApi.mjs is plain Node ESM used only in configureServer.
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** Mount Express /api routes inside Vite so `npm run dev` serves UI + voice minting. */
function teachhubApiPlugin() {
  return {
    name: 'teachhub-api',
    async configureServer(server) {
      const { createApiApp } = await import('./server/createApi.mjs')
      const api = createApiApp()
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/')) {
          api(req, res, next)
          return
        }
        next()
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), teachhubApiPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
})
