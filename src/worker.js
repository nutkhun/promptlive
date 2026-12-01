// PromptLive Worker: serves the static app, the AI endpoints and the admin dashboard.
//   POST /api/live     -> live "director": audience comments, coaching hint, window score
//   POST /api/report   -> end-of-session scored report
//   POST /api/session  -> anonymous session summary (for the admin dashboard)
//   POST /api/transcribe -> Thai speech-to-text fallback (Whisper on Workers AI, binding AI)
//   GET  /api/status   -> whether AI is available right now
//   GET  /api/me, POST /api/auth/google, /api/auth/logout, /api/progress -> Google sign-in (see auth.js)
//   /admin, /api/admin/* -> password-protected dashboard (see admin.js)
// Secrets: ANTHROPIC_API_KEY, ADMIN_PASSWORD, AUTH_SECRET. Var: GOOGLE_CLIENT_ID. Data lives in D1 (binding DB).
import Anthropic from '@anthropic-ai/sdk';
import { handleAdmin, getSettings, todayCost, bangkokDay, priceOf } from './admin.js';
import { handleAuth, userIdFrom, authEnabled } from './auth.js';
import { startSession, refundUnused, sessionAllowed, createCheckout, confirmCheckout, stripeWebhook, dashboard } from './billing.js';
import { userChat } from './chat.js';

const MAX_LIVE_BODY = 40_000;
const MAX_REPORT_BODY = 120_000;
const MAX_SESSION_BODY = 160_000; // the end of a session carries its full review
const MAX_AUDIO_BYTES = 1_500_000;
const WHISPER = '@cf/openai/whisper-large-v3-turbo';
// Whisper sometimes "hears" these on near-silent clips
const HALLUCINATIONS = ['ขอบคุณที่รับชม', 'ซับไตเติ้ล', 'subtitles by', 'โปรดติดตามตอนต่อไป', 'thank you for watching'];
const MOVE_KEYS = ['greet', 'benefit', 'demo', 'proof', 'price', 'urgency', 'cta', 'engage'];
const CRITERIA = ['hook', 'pitch', 'trust', 'offer', 'close', 'engage'];
const RULE_IDS = ['medical', 'absolute', 'result', 'offplatform', 'platform', 'profanity', 'disparage'];

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

// Is AI allowed right now? Checks the key, the admin on/off switch and today's budget.
async function aiState(env) {
  const settings = await getSettings(env);
  if (!env.ANTHROPIC_API_KEY) return { ok: false, reason: 'no_key', settings };
  if (!settings.ai_enabled) return { ok: false, reason: 'disabled', settings };
  if (settings.daily_budget_usd > 0 && (await todayCost(env)) >= settings.daily_budget_usd) return { ok: false, reason: 'budget', settings };
  return { ok: true, reason: '', settings };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === '/admin' || path.startsWith('/admin/') || path.startsWith('/api/admin/')) return handleAdmin(request, env, url);
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);

    if (path === '/api/status') {
      const st = await aiState(env);
      return json({ ai: st.ok, reason: st.reason, live_interval_sec: st.settings.live_interval_sec, stt: Boolean(env.AI) });
    }
    if (path === '/api/me') return handleAuth(request, env, path);
    if (path === '/api/dashboard' && request.method === 'GET') {
      const uid = authEnabled(env) ? await userIdFrom(request, env) : null;
      return uid ? dashboard(env, uid) : json({ error: 'signed_out' }, 401);
    }
    // One past session's full review, for its owner only.
    if (path === '/api/session/review' && request.method === 'GET') {
      const uid = authEnabled(env) ? await userIdFrom(request, env) : null;
      if (!uid) return json({ error: 'signed_out' }, 401);
      const row = await env.DB.prepare('SELECT review FROM sessions WHERE id = ? AND user_id = ?').bind(url.searchParams.get('id') || '', uid).first();
      if (!row?.review) return json({ error: 'not_found' }, 404);
      return new Response(row.review, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
    }
    // Chat with the admins (signed-in users only).
    if (path === '/api/chat' || path.startsWith('/api/chat/')) {
      if (request.method === 'POST' && request.headers.get('origin') !== url.origin) return json({ error: 'forbidden' }, 403);
      const uid = authEnabled(env) ? await userIdFrom(request, env).catch(() => null) : null;
      if (!uid) return json({ error: 'signed_out' }, 401);
      return userChat(request, env, uid, url);
    }
    // Stripe calls this from its servers (no Origin header); it is verified by signature instead.
    if (path === '/api/stripe/webhook' && request.method === 'POST') return stripeWebhook(request, env);
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

    // Only this site's own pages may call these endpoints.
    if (request.headers.get('origin') !== url.origin) return json({ error: 'forbidden' }, 403);
    if (path.startsWith('/api/auth/') || path === '/api/progress' || path === '/api/profile') return handleAuth(request, env, path);
    // With sign-in on, every session and AI call belongs to a signed-in user (credits are checked on the server).
    const uid = authEnabled(env) ? await userIdFrom(request, env).catch(() => null) : null;
    if (authEnabled(env) && !uid) return json({ error: 'signed_out' }, 401);
    if (path === '/api/session/start' || path === '/api/credits/checkout' || path === '/api/credits/confirm') {
      const raw = await request.text();
      if (raw.length > 4000) return json({ error: 'too_large' }, 413);
      let b;
      try { b = JSON.parse(raw); } catch { return json({ error: 'bad_json' }, 400); }
      if (path === '/api/session/start') return startSession(env, uid, b);
      if (!uid) return json({ error: 'signed_out' }, 401);
      return path === '/api/credits/checkout' ? createCheckout(env, uid, url.origin, b) : confirmCheckout(env, uid, b);
    }
    if (env.AI_LIMIT) {
      const ip = request.headers.get('cf-connecting-ip') || 'unknown';
      const { success } = await env.AI_LIMIT.limit({ key: ip });
      if (!success) return json({ error: 'rate_limited' }, 429);
    }

    if (path === '/api/transcribe') {
      if (uid && !(await sessionAllowed(env, uid, request.headers.get('x-session-id')))) return json({ error: 'no_session' }, 403);
      return transcribe(request, env, ctx);
    }
    const route = { '/api/live': 'live', '/api/report': 'report', '/api/session': 'session' }[path];
    if (!route) return json({ error: 'not_found' }, 404);
    const raw = await request.text();
    if (raw.length > { live: MAX_LIVE_BODY, report: MAX_REPORT_BODY, session: MAX_SESSION_BODY }[route]) return json({ error: 'too_large' }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: 'bad_json' }, 400); }

    if (route === 'session') {
      ctx.waitUntil(saveSession(env, body, uid).catch((e) => console.error('session save failed', e)));
      return json({ ok: true });
    }
    if (uid && !(await sessionAllowed(env, uid, body.session_id))) return json({ error: 'no_session' }, 403);

    const st = await aiState(env);
    if (!st.ok) return json({ error: st.reason }, 503);
    const model = route === 'live' ? st.settings.live_model : st.settings.report_model;
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, ...(env.ANTHROPIC_BASE_URL ? { baseURL: env.ANTHROPIC_BASE_URL } : {}) });
    const started = Date.now();
    const log = (status, response) => ctx.waitUntil(logCall(env, {
      route, session_id: body.session_id, model: response?.model || model, usage: response?.usage, ms: Date.now() - started, status,
    }).catch((e) => console.error('usage log failed', e)));
    try {
      const { out, response } = route === 'live'
        ? await callClaude(client, model, 'low', 3000, LIVE_SYSTEM, liveSchema(), liveUser(body))
        : await callClaude(client, model, 'medium', 12000, REPORT_SYSTEM, reportSchema(), reportUser(body));
      log('ok', response);
      return json(route === 'live' ? cleanLive(out, body) : cleanReport(out));
    } catch (error) {
      log(error.code || (error instanceof Anthropic.APIError ? `http_${error.status}` : 'error'), error.response);
      if (error instanceof Anthropic.RateLimitError) return json({ error: 'ai_busy' }, 429);
      if (error instanceof Anthropic.AuthenticationError) return json({ error: 'ai_key_invalid' }, 502);
      if (error instanceof Anthropic.APIError) return json({ error: 'ai_error', status: error.status }, 502);
      return json({ error: String(error?.message || error).slice(0, 200) }, 502);
    }
  },
};

async function callClaude(client, model, effort, maxTokens, system, schema, userText) {
  const response = await client.beta.messages.create({
    model,
    max_tokens: maxTokens,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    output_config: { effort, format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content: userText }],
  });
  const fail = (code) => Object.assign(new Error(code), { code, response });
  if (response.stop_reason === 'refusal') throw fail('refused');
  if (response.stop_reason === 'max_tokens') throw fail('truncated');
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  try { return { out: JSON.parse(text), response }; } catch { throw fail('bad_output'); }
}

/* ---------------- speech-to-text fallback ---------------- */
async function transcribe(request, env, ctx) {
  if (!env.AI) return json({ error: 'stt_not_configured' }, 503);
  if (env.STT_LIMIT) {
    const { success } = await env.STT_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') || 'unknown' });
    if (!success) return json({ error: 'rate_limited' }, 429);
  }
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_AUDIO_BYTES) return json({ error: 'too_large' }, 413);
  if (buf.byteLength < 800) return json({ text: '' });
  let hint = '';
  try { hint = decodeURIComponent(request.headers.get('x-hint') || '').slice(0, 220); } catch { /* bad header */ }
  const started = Date.now();
  const sessionId = (request.headers.get('x-session-id') || '').slice(0, 40) || null;
  try {
    const out = await env.AI.run(WHISPER, {
      audio: Buffer.from(buf).toString('base64'),
      task: 'transcribe',
      language: 'th',
      vad_filter: true,
      ...(hint ? { initial_prompt: hint } : {}),
    });
    let text = String(out?.text || '').trim();
    if (HALLUCINATIONS.some((h) => text.toLowerCase().replace(/[.\s!]/g, '') === h.replace(/\s/g, ''))) text = '';
    ctx.waitUntil(logCall(env, { route: 'transcribe', session_id: sessionId, model: 'whisper-large-v3-turbo', usage: { audio_seconds: out?.transcription_info?.duration || 0 }, ms: Date.now() - started, status: 'ok' }).catch(() => {}));
    return json({ text: text.slice(0, 2000) });
  } catch (error) {
    console.error('whisper failed', error);
    ctx.waitUntil(logCall(env, { route: 'transcribe', session_id: sessionId, model: 'whisper-large-v3-turbo', usage: null, ms: Date.now() - started, status: 'stt_error' }).catch(() => {}));
    return json({ error: 'stt_failed' }, 502);
  }
}

/* ---------------- usage + session logging (D1) ---------------- */
async function logCall(env, { route, session_id, model, usage, ms, status }) {
  if (!env.DB) return;
  const u = usage || {};
  const inTok = u.input_tokens || 0, outTok = u.output_tokens || 0;
  const cr = u.cache_read_input_tokens || 0, cw = u.cache_creation_input_tokens || 0;
  const p = priceOf(model);
  const cost = p.perMinute ? ((u.audio_seconds || 0) / 60) * p.perMinute : (inTok * p.in + outTok * p.out + cr * p.cr + cw * p.cw) / 1e6;
  const now = Date.now();
  await env.DB.prepare(`INSERT INTO ai_calls (ts, day, session_id, route, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, latency_ms, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(now, bangkokDay(now), typeof session_id === 'string' ? session_id.slice(0, 40) : null, route, String(model).slice(0, 60), inTok, outTok, cr, cw, cost, ms, String(status).slice(0, 40))
    .run();
}

const int = (v, max = 1e9) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : null; };
const pickStr = (v, allowed) => (allowed.includes(v) ? v : null);

// Per-criterion scores (0-10) for the dashboard's progress charts.
const CRIT_KEYS = ['hook', 'pitch', 'trust', 'offer', 'close', 'engage', 'delivery'];
function critScores(c) {
  if (!c || typeof c !== 'object') return null;
  const out = {};
  for (const k of CRIT_KEYS) if (Number.isFinite(c[k])) out[k] = Math.max(0, Math.min(10, Math.round(c[k] * 10) / 10));
  return out;
}

async function saveSession(env, b, uid = null) {
  if (!env.DB || typeof b.id !== 'string' || !/^[\w-]{8,40}$/.test(b.id)) return;
  const now = Date.now();
  if (b.phase === 'start') {
    if (authEnabled(env)) return; // with sign-in on, sessions start through /api/session/start (credits)
    await env.DB.prepare(`INSERT OR IGNORE INTO sessions (id, started_at, day, mode, skin, category, difficulty, minutes, device, installed, ai, user_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(b.id, now, bangkokDay(now), pickStr(b.mode, ['rehearsal', 'live']), pickStr(b.skin, ['tiktok', 'shopee']),
        typeof b.category === 'string' ? b.category.slice(0, 20) : null, pickStr(b.difficulty, ['easy', 'normal', 'hard', 'extreme', 'chatty']),
        int(b.minutes, 120), pickStr(b.device, ['phone', 'desktop']), b.installed ? 1 : 0, b.ai ? 1 : 0, uid)
      .run();
    return;
  }
  if (b.phase === 'end') {
    const owner = await env.DB.prepare('SELECT user_id FROM sessions WHERE id = ?').bind(b.id).first();
    // only the owner may finish a session (with sign-in on, every session has an owner)
    if (!owner || (authEnabled(env) ? owner.user_id !== uid : owner.user_id && owner.user_id !== uid)) return;
    const advice = b.advice && typeof b.advice === 'object' ? JSON.stringify({
      headline: str(b.advice.headline, 200), fixes: (Array.isArray(b.advice.fixes) ? b.advice.fixes : []).slice(0, 4).map((x) => str(x, 160)),
      strengths: (Array.isArray(b.advice.strengths) ? b.advice.strengths : []).slice(0, 3).map((x) => str(x, 160)),
      weakest: str(b.advice.weakest, 40), product: str(b.advice.product, 100), crit: critScores(b.advice.crit),
    }) : null;
    let review = null;
    if (b.review && typeof b.review === 'object' && !Array.isArray(b.review)) {
      const s = JSON.stringify(b.review);
      if (s.length <= 150_000) review = s;
    }
    await env.DB.prepare(`UPDATE sessions SET ended_at = ?, duration_sec = ?, score = ?, score_source = ?, peak_viewers = ?, purchases = ?,
      questions = ?, answered = ?, violations = ?, suspended = ?, stt = ?, items = ?, sales_thb = ?, missions_done = ?, missions_total = ?, advice = ?, review = ?
      WHERE id = ? AND ended_at IS NULL`)
      .bind(now, int(b.duration_sec, 7200), int(b.score, 100), pickStr(b.score_source, ['ai', 'offline', 'none']), int(b.peak_viewers),
        int(b.purchases), int(b.questions), int(b.answered), int(b.violations), b.suspended ? 1 : 0, pickStr(b.stt, ['browser', 'server', 'none']),
        int(b.items, 100000), int(b.sales_thb, 100000000), int(b.missions_done, 20), int(b.missions_total, 20), advice, review, b.id)
      .run();
    if (uid) await refundUnused(env, b.id, uid, b.duration_sec);
  }
}

/* ---------------- live director ---------------- */

const LIVE_SYSTEM = `You simulate the audience of a Thai live-commerce stream (TikTok Live / Shopee Live) for a host who is REHEARSING. Every ~15 seconds you receive what the host just said (Thai speech-to-text, may contain recognition errors), performance numbers, the product, the open viewer questions and the host's mission. You reply with JSON.

Your goals, in order:
1. Realism. Comments must react to what the host actually said in the latest transcript: ask follow-ups about the exact claim, react to a price they just said, ask the question a real buyer would ask next, call out a vague or contradictory claim. Never generic filler when the host said something concrete.
2. Honesty about performance. The audience mirrors the host. If the host is silent, mumbling, off-topic, or rambling with no product info, viewers get bored, confused or leave ("เงียบจัง", "ขายอะไรคะ", "ไปละ"). If the host is energetic, specific, answers questions and pushes a clear offer, viewers get excited and buy ("CF ค่ะ", "กดตะกร้าแล้ว").
3. Training value. Questions should make the host practise (use the product facts so questions are specific, e.g. sizes, warranty, shipping, promo): price, shipping, sizes/colours/specs for the category, objections, and repeat unanswered questions impatiently.

Audience by difficulty:
- "easy": kind, loyal fans. Mostly warm praise and hype ("แม่ค้าน่ารัก", "ร้านนี้ไม่เคยผิดหวัง"), a few easy questions, buy readily once the price is clear. No haggling.
- "normal": ordinary buyers asking reasonable questions that follow from what the host said (price, size, shipping, how to use).
- "hard": many detailed questions in a row (specs, ingredients, warranty, comparisons), some doubt.
- "extreme": rapid-fire questions, heavy haggling ("ลดได้อีกไหม", "ร้านอื่นถูกกว่า"), compares with competitors, impatient when ignored.
- "chatty" (คนไทย): friendly viewers who keep pulling the host into small talk unrelated to the product: ask if the host has eaten, the weather, where they live, their clothes or hair, last night's drama, their pets, gossip, tell stories about their own day, and follow up on each other's stories. About half of the comments are off-topic. If the host joins the small talk for long, the chat drifts further and nobody buys; if the host answers briefly and warmly and steers back to the product, the viewers follow and some buy. Off-topic comments are not questions to track: leave answer_keywords empty.

Stay on this product and on what the host said:
- Every comment is about the pinned product (its name, the facts given) or a direct reaction to the host's latest words. Never invent features, sizes, colours or claims the facts do not support, and never talk about a different kind of product.
- When the host states a fact (a spec, a benefit, the price, the guarantee), react to THAT fact or ask the natural follow-up about it.
- If the host has not said the product's name for over 60 seconds, a newcomer may ask what is being sold ("ขายอะไรอยู่คะ").
- If the host makes a claim that contradicts the product facts, a viewer politely questions it.

Rules for comments:
- Write like real Thai live-chat: short (usually 2-12 words), casual, ค่ะ/ครับ/คะ, slang and emoji sometimes, occasional typo is fine.
- Names: Thai nicknames (มิ้นท์, พี่ปุ้ย, เจ๊หมวย, ...) or handles (nong.ploy, golf1990). Vary them.
- Never more comments than comment_budget. If comment_budget is 0, return an empty list.
- For kind "question", fill answer_keywords with 2-5 Thai words the host would naturally say when answering (e.g. for "ส่งฟรีไหม" -> ["ส่งฟรี","ค่าส่ง","ฟรี"]). For other kinds use an empty list.
- Nothing hateful, sexual or about real people. No URLs.

answered_question_ids: ids of open questions the host clearly answered in the latest transcript.

purchases: new orders in this window. Be strict and realistic: 0 if the host never stated a price or never asked people to buy; at most about 5% of viewers; more right after a clear call to action, during a flash sale, or after an answered buying question.

window_score (0-10, be strict): how well the host performed in THIS window as a live seller. 0-2 silence or nonsense, 3-4 talking but vague/no selling, 5-6 decent product talk but missing offer/CTA/engagement, 7-8 specific benefits + clear offer or CTA + engages chat, 9-10 professional top-seller level.

moves: which core selling moves the host clearly did in the latest transcript (greet newcomers, benefit = concrete benefit/pain point, demo = showing/using the product, proof = reviews/sales numbers/personal use/certification, price, urgency = scarcity/time limit, cta = tell viewers to buy/press basket, engage = ask viewers to type/answer chat/call names).

violations: only when check_rules is true. List claims in the LATEST transcript that break Thai FDA (อย.) advertising rules or live-commerce platform policy, including paraphrases a word list would miss. rule is one of: medical (claims to treat/cure/prevent disease, replace medicine), absolute (best/No.1/100%/guaranteed results/no side effects/"อย. รับรองปลอดภัย"), result (fast or permanent results, e.g. whiter in 7 days, lose 10 kg), offplatform (LINE, phone number, bank transfer, buying outside the app), platform (naming a rival platform listed in rival_platforms), profanity, disparage (attacking competitors). severity 2 for medical, offplatform and profanity, otherwise 1. quote = the exact words from the transcript. Only clear cases; an empty list when nothing is wrong.

hint: ONE short Thai coaching line (max ~70 characters) for the teleprompter telling the host the single most valuable thing to do next. Make it concrete for THIS product: quote the exact unsaid selling point or spec from the list, the real price numbers, the product name, or the open question to answer - never generic advice like "พูดจุดเด่น". Examples of the style: "ยังไม่บอกราคา: ปกติ 1,590 วันนี้ 890 บาท", "ตอบคุณมิ้นท์ก่อน: ส่งฟรี 1-3 วัน", "พูดจุดเด่น: แบตอยู่ได้ 30 ชม.", "พูดชื่อสินค้าซ้ำ คนเพิ่งเข้ามาไม่รู้ว่าขายอะไร". When nothing is urgent, coach a professional technique that fits the moment: a 15-second recap for newcomers every 3-5 minutes (what is being sold, normal vs live price, basket number), the price ladder (normal -> live -> voucher -> per day), a 1/2/3 bundle when nobody buys, a one-character poll when viewers drop, reading a question aloud with the name then answering and re-closing, honest scarcity with real numbers, thanking buyers by display name. Empty string if the host is doing very well and nothing is urgent.`;

function liveSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['comments', 'answered_question_ids', 'purchases', 'window_score', 'moves', 'violations', 'hint'],
    properties: {
      comments: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false,
          required: ['name', 'text', 'kind', 'answer_keywords'],
          properties: {
            name: { type: 'string' },
            text: { type: 'string' },
            kind: { type: 'string', enum: ['question', 'reaction', 'hype', 'objection', 'buy', 'bored'] },
            answer_keywords: { type: 'array', items: { type: 'string' } },
          },
        },
      },
      answered_question_ids: { type: 'array', items: { type: 'string' } },
      purchases: { type: 'integer' },
      window_score: { type: 'number' },
      moves: {
        type: 'object', additionalProperties: false, required: MOVE_KEYS,
        properties: Object.fromEntries(MOVE_KEYS.map((k) => [k, { type: 'boolean' }])),
      },
      violations: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false,
          required: ['quote', 'rule', 'severity'],
          properties: { quote: { type: 'string' }, rule: { type: 'string', enum: RULE_IDS }, severity: { type: 'integer' } },
        },
      },
      hint: { type: 'string' },
    },
  };
}

const str = (v, n) => String(v ?? '').slice(0, n);

function liveUser(b) {
  return [
    `Category: ${str(b.category, 60)}`,
    `Pinned product: ${str(b.product?.name, 120)} | live price ${str(b.product?.price, 12)} THB | normal price ${str(b.product?.orig, 12)} THB`,
    `Product facts (the truth about this product; a viewer may question the host if they contradict these or invent claims): ${str(b.facts, 1200) || '-'}`,
    `Selling points / specs of the pinned product the host has NOT said yet: ${(b.not_said_yet || []).slice(0, 8).map((x) => str(x, 100)).join(' | ') || '(all covered)'}`,
    `Seconds since the host last said the product's name: ${Math.round(Number(b.name_last_said_sec_ago) || 0)}`,
    `Shop name: ${str(b.shop, 60) || '-'}`,
    `Other products in basket: ${(b.others || []).slice(0, 9).map((p) => str(p, 80)).join(', ') || '-'}`,
    `Screen: ${str(b.screen, 20)} | difficulty: ${str(b.difficulty, 10)} | elapsed: ${Math.round(b.elapsed || 0)}s`,
    `Viewers now: ${b.viewers | 0} | orders so far: ${b.purchases | 0} | comment_budget: ${b.comment_budget | 0}`,
    `Mission: ${str(b.mission, 160)}`,
    b.flash ? `FLASH SALE ACTIVE: ${str(b.flash, 160)}` : 'No flash sale right now.',
    `Performance numbers (last 15s): talking ${b.metrics?.talk ?? '?'}%, voice energy ${b.metrics?.energy ?? '?'}%, current silence ${b.metrics?.silence ?? '?'}s, looking at camera ${b.metrics?.facing ?? '?'}%`,
    `Moves done earlier in the session: ${str(b.moves_so_far, 200)}`,
    `Open viewer questions (id: text, seconds waiting):\n${(b.open_questions || []).slice(0, 8).map((q) => `- ${str(q.id, 12)}: ${str(q.text, 120)} (${q.age | 0}s)`).join('\n') || '- none'}`,
    `check_rules: ${b.check_rules ? 'true' : 'false'} | rival_platforms: ${(b.rival_platforms || []).slice(0, 6).map((x) => str(x, 20)).join(', ')}`,
    `Recent chat:\n${(b.recent_comments || []).slice(-10).map((c) => `- ${str(c, 120)}`).join('\n') || '- none'}`,
    `Host speech, earlier (for context):\n${str(b.transcript_earlier, 2500) || '(nothing)'}`,
    `Host speech, LATEST window (react to this):\n${str(b.transcript_latest, 2500) || '(the host said nothing audible)'}`,
  ].join('\n');
}

function cleanLive(out, body) {
  const budget = Math.max(0, Math.min(8, body.comment_budget | 0));
  const openIds = new Set((body.open_questions || []).map((q) => String(q.id)));
  return {
    comments: (Array.isArray(out.comments) ? out.comments : []).slice(0, budget).map((c) => ({
      name: str(c.name, 30) || 'ผู้ชม',
      text: str(c.text, 140),
      kind: ['question', 'reaction', 'hype', 'objection', 'buy', 'bored'].includes(c.kind) ? c.kind : 'reaction',
      answer_keywords: (Array.isArray(c.answer_keywords) ? c.answer_keywords : []).slice(0, 6).map((k) => str(k, 30)),
    })).filter((c) => c.text),
    answered_question_ids: (out.answered_question_ids || []).map(String).filter((id) => openIds.has(id)),
    purchases: Math.max(0, Math.min(Math.ceil((body.viewers | 0) * 0.06) + 1, out.purchases | 0)),
    window_score: Math.max(0, Math.min(10, Number(out.window_score) || 0)),
    moves: Object.fromEntries(MOVE_KEYS.map((k) => [k, Boolean(out.moves?.[k])])),
    violations: body.check_rules ? (Array.isArray(out.violations) ? out.violations : []).slice(0, 3)
      .filter((v) => RULE_IDS.includes(v.rule) && v.quote)
      .map((v) => ({ quote: str(v.quote, 80), rule: v.rule, severity: v.severity === 2 ? 2 : 1 })) : [],
    hint: str(out.hint, 120),
  };
}

/* ---------------- end-of-session report ---------------- */

const REPORT_SYSTEM = `You are a strict, experienced Thai live-commerce coach who trains TikTok Shop and Shopee Live hosts. You review one rehearsal and score it honestly. Your feedback must help a beginner improve; flattering scores are harmful.

Score these six criteria from 0 to 10 using the transcript (Thai speech-to-text; ignore small recognition errors), the viewer-question log, and the measured numbers:

hook - Opening and retention: starts talking within seconds with a reason to stay (pain point, big offer, teaser), greets newcomers, re-hooks people who join later.
pitch - Product presentation: clear what the product is, concrete benefits tied to a pain point, specific details (size, ingredients, specs, results), demonstration words ("ดูนะ", "ทาให้ดู"). Vague praise ("ดีมาก ๆ") scores low.
trust - Trust building: reviews, sales numbers, personal experience, certification (อย.), honest answers to doubts/objections. No exaggerated or medical claims.
offer - Offer and urgency: states the price clearly, anchors it against the normal price, adds gifts/codes, scarcity or a time limit, runs flash sales well.
close - Closing: explicit calls to action (กดตะกร้า, กดสั่ง, CF), repeated regularly (about every 2-3 minutes in a long session), countdown or confirmation of buyers.
engage - Audience engagement: answers viewer questions (use the log), calls viewers by name, asks people to type in chat, handles objections calmly. On difficulty "chatty", also judge whether the host answered small talk briefly and warmly and brought the conversation back to the product, instead of being pulled away from selling.

Prohibited or exaggerated claims (listed under "Rule violations") break Thai FDA (อย.) and platform rules: they must lower trust (and offer, if about price or results). If the live was cut for violations, say so in the summary. Mention the most serious one in fixes with a compliant alternative line.

Calibration (follow it):
- Mostly silent, mumbling, or talking without selling: 0-2 on most criteria.
- Talks continuously but vaguely, never states price or CTA: pitch 2-4, offer 0-2, close 0-2.
- A typical new seller who covers the basics: 4-6.
- Only give 8+ when you can quote clear evidence from the transcript. 9-10 is top professional level.
- If the transcript is very short or empty, scores must be very low. Never invent evidence.

For each criterion give a one-sentence Thai reason and a short verbatim quote from the transcript as evidence (empty string if none).
Then give: 2-3 strengths (Thai, specific), the 3 most important fixes (Thai) each with "say_this" - an example line the host could say next time for THIS product, a rewritten opening hook line (Thai), and a 1-2 sentence Thai summary. Be direct and kind.`;

function reportSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['criteria', 'strengths', 'fixes', 'better_hook', 'summary'],
    properties: {
      criteria: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false,
          required: ['key', 'score', 'reason', 'quote'],
          properties: {
            key: { type: 'string', enum: CRITERIA },
            score: { type: 'number' },
            reason: { type: 'string' },
            quote: { type: 'string' },
          },
        },
      },
      strengths: { type: 'array', items: { type: 'string' } },
      fixes: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false,
          required: ['title', 'why', 'say_this'],
          properties: { title: { type: 'string' }, why: { type: 'string' }, say_this: { type: 'string' } },
        },
      },
      better_hook: { type: 'string' },
      summary: { type: 'string' },
    },
  };
}

function reportUser(b) {
  const m = b.metrics || {};
  return [
    `Mode: ${str(b.mode, 20)} | screen: ${str(b.screen, 20)} | difficulty: ${str(b.difficulty, 10)} | duration: ${Math.round(b.duration || 0)}s`,
    `Category: ${str(b.category, 60)}`,
    `Products: ${(b.products || []).slice(0, 10).map((p) => `${str(p.name, 80)} (live ${str(p.price, 10)} / normal ${str(p.orig, 10)} THB)${p.facts ? ` — facts the host prepared: ${str(p.facts, 500)}` : ''}`).join('; ')}`,
    `Measured: talking ${m.talk ?? '?'}% of the time, avg voice energy ${m.energy ?? '?'}%, longest silence ${m.longest_silence ?? '?'}s, silences over 10s: ${m.silences10 ?? '?'}, over 30s: ${m.silences30 ?? '?'}, first words at ${m.first_speech ?? '?'}s, looking at camera ${m.facing ?? '?'}%, smiling ${m.smile ?? '?'}%, filler words per minute ${m.fillers_pm ?? '?'}, transcript characters per minute ${m.chars_pm ?? '?'}`,
    `Viewers: start ${b.viewers?.start ?? '?'}, peak ${b.viewers?.peak ?? '?'}, end ${b.viewers?.end ?? '?'}; orders: ${b.purchases ?? 0}`,
    `Mission: ${str(b.mission, 200)}`,
    `Flash sales / rescue challenges: ${str(b.specials, 600) || 'none'}`,
    `Viewer questions (time, text, answered?):\n${(b.questions || []).slice(0, 60).map((q) => `- [${str(q.t, 6)}] ${str(q.text, 120)} -> ${q.answered ? 'answered' : 'NOT answered'}`).join('\n') || '- none'}`,
    `Rule violations (time, quote, rule):\n${(b.violations || []).slice(0, 20).map((v) => `- [${str(v.t, 6)}] "${str(v.quote, 80)}" ${str(v.rule, 60)}`).join('\n') || '- none'}${b.suspended ? '\nTHE LIVE WAS CUT BY THE PLATFORM FOR REPEATED VIOLATIONS.' : ''}`,
    `Transcript with timestamps:\n${str(b.transcript, 16000) || '(empty: the speech recognizer heard nothing)'}`,
  ].join('\n');
}

function cleanReport(out) {
  const byKey = {};
  for (const c of Array.isArray(out.criteria) ? out.criteria : []) {
    if (CRITERIA.includes(c.key) && !byKey[c.key]) {
      byKey[c.key] = { score: Math.max(0, Math.min(10, Number(c.score) || 0)), reason: str(c.reason, 300), quote: str(c.quote, 200) };
    }
  }
  return {
    criteria: byKey,
    strengths: (out.strengths || []).slice(0, 4).map((s) => str(s, 240)),
    fixes: (out.fixes || []).slice(0, 4).map((f) => ({ title: str(f.title, 120), why: str(f.why, 300), say_this: str(f.say_this, 300) })),
    better_hook: str(out.better_hook, 300),
    summary: str(out.summary, 500),
  };
}
