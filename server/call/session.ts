import { teleManas } from "../../config/helplines";
import type { LanguageConfig } from "../../config/languages";
import { limits } from "../../config/limits";
import { fixedLines, type FixedLines } from "../../config/scripts";
import type { EndReason, ServerMessage } from "../../shared/call-protocol";
import { scoreReply } from "../bahana/meter";
import { openJson, sealJson } from "../crypto/seal";
import { redis } from "../redis";
import { isSttLanguageCode, openListener, type Listener } from "../sarvam/listener";
import type { Speaker } from "../sarvam/speaker";
import { generateReply, type ChatTurn, type ReplyResult } from "./brain";
import { costInr, emptyUsage, type Usage } from "./cost";
import { callResult, callWasDodge, excuseThreshold, type AnswerScore } from "./dodges";
import type { Mood } from "../../config/voices";
import { gentleRule, mummySystemPrompt, openerFor, splitMood, type CallContext, type ReminderKind } from "./prompts";
import { hardLimitBroken, soundsLikeGentle } from "./safety";
import { checkPlate, validPhotoDataUrl } from "./vision";
import { models } from "../../config/models";
import { toLatinIfNeeded } from "../sarvam/transliterate";

/**
 * One live call: browser mic → Saaras → Sarvam 105B → sentence splitter →
 * hard-limit filter → voice → browser.
 *
 * Turn-taking: the browser sends the mic only while Mummy listens, except when
 * it detects the user talking over her (barge-in). Then it stops her audio at
 * once and tells us how many sentences were actually heard; only those are
 * remembered. The AI disclosure line can't be interrupted or skipped.
 */
export type CallTransport = {
  json(msg: ServerMessage): void;
  audio(pcm: Uint8Array): void;
  close(code: number, reason: string): void;
};

export type CallMode = "demo" | "now" | "scheduled" | "test";

export type CallSummary = {
  callId: string;
  mode: CallMode;
  userId: string | null;
  language: string;
  voiceKind: "cloned" | "stock";
  endReason: EndReason;
  durationSeconds: number;
  userTurns: number;
  /** User's last word (VAD speech end minus the silence window) to Mummy's first audio frame, per reply. */
  replyLatenciesMs: number[];
  medianReplyLatencyMs: number | null;
  usage: Usage;
  visionCostInr: number;
  costInr: number;
  /** Cost of this segment only (a resumed call adds to the earlier segment). */
  spendInr: number;
  voiceFailed: boolean;
  answers: AnswerScore[];
  gentle: boolean;
  foodPhotoVerified: boolean;
  photoChecked: boolean;
  dodged: boolean;
  result: ReturnType<typeof callResult>;
  blockedSentences: number;
  /** How many of her lines were spoken in each mood. */
  moods: Record<Mood, number>;
  /** User and Mummy lines only, for the user's own history. Never call audio. */
  transcript: { who: "you" | "mummy"; text: string }[];
};

type State = "starting" | "ringing" | "speaking" | "waiting_playback" | "listening" | "thinking" | "ended";

export type OpenedVoice = { speaker: Speaker; kind: "cloned" | "stock"; notice?: string };

export type CallSessionOptions = {
  callId: string;
  mode: CallMode;
  userId: string | null;
  language: LanguageConfig;
  nickname: string | null;
  notes: string | null;
  /** How she talks (rhythm and her own phrases), ready for the prompt. */
  style?: string | null;
  reminderKind: ReminderKind | null;
  reminderLabel: string | null;
  addressAs?: "son" | "daughter" | "neutral";
  /** This moment's facts (time, today's calls, streak) for the prompt. */
  context?: CallContext | null;
  maxSeconds: number;
  /** Prepare while the phone rings; speak only after answer(). */
  waitForAnswer: boolean;
  openVoice: () => Promise<OpenedVoice>;
  transport: CallTransport;
  onEnd: (summary: CallSummary) => void;
  /** Continue a dropped call from its saved state. */
  resume?: CallSnapshot | null;
  /** Who may resume: the user, or for demo calls the caller's IP. */
  ownerIp?: string | null;
};

/** What a dropped call needs to continue on any server instance. Stored sealed in Redis for 10 minutes. */
export type CallSnapshot = {
  turns: ChatTurn[];
  transcript: CallSummary["transcript"];
  answers: AnswerScore[];
  latencies: number[];
  gentle: boolean;
  foodPhotoVerified: boolean;
  photoAsked: boolean;
  photosChecked: number;
  userTurns: number;
  elapsedSeconds: number;
  priorCostInr: number;
  blockedSentences: number;
  userId: string | null;
  ownerIp: string | null;
};

const snapshotKey = (callId: string) => `call:resume:${callId}`;
const snapshotTtl = 10 * 60;

export async function loadSnapshot(callId: string): Promise<CallSnapshot | null> {
  const sealed = await redis().get<string>(snapshotKey(callId));
  if (!sealed) return null;
  try {
    return openJson(sealed) as CallSnapshot;
  } catch {
    return null;
  }
}

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return Math.round(s[Math.floor((s.length - 1) / 2)] ?? 0);
}

const ringTimeoutMs = 45_000;
const quietNudgeMs = 12_000;

export class CallSession {
  private state: State = "starting";
  private readonly startedAt = performance.now();
  private listener: Listener | null = null;
  private speaker: Speaker | null = null;
  private voiceKind: "cloned" | "stock" = "stock";
  private voiceFailed = false;
  private readonly turns: ChatTurn[] = [];
  private readonly transcript: CallSummary["transcript"] = [];
  private readonly usage = emptyUsage();
  private visionCostInr = 0;
  private readonly latencies: number[] = [];
  private userTurns = 0;
  private speechEndedAt: number | null = null;
  private readonly callAbort = new AbortController();
  private turnAbort = new AbortController();
  private timers: ReturnType<typeof setTimeout>[] = [];
  private quietTimer: ReturnType<typeof setTimeout> | undefined;
  private wrapUpDue = false;
  private gentle = false;
  /** The mood the model tagged this reply with. */
  private turnMood: Mood = "calm";
  private moodCounts: Record<Mood, number> = { calm: 0, scold: 0, happy: 0 };
  private readonly answers: AnswerScore[] = [];
  private photoAsked = false;
  private photoAskPending = false;
  private photosChecked = 0;
  private foodPhotoVerified = false;
  private blockedSentences = 0;
  /** Sentences sent in the current speaking turn, in order, for barge-in. */
  private turnSentences: string[] = [];
  private turnInterrupted = false;
  private opener: Promise<ReplyResult> | null = null;
  private readonly resumed: boolean;
  private priorElapsed = 0;
  private priorCostInr = 0;
  private readonly openerSentences: string[] = [];
  private readonly lines: FixedLines;

  /** Read through a getter so TypeScript doesn't narrow it across awaits. */
  private get ended(): boolean {
    return this.state === "ended";
  }

  constructor(private readonly opts: CallSessionOptions) {
    const lines = fixedLines[opts.language.id as keyof typeof fixedLines];
    if (!lines) throw new Error(`No fixed lines for language ${opts.language.id}`);
    this.lines = lines;
    const snap = opts.resume ?? null;
    this.resumed = Boolean(snap);
    if (snap) {
      this.turns.push(...snap.turns);
      this.transcript.push(...snap.transcript);
      this.answers.push(...snap.answers);
      this.latencies.push(...snap.latencies);
      this.gentle = snap.gentle;
      this.foodPhotoVerified = snap.foodPhotoVerified;
      this.photoAsked = snap.photoAsked;
      this.photosChecked = snap.photosChecked;
      this.userTurns = snap.userTurns;
      this.priorElapsed = snap.elapsedSeconds;
      this.priorCostInr = snap.priorCostInr;
      this.blockedSentences = snap.blockedSentences;
      return;
    }
    this.turns.push({
      role: "system",
      content: mummySystemPrompt({
        language: opts.language,
        nickname: opts.nickname,
        demo: opts.mode === "demo",
        notes: opts.notes,
        style: opts.style ?? null,
        reminderKind: opts.reminderKind,
        reminderLabel: opts.reminderLabel,
        ...(opts.addressAs ? { addressAs: opts.addressAs } : {}),
        context: opts.context ?? null,
      }),
    });
  }

  /** Opens the sockets and writes the first line. Speaks now, or after answer() when ringing. */
  async start(): Promise<void> {
    const { language } = this.opts;
    if (!isSttLanguageCode(language.sttCode)) throw new Error(`Unsupported STT language ${language.sttCode}`);
    const sttCode = language.sttCode;

    // Start the opener while the sockets open, so she speaks the moment the call is answered.
    if (!this.resumed) this.opener = generateReply({
      turns: [...this.turns, { role: "user", content: openerFor(this.opts.reminderKind, this.opts.language.id) }],
      onSentence: (s) => this.openerSentences.push(s),
      signal: this.callAbort.signal,
      sessionId: this.opts.callId,
    });

    const [listener, voice] = await Promise.allSettled([
      openListener({
        languageCode: sttCode,
        events: {
          onSpeechStart: () => this.clearQuietTimer(),
          onPartial: (text) => {
            if (this.state !== "listening" || !text) return;
            this.clearQuietTimer();
            this.opts.transport.json({ t: "you_partial", text });
          },
          onSpeechEnd: () => {
            if (this.state === "listening") this.speechEndedAt = performance.now();
          },
          onFinal: (text) => void this.onUserFinal(text),
          onFatal: (reason) => {
            if (!this.ended) {
              console.error(`[call] listener failed: ${reason}`);
              void this.end("error");
            }
          },
        },
      }),
      this.opts.openVoice(),
    ]);
    if (listener.status === "rejected") {
      if (voice.status === "fulfilled") voice.value.speaker.close();
      throw new Error(`Could not open the listener: ${String(listener.reason)}`);
    }
    this.listener = listener.value;
    if (voice.status === "fulfilled") {
      this.speaker = voice.value.speaker;
      this.voiceKind = voice.value.kind;
      if (voice.value.notice) this.opts.transport.json({ t: "notice", text: voice.value.notice });
    } else this.markVoiceDown(voice.reason);
    if (this.ended) return;

    this.opts.transport.json({ t: "connected", maxSeconds: this.opts.maxSeconds, voice: this.voiceKind });
    if (this.resumed) {
      await this.beginResumed();
      return;
    }
    if (this.opts.waitForAnswer) {
      this.state = "ringing";
      this.opts.transport.json({ t: "ready" });
      this.timers.push(setTimeout(() => void this.end("no_answer"), ringTimeoutMs));
      return;
    }
    await this.begin();
  }

  /** The user tapped Answer. */
  answer(): void {
    if (this.state !== "ringing") return;
    void this.begin();
  }

  private async begin(): Promise<void> {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.state = "speaking";
    const wrapAt = (this.opts.maxSeconds - limits.call.wrapUpBeforeEndSeconds) * 1000;
    this.timers.push(setTimeout(() => this.onWrapUpDue(), wrapAt));
    this.timers.push(setTimeout(() => void this.end("time_up"), (this.opts.maxSeconds + 10) * 1000));

    this.turnSentences = [];
    this.turnInterrupted = false;
    // Fixed by code, never generated, never skippable.
    await this.say(this.lines.aiDisclosure, { interruptible: false });
    const first = this.opener ? await this.opener : null;
    if (first) this.addLlmUsage(first);
    const openerText = !first || first.failed ? [this.lines.safeFallback] : this.openerSentences;
    const spoken: string[] = [];
    this.turnMood = "calm";
    for (const raw of openerText) {
      if (this.turnInterrupted || this.ended) break;
      const { mood, text: s } = splitMood(raw);
      if (mood) this.turnMood = mood;
      if (!s) continue;
      if (await this.say(s, { mood: this.turnMood })) spoken.push(s);
    }
    if (this.turnInterrupted || this.ended) return;
    if (spoken.length === 0) {
      await this.say(this.lines.safeFallback);
      spoken.push(this.lines.safeFallback);
    }
    this.rememberMummy(spoken);
    this.finishSpeaking();
  }

  /** A dropped call reconnected: no AI line again (it was already said), just pick up where we were. */
  private async beginResumed(): Promise<void> {
    this.state = "speaking";
    const left = Math.max(15, this.opts.maxSeconds - this.priorElapsed);
    this.timers.push(setTimeout(() => this.onWrapUpDue(), Math.max(5, left - limits.call.wrapUpBeforeEndSeconds) * 1000));
    this.timers.push(setTimeout(() => void this.end("time_up"), (left + 10) * 1000));
    this.turnSentences = [];
    this.turnInterrupted = false;
    await this.say(this.lines.resumed, { interruptible: false });
    this.finishSpeaking();
  }

  private elapsedSeconds(): number {
    return this.priorElapsed + Math.round((performance.now() - this.startedAt) / 1000);
  }

  private saveSnapshot(): void {
    const snap: CallSnapshot = {
      turns: this.turns,
      transcript: this.transcript,
      answers: this.answers,
      latencies: this.latencies,
      gentle: this.gentle,
      foodPhotoVerified: this.foodPhotoVerified,
      photoAsked: this.photoAsked,
      photosChecked: this.photosChecked,
      userTurns: this.userTurns,
      elapsedSeconds: this.elapsedSeconds(),
      priorCostInr: this.priorCostInr + costInr(this.usage) + this.visionCostInr,
      blockedSentences: this.blockedSentences,
      userId: this.opts.userId,
      ownerIp: this.opts.ownerIp ?? null,
    };
    void redis()
      .set(snapshotKey(this.opts.callId), sealJson(snap), { ex: snapshotTtl })
      .catch(() => undefined);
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
    this.startListening();
  }

  /** The user talked over Mummy. `heard` = sentences of this turn that finished playing. */
  onBargeIn(heard: number): void {
    if (this.state !== "speaking" && this.state !== "waiting_playback" && this.state !== "thinking") return;
    if (!limits.call.bargeIn.enabled) return;
    this.turnInterrupted = true;
    this.turnAbort.abort();
    this.turnAbort = new AbortController();
    this.speaker?.cancel();
    // A pending photo request survives: she asks after her next reply.
    this.rememberMummy(this.turnSentences.slice(0, Math.max(0, heard)), true);
    this.startListening();
  }

  async onPhoto(dataUrl: string): Promise<void> {
    if (this.ended || this.state === "ringing" || this.state === "starting" || this.photosChecked >= 2) return;
    if (!validPhotoDataUrl(dataUrl)) {
      this.opts.transport.json({ t: "notice", text: "That photo didn't come through. Try again with a smaller photo." });
      return;
    }
    this.photosChecked += 1;
    this.clearQuietTimer();
    this.state = "thinking";
    this.opts.transport.json({ t: "thinking" });
    let note: string;
    try {
      const r = await checkPlate(dataUrl);
      this.visionCostInr += r.costInr;
      const p = r.plate;
      const isFood = p.is_food && p.confidence >= 0.6;
      if (isFood) this.foodPhotoVerified = true;
      this.opts.transport.json({ t: "photo_result", isFood, dish: p.dish });
      note = isFood
        ? `[I sent a photo of my plate. It shows: ${p.dish} (${p.state.replace("_", " ")}).]`
        : `[I sent a photo, but it isn't food. It shows: ${p.dish}.]`;
    } catch (err) {
      console.error(`[call] photo check failed: ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
      this.opts.transport.json({ t: "notice", text: "Couldn't check the photo right now." });
      note = "[I tried to send a photo of my plate but it didn't go through.]";
    }
    if (this.ended) return;
    this.transcript.push({ who: "you", text: "(sent a photo)" });
    await this.respond(note, performance.now());
  }

  hangup(): void {
    void this.end("hangup");
  }

  /** The browser socket closed. Anything but a clean close counts as a dropped network. */
  disconnected(code = 1000): void {
    const answered = this.state !== "ringing" && this.state !== "starting";
    void this.end(code === 1000 || !answered ? "hangup" : "dropped", { notify: false });
  }

  private startListening(): void {
    if (this.ended) return;
    this.state = "listening";
    this.speechEndedAt = null;
    this.opts.transport.json({ t: "listening" });
    this.clearQuietTimer();
    this.quietTimer = setTimeout(() => void this.nudge(), quietNudgeMs);
  }

  private clearQuietTimer(): void {
    clearTimeout(this.quietTimer);
    this.quietTimer = undefined;
  }

  /** Long silence: ask once if they're there. */
  private async nudge(): Promise<void> {
    if (this.state !== "listening") return;
    this.state = "speaking";
    this.turnSentences = [];
    this.turnInterrupted = false;
    await this.say(this.lines.stillThere);
    this.finishSpeaking();
  }

  private enterGentle(): void {
    if (this.gentle) return;
    this.gentle = true;
    this.photoAskPending = false;
    // Added by code, not chosen by the model.
    this.turns.push({ role: "system", content: gentleRule });
    this.opts.transport.json({ t: "gentle", helplineName: teleManas.name, numbers: [teleManas.shortNumber, teleManas.tollFree] });
  }

  private async onUserFinal(text: string): Promise<void> {
    const said = text.trim();
    if (this.state !== "listening" || said.length === 0) return;
    this.clearQuietTimer();
    this.state = "thinking";
    this.userTurns += 1;
    const t0 = (this.speechEndedAt ?? performance.now()) - limits.call.silenceWindowMs;
    this.opts.transport.json({ t: "you_final", text: said });
    this.opts.transport.json({ t: "thinking" });
    this.transcript.push({ who: "you", text: said });

    if (soundsLikeGentle(said)) this.enterGentle();

    // Bahana Meter runs alongside the reply, so it adds no delay.
    if (!this.gentle) {
      const lastAsked = splitMood([...this.turns].reverse().find((t) => t.role === "assistant")?.content ?? "").text || "Khaana khaya?";
      void this.runMeter(lastAsked, said);
    }
    await this.respond(said, t0);
  }

  /** Generates and speaks a reply to `userContent`, sentence by sentence. */
  private async respond(userContent: string, t0: number): Promise<void> {
    // English calls drift into Hindi; a short steer with each turn keeps her in English (not shown to the user).
    const steer = this.opts.language.id === "en" ? "\n\n(Reply in English, Latin script only.)" : "";
    this.turns.push({ role: "user", content: `${userContent}${steer}` });
    this.turnMood = "calm";
    this.turnSentences = [];
    this.turnInterrupted = false;
    const signal = this.turnAbort.signal;
    let chain = Promise.resolve();
    let firstAudioLogged = false;
    const spoken: string[] = [];
    const markFirstAudio = () => {
      if (!firstAudioLogged) {
        firstAudioLogged = true;
        this.latencies.push(performance.now() - t0);
      }
    };
    // Short replies are enforced in code: after two sentences (or ~160 characters) she stops.
    let capped = false;
    const queued: string[] = [];
    const turnAbort = this.turnAbort;
    const result = await generateReply({
      turns: this.turns,
      signal,
      sessionId: this.opts.callId,
      onSentence: (raw) => {
        if (capped) return;
        const { mood, text: s } = splitMood(raw);
        if (mood) this.turnMood = mood;
        if (!s) return;
        queued.push(s);
        const chars = queued.join(" ").length;
        if (queued.length >= models.conversation.maxSentencesPerReply || chars >= models.conversation.maxCharsPerReply) {
          capped = true;
          // Stop generating; what's already queued is still spoken.
          queueMicrotask(() => turnAbort.abort());
        }
        chain = chain.then(async () => {
          if (this.ended || this.turnInterrupted) return;
          this.state = "speaking";
          if (await this.say(s, { onFirstAudio: markFirstAudio, mood: this.turnMood })) spoken.push(s);
        });
      },
    });
    if (capped && this.turnAbort === turnAbort) this.turnAbort = new AbortController();
    await chain;
    if (this.ended) return;
    this.addLlmUsage(result);
    if (this.turnInterrupted) return;
    if (result.failed || spoken.length === 0) {
      this.state = "speaking";
      await this.say(this.lines.safeFallback, { onFirstAudio: markFirstAudio });
      spoken.push(this.lines.safeFallback);
    }
    if (this.turnInterrupted || this.ended) return;
    // The meter usually finishes while she is still speaking; ask for the photo now if it scored high.
    if (this.photoAskPending && !this.gentle) {
      this.photoAskPending = false;
      this.photoAsked = true;
      if (await this.say(this.lines.askPhoto, { mood: "scold" })) spoken.push(this.lines.askPhoto);
      this.opts.transport.json({ t: "ask_photo" });
    }
    if (this.turnInterrupted || this.ended) return;
    this.rememberMummy(spoken);
    this.finishSpeaking();
  }

  private rememberMummy(sentences: string[], interrupted = false): void {
    const text = sentences.join(" ").trim();
    const tagged = text ? `[${this.turnMood}] ${text}` : text;
    this.turns.push({ role: "assistant", content: interrupted ? `${tagged}${tagged ? " " : ""}(interrupted)` : tagged });
    if (text) this.transcript.push({ who: "mummy", text });
    this.saveSnapshot();
  }

  private async runMeter(question: string, reply: string): Promise<void> {
    try {
      const r = await scoreReply({ question, reply });
      this.usage.prismTokens += r.inputTokens;
      if (this.ended || this.gentle) return;
      if (r.gentle) {
        this.enterGentle();
        return;
      }
      this.answers.push({ excuse: r.excuse, status: r.status });
      this.opts.transport.json({ t: "meter", excuse: r.excuse, status: r.status });
      if (r.excuse >= excuseThreshold && !this.photoAsked && !this.foodPhotoVerified) this.photoAskPending = true;
    } catch (err) {
      // The meter is optional; the call goes on without it.
      console.error(`[call] meter failed: ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
    }
  }

  /**
   * Sends one sentence: hard-limit check, caption, then audio. Returns false if
   * it was blocked. Falls back to captions only if the voice fails.
   */
  private async say(raw: string, opts: { onFirstAudio?: () => void; interruptible?: boolean; mood?: Mood } = {}): Promise<boolean> {
    if (this.ended) return false;
    const text = this.opts.language.id === "en" ? await toLatinIfNeeded(raw) : raw;
    const broken = hardLimitBroken(text);
    if (broken) {
      this.blockedSentences += 1;
      console.warn(`[call] blocked a sentence (${broken})`);
      return false;
    }
    const sampleRate = this.speaker?.sampleRate ?? 22_050;
    this.turnSentences.push(text);
    this.opts.transport.json({ t: "speak_start", text, sampleRate, interruptible: opts.interruptible ?? true });
    if (!this.speaker || this.voiceFailed) return true;
    this.usage.ttsChars += text.length;
    // Her mood for this line: her own clip (cloned) or pitch and loudness (stock). Gentle mode is always calm.
    const mood = this.gentle ? "calm" : (opts.mood ?? "calm");
    this.speaker.setMood?.(mood);
    if (opts.mood) this.moodCounts[mood] += 1;
    let first = true;
    try {
      await this.speaker.speak(text, (pcm) => {
        if (this.ended || this.turnInterrupted) return;
        if (first) {
          first = false;
          opts.onFirstAudio?.();
        }
        this.opts.transport.audio(pcm);
      });
    } catch (err) {
      this.markVoiceDown(err);
    }
    return true;
  }

  private finishSpeaking(): void {
    if (this.ended || this.turnInterrupted) return;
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
    if (this.ended) return;
    this.wrapUpDue = false;
    this.clearQuietTimer();
    this.state = "speaking";
    this.turnSentences = [];
    this.turnInterrupted = false;
    await this.say(this.lines.timeUp, { interruptible: false });
    this.finishSpeaking();
    // Give the browser time to play the line, then end.
    this.timers.push(setTimeout(() => void this.end("time_up"), 6000));
  }

  private addLlmUsage(r: { inputTokens: number; outputTokens: number }): void {
    this.usage.llmInputTokens += r.inputTokens;
    this.usage.llmOutputTokens += r.outputTokens;
  }

  private async end(reason: EndReason, opts: { notify: boolean } = { notify: true }): Promise<void> {
    if (this.ended) return;
    const answered = this.state !== "ringing" && this.state !== "starting";
    this.state = "ended";
    this.callAbort.abort();
    this.turnAbort.abort();
    this.clearQuietTimer();
    for (const t of this.timers) clearTimeout(t);
    this.listener?.close();
    this.speaker?.close();
    if (opts.notify) {
      const text =
        reason === "time_up"
          ? "The call has ended."
          : reason === "no_answer"
            ? "Missed call from Mummy (AI)."
            : reason === "error"
              ? "The call dropped on our side. Please try again in a few minutes."
              : "You hung up.";
      this.opts.transport.json({ t: "ended", reason, text });
      this.opts.transport.close(1000, reason);
    }
    if (reason === "dropped") this.saveSnapshot();
    else void redis().del(snapshotKey(this.opts.callId)).catch(() => undefined);
    const flags = { gentle: this.gentle, foodPhotoVerified: this.foodPhotoVerified };
    const segmentCost = costInr(this.usage) + this.visionCostInr;
    this.opts.onEnd({
      callId: this.opts.callId,
      mode: this.opts.mode,
      userId: this.opts.userId,
      language: this.opts.language.id,
      voiceKind: this.voiceKind,
      endReason: answered || reason === "error" ? reason : "no_answer",
      durationSeconds: this.elapsedSeconds(),
      userTurns: this.userTurns,
      replyLatenciesMs: this.latencies.map(Math.round),
      medianReplyLatencyMs: median(this.latencies),
      usage: { ...this.usage, sttSeconds: Math.round(this.usage.sttSeconds) },
      visionCostInr: this.visionCostInr,
      costInr: Number((this.priorCostInr + segmentCost).toFixed(3)),
      spendInr: Number(segmentCost.toFixed(4)),
      voiceFailed: this.voiceFailed,
      answers: [...this.answers],
      gentle: this.gentle,
      foodPhotoVerified: this.foodPhotoVerified,
      photoChecked: this.photosChecked > 0,
      dodged: callWasDodge(this.answers, flags),
      result: callResult(this.answers, flags),
      moods: this.moodCounts,
      blockedSentences: this.blockedSentences,
      transcript: [...this.transcript],
    });
  }
}
