# Step 2 spike: the two risky parts

Run on 25 December 2026 with Bun 1.4.5 and `sarvamai` 1.1.25 against the **real** Sarvam API and a **real** Vercel deployment. Unless a row says otherwise, numbers were measured from a laptop in India on home broadband.

## 1. Voice cloning (`bun run spike:voice <file>`)

No recording of a real mother existed yet, so the pipeline was first tested on a 14-second Hindi clip made by a Bulbul stock voice (`bun run spike:stock --reference`). Cloning a stock voice needs no one's consent. The test with a real recording happens at STOP 2.

| What | Result |
|---|---|
| Clone from a 14 s, 22.05 kHz WAV (`createVoice`, noise removal on) | ✅ saved `svc-…` voice in **3,757 ms**. Sarvam's own transcript of the clip was word-perfect. |
| Open the cloning socket and send `config` | **73–76 ms** |
| Time to first audio, 3 Hindi lines (Devanagari, English words in Latin) | **588 / 432 / 312 ms** |
| Time to first audio, 3 English lines | **590 / 401 / 417 ms** |
| Median time to first audio (6 lines) | **417 ms** |
| Delete the clone | ✅ `deleteVoice`, then `getVoice` returns **404** |
| Speech cost for the run | ≈ ₹0.61 (303 characters), plus ≈ ₹2.42 for the stock samples |

Findings:
- Audio arrives at roughly real-time speed: "done" ≈ the length of the audio. So we must **play chunks as they arrive**, not wait for `final`.
- The first line on a fresh socket is about 150–250 ms slower than later lines. Opening the socket while the phone rings (Step 5) hides this.
- Pacing is slow, with natural pauses: a 45-character Hindi line made 7.3 s of audio. If calls feel sluggish, try `pace` around 1.1 in Step 5.
- One socket handles several `text` + `flush` → `final` cycles in a row, so one socket per call is enough.
- The SDK retries 30 times by default. We set 1 (`config/models.ts`).
- The `TIER_LIMIT_REACHED` → `ref_audio` fallback is written, but not yet triggered (the account has 0 saved voices).

## 2. WebSocket on Vercel (`bun run spike:ws <url>`, `/spike/ws` page)

Deployed to `khaana-khaya.vercel.app` with `bunVersion: "1.4.x"` and `regions: ["bom1"]`.

| What | Result |
|---|---|
| Runtime on Vercel | `bun 1.4.5` (reported by the function) |
| Region | `x-vercel-id: bom1::bom1::…` (edge and function both in Mumbai) |
| Path the Bun server sees after the rewrite | The original path (`/api/spike/echo`), not `/api/server`. Hono's `basePath("/api")` works unchanged. |
| React page and SPA deep links from the same project | ✅ `/`, `/spike/ws` and `/some/deep/link` all return `index.html` |
| CLI client, `wss://`, 200 s | ✅ held **200.2 s**, closed by us with code 1000. **39/39** pings answered. Round trip median **15 ms**, p90 25 ms, max 92 ms. |
| Browser (desktop Chrome) on `/spike/ws`, 200 s | ✅ held **200 s**, closed by the page with code 1000. **39/39** pings answered, median round trip **52 ms**. |
| Hold past the 300 s function limit | Vercel cut the socket at **300.2 s** with code **1006** (abrupt, no close frame). 59/60 pings answered before that. The limit counts from each connection's own start, even on a reused instance. |

## Final routing (`vercel.json`)

```json
"rewrites": [
  { "source": "/api/:path*", "destination": "/api/server" },
  { "source": "/((?!api/).*)", "destination": "/index.html" }
]
```

- `api/server.ts` is the only function. All server code lives in `server/` so Vercel doesn't turn each file into a function.
- `.vercelignore` keeps `.env*`, recordings and spike output out of uploads.
- The first deploy of a new Vercel project goes to production automatically. Later deploys from the CLI go to preview unless `--prod` is passed.

## What this means for the build

- A 3-minute call cap (`config/limits.ts`) leaves 2 minutes of headroom under Vercel's 300 s limit.
- The client must treat close code 1006 as a dropped network: reconnect once and continue (Step 9).
- Per-call state lives in one instance's memory only for the length of the call. Anything that must outlast it goes to Postgres or Redis.
- Still to test on a real Android phone over 4G in Step 5. These numbers come from broadband.
