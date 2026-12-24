// Runs on the audio thread: hands 32 ms frames straight to the voice worker, so a busy page can't drop audio.
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void

registerProcessor('beyond-mic', class extends AudioWorkletProcessor {
  frame = new Float32Array(512)
  filled = 0
  worker?: MessagePort
  constructor() {
    super()
    this.port.onmessage = ({ ports }: MessageEvent) => { this.worker = ports[0] }
  }
  process([[samples]]: Float32Array[][]) {
    if (!samples || !this.worker) return true
    this.frame.set(samples, this.filled)
    this.filled += samples.length
    if (this.filled === this.frame.length) {
      this.worker.postMessage(this.frame, [this.frame.buffer])
      this.frame = new Float32Array(512)
      this.filled = 0
    }
    return true
  }
})
