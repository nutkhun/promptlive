import { ROLES, addCredits } from './billing.js';
import { adminChat, adminUnread } from './chat.js';
// Admin dashboard back end: password login, settings, pricing and usage summaries.
// The dashboard page itself lives in public/admin/ and is only served after login.

// USD per million tokens. in = input, out = output (thinking included), cr = cache read, cw = cache write (5-min).
export const PRICES = {
  'claude-opus-5-5': { label: 'Claude Opus 5.5', in: 4, out: 20, cr: 0.2, cw: 5 },
  'claude-sonnet-5-5': { label: 'Claude Sonnet 5.5', in: 2, out: 10, cr: 0.1, cw: 2.5 },
  'claude-haiku-5-5': { label: 'Claude Haiku 5.5', in: 0.1, out: 0.5, cr: 0.01, cw: 0.125 },
  'claude-opus-5': { label: 'Claude Opus 5', in: 5, out: 25, cr: 0.5, cw: 6.25 },
  'claude-opus-4-8': { label: 'Claude Opus 4.8', in: 5, out: 25, cr: 0.5, cw: 6.25 },
  'claude-sonnet-5': { label: 'Claude Sonnet 5', in: 2, out: 10, cr: 0.2, cw: 2.5 },
  // Workers AI speech-to-text, billed per audio minute (approximate list price)
  'whisper-large-v3-turbo': { label: 'Whisper (ถอดเสียง)', perMinute: 0.00051, in: 0, out: 0, cr: 0, cw: 0 },
};
export const MODEL_CHOICES = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
const PRICE_KEYS = Object.keys(PRICES).sort((a, b) => b.length - a.length);
export function priceOf(model) {
  const m = String(model || '');
  return PRICES[m] || PRICES[PRICE_KEYS.find((k) => m.startsWith(k))] || PRICES['claude-opus-5-5'];
}

export const bangkokDay = (ms) => new Date(ms + 7 * 3600e3).toISOString().slice(0, 10);

const defaults = (env) => ({
  ai_enabled: true,
  live_model: env.LIVE_MODEL || 'claude-opus-5-5',
  report_model: env.REPORT_MODEL || 'claude-opus-5-5',
  daily_budget_usd: 20,
  live_interval_sec: 15,
  thb_rate: 33,
  // credits and tiers (used when Google sign-in is on)
  prerecord_enabled: true,
  trial_credits: 2,
  credit_price_thb: 6,
  packs: [5, 10, 20, 30, 60],
  tiers: {
    creator: { max_minutes: 60, prerecord: true, daily_sessions: 0 },
    seller: { max_minutes: 60, prerecord: true, daily_sessions: 0 },
  },
});

let settingsCache = null;
let settingsAt = 0;
export async function getSettings(env) {
  if (settingsCache && Date.now() - settingsAt < 15000) return settingsCache;
  const s = defaults(env);
  if (env.DB) {
    try {
      const { results } = await env.DB.prepare('SELECT key, value FROM settings').all();
      for (const r of results) if (r.key in s) s[r.key] = JSON.parse(r.value);
    } catch (e) { console.error('settings read failed', e); }
  }
  settingsCache = s;
  settingsAt = Date.now();
  return s;
}

let costCache = { day: '', value: 0, at: 0 };
export async function todayCost(env) {
  if (!env.DB) return 0;
  const day = bangkokDay(Date.now());
  if (costCache.day === day && Date.now() - costCache.at < 15000) return costCache.value;
  try {
    const r = await env.DB.prepare('SELECT COALESCE(SUM(cost_usd), 0) AS c FROM ai_calls WHERE day = ?').bind(day).first();
    costCache = { day, value: r.c, at: Date.now() };
    return r.c;
  } catch { return 0; }
}

/* ---------------- auth ---------------- */
const COOKIE = 'pl_admin';
const enc = new TextEncoder();
async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
// The admin dashboard opens with the admin PIN alone (no Google sign-in needed).
// A short PIN is guarded by a lockout: 5 wrong tries per address, or 20 overall, within the window.
const LOCK_MS = 15 * 60e3, LOCK_PER_IP = 5, LOCK_ALL = 20;
const isAuthed = (request, env) => passwordCookieOk(request, env);
async function lockedOut(env, ip) {
  try {
    const f = await env.DB.prepare('SELECT SUM(ip = ?) AS mine, COUNT(*) AS total FROM admin_login_fail WHERE ts > ?').bind(ip, Date.now() - LOCK_MS).first();
    return (f?.mine || 0) >= LOCK_PER_IP || (f?.total || 0) >= LOCK_ALL;
  } catch { return false; } // table missing before the migration: fall back to the rate limit
}
async function noteFailure(env, ip) {
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO admin_login_fail (ts, ip) VALUES (?, ?)').bind(Date.now(), ip),
      env.DB.prepare('DELETE FROM admin_login_fail WHERE ts < ?').bind(Date.now() - 864e5),
    ]);
  } catch { /* table missing */ }
}

async function passwordCookieOk(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const c = (request.headers.get('cookie') || '').split(/;\s*/).find((x) => x.startsWith(`${COOKIE}=`));
  if (!c) return false;
  const [exp, sig] = c.slice(COOKIE.length + 1).split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await hmac(`${env.AUTH_SECRET || ""}:${env.ADMIN_PASSWORD}`, `admin:${exp}`));
}

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

function loginPage(message = '', status = 200) {
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return new Response(`<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PromptLive Admin</title><meta name="robots" content="noindex"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600&family=Prompt:wght@600;700&display=swap"><link rel="stylesheet" href="/styles.css">
<style>.login{max-width:380px;margin:12vh auto 0;padding:0 16px;display:flex;flex-direction:column;gap:16px}.login form{display:flex;flex-direction:column;gap:12px}.err{color:var(--bad);margin:0}</style></head>
<body><main class="login"><div class="logo"><span class="logo-dot"></span>PromptLive Admin</div>
<form method="post" action="/admin/login" class="card"><label class="lbl" for="pw">รหัส PIN แอดมิน</label><input id="pw" name="password" type="password" inputmode="numeric" autocomplete="current-password" required autofocus style="font:inherit;font-size:1.6rem;letter-spacing:.5em;text-align:center;color:var(--text);background:var(--panel2);border:1.5px solid var(--line);border-radius:12px;padding:12px 14px">
${message ? `<p class="err">${esc(message)}</p>` : ''}<button class="cta" type="submit">เข้าสู่ระบบ</button></form></main></body></html>`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}

export async function handleAdmin(request, env, url) {
  const path = url.pathname;
  const sameOrigin = request.headers.get('origin') === url.origin;

  if (path === '/admin/login' && request.method === 'POST') {
    if (!sameOrigin) return loginPage('คำขอไม่ถูกต้อง', 403);
    if (env.AI_LIMIT) {
      const { success } = await env.AI_LIMIT.limit({ key: `login:${request.headers.get('cf-connecting-ip') || ''}` });
      if (!success) return loginPage('ลองหลายครั้งเกินไป รอสักครู่แล้วลองใหม่', 429);
    }
    if (!env.ADMIN_PASSWORD) return loginPage('ยังไม่ได้ตั้งรหัสผ่านแอดมิน (ADMIN_PASSWORD) ใน Cloudflare', 503);
    const ip = request.headers.get('cf-connecting-ip') || '';
    if (await lockedOut(env, ip)) return loginPage('ใส่รหัสผิดหลายครั้ง ระบบล็อกไว้ชั่วคราว ลองใหม่ใน 15 นาที', 429);
    const form = await request.formData();
    const pw = String(form.get('password') || '').trim();
    const ok = safeEqual(await hmac('pw-check', pw), await hmac('pw-check', env.ADMIN_PASSWORD));
    if (!ok) { await noteFailure(env, ip); return loginPage('รหัสไม่ถูกต้อง', 401); }
    const exp = Date.now() + 7 * 864e5;
    const sig = await hmac(`${env.AUTH_SECRET || ""}:${env.ADMIN_PASSWORD}`, `admin:${exp}`);
    return new Response(null, { status: 303, headers: {
      location: '/admin/',
      'set-cookie': `${COOKIE}=${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=604800`,
    } });
  }
  if (path === '/admin/logout') {
    return new Response(null, { status: 303, headers: { location: '/admin/', 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` } });
  }

  const authed = await isAuthed(request, env);
  if (path.startsWith('/api/admin/')) {
    if (!authed) return json({ error: 'unauthorized' }, 401);
    if (path === '/api/admin/summary' && request.method === 'GET') return json(await summary(env));
    if (path === '/api/admin/chats' || path === '/api/admin/chat' || path.startsWith('/api/admin/chat/')) {
      if (request.method === 'POST' && !sameOrigin) return json({ error: 'forbidden' }, 403);
      return adminChat(request, env, url);
    }
    if (path === '/api/admin/users' && request.method === 'GET') return json(await listUsers(env, url.searchParams.get('q') || ''));
    if (path === '/api/admin/user' && request.method === 'GET') return json(await userDetail(env, url.searchParams.get('id') || ''));
    if (path === '/api/admin/user' && request.method === 'POST') {
      if (!sameOrigin) return json({ error: 'forbidden' }, 403);
      let body;
      try { body = await request.json(); } catch { return json({ error: 'bad_json' }, 400); }
      return updateUser(env, body);
    }
    if (path === '/api/admin/settings' && request.method === 'POST') {
      if (!sameOrigin) return json({ error: 'forbidden' }, 403);
      let body;
      try { body = await request.json(); } catch { return json({ error: 'bad_json' }, 400); }
      return json({ settings: await saveSettings(env, body) });
    }
    return json({ error: 'not_found' }, 404);
  }

  if (!authed) {
    return path === '/admin' || path === '/admin/' || path.endsWith('.html') ? loginPage() : new Response('unauthorized', { status: 401 });
  }
  if (path === '/admin') return Response.redirect(`${url.origin}/admin/`, 302);
  const res = await env.ASSETS.fetch(request);
  const out = new Response(res.body, res);
  out.headers.set('cache-control', 'no-store');
  out.headers.set('x-robots-tag', 'noindex');
  return out;
}

async function saveSettings(env, b) {
  const cur = await getSettings(env);
  const next = { ...cur };
  if (typeof b.ai_enabled === 'boolean') next.ai_enabled = b.ai_enabled;
  if (MODEL_CHOICES.includes(b.live_model)) next.live_model = b.live_model;
  if (MODEL_CHOICES.includes(b.report_model)) next.report_model = b.report_model;
  const n = (v, lo, hi) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : null; };
  const budget = n(b.daily_budget_usd, 0, 1000); if (budget != null) next.daily_budget_usd = Math.round(budget * 100) / 100;
  const iv = n(b.live_interval_sec, 10, 60); if (iv != null) next.live_interval_sec = Math.round(iv);
  const fx = n(b.thb_rate, 10, 100); if (fx != null) next.thb_rate = Math.round(fx * 100) / 100;
  if (typeof b.prerecord_enabled === 'boolean') next.prerecord_enabled = b.prerecord_enabled;
  const tc = n(b.trial_credits, 0, 120); if (tc != null) next.trial_credits = Math.round(tc);
  const cp = n(b.credit_price_thb, 1, 1000); if (cp != null) next.credit_price_thb = Math.round(cp);
  if (b.tiers && typeof b.tiers === 'object') {
    const t = { ...next.tiers };
    for (const role of ['creator', 'seller']) {
      const x = b.tiers[role];
      if (!x) continue;
      t[role] = {
        max_minutes: [2, 5, 10, 15, 30, 45, 60].includes(Number(x.max_minutes)) ? Number(x.max_minutes) : t[role].max_minutes,
        prerecord: typeof x.prerecord === 'boolean' ? x.prerecord : t[role].prerecord,
        daily_sessions: n(x.daily_sessions, 0, 100) != null ? Math.round(n(x.daily_sessions, 0, 100)) : t[role].daily_sessions,
      };
    }
    next.tiers = t;
  }
  await env.DB.batch(Object.entries(next).map(([k, v]) =>
    env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, JSON.stringify(v))));
  settingsCache = null;
  return getSettings(env);
}

/* ---------------- users (Google sign-in accounts) ---------------- */
async function listUsers(env, q) {
  const like = `%${String(q).slice(0, 60)}%`;
  const { results } = await env.DB.prepare(`SELECT u.id, u.name, u.email, u.picture, u.shop, u.role, u.credits, u.recommended, u.note, u.created_at, u.last_login,
      (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id) AS sessions,
      (SELECT COALESCE(SUM(duration_sec), 0) FROM sessions s WHERE s.user_id = u.id) AS secs,
      (SELECT ROUND(AVG(score)) FROM sessions s WHERE s.user_id = u.id AND s.score IS NOT NULL) AS avg_score,
      (SELECT MAX(score) FROM sessions s WHERE s.user_id = u.id) AS best_score,
      (SELECT score FROM sessions s WHERE s.user_id = u.id AND s.mode = 'rehearsal' AND s.score IS NOT NULL ORDER BY started_at DESC LIMIT 1) AS last_score,
      (SELECT MAX(started_at) FROM sessions s WHERE s.user_id = u.id) AS last_session,
      (SELECT COALESCE(SUM(sales_thb), 0) FROM sessions s WHERE s.user_id = u.id) AS sales_thb,
      (SELECT COALESCE(SUM(amount_thb), 0) FROM payments p WHERE p.user_id = u.id AND p.status = 'paid') AS paid_thb
    FROM users u WHERE (? = '%%' OR u.name LIKE ? OR u.email LIKE ? OR u.shop LIKE ?) ORDER BY u.last_login DESC LIMIT 300`)
    .bind(like, like, like, like).all();
  return { users: results };
}

async function userDetail(env, id) {
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  if (!user) return { error: 'not_found' };
  const [sessions, ledger, payments] = (await env.DB.batch([
    env.DB.prepare(`SELECT s.*, (SELECT COALESCE(SUM(cost_usd), 0) FROM ai_calls a WHERE a.session_id = s.id) AS cost
      FROM sessions s WHERE user_id = ? ORDER BY started_at DESC LIMIT 100`).bind(id),
    env.DB.prepare('SELECT * FROM credit_ledger WHERE user_id = ? ORDER BY ts DESC LIMIT 100').bind(id),
    env.DB.prepare('SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').bind(id),
  ])).map((r) => r.results);
  return { user: { ...user, history: undefined }, sessions, ledger, payments };
}

async function updateUser(env, b) {
  const user = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(String(b.id || '')).first();
  if (!user) return json({ error: 'not_found' }, 404);
  if (ROLES.includes(b.role)) {
    const cur = await env.DB.prepare('SELECT role FROM users WHERE id = ?').bind(user.id).first();
    if (cur.role === 'admin' && b.role !== 'admin') {
      const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").first();
      if (n.n <= 1) return json({ error: 'last_admin' }, 400);
    }
    await env.DB.prepare('UPDATE users SET role = ? WHERE id = ?').bind(b.role, user.id).run();
  }
  if (typeof b.recommended === 'boolean') await env.DB.prepare('UPDATE users SET recommended = ? WHERE id = ?').bind(b.recommended ? 1 : 0, user.id).run();
  if (typeof b.note === 'string') await env.DB.prepare('UPDATE users SET note = ? WHERE id = ?').bind(b.note.slice(0, 500), user.id).run();
  const delta = Math.round(Number(b.credits_delta) || 0);
  if (delta && Math.abs(delta) <= 10000) {
    if ((await addCredits(env, user.id, delta, 'admin', 'admin')) == null) return json({ error: 'not_enough_credits' }, 400);
  }
  return json(await userDetail(env, user.id));
}

async function summary(env) {
  const now = Date.now();
  const days = { today: bangkokDay(now), d7: bangkokDay(now - 6 * 864e5), d30: bangkokDay(now - 29 * 864e5) };
  const settings = await getSettings(env);
  const q = (sql, ...b) => env.DB.prepare(sql).bind(...b);
  const ranges = ['today', 'd7', 'd30'];
  const stmts = [
    ...ranges.map((r) => q(`SELECT COUNT(*) AS calls, COALESCE(SUM(cost_usd), 0) AS cost, COALESCE(SUM(status != 'ok'), 0) AS errors FROM ai_calls WHERE day >= ?`, days[r])),
    ...ranges.map((r) => q(`SELECT COUNT(*) AS sessions, COALESCE(SUM(duration_sec), 0) AS secs, AVG(score) AS avg_score,
      COALESCE(SUM(installed), 0) AS installed, COALESCE(SUM(suspended), 0) AS suspended, COALESCE(SUM(ai), 0) AS ai_sessions,
      COALESCE(SUM(ended_at IS NOT NULL), 0) AS finished, COALESCE(SUM(device = 'phone'), 0) AS phone FROM sessions WHERE day >= ?`, days[r])),
    ...ranges.map((r) => q(`SELECT COALESCE(SUM(cost_usd), 0) AS cost, COUNT(DISTINCT session_id) AS n FROM ai_calls WHERE day >= ? AND session_id IS NOT NULL`, days[r])),
    q(`SELECT day, COALESCE(SUM(cost_usd), 0) AS cost, COUNT(*) AS calls FROM ai_calls WHERE day >= ? GROUP BY day`, days.d30),
    q(`SELECT day, COUNT(*) AS n FROM sessions WHERE day >= ? GROUP BY day`, days.d30),
    q(`SELECT route, model, COUNT(*) AS calls, COALESCE(SUM(cost_usd), 0) AS cost, AVG(input_tokens + cache_read_tokens + cache_write_tokens) AS avg_in,
      AVG(output_tokens) AS avg_out, AVG(latency_ms) AS avg_ms, COALESCE(SUM(status != 'ok'), 0) AS errors
      FROM ai_calls WHERE day >= ? GROUP BY route, model ORDER BY cost DESC`, days.d30),
    q(`SELECT s.id, s.started_at, s.ended_at, s.mode, s.skin, s.category, s.duration_sec, s.score, s.peak_viewers, s.purchases, s.questions, s.answered,
      s.violations, s.suspended, s.stt, s.device, s.installed, s.user_id, s.items, u.name AS user_name, u.email AS user_email, u.role AS user_role, u.shop AS user_shop,
      (SELECT COALESCE(SUM(cost_usd), 0) FROM ai_calls a WHERE a.session_id = s.id) AS cost,
      (SELECT COUNT(*) FROM ai_calls a WHERE a.session_id = s.id) AS calls
      FROM sessions s LEFT JOIN users u ON u.id = s.user_id ORDER BY s.started_at DESC LIMIT 300`),
    q(`SELECT ts, route, model, status, latency_ms FROM ai_calls WHERE status != 'ok' ORDER BY ts DESC LIMIT 15`),
    q(`SELECT route, AVG(input_tokens) AS i, AVG(output_tokens) AS o, AVG(cache_read_tokens) AS cr, AVG(cache_write_tokens) AS cw, COUNT(*) AS n
      FROM ai_calls WHERE status = 'ok' AND day >= ? GROUP BY route`, days.d30),
    q(`SELECT COUNT(*) AS users, COALESCE(SUM(created_at >= ?), 0) AS new_7d, COALESCE(SUM(role = 'creator'), 0) AS creators,
      COALESCE(SUM(role = 'seller'), 0) AS sellers, COALESCE(SUM(role = 'admin'), 0) AS admins, COALESCE(SUM(recommended), 0) AS recommended,
      COALESCE(SUM(credits), 0) AS credits_outstanding FROM users`, now - 7 * 864e5),
    q(`SELECT COALESCE(SUM(CASE WHEN paid_at >= ? THEN amount_thb END), 0) AS thb_7d, COALESCE(SUM(CASE WHEN paid_at >= ? THEN amount_thb END), 0) AS thb_30d,
      COALESCE(SUM(amount_thb), 0) AS thb_all, COUNT(*) AS paid_count FROM payments WHERE status = 'paid'`, now - 7 * 864e5, now - 30 * 864e5),
    q(`SELECT p.*, u.name, u.email FROM payments p LEFT JOIN users u ON u.id = p.user_id ORDER BY p.created_at DESC LIMIT 20`),
  ];
  const res = (await env.DB.batch(stmts)).map((r) => r.results);
  const pick = (i) => res[i][0] || {};

  // Overview split: who used the AI and practised (users vs admins), and money paid vs still awaiting payment.
  const since = (r) => Date.parse(`${days[r]}T00:00:00+07:00`);
  const STALE = 24 * 3600e3; // a Stripe checkout expires after 24 hours
  const who = "CASE WHEN u.role = 'admin' THEN 'admin' WHEN u.id IS NULL THEN 'none' ELSE 'user' END";
  const split = [
    ...ranges.map((r) => q(`SELECT ${who} AS who, COALESCE(SUM(a.cost_usd), 0) AS cost, COUNT(*) AS calls, COUNT(DISTINCT a.session_id) AS sessions
      FROM ai_calls a LEFT JOIN sessions s ON s.id = a.session_id LEFT JOIN users u ON u.id = s.user_id WHERE a.day >= ? GROUP BY who`, days[r])),
    ...ranges.map((r) => q(`SELECT ${who} AS who, COUNT(*) AS sessions, COALESCE(SUM(s.duration_sec), 0) AS secs, AVG(s.score) AS avg_score,
      COALESCE(SUM(s.ended_at IS NOT NULL), 0) AS finished, COUNT(DISTINCT s.user_id) AS people, COALESCE(SUM(s.items), 0) AS items
      FROM sessions s LEFT JOIN users u ON u.id = s.user_id WHERE s.day >= ? GROUP BY who`, days[r])),
    ...ranges.map((r) => q(`SELECT livemode, COUNT(*) AS n, COALESCE(SUM(amount_thb), 0) AS thb, COALESCE(SUM(credits), 0) AS credits, COUNT(DISTINCT user_id) AS payers
      FROM payments WHERE status = 'paid' AND paid_at >= ? GROUP BY livemode`, since(r))),
    ...ranges.map((r) => q(`SELECT COUNT(*) AS n, COALESCE(SUM(amount_thb), 0) AS thb FROM payments
      WHERE created_at >= ? AND (status = 'expired' OR (status = 'open' AND created_at < ?))`, since(r), now - STALE)),
    q(`SELECT p.livemode, COUNT(*) AS n, COALESCE(SUM(p.amount_thb), 0) AS thb, COALESCE(SUM(p.credits), 0) AS credits
      FROM payments p WHERE p.status = 'open' AND p.created_at >= ? GROUP BY p.livemode`, now - STALE),
    q(`SELECT livemode, COALESCE(SUM(amount_thb), 0) AS thb, COUNT(*) AS n FROM payments WHERE status = 'paid' GROUP BY livemode`),
  ];
  const sres = (await env.DB.batch(split)).map((r) => r.results || []);
  const byKey = (list, key) => Object.fromEntries(list.map((x) => [String(x[key]), x]));
  const overview = {};
  ranges.forEach((r, k) => {
    overview[r] = {
      ai: byKey(sres[k], 'who'),
      sessions: byKey(sres[3 + k], 'who'),
      paid: byKey(sres[6 + k], 'livemode'),
      lapsed: sres[9 + k][0] || { n: 0, thb: 0 },
    };
  });
  const pending = byKey(sres[12], 'livemode');
  const paidAll = byKey(sres[13], 'livemode');
  const kpis = {};
  ranges.forEach((r, k) => { kpis[r] = { ...pick(k), ...pick(3 + k), ai_cost: pick(6 + k).cost, ai_session_count: pick(6 + k).n }; });

  // Estimated AI cost of one 15-minute rehearsal per model, from observed token use when there is enough of it.
  const obs = Object.fromEntries((res[14] || []).map((r) => [r.route, r]));
  const live = obs.live && obs.live.n >= 5 ? obs.live : { i: 1800, o: 900, cr: 1200, cw: 0, n: 0 };
  const report = obs.report && obs.report.n >= 3 ? obs.report : { i: 6000, o: 3500, cr: 0, cw: 1500, n: 0 };
  const liveCalls = Math.max(1, Math.round((900 - 8) / settings.live_interval_sec));
  const callCost = (t, p) => (t.i * p.in + t.o * p.out + t.cr * p.cr + t.cw * p.cw) / 1e6;
  const estimate = MODEL_CHOICES.map((m) => {
    const p = PRICES[m];
    return { model: m, label: p.label, live_per_session: liveCalls * callCost(live, p), report_per_session: callCost(report, p) };
  });

  return {
    now, days, settings, chat_unread: await adminUnread(env),
    overview, pending, paid_all: paidAll,
    status: { has_key: Boolean(env.ANTHROPIC_API_KEY), has_db: Boolean(env.DB) },
    models: MODEL_CHOICES.map((m) => ({ id: m, ...PRICES[m] })),
    kpis,
    daily_cost: res[9],
    daily_sessions: res[10],
    by_route: res[11],
    recent_sessions: res[12],
    recent_errors: res[13],
    estimate: { live_calls_per_session: liveCalls, from_observed: { live: live.n >= 5, report: report.n >= 3 }, rows: estimate },
    users: res[15]?.[0] || {}, revenue: res[16]?.[0] || {}, recent_payments: res[17] || [],
    auth: { google: Boolean(env.GOOGLE_CLIENT_ID && env.AUTH_SECRET), stripe: Boolean(env.STRIPE_SECRET_KEY), webhook: Boolean(env.STRIPE_WEBHOOK_SECRET) },
  };
}
