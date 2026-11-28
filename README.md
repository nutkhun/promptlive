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
python3 -m http.server 8000
```

Then open http://localhost:8000

## Deploy (Cloudflare Pages)

Static site, no build step. Runs on the Cloudflare Pages free plan.

1. Cloudflare dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** → choose this repo.
2. Framework preset: **None**. Build command: *(empty)*. Build output directory: `/`.
3. After the first deploy: project → **Custom domains** → add `promptlive.getworkdone.space`.
   If `getworkdone.space` is on Cloudflare DNS, the CNAME is created automatically.

Every push to `main` redeploys. `_headers` allows camera and microphone for this site only.

## Files

- `index.html`: screens (setup, live studio, results)
- `styles.css`: styles
- `app.js`: camera, recording, audience simulation, coach, scoring. Tunables are in `CONFIG` at the top.
