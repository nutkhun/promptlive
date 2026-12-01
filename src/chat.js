// Chat between users (Creator / Seller) and the admins: one conversation per user.
// Users reach it through /api/chat (signed in), admins through /api/admin/chat* (admin cookie).

const MAX_LEN = 2000;          // characters per message
const RATE_N = 20;             // a user may send at most RATE_N messages ...
const RATE_MS = 10 * 60e3;     // ... per 10 minutes
const PAGE = 300;              // messages returned per conversation
const MAX_FILE = 10 * 1024 * 1024; // 10 MB per attached file

// What may be attached: type -> [extension, how to check the first bytes (null = no check)]
const FILE_TYPES = {
  'image/jpeg': ['jpg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  'image/png': ['png', (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  'image/gif': ['gif', (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46],
  'image/webp': ['webp', (b) => b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45],
  'application/pdf': ['pdf', (b) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46],
  'text/plain': ['txt', null],
  'text/csv': ['csv', null],
  'application/zip': ['zip', (b) => b[0] === 0x50 && b[1] === 0x4b],
  'application/msword': ['doc', null],
  'application/vnd.ms-excel': ['xls', null],
  'application/vnd.ms-powerpoint': ['ppt', null],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx', (b) => b[0] === 0x50 && b[1] === 0x4b],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx', (b) => b[0] === 0x50 && b[1] === 0x4b],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['pptx', (b) => b[0] === 0x50 && b[1] === 0x4b],
  'video/mp4': ['mp4', null],
  'video/quicktime': ['mov', null],
};
const COLS = 'id, from_admin, body, created_at, read_at, att_name, att_type, att_size';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const clean = (s) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\n{4,}/g, '\n\n\n').trim();
const rows = (r) => r.results || [];

async function conversation(env, uid, after = 0) {
  return rows(await env.DB.prepare(`SELECT ${COLS} FROM messages
    WHERE user_id = ? AND id > ? ORDER BY id DESC LIMIT ?`).bind(uid, after, PAGE).all()).reverse();
}

const header = (request, name, max) => {
  try { return decodeURIComponent(request.headers.get(name) || '').slice(0, max); } catch { return ''; }
};
const safeName = (s, ext) => {
  const n = String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim().slice(0, 120);
  return n || `file.${ext}`;
};

// Stores one uploaded file (raw request body) and the message that carries it.
// Headers: content-type (the file's type), x-file-name, x-caption (both URI-encoded).
async function storeFile(env, request, uid, fromAdmin) {
  if (!env.CHAT_FILES) return json({ error: 'files_off' }, 503);
  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const kind = FILE_TYPES[type];
  if (!kind) return json({ error: 'bad_type' }, 415);
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_FILE) return json({ error: 'too_big', max: MAX_FILE }, 413);
  const buf = new Uint8Array(await request.arrayBuffer());
  if (!buf.length) return json({ error: 'empty' }, 400);
  if (buf.length > MAX_FILE) return json({ error: 'too_big', max: MAX_FILE }, 413);
  const [ext, check] = kind;
  if (check && !check(buf)) return json({ error: 'bad_type' }, 415);
  const name = safeName(header(request, 'x-file-name', 400), ext);
  const body = clean(header(request, 'x-caption', 8000));
  if (body.length > MAX_LEN) return json({ error: 'too_long', max: MAX_LEN }, 400);
  const now = Date.now();
  if (!fromAdmin) {
    const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE user_id = ? AND from_admin = 0 AND created_at > ?').bind(uid, now - RATE_MS).first();
    if ((recent?.n || 0) >= RATE_N) return json({ error: 'slow_down' }, 429);
  }
  const key = `chat/${uid}/${crypto.randomUUID()}.${ext}`;
  await env.CHAT_FILES.put(key, buf, { httpMetadata: { contentType: type }, customMetadata: { name, user: uid, from_admin: fromAdmin ? '1' : '0' } });
  const r = await env.DB.prepare(`INSERT INTO messages (user_id, from_admin, body, created_at, att_key, att_name, att_type, att_size)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(uid, fromAdmin ? 1 : 0, body, now, key, name, type, buf.length).run();
  return json({ message: { id: r.meta?.last_row_id ?? null, from_admin: fromAdmin ? 1 : 0, body, created_at: now, read_at: null, att_name: name, att_type: type, att_size: buf.length } });
}

// Sends back a message's file. `uid` limits it to that user's conversation (null = admin).
async function serveFile(env, id, uid) {
  if (!env.CHAT_FILES) return json({ error: 'files_off' }, 503);
  const m = await env.DB.prepare('SELECT user_id, att_key, att_name, att_type FROM messages WHERE id = ?').bind(Number(id) || 0).first();
  if (!m?.att_key || (uid && m.user_id !== uid)) return json({ error: 'not_found' }, 404);
  const obj = await env.CHAT_FILES.get(m.att_key);
  if (!obj) return json({ error: 'not_found' }, 404);
  const inline = /^image\/|^application\/pdf$|^video\//.test(m.att_type || '');
  const headers = {
    'content-type': m.att_type || 'application/octet-stream',
    'content-length': String(obj.size),
    'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(m.att_name || 'file')}`,
    'cache-control': 'private, max-age=86400',
    'x-content-type-options': 'nosniff',
  };
  if (m.att_type !== 'application/pdf') headers['content-security-policy'] = "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'";
  return new Response(obj.body, { headers });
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
  if (request.method === 'POST' && path === '/api/chat/upload') return storeFile(env, request, uid, false);
  const fm = path.match(/^\/api\/chat\/file\/(\d+)$/);
  if (request.method === 'GET' && fm) return serveFile(env, fm[1], uid);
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
  const fm = path.match(/^\/api\/admin\/chat\/file\/(\d+)$/);
  if (request.method === 'GET' && fm) return serveFile(env, fm[1], null);
  if (request.method === 'POST' && path === '/api/admin/chat/upload') {
    const uid = url.searchParams.get('user') || '';
    const user = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(uid).first();
    if (!user) return json({ error: 'not_found' }, 404);
    return storeFile(env, request, uid, true);
  }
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
    const last = ids.length ? rows(await env.DB.prepare(`SELECT id, body, from_admin, att_name, att_type FROM messages WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()) : [];
    const byId = Object.fromEntries(last.map((m) => [m.id, m]));
    const preview = (m) => (m?.body || (m?.att_name ? `${/^image\//.test(m.att_type || '') ? '🖼️ รูปภาพ' : `📎 ${m.att_name}`}` : '')).slice(0, 140);
    const chats = list.map((c) => ({ ...c, last_body: preview(byId[c.last_id]), last_from_admin: byId[c.last_id]?.from_admin || 0 }));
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
