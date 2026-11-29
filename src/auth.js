// Google sign-in for PromptLive.
//   The page gets an ID token from Google Identity Services and posts it to /api/auth/google.
//   We check the token's signature against Google's public keys, its audience (our client ID),
//   issuer and expiry, then keep the user in D1 and set a signed, HttpOnly session cookie.
// Config: GOOGLE_CLIENT_ID (var, public) and AUTH_SECRET (secret, signs the cookie).
import { accountInfo, ensureTrial } from './billing.js';

const COOKIE = 'pl_user';
const MAX_AGE = 30 * 24 * 3600; // 30 days
const enc = new TextEncoder();

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
});

const b64uDecode = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
const b64uEncode = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64uEncode(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Google's signing keys rotate; cache them for an hour per isolate.
let keys = null;
let keysAt = 0;
async function googleKeys(force = false) {
  if (keys && !force && Date.now() - keysAt < 3600e3) return keys;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!r.ok) throw new Error('google_keys');
  keys = (await r.json()).keys || [];
  keysAt = Date.now();
  return keys;
}

async function verifyGoogleToken(token, clientId) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('bad_token');
  const [h, p, s] = parts;
  const header = JSON.parse(new TextDecoder().decode(b64uDecode(h)));
  const claims = JSON.parse(new TextDecoder().decode(b64uDecode(p)));
  if (header.alg !== 'RS256' || !header.kid) throw new Error('bad_alg');
  let jwk = (await googleKeys()).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await googleKeys(true)).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('unknown_key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64uDecode(s), enc.encode(`${h}.${p}`));
  if (!ok) throw new Error('bad_signature');
  const now = Date.now() / 1000;
  if (claims.aud !== clientId) throw new Error('bad_audience');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)) throw new Error('bad_issuer');
  if (!(claims.exp > now - 60) || (claims.iat && claims.iat > now + 300)) throw new Error('expired');
  if (!claims.sub || !claims.email || claims.email_verified === false) throw new Error('no_email');
  return claims;
}

async function makeCookie(env, uid) {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const sig = await hmac(env.AUTH_SECRET, `user:${uid}:${exp}`);
  return `${COOKIE}=${uid}.${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`;
}
const clearCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

// The signed-in user's Google ID from the session cookie, or null.
export async function userIdFrom(request, env) {
  if (!env.AUTH_SECRET) return null;
  const c = (request.headers.get('cookie') || '').split(/;\s*/).find((x) => x.startsWith(`${COOKIE}=`));
  if (!c) return null;
  const [uid, exp, sig] = c.slice(COOKIE.length + 1).split('.');
  if (!/^\d{1,40}$/.test(uid || '') || !(Number(exp) > Date.now() / 1000)) return null;
  return safeEqual(sig, await hmac(env.AUTH_SECRET, `user:${uid}:${exp}`)) ? uid : null;
}

export const authEnabled = (env) => Boolean(env.GOOGLE_CLIENT_ID && env.AUTH_SECRET && env.DB);

const publicUser = (u) => u && { name: u.name || '', email: u.email || '', picture: u.picture || '', shop: u.shop || '' };
const cleanShop = (v) => String(v || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60);
const parseHistory = (s) => { try { const a = JSON.parse(s || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };

// Only the fields the app stores, with sane ranges.
function cleanHistory(list) {
  if (!Array.isArray(list)) return [];
  const num = (v, lo, hi) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : null);
  return list.slice(-60).map((h) => ({
    ts: num(h?.ts, 0, 1e13), mode: h?.mode === 'live' ? 'live' : 'rehearsal', overall: num(h?.overall, 0, 100),
    dur: num(h?.dur, 0, 7200), min: num(h?.min, 0, 60), missions: num(h?.missions, 0, 5),
  })).filter((h) => h.ts);
}

// GET /api/me, POST /api/auth/google, POST /api/auth/logout, POST /api/progress, POST /api/profile
export async function handleAuth(request, env, path) {
  if (path === '/api/me') {
    if (!authEnabled(env)) return json({ enabled: false });
    const uid = await userIdFrom(request, env);
    const u = uid && await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(uid).first();
    return json({
      enabled: true, client_id: env.GOOGLE_CLIENT_ID,
      user: publicUser(u) || null,
      account: u ? await accountInfo(env, u) : null,
      progress: u ? { stage: u.stage || 1, history: parseHistory(u.history) } : null,
    }, 200, u || !uid ? {} : { 'set-cookie': clearCookie });
  }
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (path === '/api/auth/logout') return json({ ok: true }, 200, { 'set-cookie': clearCookie });
  if (!authEnabled(env)) return json({ error: 'auth_off' }, 503);

  const raw = await request.text();
  if (raw.length > 20_000) return json({ error: 'too_large' }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: 'bad_json' }, 400); }

  if (path === '/api/auth/google') {
    let claims;
    try { claims = await verifyGoogleToken(body.credential, env.GOOGLE_CLIENT_ID); } catch (e) { return json({ error: 'invalid_token', detail: e.message }, 401); }
    const now = Date.now();
    await env.DB.prepare(`INSERT INTO users (id, email, name, picture, created_at, last_login) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET email = excluded.email, name = excluded.name, picture = excluded.picture, last_login = excluded.last_login`)
      .bind(claims.sub, String(claims.email).slice(0, 200), String(claims.name || '').slice(0, 120), String(claims.picture || '').slice(0, 500), now, now).run();
    await ensureTrial(env, claims.sub);
    const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(claims.sub).first();
    return json({ user: publicUser(u), account: await accountInfo(env, u), progress: { stage: u.stage || 1, history: parseHistory(u.history) } }, 200, { 'set-cookie': await makeCookie(env, claims.sub) });
  }

  if (path === '/api/profile') {
    const uid = await userIdFrom(request, env);
    if (!uid) return json({ error: 'signed_out' }, 401);
    const shop = cleanShop(body.shop);
    if (!shop) return json({ error: 'empty' }, 400);
    await env.DB.prepare('UPDATE users SET shop = ? WHERE id = ?').bind(shop, uid).run();
    return json({ ok: true, shop });
  }

  if (path === '/api/progress') {
    const uid = await userIdFrom(request, env);
    if (!uid) return json({ error: 'signed_out' }, 401);
    const stage = Math.min(5, Math.max(1, Math.round(Number(body.stage) || 1)));
    await env.DB.prepare('UPDATE users SET stage = MAX(COALESCE(stage, 1), ?), history = ?, progress_at = ? WHERE id = ?')
      .bind(stage, JSON.stringify(cleanHistory(body.history)), Date.now(), uid).run();
    return json({ ok: true });
  }
  return json({ error: 'not_found' }, 404);
}
