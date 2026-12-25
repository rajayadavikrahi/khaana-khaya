import type { LanguageConfig } from "../../config/languages";
import { limits } from "../../config/limits";
import { fixedLines, type FixedLines } from "../../config/scripts";
import type { EndReason, ServerMessage } from "../../shared/call-protocol";
import { isSttLanguageCode, openListener, type Listener } from "../sarvam/listener";
import type { Speaker } from "../sarvam/speaker";
import { teleManas } from "../../config/helplines";
import { scoreReply } from "../bahana/meter";
import { generateReply, type ChatTurn } from "./brain";
import { costInr, emptyUsage, type Usage } from "./cost";
import { mummySystemPrompt, openerInstruction } from "./prompts";

/**
 * One live call: browser mic → Saaras → Sarvam 105B → sentence splitter → voice → browser.
 *
 * Turn-taking is half-duplex for now: the browser stops sending audio while
 * Mummy speaks and tells us when playback is done, because phone speakers echo
 * into the mic. Barge-in arrives in Step 5 once it is tuned on real calls.
 */
export type CallTransport = {
  json(msg: ServerMessage): void;
  audio(pcm: Uint8Array): void;
  close(code: number, reason: string): void;
};

export type CallSummary = {
  mode: "demo" | "user";
  language: string;
  endReason: EndReason;
  durationSeconds: number;
  userTurns: number;
  /** User's last word (VAD speech end minus the silence window) to Mummy's first audio frame, per reply. */
  replyLatenciesMs: number[];
  medianReplyLatencyMs: number | null;
  usage: Usage;
  costInr: number;
  voiceFailed: boolean;
};

type State = "starting" | "speaking" | "waiting_playback" | "listening" | "thinking" | "ended";

export type CallSessionOptions = {
  mode: "demo" | "user";
  language: LanguageConfig;
  nickname: string | null;
  maxSeconds: number;
  openSpeaker: () => Promise<Speaker>;
  voiceKind: "cloned" | "stock";
  transport: CallTransport;
  onEnd: (summary: CallSummary) => void;
};

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return Math.round(s[Math.floor((s.length - 1) / 2)] ?? 0);
}

export class CallSession {
  private state: State = "starting";
  private readonly startedAt = performance.now();
  private listener: Listener | null = null;
  private speaker: Speaker | null = null;
  private voiceFailed = false;
  private readonly turns: ChatTurn[] = [];
  private readonly usage = emptyUsage();
  private readonly latencies: number[] = [];
  private userTurns = 0;
  private speechEndedAt: number | null = null;
  private readonly abort = new AbortController();
  private timers: ReturnType<typeof setTimeout>[] = [];
  private wrapUpDue = false;
  /** Once on, the meter, jokes and (later) dodge counting stay off for the rest of the call. */
  private gentle = false;
  private readonly lines: FixedLines;

  /** Read through a getter so TypeScript doesn't narrow it across awaits. */
  private get ended(): boolean {
    return this.state === "ended";
  }

  constructor(private readonly opts: CallSessionOptions) {
    const lines = fixedLines[opts.language.id as keyof typeof fixedLines];
    if (!lines) throw new Error(`No fixed lines for language ${opts.language.id}`);
    this.lines = lines;
    this.turns.push({ role: "system", content: mummySystemPrompt({ language: opts.language, nickname: opts.nickname, demo: opts.mode === "demo" }) });
  }

  /** Opens the sockets, speaks the fixed AI line, then Mummy's first question. */
  async start(): Promise<void> {
    const { language } = this.opts;
    if (!isSttLanguageCode(language.sttCode)) throw new Error(`Unsupported STT language ${language.sttCode}`);
    const sttCode = language.sttCode;

    // Start the opener while the sockets open, so she speaks as soon as possible.
    const openerTurns: ChatTurn[] = [...this.turns, { role: "user", content: openerInstruction }];
    const openerSentences: string[] = [];
    const opener = generateReply({ turns: openerTurns, onSentence: (s) => openerSentences.push(s), signal: this.abort.signal });

    const [listener, speaker] = await Promise.allSettled([
      openListener({
        languageCode: sttCode,
        events: {
          onPartial: (text) => this.state === "listening" && text && this.opts.transport.json({ t: "you_partial", text }),
          onSpeechEnd: () => {
            if (this.state === "listening") this.speechEndedAt = performance.now();
          },
          onFinal: (text) => void this.onUserFinal(text),
          onFatal: (reason) => {
            if (this.state !== "ended") {
              console.error(`[call] listener failed: ${reason}`);
              void this.end("error");
            }
          },
        },
      }),
      this.opts.openSpeaker(),
    ]);
    if (listener.status === "rejected") {
      speaker.status === "fulfilled" && speaker.value.close();
      throw new Error(`Could not open the listener: ${String(listener.reason)}`);
    }
    this.listener = listener.value;
    if (speaker.status === "fulfilled") this.speaker = speaker.value;
    else this.markVoiceDown(speaker.reason);

    this.opts.transport.json({ t: "connected", maxSeconds: this.opts.maxSeconds, voice: this.opts.voiceKind });

    const wrapAt = (this.opts.maxSeconds - limits.call.wrapUpBeforeEndSeconds) * 1000;
    this.timers.push(setTimeout(() => this.onWrapUpDue(), wrapAt));
    this.timers.push(setTimeout(() => void this.end("time_up"), (this.opts.maxSeconds + 10) * 1000));

    this.state = "speaking";
    // Fixed by code, never skipped, never generated.
    await this.say(this.lines.aiDisclosure);
    const first = await opener;
    this.addLlmUsage(first);
    const openerText = first.failed ? [this.lines.safeFallback] : openerSentences;
    for (const s of openerText) await this.say(s);
    this.turns.push({ role: "assistant", content: openerText.join(" ") });
    this.finishSpeaking();
  }

  /** Microphone audio from the browser. Ignored unless we are listening. */
  onClientAudio(pcm: Uint8Array): void {
    if (this.state !== "listening" || !this.listener) return;
    this.usage.sttSeconds += pcm.byteLength / 2 / limits.audio.sampleRate;
    this.listener.sendPcm(pcm);
  }

  onPlaybackDone(): void {
    if (this.state !== "waiting_playback") return;
    if (this.wrapUpDue) {
      void this.wrapUp();
      return;
    }
    this.state = "listening";
    this.speechEndedAt = null;
    this.opts.transport.json({ t: "listening" });
  }

  hangup(): void {
    void this.end("hangup");
  }

  /** The browser socket closed. */
  disconnected(): void {
    void this.end("hangup", { notify: false });
  }

  private async onUserFinal(text: string): Promise<void> {
    const said = text.trim();
    if (this.state !== "listening" || said.length === 0) return;
    this.state = "thinking";
    this.userTurns += 1;
    // Sarvam's speech_end fires after the silence window, so the caller's last word was that much earlier.
    const t0 = (this.speechEndedAt ?? performance.now()) - limits.call.silenceWindowMs;
    this.opts.transport.json({ t: "you_final", text: said });
    this.opts.transport.json({ t: "thinking" });
    this.turns.push({ role: "user", content: said });

    // Bahana Meter runs alongside the reply, so it adds no delay.
    const lastAsked = [...this.turns].reverse().find((t) => t.role === "assistant")?.content ?? "Khaana khaya?";
    void this.runMeter(lastAsked, said);

    // Speak each sentence as soon as it's complete, in order.
    let chain = Promise.resolve();
    let firstAudioLogged = false;
    const spoken: string[] = [];
    const result = await generateReply({
      turns: this.turns,
      signal: this.abort.signal,
      onSentence: (s) => {
        chain = chain.then(async () => {
          if (this.ended) return;
          this.state = "speaking";
          await this.say(s, () => {
            if (!firstAudioLogged) {
              firstAudioLogged = true;
              this.latencies.push(performance.now() - t0);
            }
          });
          spoken.push(s);
        });
      },
    });
    await chain;
    if (this.ended) return;
    this.addLlmUsage(result);
    if (result.failed) {
      this.state = "speaking";
      await this.say(this.lines.safeFallback, () => {
        if (!firstAudioLogged) {
          firstAudioLogged = true;
          this.latencies.push(performance.now() - t0);
        }
      });
      spoken.push(this.lines.safeFallback);
    }
    // Only what was actually said goes into the history.
    this.turns.push({ role: "assistant", content: spoken.join(" ") });
    this.finishSpeaking();
  }

  /** Sends one sentence: caption first, then audio. Falls back to captions only if the voice fails. */
  private async say(text: string, onFirstAudio?: () => void): Promise<void> {
    if (this.state === "ended") return;
    const sampleRate = this.speaker?.sampleRate ?? 22_050;
    this.opts.transport.json({ t: "speak_start", text, sampleRate });
    if (!this.speaker || this.voiceFailed) return;
    this.usage.ttsChars += text.length;
    let first = true;
    try {
      await this.speaker.speak(text, (pcm) => {
        if (this.state === "ended") return;
        if (first) {
          first = false;
          onFirstAudio?.();
        }
        this.opts.transport.audio(pcm);
      });
    } catch (err) {
      this.markVoiceDown(err);
    }
  }

  private finishSpeaking(): void {
    if (this.state === "ended") return;
    this.state = "waiting_playback";
    this.opts.transport.json({ t: "speak_end" });
  }

  private markVoiceDown(err: unknown): void {
    if (this.voiceFailed) return;
    this.voiceFailed = true;
    console.error(`[call] voice failed: ${err instanceof Error ? err.message : String(err)}`);
    this.opts.transport.json({ t: "notice", text: "Mummy's voice isn't working right now. You can still read her replies." });
  }

  private onWrapUpDue(): void {
    this.wrapUpDue = true;
    if (this.state === "listening") void this.wrapUp();
  }

  private async wrapUp(): Promise<void> {
    if (this.state === "ended") return;
    this.wrapUpDue = false;
    this.state = "speaking";
    await this.say(this.lines.timeUp);
    this.finishSpeaking();
    // Give the browser time to play the line, then end.
    this.timers.push(setTimeout(() => void this.end("time_up"), 6000));
  }

  private async runMeter(question: string, reply: string): Promise<void> {
    if (this.gentle) return;
    try {
      const r = await scoreReply({ question, reply });
      this.usage.prismTokens += r.inputTokens;
      if (this.ended || this.gentle) return;
      if (r.gentle) {
        this.gentle = true;
        // Steer every reply from now on. The rule is added by code, not chosen by the model.
        this.turns.push({
          role: "system",
          content:
            "The child may not be okay. From now on: no jokes, no teasing, no scolding about food. Be gentle and brief, say you care, and encourage them to talk to someone they trust. Do not give medical advice.",
        });
        this.opts.transport.json({ t: "gentle", helplineName: teleManas.name, numbers: [teleManas.shortNumber, teleManas.tollFree] });
        return;
      }
      this.opts.transport.json({ t: "meter", excuse: r.excuse, status: r.status });
    } catch (err) {
      // The meter is optional; the call goes on without it.
      console.error(`[call] meter failed: ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
    }
  }

  private addLlmUsage(r: { inputTokens: number; outputTokens: number }): void {
    this.usage.llmInputTokens += r.inputTokens;
    this.usage.llmOutputTokens += r.outputTokens;
  }

  private async end(reason: EndReason, opts: { notify: boolean } = { notify: true }): Promise<void> {
    if (this.state === "ended") return;
    this.state = "ended";
    this.abort.abort();
    for (const t of this.timers) clearTimeout(t);
    this.listener?.close();
    this.speaker?.close();
    if (opts.notify) {
      const text =
        reason === "time_up" ? "The call has ended." : reason === "error" ? "The call dropped on our side. Please try again in a few minutes." : "You hung up.";
      this.opts.transport.json({ t: "ended", reason, text });
      this.opts.transport.close(1000, reason);
    }
    const summary: CallSummary = {
      mode: this.opts.mode,
      language: this.opts.language.id,
      endReason: reason,
      durationSeconds: Math.round((performance.now() - this.startedAt) / 1000),
      userTurns: this.userTurns,
      replyLatenciesMs: this.latencies.map(Math.round),
      medianReplyLatencyMs: median(this.latencies),
      usage: { ...this.usage, sttSeconds: Math.round(this.usage.sttSeconds) },
      costInr: Number(costInr(this.usage).toFixed(3)),
      voiceFailed: this.voiceFailed,
    };
    this.opts.onEnd(summary);
  }
}
