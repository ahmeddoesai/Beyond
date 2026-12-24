// The parts of sherpa-onnx (untyped) that voice.worker.ts uses.
declare module 'sherpa-onnx/sherpa-onnx-wasm-nodejs.js' {
  export interface Runtime { FS: { writeFile(path: string, data: Uint8Array): void; unlink(path: string): void } }
  export default function load(options: { wasmBinary: ArrayBuffer; print(line: string): void; printErr(line: string): void }): Promise<Runtime>
}
declare module 'sherpa-onnx/sherpa-onnx-kws.js' {
  export interface Stream { acceptWaveform(rate: number, samples: Float32Array): void; free(): void }
  interface Spotter {
    createStream(): Stream
    isReady(stream: Stream): boolean
    decode(stream: Stream): void
    getResult(stream: Stream): { keyword: string; timestamps: number[] }
  }
  const kws: { createKws(runtime: object, config: object): Spotter }
  export default kws
}
declare module 'sherpa-onnx/sherpa-onnx-vad.js' {
  interface Vad { acceptWaveform(samples: Float32Array): void; isEmpty(): boolean; pop(): void; isDetected(): boolean; reset(): void }
  const vad: { createVad(runtime: object, config: object): Vad }
  export default vad
}
declare module 'sherpa-onnx/sherpa-onnx-asr.js' {
  interface Stream { acceptWaveform(rate: number, samples: Float32Array): void; free(): void }
  class OfflineRecognizer {
    constructor(config: object, runtime: object)
    createStream(): Stream
    decode(stream: Stream): void
    getResult(stream: Stream): { text: string }
  }
  const asr: { OfflineRecognizer: typeof OfflineRecognizer }
  export default asr
}
