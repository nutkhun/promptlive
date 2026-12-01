// PromptLive admin dashboard (only served after login).
import { CATEGORIES } from '../data.js';
import { ACCEPT, prepareFile, attachmentEl, uploadFile, uploadError, fmtSize, fileIcon, isImage } from '../chatfiles.js';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.name]));
const ROUTE = { live: 'คอมเมนต์และโค้ชระหว่างไลฟ์', report: 'รายงานหลังไลฟ์', transcribe: 'ถอดเสียง (สำรอง)' };
const STT = { browser: 'มือถือ', server: 'เซิร์ฟเวอร์', none: 'ไม่ได้ยิน' };
let data = null;
let range = 'd7';

const fx = () => data?.settings?.thb_rate || 33;
const thb = (usd) => `฿${(usd * fx()).toLocaleString('th-TH', { minimumFractionDigits: usd * fx() < 10 ? 2 : 0, maximumFractionDigits: usd * fx() < 10 ? 2 : 0 })}`;
const usd = (v) => `$${v < 1 ? v.toFixed(3) : v.toFixed(2)}`;
const n0 = (v) => Math.round(v || 0).toLocaleString('en-US');
const modelLabel = (id) => data.models.find((m) => id && id.startsWith(m.id))?.label || id || '-';
const fmtTime = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

async function load() {
  $('#updated').textContent = 'กำลังโหลด...';
  const r = await fetch('/api/admin/summary', { cache: 'no-store' });
  if (r.status === 401) { location.reload(); return; }
  if (!r.ok) { $('#updated').textContent = `โหลดไม่สำเร็จ (HTTP ${r.status})`; return; }
  data = await r.json();
  render();
  $('#updated').textContent = `อัปเดต ${new Date(data.now).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}`;
}

function render() {
  renderAlert();
  renderTiles();
  renderBiz();
  renderTierSettings();
  renderBudget();
  const days = lastDays(30);
  const costByDay = Object.fromEntries(data.daily_cost.map((d) => [d.day, d.cost]));
  const sessByDay = Object.fromEntries(data.daily_sessions.map((d) => [d.day, d.n]));
  barChart($('#costChart'), days.map((d) => ({ day: d, v: costByDay[d] || 0 })), (v) => thb(v), '');
  barChart($('#sessChart'), days.map((d) => ({ day: d, v: sessByDay[d] || 0 })), (v) => `${n0(v)} ครั้ง`, 's', true);
  table($('#costTable'), ['วัน', 'ค่า AI (บาท)', 'USD'], days.slice().reverse().filter((d) => costByDay[d]).map((d) => [d, thb(costByDay[d]), usd(costByDay[d])]), [1, 2]);
  table($('#sessTable'), ['วัน', 'จำนวนการซ้อม'], days.slice().reverse().filter((d) => sessByDay[d]).map((d) => [d, n0(sessByDay[d])]), [1]);
  table($('#routeTable'), ['ส่วน', 'โมเดล', 'จำนวนครั้ง', 'ค่าใช้จ่าย', 'USD', 'โทเคนเข้าเฉลี่ย', 'โทเคนออกเฉลี่ย', 'เวลาตอบเฉลี่ย', 'ผิดพลาด'],
    data.by_route.map((r) => [ROUTE[r.route] || r.route, modelLabel(r.model), n0(r.calls), thb(r.cost), usd(r.cost), n0(r.avg_in), n0(r.avg_out), `${((r.avg_ms || 0) / 1000).toFixed(1)} วิ`, n0(r.errors)]),
    [2, 3, 4, 5, 6, 7, 8], 'ยังไม่มีการเรียก AI ใน 30 วันนี้');
  renderSettings();
  renderEstimate();
  renderSessions();
  table($('#errorsTable'), ['เวลา', 'ส่วน', 'โมเดล', 'สถานะ', 'เวลาตอบ'],
    data.recent_errors.map((e) => [new Date(e.ts).toLocaleString('th-TH'), ROUTE[e.route] || e.route, modelLabel(e.model), e.status, `${((e.latency_ms || 0) / 1000).toFixed(1)} วิ`]),
    [4], 'ไม่มีข้อผิดพลาด');
}

const ROLE = { admin: 'Admin', creator: 'Creator', seller: 'Seller' };
const LEDGER = { trial: 'เครดิตทดลอง', purchase: 'ซื้อ', session: 'ใช้ซ้อม/ไลฟ์', refund: 'คืนนาทีที่ไม่ใช้', admin: 'แอดมินปรับ' };
const STATUS = (s) => (s == null ? '-' : s >= 81 ? '👑 โคตรเทพ' : s >= 61 ? '🔥 จารย์' : s >= 41 ? '🌱 ฝึกหัด' : '🐣 อ่อนด๋อย');
const date = (ms) => (ms ? new Date(ms).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-');
const baht = (v) => `฿${n0(v)}`;
const mins = (sec) => `${n0((sec || 0) / 60)} นาที`;
let users = [];
let openUser = null;

function renderBiz() {
  const u = data.users || {}, rv = data.revenue || {}, a = data.auth || {};
  $('#setupNote').textContent = `${a.google ? '✅' : '⚪'} Google sign-in · ${a.stripe ? '✅' : '⚪'} Stripe · ${a.webhook ? '✅' : '⚪'} Stripe webhook`;
  const tiles = [
    ['ผู้ใช้ทั้งหมด', n0(u.users), `ใหม่ 7 วัน ${n0(u.new_7d)}`],
    ['Creator / Seller', `${n0(u.creators)} / ${n0(u.sellers)}`, `Admin ${n0(u.admins)}`],
    ['⭐ ผู้มีแวว', n0(u.recommended), 'ที่แอดมินแนะนำ'],
    ['เครดิตคงค้าง', n0(u.credits_outstanding), `≈ ${baht((u.credits_outstanding || 0) * (data.settings.credit_price_thb || 6))}`],
  ];
  $('#bizTiles').replaceChildren(...tiles.map(([l, v, sub]) => { const t = el('div', 'tile'); t.append(el('span', 't-label', l), el('span', 't-value', String(v)), el('span', 't-sub', sub)); return t; }));
  table($('#paymentsTable'), ['เวลา', 'ผู้ใช้', 'เครดิต', 'จำนวนเงิน', 'สถานะ', 'โหมด'],
    (data.recent_payments || []).map((p) => [date(p.created_at), p.name || p.email || p.user_id, n0(p.credits), baht(p.amount_thb), (p.status === 'open' && data.now - p.created_at > 864e5 ? 'หมดอายุ' : { paid: 'ชำระแล้ว ✅', open: 'รอชำระ ⏳', expired: 'หมดอายุ' }[p.status] || p.status), p.livemode ? 'จริง' : 'ทดสอบ']),
    [2, 3], 'ยังไม่มีการชำระเงิน');
}

async function loadUsers() {
  const r = await fetch(`/api/admin/users?q=${encodeURIComponent($('#userSearch').value.trim())}`, { cache: 'no-store' });
  if (!r.ok) return;
  users = (await r.json()).users || [];
  renderUsers();
}

function renderUsers() {
  const t = $('#usersTable');
  t.replaceChildren();
  const head = ['', 'ผู้ใช้', 'ร้าน', 'ระดับ', 'เครดิต', 'ครั้ง', 'เวลารวม', 'เฉลี่ย', 'สูงสุด', 'สถานะล่าสุด', 'ยอดขาย (จำลอง)', 'จ่ายแล้ว', 'ใช้ล่าสุด', ''];
  const hr = t.createTHead().insertRow();
  head.forEach((h, i) => hr.append(el('th', [4, 5, 6, 7, 8, 10, 11].includes(i) ? 'r' : '', h)));
  const tb = t.createTBody();
  if (!users.length) { const td = tb.insertRow().insertCell(); td.colSpan = head.length; td.className = 'empty'; td.textContent = 'ยังไม่มีผู้ใช้ (ผู้ใช้จะปรากฏเมื่อเข้าสู่ระบบด้วย Google)'; return; }
  users.forEach((u) => {
    const tr = tb.insertRow();
    const cells = [u.recommended ? '⭐' : '', `${u.name || '-'}\n${u.email || ''}`, u.shop || '-', ROLE[u.role] || u.role, u.role === 'admin' ? '∞' : n0(u.credits), n0(u.sessions),
      mins(u.secs), u.avg_score ?? '-', u.best_score ?? '-', STATUS(u.last_score), baht(u.sales_thb), baht(u.paid_thb), date(u.last_session || u.last_login)];
    cells.forEach((v, i) => { const td = tr.insertCell(); td.textContent = String(v); if ([4, 5, 6, 7, 8, 10, 11].includes(i)) td.className = 'r'; if (i === 1) td.className = 'who'; });
    const b = el('button', 'ghost small', 'จัดการ');
    b.type = 'button';
    b.addEventListener('click', () => openUserPanel(u.id));
    tr.insertCell().append(b);
  });
}

async function openUserPanel(id) {
  const r = await fetch(`/api/admin/user?id=${encodeURIComponent(id)}`, { cache: 'no-store' });
  if (!r.ok) return;
  showUser(await r.json());
  $('#userPanel').hidden = false;
  $('#userPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function showUser(d) {
  openUser = d;
  const u = d.user;
  $('#upTitle').textContent = `${u.name || u.email} · ${ROLE[u.role] || u.role}${u.recommended ? ' · ⭐' : ''}`;
  $('#upRole').value = u.role;
  $('#upCredits').value = '';
  $('#upRec').checked = !!u.recommended;
  $('#upNote').value = u.note || '';
  const ss = d.sessions;
  const scored = ss.filter((s) => s.score != null);
  const stats = [
    ['อีเมล', u.email || '-'], ['ร้าน', u.shop || '-'], ['เครดิต', u.role === 'admin' ? 'ไม่จำกัด' : n0(u.credits)],
    ['ซ้อม/ไลฟ์', `${ss.length} ครั้ง`], ['เวลารวม', mins(ss.reduce((a, s) => a + (s.duration_sec || 0), 0))],
    ['คะแนนเฉลี่ย / สูงสุด', scored.length ? `${Math.round(scored.reduce((a, s) => a + s.score, 0) / scored.length)} / ${Math.max(...scored.map((s) => s.score))}` : '-'],
    ['ขายได้ (จำลอง)', `${n0(ss.reduce((a, s) => a + (s.items || 0), 0))} ชิ้น · ${baht(ss.reduce((a, s) => a + (s.sales_thb || 0), 0))}`],
    ['จ่ายแล้ว', baht(d.payments.filter((p) => p.status === 'paid').reduce((a, p) => a + p.amount_thb, 0))],
    ['ค่า AI ที่ใช้', thb(ss.reduce((a, s) => a + (s.cost || 0), 0))], ['สมัครเมื่อ', date(u.created_at)], ['เข้าใช้ล่าสุด', date(u.last_login)],
  ];
  $('#upStats').replaceChildren(...stats.flatMap(([k, v]) => [el('dt', null, k), el('dd', null, String(v))]));
  table($('#upSessions'), ['เวลา', 'โหมด', 'ความยาว', 'ความยาก', 'คะแนน', 'สถานะ', 'ขาย', 'ยอดขาย', 'ภารกิจ', 'เครดิต', 'คำแนะนำ AI'],
    ss.map((s) => {
      let adv = '';
      try { const a = JSON.parse(s.advice || 'null'); adv = a ? [a.headline, ...(a.fixes || [])].filter(Boolean).join(' · ') : ''; } catch { /* old row */ }
      return [date(s.started_at), s.mode === 'live' ? 'ไลฟ์จริง' : 'ซ้อม', s.ended_at ? fmtTime(s.duration_sec) : 'ไม่จบ', s.difficulty || '-', s.score ?? '-', STATUS(s.score),
        s.items ?? '-', s.sales_thb != null ? baht(s.sales_thb) : '-', s.missions_total ? `${s.missions_done}/${s.missions_total}` : '-',
        s.reserved != null ? `${s.reserved - (s.refunded || 0)}` : '∞', adv.slice(0, 120)];
    }), [2, 4, 6, 7, 9], 'ยังไม่มีการซ้อม');
  table($('#upLedger'), ['เวลา', 'รายการ', 'เปลี่ยน', 'คงเหลือ'], d.ledger.map((l) => [date(l.ts), LEDGER[l.reason] || l.reason, `${l.delta > 0 ? '+' : ''}${l.delta}`, l.balance_after ?? '-']), [2, 3], 'ไม่มีรายการ');
  table($('#upPayments'), ['เวลา', 'เครดิต', 'เงิน', 'สถานะ'], d.payments.map((p) => [date(p.created_at), n0(p.credits), baht(p.amount_thb), p.status]), [1, 2], 'ไม่มีรายการ');
}

function renderTierSettings() {
  const s = data.settings;
  $('#t_prerecord').checked = !!s.prerecord_enabled;
  $('#t_trial').value = s.trial_credits;
  $('#t_price').value = s.credit_price_thb;
  for (const role of ['creator', 'seller']) {
    const t = s.tiers?.[role] || {};
    const sel = $(`#t_${role}_max`);
    sel.replaceChildren(...[2, 5, 10, 15, 30, 45, 60].map((m) => { const o = el('option', null, m === 60 ? '1 ชั่วโมง' : `${m} นาที`); o.value = String(m); return o; }));
    sel.value = String(t.max_minutes || 60);
    $(`#t_${role}_pre`).checked = t.prerecord !== false;
    $(`#t_${role}_daily`).value = t.daily_sessions || 0;
  }
}

function renderAlert() {
  const a = $('#alert');
  const s = data.settings;
  const today = data.kpis.today.cost;
  let msg = '', bad = false;
  if (!data.status.has_key) { msg = 'ยังไม่ได้ใส่ ANTHROPIC_API_KEY ใน Cloudflare: AI ใช้ไม่ได้ ผู้ใช้จะได้โหมดออฟไลน์'; bad = true; }
  else if (!s.ai_enabled) msg = 'AI ถูกปิดอยู่: ผู้ใช้ทุกคนใช้โหมดออฟไลน์';
  else if (s.daily_budget_usd > 0 && today >= s.daily_budget_usd) { msg = `ใช้งบ AI วันนี้ครบแล้ว (${thb(today)}) AI จะกลับมาพรุ่งนี้ หรือเพิ่มงบในการตั้งค่า`; bad = true; }
  a.hidden = !msg;
  a.className = `alert${bad ? ' bad' : ''}`;
  a.textContent = msg;
}

function renderTiles() {
  renderOverview();
  // technical extras (kept, folded away under the overview)
  const k = data.kpis[range];
  const tiles = [
    ['การเรียก AI', n0(k.calls), `ผิดพลาด ${k.calls ? (k.errors / k.calls * 100).toFixed(1) : 0}%`],
    ['เปิดจากแอปที่ติดตั้ง', n0(k.installed), 'จำนวนการซ้อม'],
    ['ไลฟ์ถูกตัด (คำต้องห้าม)', n0(k.suspended), 'จำนวนการซ้อม'],
    ['ใช้บนมือถือ', `${k.sessions ? Math.round(k.phone / k.sessions * 100) : 0}%`, `${n0(k.phone)} จาก ${n0(k.sessions)} การซ้อม`],
  ];
  $('#tiles').replaceChildren(...tiles.map(([l, v, sub]) => {
    const t = el('div', 'tile');
    t.append(el('span', 't-label', l), el('span', 't-value', String(v)), el('span', 't-sub', sub));
    return t;
  }));
}

// Overview in three labelled rows: money, AI cost (users vs admin), rehearsals (users vs admin).
function renderOverview() {
  const o = data.overview?.[range];
  if (!o) return;
  const label = { today: 'วันนี้', d7: '7 วันนี้', d30: '30 วันนี้' }[range];
  const z = { cost: 0, calls: 0, sessions: 0, secs: 0, finished: 0, people: 0, items: 0, n: 0, thb: 0, credits: 0, payers: 0 };
  const aiU = { ...z, ...o.ai.user }, aiA = { ...z, ...o.ai.admin }, aiN = { ...z, ...o.ai.none };
  const sU = { ...z, ...o.sessions.user }, sA = { ...z, ...o.sessions.admin }, sN = { ...z, ...o.sessions.none };
  const paid = { ...z, ...o.paid['1'] }, paidTest = { ...z, ...o.paid['0'] };
  const pend = { ...z, ...data.pending?.['1'] }, pendTest = { ...z, ...data.pending?.['0'] };
  const lapsed = { ...z, ...o.lapsed };
  const allLive = data.paid_all?.['1'] || { thb: 0, n: 0 };
  const userAiThb = aiU.cost * fx();
  const net = paid.thb - userAiThb;

  const tile = (labelText, value, sub, cls = '') => {
    const t = el('div', `tile ${cls}`);
    t.append(el('span', 't-label', labelText), el('span', 't-value', value));
    if (sub) t.append(el('span', 't-sub', sub));
    return t;
  };
  const group = (icon, title, note, tiles) => {
    const g = el('div', 'ov-group');
    const h = el('div', 'ov-head');
    h.append(el('h3', null, `${icon} ${title}`), el('span', 'muted', note));
    const row = el('div', 'tiles');
    row.append(...tiles);
    g.append(h, row);
    return g;
  };

  const money = group('💰', 'เงินเข้า', `${label} · นับเฉพาะการชำระจริงผ่าน Stripe`, [
    tile('ชำระแล้ว (เงินเข้าจริง)', baht(paid.thb), `${n0(paid.n)} รายการ · ${n0(paid.credits)} เครดิต · ${n0(paid.payers)} คน`, 'good'),
    tile('รอชำระ', baht(pend.thb), pend.n ? `${n0(pend.n)} รายการ เปิดหน้าจ่ายแล้วแต่ยังไม่จ่าย (หมดอายุใน 24 ชม.)` : 'ไม่มีรายการค้าง', pend.n ? 'warn' : ''),
    tile('ไม่สำเร็จ / หมดอายุ', n0(lapsed.n), lapsed.n ? `รวม ${baht(lapsed.thb)} ที่ไม่ได้จ่าย` : 'ไม่มี', ''),
    tile('หลังหักค่า AI ของผู้ใช้', baht(net), `เงินเข้า ${baht(paid.thb)} − ค่า AI ผู้ใช้ ${thb(aiU.cost)}`, net < 0 ? 'bad' : ''),
  ]);
  const extra = [];
  if (paidTest.n || pendTest.n) extra.push(`โหมดทดสอบ (ไม่ใช่เงินจริง): ชำระ ${n0(paidTest.n)} รายการ ${baht(paidTest.thb)}${pendTest.n ? ` · รอ ${n0(pendTest.n)}` : ''}`);
  extra.push(`รายได้จริงทั้งหมดตั้งแต่เปิด ${baht(allLive.thb)} (${n0(allLive.n)} รายการ)`);
  money.append(el('p', 'ov-note', extra.join(' · ')));

  const perUser = aiU.sessions ? aiU.cost / aiU.sessions : 0;
  const ai = group('🤖', 'ค่า AI', `${label} · แยกผู้ใช้จริงกับแอดมินที่ทดสอบ`, [
    tile('ค่า AI ผู้ใช้ (Creator/Seller)', thb(aiU.cost), `${usd(aiU.cost)} · ${n0(aiU.sessions)} การซ้อม${aiU.sessions ? ` · เฉลี่ย ${thb(perUser)}/ครั้ง` : ''}`),
    tile('ค่า AI แอดมิน (ทดสอบ)', thb(aiA.cost), `${usd(aiA.cost)} · ${n0(aiA.sessions)} การซ้อม`, 'muted-tile'),
    tile('ค่า AI รวม', thb(aiU.cost + aiA.cost + aiN.cost), `${usd(aiU.cost + aiA.cost + aiN.cost)}${aiN.cost ? ` · ไม่ระบุผู้ใช้ ${thb(aiN.cost)}` : ''}`),
  ]);

  const avgMin = (s) => (s.finished ? fmtTime(s.secs / s.finished) : '-');
  const reh = group('🎬', 'การซ้อม', `${label} · ผู้ใช้จริง (ไม่รวมแอดมิน)`, [
    tile('จำนวนการซ้อม', n0(sU.sessions), `${n0(sU.people)} คน · จบครบ ${n0(sU.finished)} · แอดมินซ้อม ${n0(sA.sessions)} ครั้ง`),
    tile('เวลาที่ซ้อมรวม', `${n0(sU.secs / 60)} นาที`, `เฉลี่ย ${avgMin(sU)} ต่อครั้ง`),
    tile('คะแนนเฉลี่ย', sU.avg_score != null ? String(Math.round(sU.avg_score)) : '-', 'จาก 100'),
    tile('ขายได้ในการซ้อม (จำลอง)', `${n0(sU.items)} ชิ้น`, 'ยอดจากผู้ชมจำลอง ไม่ใช่เงินจริง'),
  ]);
  if (sN.sessions) reh.append(el('p', 'ov-note', `ซ้อมโดยไม่ได้ล็อกอิน (ก่อนเปิดระบบบัญชี): ${n0(sN.sessions)} ครั้ง`));

  $('#overview').replaceChildren(money, ai, reh);
}

function renderBudget() {
  const s = data.settings, today = data.kpis.today.cost;
  const fill = $('#budgetFill');
  if (!(s.daily_budget_usd > 0)) {
    $('#budgetText').textContent = `${thb(today)} · ไม่จำกัดงบ`;
    fill.style.width = '0%';
    $('#budgetNote').textContent = 'ตั้งงบต่อวันในการตั้งค่า เพื่อให้ AI หยุดอัตโนมัติเมื่อใช้ครบ';
    return;
  }
  const r = today / s.daily_budget_usd;
  $('#budgetText').textContent = `${thb(today)} / ${thb(s.daily_budget_usd)}`;
  fill.style.width = `${Math.min(100, r * 100)}%`;
  fill.className = r >= 1 ? 'bad' : r >= 0.8 ? 'warn' : '';
  $('#budgetNote').textContent = r >= 1 ? 'ครบงบแล้ว AI หยุดชั่วคราวจนถึงเที่ยงคืน (เวลาไทย)' : `เหลือ ${thb(s.daily_budget_usd - today)} · รีเซ็ตทุกเที่ยงคืนเวลาไทย`;
}

function renderSettings() {
  const s = data.settings;
  for (const id of ['s_live_model', 's_report_model']) {
    const sel = $(`#${id}`);
    sel.replaceChildren(...data.models.map((m) => { const o = el('option', null, `${m.label} · $${m.in} / $${m.out} ต่อล้านโทเคน`); o.value = m.id; return o; }));
  }
  $('#s_ai_enabled').checked = !!s.ai_enabled;
  $('#s_live_model').value = s.live_model;
  $('#s_report_model').value = s.report_model;
  $('#s_daily_budget_usd').value = s.daily_budget_usd;
  $('#s_live_interval_sec').value = s.live_interval_sec;
  $('#s_thb_rate').value = s.thb_rate;
}

function renderEstimate() {
  const e = data.estimate;
  $('#estNote').textContent = `AI เขียนคอมเมนต์ประมาณ ${e.live_calls_per_session} ครั้งต่อการซ้อม 15 นาที (ทุก ${data.settings.live_interval_sec} วินาที) + รายงาน 1 ครั้ง · ${e.from_observed.live ? 'คำนวณจากการใช้งานจริง 30 วันล่าสุด' : 'ใช้ค่าประมาณเริ่มต้น (ยังมีข้อมูลจริงไม่พอ)'}`;
  const rows = e.rows.map((r) => [r.label, thb(r.live_per_session), thb(r.report_per_session), thb(r.live_per_session + r.report_per_session), usd(r.live_per_session + r.report_per_session)]);
  table($('#estTable'), ['โมเดล', 'ระหว่างไลฟ์', 'รายงาน', 'รวมต่อครั้ง', 'USD'], rows, [1, 2, 3, 4]);
  const cur = e.rows.findIndex((r) => r.model === data.settings.live_model);
  if (cur >= 0) $('#estTable').tBodies[0]?.rows[cur]?.classList.add('current');
  const cap = el('caption', 'note', 'แถวที่ไฮไลต์คือโมเดลคอมเมนต์ที่ใช้อยู่ ค่าจริงขึ้นกับความยาวที่ผู้ใช้พูด');
  cap.style.captionSide = 'bottom';
  cap.style.textAlign = 'left';
  cap.style.paddingTop = '8px';
  $('#estTable').append(cap);
}

function table(t, head, rows, numCols = [], empty = 'ไม่มีข้อมูล') {
  t.replaceChildren();
  const thead = t.createTHead().insertRow();
  head.forEach((h, i) => { const th = el('th', numCols.includes(i) ? 'r' : '', h); thead.append(th); });
  const tb = t.createTBody();
  if (!rows.length) { const td = tb.insertRow().insertCell(); td.colSpan = head.length; td.className = 'empty'; td.textContent = empty; return; }
  rows.forEach((r) => { const tr = tb.insertRow(); r.forEach((v, i) => { const td = tr.insertCell(); if (v instanceof Node) td.append(v); else td.textContent = String(v); if (numCols.includes(i)) td.className = 'r'; }); });
}

function lastDays(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(new Date(data.now - i * 864e5 + 7 * 3600e3).toISOString().slice(0, 10));
  return out;
}

// Single-series bar chart: thin bars, rounded tops anchored to the baseline, 2px gaps, hover tooltip.
function barChart(box, rows, fmt, cls, integer = false) {
  const W = 560, H = 190, pl = 52, pr = 8, pt = 10, pb = 24;
  const top0 = Math.max(...rows.map((r) => r.v), 0);
  // counts get whole-number ticks: an even max so the midline is an integer too
  const max = integer ? Math.max(2, Math.ceil(niceMax(top0) / 2) * 2) : niceMax(top0);
  const n = rows.length, slot = (W - pl - pr) / n, bw = Math.max(2, slot - 2);
  const y = (v) => pt + (1 - v / max) * (H - pt - pb);
  const base = y(0);
  const parts = [];
  for (const f of [0, 0.5, 1]) parts.push(`<line class="grid" x1="${pl}" x2="${W - pr}" y1="${y(max * f).toFixed(1)}" y2="${y(max * f).toFixed(1)}"/><text x="${pl - 6}" y="${(y(max * f) + 4).toFixed(1)}" text-anchor="end">${esc(fmt(max * f))}</text>`);
  rows.forEach((r, i) => {
    const x = pl + i * slot + 1;
    const top = y(r.v);
    const h = base - top;
    const tip = `${thaiDay(r.day)}: ${fmt(r.v)}`;
    parts.push(`<rect class="hit" x="${x.toFixed(1)}" y="${pt}" width="${slot.toFixed(1)}" height="${H - pt - pb}" data-tip="${esc(tip)}"/>`);
    if (r.v > 0) {
      const rr = Math.min(4, bw / 2, h);
      parts.push(`<path class="bar ${cls}" pointer-events="none" d="M${x.toFixed(1)},${base.toFixed(1)} V${(top + rr).toFixed(1)} Q${x.toFixed(1)},${top.toFixed(1)} ${(x + rr).toFixed(1)},${top.toFixed(1)} H${(x + bw - rr).toFixed(1)} Q${(x + bw).toFixed(1)},${top.toFixed(1)} ${(x + bw).toFixed(1)},${(top + rr).toFixed(1)} V${base.toFixed(1)} Z"/>`);
    }
  });
  [0, Math.floor(n / 2), n - 1].forEach((i, k) => parts.push(`<text x="${(pl + i * slot + slot / 2).toFixed(1)}" y="${H - 6}" text-anchor="${['start', 'middle', 'end'][k]}">${esc(thaiDay(rows[i].day))}</text>`));
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(box.previousElementSibling?.textContent || '')}">${parts.join('')}</svg>`;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const thaiDay = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * p) return m * p;
  return 10 * p;
}

// tooltip
const tip = $('#tip');
document.addEventListener('mousemove', (e) => {
  const t = e.target.closest?.('[data-tip]');
  if (!t) { tip.hidden = true; return; }
  tip.textContent = t.dataset.tip;
  tip.hidden = false;
  tip.style.left = `${Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 12)}px`;
  tip.style.top = `${e.clientY - 34}px`;
});

document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
  range = b.dataset.range;
  document.querySelectorAll('.seg button').forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-selected', String(x === b)); });
  if (data) renderTiles();
}));
$('#refresh').addEventListener('click', () => { load(); loadUsers(); });
let searchT;
$('#userSearch').addEventListener('input', () => { clearTimeout(searchT); searchT = setTimeout(loadUsers, 300); });
$('#upClose').addEventListener('click', () => { $('#userPanel').hidden = true; });
$('#upSave').addEventListener('click', async () => {
  if (!openUser) return;
  const body = { id: openUser.user.id, role: $('#upRole').value, recommended: $('#upRec').checked, note: $('#upNote').value };
  const delta = Math.round(Number($('#upCredits').value) || 0);
  if (delta) body.credits_delta = delta;
  $('#upMsg').textContent = 'กำลังบันทึก...';
  const r = await fetch('/api/admin/user', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { $('#upMsg').textContent = j.error === 'not_enough_credits' ? 'ลดเครดิตเกินที่มีอยู่' : j.error === 'last_admin' ? 'ต้องมี Admin อย่างน้อย 1 คน เพิ่ม Admin คนอื่นก่อนแล้วค่อยเปลี่ยน' : `บันทึกไม่สำเร็จ (HTTP ${r.status})`; return; }
  showUser(j);
  $('#upMsg').textContent = 'บันทึกแล้ว';
  loadUsers();
  load();
});
$('#tierForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const tier = (role) => ({ max_minutes: Number($(`#t_${role}_max`).value), prerecord: $(`#t_${role}_pre`).checked, daily_sessions: Number($(`#t_${role}_daily`).value) || 0 });
  const body = { prerecord_enabled: $('#t_prerecord').checked, trial_credits: Number($('#t_trial').value), credit_price_thb: Number($('#t_price').value), tiers: { creator: tier('creator'), seller: tier('seller') } };
  $('#tierNote').textContent = 'กำลังบันทึก...';
  const r = await fetch('/api/admin/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) { $('#tierNote').textContent = `บันทึกไม่สำเร็จ (HTTP ${r.status})`; return; }
  data.settings = (await r.json()).settings;
  $('#tierNote').textContent = 'บันทึกแล้ว มีผลกับผู้ใช้ภายใน 15 วินาที';
  render();
});
$('#settingsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const note = $('#saveNote');
  note.textContent = 'กำลังบันทึก...';
  const body = {
    ai_enabled: $('#s_ai_enabled').checked,
    live_model: $('#s_live_model').value,
    report_model: $('#s_report_model').value,
    daily_budget_usd: Number($('#s_daily_budget_usd').value),
    live_interval_sec: Number($('#s_live_interval_sec').value),
    thb_rate: Number($('#s_thb_rate').value),
  };
  const r = await fetch('/api/admin/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) { note.textContent = `บันทึกไม่สำเร็จ (HTTP ${r.status})`; return; }
  data.settings = (await r.json()).settings;
  note.textContent = 'บันทึกแล้ว มีผลกับผู้ใช้ภายใน 15 วินาที';
  render();
});
/* ---------------- recent rehearsals, by person ---------------- */
let sessWho = 'all';
const whoKey = (s) => s.user_id || 'none';
function renderSessions() {
  const all = data.recent_sessions || [];
  // filter options: everyone, users only, admins, then each person (most rehearsals first)
  const people = new Map();
  all.forEach((s) => {
    const k = whoKey(s);
    const p = people.get(k) || { k, name: s.user_name || s.user_email || (s.user_id ? 'ผู้ใช้' : 'ไม่ได้ล็อกอิน'), role: s.user_role, n: 0 };
    p.n++;
    people.set(k, p);
  });
  const opts = [['all', `ทุกคน (${all.length})`], ['users', `เฉพาะผู้ใช้ ไม่รวมแอดมิน (${all.filter((s) => s.user_role && s.user_role !== 'admin').length})`], ['admins', `เฉพาะแอดมิน (${all.filter((s) => s.user_role === 'admin').length})`]];
  [...people.values()].sort((x, y) => y.n - x.n).forEach((p) => opts.push([`u:${p.k}`, `${p.name}${p.role ? ` · ${ROLE[p.role] || p.role}` : ''} (${p.n})`]));
  if (!opts.some(([v]) => v === sessWho)) sessWho = 'all';
  $('#sessWho').replaceChildren(...opts.map(([v, t]) => { const o = el('option', null, t); o.value = v; o.selected = v === sessWho; return o; }));
  const rows = all.filter((s) => sessWho === 'all' || (sessWho === 'users' ? s.user_role && s.user_role !== 'admin' : sessWho === 'admins' ? s.user_role === 'admin' : `u:${whoKey(s)}` === sessWho));
  // summary for the selection
  const sum = $('#sessSum');
  sum.hidden = sessWho === 'all';
  if (!sum.hidden) {
    const done = rows.filter((s) => s.ended_at);
    const scored = rows.filter((s) => s.score != null);
    const secs = done.reduce((x, s) => x + (s.duration_sec || 0), 0);
    const cost = rows.reduce((x, s) => x + (s.cost || 0), 0);
    const best = scored.length ? Math.max(...scored.map((s) => s.score)) : null;
    const tiles = [
      ['จำนวนการซ้อม', n0(rows.length), `จบครบ ${n0(done.length)}`],
      ['เวลาที่ซ้อมรวม', `${n0(secs / 60)} นาที`, done.length ? `เฉลี่ย ${fmtTime(secs / done.length)} ต่อครั้ง` : ''],
      ['คะแนนเฉลี่ย', scored.length ? String(Math.round(scored.reduce((x, s) => x + s.score, 0) / scored.length)) : '-', best != null ? `สูงสุด ${best}` : ''],
      ['ค่า AI', thb(cost), rows.length ? `เฉลี่ย ${thb(cost / rows.length)} ต่อครั้ง` : ''],
    ];
    sum.replaceChildren(...tiles.map(([l, v, s2]) => { const t = el('div', 'tile'); t.append(el('span', 't-label', l), el('span', 't-value', v), el('span', 't-sub', s2)); return t; }));
  }
  table($('#sessionsTable'), ['เวลา', 'ผู้ใช้', 'โหมด', 'หน้าจอ', 'หมวด', 'ความยาว', 'คะแนน', 'ผู้ชมสูงสุด', 'ยอดซื้อ', 'ตอบคำถาม', 'คำต้องห้าม', 'ค่า AI', 'ถอดเสียง', 'อุปกรณ์'],
    rows.map((s) => [
      new Date(s.started_at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
      userCell(s),
      s.mode === 'live' ? 'ไลฟ์จริง' : 'ซ้อม', s.skin === 'shopee' ? 'Shopee' : 'TikTok', CAT[s.category] || s.category || '-',
      s.ended_at ? fmtTime(s.duration_sec) : 'ไม่จบ', s.score ?? '-', n0(s.peak_viewers), n0(s.purchases),
      s.questions ? `${s.answered}/${s.questions}` : '-', s.suspended ? `${s.violations} (ถูกตัด)` : n0(s.violations),
      s.cost ? thb(s.cost) : '-', STT[s.stt] || '-', `${s.device === 'phone' ? 'มือถือ' : 'คอม'}${s.installed ? ' · แอป' : ''}`,
    ]), [5, 6, 7, 8, 9, 10, 11], sessWho === 'all' ? 'ยังไม่มีการซ้อม' : 'ไม่มีการซ้อมของคนนี้');
}
function userCell(s) {
  if (!s.user_id) return el('span', 'muted', 'ไม่ได้ล็อกอิน');
  const b = el('button', 'who-link');
  b.type = 'button';
  b.append(el('b', null, s.user_name || s.user_email || 'ผู้ใช้'), el('span', `pill${s.user_role === 'admin' ? '' : ' ok'}`, ROLE[s.user_role] || s.user_role || ''));
  b.title = [s.user_email, s.user_shop].filter(Boolean).join(' · ');
  b.addEventListener('click', () => openUserPanel(s.user_id));
  return b;
}
$('#sessWho').addEventListener('change', (e) => { sessWho = e.target.value; renderSessions(); });

/* ---------------- inbox: chat with users ---------------- */
let chats = [];
let threadUser = null;   // user id of the open conversation
let threadMsgs = [];
const ago = (ms) => {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'เมื่อกี้';
  if (m < 60) return `${m} นาที`;
  if (m < 1440) return `${Math.round(m / 60)} ชม.`;
  return new Date(ms).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
};
const initial = (s) => [...(s || '?').trim()][0]?.toUpperCase() || '?';

function avatar(u) {
  if (u.picture) { const im = el('img', 'ib-ava'); im.src = u.picture; im.alt = ''; im.referrerPolicy = 'no-referrer'; return im; }
  return el('span', 'ib-ava', initial(u.name || u.email));
}

async function loadChats() {
  try {
    const r = await fetch('/api/admin/chats', { cache: 'no-store' });
    if (r.status === 401) { location.reload(); return; }
    if (!r.ok) return;
    const j = await r.json();
    chats = j.chats || [];
    setUnread(j.unread || 0);
    renderChats();
  } catch { /* offline */ }
}

function setUnread(n) {
  $('#inboxBadge').hidden = !n;
  $('#inboxBadge').textContent = n > 99 ? '99+' : String(n);
  $('#inboxUnread').hidden = !n;
  $('#inboxUnread').textContent = `ยังไม่อ่าน ${n}`;
  document.title = n ? `(${n}) PromptLive Admin` : 'PromptLive Admin';
}

function renderChats() {
  const ul = $('#inboxList');
  if (!chats.length) { ul.replaceChildren(el('li', 'empty', 'ยังไม่มีข้อความจากผู้ใช้')); return; }
  ul.replaceChildren(...chats.map((c) => {
    const li = el('li', `ib-item${c.user_id === threadUser ? ' on' : ''}${c.unread ? ' unread' : ''}`);
    const b = el('button');
    b.type = 'button';
    const txt = el('div', 'ib-text');
    const top = el('div', 'ib-top');
    top.append(el('b', null, c.name || c.email || 'ผู้ใช้'), el('time', null, ago(c.last_at)));
    const sub = el('div', 'ib-sub');
    sub.append(el('span', null, `${c.last_from_admin ? 'คุณ: ' : ''}${c.last_body}`));
    if (c.unread) sub.append(el('em', null, String(c.unread)));
    txt.append(top, el('small', null, [c.shop, ROLE[c.role] || c.role].filter(Boolean).join(' · ')), sub);
    b.append(avatar(c), txt);
    b.addEventListener('click', () => openThread(c.user_id));
    li.append(b);
    return li;
  }));
}

async function openThread(uid, scroll = false) {
  const changed = uid !== threadUser;
  threadUser = uid;
  if (changed) { threadMsgs = []; $('#itMsgs').replaceChildren(el('p', 'empty', 'กำลังโหลด...')); $('#itNote').textContent = ''; }
  try {
    const r = await fetch(`/api/admin/chat?user=${encodeURIComponent(uid)}`, { cache: 'no-store' });
    if (!r.ok) { $('#itMsgs').replaceChildren(el('p', 'empty', 'โหลดบทสนทนาไม่ได้')); return; }
    const j = await r.json();
    if (threadUser !== uid) return;
    const u = j.user;
    const head = el('div', 'it-who');
    const meta = el('div');
    meta.append(el('b', null, u.name || u.email), el('small', null, [u.email, u.shop, ROLE[u.role] || u.role, u.role === 'admin' ? '' : `${u.credits ?? 0} เครดิต`].filter(Boolean).join(' · ')));
    const more = el('button', 'ghost small', 'ดูข้อมูลผู้ใช้');
    more.type = 'button';
    more.addEventListener('click', () => openUserPanel(u.id));
    head.append(avatar(u), meta, more);
    $('#itHead').replaceChildren(head);
    const list = $('#itMsgs');
    const nearBottom = changed || list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    threadMsgs = j.messages || [];
    renderThread();
    if (nearBottom) list.scrollTop = list.scrollHeight;
    $('#itForm').hidden = false;
    if (changed) $('#itInput').focus({ preventScroll: true });
    if (scroll) $('#inbox').scrollIntoView({ behavior: 'smooth', block: 'start' });
    // reading cleared this user's unread messages
    const c = chats.find((x) => x.user_id === uid);
    if (c && c.unread) { c.unread = 0; setUnread(chats.reduce((s, x) => s + (x.unread || 0), 0)); }
    renderChats();
  } catch { $('#itNote').textContent = 'ไม่ได้เชื่อมต่ออินเทอร์เน็ต'; }
}

function renderThread() {
  const list = $('#itMsgs');
  if (!threadMsgs.length) { list.replaceChildren(el('p', 'empty', 'ยังไม่มีข้อความ เริ่มส่งข้อความหาผู้ใช้คนนี้ได้เลย ผู้ใช้จะเห็นในปุ่ม “แชตกับแอดมิน” ในแอป')); return; }
  let day = '';
  const out = [];
  threadMsgs.forEach((m) => {
    const d = new Date(m.created_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
    if (d !== day) { day = d; out.push(el('div', 'it-day', d)); }
    const b = el('div', `it-msg ${m.from_admin ? 'me' : 'them'}${m.pending ? ' pending' : ''}`);
    if (m.att_name) b.append(attachmentEl(m, m.localUrl || `/api/admin/chat/file/${m.id}`));
    if (m.body) b.append(el('p', null, m.body));
    b.append(el('time', null, `${new Date(m.created_at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}${m.from_admin ? (m.read_at ? ' · ผู้ใช้อ่านแล้ว' : ' · ยังไม่อ่าน') : ''}`));
    out.push(b);
  });
  list.replaceChildren(...out);
}

let itFile = null;
function setItFile(f) {
  if (itFile?.url) URL.revokeObjectURL(itFile.url);
  itFile = f;
  const box = $('#itPending');
  box.hidden = !f;
  if (!f) { box.replaceChildren(); return; }
  const thumb = isImage(f.type) ? Object.assign(el('img'), { src: f.url, alt: '' }) : el('span', 'cp-ico', fileIcon(f.type));
  const meta = el('span', 'cp-meta');
  meta.append(el('b', null, f.name), el('small', null, `${fmtSize(f.blob.size)} · พิมพ์ข้อความประกอบได้`));
  const x = el('button', 'cp-x', '✕');
  x.type = 'button';
  x.addEventListener('click', () => setItFile(null));
  box.replaceChildren(thumb, meta, x);
}
async function pickItFile(file) {
  if (!file) return;
  $('#itNote').textContent = '';
  const p = await prepareFile(file);
  if (p.error) { $('#itNote').textContent = p.error; return; }
  setItFile({ ...p, url: URL.createObjectURL(p.blob) });
  $('#itInput').focus({ preventScroll: true });
}

async function sendReply() {
  const t = $('#itInput');
  const body = t.value.trim();
  const file = itFile;
  if ((!body && !file) || !threadUser) return;
  const uid = threadUser;
  $('#itSend').disabled = true;
  const temp = { id: 0, from_admin: 1, body, created_at: Date.now(), pending: true };
  if (file) Object.assign(temp, { att_name: file.name, att_type: file.type, att_size: file.blob.size, localUrl: file.url });
  threadMsgs.push(temp);
  renderThread();
  $('#itMsgs').scrollTop = $('#itMsgs').scrollHeight;
  t.value = '';
  itFile = null; $('#itPending').hidden = true; $('#itPending').replaceChildren();
  try {
    let j;
    if (file) j = await uploadFile(`/api/admin/chat/upload?user=${encodeURIComponent(uid)}`, file, body);
    else {
      const r = await fetch('/api/admin/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user_id: uid, body }) });
      j = { ok: r.ok, ...(await r.json().catch(() => ({}))) };
    }
    if (!j.ok) { $('#itNote').textContent = file ? uploadError(j) : j.error === 'too_long' ? 'ข้อความยาวเกิน 2,000 ตัวอักษร' : 'ส่งไม่สำเร็จ ลองอีกครั้ง'; t.value = body; if (file) setItFile(file); }
    else $('#itNote').textContent = '';
  } catch { $('#itNote').textContent = 'ไม่ได้เชื่อมต่ออินเทอร์เน็ต'; t.value = body; if (file) setItFile(file); }
  $('#itSend').disabled = false;
  await openThread(uid);
  loadChats();
}

$('#itForm').addEventListener('submit', (e) => { e.preventDefault(); sendReply(); });
$('#itFile').accept = ACCEPT;
$('#itAttach').addEventListener('click', () => $('#itFile').click());
$('#itFile').addEventListener('change', (e) => { pickItFile(e.target.files[0]); e.target.value = ''; });
$('#itInput').addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])][0]; if (f) { e.preventDefault(); pickItFile(f); } });
$('#itInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendReply(); } });
$('#upChat').addEventListener('click', () => { if (openUser?.user?.id) openThread(openUser.user.id, true); });
setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  loadChats();
  if (threadUser) openThread(threadUser); // refreshes the messages only; a reply being typed is left alone
}, 15000);
loadChats();

setInterval(load, 60000);
load();
loadUsers();
