import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { expect, it } from 'vitest'
import { sherpaOnnx } from './sherpa.vite'

const { transform } = sherpaOnnx() as unknown as { transform: { handler: (code: string, id: string) => { code: string } } }
const file = (part: string) => createRequire(import.meta.url).resolve(`sherpa-onnx/sherpa-onnx-${part}.js`)

it.each(['wasm-nodejs', 'kws', 'vad', 'asr'])('adapts the pinned sherpa-onnx-%s.js for the browser', part => {
  const { code } = transform.handler(readFileSync(file(part), 'utf8'), file(part))
  expect(code).not.toMatch(/require\("path"\)|NODERAWFS is currently only|process\.versions\.node == /)
})

it('stops the build when sherpa-onnx no longer looks as expected', () => {
  expect(() => transform.handler('module.exports = {}', file('kws'))).toThrow('sherpa-onnx changed')
})
