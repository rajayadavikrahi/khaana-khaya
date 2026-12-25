/**
 * Plays streamed 16-bit PCM without gaps by scheduling each chunk right after
 * the previous one. Tracks sentence boundaries so a barge-in can report how
 * many sentences the user actually heard.
 */
export class PcmPlayer {
  private nextTime = 0;
  private readonly sources = new Set<AudioBufferSourceNode>();
  private ended = false;
  private readonly gain: GainNode;
  /** End time (ctx seconds) of the last chunk of each sentence in this turn. */
  private sentenceEnds: number[] = [];
  private current = -1;

  constructor(
    private readonly ctx: AudioContext,
    private readonly onDrained: () => void,
  ) {
    this.gain = ctx.createGain();
    this.gain.connect(ctx.destination);
  }

  /** A new sentence starts; its audio follows. */
  startSentence(): void {
    this.current += 1;
    this.sentenceEnds[this.current] = Math.max(this.ctx.currentTime, this.nextTime);
  }

  /** New turn: reset sentence counting. */
  newTurn(): void {
    this.sentenceEnds = [];
    this.current = -1;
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
    if (this.current >= 0) this.sentenceEnds[this.current] = this.nextTime;
    this.sources.add(src);
    src.onended = () => {
      this.sources.delete(src);
      this.checkDrained();
    };
  }

  /** Sentences of this turn whose audio has fully played. */
  heardSentences(): number {
    const now = this.ctx.currentTime;
    return this.sentenceEnds.filter((t) => t <= now).length;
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
    this.ended = false;
  }

  private checkDrained(): void {
    if (this.ended && this.sources.size === 0) {
      this.ended = false;
      this.onDrained();
    }
  }
}
