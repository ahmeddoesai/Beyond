import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { sherpaOnnx } from './src/ai/handsfree/sherpa.vite.ts'

// Permit Vite's local React refresh script, without relaxing the production policy.
const nonce = randomUUID()

// One source of truth: the production headers Cloudflare serves from public/_headers.
const headers: Record<string, string> = Object.fromEntries(
  readFileSync(new URL('./public/_headers', import.meta.url), 'utf8').split('\n')
    .filter((line) => /^\s+[\w-]+:/.test(line))
    .map((line) => [line.slice(0, line.indexOf(':')).trim(), line.slice(line.indexOf(':') + 1).trim()]),
)
if (!headers['Content-Security-Policy']?.includes("script-src 'self'")) throw new Error('public/_headers must set a Content-Security-Policy')
export default defineConfig(({ command }) => ({
  html: command === 'serve' ? { cspNonce: nonce } : {},
  plugins: [react()],
  // Speech recognition runs in a worker: built with the worker's plugins, and pre-bundled in development.
  worker: { plugins: () => [sherpaOnnx()] },
  optimizeDeps: {
    include: ['wasm-nodejs', 'kws', 'vad', 'asr'].map((part) => `sherpa-onnx/sherpa-onnx-${part}.js`),
    rolldownOptions: { plugins: [sherpaOnnx()] },
  },
  server: { headers: {
    ...headers,
    'Content-Security-Policy': headers['Content-Security-Policy'].replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`),
  } },
  preview: { headers },
  test: { include: ['src/**/*.test.ts'] },
}))
