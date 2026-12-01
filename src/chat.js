// Chat between users (Creator / Seller) and the admins: one conversation per user.
// Users reach it through /api/chat (signed in), admins through /api/admin/chat* (admin cookie).

const MAX_LEN = 2000;          // characters per message
const RATE_N = 20;             // a user may send at most RATE_N messages ...
const RATE_MS = 10 * 60e3;     // ... per 10 minutes
const PAGE = 300;              // messages returned per conversation

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const clean = (s) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\n{4,}/g, '\n\n\n').trim();
const rows = (r) => r.results || [];

async function conversation(env, uid, after = 0) {
  return rows(await env.DB.prepare(`SELECT id, from_admin, body, created_at, read_at FROM messages
    WHERE user_id = ? AND id > ? ORDER BY id DESC LIMIT ?`).bind(uid, after, PAGE).all()).reverse();
}

/* ---------------- user side ---------------- */

// GET  /api/chat?after=ID  -> the user's conversation (marks admin replies as read)
// GET  /api/chat/unread    -> { unread }
// POST /api/chat {body}    -> sends a message to the admins
export async function userChat(request, env, uid, url) {
  const path = url.pathname;
  if (request.method === 'GET' && path === '/api/chat/unread') {
    const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE user_id = ? AND from_admin = 1 AND read_at IS NULL').bind(uid).first();
    return json({ unread: r?.n || 0 });
  }
  if (request.method === 'GET' && path === '/api/chat') {
    const after = Math.max(0, Number(url.searchParams.get('after')) || 0);
    const messages = await conversation(env, uid, after);
    if (messages.some((m) => m.from_admin && !m.read_at)) {
      await env.DB.prepare('UPDATE messages SET read_at = ? WHERE user_id = ? AND from_admin = 1 AND read_at IS NULL').bind(Date.now(), uid).run();
    }
    return json({ messages });
  }
  if (request.method === 'POST' && path === '/api/chat') {
    let b;
    try { b = JSON.parse(await request.text()); } catch { return json({ error: 'bad_json' }, 400); }
    const body = clean(b?.body);
    if (!body) return json({ error: 'empty' }, 400);
    if (body.length > MAX_LEN) return json({ error: 'too_long', max: MAX_LEN }, 400);
    const now = Date.now();
    const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE user_id = ? AND from_admin = 0 AND created_at > ?').bind(uid, now - RATE_MS).first();
    if ((recent?.n || 0) >= RATE_N) return json({ error: 'slow_down' }, 429);
    const r = await env.DB.prepare('INSERT INTO messages (user_id, from_admin, body, created_at) VALUES (?, 0, ?, ?)').bind(uid, body, now).run();
    return json({ message: { id: r.meta?.last_row_id ?? null, from_admin: 0, body, created_at: now, read_at: null } });
  }
  return json({ error: 'not_found' }, 404);
}

/* ---------------- admin side ---------------- */

// GET  /api/admin/chats            -> conversations, newest first, with unread counts
// GET  /api/admin/chat?user=ID     -> one conversation (marks the user's messages as read)
// POST /api/admin/chat {user_id, body}
export async function adminChat(request, env, url) {
  const path = url.pathname;
  if (request.method === 'GET' && path === '/api/admin/chats') {
    const list = rows(await env.DB.prepare(`
      SELECT m.user_id, MAX(m.id) AS last_id, MAX(m.created_at) AS last_at,
             SUM(CASE WHEN m.from_admin = 0 AND m.read_at IS NULL THEN 1 ELSE 0 END) AS unread,
             COUNT(*) AS total,
             u.name, u.email, u.picture, u.shop, u.role
      FROM messages m LEFT JOIN users u ON u.id = m.user_id
      GROUP BY m.user_id ORDER BY last_id DESC LIMIT 200`).all());
    // the last message of each conversation, for the preview line
    const ids = list.map((c) => c.last_id);
    const last = ids.length ? rows(await env.DB.prepare(`SELECT id, body, from_admin FROM messages WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()) : [];
    const byId = Object.fromEntries(last.map((m) => [m.id, m]));
    const chats = list.map((c) => ({ ...c, last_body: (byId[c.last_id]?.body || '').slice(0, 140), last_from_admin: byId[c.last_id]?.from_admin || 0 }));
    return json({ chats, unread: chats.reduce((s, c) => s + (c.unread || 0), 0) });
  }
  if (request.method === 'GET' && path === '/api/admin/chat') {
    const uid = url.searchParams.get('user') || '';
    const user = await env.DB.prepare('SELECT id, name, email, picture, shop, role, credits FROM users WHERE id = ?').bind(uid).first();
    if (!user) return json({ error: 'not_found' }, 404);
    const after = Math.max(0, Number(url.searchParams.get('after')) || 0);
    const messages = await conversation(env, uid, after);
    if (messages.some((m) => !m.from_admin && !m.read_at)) {
      await env.DB.prepare('UPDATE messages SET read_at = ? WHERE user_id = ? AND from_admin = 0 AND read_at IS NULL').bind(Date.now(), uid).run();
    }
    return json({ user, messages });
  }
  if (request.method === 'POST' && path === '/api/admin/chat') {
    let b;
    try { b = await request.json(); } catch { return json({ error: 'bad_json' }, 400); }
    const uid = typeof b?.user_id === 'string' ? b.user_id : '';
    const body = clean(b?.body);
    if (!body) return json({ error: 'empty' }, 400);
    if (body.length > MAX_LEN) return json({ error: 'too_long', max: MAX_LEN }, 400);
    const user = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(uid).first();
    if (!user) return json({ error: 'not_found' }, 404);
    const now = Date.now();
    const r = await env.DB.prepare('INSERT INTO messages (user_id, from_admin, body, created_at) VALUES (?, 1, ?, ?)').bind(uid, body, now).run();
    return json({ message: { id: r.meta?.last_row_id ?? null, from_admin: 1, body, created_at: now, read_at: null } });
  }
  return json({ error: 'not_found' }, 404);
}

export async function adminUnread(env) {
  try {
    const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE from_admin = 0 AND read_at IS NULL').first();
    return r?.n || 0;
  } catch { return 0; } // table missing before the migration
}
