/**
 * Microphone AudioWorklet: takes the device's sample rate, averages it down to
 * 16 kHz mono, converts to 16-bit PCM and posts 100 ms frames (3,200 bytes).
 */
const TARGET_RATE = 16_000;
const FRAME_SAMPLES = 1_600;

class MicProcessor extends AudioWorkletProcessor {
  private readonly ratio = sampleRate / TARGET_RATE;
  private acc = 0;
  private accCount = 0;
  private pos = 0;
  private frame = new Int16Array(FRAME_SAMPLES);
  private filled = 0;
  private peak = 0;

  override process(inputs: Float32Array[][]): boolean {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      const s = channel[i] ?? 0;
      this.acc += s;
      this.accCount += 1;
      this.pos += 1;
      if (this.pos >= this.ratio) {
        this.pos -= this.ratio;
        const avg = this.acc / this.accCount;
        this.acc = 0;
        this.accCount = 0;
        const clamped = Math.max(-1, Math.min(1, avg));
        this.peak = Math.max(this.peak, Math.abs(clamped));
        this.frame[this.filled++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
        if (this.filled === FRAME_SAMPLES) {
          const out = this.frame;
          this.port.postMessage({ pcm: out.buffer, peak: this.peak }, [out.buffer]);
          this.frame = new Int16Array(FRAME_SAMPLES);
          this.filled = 0;
          this.peak = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor("kk-mic", MicProcessor);
