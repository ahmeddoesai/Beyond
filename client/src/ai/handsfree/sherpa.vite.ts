import type { Plugin } from 'vite'

// The parts of Node's path module the runtime uses on its in-memory files.
const PATH = `(() => {
  const resolve = (...parts) => {
    const out = []
    for (const part of parts.slice(Math.max(0, parts.findLastIndex(p => p.startsWith('/')))).join('/').split('/')) {
      if (part === '..') out.pop()
      else if (part && part !== '.') out.push(part)
    }
    return '/' + out.join('/')
  }
  const join = (...parts) => { const path = parts.join('/'); return path.startsWith('/') ? resolve(path) : resolve(path).slice(1) || '.' }
  return {
    join, normalize: join, isAbsolute: p => p.startsWith('/'), dirname: p => join(p, '..'), basename: p => resolve(p).split('/').at(-1),
    posix: { resolve, relative: (from, to) => resolve(to).slice(resolve(from).length).replace(/^\\//, '') },
  }
})()`

const RAW_FILES = 'if(!ENVIRONMENT_IS_NODE){throw new Error("NODERAWFS is currently only supported on Node.js environment.")}'
const RAW_FILES_LOOP = 'for(var _key in NODERAWFS){FS[_key]=_wrapNodeError(NODERAWFS[_key])}'
const NODE_ONLY = /if \(typeof process == 'object' && typeof process\.versions == 'object' &&\s+typeof process\.versions\.node == 'string'\) \{\s+module\.exports/

/**
 * sherpa-onnx is published for Node: it reads model files from disk and exports nothing elsewhere. This makes the
 * pinned version keep its files in memory. It stops the build if an update changes the code it relies on.
 */
export function sherpaOnnx(): Plugin {
  return {
    name: 'beyond:sherpa-onnx',
    transform: {
      filter: { id: /sherpa-onnx-(?:wasm-nodejs|kws|vad|asr)\.js$/ },
      handler(code, id) {
        const swap = (from: string | RegExp, to: string) => {
          if (code.split(from).length !== 2) throw new Error(`sherpa-onnx changed: update sherpa.vite.ts (${id})`)
          code = code.replace(from, () => to)
        }
        if (id.endsWith('nodejs.js')) {
          swap('require("path")', PATH)
          swap(RAW_FILES, '')
          swap(RAW_FILES_LOOP, '')
        } else swap(NODE_ONLY, '{ module.exports')
        return { code, map: null }
      },
    },
  }
}
