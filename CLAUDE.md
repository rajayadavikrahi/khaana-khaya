# Khaana Khaya?

An AI that calls you in your own mother's voice, with her permission, and makes sure you eat, sleep, drink water and take your medicine. Built for the Sarvam AI Year-End Hackathon (track: Hit the Gym). Leaderboard updates close 12 AM IST, 30 December 2026.

Users: Indian students and young professionals living away from home, 18+, mostly on mid-range Android phones with patchy 4G.

## Commands

| Command | What it does |
|---|---|
| `bun run dev` | Bun API on :3001 and Vite on :5173 (Vite proxies `/api`, including WebSockets) |
| `bun run setup:keys` | Generates app secrets into `.env`. Never prints, never overwrites. |
| `bun run setup:dodo [prod-url]` | Creates or reuses the Plus products and webhook in Dodo Payments from `config/plans.ts`, and writes their IDs and the webhook secret into `.env`. The key in `.env` is LIVE. |
| `bun run check:env` | Smallest real call to each service, ✅/❌ per variable name. Never prints values. |
| `bun test` | Unit tests |
| `bun run typecheck` | `tsc -b` over app and server projects |
| `bun run build` | Typecheck and Vite production build |
| `bun run test:call <url> [--lang hi\|en]` | Fake caller over the real call socket; prints captions and last-word-to-first-audio latency |
| `bun run test:browser-call [url]` | Headless Chromium answers the hero phone with a fake microphone |
| `bun run screens [url]` | Screenshots at 360/768/1440 in light and dark, plus an overflow check |
| `bun run spike:voice <file>` / `spike:stock` / `spike:ws <url>` | Step 2 spikes (see docs/spike.md) |

Local test runs: start the dev server with `APP_URL=http://localhost:5173 bun run dev` if `.env` doesn't have it yet. The test scripts send a random `x-real-ip` locally so they don't use up the 2-per-IP demo limit (Vercel sets that header itself).

## Layout

- `api/server.ts`: the only Vercel function. `Bun.serve()` running the Hono app, including the call WebSocket.
- `server/`: server code (Hono app, env, Sarvam, DB). Must not live in `api/`, or Vercel makes each file a function.
- `src/`: React app (Vite, React Router, Tailwind, Motion).
- `config/`: typed config for limits, prices, model names, voices, languages, fixed lines and helplines. Shared by server and app.
- `shared/`: Zod schemas both sides use (the call WebSocket protocol).
- `server/call/`: the live call (session, brain, sentence splitter, prompts, cost). `server/guard/`: tickets, origin/IP, credits, rate limits.
- `src/landing/`, `src/call/`, `src/components/`: landing page, browser call (mic worklet, PCM player, `useCall`), design components (ThaliMeter, BrandMark, Chip, Icon).
- `src/app/`: signed-in app. Sidebar on wide screens, bottom tab bar on phones (`AppShell.tsx`). Home has "Get started" (`Setup.tsx`): five steps that check themselves against the API every 8 s, with one-tap actions (turn on calls and ring once, reminder presets from `presets.ts`, Mummy's link, first call).
- `shared/docs.ts` + `src/pages/DocsPage.tsx`: public `/docs` help, numbers pulled from `config/`. Search (word-start, synced to `?q=`), contents that follow the scroll, copy-link per section.
- `tests/`: Playwright-driven scripts (own tsconfig with DOM types).
- `scripts/`: setup and check scripts.

## Rules for every step

- **Real, not faked.** No mock data, canned replies or "coming soon" buttons in the running app. No invented testimonials, customer logos, user counts or "backed by" claims. An empty state says it is empty.
- **Nothing hard-coded.** Secrets come from env. Limits, prices, model names, voices and languages live in typed config files (`config/`), not scattered through the code.
- **Secrets stay on the server.** Never put the Sarvam key in the browser, a log, a commit or the chat. Never print `.env` values. Ask the user to edit `.env` themselves.
- **Read before you code.** The types inside the installed `sarvamai` package are the source of truth for Sarvam. For Vercel, read `npx vercel@latest docs inspect <path>`. Install current versions and read their docs instead of relying on memory.
- **Commit at least once every day** with clear messages. The repo is public and the hackathon counts commit days.
- Strict TypeScript, no `any`, validate every input with Zod. Short, plain English in the interface.
- Env: features call `env("group")` from `server/env.ts`. It throws `MissingEnvError` naming the variable, and the Hono error handler turns that into a 503. Never read `process.env.X` directly elsewhere.

## Stack

- Bun 1.4 (1.4.5 locally), TypeScript, React with Vite, React Router, Tailwind, Motion
- Hono on `Bun.serve()` in `api/server.ts`, including the call WebSocket
- Neon Postgres with Drizzle, Better Auth with Google sign-in
- Upstash Redis for rate limits, QStash for scheduled calls
- `web-push` with an installable PWA
- Vercel with `"bunVersion": "1.4.x"`, functions in Mumbai (`bom1`)

### Version notes found on 25 December 2026

- **Bun 1.4** is the Rust rewrite with breaking changes. Vercel accepts only `"1.4.x"` or `"1.x"` (`1.x` means 1.3.14). If `package.json` has `engines.node`, Vercel ignores `bunVersion`, so don't add it.
- **Hono 5** removed `hono/bun`. Use `@hono/bun` for `upgradeWebSocket` and `websocket`.
- **TypeScript 7** (native compiler). `tsc -b` works with the two project configs.
- **Vite 8** uses Rolldown, and **React Router 8**'s `createBrowserRouter` and `RouterProvider` come from `react-router`.
- **Zod 4**: use `{ error: "..." }` for messages.
- The Vercel CLI needs Node 22 or later, and local Node is 20. Use `npx vercel@latest` with Node 22, or install it.
- Vercel serves `api/server.ts` at `/api/server`. Any route in `vercel.json` must use that full path. Under Bun on Vercel, `server.upgrade()` headers are not applied, `drain` is not called, and `send()` never returns -1.
- QStash reads `QSTASH_URL` when the account is not in the default region. It is optional and not in the template.
- Better Auth's Google callback is `/api/auth/callback/google`.

## Facts already checked (25 December 2026)

**SDK.** `sarvamai` 1.1.25 connects both live sockets on Bun 1.4.5 (tested against a local stand-in, not the real API). Use `new SarvamAIClient({ apiSubscriptionKey })`.

| Job | SDK client | Details |
|---|---|---|
| Hear the user | `speechToTextRealtimeStreaming` | `model: "saaras:v4"`, `mode: "codemix"`, `stream_type: "fast"`, `sample_rate: "16000"`, mono `linear16`. Frames under 16,000 bytes. Events: `vad.speech_start`, `transcript.partial`, `transcript.final`. |
| Decide what Mummy says | `chat` (v2) | `sarvam-105b-conversations`, streaming, 32K context, no reasoning delay. |
| Bahana Meter | `decisions` | `sarvam-prism`. `noul` returns probability of yes. `choice` returns one option with probabilities. |
| Save Mummy's voice | `voiceCloning` | 10–15 s clean audio in, `svc-…` voice ID out. Delete works too. |
| Speak as Mummy | `voiceCloningStreaming` | `config`, then `text`, then `flush`. Audio returns base64; `event_type: "final"` ends it. Use `linear16`. |
| Backup voice | `textToSpeechStreaming` | `bulbul:v4-flash`. Speaker IDs look like `name_language_style`. Warm older female voice per language from Sarvam's Voices guide. |
| Check the plate photo | `chat` (v2) | `gemma4` reads images as inline base64 data URLs only. Ask for a strict JSON schema. |

**Traps:**
- The cloning socket calls its language field `target_language_code`. The REST endpoint calls it `language_code`.
- Cloned voices need native script. Romanised Hindi errors. The LLM writes Hindi in Devanagari, Tamil in Tamil script and so on, with English words in Latin script.
- Odia is `or-IN` for STT but `od-IN` for cloning (see `config/languages.ts`).
- Cloned voices in Sarvam's no-code "Voice Agents" product are enterprise-only. Do not use it. Build the call loop ourselves.
- The saved-voice limit is unclear (5 on free in one doc, 50 on starter in another). On 403 `TIER_LIMIT_REACHED`, send Mummy's encrypted 15 s clip as `ref_audio` instead of a voice ID.
- Vercel free plan ends every function at 300 s, and cron runs once a day. Cap calls at 3 minutes and use QStash for exact times.
- `web-push` 4 has no default export: `import * as webpush from "web-push"`.
- Connection state lives on one server instance. Anything that must survive goes in Postgres or Redis.

**Prices (credit guard, `config/pricing.ts`):** STT ₹0.49/min, cloned or Bulbul voice ₹2 per 1,000 chars, Sarvam 105B ₹10 in and ₹25 out per million tokens, Prism ₹4 per million tokens. A 2-minute call should cost about ₹2–3. Budget: 1,000 credits.

## Design (updated 25 Dec 2026, at the user's request)

- Palette "YC orange" (changed 25 Dec 2026 at the user's request): brand fill `#FF6600` always with ink text (white on it fails contrast), large orange words `#F26522` (`text-accent-display`), small orange text `#C2410C` (`text-accent-text`), warm ink `#17120E` and warm neutrals. Haldi stays as the highlight. Mirchi only for excuses, hara only for "eaten". Tokens live in `src/index.css`; buttons are slightly rounded, app cards rounded.
- The app is inspired by Heedeo's structure but must not copy its look. Home is one plain checklist, "Set up Mummy's calls" (4 steps, every button visible, ticks itself), then three tiles (Next call, Mummy's voice, Streak) and Today. Done steps use ink, not hara (hara is only for "eaten").
- Below the hero the landing is dithered pixel art (`src/landing/pixel/`): scenes drawn on a coarse grid with 8x8 Bayer dithering and small palettes, scaled up with crisp pixels. Real physics: a damped wave equation for water (sunset, koi), steering koi with chained bodies, grass as damped springs, falling-sand rice in a katori. Scenes run only while on screen; with reduced motion they draw once and react only to the person.
- Heedeo-style landing: huge light headline with one neel word, halftone dot clusters (`src/landing/Halftone.tsx`), a framed live product window (real phone plus a Three.js steel thali, `src/landing/three/`), and a neel band of working rule demos.
- The hero phone (`src/landing/phone/`) is a burgundy pro phone in Three.js. Its screen is the real call UI in HTML, placed on the glass with `CSS3DRenderer` and rendered through a portal so the call keeps its state when the flat phone becomes the 3D one. Phone-style call screen with a working Dynamic Island (compact timer and waveform, tap to expand for captions, mute and end). Drag to turn it over; it settles and faces you during a call. No Apple logo or name.
- Three.js loads only after the first interaction, in idle time (`src/landing/three/lazy.ts`), WebGL and no data saver only, with the SVG thali and a flat phone shown first. The thali mounts 0.9 s after the phone, and both compile shaders with `compileAsync` before drawing. The phone switches to 3D only between calls. Loading both on a timer cost 500 ms of blocking time on mobile, so keep it this way.

## Lint notes

- `react/set-state-in-effect` is off in `.oxlintrc.json`: our effects only start async loaders that set state after an `await`, which the rule can't tell apart from synchronous updates.
- "Latest value" refs are updated in an effect, never during render.

## Plans and payments (Dodo Payments, live)

- `config/plans.ts` holds prices (India ₹299 a month or ₹1,499 a year; elsewhere $5.99 or $49, all tax-inclusive) and the worst-case maths: highest VAT (27%) taken out of the price, Dodo's worst fees (6% + 40c), 3% FX, 3% refund and dispute reserve, ₹5 a month hosting, and a 15% minimum margin. What's left is each region's monthly cap on what a subscriber's calls may cost us. `server/__tests__/plans.test.ts` proves every price stays profitable. Change prices only there, then run `bun run setup:dodo` (it updates the products).
- Limits are enforced in code from the cost ledger: `server/billing/plan.ts` (`planOf`, `allowance`). Call tickets carry `maxSeconds`, so a call can never cost more than what's left this month at ₹3 a minute (measured worst ₹1.71). Free: 2 days from sign-up (`freeTrialDays`), 1 call a day, 1 reminder time, 2 min, then Plus (`trialOf` in `server/billing/plan.ts`; after it `noEntitlements`). Plus: 4 a day, 3 min, 6 reminders, Sunday note. ADMIN_EMAILS get Plus for testing.
- Checkout and the customer portal are Dodo's hosted pages (`server/routes/billing.ts`). The webhook is signature-checked and always re-reads the subscription from Dodo. Cancelled subscriptions keep Plus until the paid period ends.
- Never make a test purchase with the live key. Keep payouts above $1,000 to avoid Dodo's $5 payout fee.

## Mummy's style (learned from her own voice)

- `server/mummy/style.ts`: from the setup recordings she already makes (no extra audio kept), code measures her rhythm (words per second, pauses, loudness swing) and Sarvam 105B picks her own words: things she says TO the child (quoted speech only, max 8 words), her sounds (arre, uff) and what she calls them, plus how fierce she gets. Every phrase must appear word for word in her transcript and pass `hardLimitBroken`, or it's dropped. She sees it all on her confirm screen and can remove any of it. Stored sealed in `mummy.style_sealed`.
- On calls: `styleForPrompt` replaces the generic tone examples, and her speed becomes the cloned voice's `pace` (0.85 to 1.25, the only prosody knob Sarvam's cloning stream has). Pauses and excitement come through punctuation ("…", "!").

## Moods, ratings, voice notes (26 Dec 2026)

- Mood voices: the model starts every reply with [calm], [scold] or [happy]; `cleanForSpeech` keeps a leading tag, the session strips it (`splitMood`) before captions and speech, and gentle mode forces calm. Cloned voice: her mood clip (`mummy_mood` table, sealed WAV) is swapped in on the same stream with a new config (measured: works, +~150 ms on that line). Stock voice: pitch, loudness and pace per mood. `config/voices.ts` has `moodProsody` and `voiceCapabilities`; flip a flag when Sarvam adds pitch or emotion to cloning.
- Voice step takes 30-60 s of natural talk; `server/audio/best-window.ts` picks the cleanest ~14 s for cloning.
- Style also has `dialect` + `dialectWords` (verbatim) and `phraseRate`; "Did that sound like Mummy?" (`POST /api/calls/:id/rating`) nudges pace, temper and phrase rate within bounds (`tuneStyle`). She adds lines any time (`/m/:token/lines/*`).
- Missed calls: 6 minutes after a ring, a QStash `missedCheck` logs an unanswered call (`end_reason = no_answer`) and pushes "Mummy left you a voice note". `/api/voicenote/:id` writes and speaks it on open (her mood clip, else her voice, else stock), never stores audio, and adds its cost to that call row so it counts toward the allowance.
- Mummy's page shows weekly counts only when the child turns on `profile.share_summary`.
- Real phone calls and WhatsApp voice notes need Exotel/Plivo and Meta business accounts with KYC; not built.
- Landing "The call" (`src/landing/story/`): a Three.js story, Mummy's kitchen and his hostel room joined by a glowing phone line, characters posed with two-bone IK, 18 s timeline with HTML bubbles and the meter projected from 3D. Loads when the section is within 600 px of view; text storyboard without WebGL; on narrow screens the camera follows whoever is talking.

## Free trial and abuse (25 Dec 2026)

- One free trial per person: `server/guard/trial.ts`. A random device id kept in localStorage (HMAC-hashed) blocks a second account on the same device; Heedeo (`@heedeo/sdk` 0.2.0-beta.1, `trial_start` evaluation) adds cross-browser device recognition when `HEEDEO_SECRET_KEY` / `HEEDEO_PUBLISHABLE_KEY` are set, and fails open. Heedeo's script loads through our own `/api/hd` proxy so the CSP stays `'self'`. Plus is never affected.
- Real phone calls: Bolna (`server/phone/`, `config/phone.ts`); `bun run setup:phone <url>` registers our chat and speech endpoints. If Bolna fails on a reminder, the app rings instead; phones get an install-then-turn-on-calls card (`src/app/InstallPrompt.tsx`).
- Sign-in page: a procedural moving engraving (`src/app/signin/Engraving.tsx`): ranges pre-rendered once per size, then only stars, mist, birds, the train and Mummy's house (window, smoke, her call) move, at ~30 fps.

## Product rules that must hold in code

- Every call opens with a fixed line, added by code, saying she is an AI. It cannot be skipped.
- Dodges are counted in code, never by the AI. Hard limits (no money, OTPs, passwords, bank details, no body or weight talk, no medical advice) are enforced in code before anything is spoken.
- Gentle mode: if the user sounds unwell, is avoiding food on purpose, or mentions self-harm, turn off the meter, jokes and dodge count, and show Tele-MANAS (check the number on the official site).
- Never store call audio or plate photos. Encrypt voice samples, notes and transcripts with AES-256-GCM. Delete transcripts after 30 days.
