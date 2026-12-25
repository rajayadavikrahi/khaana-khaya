# Khaana Khaya?

**Everyone builds AI that calls your mother. This one is your mother calling you.**

An AI that calls you in your own mother's voice, with her permission, and makes sure you eat, drink water, sleep and take your medicine. Built for the Sarvam AI Year-End Hackathon (track: Hit the Gym).

**Live:** https://khaana-khaya.vercel.app. Tap **Answer** on the ringing phone for a real 60-second call, no login.

![The landing page: the headline "Khaana khaya?" above a live demo window with a ringing phone and a 3D steel thali Bahana Meter](docs/images/hero.png)

The landing page is a live product: a burgundy 3D phone (Three.js, loaded lazily) really calls you, with a working Dynamic Island, and the 3D steel thali swings to the real Bahana score of the call or of any excuse you type. Mobile Lighthouse: 100 performance, 100 accessibility.

## What it does

1. **Mummy sets it up by talking.** You send her a private link on WhatsApp. She reads one consent line out loud (with a random code, so an old voice note can't be used), records about 15 seconds, then just talks about you: "he never drinks water, call him Chintu". She confirms the notes. She needs no account.
2. **Your phone gets a call: "Mummy (AI)".** At the times you choose, a notification rings. You answer in the browser and talk. She opens by saying she's AI, then uses her language and her nicknames.
3. **The Bahana Meter catches excuses.** Every answer gets a Sarvam Prism score on a steel thali. "Haan haan, kha liya" scores high, so she says "Photo bhej", and a plate photo from the in-call camera is checked by `gemma4`.
4. **Dodge three times in a day and the real Mummy is told**: one line, never a transcript, only if you both agreed. You get a one-tap button to call her.

<img src="docs/images/live-call-360.png" alt="A live call on a phone: timer, the thali Bahana Meter, captions in Hindi, mute and hang up" width="300">

## How it works

```mermaid
flowchart LR
  subgraph Browser["Browser (PWA)"]
    Mic["Mic AudioWorklet<br/>16 kHz PCM"] --> WS
    WS["Call WebSocket"] --> Player["Gap-free PCM player<br/>+ captions + thali"]
    Cam["In-call camera<br/>(shrunk, never stored)"] --> WS
  end
  subgraph Vercel["Vercel · Bun 1.4 · bom1"]
    WS <--> Session["Call session<br/>(Hono on Bun.serve)"]
    Session --> Safety["Hard limits +<br/>gentle mode (code)"]
  end
  Session <--> STT["Saaras v4<br/>realtime STT"]
  Session <--> LLM["Sarvam 105B<br/>streaming"]
  Session --> Voice["Cloned voice / Bulbul<br/>streaming TTS"]
  Session --> Prism["Prism<br/>Bahana Meter"]
  Session --> Gemma["gemma4<br/>plate check"]
  QStash["QStash<br/>one message per reminder"] -->|signed| Fire["/api/qstash/reminder"] --> Push["Web Push<br/>'Mummy (AI) is calling'"] --> Browser
  Session --> DB[("Neon Postgres<br/>AES-256-GCM sealed")]
  Session --> Redis[("Upstash Redis<br/>limits, credits, resume")]
```

The call loop is built by hand (Sarvam's no-code Voice Agents product doesn't offer cloned voices outside enterprise): mic → Saaras → Sarvam 105B → sentence splitter → hard-limit filter → voice → speaker. Each sentence is spoken as soon as it's ready. The median wait from the caller's last word to Mummy's first sound in our test calls is **about 0.8–0.9 s**, including the 500 ms end-of-speech window. It is logged for every call.

## Sarvam products used

| Product | What it does here | Code |
|---|---|---|
| Saaras v4 realtime (`speechToTextRealtimeStreaming`) | Hears the caller live, with Sarvam's voice activity detection | [server/sarvam/listener.ts](server/sarvam/listener.ts) |
| Saaras v4 REST (`speechToText.transcribe`) | Transcribes Mummy's consent line and her notes | [server/sarvam/stt.ts](server/sarvam/stt.ts) |
| Sarvam 105B conversations (`chat.completionsV2`, streaming) | Decides what Mummy says, sentence by sentence | [server/call/brain.ts](server/call/brain.ts) |
| Sarvam 105B (`chat.completionsV2`, JSON schema) | Turns Mummy's talk into notes; writes the Sunday note from counts | [server/mummy/notes.ts](server/mummy/notes.ts), [server/routes/account.ts](server/routes/account.ts) |
| Prism (`decisions`) | Bahana Meter (excuse, status, distress) and the consent check | [server/bahana/meter.ts](server/bahana/meter.ts), [server/mummy/consent.ts](server/mummy/consent.ts) |
| Voice cloning (`voiceCloning.createVoice`, `convert`, `deleteVoice`) | Saves Mummy's voice, previews it, deletes it forever | [server/mummy/voice.ts](server/mummy/voice.ts), [server/sarvam/cloned-voice.ts](server/sarvam/cloned-voice.ts) |
| Voice cloning streaming (`voiceCloningStreaming`) | Speaks as Mummy during calls | [server/sarvam/cloned-voice.ts](server/sarvam/cloned-voice.ts) |
| Bulbul v4 Flash streaming (`textToSpeechStreaming`) | The stock "AI Mummy" voice and the fallback | [server/sarvam/stock-voice.ts](server/sarvam/stock-voice.ts) |
| Bulbul v4 Flash REST | Mummy's spoken setup instructions, pre-recorded | [scripts/make-prompts.ts](scripts/make-prompts.ts) |
| gemma4 (`chat.completionsV2`, inline image) | Checks the plate photo; the photo is never stored | [server/call/vision.ts](server/call/vision.ts) |

## Safety and privacy, in code

- **Every call opens with a fixed line from code** ("मैं AI मम्मी हूँ…") that can't be interrupted or skipped.
- **Hard limits are enforced before anything is spoken**: no money, OTPs, passwords or bank details; no weight, body or calorie talk; no medical advice or dose changes (reminders are allowed). See [server/call/safety.ts](server/call/safety.ts) and its tests in Hindi and English.
- **Gentle mode**: if you sound unwell, say you're skipping food on purpose, or mention hurting yourself, the meter, jokes and dodge count switch off and Tele-MANAS (14416 / 1-800-891-4416, checked on telemanas.mohfw.gov.in) is shown.
- **Consent is spoken, with a code**; uploads can't pass. Mummy can hear, pause or delete her voice forever from her own link; deletion is confirmed on Sarvam's side.
- **Never stored**: call audio, plate photos. **Sealed with AES-256-GCM**: voice samples, notes, transcripts, phone numbers. Transcripts are deleted after 30 days.
- Signed single-use call tickets, origin checks, per-IP and per-user limits, a daily credit cap, strict CSP.

## Run it yourself

Needs [Bun 1.4](https://bun.com), and accounts for Sarvam, Neon, Google Cloud (OAuth client), Upstash (Redis and QStash) and Vercel.

```bash
git clone https://github.com/rajayadavikrahi/khaana-khaya && cd khaana-khaya
bun install
cp .env.example .env          # fill in the first group (see the comments in the file)
bun run setup:keys            # generates the app's own secrets into .env
bun run check:env             # ✅/❌ for each service, never prints values
bun run db:migrate            # creates the tables in Neon
bun run dev                   # http://localhost:5173
```

Google OAuth redirect URIs: `http://localhost:5173/api/auth/callback/google` and `https://<your-domain>/api/auth/callback/google`.

Deploy: `bun run vercel:env https://<your-domain>` (copies `.env` to Vercel through stdin, never printed), then `npx vercel deploy --prod`.

Testing the live site step by step, with two phones: [docs/production-testing.md](docs/production-testing.md).

### Plans

Free to start; **Plus** is ₹199 a month or ₹1,499 a year in India, $5.99 or $49 elsewhere, through Dodo Payments (UPI and cards in India). Every price is profitable in the worst case: each plan caps what a subscriber's calls may cost us, worked out from the price after the highest tax, the worst payment fees, currency loss and a refund reserve, and a unit test proves it. See `config/plans.ts`.

### Tests

| Command | What it checks |
|---|---|
| `bun run verify` | Types, lint, 79 unit tests, production build, browser calls with a fake microphone, screenshots at 360/768/1440 with an overflow check |
| `bun run test:call <url> [--user --notes --prepare --photo f.jpg --barge --drop]` | A fake caller over the real call socket; prints captions and reply latency |
| `bun run test:mummy-flow <url>` | Mummy's whole setup against the real API, ending in a deletion confirmed by Sarvam |
| `bun run test:account-flow <url>` | Reminders (once only, Later, quiet hours), settings, Sunday note, export, ownership, CSRF, account deletion |
| `bun tests/qstash-live.ts <url>` | A reminder two minutes ahead must be delivered by QStash and rescheduled |
| `KK_FAULTS=cloned_voice\|all_voices\|llm\|llm_slow\|sarvam_down\|meter` | Breaks one part on purpose (never active in production) |

## Known limits

- **Not yet tested on a real Android phone over 4G, or with a real mother and a second phone.** All calls so far were headless Chromium or a scripted caller on broadband. The latency numbers above come from those.
- **Talking over Mummy** uses a level threshold with the browser's echo cancellation. It isn't tuned on real phone speakers yet, so speakerphone echo might cut her off.
- **A website can't ring like a phone.** Calls arrive as notifications; iPhones need the site added to the Home Screen first. Delivery to a locked Android phone hasn't been verified on a device yet.
- **Mummy's dodge alert** needs her to allow notifications on her phone; there's no SMS.
- **English calls may slip into Hindi (Devanagari)** when Mummy's notes are in Hindi, and the Marathi Sunday note can come out in Roman letters. You can edit the note before it's sent.
- **The saved-voice limit fallback** (sending her sealed clip as `ref_audio` on 403 `TIER_LIMIT_REACHED`) is written but hasn't been triggered, because the account had free slots.
- **Languages:** calls work in Hindi, English and Marathi (Marathi passed a scripted test call). Mummy's setup page is in Hindi and English only. The stock voices were picked by name from Sarvam's catalog, not by ear.
- **Costs** are estimated from Sarvam's published per-unit prices. The voice-clone fee isn't reported by the API, and `gemma4` is counted at Sarvam 105B rates.
- A dropped call can reconnect once, within 10 minutes.
- A moderate `esbuild` advisory comes in through `drizzle-kit` (dev tooling only).

## Built with

Bun 1.4 · Hono 5 · React 19 · Vite 8 · React Router 8 · Tailwind 4 · Motion · Drizzle + Neon · Better Auth (Google) · Upstash Redis + QStash · web-push · Vercel (Bun runtime, bom1) · Anek and Geist Mono fonts, self-hosted.
