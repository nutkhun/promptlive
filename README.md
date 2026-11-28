# PromptLive

Rehearse live selling in Thai on a TikTok-Live-style or Shopee-Live-style screen, with an AI audience,
an AI coach, honest scoring and a clean recording to post.
Live at **https://promptlive.getworkdone.space**

## How it works

| Part | Where it runs |
|---|---|
| Camera, voice detection (voice band only), eye contact and smile (MediaPipe), Thai speech-to-text (Chrome), recording | Browser |
| Audience simulation: viewers rise and fall with performance; comments, likes, gifts and orders scale with viewers | Browser |
| AI director every ~15 s: comments that react to what the host just said, answered-question detection, orders, coaching hint | Worker `/api/live` → Claude |
| AI scored report: 6 criteria with quotes, strengths, fixes with example lines, a better opening hook | Worker `/api/report` → Claude |
| Offline fallback when no AI key: keyword-based comments and capped scores | Browser |

### Rehearsal features
- 10 product categories, each with its own viewer questions, reactions and objections (`public/data.js`)
- Basket of up to 10 products: name, live price, normal price or discount %, photo (upload, camera, or paste)
- Host can switch the pinned product during the live (‹ › control)
- AI coach panel: mission (viewers / orders / answered questions), checklist of selling moves, pop-up hints
- Flash-sale mission when the host is doing well; rescue challenge when viewers are leaving
- Pre-record Live mode: same screen, no audience simulation, up to 60 min (`CONFIG.liveMaxMinutes`)
- Prohibited words and overclaims (Thai FDA advertising rules + platform policy, `RULES` in `public/data.js`):
  medical claims, absolute/100% claims, fast or permanent results, off-platform selling, rival platforms,
  profanity, attacking competitors. The AI also catches paraphrases. Each one shows a platform warning and
  drops viewers; 3 strikes cut the live (`CONFIG.strikeLimit`). Can be turned off in setup.

### Scoring (100 points)
Built on the live-selling structure top hosts use (hook → product → trust → offer/urgency → close):
hook 15 · product pitch 20 · trust 10 · offer & urgency 15 · close/CTA 15 · engagement 15 · delivery 10.
Honesty limits: no words heard → max 30; under 120 transcript characters/min → max 30; talking < 35 % of
the time → max 45; no price or no call to action → max 60; each silence over 30 s → −5;
each prohibited-word strike → −5 (max −30); live cut by violations → max 25.

## Setup

### AI key (required for the AI audience and report)
Cloudflare dashboard → Workers & Pages → **promptlive** → Settings → Variables and Secrets → **Add** →
Type **Secret**, name `ANTHROPIC_API_KEY`, value = your Anthropic API key. Models are set in
`wrangler.jsonc` (`LIVE_MODEL`, `REPORT_MODEL`). AI calls are limited to 20 per minute per visitor.

### Run locally
```bash
npm install
```
```bash
echo "ANTHROPIC_API_KEY=sk-ant-..." > .dev.vars
```
```bash
npx wrangler dev
```
Then open http://localhost:8787 (camera access needs `https://` or `localhost`).

### Deploy
```bash
npm install && npx wrangler deploy
```
Serves `public/` and the Worker on the Cloudflare Workers free plan, at `promptlive.getworkdone.space`.

## Files
- `public/index.html`, `public/styles.css`: screens
- `public/app.js`: camera, audience simulation, coach, AI calls, scoring, recording (tunables in `CONFIG`)
- `public/data.js`: product categories and Thai chat content
- `src/worker.js`: AI endpoints (prompts, JSON schemas, rate limit)
- `wrangler.jsonc`: Cloudflare config
