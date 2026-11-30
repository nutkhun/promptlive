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
- Mock product catalog: 3 fictional products per category (`public/catalog.js`) with photo, price, selling points,
  specs, quality, guarantee, shipping, promotion, proof, FAQ answers and claims to avoid
- Briefing screen before every session: mission, a 5-minute selling-cycle plan, product briefs, 10 live-commerce techniques
- Coach teleprompter: a "now" line that follows the selling cycle, the latest coach/AI feedback, and the pinned
  product's facts and FAQ answers
- 10 product categories, each with its own viewer questions, reactions and objections (`public/data.js`)
- Basket of up to 10 products: name, live price, normal price or discount %, photo (upload, camera, or paste)
- Your own products: up to 4 photos each and a details form (selling line, features, specs, quality, certificates,
  guarantee, shipping, promotion, reviews, how to demo, FAQ, words to avoid). The details feed the brief, the coach
  teleprompter, the AI audience, the tough buyer and the AI report; the result shows which planned features were said
  (a checklist only, not part of the score)
- Host can switch the pinned product during the live (‹ › control)
- AI coach panel: 5 mission chips, checklist of selling moves, pop-up hints
- Flash-sale mission when the host is doing well; rescue challenge when viewers are leaving
- Pre-record Live mode: same screen, no audience simulation, up to 60 min (`CONFIG.liveMaxMinutes`)
- Prohibited words and overclaims (Thai FDA advertising rules + platform policy, `RULES` in `public/data.js`):
  medical claims, absolute/100% claims, fast or permanent results, off-platform selling, rival platforms,
  profanity, attacking competitors. The AI also catches paraphrases. Each one shows a platform warning and
  drops viewers; 3 strikes cut the live (`CONFIG.strikeLimit`). Can be turned off in setup.

### Missions, challenges and status (`public/game.js`)
Rehearsal length is free: 2, 5, 10, 15, 30, 45 or 60 minutes, and any audience difficulty.
Longer sessions bring more random missions (3 at 2 min up to 8 at 45-60 min) with bigger targets, and more live
challenges: heart combo (all), superfan pop-ups (5 min+), tough buyer (15 min+, or any length on hard/extreme),
VIP buyers (30 min+). Missions cover the audience (viewers, engagement, hearts), sales (orders, basket calls,
flash sale), skill (score, answers, calling names, no silence, no prohibited words) and product knowledge
(saying the product name, the prepared selling points, specs, quality/guarantee). Audience targets come down on
harder crowds so it stays fair. Missions never change the 100-point score.

Status comes from the overall score of the latest rehearsal: 1-40 ไลฟ์อ่อนด๋อย, 41-60 นักไลฟ์ฝึกหัด,
61-80 จารย์ไลฟ์สดมาเอง, 81-100 โคตรเทพไลฟ์สดล้านแตก.

The shop name is asked once (right after signing in, or on the first visit without sign-in), saved on the
device and in the account, and shown on the live screen every session.

Feedback: a chime and hearts when the host makes a selling move, a bell and confetti on each order, a cheer
and confetti on missions and status-ups (sounds are synthesised; 🔔 button mutes; silent in Pre-record Live).
Mock viewers (offline) and the AI audience react to the product's facts and the host's latest words; coach tips
name the exact selling point, price or question to handle next.

### Scoring (100 points)
Built on the live-selling structure top hosts use (hook → product → trust → offer/urgency → close):
hook 15 · product pitch 20 · trust 10 · offer & urgency 15 · close/CTA 15 · engagement 15 · delivery 10.
Honesty limits: no words heard → max 30; under 120 transcript characters/min → max 30; talking < 35 % of
the time → max 45; no price or no call to action → max 60; each silence over 30 s → −5;
each prohibited-word strike → −5 (max −30); live cut by violations → max 25.

## Admin dashboard

**https://promptlive.getworkdone.space/admin** (password = Worker secret `ADMIN_PASSWORD`)

- AI cost today / 7 / 30 days in baht and USD, from the token counts Claude returns on every call
- cost per rehearsal, cost by feature and model, daily cost and session charts
- recent sessions (anonymous summaries only, no transcripts or personal data) and recent AI errors
- settings: AI on/off, live and report models, daily budget cap (AI pauses when reached),
  live comment interval, THB rate; estimated cost of a 15-minute rehearsal per model

Data lives in Cloudflare D1 (`promptlive-db`, schema in `migrations/`).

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

### Google sign-in (optional)
When `GOOGLE_CLIENT_ID` (var in `wrangler.jsonc`) and `AUTH_SECRET` (secret) are set, the app asks people to sign
in with Google before practising. Their level and practice history are stored in D1 (`users` table) and follow
them to any device; each session summary records the user. Without them the app works with no account.
1. Google Cloud Console → APIs & Services → OAuth consent screen: External, app name PromptLive, your support email.
2. Credentials → Create credentials → OAuth client ID → Web application.
   Authorized JavaScript origins: `https://promptlive.getworkdone.space` (no redirect URI needed).
3. Put the client ID in `wrangler.jsonc` → `GOOGLE_CLIENT_ID`.
4. `openssl rand -base64 48 | npx wrangler secret put AUTH_SECRET` (also signs the admin cookie)
5. `npx wrangler d1 migrations apply promptlive-db --remote`, then deploy.

### Roles, credits and payments (`src/billing.js`, needs Google sign-in)
- Roles: **Admin** (no limits), **Creator** and **Seller** (limits per tier set in /admin: longest session,
  pre-record live on/off, sessions per day). Everyone picks any audience difficulty. Set roles in /admin → users.
- Credits: 1 credit = 1 minute = 6 THB (admin can change the price). Packs of 5/10/20/30/60. New accounts get
  2 free credits (admin setting). A session reserves its length on the server at the start; unused whole minutes
  are refunded at the end. AI calls are only accepted for the user's own live session, so credits cannot be skipped.
- Stripe Checkout (THB). Run `bash tools/stripe-setup.sh` on the deploy machine: it asks for the secret key (sk_live_ or
  sk_test_, hidden), checks the account, creates the webhook endpoint and saves `STRIPE_SECRET_KEY` and
  `STRIPE_WEBHOOK_SECRET` as Worker secrets. Or set them by hand:
  Webhook endpoint: `https://promptlive.getworkdone.space/api/stripe/webhook`, events
  `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`.
  The app also confirms the payment itself when the user returns from Stripe.
- My dashboard (in the app): credits and payments, time practised, scores and improvement, status, badges,
  AI advice, history, and the recordings kept on that device (IndexedDB, latest 15) to download.
- Admin dashboard: users with tier, credits, sessions, time, scores, sales, payments; change tier, add or remove
  credits, mark ⭐ talented users, notes; tier limits; pre-record switch; revenue.

### Admin password
```bash
npx wrangler secret put ADMIN_PASSWORD
```

### Deploy
```bash
npm install && npx wrangler d1 migrations apply promptlive-db --remote && npx wrangler deploy
```
Serves `public/` and the Worker on the Cloudflare Workers free plan, at `promptlive.getworkdone.space`.

## Files
- `public/index.html`, `public/styles.css`: screens
- `public/app.js`: camera, audience simulation, coach, AI calls, scoring, recording (tunables in `CONFIG`)
- `public/data.js`: product categories and Thai chat content
- `public/game.js`: levels, missions, sound effects, confetti, tough-buyer questions
- `src/worker.js`: AI endpoints (prompts, JSON schemas, rate limit, usage logging)
- `src/admin.js`, `public/admin/`: admin dashboard (login, settings, pricing, summaries)
- `migrations/`: D1 database schema
- `wrangler.jsonc`: Cloudflare config
