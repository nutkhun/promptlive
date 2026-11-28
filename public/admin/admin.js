// PromptLive admin dashboard (only served after login).
import { CATEGORIES } from '../data.js';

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
  table($('#sessionsTable'), ['เวลา', 'โหมด', 'หน้าจอ', 'หมวด', 'ความยาว', 'คะแนน', 'ผู้ชมสูงสุด', 'ยอดซื้อ', 'ตอบคำถาม', 'คำต้องห้าม', 'ค่า AI', 'ถอดเสียง', 'อุปกรณ์'],
    data.recent_sessions.map((s) => [
      new Date(s.started_at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
      s.mode === 'live' ? 'ไลฟ์จริง' : 'ซ้อม', s.skin === 'shopee' ? 'Shopee' : 'TikTok', CAT[s.category] || s.category || '-',
      s.ended_at ? fmtTime(s.duration_sec) : 'ไม่จบ', s.score ?? '-', n0(s.peak_viewers), n0(s.purchases),
      s.questions ? `${s.answered}/${s.questions}` : '-', s.suspended ? `${s.violations} (ถูกตัด)` : n0(s.violations),
      s.cost ? thb(s.cost) : '-', STT[s.stt] || '-', `${s.device === 'phone' ? 'มือถือ' : 'คอม'}${s.installed ? ' · แอป' : ''}`,
    ]), [4, 5, 6, 7, 8, 9, 10], 'ยังไม่มีการซ้อม');
  table($('#errorsTable'), ['เวลา', 'ส่วน', 'โมเดล', 'สถานะ', 'เวลาตอบ'],
    data.recent_errors.map((e) => [new Date(e.ts).toLocaleString('th-TH'), ROUTE[e.route] || e.route, modelLabel(e.model), e.status, `${((e.latency_ms || 0) / 1000).toFixed(1)} วิ`]),
    [4], 'ไม่มีข้อผิดพลาด');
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
  const k = data.kpis[range];
  const label = { today: 'วันนี้', d7: '7 วัน', d30: '30 วัน' }[range];
  const perSession = k.ai_session_count ? k.ai_cost / k.ai_session_count : 0;
  const tiles = [
    ['ค่า AI', thb(k.cost), `${usd(k.cost)} · ${label}`],
    ['ค่า AI ต่อการซ้อม', k.ai_session_count ? thb(perSession) : '-', k.ai_session_count ? `${usd(perSession)} · ${n0(k.ai_session_count)} การซ้อมที่ใช้ AI` : 'ยังไม่มีข้อมูล'],
    ['จำนวนการซ้อม', n0(k.sessions), `จบครบ ${n0(k.finished)} · มือถือ ${k.sessions ? Math.round(k.phone / k.sessions * 100) : 0}%`],
    ['เวลาที่ซ้อมรวม', `${n0(k.secs / 60)} นาที`, k.finished ? `เฉลี่ย ${fmtTime(k.secs / k.finished)} ต่อครั้ง` : ''],
    ['คะแนนเฉลี่ย', k.avg_score != null ? Math.round(k.avg_score) : '-', 'จาก 100'],
    ['การเรียก AI', n0(k.calls), `ผิดพลาด ${k.calls ? (k.errors / k.calls * 100).toFixed(1) : 0}%`],
    ['เปิดจากแอปที่ติดตั้ง', n0(k.installed), 'จำนวนการซ้อม'],
    ['ไลฟ์ถูกตัด (คำต้องห้าม)', n0(k.suspended), 'จำนวนการซ้อม'],
  ];
  $('#tiles').replaceChildren(...tiles.map(([l, v, sub]) => {
    const t = el('div', 'tile');
    t.append(el('span', 't-label', l), el('span', 't-value', String(v)), el('span', 't-sub', sub));
    return t;
  }));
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
  rows.forEach((r) => { const tr = tb.insertRow(); r.forEach((v, i) => { const td = tr.insertCell(); td.textContent = String(v); if (numCols.includes(i)) td.className = 'r'; }); });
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
$('#refresh').addEventListener('click', load);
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
setInterval(load, 60000);
load();
