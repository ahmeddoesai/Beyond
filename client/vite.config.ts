import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { randomUUID } from 'node:crypto'

// Permit Vite's local React refresh script, without relaxing the production policy.
const nonce = randomUUID()

const headers = {
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
}
export default defineConfig(({ command }) => ({
  html: command === 'serve' ? { cspNonce: nonce } : {},
  plugins: [react()],
  server: { headers: {
    ...headers,
    'Content-Security-Policy': headers['Content-Security-Policy'].replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`),
  } },
  preview: { headers },
  test: { include: ['src/**/*.test.ts'] },
}))
