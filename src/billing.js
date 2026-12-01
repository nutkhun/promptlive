// Roles, credits and payments.
//   Roles: admin (no limits), creator and seller (limits set by the admin per tier).
//   Credits: 1 credit = 1 minute. A session reserves its length at the start; unused whole minutes
//   come back at the end. Credits are bought with Stripe Checkout (THB, card / PromptPay).
//   Only active when Google sign-in is on (see auth.js); without it the app stays free and open.
// Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET.
import { getSettings, bangkokDay } from './admin.js';

export const ROLES = ['admin', 'creator', 'seller'];
export const LENGTHS = [2, 5, 10, 15, 30, 45, 60];
const LIVE_MAX = 60;

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

// What this user may do, from their role and the admin's tier settings.
export function permsOf(user, settings) {
  const role = ROLES.includes(user?.role) ? user.role : 'seller';
  if (role === 'admin') return { role, unlimited: true, max_minutes: LIVE_MAX, prerecord: true, daily_sessions: 0 };
  const t = settings.tiers?.[role] || {};
  return {
    role, unlimited: false,
    max_minutes: Math.min(LIVE_MAX, Math.max(2, Number(t.max_minutes) || LIVE_MAX)),
    prerecord: Boolean(settings.prerecord_enabled) && t.prerecord !== false,
    daily_sessions: Math.max(0, Number(t.daily_sessions) || 0),
  };
}

// The account summary the app shows (credits, tier, limits, prices).
export async function accountInfo(env, user) {
  const settings = await getSettings(env);
  return {
    role: user.role || 'seller', credits: user.credits || 0, recommended: Boolean(user.recommended),
    perms: permsOf(user, settings),
    pricing: { credit_thb: settings.credit_price_thb, packs: settings.packs, stripe: Boolean(env.STRIPE_SECRET_KEY) },
  };
}

// Change credits and write the reason down. Returns the new balance, or null if there were not enough.
export async function addCredits(env, uid, delta, reason, ref = null) {
  const res = delta < 0
    ? await env.DB.prepare('UPDATE users SET credits = credits + ? WHERE id = ? AND credits >= ?').bind(delta, uid, -delta).run()
    : await env.DB.prepare('UPDATE users SET credits = credits + ? WHERE id = ?').bind(delta, uid).run();
  if (!res.meta?.changes) return null;
  const u = await env.DB.prepare('SELECT credits FROM users WHERE id = ?').bind(uid).first();
  await env.DB.prepare('INSERT INTO credit_ledger (user_id, ts, delta, reason, ref, balance_after) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(uid, Date.now(), delta, reason, ref, u?.credits ?? null).run();
  return u?.credits ?? 0;
}

// Free trial credits, once per account.
export async function ensureTrial(env, uid) {
  const settings = await getSettings(env);
  const n = Math.max(0, Number(settings.trial_credits) || 0);
  const r = await env.DB.prepare('UPDATE users SET trial_given = 1 WHERE id = ? AND trial_given = 0').bind(uid).run();
  if (r.meta?.changes && n > 0) await addCredits(env, uid, n, 'trial');
}

const pick = (v, list) => (list.includes(v) ? v : null);
const int = (v, max) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(max, Math.round(Number(v)))) : null);

// POST /api/session/start: checks the tier's limits, reserves credits, records the session.
export async function startSession(env, uid, b) {
  if (typeof b.id !== 'string' || !/^[\w-]{8,40}$/.test(b.id)) return json({ error: 'bad_id' }, 400);
  const mode = b.mode === 'live' ? 'live' : 'rehearsal';
  const minutes = mode === 'rehearsal' ? (LENGTHS.includes(Number(b.minutes)) ? Number(b.minutes) : null) : LIVE_MAX;
  if (!minutes) return json({ error: 'bad_minutes' }, 400);
  const now = Date.now();
  const insert = (reserved, userId) => env.DB.prepare(`INSERT OR IGNORE INTO sessions (id, started_at, day, mode, skin, category, difficulty, minutes, device, installed, ai, user_id, reserved)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(b.id, now, bangkokDay(now), mode, pick(b.skin, ['tiktok', 'shopee']), typeof b.category === 'string' ? b.category.slice(0, 20) : null,
      pick(b.difficulty, ['easy', 'normal', 'hard', 'extreme', 'chatty']), minutes, pick(b.device, ['phone', 'desktop']), b.installed ? 1 : 0, b.ai ? 1 : 0, userId, reserved).run();

  if (!uid) { await insert(null, null); return json({ ok: true, unlimited: true, minutes }); } // sign-in not in use

  // a retried start for the same session never charges twice
  const existing = await env.DB.prepare('SELECT user_id, reserved, minutes FROM sessions WHERE id = ?').bind(b.id).first();
  if (existing) {
    if (existing.user_id !== uid) return json({ error: 'bad_id' }, 409);
    const u0 = await env.DB.prepare('SELECT credits FROM users WHERE id = ?').bind(uid).first();
    return json({ ok: true, unlimited: existing.reserved == null, reserved: existing.reserved, minutes: existing.reserved || existing.minutes, credits: u0?.credits ?? 0 });
  }

  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(uid).first();
  if (!user) return json({ error: 'signed_out' }, 401);
  const settings = await getSettings(env);
  const perms = permsOf(user, settings);
  if (mode === 'live' && !perms.prerecord) return json({ error: 'prerecord_off' }, 403);
  if (mode === 'rehearsal' && minutes > perms.max_minutes) return json({ error: 'too_long', max_minutes: perms.max_minutes }, 403);
  if (perms.daily_sessions) {
    const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND day = ?').bind(uid, bangkokDay(now)).first();
    if (c.n >= perms.daily_sessions) return json({ error: 'daily_limit', daily_sessions: perms.daily_sessions }, 429);
  }
  if (perms.unlimited) { await insert(null, uid); return json({ ok: true, unlimited: true, minutes: mode === 'live' ? perms.max_minutes : minutes, credits: user.credits }); }

  // rehearsal reserves its length; a pre-recorded live reserves what the user has, up to the tier's maximum
  const want = mode === 'rehearsal' ? minutes : Math.min(perms.max_minutes, user.credits);
  const need = mode === 'rehearsal' ? minutes : 1;
  if (user.credits < need || want < 1) return json({ error: 'no_credits', credits: user.credits, need }, 402);
  const balance = await addCredits(env, uid, -want, 'session', b.id);
  if (balance == null) return json({ error: 'no_credits', credits: user.credits, need }, 402);
  await insert(want, uid);
  return json({ ok: true, unlimited: false, reserved: want, minutes: want, credits: balance });
}

// At the end of a session: give back the whole minutes that were reserved but not used.
export async function refundUnused(env, sessionId, uid, durationSec) {
  const s = await env.DB.prepare('SELECT user_id, reserved, refunded FROM sessions WHERE id = ?').bind(sessionId).first();
  if (!s || !s.reserved || s.refunded != null || s.user_id !== uid) return;
  const used = Math.min(s.reserved, Math.max(1, Math.ceil((Number(durationSec) || 0) / 60)));
  const back = s.reserved - used;
  const mark = await env.DB.prepare('UPDATE sessions SET refunded = ? WHERE id = ? AND refunded IS NULL').bind(back, sessionId).run();
  if (mark.meta?.changes && back > 0) await addCredits(env, uid, back, 'refund', sessionId);
}

// AI calls must belong to a live session of the signed-in user (so credits cannot be skipped).
export async function sessionAllowed(env, uid, sessionId) {
  if (!uid || typeof sessionId !== 'string') return false;
  const s = await env.DB.prepare('SELECT user_id, started_at, minutes FROM sessions WHERE id = ?').bind(sessionId.slice(0, 40)).first();
  return Boolean(s && s.user_id === uid && Date.now() - s.started_at < ((s.minutes || LIVE_MAX) + 15) * 60e3);
}

/* ---------------- Stripe ---------------- */
async function stripe(env, method, path, form) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `stripe_${r.status}`);
  return j;
}

export async function createCheckout(env, uid, origin, b) {
  if (!env.STRIPE_SECRET_KEY) return json({ error: 'stripe_off' }, 503);
  const settings = await getSettings(env);
  const credits = Number(b.credits);
  if (!settings.packs.includes(credits)) return json({ error: 'bad_pack' }, 400);
  const user = await env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(uid).first();
  if (!user) return json({ error: 'signed_out' }, 401);
  const thb = credits * settings.credit_price_thb;
  let cs;
  try {
    cs = await stripe(env, 'POST', 'checkout/sessions', {
      mode: 'payment',
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'thb',
      'line_items[0][price_data][unit_amount]': String(thb * 100),
      'line_items[0][price_data][product_data][name]': `PromptLive ${credits} เครดิต (${credits} นาที)`,
      client_reference_id: uid,
      customer_email: user.email || '',
      'metadata[user_id]': uid,
      'metadata[credits]': String(credits),
      success_url: `${origin}/?paid={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?paid=cancel`,
    });
  } catch (e) { return json({ error: 'stripe_error', detail: e.message }, 502); }
  await env.DB.prepare('INSERT OR IGNORE INTO payments (id, user_id, credits, amount_thb, status, created_at, livemode) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(cs.id, uid, credits, thb, 'open', Date.now(), cs.livemode ? 1 : 0).run();
  return json({ url: cs.url });
}

// Give the credits for a paid checkout exactly once.
async function fulfill(env, cs) {
  if (cs.payment_status !== 'paid') return false;
  const uid = cs.client_reference_id || cs.metadata?.user_id;
  const credits = Number(cs.metadata?.credits) || 0;
  if (!uid || !credits) return false;
  await env.DB.prepare('INSERT OR IGNORE INTO payments (id, user_id, credits, amount_thb, status, created_at, livemode) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(cs.id, uid, credits, Math.round((cs.amount_total || 0) / 100), 'open', Date.now(), cs.livemode ? 1 : 0).run();
  const r = await env.DB.prepare("UPDATE payments SET status = 'paid', paid_at = ? WHERE id = ? AND status != 'paid'").bind(Date.now(), cs.id).run();
  if (r.meta?.changes) await addCredits(env, uid, credits, 'purchase', cs.id);
  return true;
}

// After Stripe sends the user back: check the payment directly (works even before the webhook arrives).
export async function confirmCheckout(env, uid, b) {
  if (!env.STRIPE_SECRET_KEY || typeof b.session_id !== 'string' || !/^cs_[\w]+$/.test(b.session_id)) return json({ error: 'bad_request' }, 400);
  let cs;
  try { cs = await stripe(env, 'GET', `checkout/sessions/${b.session_id}`); } catch (e) { return json({ error: 'stripe_error', detail: e.message }, 502); }
  if ((cs.client_reference_id || cs.metadata?.user_id) !== uid) return json({ error: 'not_yours' }, 403);
  const paid = await fulfill(env, cs);
  const u = await env.DB.prepare('SELECT credits FROM users WHERE id = ?').bind(uid).first();
  return json({ paid, status: cs.payment_status, credits: u?.credits ?? 0 });
}

const enc = new TextEncoder();
async function hmacHex(secret, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)))].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// POST /api/stripe/webhook: signed by Stripe (Stripe-Signature: t=..., v1=...).
export async function stripeWebhook(request, env) {
  if (!env.STRIPE_WEBHOOK_SECRET) return json({ error: 'webhook_off' }, 503);
  const raw = await request.text();
  if (raw.length > 200_000) return json({ error: 'too_large' }, 413);
  const parts = Object.fromEntries((request.headers.get('stripe-signature') || '').split(',').map((x) => x.split('=')).filter((x) => x.length === 2));
  const sigs = (request.headers.get('stripe-signature') || '').split(',').filter((x) => x.startsWith('v1=')).map((x) => x.slice(3));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 600 || !sigs.length) return json({ error: 'bad_signature' }, 400);
  const expected = await hmacHex(env.STRIPE_WEBHOOK_SECRET, `${t}.${raw}`);
  if (!sigs.includes(expected)) return json({ error: 'bad_signature' }, 400);
  const event = JSON.parse(raw);
  if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) await fulfill(env, event.data.object);
  if (event.type === 'checkout.session.expired') await env.DB.prepare("UPDATE payments SET status = 'expired' WHERE id = ? AND status = 'open'").bind(event.data.object.id).run();
  return json({ received: true });
}

/* ---------------- the user's own dashboard ---------------- */
export async function dashboard(env, uid) {
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(uid).first();
  if (!user) return json({ error: 'signed_out' }, 401);
  const [sessions, ledger, payments] = (await env.DB.batch([
    env.DB.prepare(`SELECT id, started_at, mode, skin, category, difficulty, minutes, duration_sec, score, peak_viewers, purchases, items, sales_thb,
      missions_done, missions_total, reserved, refunded, advice, review IS NOT NULL AS has_review FROM sessions WHERE user_id = ? ORDER BY started_at DESC LIMIT 200`).bind(uid),
    env.DB.prepare('SELECT ts, delta, reason, ref, balance_after FROM credit_ledger WHERE user_id = ? ORDER BY ts DESC LIMIT 60').bind(uid),
    env.DB.prepare('SELECT id, credits, amount_thb, status, created_at, paid_at FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 40').bind(uid),
  ])).map((r) => r.results);
  return json({
    user: { name: user.name, email: user.email, picture: user.picture, shop: user.shop || '', created_at: user.created_at },
    account: await accountInfo(env, user),
    sessions: sessions.map((s) => ({ ...s, advice: s.advice ? safeJson(s.advice) : null })),
    ledger, payments,
  });
}
const safeJson = (s) => { try { return JSON.parse(s); } catch { return null; } };
