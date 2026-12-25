/**
 * Plays streamed 16-bit PCM without gaps by scheduling each chunk right after
 * the previous one. Calls `onDrained` once everything sent so far has played
 * and `markEnd()` has been called.
 */
export class PcmPlayer {
  private nextTime = 0;
  private readonly sources = new Set<AudioBufferSourceNode>();
  private ended = false;
  private readonly gain: GainNode;

  constructor(
    private readonly ctx: AudioContext,
    private readonly onDrained: () => void,
  ) {
    this.gain = ctx.createGain();
    this.gain.connect(ctx.destination);
  }

  /** Raw little-endian 16-bit mono PCM. */
  enqueue(bytes: ArrayBuffer, sampleRate: number): void {
    this.ended = false;
    const samples = new Int16Array(bytes, 0, Math.floor(bytes.byteLength / 2));
    if (samples.length === 0) return;
    const buffer = this.ctx.createBuffer(1, samples.length, sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) channel[i] = (samples[i] ?? 0) / 0x8000;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.gain);
    // A small lead on the first chunk absorbs network jitter.
    const start = Math.max(this.ctx.currentTime + 0.06, this.nextTime);
    src.start(start);
    this.nextTime = start + buffer.duration;
    this.sources.add(src);
    src.onended = () => {
      this.sources.delete(src);
      this.checkDrained();
    };
  }

  /** No more audio is coming for this turn. */
  markEnd(): void {
    this.ended = true;
    this.checkDrained();
  }

  get playing(): boolean {
    return this.sources.size > 0;
  }

  stop(): void {
    for (const s of this.sources) {
      s.onended = null;
      try {
        s.stop();
      } catch {
        // Already stopped.
      }
    }
    this.sources.clear();
    this.nextTime = 0;
  }

  private checkDrained(): void {
    if (this.ended && this.sources.size === 0) {
      this.ended = false;
      this.onDrained();
    }
  }
}
