# PromptLive

Rehearse live selling and presenting in front of the camera, in Thai.
Prototype for **promptlive.getworkdone.space**.

## What works in this prototype

| Feature | Rehearsal | Pre-record Live |
|---|---|---|
| Live screen: TikTok-Live style or Shopee-Live style (layouts only, no logos) | ✅ | ✅ |
| Length | 15 / 20 / 25 / 30 min (+ 2-min demo) | up to 60 min (`CONFIG.liveMaxMinutes`) |
| Simulated comments, viewers, hearts, gifts that react to your energy | ✅ | — |
| Audience difficulty: friendly / normal / tough | ✅ | — |
| Live coach cues | ✅ | — |
| Teleprompter (speed, pause, hide) | ✅ | ✅ |
| Clean vertical recording (no live overlay) + download | ✅ | ✅ |
| Overall score /100 + 8 criteria + top 3 fixes + energy chart | ✅ | ✅ |
| Score history (this browser only) | ✅ | ✅ |

Everything runs in the browser. Camera, audio and video never leave the device.

- **Voice energy, pauses, dead air:** Web Audio
- **Eye contact and smile:** MediaPipe Face Landmarker, on-device
- **Thai transcript, filler words, call-to-action, answering questions:** Web Speech API (`th-TH`). Best in Chrome. Without it those criteria show "not measured".

## Not in the prototype yet (planned)

Google login, subscriptions and trial (Stripe), Claude-written comments and feedback, cloud saving, user/coach/admin dashboards, meeting and stage scenarios, MP4 conversion and subtitles.

## Run locally

Camera access needs `https://` or `localhost`:

```bash
cd public && python3 -m http.server 8000
```

Then open http://localhost:8000

## Deploy (Cloudflare Workers, free plan)

Static site, no build step. `wrangler.jsonc` serves the `public/` folder.

1. Cloudflare dashboard → **Workers & Pages** → **Create** → **Import a repository** → choose `nutkhun/promptlive`.
2. Build command: *(empty)*. Deploy command: `npx wrangler deploy`.
3. After the first deploy: Worker → **Settings** → **Domains & Routes** → **Add** → **Custom domain** → `promptlive.getworkdone.space`.

Every push to `main` redeploys. `public/_headers` allows camera and microphone for this site only.

## Files

- `public/index.html`: screens (setup, live studio, results)
- `public/styles.css`: styles
- `public/app.js`: camera, recording, audience simulation, coach, scoring. Tunables are in `CONFIG` at the top.
- `wrangler.jsonc`: Cloudflare config
