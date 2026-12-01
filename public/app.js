// PromptLive. Camera, mic, face analysis, Thai speech-to-text, scoring and recording run in the
// browser. When the server has an AI key, an AI "director" writes audience comments that react to
// what the host says, coaching hints and the final report; otherwise an offline engine takes over.
import { CATEGORIES, GENERIC_QUESTIONS, CHAT, NAMES, HANDLES, MOVES, FILLERS, RULES, RIVAL_PLATFORMS } from './data.js';
import { CATALOG, TECHNIQUES } from './catalog.js';
import { PRO_TIPS, MISTAKES, fillTip } from './protips.js';
import { ACCEPT, prepareFile, attachmentEl, uploadFile, uploadError, fmtSize, fileIcon, isImage } from './chatfiles.js';
import { LENGTHS, CHALLENGES, STATUSES, challengesFor, missionCount, statusOf, nextStatus, pickMissions, sfx, sfxInit, setMuted, music, confetti, balloons, PRAISE, NUDGE, toughQuestions } from './game.js';

let PHOTO_CREDITS = {};
const CATALOG_BY_SID = Object.fromEntries(Object.values(CATALOG).flat().map((x) => [x.sid, x]));
const infoOf = (p) => (p && p.sid ? CATALOG_BY_SID[p.sid] : ownInfo(p));
const allImgs = (p) => [imgOf(p), ...((p && p.imgs) || [])].filter(Boolean);
// Details the user typed for their own product (stored as plain text, parsed here).
const INFO_FIELDS = [
  ['tagline', 'จุดขายหลัก / สโลแกน', 'input', 'เช่น ทาครั้งเดียวอยู่ถึงเย็น ไม่ติดแมส'],
  ['points', 'จุดเด่น / ฟีเจอร์ที่อยากพูดในไลฟ์ (บรรทัดละ 1 ข้อ)', 'area', 'เนื้อแมตต์บางเบา ไม่ตกร่อง\nติดทน 12 ชม. ไม่ติดแมส\nมี 8 เฉด เหมาะผิวคนไทย'],
  ['specs', 'คุณสมบัติ / สเปก (หัวข้อ: รายละเอียด)', 'area', 'ปริมาณ: 3.5 กรัม\nจำนวนสี: 8 เฉด'],
  ['quality', 'คุณภาพ / มาตรฐานการผลิต', 'input', 'เช่น ผลิตในโรงงานมาตรฐาน GMP'],
  ['cert', 'ใบรับรอง / เลข อย. / รางวัล', 'input', 'เช่น อย. 10-1-xxxxxxxxxx, ฮาลาล, มอก.'],
  ['guarantee', 'การรับประกัน / เปลี่ยนคืน', 'input', 'เช่น รับประกัน 1 ปี เปลี่ยนได้ใน 7 วัน'],
  ['shipping', 'การจัดส่ง', 'input', 'เช่น ส่งฟรี 1-3 วัน เก็บเงินปลายทางได้'],
  ['promo', 'โปรโมชันในไลฟ์', 'input', 'เช่น ซื้อ 2 ชิ้น แถมกระจกพกพา'],
  ['proof', 'รีวิว / ยอดขาย / ความน่าเชื่อถือ', 'input', 'เช่น ขายแล้ว 5,000 ชิ้น รีวิว 4.9 ดาว'],
  ['demo', 'วิธีโชว์สินค้าในไลฟ์', 'input', 'เช่น สวอชสีบนแขน แล้วเช็ดให้ดูว่าไม่หลุด'],
  ['faq', 'คำถามที่ลูกค้ามักถาม (คำถาม | คำตอบ)', 'area', 'ส่งกี่วัน | 1-3 วันทำการ\nมีเก็บเงินปลายทางไหม | มีค่ะ'],
  ['avoid', 'คำที่ห้ามพูด / ข้อควรระวัง', 'area', 'เช่น ห้ามพูดว่ารักษาสิวหายขาด'],
];
function ownInfo(p) {
  const i = p && p.info;
  if (!i) return null;
  const s = (v) => String(v || '').trim();
  const lines = (v) => String(v || '').split(/\n+/).map((x) => x.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean);
  const pairs = (v, sep) => lines(v).map((l) => { const m = l.match(sep); return m ? [l.slice(0, m.index).trim(), l.slice(m.index + m[0].length).trim()] : [l, '']; });
  const o = {
    tagline: s(i.tagline), points: lines(i.points),
    specs: pairs(i.specs, /\s*[:：|]\s*/).map(([k, v]) => (v ? [k, v] : ['คุณสมบัติ', k])),
    quality: s(i.quality), cert: s(i.cert), guarantee: s(i.guarantee), shipping: s(i.shipping),
    promo: s(i.promo), proof: s(i.proof), demo: s(i.demo),
    faq: pairs(i.faq, /\s*(\||→|=>|=)\s*/).filter(([q]) => q), avoid: lines(i.avoid), own: true,
  };
  return Object.values(o).some((v) => (Array.isArray(v) ? v.length : v && v !== true)) ? o : null;
}
const infoFilled = (p) => INFO_FIELDS.filter(([k]) => String(p.info?.[k] || '').trim()).length;
// Product facts as one line, for the AI audience and the AI report.
function factsOf(p) {
  const i = infoOf(p);
  if (!i) return '';
  return [i.tagline, ...i.points, ...i.specs.map(([k, v]) => `${k}: ${v}`),
    i.quality && `คุณภาพ: ${i.quality}`, i.cert && `ใบรับรอง: ${i.cert}`, i.guarantee && `รับประกัน: ${i.guarantee}`,
    i.shipping && `จัดส่ง: ${i.shipping}`, i.promo && `โปร: ${i.promo}`, i.proof && `ยอดขาย/รีวิว: ${i.proof}`,
    ...i.faq.map(([q, a]) => (a ? `ถาม ${q} ตอบ ${a}` : '')), ...i.avoid.map((x) => `ห้าม: ${x}`)].filter(Boolean).join(' | ');
}
// catalog photos are used only once they exist (listed in products/credits.json)
const imgOf = (p) => (p && (p.img || (p.sid && PHOTO_CREDITS[p.sid] ? p.image : ''))) || '';

const CONFIG = {
  rehearsalMinutes: LENGTHS,             // free choice: 2 / 5 / 10 / 15 / 30 / 45 / 60 (see game.js)
  demoMinutes: 2,
  liveMaxMinutes: 60,
  maxProducts: 10,
  maxExtraImgs: 3,
  canvasW: 720,
  canvasH: 1280,
  videoBitsPerSecond: 2_500_000,
  aiEverySec: 15,
  sttSegmentSec: 8,                   // server speech-to-text clip length
  strikeLimit: 3,                     // prohibited-word strikes before the live is cut
  mediapipeVersion: '0.10.14',
  faceModel: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
};

// Score weights (points out of 100), based on the live-selling structure top hosts follow:
// hook -> product -> trust -> offer/urgency -> close, with engagement and delivery throughout.
const CRITERIA = [
  { key: 'hook', name: 'เปิดไลฟ์และดึงคนให้อยู่', weight: 15 },
  { key: 'pitch', name: 'นำเสนอสินค้าชัดและเจาะจง', weight: 20 },
  { key: 'trust', name: 'สร้างความน่าเชื่อถือ', weight: 10 },
  { key: 'offer', name: 'ราคา ข้อเสนอ และความเร่งด่วน', weight: 15 },
  { key: 'close', name: 'ปิดการขาย / ชวนกดตะกร้า', weight: 15 },
  { key: 'engage', name: 'คุยและตอบคอมเมนต์ผู้ชม', weight: 15 },
  { key: 'delivery', name: 'พลังเสียง ความต่อเนื่อง บุคลิกหน้ากล้อง', weight: 10 },
];
const CHECKS = [
  ['greet', 'ทักทาย'], ['benefit', 'จุดเด่น'], ['demo', 'โชว์สินค้า'], ['proof', 'รีวิว/ความน่าเชื่อ'],
  ['price', 'บอกราคา'], ['urgency', 'เร่งให้ซื้อ'], ['cta', 'ชวนกดตะกร้า'], ['engage', 'คุยกับผู้ชม'],
];
const REPEATABLE = new Set(['price', 'cta', 'engage', 'urgency']);

/* ---------------- helpers ---------------- */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const pct = (v) => `${Math.round(v * 100)}%`;
const fmtTime = (s) => {
  s = Math.max(0, Math.floor(s));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const fmtCount = (n) => (n >= 10000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : Math.round(n).toLocaleString('en-US'));
const fmtK = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : String(Math.round(n)));
const fmtTh = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'ล้าน' : n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'พัน' : String(Math.round(n)));
const money = (n) => Math.round(n).toLocaleString('en-US');
const num = (v) => { const n = Number(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : 0; };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const initialOf = (name) => Array.from(String(name).replace(/^[เแโใไ]/, ''))[0] || '•';
function weighted(weights) {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  if (!entries.length) return null;
  let r = Math.random() * entries.reduce((s, [, w]) => s + w, 0);
  for (const [k, w] of entries) { if ((r -= w) <= 0) return k; }
  return entries[entries.length - 1][0];
}
function poisson(lambda) {
  if (lambda <= 0) return 0;
  if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * (Math.random() * 2 - 1)));
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= Math.random(); } while (p > L);
  return k - 1;
}
const wordsRegex = (words) => new RegExp([...words].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
const countMatches = (text, re) => (text.match(re) || []).length;
const FILLER_RE = wordsRegex(FILLERS);
const MOVE_RE = Object.fromEntries(Object.entries(MOVES).map(([k, w]) => [k, wordsRegex(w)]));
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

/* ---------------- settings ---------------- */
const DEFAULTS = {
  mode: 'rehearsal', minutes: 5, skin: 'tiktok', difficulty: 'normal', category: 'skincare',
  host: '', products: null, script: '', prompter: true, record: true, strict: true, sfx: true,
};
let settings = { ...DEFAULTS, ...store.get('pl.settings', {}) };
// Lengths and audience difficulty are free to choose; challenges come with longer sessions.
const minLabel = (m) => (m === 60 ? '1 ชั่วโมง' : `${m} นาที`);
const hasFeature = (f) => settings.mode === 'rehearsal' && challengesFor(settings.minutes, settings.difficulty).includes(f);
if (!LENGTHS.includes(settings.minutes)) settings.minutes = LENGTHS.reduce((a, b) => (Math.abs(b - settings.minutes) < Math.abs(a - settings.minutes) ? b : a), 5);
if (!['easy', 'normal', 'hard', 'extreme', 'chatty'].includes(settings.difficulty)) settings.difficulty = 'normal';
// Status title from the latest rehearsal score.
const lastRehearsal = () => store.get('pl.history', []).filter((h) => h.mode === 'rehearsal' && Number.isFinite(h.overall)).pop() || null;
if (!['tiktok', 'shopee'].includes(settings.skin)) settings.skin = 'tiktok';
if (!CATEGORIES.some((c) => c.id === settings.category)) settings.category = 'skincare';
if (!Array.isArray(settings.products) || !settings.products.length) {
  // carry over a single product saved by the earlier version
  settings.products = settings.product
    ? [{ name: settings.product, price: num(settings.price), orig: num(settings.orig), img: settings.productImg || '' }]
    : sampleProducts(settings.category);
}
delete settings.product; delete settings.price; delete settings.orig; delete settings.productImg;
const category = () => CATEGORIES.find((c) => c.id === settings.category) || CATEGORIES[0];
// Sample products shipped by earlier versions count as samples too, so they never linger in another category.
const LEGACY_SAMPLES = ['เซรั่มวิตามินซี เข้มข้น 30ml'];
const isSampleOf = (p, catId) => (p.sid ? !p.sid.startsWith(`${catId}-`) : !p.img && (LEGACY_SAMPLES.includes(p.name) || CATEGORIES.some((c) => c.products.some((x) => x.name === p.name))));
function normalizeBasket() {
  const own = settings.products.filter((p) => p.name.trim() && !isSampleOf(p, settings.category));
  const removed = settings.products.length - own.length;
  settings.products = own.length ? own : sampleProducts(settings.category);
  return removed;
}
if ((settings.v || 0) < 3) {
  // the first version saved its vitamin-C sample script as the user's notes; drop it
  if (typeof settings.script === 'string' && settings.script.includes('เซรั่มวิตามินซี') && settings.script.includes('ใครเพิ่งเข้ามาพิมพ์')) settings.script = '';
  settings.v = 3;
}
normalizeBasket();
// Default shop names follow the category; a name the user typed is kept.
const DEFAULT_SHOPS = [...CATEGORIES.map((c) => c.shop), 'ร้านผิวใสบายใจ', 'ร้านของฉัน', ''];
// A shop name the user set (after signing in, or in setup) always wins; otherwise follow the category.
if (store.get('pl.shop', '')) settings.host = store.get('pl.shop', '');
else if (DEFAULT_SHOPS.includes((settings.host || '').trim())) settings.host = category().shop;
function fromCatalog(x) { return { sid: x.sid, name: x.name, price: x.price, orig: x.orig, img: '', image: x.image }; }
function sampleProducts(catId) {
  // the first 3 of the category's 10 sample products; the rest can be picked in step 2
  return (CATALOG[catId] || CATALOG.skincare).slice(0, 3).map(fromCatalog);
}
function saveSettings() {
  if (!store.set('pl.settings', settings)) toastHome('เก็บรูปไม่พอที่ในเบราว์เซอร์ ลองลดจำนวนรูปสินค้า');
}

/* ---------------- home / setup ---------------- */
let activeItem = 0;
let aiAvailable = false;
let sttAvailable = false;
let aiReason = '';

function toastHome(text) {
  const t = el('div', 'toast-home', text);
  document.body.append(t);
  setTimeout(() => t.remove(), 3200);
}

function renderHome() {
  $$('.js-livemax').forEach((e) => (e.textContent = CONFIG.liveMaxMinutes));
  renderDurations();
  $$('[data-mode]').forEach((b) => {
    const on = b.dataset.mode === settings.mode;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-checked', String(on));
  });
  const rehearsal = settings.mode === 'rehearsal';
  $('#durationRow').hidden = !rehearsal;
  $('#diffRow').hidden = !rehearsal;
  $('#liveNote').hidden = rehearsal;
  $('#startBtn').textContent = rehearsal ? 'เปิดกล้องและเตรียมซ้อม' : 'เปิดกล้องและเตรียมไลฟ์';
  $('#strictRow').hidden = settings.skin !== 'tiktok';
  $$('.chips[data-key]').forEach((group) => {
    group.querySelectorAll('.chip').forEach((c) => {
      const on = String(settings[group.dataset.key]) === c.dataset.value;
      c.classList.toggle('is-on', on);
      c.setAttribute('aria-pressed', String(on));
    });
  });
  $$('#catGrid .cat').forEach((c) => {
    const on = c.dataset.cat === settings.category;
    c.classList.toggle('is-on', on);
    c.setAttribute('aria-checked', String(on));
  });
  renderHistory();
}

let randomPicking = false;
function initHome() {
  const dur = $('#durChips');
  renderDurations();
  const grid = $('#catGrid');
  CATEGORIES.forEach((c) => {
    const b = el('button', 'cat');
    b.type = 'button';
    b.dataset.cat = c.id;
    b.setAttribute('role', 'radio');
    b.append(el('span', null, c.emoji), document.createTextNode(c.name));
    grid.append(b);
  });
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('.cat');
    if (!b) return;
    const changed = settings.category !== b.dataset.cat;
    settings.category = b.dataset.cat;
    if (changed) {
      if (!store.get('pl.shop', '') && DEFAULT_SHOPS.includes(settings.host.trim())) { settings.host = category().shop; $('#host').value = settings.host; }
      // sample products from other categories are swapped out; the user's own products stay
      const removed = normalizeBasket();
      if (!settings.products.some((p) => p.sid)) settings.products = [...sampleProducts(settings.category), ...settings.products].slice(0, CONFIG.maxProducts);
      activeItem = 0;
      renderBasket();
      if (removed && !randomPicking) toastHome(`เปลี่ยนสินค้าตัวอย่างเป็นหมวด${category().name}แล้ว`);
    }
    saveSettings(); renderHome();
  });
  // 🎲 pick a random category and one of its sample products (a quick shuffle over the tiles, then land)
  $('#randomPick').addEventListener('click', () => {
    const btn = $('#randomPick');
    if (btn.disabled) return;
    btn.disabled = true;
    const tiles = $$('#catGrid .cat');
    const target = pick(CATEGORIES.filter((c) => c.id !== settings.category));
    let n = 0;
    const spin = setInterval(() => {
      tiles.forEach((t) => t.classList.remove('is-spin'));
      tiles[n % tiles.length].classList.add('is-spin');
      n++;
      if (n < 14) return;
      clearInterval(spin);
      tiles.forEach((t) => t.classList.remove('is-spin'));
      randomPicking = true;
      $(`#catGrid .cat[data-cat="${target.id}"]`).click(); // the normal category switch
      randomPicking = false;
      const x = pick(CATALOG[target.id] || []);
      settings.source = 'sample';
      settings.products = [fromCatalog(x), ...settings.products.filter((p) => !p.sid)];
      activeItem = 0;
      saveSettings(); renderBasket(); renderHome();
      btn.disabled = false;
      toastHome(`🎲 สุ่มได้: ${target.emoji} ${target.name} · ${x.name}`);
      $('#catalogPicker').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 70);
  });
  $$('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.mode === 'live' && account?.perms && !account.perms.prerecord) { toastHome('ไลฟ์จริง (อัดล่วงหน้า) ปิดอยู่ในตอนนี้'); return; }
    settings.mode = b.dataset.mode; saveSettings(); renderHome();
  }));
  $$('.chips[data-key]').forEach((group) => group.addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (!c) return;
    const key = group.dataset.key;
    if (c.dataset.locked) { toastHome(`ระดับของคุณซ้อมได้สูงสุด ${minLabel(account?.perms?.max_minutes || 60)} ต่อครั้ง (แอดมินตั้งค่าได้)`); return; }
    settings[key] = key === 'minutes' ? Number(c.dataset.value) : c.dataset.value;
    saveSettings(); renderHome();
    if (key === 'minutes') checkCredits(settings.minutes);
  }));
  ['host', 'script'].forEach((id) => {
    const input = $('#' + id);
    input.value = settings[id] || '';
    input.addEventListener('input', () => { settings[id] = input.value; saveSettings(); });
  });
  $('#host').addEventListener('change', () => { if ($('#host').value.trim()) setShop($('#host').value, true); });
  ['prompter', 'record', 'strict'].forEach((id) => {
    const input = $('#' + id);
    input.checked = !!settings[id];
    input.addEventListener('change', () => { settings[id] = input.checked; saveSettings(); });
  });
  initBasket();
  $('#startBtn').addEventListener('click', () => {
    if (!products().length) {
      toastHome(settings.source === 'own' ? 'ใส่ชื่อสินค้าของคุณอย่างน้อย 1 ชิ้นก่อนเริ่ม' : 'เลือกสินค้าตัวอย่างอย่างน้อย 1 ชิ้นก่อนเริ่ม');
      $('#basket')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    openBrief();
  });
  $('#briefGo').addEventListener('click', openStudio);
  $('#techShuffle').addEventListener('click', () => { briefTechs = pickTechs(); renderBriefTechs(); });
  $('#briefBack').addEventListener('click', () => { showScreen('home'); renderHome(); });
  checkAi();
  renderHome();
}

async function checkAi() {
  const box = $('#aiStatus');
  try {
    const r = await fetch('/api/status', { cache: 'no-store' });
    const j = r.ok ? await r.json() : { ai: false };
    aiAvailable = !!j.ai;
    aiReason = j.reason || '';
    if (j.live_interval_sec) CONFIG.aiEverySec = j.live_interval_sec;
    sttAvailable = !!j.stt;
  } catch { aiAvailable = false; }
  box.classList.toggle('on', aiAvailable);
  box.textContent = aiAvailable
    ? '✅ AI ผู้ชมและโค้ชพร้อม: คอมเมนต์จะตอบสนองต่อสิ่งที่คุณพูด และได้รายงานจาก AI'
    : aiReason === 'budget' ? '⏸️ AI พักชั่วคราว (ใช้งบประจำวันครบแล้ว) ใช้โหมดออฟไลน์ไปก่อน'
      : '⚪ AI ปิดอยู่: ใช้โหมดออฟไลน์ คอมเมนต์และคะแนนมาจากระบบในเครื่อง';
}

/* ---------- basket editor ---------- */
function initBasket() {
  renderBasket();
  $('#addProduct').addEventListener('click', () => {
    if (settings.products.filter((p) => !p.sid).length >= CONFIG.maxProducts) { toastHome(`ใส่ได้สูงสุด ${CONFIG.maxProducts} ชิ้น`); return; }
    settings.products.push({ name: '', price: 0, orig: 0, img: '', imgs: [], info: {} });
    activeItem = settings.products.length - 1;
    openInfo.add(settings.products[activeItem]);
    saveSettings(); renderBasket();
    $(`.pitem[data-i="${activeItem}"] .pname`)?.focus();
  });
  $('#sampleProducts').addEventListener('click', () => {
    settings.products = [...sampleProducts(settings.category), ...settings.products.filter((p) => !p.sid)].slice(0, CONFIG.maxProducts + 3);
    activeItem = 0;
    saveSettings(); renderBasket();
  });
  $$('.src-tab').forEach((b) => b.addEventListener('click', () => {
    settings.source = b.dataset.src;
    if (settings.source === 'sample' && !settings.products.some((p) => p.sid)) settings.products = [...sampleProducts(settings.category), ...settings.products];
    saveSettings();
    renderBasket();
    if (settings.source === 'own') $('.pitem.own .pname')?.focus();
  }));
  $('#imgFile').addEventListener('change', (e) => { loadImageFile(e.target.files?.[0], activeItem); e.target.value = ''; });
  $('#imgCam').addEventListener('change', (e) => { loadImageFile(e.target.files?.[0], activeItem); e.target.value = ''; });
  $('#imgMore').addEventListener('change', (e) => { [...(e.target.files || [])].slice(0, CONFIG.maxExtraImgs + 1).forEach((f) => loadImageFile(f, activeItem, true)); e.target.value = ''; });
  // paste an image anywhere on the setup screen -> goes to the active product
  document.addEventListener('paste', (e) => {
    if ($('#home').hidden) return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (!item) return;
    e.preventDefault();
    loadImageFile(item.getAsFile(), activeItem);
  });
}

function renderCatalogPicker() {
  const box = $('#catalogPicker');
  const inBasket = new Set(settings.products.map((p) => p.sid).filter(Boolean));
  box.replaceChildren(...(CATALOG[settings.category] || []).map((x) => {
    const b = el('button', `cprod${inBasket.has(x.sid) ? ' is-on' : ''}`);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(inBasket.has(x.sid)));
    let pic;
    if (PHOTO_CREDITS[x.sid]) { pic = el('img'); pic.src = x.image; pic.alt = ''; pic.loading = 'lazy'; }
    else pic = el('span', 'cp-emoji', category().emoji);
    b.append(pic, el('b', null, x.name), el('span', 'cp-price', `฿${money(x.price)}`));
    b.addEventListener('click', () => {
      const i = settings.products.findIndex((p) => p.sid === x.sid);
      if (i >= 0) { if (settings.products.filter((p) => p.sid).length <= 1) { toastHome('ต้องมีสินค้าอย่างน้อย 1 ชิ้น'); return; } settings.products.splice(i, 1); }
      else {
        if (settings.products.filter((p) => p.sid).length >= CONFIG.maxProducts) { toastHome(`ใส่ได้สูงสุด ${CONFIG.maxProducts} ชิ้น`); return; }
        settings.products.push(fromCatalog(x));
      }
      activeItem = 0;
      saveSettings(); renderBasket();
    });
    return b;
  }));
}

function renderBasket() {
  if (!['own', 'sample'].includes(settings.source)) settings.source = settings.products.some((p) => !p.sid && p.name.trim()) ? 'own' : 'sample';
  const own = settings.source === 'own';
  if (own && !settings.products.some((p) => !p.sid)) {
    settings.products.push({ name: '', price: 0, orig: 0, img: '', imgs: [], info: {} });
    openInfo.add(settings.products[settings.products.length - 1]);
    saveSettings();
  }
  $$('.src-tab').forEach((b) => { b.classList.toggle('is-on', b.dataset.src === settings.source); b.setAttribute('aria-checked', String(b.dataset.src === settings.source)); });
  $('#srcSample').hidden = own;
  $('#srcOwnNote').hidden = !own;
  $('#addProduct').hidden = !own;
  $('#sampleProducts').hidden = own;
  renderCatalogPicker();
  const box = $('#basket');
  box.replaceChildren();
  const inMode = settings.products.filter(inSource);
  settings.products.forEach((p, i) => {
    if (!inSource(p)) return;
    const row = el('div', 'pitem' + (p.sid ? '' : ' own') + (i === activeItem ? ' is-active' : ''));
    row.dataset.i = String(i);
    const img = el('button', 'pimg');
    img.type = 'button';
    img.title = 'เลือกรูปสินค้า';
    img.style.backgroundImage = imgOf(p) ? `url("${imgOf(p)}")` : '';
    if (!imgOf(p)) { img.append(el('span', 'pimg-add', p.sid ? '🛍️' : '📷')); if (!p.sid) img.append(el('small', 'pimg-hint', 'เพิ่มรูป')); }
    img.append(el('span', 'pno', String(inMode.indexOf(p) + 1)));
    const fields = el('div', 'pfields');
    const name = el('input', 'pname');
    name.placeholder = 'ชื่อสินค้า';
    name.maxLength = 80;
    name.value = p.name;
    name.setAttribute('aria-label', `ชื่อสินค้าชิ้นที่ ${i + 1}`);
    const prices = el('div', 'prices');
    const mk = (cls, label, val) => {
      const l = el('label', null, label);
      const inp = el('input', cls);
      inp.inputMode = 'decimal';
      inp.maxLength = 9;
      inp.value = val ? String(val) : '';
      l.append(inp);
      prices.append(l);
      return inp;
    };
    const price = mk('pprice', 'ราคาไลฟ์ (฿)', p.price);
    const orig = mk('porig', 'ราคาปกติ (฿)', p.orig);
    const disc = mk('pdisc', 'ส่วนลด (%)', p.orig > p.price && p.price ? Math.round((1 - p.price / p.orig) * 100) : '');
    const acts = el('div', 'pimg-actions');
    [['file', 'เลือกรูป'], ['cam', 'ถ่ายรูป'], ['paste', 'วางรูป'], ['clear', 'ลบรูป']].forEach(([act, label]) => {
      if (act === 'clear' && !p.img) return;
      const b = el('button', null, label);
      b.type = 'button';
      b.dataset.act = act;
      acts.append(b);
    });
    fields.append(name, prices, acts);
    const del = el('button', 'pdel', '✕');
    del.type = 'button';
    del.setAttribute('aria-label', `ลบสินค้าชิ้นที่ ${i + 1}`);
    del.hidden = inMode.length <= 1;
    row.append(img, fields, del);
    if (!p.sid) row.append(detailsEditor(p, i));
    box.append(row);

    const activate = () => { if (activeItem !== i) { activeItem = i; $$('.pitem').forEach((r) => r.classList.toggle('is-active', r.dataset.i === String(i))); } };
    row.addEventListener('focusin', activate);
    row.addEventListener('pointerdown', activate);
    name.addEventListener('input', () => { p.name = name.value; saveSettings(); });
    price.addEventListener('input', () => {
      p.price = num(price.value);
      disc.value = p.orig > p.price && p.price ? String(Math.round((1 - p.price / p.orig) * 100)) : '';
      saveSettings();
    });
    orig.addEventListener('input', () => {
      p.orig = num(orig.value);
      disc.value = p.orig > p.price && p.price ? String(Math.round((1 - p.price / p.orig) * 100)) : '';
      saveSettings();
    });
    disc.addEventListener('input', () => {
      const d = clamp(num(disc.value), 0, 95) / 100;
      if (!d) return;
      if (p.orig > 0) { p.price = Math.round(p.orig * (1 - d)); price.value = String(p.price); }
      else if (p.price > 0) { p.orig = Math.round(p.price / (1 - d)); orig.value = String(p.orig); }
      saveSettings();
    });
    img.addEventListener('click', () => { activate(); $('#imgFile').click(); });
    acts.addEventListener('click', async (e) => {
      const act = e.target.closest('button')?.dataset.act;
      activate();
      if (act === 'file') $('#imgFile').click();
      if (act === 'cam') $('#imgCam').click();
      if (act === 'clear') { p.img = ''; saveSettings(); renderBasket(); }
      if (act === 'paste') pasteFromClipboard(i);
    });
    del.addEventListener('click', () => {
      settings.products.splice(i, 1);
      activeItem = Math.min(activeItem, settings.products.length - 1);
      saveSettings(); renderBasket();
    });
  });
  $('#addProduct').disabled = settings.products.filter((p) => !p.sid).length >= CONFIG.maxProducts;
}

// Everything the host wants to say about their own product: features, specs, quality, guarantee...
const openInfo = new WeakSet();
function detailsEditor(p, i) {
  if (!p.info) p.info = {};
  if (!p.imgs) p.imgs = [];
  const d = el('details', 'pdetails');
  d.open = openInfo.has(p) || (settings.source === 'own' && settings.products.filter((x) => !x.sid).length === 1 && infoFilled(p) < 3);
  d.addEventListener('toggle', () => { if (d.open) openInfo.add(p); else openInfo.delete(p); });
  const sum = el('summary');
  const count = () => `📝 รายละเอียดสินค้า · กรอกแล้ว ${infoFilled(p)}/${INFO_FIELDS.length}`;
  sum.textContent = count();
  d.append(sum, el('p', 'note', 'ใส่ข้อมูลจริงของสินค้า โค้ชจะขึ้นเป็นโน้ตบนเทเลพรอมเตอร์ ผู้ชม AI และผู้ซื้อหินจะถามจากข้อมูลนี้ และสรุปผลจะบอกว่าคุณพูดถึงจุดเด่นครบไหม'));
  // extra photos
  const pics = el('div', 'pd-pics');
  const lbl = el('span', 'lbl', `รูปเพิ่มเติม (สูงสุด ${CONFIG.maxExtraImgs} รูป)`);
  const strip = el('div', 'pd-strip');
  p.imgs.forEach((src, k) => {
    const t = el('span', 'pd-thumb');
    t.style.backgroundImage = `url("${src}")`;
    const x = el('button', null, '✕');
    x.type = 'button';
    x.setAttribute('aria-label', `ลบรูปที่ ${k + 2}`);
    x.addEventListener('click', () => { p.imgs.splice(k, 1); saveSettings(); renderBasket(); });
    t.append(x);
    strip.append(t);
  });
  if (p.imgs.length < CONFIG.maxExtraImgs) {
    const add = el('button', 'pd-add', '+ เพิ่มรูป');
    add.type = 'button';
    add.addEventListener('click', () => { activeItem = i; $('#imgMore').click(); });
    strip.append(add);
  }
  pics.append(lbl, strip);
  d.append(pics);
  INFO_FIELDS.forEach(([k, label, kind, ph]) => {
    const f = el('label', 'field');
    f.append(el('span', null, label));
    const inp = kind === 'area' ? el('textarea') : el('input');
    if (kind === 'area') inp.rows = k === 'points' || k === 'faq' ? 4 : 3;
    inp.placeholder = ph;
    inp.maxLength = kind === 'area' ? 1200 : 200;
    inp.value = p.info[k] || '';
    inp.addEventListener('input', () => { p.info[k] = inp.value; sum.textContent = count(); saveSettings(); });
    f.append(inp);
    d.append(f);
  });
  return d;
}

async function pasteFromClipboard(i) {
  try {
    const items = await navigator.clipboard.read();
    for (const it of items) {
      const type = it.types.find((t) => t.startsWith('image/'));
      if (type) { loadImageFile(await it.getType(type), i); return; }
    }
    toastHome('ไม่มีรูปในคลิปบอร์ด ก๊อปรูปหรือแคปหน้าจอก่อน แล้วกดวางอีกครั้ง');
  } catch {
    toastHome('เบราว์เซอร์ไม่ให้อ่านคลิปบอร์ด กด Ctrl+V (มือถือ: กดค้างแล้ววาง) แทนได้เลย');
  }
}

function loadImageFile(file, i, extra = false) {
  if (!file || !settings.products[i]) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const size = 320;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const sc = Math.max(size / img.width, size / img.height);
    const w = img.width * sc, h = img.height * sc;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    const data = cv.toDataURL('image/jpeg', 0.8);
    const prod = settings.products[i];
    if (extra && prod.img) { prod.imgs = [...(prod.imgs || []), data].slice(0, CONFIG.maxExtraImgs); openInfo.add(prod); }
    else prod.img = data;
    URL.revokeObjectURL(url);
    saveSettings(); renderBasket();
    toastHome(`ใส่รูปให้สินค้าชิ้นที่ ${i + 1} แล้ว`);
  };
  img.onerror = () => { URL.revokeObjectURL(url); toastHome('เปิดรูปนี้ไม่ได้ ลองรูปอื่น'); };
  img.src = url;
}

function renderDurations() {
  const dur = $('#durChips');
  const maxMin = account?.perms && !account.perms.unlimited ? account.perms.max_minutes : 60;
  dur.replaceChildren(...LENGTHS.map((m) => {
    const label = m === CONFIG.demoMinutes ? `ทดลอง ${m} นาที` : minLabel(m);
    const locked = m > maxMin;
    const short = !locked && creditShort(m) > 0;
    const b = el('button', `chip${locked ? ' locked' : ''}${short ? ' short' : ''}`, locked ? `🔒 ${label}` : label);
    if (short) b.title = `ต้องใช้ ${m} เครดิต`;
    b.type = 'button';
    b.dataset.value = String(m);
    if (locked) b.dataset.locked = '1';
    return b;
  }));
  const ch = CHALLENGES.filter((c) => challengesFor(settings.minutes, settings.difficulty).includes(c.id)).map((c) => c.label);
  const note = $('#lengthNote');
  if (note) note.textContent = `${minLabel(settings.minutes)}: ${missionCount(settings.minutes)} ภารกิจ${ch.length ? ` · ชาเลนจ์: ${ch.join(' · ')}` : ''} — ยิ่งนานยิ่งมีภารกิจและชาเลนจ์มากขึ้น`;
  renderStatusCard();
}

function renderStatusCard() {
  const box = $('#stageCard');
  if (!box) return;
  const last = lastRehearsal();
  const head = el('div', 'stg-head');
  if (!last) {
    head.append(el('span', 'stg-ico', '🎬'), el('b', null, 'ยังไม่มีสถานะ'));
    box.replaceChildren(head, el('p', 'stg-goal', 'ซ้อมครั้งแรกเพื่อรับสถานะนักไลฟ์ของคุณ'), el('p', 'note', 'สถานะคิดจากคะแนนรวมของการซ้อมครั้งล่าสุด'));
    return;
  }
  const st = statusOf(last.overall);
  const nx = nextStatus(last.overall);
  head.append(el('span', 'stg-ico', st.ico), el('b', null, st.name));
  box.replaceChildren(head,
    el('p', 'stg-goal', `คะแนนครั้งล่าสุด ${last.overall}/100`),
    statusLadder(st),
    el('p', 'note', nx ? `ได้ ${nx.min}+ ในการซ้อมครั้งต่อไป เพื่อเป็น “${nx.ico} ${nx.name}”` : 'สถานะสูงสุดแล้ว! รักษาฟอร์มให้ได้ 81+ ทุกครั้ง'));
}

// All four titles with their score ranges, the current one highlighted.
function statusLadder(cur) {
  const ul = el('ul', 'ladder');
  [...STATUSES].reverse().forEach((x, i, arr) => {
    const hi = i === arr.length - 1 ? 100 : arr[i + 1].min - 1;
    const li = el('li', x === cur ? 'on' : '');
    li.append(el('span', null, x.ico), el('b', null, x.name), el('small', null, `${Math.max(1, x.min)}–${hi}`));
    ul.append(li);
  });
  return ul;
}

function renderHistory() {
  const hist = store.get('pl.history', []);
  $('#historyCard').hidden = hist.length === 0;
  if (!hist.length) return;
  const list = $('#historyList');
  list.replaceChildren();
  hist.slice(-5).reverse().forEach((h) => {
    const li = el('li');
    const d = new Date(h.ts);
    li.append(el('span', null, `${d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })} · ${h.mode === 'live' ? 'ไลฟ์จริง' : 'ซ้อม'} ${fmtTime(h.dur)}`), el('b', null, String(h.overall)));
    list.append(li);
  });
  const pts = hist.slice(-12);
  if (pts.length < 2) { $('#historySpark').replaceChildren(); return; }
  const W = 300, H = 56, pad = 6;
  const xy = pts.map((h, i) => [pad + (i / (pts.length - 1)) * (W - 2 * pad), H - pad - (h.overall / 100) * (H - 2 * pad)]);
  const last = xy[xy.length - 1];
  $('#historySpark').innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="แนวโน้มคะแนน"><polyline points="${xy.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')}"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.5"/></svg>`;
}

/* ---------------- briefing before the live ---------------- */
let nextMissions = null;
const DIFF_LABEL = { easy: 'ง่าย', normal: 'ปกติ', hard: 'ยาก', extreme: 'นรก', chatty: 'คนไทย (ชวนคุยนอกเรื่อง)' };
// Time slots so every product in the basket gets its turn: an opening, one slot per product
// (repeating when there is time left), and a closing. Short sessions get shorter slots.
const STEP_SECS = [60, 55, 50, 60, 40, 35];
function salesSchedule(totalSec, n) {
  const open = totalSec <= 300 ? 20 : 25, close = totalSec <= 300 ? 30 : 60;
  const end = totalSec - close;
  const slot = clamp((end - open) / Math.max(1, n), 30, 300);
  const slots = [];
  for (let s = open, i = 0; s < end - 10; s += slot, i++) slots.push({ start: s, end: Math.min(end, s + slot), idx: i % Math.max(1, n) });
  if (!slots.length) slots.push({ start: open, end, idx: 0 });
  return { open, close, slot, slots, fits: new Set(slots.map((x) => x.idx)).size };
}
const cycleSec = (totalSec) => salesSchedule(totalSec, products().length).slot;
const durLabel = (s) => (s >= 60 ? `${Math.round(s / 6) / 10} นาที`.replace('.0 ', ' ') : `${Math.round(s)} วิ`);
function planRows() {
  const list = products();
  const total = (rehearsal() ? settings.minutes : 15) * 60;
  const sch = salesSchedule(total, list.length);
  const cyc = sch.slot;
  const k = cyc / 300;
  const rows = [[`0:00–${fmtTime(sch.open)}`, 'เปิดไลฟ์: ประโยคดึงคน + ทักทายคนที่เข้ามา']];
  const steps = ['เล่าปัญหาลูกค้า แล้วบอกจุดเด่นที่แก้ปัญหานั้น', 'โชว์สินค้าให้เห็นจริง (สาธิต ซูมใกล้)', 'สร้างความเชื่อ: ยอดขาย รีวิว ประสบการณ์',
    'บอกราคา: ราคาปกติ → ของแถม → ราคาไลฟ์', 'เร่ง + ชวนกดตะกร้า บอกเบอร์สินค้า', 'ตอบคอมเมนต์ที่ค้าง แล้วไปสินค้าถัดไป'];
  rows.push([`ทุก ${durLabel(cyc)}`, `วนรอบขายสินค้าทีละชิ้น: ${steps.map((x, i) => `${x} (${durLabel(STEP_SECS[i] * k)})`).join(' → ')}`]);
  sch.slots.slice(0, 8).forEach((x) => {
    const p = list[x.idx];
    rows.push([`${fmtTime(x.start)}–${fmtTime(x.end)}`, `คิวขายชิ้นที่ ${x.idx + 1}: “${p.name}” ฿${money(num(p.price))}${list.length > 1 ? ' (กด ‹ › เปลี่ยนตะกร้าให้ตรงคิว)' : ''}`]);
  });
  if (sch.slots.length > 8) rows.push(['ต่อจากนั้น', 'วนขายสินค้าตามคิวแบบเดิมจนเกือบหมดเวลา']);
  if (sch.fits < list.length) rows.push(['⚠️', `เวลา ${minLabel(total / 60)} ขายได้ประมาณ ${sch.fits} จาก ${list.length} ชิ้น เพิ่มเวลาไลฟ์ถ้าอยากขายครบทุกชิ้น`]);
  rows.push([`${fmtTime(total - sch.close)}–${fmtTime(total)}`, 'ช่วงท้าย: สรุปโปรทั้งหมด นับถอยหลัง ปิดการขาย ขอบคุณผู้ชม']);
  return rows;
}

function productBrief(p, i) {
  const info = infoOf(p);
  const card = el('article', 'pbrief');
  const pic = imgOf(p);
  if (pic) {
    const side = el('div', 'pb-pics');
    allImgs(p).forEach((src, k) => { const im = el('img', k ? 'pb-more' : ''); im.src = src; im.alt = k ? '' : p.name; im.onerror = () => im.remove(); side.append(im); });
    card.append(side);
  } else card.append(el('div', 'p-img', category().emoji));
  const body = el('div', 'pb-body');
  body.append(el('h3', null, `${i + 1}. ${p.name}`));
  const pr = el('div', 'pb-price', `฿${money(num(p.price))}`);
  if (num(p.orig) > num(p.price)) { pr.append(el('s', null, `฿${money(num(p.orig))}`)); pr.append(document.createTextNode(` -${Math.round((1 - num(p.price) / num(p.orig)) * 100)}%`)); }
  body.append(pr);
  if (!info) { body.append(el('p', 'note', 'สินค้าของคุณเอง: กด “📝 รายละเอียดสินค้า” ในหน้าตั้งค่า ใส่จุดเด่น คุณสมบัติ การรับประกัน แล้วโค้ชและผู้ชม AI จะถามตรงกับสินค้าจริง')); card.append(body); return card; }
  if (info.tagline) body.append(el('p', 'pb-tag', `“${info.tagline}”`));
  if (info.points.length) {
    const ul = el('ul');
    info.points.forEach((x) => ul.append(el('li', null, x)));
    body.append(ul);
  }
  const dl = el('dl');
  const add = (k, v) => { if (v) dl.append(el('dt', null, k), el('dd', null, v)); };
  info.specs.forEach(([k, v]) => add(k, v));
  add('คุณภาพ', info.quality); add('รับประกัน', info.guarantee); add('จัดส่ง', info.shipping);
  add('โปรวันนี้', info.promo); add('ความน่าเชื่อ', info.proof); add('ใบรับรอง', info.cert); add('วิธีโชว์', info.demo);
  body.append(dl);
  if (info.faq.length) {
    const faq = el('div', 'pb-faq');
    faq.append(el('b', null, 'ลูกค้ามักถาม'));
    info.faq.forEach(([q, ans]) => faq.append(el('div', null, `• ${q} → ${ans || 'เตรียมคำตอบไว้ด้วย'}`)));
    body.append(faq);
  }
  info.avoid.forEach((x) => body.append(el('div', 'pb-avoid', `⚠️ ${x}`)));
  const cr = PHOTO_CREDITS[info.sid];
  if (cr) body.append(el('div', 'pb-credit', `ภาพ: ${cr}`));
  card.append(body);
  return card;
}

fetch('/products/credits.json').then((r) => (r.ok ? r.json() : {})).then((j) => {
  PHOTO_CREDITS = j || {};
  if (!$('#home').hidden) renderBasket();
}).catch(() => {});

// Example line for a technique, written from the user's own products and category.
function techniqueExample(key) {
  const list = products();
  const p = list[0] || { name: 'สินค้า', price: 0, orig: 0 };
  const info = infoOf(p);
  const cat = category();
  const price = money(num(p.price));
  const orig = num(p.orig) > num(p.price) ? money(num(p.orig)) : null;
  switch (key) {
    case 'hook': return info?.tagline ? `${info.tagline}! วันนี้${p.name}เหลือแค่ ${price} บาท เฉพาะในไลฟ์นี้` : `วันนี้${p.name}ราคาพิเศษแค่ ${price} บาท เฉพาะในไลฟ์นี้!`;
    case 'greet': return `สวัสดีคุณมิ้นท์ คุณบอส ยินดีต้อนรับเข้าไลฟ์ ${settings.host.trim() || cat.shop} ค่ะ`;
    case 'poll': return cat.poll;
    case 'demo': return info?.demo ? `ดูนะคะ ${info.demo}` : `ดูนะคะ ${cat.demo}`;
    case 'proof': return info?.proof ? `${p.name} ${info.proof}` : 'ลูกค้าที่ซื้อไปรีวิวว่า...';
    case 'anchor': {
      const promo = info?.promo ? ` ${info.promo.replace(/^วันนี้\s*/, '')}` : '';
      return orig ? `ปกติ ${orig} บาท${promo} วันนี้เหลือ ${price} บาท!` : `ราคานี้ ${price} บาท${promo} เฉพาะในไลฟ์`;
    }
    case 'urgency': return `ราคา ${price} บาทเหลือแค่ 20 ชิ้น หมดแล้วหมดเลย 3 2 1 กดได้เลย!`;
    case 'cta': return `กดตะกร้าด้านล่าง เลือกเบอร์ 1 ${p.name} นะคะ`;
    case 'answer': return info?.faq?.[0]?.[1] ? `คุณพลอยถามว่า “${info.faq[0][0]}” ตอบเลยค่ะ ${info.faq[0][1]}` : 'คุณพลอยถามว่าส่งฟรีไหม ส่งฟรีทั่วประเทศค่ะ';
    case 'honest': return info?.avoid?.[0] ? info.avoid[0] : 'พูดจากประสบการณ์จริง ไม่ระบุผลลัพธ์เกินจริง';
    default: return '';
  }
}

function openBrief() {
  showScreen('brief');
  nextMissions = rehearsal() ? newMissions() : null;
  $('#briefMeta').textContent = `${rehearsal() ? `ซ้อม ${settings.minutes} นาที` : `ไลฟ์จริง สูงสุด ${CONFIG.liveMaxMinutes} นาที`} · ${settings.skin === 'tiktok' ? 'TikTok' : 'Shopee'} · ${category().name}${rehearsal() ? ` · ${DIFF_LABEL[settings.difficulty]}` : ''}`;
  const ch = CHALLENGES.filter((c) => challengesFor(settings.minutes, settings.difficulty).includes(c.id)).map((c) => c.label);
  $('#briefStage').textContent = rehearsal()
    ? `รอบนี้ ${minLabel(settings.minutes)}: ${nextMissions.length} ภารกิจ${ch.length ? ` · ชาเลนจ์: ${ch.join(' · ')}` : ''}`
    : 'ไลฟ์จริง: ไม่มีคอมเมนต์จำลองและโค้ช จบแล้วได้คะแนนและวิดีโอ';
  $('#briefMissions').replaceChildren(...(nextMissions || []).map((x) => { const li = el('li'); li.append(el('span', null, x.ico), document.createTextNode(` ${x.text}`)); return li; }));
  $('#briefMissions').hidden = !rehearsal();
  $('#briefPlan').replaceChildren(...planRows().map(([time, text]) => { const li = el('li'); li.append(el('span', 'pl-time', time), document.createTextNode(text)); return li; }));
  $('#briefProducts').replaceChildren(...products().map(productBrief));
  briefTechs = pickTechs();
  renderBriefTechs();
}

// 5 techniques for this session, picked at random: 2 basics and 3 professional techniques.
let briefTechs = null;
function pickTechs() {
  const p = pinned() || products()[0];
  const vals = { name: shortName(p), price: money(num(p?.price)), orig: money(num(p?.orig) || num(p?.price)) };
  const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  const basics = shuffle(TECHNIQUES.filter(([key]) => settings.skin === 'tiktok' || key !== 'honest')).slice(0, 2)
    .map(([key, title, why]) => ({ key, title, why, line: techniqueExample(key) }));
  const pros = shuffle(PRO_TIPS.filter((x) => x.when !== 'closing' || settings.minutes >= 5)).slice(0, 3)
    .map((x) => ({ key: x.key, title: x.title, why: x.how, line: fillTip(x.line, vals), pro: true }));
  return shuffle([...basics, ...pros]);
}
function renderBriefTechs() {
  $('#briefTechs').replaceChildren(...briefTechs.map((x) => {
    const li = el('li');
    li.append(el('b', null, `${x.pro ? '⭐ ' : ''}${x.title}`), el('span', null, x.why), el('q', null, x.line));
    return li;
  }));
}

/* ---------------- screens ---------------- */
function showScreen(id) {
  ['signin', 'home', 'brief', 'studio', 'result', 'dash', 'review'].forEach((s) => ($('#' + s).hidden = s !== id));
  document.body.classList.toggle('in-studio', id === 'studio');
  window.scrollTo(0, 0);
}

/* ---------------- session state ---------------- */
let S = {};
const rehearsal = () => settings.mode === 'rehearsal';
const elapsed = () => (S.t0 == null ? 0 : (performance.now() - S.t0) / 1000);
const newBucket = () => ({ aN: 0, speakN: 0, eSum: 0, faceN: 0, seen: 0, facing: 0, smile: 0, chars: 0 });
const sensor = (k, state) => { const li = $(`#sensors li[data-k="${k}"]`); if (li) li.dataset.state = state; };
const bind = (key, val) => S.ui?.querySelectorAll(`[data-bind="${key}"]`).forEach((e) => (e.textContent = val));
const uiq = (sel) => S.ui.querySelector(sel);
// Products used in the live: the host's own products, or the sample products (step 2 choice).
const inSource = (p) => (settings.source === 'own' ? !p.sid : !!p.sid);
const products = () => settings.products.filter((p) => inSource(p) && p.name.trim());
const pinned = () => products()[S.pin] || products()[0];
const lastMove = (k) => { const a = S.moves?.[k]; return a && a.length ? a[a.length - 1] : -Infinity; };

async function openStudio() {
  S = { t0: null, finals: [], interim: '', srResults: 0, pin: 0 };
  showScreen('studio');
  const frame = $('#frame');
  frame.className = `frame skin-${settings.skin} mode-${settings.mode}`;
  document.querySelector('.side').classList.toggle('mode-live-side', !rehearsal());
  $$('.ui').forEach((u) => (u.hidden = u.dataset.skin !== settings.skin));
  S.ui = $(`.ui[data-skin="${settings.skin}"]`);
  const host = settings.host.trim() || 'ร้านของฉัน';
  S.ui.querySelectorAll('.js-host').forEach((e) => (e.textContent = host));
  S.ui.querySelectorAll('.js-host-av').forEach((e) => (e.textContent = initialOf(host)));
  S.ui.querySelectorAll('.js-bagcount').forEach((e) => (e.textContent = String(products().length)));
  S.likes = 300 + Math.floor(Math.random() * 1500);
  S.shares = Math.floor(Math.random() * 8);
  S.viewers = 0; S.viewed = 0; S.gifters = {}; S.recOn = false; S.purchases = 0; S.flash = null;
  renderPinned();
  bind('likesK', fmtK(S.likes)); bind('likesTh', fmtTh(S.likes)); bind('shares', String(S.shares));
  bind('viewers', '0'); bind('viewed', '0');
  S.ui.querySelectorAll('.js-comments, .js-gifts, .js-hearts, .js-gifters').forEach((e) => e.replaceChildren());
  S.ui.querySelectorAll('.js-toast').forEach((e) => (e.hidden = true));
  $('#pinCtl').hidden = products().length < 2;
  renderStatus(0);
  $('#liveTranscript').replaceChildren(el('span', 'muted', 'ยังไม่มีข้อความ'));
  ['cam', 'mic', 'face', 'speech', 'rec', 'ai'].forEach((k) => sensor(k, 'wait'));
  $('#violation').hidden = true;
  $('#suspended').hidden = true;
  if (!settings.record) sensor('rec', 'off');
  sensor('ai', aiAvailable && rehearsal() ? 'ok' : 'off');
  $('#aiLiveNote').textContent = rehearsal() ? (aiAvailable ? 'AI กำลังฟังและเขียนคอมเมนต์ตามที่คุณพูด' : 'โหมดออฟไลน์: คอมเมนต์จากระบบในเครื่อง') : '';
  setupCoachPanel();
  $('#ready').hidden = false;
  $('#goBtn').disabled = true;
  $('#goBtn').textContent = rehearsal() ? 'เริ่มซ้อม' : 'เริ่มไลฟ์ (เริ่มอัดทันที)';
  $('#readyMsg').textContent = 'กำลังเปิดกล้องและไมโครโฟน...';
  updateSide();
  try {
    await startCamera();
    sensor('cam', 'ok'); sensor('mic', 'ok');
    $('#readyMsg').textContent = 'จัดกล้องให้เห็นหน้าชัด ๆ แสงอยู่ด้านหน้า แล้วกดเริ่ม';
    $('#goBtn').disabled = false;
  } catch (err) {
    sensor('cam', 'off'); sensor('mic', 'off');
    $('#readyMsg').textContent = cameraErrorText(err);
    return;
  }
  loadFace();
  if (!SR) sensor('speech', 'off');
}

function renderPinned() {
  const list = products();
  const p = pinned();
  if (!p) return;
  const price = num(p.price), orig = num(p.orig);
  const flash = S.flash?.active && S.flash.type === 'flash' ? S.flash : null;
  const shown = flash ? flash.price : price;
  S.ui.querySelectorAll('.js-product').forEach((e) => (e.textContent = p.name));
  S.ui.querySelectorAll('.js-price, .js-price-int').forEach((e) => (e.textContent = money(shown)));
  const base = Math.max(orig, flash ? price : 0);
  S.ui.querySelectorAll('.js-orig').forEach((e) => (e.textContent = base > shown ? `฿${money(base)}.00` : ''));
  S.ui.querySelectorAll('.js-off').forEach((e) => (e.textContent = base > shown ? `-${Math.round((1 - shown / base) * 100)}%` : ''));
  S.ui.querySelectorAll('.js-pno').forEach((e) => (e.textContent = String(S.pin + 1)));
  const pics = allImgs(p);
  const pic = pics.length ? pics[(S.imgIdx || 0) % pics.length] : '';
  S.ui.querySelectorAll('.js-pimg').forEach((e) => {
    e.style.backgroundImage = pic ? `url("${pic}")` : '';
    [...e.childNodes].filter((n) => n.nodeType === 3).forEach((n) => n.remove());
    if (!imgOf(p)) e.append(document.createTextNode(category().emoji));
  });
  const tag = S.ui.querySelector('.js-flashtag');
  if (tag) {
    tag.classList.toggle('flash', !!flash);
    tag.textContent = flash ? `⚡ FLASH ${fmtTime(flash.end - elapsed())}` : 'LIVE';
  }
  const spf = S.ui.querySelector('.js-spflash');
  if (spf) { spf.hidden = !flash; if (flash) spf.textContent = `⚡ Flash Sale ${fmtTime(flash.end - elapsed())}`; }
  S.ui.querySelectorAll('.js-sold').forEach((e) => (e.textContent = S.purchases ? ` · ขายแล้ว ${S.purchases}` : ''));
  $('#pinNum').textContent = `${S.pin + 1}/${list.length}`;
}

function renderStatus(t) {
  const box = S.ui?.querySelector('.js-status');
  if (!box) return;
  box.replaceChildren();
  if (S.recOn) box.append(el('span', 'rec', '● REC '));
  const limit = S.limit || (rehearsal() ? settings.minutes : CONFIG.liveMaxMinutes) * 60;
  box.append(document.createTextNode(rehearsal() || limit - t <= 60
    ? `${fmtTime(t)} · เหลือ ${fmtTime(limit - t)}` : fmtTime(t)));
}

function cameraErrorText(err) {
  if (!window.isSecureContext) return 'ต้องเปิดหน้านี้ผ่าน https:// จึงจะใช้กล้องได้';
  switch (err && err.name) {
    case 'NotAllowedError': return 'ยังไม่ได้อนุญาตกล้องและไมโครโฟน กดไอคอนกล้องที่แถบที่อยู่เพื่ออนุญาต แล้วกด “ยกเลิก” และเริ่มใหม่';
    case 'NotFoundError': return 'ไม่พบกล้องหรือไมโครโฟนในเครื่องนี้';
    case 'NotReadableError': return 'กล้องถูกใช้งานโดยแอปอื่นอยู่ ปิดแอปนั้นก่อนแล้วลองใหม่';
    case 'NoMedia': return 'เบราว์เซอร์นี้เปิดกล้องไม่ได้ ลองใช้ Chrome หรือ Safari รุ่นล่าสุด';
    default: return 'เปิดกล้องไม่สำเร็จ ลองรีเฟรชหน้าแล้วเริ่มใหม่';
  }
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no media'), { name: 'NoMedia' });
  S.stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
  });
  const cam = $('#cam');
  cam.srcObject = S.stream;
  await cam.play().catch(() => {});
}

function stopMedia() {
  S.stream?.getTracks().forEach((t) => t.stop());
  try { S.ac?.close(); } catch { /* closed */ }
  S.wake?.release?.().catch(() => {});
  $('#cam').srcObject = null;
}

/* ---------------- face analysis (MediaPipe, on-device) ---------------- */
let faceLm = null;
let faceLoading = null;
function loadFace() {
  if (faceLm) { sensor('face', 'ok'); return; }
  if (faceLoading) return;
  faceLoading = (async () => {
    try {
      const v = CONFIG.mediapipeVersion;
      const mp = await import(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${v}/vision_bundle.mjs`);
      const fileset = await mp.FilesetResolver.forVisionTasks(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${v}/wasm`);
      const opts = (delegate) => ({ baseOptions: { modelAssetPath: CONFIG.faceModel, delegate }, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true });
      try { faceLm = await mp.FaceLandmarker.createFromOptions(fileset, opts('GPU')); }
      catch { faceLm = await mp.FaceLandmarker.createFromOptions(fileset, opts('CPU')); }
      sensor('face', 'ok');
    } catch (e) {
      console.warn('Face analysis unavailable', e);
      sensor('face', 'off');
    } finally { faceLoading = null; }
  })();
}

function sampleFace() {
  const cam = $('#cam');
  if (!faceLm || cam.readyState < 2) return;
  let r;
  try { r = faceLm.detectForVideo(cam, performance.now()); } catch { return; }
  const b = S.bucket;
  b.faceN++;
  if (!r.faceLandmarks?.length) return;
  b.seen++;
  const lm = r.faceLandmarks[0];
  const nose = lm[1], L = lm[234], R = lm[454];
  const w = Math.abs(R.x - L.x) || 1e-3;
  const yaw = Math.abs(nose.x - (L.x + R.x) / 2) / w;
  const bs = {};
  (r.faceBlendshapes?.[0]?.categories || []).forEach((c) => (bs[c.categoryName] = c.score));
  const g = (k) => bs[k] || 0;
  const gazeAway = Math.max(g('eyeLookOutLeft'), g('eyeLookOutRight'), g('eyeLookInLeft'), g('eyeLookInRight'),
    g('eyeLookUpLeft'), g('eyeLookUpRight'), g('eyeLookDownLeft') * 0.8, g('eyeLookDownRight') * 0.8);
  if (yaw < 0.14 && gazeAway < 0.6) b.facing++;
  if ((g('mouthSmileLeft') + g('mouthSmileRight')) / 2 > 0.35) b.smile++;
}

/* ---------------- voice detection ---------------- */
function initAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    S.ac = new AC();
    S.ac.resume?.();
    const src = S.ac.createMediaStreamSource(S.stream);
    S.an = S.ac.createAnalyser();
    S.an.fftSize = 2048;
    src.connect(S.an);
    S.abuf = new Float32Array(S.an.fftSize);
    S.fbuf = new Float32Array(S.an.frequencyBinCount);
    const hz = S.ac.sampleRate / S.an.fftSize;
    S.band = [Math.floor(300 / hz), Math.ceil(3400 / hz), Math.floor(80 / hz), Math.ceil(8000 / hz)];
    S.floor = -60;
  } catch (e) {
    console.warn(e);
    S.an = null;
    sensor('mic', 'off');
  }
}

// Counts a frame as speech only when it is loud enough, above the room noise, and most of its
// energy sits in the human voice band. A fan or music in the room no longer counts as talking.
function sampleAudio() {
  if (!S.an) return;
  S.an.getFloatTimeDomainData(S.abuf);
  let sum = 0;
  for (let i = 0; i < S.abuf.length; i++) sum += S.abuf[i] * S.abuf[i];
  const db = 20 * Math.log10(Math.sqrt(sum / S.abuf.length) + 1e-9);
  S.an.getFloatFrequencyData(S.fbuf);
  let band = 0, all = 0;
  for (let i = S.band[2]; i <= S.band[3] && i < S.fbuf.length; i++) {
    const p = Math.pow(10, S.fbuf[i] / 10);
    all += p;
    if (i >= S.band[0] && i <= S.band[1]) band += p;
  }
  const ratio = all > 0 ? band / all : 0;
  if (db < S.floor) S.floor = lerp(S.floor, db, 0.3); else S.floor += 0.01;
  S.floor = Math.max(S.floor, -90);
  const above = db - S.floor;
  const b = S.bucket;
  b.aN++;
  if (above > 12 && db > -58 && ratio > 0.5) { b.speakN++; b.eSum += clamp((above - 12) / 30); }
}

/* ---------------- Thai speech recognition ---------------- */
function startSpeech() {
  if (!SR) return;
  try {
    const rec = new SR();
    rec.lang = 'th-TH';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const txt = r[0].transcript.trim();
        if (!txt) continue;
        if (r.isFinal) onFinal(txt); else interim += txt + ' ';
      }
      S.interim = interim;
      renderLiveTranscript();
    };
    rec.onerror = (e) => {
      if (['not-allowed', 'service-not-allowed', 'language-not-supported', 'network', 'audio-capture'].includes(e.error)) { S.srDead = true; sensor('speech', 'off'); }
    };
    rec.onend = () => { if (S.listening && !S.srDead) setTimeout(() => { try { rec.start(); } catch { /* running */ } }, 250); };
    rec.start();
    S.rec = rec;
  } catch { sensor('speech', 'off'); }
}

function onFinal(txt, at) {
  if (S.t0 == null || !S.running) return;
  const t = at ?? elapsed();
  S.srResults++;
  sensor('speech', 'ok');
  S.finals.push({ t, text: txt });
  countNameMention(txt);
  if (S.bucket) S.bucket.chars += txt.replace(/\s/g, '').length;
  detectMoves(txt, t);
  checkViolations(txt, t);
  const f = countMatches(txt, FILLER_RE);
  if (f) S.fillers += f;
  for (const q of S.pending) {
    if (q.answered || t - q.t > 60) continue;
    if (q.kws.some((k) => k && txt.toLowerCase().includes(k.toLowerCase()))) markAnswered(q, t);
  }
  for (const n of S.recentNames) {
    if (txt.includes(n)) { S.shoutouts++; S.boostAt = t; S.recentNames.delete(n); recordMove('engage', t); }
  }
}

function detectMoves(txt, t) {
  const low = txt.toLowerCase();
  for (const k of Object.keys(MOVE_RE)) {
    MOVE_RE[k].lastIndex = 0;
    if (MOVE_RE[k].test(low)) recordMove(k, t);
  }
  const flat = low.replace(/(\d),(\d)/g, '$1$2');
  if (products().some((p) => num(p.price) && flat.includes(String(num(p.price)))) || /฿\s?\d|\d+\s?(บาท|baht)/.test(flat)) recordMove('price', t);
}

const GOOD_MOVES = new Set(['greet', 'benefit', 'demo', 'proof', 'price', 'urgency', 'cta', 'engage']);
function recordMove(k, t) {
  if (!S.moves[k]) S.moves[k] = [];
  const a = S.moves[k];
  if (!a.length || t - a[a.length - 1] > 3) { a.push(t); if (GOOD_MOVES.has(k)) goodMoment(t, k); }
  if (k === 'cta') S.ctaBoostUntil = t + 15;
  if (k === 'price') S.priceBoostUntil = t + 20;
  renderChecks();
}

function markAnswered(q, t) {
  if (q.answered) return;
  q.answered = true;
  q.el?.classList.add('answered');
  S.boostAt = t;
  S.engagement += 2;
  if (q.tough) S.toughAnswered++;
  recordMove('engage', t);
}

/* ---------------- audience reactions: hearts, combo, superfan, VIP ---------------- */
// The audience "likes what the host said": hearts and a chime on every selling move,
// a heart combo from level 2, and superfans from level 3.
function goodMoment(t, why) {
  if (!rehearsal() || !S.running || t - S.lastGoodFx < 2.5) return;
  S.lastGoodFx = t;
  const comboOn = hasFeature('combo');
  if (comboOn) {
    S.combo = t - S.lastGoodAt <= 30 ? S.combo + 1 : 1;
    S.maxCombo = Math.max(S.maxCombo, S.combo);
    renderCombo();
  }
  S.lastGoodAt = t;
  if (t - S.praiseAt >= 14 && Math.random() < 0.6) { S.praiseAt = t; cheer(pick(Math.random() < 0.65 ? (PRAISE[why] || PRAISE.any) : PRAISE.any)); }
  const n = 3 + (comboOn ? Math.min(12, S.combo) : 2);
  for (let i = 0; i < n; i++) setTimeout(spawnHeart, i * 80);
  confetti($('#fx'), 8 + Math.min(16, S.combo * 2));
  if (comboOn && S.combo % 10 === 0) { sfx.combo(); confetti($('#fx'), 30); maybeSuperfan(t, why, true); bigGift(Math.min(6, 1 + S.combo / 10), t); }
  else if (comboOn && S.combo % 5 === 0) sfx.combo();
  else sfx.chime();
}

// Big TikTok-style gift stickers when the host performs well (bigger gifts for better moments).
const BIG_GIFTS = [['🌹', 'กุหลาบ', 1], ['🍦', 'ไอศกรีม', 5], ['🦄', 'ยูนิคอร์น', 30], ['🦁', 'สิงโต', 100], ['🚀', 'จรวด', 300], ['🏰', 'ปราสาท', 500], ['🌌', 'จักรวาล', 1000]];
function bigGift(tier, t) {
  if (!rehearsal() || !S.running || t - S.bigGiftAt < 18) return;
  S.bigGiftAt = t;
  const [ico, label, value] = BIG_GIFTS[clamp(tier, 0, BIG_GIFTS.length - 1)];
  const name = randomName().display;
  const g = $('#bigGift');
  $('#bgIco').textContent = ico;
  $('#bgText').textContent = `${name} ส่ง${label}ให้คุณ!`;
  g.hidden = false;
  g.classList.remove('show'); void g.offsetWidth; g.classList.add('show');
  clearTimeout(S.bigGiftT);
  S.bigGiftT = setTimeout(() => (g.hidden = true), 3000);
  sfx.combo();
  for (let i = 0; i < 8; i++) setTimeout(spawnHeart, i * 60);
  S.gifts += value;
  S.engagement += 3;
  S.bigGifts.push({ ico, label, by: name, t });
}

// Hype music: fades in while the host is on a roll and steps up on a long streak.
function hypeTick(t) {
  if (!rehearsal() || !S.running || t < 20) return;
  const hot = S.combo >= 8 || (S.P > 0.84 && S.goodStreak >= 12) ? 2 : S.combo >= 3 || (S.P > 0.7 && S.goodStreak >= 8) ? 1 : 0;
  if (hot > S.hype) {
    if (S.hype === 0) cheer(pick(['🔥 ไลฟ์กำลังมาแรง! ผู้ชมอินมาก', '🎶 จังหวะดีมาก! ไปต่อเลย', '🔥 ไฟลุกแล้ว! ปังต่อเลย']));
    else cheer(pick(['🚀 สุดยอด! ผู้ชมฟินสุด ๆ', '🎉 ปังไม่หยุด! ไลฟ์ล้านแตก']));
    sfx.sparkle();
    confetti($('#fx'), hot > 1 ? 50 : 30);
    $('#hypeTag').hidden = false;
    S.hype = hot; S.hypeAt = t; music.set(hot);
  } else if (hot < S.hype && t - S.hypeAt > 12) {
    S.hype = hot; S.hypeAt = t; music.set(hot);
    $('#hypeTag').hidden = !hot;
  }
}

function renderCombo() {
  const b = $('#combo');
  b.hidden = S.combo < 3;
  if (b.hidden) return;
  $('#comboNum').textContent = `x${S.combo}`;
  b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
}

// Encouragement banner in the middle of the screen, one at a time.
function cheer(text, kind = '', valid = null) {
  if (!rehearsal() || !S.running) return;
  if (kind === 'big') S.cheerQ.unshift({ text, kind, valid }); else if (S.cheerQ.length < 2) S.cheerQ.push({ text, kind, valid });
  if (!S.cheerBusy) nextCheer();
}
function nextCheer() {
  let c = S.cheerQ.shift();
  while (c && c.valid && !c.valid()) c = S.cheerQ.shift();
  const box = $('#cheer');
  if (!c || !S.running) { S.cheerBusy = false; box.hidden = true; return; }
  S.cheerBusy = true;
  box.className = `cheer ${c.kind}`;
  box.textContent = c.text;
  box.hidden = false;
  void box.offsetWidth;
  box.classList.add('show');
  setTimeout(() => { box.classList.remove('show'); setTimeout(nextCheer, 250); }, c.kind === 'big' ? 2600 : 2000);
}

const MILESTONES = { viewers: [20, 50, 100, 200, 300, 500, 1000], orders: [1, 5, 10, 20, 30, 50, 100] };
function checkMilestones() {
  const val = { viewers: S.viewers, orders: S.purchases };
  for (const k of Object.keys(MILESTONES)) {
    const hit = MILESTONES[k].filter((m) => val[k] >= m && m > S.milestones[k]).pop();
    if (!hit) continue;
    S.milestones[k] = hit;
    const text = k === 'viewers' ? `🎉 ผู้ชมทะลุ ${hit} คนแล้ว!` : hit === 1 ? '🛍️ ขายชิ้นแรกได้แล้ว! เก่งมาก' : `🛍️ ขายได้ ${hit} ชิ้นแล้ว!`;
    cheer(text, 'big');
    sfx.cheer();
    balloons($('#fx'), 6);
  }
}

// "Almost there" nudges, once per mission.
function nudgeMissions() {
  for (const m of S.missions || []) {
    if (m.done || m.failed || m.end || m.flag || m.nudged || !NUDGE[m.id]) continue;
    const left = m.target - m.progress;
    if (left <= 0 || m.progress <= 0) continue;
    if (left === 1 || m.progress / m.target >= 0.75) { m.nudged = true; cheer(NUDGE[m.id](left, m.target), '', () => !m.done); }
  }
}

const SUPERFAN_MSG = {
  benefit: 'อธิบายจุดเด่นชัดมาก เข้าใจเลยว่าต้องซื้อ!', demo: 'โชว์ให้ดูแบบนี้ชอบมาก เห็นภาพเลย!', proof: 'รีวิวเยอะขนาดนี้ มั่นใจเลยค่ะ!',
  price: 'ราคานี้คุ้มสุด ๆ ไม่รอแล้ว!', urgency: 'รีบกดก่อนหมดแล้วค่ะ!', cta: 'กดตะกร้าเรียบร้อย ขอบคุณที่บอกชัด!', engage: 'ตอบทุกคนเลย ประทับใจมาก!', greet: 'พูดเก่งมาก ดูทุกไลฟ์เลย!',
};
function maybeSuperfan(t, why, force) {
  if (!hasFeature('superfan') || !S.running || t < 30 || t - S.superfanAt < 75) return;
  if (!force && !(S.P > 0.72 && S.goodStreak >= 20)) return;
  S.superfanAt = t;
  S.superfans++;
  S.engagement += 5;
  const n = pick(NAMES);
  const msg = SUPERFAN_MSG[why] || pick(Object.values(SUPERFAN_MSG));
  popup('👑', `ซุปเปอร์แฟน · ${n}`, msg);
  addComment(n, msg, 'sfan');
  S.recentNames.add(n);
}

function popup(ico, title, msg) {
  $('#sfCrown').textContent = ico;
  $('#sfTitle').textContent = title;
  $('#sfMsg').textContent = msg;
  const box = $('#superfan');
  box.hidden = false;
  box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
  sfx.cheer();
  confetti($('#fx'), 80);
  clearTimeout(S.popupT);
  S.popupT = setTimeout(() => (box.hidden = true), 3600);
}

// A "tough buyer" persona (hard / extreme from level 3) who keeps asking detailed questions.
function toughTick(t) {
  const tb = S.tough;
  if (!tb) return;
  if (tb.cur) {
    if (tb.cur.answered) { tb.cur = null; tb.next = t + (settings.difficulty === 'extreme' ? 22 : 38); }
    else if (t - tb.cur.t > 35) {
      addComment('เจ๊หมวย 🧐', pick(['ถามไปแล้วไม่ตอบ งั้นไม่ซื้อละ', 'ตอบไม่ตรงคำถามเลยนะ', 'ไม่ชัดเจน ขอผ่านก่อน']), 'tough');
      S.toughMissUntil = t + 15;
      tb.cur = null;
      tb.next = t + 30;
    }
    return;
  }
  if (t < tb.next || !tb.queue.length) return;
  const q = tb.queue.shift();
  tb.cur = addQuestion({ display: 'เจ๊หมวย 🧐', thai: 'เจ๊หมวย' }, q.t, q.k, t);
  tb.cur.tough = true;
  tb.cur.el?.classList.add('tough-buyer');
}

/* ---------------- prohibited words / overclaims ---------------- */
// Only the TikTok-style screen enforces prohibited words (Shopee Live does not cut lives for this).
const rulesOn = () => settings.strict && settings.skin === 'tiktok';
const RULE_BY_ID = Object.fromEntries(RULES.map((r) => [r.id, r]));
const compiledRules = () => RULES.map((r) => ({
  ...r,
  words: r.id === 'platform' ? RIVAL_PLATFORMS[settings.skin] || [] : r.words,
  regs: (r.patterns || []).map((p) => new RegExp(p, 'i')),
}));

function checkViolations(txt, t) {
  if (!rulesOn()) return;
  const low = txt.toLowerCase();
  for (const r of S.rules || []) {
    let hit = r.words.find((w) => low.includes(w.toLowerCase()));
    if (!hit) for (const re of r.regs) { const m = low.match(re); if (m) { hit = m[0]; break; } }
    if (hit) registerViolation(r, hit, txt, t, 'list');
  }
}

function registerViolation(rule, word, text, t, source) {
  if (!S.running || S.suspended) return;
  if (S.violations.some((v) => v.rule === rule.id && t - v.t < 15)) return;
  S.violations.push({ t, rule: rule.id, label: rule.label, word, text, severity: rule.severity, fix: rule.fix, source });
  S.strikes += rule.severity;
  S.violationUntil = t + 20;
  $('#violationText').textContent = `“${word}” · ${rule.label}`;
  $('#strikeText').textContent = `ผิดกฎสะสม ${Math.min(S.strikes, CONFIG.strikeLimit)}/${CONFIG.strikeLimit}${S.strikes >= CONFIG.strikeLimit ? ' · ไลฟ์ถูกระงับ' : ' · ครบแล้วไลฟ์จะถูกตัด'}`;
  const box = $('#violation');
  box.hidden = false;
  box.style.animation = 'none'; void box.offsetWidth; box.style.animation = '';
  clearTimeout(S.violationT);
  S.violationT = setTimeout(() => (box.hidden = true), 5000);
  if (rehearsal()) {
    showHint(`เลี่ยงคำว่า “${word}” · ${rule.fix}`, 'rule');
    if (Math.random() < 0.7) addComment(randomName().display, pick(['พูดเกินจริงป่าวคะ', 'อ้างแบบนี้ได้เหรอ', 'มีหลักฐานไหมคะ', 'ระวังโดนแบนนะ']), 'tough');
  }
  if (S.strikes >= CONFIG.strikeLimit) suspendLive(rule, word);
}

function suspendLive(rule, word) {
  S.suspended = { t: elapsed(), rule: rule.id, word };
  $('#violation').hidden = true;
  $('#suspendedText').textContent = `ผิดกฎครบ ${CONFIG.strikeLimit} ครั้ง ครั้งล่าสุด: “${word}” (${rule.label})`;
  $('#suspended').hidden = false;
  clearTimeout(S.cTimer);
  setTimeout(() => { $('#suspended').hidden = true; endSession(); }, 3500);
}

/* ---------------- server speech-to-text fallback ---------------- */
// Phone browsers often give no transcript while the camera records (and none at all in iPhone
// home-screen apps). If that happens, short audio clips go to Whisper on the server instead.
function maybeSwitchToServerStt(t) {
  if (S.stt !== 'browser' || !sttAvailable) return;
  const talkSecs = S.timeline.filter((x) => x.talkRaw >= 0.3).length;
  if (!SR || S.srDead || (S.srResults === 0 && t >= 10 && talkSecs >= 4)) startServerStt();
}

function startServerStt() {
  if (S.stt === 'server' || !S.stream || !window.MediaRecorder) return;
  S.stt = 'server';
  S.srDead = true;
  try { S.rec?.abort?.(); } catch { /* not running */ }
  sensor('speech', 'ok');
  $('#aiLiveNote').textContent = 'ใช้ระบบถอดเสียงบนเซิร์ฟเวอร์ (คำพูดจะขึ้นช้ากว่าเล็กน้อย)';
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } }) || '';
  const audio = new MediaStream(S.stream.getAudioTracks());
  const segment = () => {
    if (!S.listening) return;
    const fromIdx = S.timeline.length;
    let rec;
    try { rec = new MediaRecorder(audio, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined); }
    catch { sensor('speech', 'off'); return; }
    const parts = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
    rec.onstop = () => {
      const at = elapsed();
      segment(); // next clip starts right away
      const talk = avg(S.timeline.slice(fromIdx).map((x) => x.talkRaw));
      if (talk >= 0.12 && parts.length) sendClip(new Blob(parts, { type: rec.mimeType || mime || 'audio/webm' }), at);
    };
    rec.start();
    setTimeout(() => { try { rec.stop(); } catch { /* stopped */ } }, CONFIG.sttSegmentSec * 1000);
  };
  segment();
}

async function sendClip(blob, at) {
  const hint = `ไลฟ์ขายของ ${category().name} ${products().map((p) => `${p.name} ${num(p.price)} บาท`).join(' ')} ราคา กดตะกร้า โปรโมชั่น`.slice(0, 220);
  try {
    const r = await fetch('/api/transcribe', {
      method: 'POST',
      headers: { 'content-type': blob.type || 'audio/webm', 'x-session-id': S.sessionId || '', 'x-hint': encodeURIComponent(hint) },
      body: blob,
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const { text } = await r.json();
    S.sttFails = 0;
    if (text && S.running) { onFinal(text, at - CONFIG.sttSegmentSec / 2); renderLiveTranscript(); }
  } catch (e) {
    console.warn('transcribe failed', e);
    S.sttFails = (S.sttFails || 0) + 1;
    if (S.sttFails >= 4) { sensor('speech', 'off'); $('#aiLiveNote').textContent = 'ถอดเสียงไม่สำเร็จ ตรวจสัญญาณอินเทอร์เน็ต'; }
  }
}

function renderLiveTranscript() {
  const box = $('#liveTranscript');
  box.replaceChildren();
  const last = S.finals.slice(-4);
  if (!last.length && !S.interim) { box.append(el('span', 'muted', 'ยังไม่มีข้อความ')); return; }
  last.forEach((f) => box.append(el('p', null, f.text)));
  if (S.interim) box.append(el('p', 'interim', S.interim));
}

/* ---------------- coach panel: missions, checklist, hints, notes ---------------- */
// Products the host can realistically cover: about one per 5 minutes (the brief's selling plan).
const coverableProducts = () => products().slice(0, salesSchedule(settings.minutes * 60, products().length).fits);
function newMissions() {
  const infos = coverableProducts().map(infoOf).filter(Boolean);
  const facts = { points: infos.reduce((a, i) => a + i.points.length, 0), specs: infos.reduce((a, i) => a + i.specs.length, 0), products: coverableProducts().length };
  return pickMissions({ minutes: settings.minutes, diff: settings.difficulty, skin: settings.skin, facts });
}

// Product-knowledge missions read the transcript: product name, prepared points, specs, quality/guarantee.
const QUALITY_WORDS = ['รับประกัน', 'คุณภาพ', 'มาตรฐาน', 'อย.', 'ของแท้', 'ใบรับรอง', 'gmp', 'มอก', 'ฮาลาล', 'เปลี่ยนคืน', 'คืนเงิน', 'เคลม', 'ประกัน'];
const normT = (x) => String(x || '').toLowerCase().replace(/\s+/g, '');
const tokensOf = (x) => String(x || '').toLowerCase().split(/[\s,./()“”"!:]+/).filter((w) => w.length >= 2);
// words that identify a product when spoken: brand, Latin words, and the start of its Thai name
function nameKeys(p) {
  const info = infoOf(p);
  const words = String(p?.name || '').split(/\s+/).filter(Boolean);
  const keys = new Set();
  if (info?.brand) keys.add(info.brand.toLowerCase());
  words.forEach((w) => { if (/^[a-z][a-z0-9-]{2,}$/i.test(w)) keys.add(w.toLowerCase()); });
  if (words[0] && /[\u0E00-\u0E7F]/.test(words[0])) keys.add(words[0].slice(0, Math.min(8, words[0].length)));
  return [...keys].filter((k) => k.length >= 3);
}
function countNameMention(txt) {
  const T = normT(txt);
  if (products().some((p) => nameKeys(p).some((k) => T.includes(normT(k))))) { S.nameMentions = (S.nameMentions || 0) + 1; S.lastNameAt = elapsed(); }
}
// A short spoken name for the product ("หูฟังไร้สาย", "ลิปแมตต์ Velvé")
const shortName = (p) => { const w = String(p?.name || 'สินค้า').split(/\s+/); let n = w[0]; if (n.length < 6 && w[1]) n += ` ${w[1]}`; return n.slice(0, 24); };
// The pinned product's selling points and specs the host has not said yet
function notSaidYet() {
  const info = infoOf(pinned());
  if (!info) return [];
  const T = normT(S.finals.map((f) => f.text).join(' '));
  const covered = (text) => { const tk = tokensOf(text); return tk.length > 0 && tk.filter((w) => T.includes(normT(w))).length / tk.length >= 0.5; };
  return [...info.points.filter((x) => !covered(x)), ...info.specs.filter(([, v]) => !covered(v)).map(([k, v]) => `${k}: ${v}`)];
}
// Questions a buyer would ask about THIS product, from its facts (keywords = words of the true answer)
function productQuestions(p) {
  const info = infoOf(p);
  const n = shortName(p);
  const out = [];
  if (info) {
    info.faq.forEach(([q, a]) => out.push({ t: q, k: tokensOf(a || q).slice(0, 4) }));
    info.specs.forEach(([k, v]) => out.push({ t: `${n} ${k}เท่าไหร่คะ`, k: [k.toLowerCase(), ...tokensOf(v).slice(0, 2)] }));
    if (info.guarantee) out.push({ t: `${n} รับประกันไหมคะ ถ้าเสียทำยังไง`, k: ['รับประกัน', 'ประกัน', 'เปลี่ยน', 'เคลม', ...tokensOf(info.guarantee).slice(0, 2)] });
    if (info.shipping) out.push({ t: 'ส่งกี่วันคะ ส่งฟรีไหม', k: ['ส่ง', 'วัน', 'ฟรี', ...tokensOf(info.shipping).slice(0, 2)] });
    if (info.promo) out.push({ t: 'โปรวันนี้มีอะไรบ้างคะ', k: ['โปร', 'แถม', 'ลด', ...tokensOf(info.promo).slice(0, 2)] });
    if (info.cert || info.quality) out.push({ t: `${n} มีมาตรฐานอะไรบ้าง ของแท้ไหมคะ`, k: ['แท้', 'มาตรฐาน', 'อย', ...tokensOf(info.cert || info.quality).slice(0, 2)] });
  }
  out.push({ t: `${n} ราคาเท่าไหร่คะ`, k: ['บาท', String(num(p?.price) || '')].filter(Boolean), price: true });
  return out;
}
// A fact of the pinned product the host just mentioned (for viewers to react to it)
function heardFact(recent) {
  const info = infoOf(pinned());
  if (!info || !recent) return null;
  const R = normT(recent);
  const facts = [...info.points, ...info.specs.map(([k, v]) => `${k} ${v}`)].sort(() => Math.random() - 0.5);
  for (const f of facts) {
    const w = tokensOf(f).find((x) => x.length >= 3 && !/^\d/.test(x) && R.includes(normT(x)));
    if (w) return w;
  }
  return null;
}
function productProgress() {
  const now = Math.floor(elapsed());
  if (S.ppAt === now && S.pp) return S.pp;
  const T = normT(S.finals.map((f) => f.text).join(' '));
  const infos = coverableProducts().map(infoOf).filter(Boolean);
  const covered = (text) => { const tk = tokensOf(text); return tk.length > 0 && tk.filter((w) => T.includes(normT(w))).length / tk.length >= 0.5; };
  S.pp = {
    features: infos.reduce((a, i) => a + i.points.filter(covered).length, 0),
    specs: infos.reduce((a, i) => a + i.specs.filter(([, v]) => covered(v)).length, 0),
    quality: QUALITY_WORDS.some((w) => T.includes(normT(w))) || infos.some((i) => [i.guarantee, i.quality, i.cert].some((x) => x && covered(x))),
  };
  S.ppAt = now;
  return S.pp;
}

function missionValue(m) {
  switch (m.id) {
    case 'viewers': return S.peakViewers || 0;
    case 'engage': return S.engagement || 0;
    case 'hearts': return S.heartsCount || 0;
    case 'orders': return S.purchases || 0;
    case 'cta': return (S.moves?.cta || []).length;
    case 'flash': return (S.specials || []).filter((x) => x.type === 'flash' && x.success).length + (S.running && S.flash?.active && S.flash.type === 'flash' && S.flash.success ? 1 : 0);
    case 'answers': return (S.pending || []).filter((q) => q.answered).length;
    case 'names': return S.shoutouts || 0;
    case 'combo': return S.maxCombo || 0;
    case 'superfan': return S.superfans || 0;
    case 'tough': return S.toughAnswered || 0;
    case 'pname': return S.nameMentions || 0;
    case 'allproducts': return Object.values(S.pinSecs || {}).filter((v) => v >= 20).length;
    case 'features': return productProgress().features;
    case 'specs': return productProgress().specs;
    case 'quality': return productProgress().quality ? 1 : 0;
    default: return 0;
  }
}

function renderNotes() {
  const list = products();
  const cat = category();
  const p = pinned() || list[0];
  const info = infoOf(p);
  const lines = [[`🛍️ ${p?.name || 'สินค้า'} · ฿${money(num(p?.price))}${num(p?.orig) > num(p?.price) ? ` (ปกติ ฿${money(num(p?.orig))})` : ''}`, 'np-head']];
  if (info) {
    if (info.tagline) lines.push([`“${info.tagline}”`]);
    info.points.forEach((x) => lines.push([`• ${x}`]));
    info.specs.slice(0, info.own ? 6 : 3).forEach(([k, v]) => lines.push([`• ${k}: ${v}`]));
    [['🏅', info.own && info.quality], ['📜', info.own && info.cert], ['🛡️', info.guarantee], ['🚚', info.shipping], ['🎁', info.promo], ['⭐', info.proof], ['🎬', info.own && info.demo]]
      .forEach(([ico, v]) => { if (v) lines.push([`${ico} ${v}`]); });
    if (info.faq.length) {
      lines.push(['❓ ถ้าลูกค้าถาม', 'np-head']);
      info.faq.forEach(([q, a]) => lines.push([a ? `${q} → ${a}` : `${q} → (เตรียมคำตอบ)`]));
    }
    if (settings.skin === 'tiktok' || info.own) info.avoid.forEach((x) => lines.push([`⚠️ ${x}`]));
  } else {
    lines.push([`ลองเปิดแบบนี้: “${cat.pitch.replace('{name}', p?.name || 'สินค้า')}”`]);
    cat.talk.forEach((x) => lines.push([`• ${x}`]));
    lines.push([`• โชว์: ${cat.demo}`]);
  }
  if (list.length > 1) {
    const sch = S.sched || salesSchedule((rehearsal() ? settings.minutes : 15) * 60, list.length);
    lines.push(['⏰ คิวขายสินค้า', 'np-head']);
    sch.slots.slice(0, 8).forEach((x) => lines.push([`${fmtTime(x.start)} → ชิ้นที่ ${x.idx + 1} ${shortName(list[x.idx])}`]));
  }
  if (list.length > 1) {
    lines.push(['สินค้าอื่นในตะกร้า (กด ‹ › เพื่อสลับ)', 'np-head']);
    list.forEach((x, i) => { if (x !== p) lines.push([`${i + 1}. ${x.name} · ฿${money(num(x.price))}`]); });
  }
  if (settings.script.trim()) { lines.push(['📝 โน้ตของคุณ', 'np-head']); settings.script.trim().split(/\n+/).forEach((x) => lines.push([x])); }
  $('#prompterText').replaceChildren(...lines.map(([x, cls]) => el('p', cls || '', x)));
}

// One short instruction for what to do right now, following the 5-minute selling cycle.
function stageFor(t) {
  const p = pinned();
  const info = infoOf(p) || {};
  const cat = category();
  const left = S.limit - t;
  if (S.flash?.active && S.flash.type === 'flash') return `แฟลชเซล! ประกาศราคา ฿${money(S.flash.price)} นับถอยหลัง แล้วชวนกดตะกร้าซ้ำ`;
  if (S.flash?.active) return 'คนกำลังออก: ถามคำถามให้พิมพ์ตอบ หรือแจกโค้ดส่วนลดตอนนี้';
  const sch = S.sched || salesSchedule(S.limit, products().length);
  if (left <= sch.close) return `ช่วงสุดท้าย: สรุปโปร “${info.promo || 'ราคาพิเศษในไลฟ์'}” แล้วนับถอยหลังปิดการขาย`;
  if (t < sch.open) return `เปิดไลฟ์: “${info.tagline || cat.talk[0]}” แล้วทักทายคนที่เข้ามา`;
  const slot = sch.slots.find((x) => t >= x.start && t < x.end) || sch.slots[sch.slots.length - 1];
  const pos = ((t - slot.start) / Math.max(1, slot.end - slot.start)) * 300; // position on the 5-minute template
  if (pos < 60) return `เล่าปัญหาลูกค้า แล้วบอกจุดเด่น: ${info.points?.[0] || cat.talk[0]}`;
  if (pos < 115) return `โชว์สินค้า: ${info.demo || cat.demo}`;
  if (pos < 165) return `สร้างความเชื่อ: ${info.proof || 'เล่ารีวิวลูกค้าหรือประสบการณ์ตัวเอง'}`;
  if (pos < 225) return `บอกราคา: ปกติ ฿${money(num(p?.orig) || num(p?.price))} → วันนี้ ฿${money(num(p?.price))}${info.promo ? ` + ${info.promo}` : ''}`;
  if (pos < 265) return `เร่งและชวนกดตะกร้า: “กดตะกร้า เลือกเบอร์ ${S.pin + 1} ของมีจำนวนจำกัด”`;
  return products().length > 1 ? 'ตอบคอมเมนต์ที่ค้าง แล้วกด › ไปสินค้าถัดไป' : 'ตอบคอมเมนต์ที่ค้าง แล้วเริ่มรอบใหม่ด้วยประโยคดึงคน';
}
function updateStage(t) {
  const text = stageFor(t);
  if (text !== S.stageText) { S.stageText = text; $('#stageText').textContent = text; }
}

function setupCoachPanel() {
  renderNotes();
  S.tpOffset = 0;
  S.tpSpeed = store.get('pl.tpSpeed', 1);
  S.tpPlaying = false;
  $('#prompterText').style.transform = 'translateY(0)';
  $('#prompterPanel').hidden = !settings.prompter;
  $('#tpShow').hidden = true;
  $('#hintBox').hidden = true;
  $('#specialBox').hidden = true;
  S.stageText = '';
  $('#stageText').textContent = 'เตรียมประโยคเปิดไลฟ์ให้พร้อม';
  S.missions = rehearsal() ? (nextMissions || newMissions()) : [];
  nextMissions = null;
  S.moves = {};
  renderMissionChips();
  renderChecks();
  renderTp();
}

function renderChecks() {
  const box = $('#checks');
  if (!box || !S.moves) return;
  const t = elapsed();
  box.replaceChildren(...CHECKS.map(([k, label]) => {
    const last = lastMove(k);
    const c = el('span', null, label);
    if (last > -Infinity) c.classList.add('on');
    if (REPEATABLE.has(k) && last > -Infinity && t - last > 150) c.classList.replace('on', 'stale');
    return c;
  }));
}

function showHint(text, source) {
  if (!rehearsal() || !text) return;
  const t = elapsed();
  if (text === S.lastHint && t - S.lastHintAt < 60) return;
  S.lastHint = text; S.lastHintAt = t; S.hintUntil = t + 12;
  $('#hintSrc').textContent = source === 'ai' ? `AI ${fmtTime(t)}` : source === 'rule' ? `กฎ ${fmtTime(t)}` : source === 'pro' ? `มือโปร ${fmtTime(t)}` : `โค้ช ${fmtTime(t)}`;
  $('#hintBox').classList.remove('old');
  S.hints.push({ t, text, source });
  $('#hintText').textContent = text;
  const box = $('#hintBox');
  box.hidden = false;
  box.style.animation = 'none'; void box.offsetWidth; box.style.animation = '';
}

// A professional technique that fits the moment, when no other tip is showing (one per ~75 s).
function proTipTick(t) {
  if (!rehearsal() || t < 8 || t < S.hintUntil + 3 || t - (S.proAt ?? -99) < 75) return;
  if (!S.proUsed) S.proUsed = new Set();
  const left = S.limit - t;
  const free = (when) => PRO_TIPS.filter((x) => x.when === when && !S.proUsed.has(x.key));
  let pool;
  if (t < 30) pool = free('opening');
  else if (left <= 90) pool = free('closing');
  else if (S.viewersTrend < -0.1) pool = free('drop');
  else if (t > 150 && !S.purchases) pool = free('nobuy');
  else if (t > 170 && t - (S.recapAt ?? 0) > 200) { pool = PRO_TIPS.filter((x) => x.when === 'recap'); S.recapAt = t; }
  else {
    // this session's techniques from the brief come first, one at a time
    const ft = S.focusTechs?.shift();
    if (ft) { S.proAt = t; showHint(`🎯 เทคนิครอบนี้: ${ft.title} — “${ft.line}”`, 'pro'); return; }
    pool = [...free('pitch'), ...free('offer'), ...free('any')];
  }
  const tip = pool?.length ? pick(pool) : null;
  if (!tip) return;
  S.proAt = t;
  if (tip.when !== 'recap') S.proUsed.add(tip.key);
  const p = pinned();
  showHint(`💡 ${tip.title} — “${fillTip(tip.line, { name: shortName(p), price: money(num(p?.price)), orig: money(num(p?.orig) || num(p?.price)) })}”`, 'pro');
}

function localHint(t) {
  if (t < 6 || t < S.hintUntil + 4) return;
  const sil = silenceRun();
  if (sil >= 4) { const todo = S.srResults ? notSaidYet() : []; return showHint(todo.length ? `อย่าเงียบ! เล่าต่อ: ${todo[0]}` : 'อย่าเงียบ! เล่าจุดเด่นสินค้าอีกข้อ หรืออ่านคอมเมนต์ออกเสียง', 'local'); }
  const q = S.pending.find((x) => !x.answered && t - x.t > 10 && t - x.t < 60);
  if (q && S.srResults > 0) return showHint(`ตอบคำถาม “${q.text}” ก่อนเลย พร้อมเรียกชื่อคนถาม`, 'local');
  if (S.viewersTrend < -0.15 && S.P < 0.4) return showHint('คนกำลังออก! ถามให้พิมพ์ตอบ เช่น “ใครเคยใช้พิมพ์ 1”', 'local');
  const last = S.timeline.slice(-8);
  const spk = last.filter((x) => x.talk >= 0.3);
  if (spk.length >= 4 && avg(spk.map((x) => x.energy)) < 0.2) return showHint('เพิ่มพลังเสียง พูดให้ดังและมีจังหวะขึ้นอีกนิด', 'local');
  const fv = S.timeline.slice(-6).map((x) => x.facing).filter((v) => v != null);
  if (fv.length >= 4 && avg(fv) < 0.35) return showHint('มองกล้องด้วย ผู้ชมอยู่ตรงเลนส์', 'local');
  if (S.srResults === 0) return; // the rest needs the transcript
  const p = pinned();
  const info = infoOf(p);
  const pn = shortName(p);
  const price = money(num(p?.price)), orig = num(p?.orig) > num(p?.price) ? money(num(p.orig)) : null;
  if (t > 25 && lastMove('greet') === -Infinity) return showHint('ทักทายคนที่เพิ่งเข้ามา เรียกชื่อจากคอมเมนต์', 'local');
  if (t > 40 && t - (S.lastNameAt ?? 0) > 75) return showHint(`พูดชื่อสินค้าอีกครั้ง “${pn}” คนเพิ่งเข้ามาจะได้รู้ว่าขายอะไร`, 'local');
  if (t > 60 && lastMove('price') === -Infinity) return showHint(orig ? `ยังไม่บอกราคา: “ปกติ ${orig} วันนี้เหลือ ${price} บาท”` : `ยังไม่บอกราคา: “${pn} วันนี้ ${price} บาท”`, 'local');
  const todo = notSaidYet();
  if (t > 75 && lastMove('benefit') === -Infinity) return showHint(todo.length ? `บอกจุดเด่นของ${pn}: “${todo[0]}”` : 'บอกจุดเด่นที่แก้ปัญหาลูกค้า ให้เจาะจง ไม่ใช่แค่ “ดีมาก”', 'local');
  if (t > 90 && t - lastMove('cta') > 120) return showHint(`ชวนกดตะกร้า: “กดตะกร้าด้านล่าง เลือกเบอร์ ${S.pin + 1} ${pn}”`, 'local');
  if (t > 100 && lastMove('demo') === -Infinity) return showHint(`โชว์สินค้า: ${info?.demo || category().demo}`, 'local');
  if (t > 45 && t < 110 && !S.talkHinted) { S.talkHinted = true; return showHint(todo.length ? `ยังไม่ได้พูด: ${todo.slice(0, 2).join(' · ')}` : `ลูกค้า${category().name}อยากรู้: ${category().talk[0]}`, 'local'); }
  if (t > 130 && lastMove('proof') === -Infinity) return showHint(info?.proof ? `เพิ่มความน่าเชื่อ: “${info.proof}”` : 'เพิ่มความน่าเชื่อ เล่ารีวิวลูกค้าหรือยอดขาย', 'local');
  if (t > 150 && todo.length && t - (S.todoHintAt || 0) > 90) { S.todoHintAt = t; return showHint(`ยังไม่ได้พูด: ${todo[0]}`, 'local'); }
}

function renderTp() {
  $('#tpSpeed').textContent = `${S.tpSpeed}x`;
  $('#tpPlay').textContent = S.tpPlaying ? '⏸' : '▶';
}
function startPrompter() {
  if (!settings.prompter) return;
  S.tpPlaying = true; // notes start scrolling as soon as the session starts
  renderTp();
  let last = performance.now();
  const step = (now) => {
    if (!S.running) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (S.tpPlaying) {
      const max = Math.max(0, $('#prompterText').scrollHeight - $('#prompterView').clientHeight * 0.45);
      S.tpOffset = Math.min(max, S.tpOffset + 14 * S.tpSpeed * dt);
      $('#prompterText').style.transform = `translateY(${-S.tpOffset}px)`;
    }
    S.tpRaf = requestAnimationFrame(step);
  };
  S.tpRaf = requestAnimationFrame(step);
}
function initPrompterControls() {
  const toggle = () => { S.tpPlaying = !S.tpPlaying; renderTp(); };
  $('#tpPlay').addEventListener('click', toggle);
  $('#prompterView').addEventListener('click', toggle);
  const setSpeed = (d) => { S.tpSpeed = Math.round(clamp(S.tpSpeed + d, 0.25, 3) * 100) / 100; store.set('pl.tpSpeed', S.tpSpeed); renderTp(); };
  $('#tpSlower').addEventListener('click', () => setSpeed(-0.25));
  $('#tpFaster').addEventListener('click', () => setSpeed(0.25));
  $('#tpHide').addEventListener('click', () => { $('#prompterPanel').hidden = true; $('#tpShow').hidden = false; });
  $('#tpShow').addEventListener('click', () => { $('#prompterPanel').hidden = false; $('#tpShow').hidden = true; });
  const renderSfx = () => { $('#sfxBtn').textContent = settings.sfx ? '🔔' : '🔕'; $('#sfxBtn').setAttribute('aria-pressed', String(settings.sfx)); };
  renderSfx();
  $('#sfxBtn').addEventListener('click', () => { settings.sfx = !settings.sfx; saveSettings(); setMuted(!settings.sfx || !rehearsal()); if (settings.sfx) { sfxInit(); sfx.chime(); } renderSfx(); });
  $('#pinPrev').addEventListener('click', () => switchPin(-1));
  $('#pinNext').addEventListener('click', () => switchPin(1));
}
// Each product has its time slot: count time on each, and nudge the host to switch when the next one is due.
function productTurn(t) {
  S.pinSecs[S.pin] = (S.pinSecs[S.pin] || 0) + 1;
  const list = products();
  const ctl = $('#pinCtl');
  if (list.length < 2 || !rehearsal() || !S.sched) return;
  const slot = S.sched.slots.find((x) => t >= x.start && t < x.end);
  if (!slot || slot.idx === S.pin) { ctl.classList.remove('nudge'); return; }
  ctl.classList.add('nudge');
  if (t - (S.turnHintAt ?? -99) < 20) return;
  S.turnHintAt = t;
  cheer(`⏰ ถึงคิวขายชิ้นที่ ${slot.idx + 1}: ${shortName(list[slot.idx])} — กด ${slot.idx > S.pin ? '›' : '‹'} เพื่อเปลี่ยนตะกร้า`, 'big');
}

function switchPin(d) {
  const n = products().length;
  if (n < 2) return;
  S.pin = (S.pin + d + n) % n;
  renderPinned();
  renderNotes();
  if (S.tough) S.tough.queue = toughQuestions(infoOf(pinned()), money(num(pinned()?.price)));
}

/* ---------------- recording (clean camera only, vertical) ---------------- */
function pickMime() {
  if (!window.MediaRecorder) return null;
  const list = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4',
    'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return list.find((t) => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } }) ?? '';
}
function startRecording() {
  const mime = pickMime();
  if (mime === null) { sensor('rec', 'off'); return; }
  const cv = document.createElement('canvas');
  cv.width = CONFIG.canvasW;
  cv.height = CONFIG.canvasH;
  const ctx = cv.getContext('2d');
  const cam = $('#cam');
  S.recording = true;
  const draw = () => {
    if (!S.recording) return;
    const vw = cam.videoWidth, vh = cam.videoHeight;
    if (vw && vh) {
      const sc = Math.max(cv.width / vw, cv.height / vh);
      const sw = cv.width / sc, sh = cv.height / sc;
      ctx.drawImage(cam, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, cv.width, cv.height);
    }
    S.drawRaf = requestAnimationFrame(draw);
  };
  draw();
  const out = new MediaStream([...cv.captureStream(30).getVideoTracks(), ...S.stream.getAudioTracks()]);
  try { S.recorder = new MediaRecorder(out, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: CONFIG.videoBitsPerSecond }); }
  catch { try { S.recorder = new MediaRecorder(out); } catch { S.recording = false; sensor('rec', 'off'); return; } }
  S.chunks = [];
  S.recorder.ondataavailable = (e) => { if (e.data && e.data.size) S.chunks.push(e.data); };
  S.recorder.start(1000);
  sensor('rec', 'ok');
  S.recOn = true;
}
function stopRecording() {
  return new Promise((resolve) => {
    const r = S.recorder;
    const done = () => { S.recording = false; S.recOn = false; cancelAnimationFrame(S.drawRaf); };
    if (!r || r.state === 'inactive') { done(); resolve(null); return; }
    r.onstop = () => { done(); resolve(S.chunks.length ? new Blob(S.chunks, { type: r.mimeType || 'video/webm' }) : null); };
    try { r.stop(); } catch { done(); resolve(null); }
  });
}

/* ---------------- session flow ---------------- */
function countdown() {
  return new Promise((resolve) => {
    const c = $('#countdown');
    let n = 3;
    c.hidden = false;
    c.textContent = n;
    const iv = setInterval(() => {
      n--;
      if (n <= 0) { clearInterval(iv); c.hidden = true; resolve(); return; }
      c.textContent = n;
      c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
    }, 800);
  });
}

// Reserve the session (and its credits) before the countdown. False = do not start.
async function reserveSession() {
  S.sessionId = crypto.randomUUID ? crypto.randomUUID() : `s${Date.now()}${Math.random().toString(36).slice(2, 10)}`;
  let r, j = {};
  try {
    r = await fetch('/api/session/start', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: S.sessionId, mode: settings.mode, minutes: settings.minutes, skin: settings.skin, category: settings.category,
        difficulty: settings.difficulty, device: isPhone() ? 'phone' : 'desktop', installed: isStandalone(), ai: aiOn() }),
    });
    j = await r.json().catch(() => ({}));
  } catch { return !authOn; } // offline: practise without an account only
  if (r.ok && j.ok) {
    S.liveMinutes = rehearsal() ? null : j.minutes;
    if (account && j.credits != null) { account.credits = j.credits; renderAccount(); }
    if (!j.unlimited && j.reserved) toastHome(`ใช้ ${j.reserved} เครดิต (เหลือ ${j.credits}) · นาทีที่ไม่ได้ใช้จะคืนให้ตอนจบ`);
    return true;
  }
  if (j.error === 'no_credits') openBuy(`ต้องมีอย่างน้อย ${j.need} เครดิต (ตอนนี้มี ${j.credits}) · 1 เครดิต = 1 นาที`, Math.max(1, (j.need || 0) - (j.credits || 0)));
  else if (j.error === 'too_long') toastHome(`ระดับของคุณซ้อมได้สูงสุด ${minLabel(j.max_minutes)} ต่อครั้ง`);
  else if (j.error === 'prerecord_off') toastHome('ไลฟ์จริง (อัดล่วงหน้า) ปิดอยู่ในตอนนี้');
  else if (j.error === 'daily_limit') toastHome(`วันนี้ซ้อมครบ ${j.daily_sessions} ครั้งแล้ว พรุ่งนี้มาต่อนะ`);
  else if (j.error === 'signed_out') toastHome('กรุณาเข้าสู่ระบบอีกครั้ง');
  else toastHome('เริ่มไลฟ์ไม่ได้ ลองอีกครั้ง');
  return false;
}

async function go() {
  $('#goBtn').disabled = true;
  const ok = await reserveSession();
  $('#goBtn').disabled = false;
  if (!ok) { $('#cancelBtn').click(); return; }
  $('#ready').hidden = true;
  sfxInit();
  initAudio();
  S.listening = true;
  startSpeech();
  await countdown();
  beginSession();
}

const DIFF = {
  easy: { flow: 1.1, leave: 0.8, start: 10 },
  normal: { flow: 0.8, leave: 1, start: 5 },
  hard: { flow: 0.55, leave: 1.3, start: 3 },
  extreme: { flow: 0.5, leave: 1.4, start: 3 },
  chatty: { flow: 0.8, leave: 1, start: 6 }, // plenty of viewers, but they would rather chat than buy
};

function beginSession() {
  Object.assign(S, {
    running: true, t0: performance.now(), timeline: [], bucket: newBucket(),
    P: 0.3, Pai: null, PaiAt: -99, boost: 0, goodStreak: 0, badStreak: 0, viewersTrend: 0,
    pending: [], recentNames: new Set(), shoutouts: 0, gifts: 0, comments: 0, chat: [], chatLog: [],
    fillers: 0, hints: [], lastHint: '', lastHintAt: -99, hintUntil: 0, boostAt: -99,
    ctaBoostUntil: -1, priceBoostUntil: -1, lastSecond: 0, tick: 0, lastJoinAt: -9,
    specials: [], lastSpecialEnd: -999, aiQueue: [], aiPurchases: [], aiBusy: false, aiLast: 0,
    aiFails: 0, aiCalls: 0, aiTranscriptMark: 0, peakViewers: 0, viewerLog: [],
    violations: [], strikes: 0, violationUntil: -1, suspended: null, rules: compiledRules(),
    stt: 'browser', sttFails: 0,
    engagement: 0, heartsCount: 0, combo: 0, maxCombo: 0, lastGoodAt: -99, lastGoodFx: -99,
    superfans: 0, superfanAt: -99, vipAt: -99, lastBuyFx: -99, toughAnswered: 0, toughMissUntil: -1, tough: null,
    cheerQ: [], cheerBusy: false, praiseAt: -99, milestones: { viewers: 0, orders: 0 },
    sales: { items: 0, thb: 0, by: {} }, bigGifts: [], bigGiftAt: -99, hype: 0, hypeAt: -99,
  });
  setMuted(!settings.sfx || !rehearsal());
  if (hasFeature('tough')) S.tough = { queue: toughQuestions(infoOf(pinned()), money(num(pinned()?.price))), next: 25, cur: null };
  S.limit = (rehearsal() ? settings.minutes : (S.liveMinutes || CONFIG.liveMaxMinutes)) * 60;
  S.sched = salesSchedule(S.limit, products().length);
  S.pinSecs = {};
  S.focusTechs = (briefTechs || []).slice();
  S.viewers = rehearsal() ? DIFF[settings.difficulty].start : 0;
  if (settings.record) startRecording();
  navigator.wakeLock?.request('screen').then((w) => (S.wake = w)).catch(() => {});
  S.timerId = setInterval(tick, 100);
  if (rehearsal()) introMessages();
  startPrompter();
}

function tick() {
  if (!S.running) return;
  S.tick++;
  sampleAudio();
  if (S.tick % 2 === 0) sampleFace();
  const t = elapsed();
  if (Math.floor(t) > S.lastSecond) { S.lastSecond = Math.floor(t); onSecond(t); }
}

function onSecond(t) {
  if (S.lastSecond % 4 === 0 && allImgs(pinned()).length > 1) { S.imgIdx = (S.imgIdx || 0) + 1; renderPinned(); }
  const b = S.bucket;
  const talkRaw = b.aN ? b.speakN / b.aN : 0;
  S.timeline.push({
    talkRaw,
    talk: talkRaw,
    energy: b.speakN ? b.eSum / b.speakN : 0,
    facing: b.faceN ? b.facing / b.faceN : null,
    smile: b.faceN ? b.smile / b.faceN : null,
    seen: b.faceN ? b.seen / b.faceN : null,
    chars: b.chars,
    viewers: S.viewers,
  });
  S.bucket = newBucket();
  verifySpeech();
  const left = S.limit - t;
  renderStatus(t);
  if (rehearsal()) {
    updatePerformance(t);
    updateViewers(t);
    audienceActions(t);
    updateSpecials(t);
    toughTick(t);
    productTurn(t);
    if (S.P > 0.75 && S.goodStreak >= 15 && t > 40 && t - S.bigGiftAt > 45) bigGift(S.P > 0.88 ? 4 : S.P > 0.8 ? 3 : 2, t);
    if (S.combo && (silenceRun() >= 6 || t - S.lastGoodAt > 30)) { S.combo = 0; renderCombo(); }
    hypeTick(t);
    if (S.offtopicRun && S.lastNameAt != null && t - S.lastNameAt < 2) S.offtopicRun = Math.max(0, S.offtopicRun - 2);
    maybeSuperfan(t, null, false);
    updateMissions(t);
    localHint(t);
    proTipTick(t);
    if (t > S.hintUntil) $('#hintBox').classList.add('old'); // last feedback stays visible, dimmed
    updateStage(t);
    if (S.tick % 50 === 0) renderChecks();
    maybeCallAi(t);
  }
  S.timeline[S.timeline.length - 1].P = S.P || 0;
  updateSide();
  maybeSwitchToServerStt(t);
  if (left <= 0) endSession();
}

// When the transcript works but hears no words while the mic hears "talking", it is noise.
function verifySpeech() {
  const server = S.stt === 'server';
  if (!server && (!SR || S.srDead || !S.rec)) return; // can't verify without a working recognizer
  if (S.srResults === 0 && S.timeline.length < (server ? 30 : 15)) return;
  const w = S.timeline.slice(server ? -24 : -12); // server transcripts arrive a few seconds late
  const chars = w.reduce((s, x) => s + x.chars, 0);
  const talk = avg(w.map((x) => x.talkRaw));
  const cur = S.timeline[S.timeline.length - 1];
  if (w.length >= 8 && talk > 0.45 && chars < 12) cur.talk = cur.talkRaw * 0.35;
}

function silenceRun() {
  let n = 0;
  for (let i = S.timeline.length - 1; i >= 0 && S.timeline[i].talk < 0.2; i--) n++;
  return n;
}

/* ---------------- performance -> viewers -> audience ---------------- */
function updatePerformance(t) {
  const w = S.timeline.slice(-10);
  const talk = avg(w.map((x) => x.talk));
  const e = avg(w.filter((x) => x.talk >= 0.3).map((x) => x.energy));
  const fv = w.map((x) => x.facing).filter((v) => v != null);
  const facing = fv.length ? avg(fv) : 0.5;
  let local = 0.08 + 0.37 * clamp(talk / 0.75) + 0.33 * clamp(e / 0.55) + 0.17 * facing;
  const sil = silenceRun();
  if (sil >= 3) local -= Math.min(0.6, 0.12 * (sil - 2));
  let bonus = 0;
  for (const k of ['price', 'cta', 'urgency', 'benefit', 'demo', 'proof']) if (t - lastMove(k) < 30) bonus += 0.04;
  if (t - S.boostAt < 10) bonus += 0.08;
  local += Math.min(0.18, bonus);
  if (S.srResults > 0 && S.pending.some((q) => !q.answered && t - q.t > 20 && t - q.t < 60)) local -= 0.08;
  local += { easy: 0.05, normal: 0, hard: -0.07, extreme: -0.1, chatty: -0.05 }[settings.difficulty] ?? 0;
  if (settings.difficulty === 'chatty' && S.lastNameAt != null && t - S.lastNameAt > 60) local -= 0.08; // drifted off the product with the chatters
  if (t < (S.toughMissUntil || -1)) local -= 0.15; // ignored the tough buyer
  if (t < S.violationUntil) local -= 0.3; // viewers distrust overclaims
  const aiFresh = S.Pai != null && t - S.PaiAt < 35 && sil < 3 && talk >= 0.2;
  const target = clamp(aiFresh ? Math.min(0.45 * local + 0.55 * S.Pai, local + 0.3) : local, 0, 1);
  S.P += (target - S.P) * 0.22;
  S.goodStreak = S.P > 0.62 ? S.goodStreak + 1 : 0;
  S.badStreak = S.P < 0.3 ? S.badStreak + 1 : 0;
}

function updateViewers(t) {
  const d = DIFF[settings.difficulty];
  const P = S.P;
  S.boost = clamp(S.boost + (P > 0.65 ? 0.006 : P < 0.35 ? -0.03 : -0.004), 0, 1); // the platform pushes good lives
  const arrivals = poisson(d.flow * (0.2 + 1.8 * P) * (1 + S.boost * 1.6));
  const leaveFrac = (0.003 + 0.065 * Math.pow(1 - P, 2.2)) * d.leave;
  const leaving = poisson(S.viewers * leaveFrac);
  const before = S.viewers;
  S.viewers = Math.max(0, S.viewers + arrivals - leaving);
  S.peakViewers = Math.max(S.peakViewers, S.viewers);
  S.viewersTrend = lerp(S.viewersTrend, before ? (S.viewers - before) / Math.max(5, before) * 10 : 0, 0.3);
  if (t % 15 === 0) S.viewerLog.push(S.viewers);
  bind('viewers', fmtCount(S.viewers));
  S.viewed += arrivals;
  bind('viewed', fmtCount(S.viewed));
  if (arrivals && t - S.lastJoinAt >= 4 && Math.random() < 0.3) { addJoin(randomName().display); S.lastJoinAt = t; }
  if (Math.random() < S.viewers * 0.0015 * P) { S.shares++; S.engagement++; bind('shares', String(S.shares)); }
}

// Comments, likes, gifts and orders all scale with how many people are watching and how
// well the host is doing right now.
function audienceActions(t) {
  const V = S.viewers, P = S.P;
  const rate = Math.min(1.1, V * 0.0024 * (0.35 + P));
  if (Math.random() < rate) spawnComment(t);
  const hearts = Math.min(6, poisson(V * 0.012 * P * P));
  for (let i = 0; i < hearts; i++) setTimeout(spawnHeart, Math.random() * 900);
  if (settings.skin === 'tiktok' && Math.random() < V * 0.0004 * P * P) spawnGift();
  // orders
  let pr = V * 0.0005 * P * P;
  if (t < S.ctaBoostUntil) pr *= 4;
  if (t < S.priceBoostUntil) pr *= 2;
  if (S.flash?.active) pr *= 3;
  if (lastMove('price') === -Infinity && S.srResults > 0) pr *= 0.2;
  if (aiOn()) pr *= 0.5;
  if (Math.random() < Math.min(0.5, pr)) addPurchase();
  while (S.aiPurchases.length && S.aiPurchases[0] <= t) { S.aiPurchases.shift(); addPurchase(); }
}

function addPurchase() {
  const t = elapsed();
  let qty = 1;
  if (hasFeature('vip') && S.P > 0.68 && t - S.vipAt > 60 && Math.random() < 0.15) qty = 5;
  S.purchases += qty;
  if (S.flash?.active) S.flash.sold += qty;
  // sales in baht at the price shown right now (flash price during a flash sale)
  const pp = pinned();
  const unit = S.flash?.active && S.flash.type === 'flash' ? S.flash.price : num(pp?.price);
  S.sales.items += qty;
  S.sales.thb += qty * unit;
  const row = S.sales.by[pp?.name || 'สินค้า'] || (S.sales.by[pp?.name || 'สินค้า'] = { qty: 0, thb: 0 });
  row.qty += qty; row.thb += qty * unit;
  const name = randomName().display;
  if (qty > 1) { S.vipAt = t; popup('💎', `ลูกค้า VIP · ${name}`, `สั่งทีเดียว ${qty} ชิ้น!`); }
  else {
    showToast(settings.skin === 'tiktok' ? `🛍️ ${name} เพิ่งสั่งซื้อ` : `🛒 ${name} สั่งซื้อแล้ว`);
    if (t - S.lastBuyFx > 1.2) { S.lastBuyFx = t; sfx.bell(); confetti($('#fx'), 14); }
  }
  renderPinned();
}

/* ---------------- comments ---------------- */
function randomName() {
  if (Math.random() < 0.3) return { display: pick(HANDLES), thai: null };
  const n = pick(NAMES);
  return { display: n, thai: n };
}

function pushComment(node) {
  const box = uiq('.js-comments');
  box.append(node);
  while (box.children.length > 6) box.firstElementChild.remove();
}

function addComment(name, text, cls, opts = {}) {
  const c = el('div', `cm ${cls || ''}`);
  const tx = el('span', 'cm-text', text);
  if (settings.skin === 'tiktok') {
    const av = el('span', 'cav', initialOf(name));
    av.style.setProperty('--h', String([...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7)));
    const body = el('div');
    const nm = el('span', 'cm-name', name);
    if (opts.host) nm.append(el('span', 'host-badge', 'Host'));
    body.append(nm, tx);
    c.append(av, body);
  } else {
    if (opts.host) { c.append(el('span', 'ico', '📌'), el('span', 'host-badge', 'Host')); c.classList.add('pin'); }
    c.append(el('span', 'cm-name', `${name}:`), tx);
  }
  pushComment(c);
  if (!opts.host) {
    S.comments++; S.engagement++; S.chat.push(`${name}: ${text}`); if (S.chat.length > 30) S.chat.shift();
    if (S.chatLog.length < 400) S.chatLog.push({ t: Math.round(elapsed()), name, text, q: cls === 'q' });
  }
  return c;
}

function addJoin(name) {
  if (settings.skin === 'tiktok') pushComment(el('div', 'cm sys', `👋 ${name} เข้าร่วมแล้ว`));
  else pushComment(el('div', 'cm join', `${name} กำลังดู Live`));
}

function introMessages() {
  const host = settings.host.trim() || 'ร้านของฉัน';
  if (settings.skin === 'shopee') {
    const sys = el('div', 'cm sys');
    sys.append(el('span', 'ico', '📢'), document.createTextNode('ต้อนรับเข้าสู่ไลฟ์! ขอให้สนุกกับการรับชม'));
    pushComment(sys);
  }
  addComment(host, `ไลฟ์ขาย ${shortName(pinned())} เริ่มแล้ว สอบถามได้ค่ะ`, '', { host: true });
}

function addQuestion(name, text, kws, t) {
  const c = addComment(name.display || name, text, 'q');
  const id = `q${S.pending.length + 1}`;
  const q = { id, t, text, kws, el: c, answered: false, by: name.display || name };
  S.pending.push(q);
  if (name.thai) S.recentNames.add(name.thai);
  return q;
}

function spawnComment(t) {
  // AI-written comments first (they react to what the host said)
  while (S.aiQueue.length && S.aiQueue[0].expires < t) S.aiQueue.shift();
  const openQ = S.pending.filter((q) => !q.answered && t - q.t < 60).length;
  if (S.aiQueue.length) {
    const c = S.aiQueue.shift();
    const nameObj = { display: c.name, thai: /[฀-๿]/.test(c.name) ? c.name : null };
    if (c.kind === 'question' && openQ < 4 && c.answer_keywords.length) { addQuestion(nameObj, c.text, c.answer_keywords, t); return; }
    addComment(c.name, c.text, c.kind === 'objection' ? 'tough' : '');
    if (nameObj.thai) S.recentNames.add(nameObj.thai);
    return;
  }
  localComment(t, openQ);
}

// Offline comment engine: reacts to the latest thing the host said and to performance.
function localComment(t, openQ) {
  const name = randomName();
  const cat = category();
  const recent = S.finals.filter((f) => t - f.t < 12).map((f) => f.text).join(' ').toLowerCase();
  const said = (k) => { MOVE_RE[k].lastIndex = 0; return MOVE_RE[k].test(recent); };
  const sil = silenceRun();
  const P = S.P;
  const hard = settings.difficulty === 'hard' || settings.difficulty === 'extreme';
  const oldQ = S.pending.find((q) => !q.answered && t - q.t > 20 && t - q.t < 60);
  const kind = weighted({
    bored: sil >= 5 ? 5 : (1 - P) * (1 - P) * 2,
    confused: S.srResults > 0 && t > 40 && lastMove('benefit') === -Infinity && lastMove('price') === -Infinity ? 2 : 0.2,
    waiting: oldQ ? 2.5 : 0,
    priceReact: said('price') ? 4 : 0,
    question: openQ < 3 ? 2.2 : 0,
    react: said('benefit') || said('demo') || heardFact(recent) ? 3 : 0.6,
    hype: (0.3 + P * P * 3) * (settings.difficulty === 'easy' ? 1.6 : 1),
    praise: settings.difficulty === 'easy' ? 2.2 : 0,
    // คนไทย: small talk, more of it when the host has drifted off the product
    offtopic: settings.difficulty === 'chatty' ? 7 + (t - (S.lastNameAt ?? 0) > 40 ? 4 : 0) + (S.offtopicRun || 0) * 0.6 : 0,
    objection: hard ? (settings.difficulty === 'extreme' ? 2.4 : 1.6) * (1 - P * 0.4) : settings.difficulty === 'normal' ? 0.3 : 0,
    hello: t < 30 ? 1.5 : 0.2,
    // newcomers ask what is being sold when the product name has not been said for a while
    whatProduct: t > 45 && t - (S.lastNameAt ?? 0) > 75 ? 1.4 : 0,
  });
  const fact = heardFact(recent);
  const pn = shortName(pinned());
  if (kind === 'bored') { addComment(name.display, pick(CHAT.bored)); return; }
  if (kind === 'confused') { addComment(name.display, pick(CHAT.confused)); return; }
  if (kind === 'waiting') { addComment(oldQ.by, `${pick(CHAT.waitingAnswer)} (${oldQ.text})`); return; }
  if (kind === 'hello') { addComment(name.display, pick(CHAT.hello)); return; }
  if (kind === 'whatProduct') { addComment(name.display, pick(['เพิ่งเข้ามา ขายอะไรอยู่คะ', 'ตัวที่ถืออยู่คืออะไรคะ', 'สินค้าชื่ออะไรคะ', 'ไลฟ์ขายอะไรครับ'])); return; }
  if (kind === 'priceReact') {
    if (hard && Math.random() < 0.45) addComment(name.display, pick(['แพงไปนะ ลดได้อีกไหม', 'ร้านอื่นถูกกว่านะ', 'ราคานี้รวมส่งยัง']), 'tough');
    else addComment(name.display, pick(CHAT.hypePrice));
    return;
  }
  if (kind === 'react') {
    if (fact && Math.random() < 0.75) addComment(name.display, pick([`${fact} จริงเหรอคะ ดีจัง`, `ชอบตรง${fact}เลย`, `${fact}แบบนี้หายากนะ`, `ขอดู${fact}ชัด ๆ อีกทีค่ะ`, `${pn} ${fact} ใช่ไหมคะ สนใจค่ะ`]));
    else addComment(name.display, pick(cat.reactions));
    return;
  }
  if (kind === 'hype') { addComment(name.display, pick(CHAT.hypeGeneral)); return; }
  if (kind === 'praise') { addComment(name.display, pick(CHAT.praise)); return; }
  if (kind === 'offtopic') {
    // the same viewer often follows up on their own story
    const again = S.lastOfftopic && t - S.lastOfftopic.t < 25 && Math.random() < 0.35;
    addComment(again ? S.lastOfftopic.by : name.display, again ? pick(CHAT.offtopicFollow) : pick(CHAT.offtopic), 'offtopic');
    S.lastOfftopic = { by: again ? S.lastOfftopic.by : name.display, t };
    S.offtopicRun = Math.min(5, (S.offtopicRun || 0) + 1);
    if (t - (S.offtopicHintAt ?? -99) > 50) { S.offtopicHintAt = t; showHint('ลูกค้าชวนคุยนอกเรื่อง: ตอบสั้น ๆ อย่างเป็นกันเอง แล้วพากลับมาที่สินค้า เช่น “ฝนตกแบบนี้ อยู่บ้านใช้ตัวนี้เลยค่ะ…”', 'coach'); }
    return;
  }
  if (kind === 'objection') { addComment(name.display, pick(cat.objections), 'tough'); return; }
  // question: prefer what the host has not covered yet
  const asked = new Set(S.pending.map((q) => q.text));
  const price = String(num(pinned()?.price) || '');
  const own = productQuestions(pinned()).filter((q) => !asked.has(q.t));
  let pool = own.length > 1 && Math.random() < 0.65 ? own
    : [...own, ...cat.questions.map((q) => ({ ...q })), ...GENERIC_QUESTIONS.map((q) => ({ ...q }))].filter((q) => !asked.has(q.t));
  if (lastMove('price') === -Infinity) { const pq = pool.filter((q) => q.price); if (pq.length && Math.random() < 0.6) pool = pq; }
  if (!pool.length) { addComment(name.display, pick(CHAT.hypeGeneral)); return; }
  const q = pick(pool);
  addQuestion(name, q.t, q.price && price ? [...q.k, price] : q.k, t);
}

function showToast(text) {
  const tst = uiq('.js-toast');
  tst.textContent = text;
  tst.hidden = false;
  tst.style.animation = 'none'; void tst.offsetWidth; tst.style.animation = '';
  clearTimeout(S.toastT);
  S.toastT = setTimeout(() => (tst.hidden = true), 3200);
}

function spawnHeart() {
  if (!S.running) return;
  const h = el('span', 'heart', pick(['❤️', '💖', '💗', '🧡', '💛']));
  h.style.setProperty('--dx', `${Math.round(Math.random() * 60 - 30)}px`);
  h.style.setProperty('--rot', `${Math.round(Math.random() * 40 - 20)}deg`);
  uiq('.js-hearts').append(h);
  setTimeout(() => h.remove(), 2600);
  S.likes += 1 + Math.floor(Math.random() * 4);
  S.heartsCount++;
  if (S.heartsCount % 10 === 0) S.engagement++;
  bind('likesK', fmtK(S.likes)); bind('likesTh', fmtTh(S.likes));
}

function spawnGift() {
  const GIFTS = [['🌹', 'กุหลาบ'], ['🎁', 'กล่องของขวัญ'], ['💎', 'เพชร'], ['🍦', 'ไอศกรีม'], ['🚀', 'จรวด']];
  const name = randomName();
  const [ico, label] = pick(GIFTS);
  const x = pick([1, 1, 3, 5, 10]);
  const g = el('div', 'gift');
  const txt = el('div', 'g-txt');
  txt.append(el('b', null, name.display), el('span', null, `ส่ง${label}`));
  g.append(el('span', 'g-av', initialOf(name.display)), txt, el('span', 'g-ico', ico), el('span', 'g-x', `x${x}`));
  S.gifters[name.display] = (S.gifters[name.display] || 0) + x;
  const top = Object.entries(S.gifters).sort((a, b) => b[1] - a[1]).slice(0, 2);
  uiq('.js-gifters').replaceChildren(...top.map(([n], i) => { const a = el('span', 'gav', initialOf(n)); a.append(el('i', null, String(i + 1))); return a; }));
  const box = uiq('.js-gifts');
  box.append(g);
  while (box.children.length > 2) box.firstElementChild.remove();
  setTimeout(() => g.remove(), 3500);
  S.gifts += x;
  S.engagement += x;
}

/* ---------------- missions, flash sales, rescue ---------------- */
function renderMissionChips() {
  const box = $('#missionChips');
  if (!box) return;
  box.replaceChildren(...(S.missions || []).map((m) => {
    const c = el('span', `mchip${m.done ? ' done' : ''}${m.failed ? ' failed' : ''}`);
    c.title = m.text;
    const val = m.flag || m.end ? (m.done ? '✓' : m.failed ? '✗' : m.end && !m.flag ? 'ตอนจบ' : '…') : `${Math.min(m.progress, m.target)}/${m.target}`;
    c.append(el('span', null, m.ico), el('span', 'mc-text', m.text), el('b', null, val));
    return c;
  }));
}

function updateMissions(t) {
  let changed = false;
  for (const m of S.missions || []) {
    if (m.done || m.failed) continue;
    if (m.id === 'nosilence' && silenceRun() >= 10) { m.failed = true; changed = true; continue; }
    if (m.id === 'clean' && S.violations.length) { m.failed = true; changed = true; continue; }
    if (m.end) continue;
    const v = missionValue(m);
    if (v !== m.progress) { m.progress = v; changed = true; }
    if (v >= m.target) {
      m.done = true;
      changed = true;
      sfx.cheer();
      confetti($('#fx'), 50);
      balloons($('#fx'), 8);
      cheer(`🎯 ภารกิจสำเร็จ! ${m.text}`, 'big');
      if (S.missions.every((x) => x.done || x.end)) setTimeout(() => S.running && showToast('🏅 ทำภารกิจระหว่างไลฟ์ครบแล้ว! รักษาฟอร์มจนจบ'), 3300);
    }
  }
  if (changed || Math.floor(t) % 5 === 0) renderMissionChips();
  nudgeMissions();
  checkMilestones();
}

// End-of-session missions (score, no long silence, no prohibited words) and the status change.
function finalizeMissions(result, m) {
  for (const x of S.missions || []) {
    if (x.done) continue;
    if (x.id === 'score') { x.progress = result.overall; x.done = result.overall >= x.target; }
    else if (x.id === 'nosilence') x.done = !x.failed && m.s10 === 0 && m.D >= 30;
    else if (x.id === 'clean') x.done = !x.failed && m.srOK && !m.violations.length;
    else { x.progress = missionValue(x); x.done = x.progress >= x.target; }
    if (!x.done) x.failed = true;
  }
  const doneN = (S.missions || []).filter((x) => x.done).length;
  const prev = lastRehearsal();
  return { doneN, total: (S.missions || []).length, score: result.overall, before: prev ? statusOf(prev.overall) : null, after: statusOf(result.overall) };
}

function updateSpecials(t) {
  const sp = S.flash;
  if (sp?.active) {
    const left = sp.end - t;
    if (sp.type === 'rescue') {
      if (t - lastMove('engage') < (t - sp.start) || t - lastMove('cta') < (t - sp.start) || S.P > 0.5) sp.success = true;
    } else if (sp.sold >= sp.target) sp.success = true;
    $('#specialNum').textContent = sp.type === 'flash' ? `${sp.sold}/${sp.target} · ${fmtTime(left)}` : fmtTime(left);
    $('#specialFill').style.width = sp.type === 'flash' ? pct(clamp(sp.sold / sp.target)) : pct(clamp(1 - left / sp.dur));
    if (left <= 0 || (sp.type === 'rescue' && sp.success)) {
      sp.active = false;
      S.lastSpecialEnd = t;
      S.specials.push({ type: sp.type, success: !!sp.success, sold: sp.sold, target: sp.target, start: sp.start });
      if (sp.type === 'flash' && sp.success) bigGift(4, t);
      $('#specialBox').hidden = true;
      showToast(sp.type === 'flash'
        ? (sp.success ? `⚡ แฟลชเซลสำเร็จ! ขายได้ ${sp.sold} ชิ้น` : `แฟลชเซลจบ ขายได้ ${sp.sold}/${sp.target}`)
        : (sp.success ? '👏 ดึงผู้ชมกลับมาได้!' : 'ผู้ชมยังไม่กลับมา ลองใหม่'));
      S.flash = null;
    }
    renderPinned();
    return;
  }
  if (t - S.lastSpecialEnd < 90) return;
  const price = num(pinned()?.price);
  if (t > 45 && S.goodStreak >= 15 && price > 0) {
    const target = clamp(Math.ceil(S.viewers * 0.04), 2, 30);
    S.flash = { type: 'flash', active: true, start: t, dur: 60, end: t + 60, price: Math.max(1, Math.round(price * 0.85)), target, sold: 0 };
    $('#specialBox').hidden = false;
    $('#specialBox').classList.remove('rescue');
    $('#specialIco').textContent = '⚡';
    $('#specialText').textContent = `แฟลชเซล! ประกาศราคา ฿${money(S.flash.price)} นับถอยหลัง ปิดให้ได้ ${target} ชิ้นใน 60 วิ`;
    showHint(`ผู้ชมกำลังสนุก! ประกาศแฟลชเซล ฿${money(S.flash.price)} แล้วนับถอยหลังเลย`, 'local');
  } else if (t > 30 && S.badStreak >= 12 && S.viewers > 2) {
    S.flash = { type: 'rescue', active: true, start: t, dur: 30, end: t + 30, sold: 0, target: 0 };
    $('#specialBox').hidden = false;
    $('#specialBox').classList.add('rescue');
    $('#specialIco').textContent = '🚨';
    $('#specialText').textContent = 'คนกำลังออก! ภายใน 30 วิ: ถามให้พิมพ์ตอบ แจกโค้ด หรือชวนกดตะกร้า';
  }
}

// Anonymous session summary for the admin dashboard (no transcript, no personal data).
function reportSession(data) {
  if (!S.sessionId) return;
  const body = JSON.stringify({ id: S.sessionId, ...data });
  // keepalive requests are capped at 64 KB; the end report with its review can be bigger
  fetch('/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: body.length < 60000 }).catch(() => {});
}

/* ---------------- AI director ---------------- */
const aiOn = () => aiAvailable && rehearsal() && !S.aiDisabled;

function maybeCallAi(t) {
  if (!aiOn() || S.aiBusy || t < 8 || t - S.aiLast < CONFIG.aiEverySec) return;
  const newText = S.finals.filter((f) => f.t >= S.aiTranscriptMark);
  // nothing new said and nobody watching: skip to save calls
  if (!newText.length && S.viewers < 5 && t - S.aiLast < CONFIG.aiEverySec * 2) return;
  callAi(t, newText);
}

async function callAi(t, newText) {
  S.aiBusy = true;
  S.aiLast = t;
  const rate = Math.min(1.1, S.viewers * 0.0024 * (0.35 + S.P));
  const w = S.timeline.slice(-15);
  const p = pinned();
  const movesSoFar = CHECKS.filter(([k]) => lastMove(k) > -Infinity).map(([k, l]) => `${l}${REPEATABLE.has(k) ? ` (ล่าสุด ${Math.round(t - lastMove(k))} วิที่แล้ว)` : ''}`).join(', ');
  const body = {
    session_id: S.sessionId,
    category: category().name,
    product: { name: p?.name, price: num(p?.price), orig: num(p?.orig) },
    facts: factsOf(p),
    others: products().filter((x) => x !== p).map((x) => x.name),
    screen: settings.skin, difficulty: settings.difficulty, elapsed: t,
    viewers: S.viewers, purchases: S.purchases,
    comment_budget: clamp(Math.round(rate * 18), 0, 6),
    mission: (S.missions || []).map((m) => `${m.text}${m.done ? ' ✓' : ''}`).join('; '),
    flash: S.flash?.active ? (S.flash.type === 'flash' ? `price ${S.flash.price} THB, sold ${S.flash.sold}/${S.flash.target}, ${Math.round(S.flash.end - t)}s left` : 'rescue challenge: viewers are leaving') : '',
    metrics: {
      talk: Math.round(avg(w.map((x) => x.talk)) * 100),
      energy: Math.round(avg(w.filter((x) => x.talk >= 0.3).map((x) => x.energy)) * 100),
      silence: silenceRun(),
      facing: (() => { const f = w.map((x) => x.facing).filter((v) => v != null); return f.length ? Math.round(avg(f) * 100) : '?'; })(),
    },
    moves_so_far: movesSoFar || 'none yet',
    open_questions: S.pending.filter((q) => !q.answered && t - q.t < 60).map((q) => ({ id: q.id, text: q.text, age: Math.round(t - q.t) })),
    recent_comments: S.chat.slice(-10),
    check_rules: rulesOn(),
    rival_platforms: RIVAL_PLATFORMS[settings.skin],
    transcript_earlier: S.finals.filter((f) => f.t < S.aiTranscriptMark && t - f.t < 120).map((f) => f.text).join(' '),
    transcript_latest: newText.map((f) => f.text).join(' '),
    not_said_yet: notSaidYet().slice(0, 8),
    name_last_said_sec_ago: S.lastNameAt == null ? Math.round(t) : Math.round(t - S.lastNameAt),
    shop: settings.host.trim(),
  };
  S.aiTranscriptMark = t;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch('/api/live', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const out = await r.json();
    if (!S.running) return;
    const now = elapsed();
    S.aiCalls++;
    S.aiFails = 0;
    S.aiQueue.push(...(out.comments || []).map((c) => ({ ...c, expires: now + 30 })));
    for (const id of out.answered_question_ids || []) { const q = S.pending.find((x) => x.id === id); if (q) markAnswered(q, now); }
    if (body.transcript_latest.trim()) for (const [k, v] of Object.entries(out.moves || {})) if (v) recordMove(k, now);
    if (rulesOn() && body.transcript_latest.trim()) {
      for (const v of out.violations || []) {
        const rule = RULE_BY_ID[v.rule];
        if (rule && v.quote) registerViolation({ ...rule, severity: v.severity === 2 ? 2 : 1 }, v.quote, v.quote, now, 'ai');
      }
    }
    for (let i = 0; i < (out.purchases | 0); i++) S.aiPurchases.push(now + 1 + Math.random() * 12);
    S.aiPurchases.sort((a, b) => a - b);
    S.Pai = clamp((Number(out.window_score) || 0) / 10);
    S.PaiAt = now;
    if (out.hint && silenceRun() < 4) showHint(out.hint, 'ai');
    sensor('ai', 'ok');
  } catch (e) {
    console.warn('AI live call failed', e);
    S.aiFails++;
    if (S.aiFails >= 3) { S.aiDisabled = true; sensor('ai', 'off'); $('#aiLiveNote').textContent = 'AI ไม่ตอบ เปลี่ยนเป็นโหมดออฟไลน์'; }
  } finally {
    clearTimeout(timer);
    S.aiBusy = false;
  }
}

function updateSide() {
  $('#moodFill').style.width = pct(S.P || 0);
  const stats = $('#liveStats');
  if (!stats) return;
  const T = S.timeline || [];
  const answered = (S.pending || []).filter((q) => q.answered).length;
  const rows = [
    ['เวลา', fmtTime(elapsed())],
    ['พูดต่อเนื่อง', T.length ? pct(avg(T.map((x) => x.talk))) : '-'],
  ];
  if (rehearsal()) rows.push(['ผู้ชม (สูงสุด)', `${S.viewers || 0} (${S.peakViewers || 0})`], ['ยอดสั่งซื้อ', String(S.purchases || 0)], ['ตอบคำถาม', `${answered}/${(S.pending || []).length}`], ['คอมเมนต์', String(S.comments || 0)]);
  stats.replaceChildren(...rows.flatMap(([k, v]) => [el('dt', null, k), el('dd', null, v)]));
}

/* ---------------- end + scoring ---------------- */
async function endSession() {
  if (!S.running) return;
  S.running = false;
  S.listening = false;
  clearInterval(S.timerId);
  music.set(0);
  $('#hypeTag').hidden = true;
  cancelAnimationFrame(S.tpRaf);
  $('#endModal').hidden = true;
  $('#processing').hidden = false;
  $('#processingText').textContent = 'กำลังสรุปผล...';
  try { S.rec?.stop(); } catch { /* not running */ }
  if (S.flash?.active) S.specials.push({ type: S.flash.type, success: !!S.flash.success, sold: S.flash.sold, target: S.flash.target, start: S.flash.start });
  const blob = settings.record ? await stopRecording() : null;
  stopMedia();
  const metrics = computeMetrics();
  let ai = null;
  if (aiAvailable && metrics.srOK && metrics.chars > 40) {
    $('#processingText').textContent = 'โค้ช AI กำลังให้คะแนน (ไม่เกิน 1 นาที)...';
    ai = await requestReport(metrics);
  }
  const result = computeScore(metrics, ai);
  S.missionResult = rehearsal() ? finalizeMissions(result, metrics) : null;
  const weakest = [...result.crit].filter((c) => c.score != null).sort((a, b) => a.score - b.score)[0];
  const review = buildReview(result, metrics, ai);
  saveReview(review);
  reportSession({
    phase: 'end', duration_sec: metrics.D, score: result.overall, score_source: result.source, peak_viewers: metrics.viewers.peak,
    purchases: metrics.purchases, questions: metrics.asked, answered: metrics.answered, violations: metrics.violations.length, suspended: !!metrics.suspended,
    stt: metrics.srOK ? S.stt : 'none',
    items: S.sales?.items || 0, sales_thb: Math.round(S.sales?.thb || 0),
    missions_done: S.missionResult?.doneN ?? null, missions_total: S.missionResult?.total ?? null,
    advice: { headline: ai?.summary || '', fixes: fixesFor(result, ai).map((f) => f.title), strengths: ai?.strengths || [], weakest: weakest?.name || '', product: pinned()?.name || '', crit: review.critScores },
    review: authOn && account ? review : undefined,
  });
  if (blob) saveRecording(blob, result, metrics);
  setTimeout(refreshAccount, 1500);
  saveHistory(result, review);
  renderResult(result, metrics, ai, blob);
  $('#processing').hidden = true;
  showScreen('result');
}

function computeMetrics() {
  const T = S.timeline || [];
  const D = Math.max(1, T.length);
  const mins = D / 60;
  const talking = T.filter((x) => x.talk >= 0.3);
  const talk = avg(T.map((x) => x.talk));
  const eAvg = avg(talking.map((x) => x.energy));
  const eStd = Math.sqrt(avg(talking.map((x) => (x.energy - eAvg) ** 2)));
  let longest = { len: 0, start: 0 }, run = 0, s10 = 0, s30 = 0;
  const closeRun = () => { if (run >= 10) s10++; if (run >= 30) s30++; };
  T.forEach((x, i) => {
    if (x.talk < 0.2) { run++; if (run > longest.len) longest = { len: run, start: i - run + 1 }; }
    else { closeRun(); run = 0; }
  });
  closeRun();
  const firstIdx = T.findIndex((x) => x.talk >= 0.3);
  const fv = T.map((x) => x.facing).filter((v) => v != null);
  const faceMeasured = fv.length >= D * 0.5;
  const text = (S.finals || []).map((f) => f.text).join(' ');
  const chars = text.replace(/\s/g, '').length;
  const moveCount = Object.fromEntries(CHECKS.map(([k]) => [k, (S.moves?.[k] || []).length]));
  const questions = (S.pending || []).map((q) => ({ t: fmtTime(q.t), text: q.text, answered: q.answered }));
  const vl = S.viewerLog || [];
  return {
    D, mins, talk, eAvg, eStd, longest, s10, s30,
    first: firstIdx < 0 ? D : firstIdx,
    e10: avg(T.slice(0, 10).filter((x) => x.talk >= 0.3).map((x) => x.energy)),
    faceMeasured,
    facing: avg(fv),
    smile: avg(T.map((x) => x.smile).filter((v) => v != null)),
    seen: avg(T.map((x) => x.seen).filter((v) => v != null)),
    text, chars, charsPm: chars / mins,
    srOK: (S.srResults || 0) > 0,
    fillers: S.fillers || 0, fpm: (S.fillers || 0) / mins,
    moves: moveCount, greetEarly: (S.moves?.greet || []).some((x) => x < 30),
    anchor: /ปกติ|จากราคา|เต็ม/.test(text),
    questions, asked: questions.length, answered: questions.filter((q) => q.answered).length,
    shoutouts: S.shoutouts || 0,
    viewers: { start: vl[0] ?? (rehearsal() ? DIFF[settings.difficulty].start : 0), peak: S.peakViewers || 0, end: S.viewers || 0 },
    purchases: S.purchases || 0,
    specials: S.specials || [],
    missions: S.missions || [],
    hints: S.hints || [],
    violations: S.violations || [],
    strikes: S.strikes || 0,
    suspended: S.suspended,
  };
}

async function requestReport(m) {
  const lines = (S.finals || []).map((f) => `[${fmtTime(f.t)}] ${f.text}`);
  let transcript = lines.join('\n');
  if (transcript.length > 15000) transcript = `${transcript.slice(0, 4500)}\n...(ตัดช่วงกลาง)...\n${transcript.slice(-10000)}`;
  const body = {
    session_id: S.sessionId,
    mode: settings.mode, screen: settings.skin, difficulty: settings.difficulty, duration: m.D,
    category: category().name,
    products: products().map((p) => ({ name: p.name, price: num(p.price), orig: num(p.orig), facts: factsOf(p).slice(0, 500) })),
    metrics: {
      talk: Math.round(m.talk * 100), energy: Math.round(m.eAvg * 100), longest_silence: m.longest.len,
      silences10: m.s10, silences30: m.s30, first_speech: m.first,
      facing: m.faceMeasured ? Math.round(m.facing * 100) : '?', smile: m.faceMeasured ? Math.round(m.smile * 100) : '?',
      fillers_pm: m.fpm.toFixed(1), chars_pm: Math.round(m.charsPm),
    },
    viewers: m.viewers, purchases: m.purchases,
    mission: m.missions.length ? m.missions.map((x) => `${x.text}: ${x.done ? 'done' : 'not yet'}`).join('; ') : 'none (pre-record live)',
    specials: m.specials.map((s) => s.type === 'flash' ? `flash sale at ${fmtTime(s.start)}: sold ${s.sold}/${s.target}` : `rescue at ${fmtTime(s.start)}: ${s.success ? 'recovered' : 'failed'}`).join('; '),
    questions: m.questions,
    violations: m.violations.map((v) => ({ t: fmtTime(v.t), quote: v.word, rule: v.label })),
    suspended: !!m.suspended,
    transcript,
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  try {
    const r = await fetch('/api/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } catch (e) {
    console.warn('AI report failed', e);
    return null;
  } finally { clearTimeout(timer); }
}

function computeScore(m, ai) {
  const obj = {};
  // objective parts
  const hookObj = (m.first <= 2 ? 4 : m.first <= 5 ? 2.5 : m.first <= 10 ? 1 : 0) + clamp(m.e10 / 0.55 * 3, 0, 3) + (m.greetEarly ? 3 : 0);
  const energyPts = clamp(m.eAvg / 0.55 * 3 + Math.min(1, m.eStd * 8), 0, 4);
  const flowPts = clamp(m.talk / 0.7 * 3 - m.s10 * 0.5, 0, 3);
  const presencePts = m.faceMeasured ? clamp((m.facing - 0.3) / 0.6 * 2.2 + m.smile / 0.35 * 0.8, 0, 3) * clamp(m.seen / 0.8) : 1.2;
  const fillerPen = m.srOK ? (m.fpm > 6 ? 2 : m.fpm > 3 ? 1 : 0) : 0;
  obj.delivery = clamp(energyPts + flowPts + presencePts - fillerPen, 0, 10);
  const engageObj = m.asked > 0
    ? clamp(m.answered / m.asked * 7 + Math.min(2, m.shoutouts) + (m.moves.engage ? 1 : 0), 0, 10)
    : clamp(Math.min(5, m.moves.engage * 2) + Math.min(2, m.shoutouts), 0, 10);
  const ctaRate = m.moves.cta / Math.max(1, m.mins);
  const closeObj = clamp(Math.min(6, ctaRate / 0.4 * 6) + Math.min(4, m.purchases / Math.max(1, m.viewers.peak * 0.05) * 4), 0, 10);

  const scores = {};
  const reasons = {};
  const quotes = {};
  const source = ai ? 'ai' : m.srOK ? 'offline' : 'none';
  if (ai) {
    const a = (k) => ai.criteria?.[k]?.score ?? 0;
    scores.hook = 0.5 * a('hook') + 0.5 * hookObj;
    scores.pitch = a('pitch');
    scores.trust = a('trust');
    scores.offer = a('offer');
    scores.close = 0.7 * a('close') + 0.3 * closeObj;
    scores.engage = m.asked > 0 ? 0.6 * engageObj + 0.4 * a('engage') : a('engage');
    for (const k of ['hook', 'pitch', 'trust', 'offer', 'close', 'engage']) { reasons[k] = ai.criteria?.[k]?.reason || ''; quotes[k] = ai.criteria?.[k]?.quote || ''; }
  } else if (m.srOK) {
    // offline: keyword evidence only, so content scores are capped at 6/10
    scores.hook = Math.min(8, hookObj);
    scores.pitch = Math.min(6, m.moves.benefit * 1.5 + m.moves.demo * 1.5);
    scores.trust = Math.max(0, Math.min(6, m.moves.proof * 2) - m.violations.length * 2);
    scores.offer = Math.min(6, (m.moves.price ? 2 : 0) + Math.min(2, m.moves.urgency) + (m.anchor ? 1.5 : 0) + m.specials.filter((s) => s.type === 'flash' && s.success).length);
    scores.close = Math.min(6, closeObj);
    scores.engage = Math.min(8, engageObj);
    reasons.hook = `เริ่มพูดวินาทีที่ ${m.first}${m.greetEarly ? ' และทักทายผู้ชม' : ' แต่ยังไม่ทักทายผู้ชม'}`;
    reasons.pitch = `พูดถึงจุดเด่น ${m.moves.benefit} ครั้ง โชว์สินค้า ${m.moves.demo} ครั้ง`;
    reasons.trust = `อ้างรีวิว/ความน่าเชื่อ ${m.moves.proof} ครั้ง`;
    reasons.offer = `${m.moves.price ? 'บอกราคาแล้ว' : 'ยังไม่บอกราคา'} · เร่งให้ซื้อ ${m.moves.urgency} ครั้ง${m.anchor ? ' · เทียบราคาปกติ' : ''}`;
    reasons.close = `ชวนซื้อ ${m.moves.cta} ครั้งใน ${m.mins.toFixed(1)} นาที · ยอดสั่งซื้อ ${m.purchases}`;
    reasons.engage = m.asked ? `ตอบคำถาม ${m.answered}/${m.asked} ข้อ · เรียกชื่อผู้ชม ${m.shoutouts} ครั้ง` : `ชวนผู้ชมคุย ${m.moves.engage} ครั้ง`;
  } else {
    scores.hook = Math.min(5, hookObj);
    for (const k of ['pitch', 'trust', 'offer', 'close', 'engage']) scores[k] = null;
    reasons.hook = `เริ่มส่งเสียงวินาทีที่ ${m.first}`;
  }
  scores.delivery = obj.delivery;
  reasons.delivery = `พูด ${pct(m.talk)} ของเวลา · พลังเสียง ${pct(m.eAvg)} · เงียบนานสุด ${m.longest.len} วิ${m.faceMeasured ? ` · มองกล้อง ${pct(m.facing)}` : ''}${m.srOK ? ` · คำฟุ่มเฟือย ${m.fillers} ครั้ง` : ''}`;

  // weighted total; unmeasured criteria count as zero (you can't get points for what wasn't heard)
  let raw = 0;
  for (const c of CRITERIA) raw += ((scores[c.key] ?? 0) / 10) * c.weight;
  raw = Math.round(raw);

  // honesty gates
  const caps = [];
  let cap = 100, penalty = 0;
  const addCap = (v, why) => { caps.push(why); cap = Math.min(cap, v); };
  if (!m.srOK) addCap(30, SR ? 'ระบบไม่ได้ยินคำพูดของคุณเลย จึงประเมินเนื้อหาการขายไม่ได้ (ลองพูดใกล้ไมค์ และใช้ Chrome)' : 'เบราว์เซอร์นี้ถอดเสียงภาษาไทยไม่ได้ จึงประเมินเนื้อหาการขายไม่ได้ (แนะนำ Chrome)');
  if (m.D < 45) addCap(40, 'ไลฟ์สั้นไม่ถึง 45 วินาที ข้อมูลไม่พอให้ประเมินเต็มที่');
  if (m.srOK && m.charsPm < 120) addCap(30, `พูดน้อยมาก (ประมาณ ${Math.round(m.charsPm)} ตัวอักษรต่อนาที ไลฟ์ขายทั่วไปพูด 400+)`);
  if (m.talk < 0.35) addCap(45, `พูดแค่ ${pct(m.talk)} ของเวลา ที่เหลือเงียบ`);
  if (m.srOK && !m.moves.price) addCap(60, 'ไม่ได้บอกราคาเลย');
  if (m.srOK && !m.moves.cta) addCap(60, 'ไม่ได้ชวนกดตะกร้าหรือชวนซื้อเลย');
  if (m.suspended) addCap(25, `ไลฟ์ถูกระงับเพราะผิดกฎแพลตฟอร์มครบ ${CONFIG.strikeLimit} ครั้ง`);
  if (m.violations.length) {
    const p = Math.min(30, m.strikes * 5);
    penalty += p;
    caps.push(`พูดคำต้องห้ามหรืออ้างเกินจริง ${m.violations.length} ครั้ง (หัก ${p} คะแนน)`);
  }
  if (m.s30) { penalty += Math.min(20, m.s30 * 5); caps.push(`เงียบเกิน 30 วินาที ${m.s30} ครั้ง (หัก ${Math.min(20, m.s30 * 5)} คะแนน)`); }
  const overall = clamp(Math.min(raw, cap) - penalty, 0, 100);

  const crit = CRITERIA.map((c) => ({ ...c, score: scores[c.key] == null ? null : Math.round(scores[c.key] * 10) / 10, reason: reasons[c.key] || '', quote: quotes[c.key] || '' }));
  return { overall: Math.round(overall), raw, caps, crit, source, duration: m.D };
}

function gradeOf(n) {
  return n >= 90 ? 'A+' : n >= 85 ? 'A' : n >= 80 ? 'B+' : n >= 70 ? 'B' : n >= 60 ? 'C+' : n >= 50 ? 'C' : n >= 40 ? 'D' : 'F';
}

function saveHistory(r, rv) {
  const hist = store.get('pl.history', []);
  S.prev = [...hist].reverse().find((h) => h.mode === settings.mode) || null;
  hist.push({ ts: rv?.ts || Date.now(), rid: rv?.id || null, crit: rv?.critScores || null, mode: settings.mode, overall: r.overall, dur: r.duration, min: rehearsal() ? settings.minutes : null, missions: S.missionResult?.doneN ?? null, items: S.sales?.items || 0, sales: Math.round(S.sales?.thb || 0) });
  store.set('pl.history', hist.slice(-60));
  pushProgress();
}

const LOCAL_FIX = {
  hook: ['เปิดไลฟ์ให้ดึงคนตั้งแต่ 3 วินาทีแรก', (p) => `วันนี้${p.name}เหลือแค่ ${money(num(p.price))} บาท ใครเพิ่งเข้ามากดหัวใจรอเลย!`],
  pitch: ['บอกจุดเด่นให้เจาะจง เชื่อมกับปัญหาลูกค้า', (p) => category().pitch.replace('{name}', p.name)],
  trust: ['เพิ่มความน่าเชื่อถือด้วยรีวิวหรือยอดขาย', () => 'ตัวนี้ขายไปแล้วกว่า 1,000 ชิ้น รีวิวลูกค้าบอกว่า...'],
  offer: ['บอกราคาให้ชัด เทียบราคาปกติ และเร่งด้วยเวลา/จำนวน', (p) => `ปกติ ${money(num(p.orig) || num(p.price) * 2)} บาท ในไลฟ์นี้เหลือ ${money(num(p.price))} บาท อีก 5 นาทีหมดโปรนะคะ`],
  close: ['ชวนกดตะกร้าซ้ำทุก 2–3 นาที บอกว่ากดตรงไหน', () => 'กดตะกร้าสีส้มด้านล่าง เลือกเบอร์ 1 ได้เลยค่ะ นับถอยหลัง 3 2 1!'],
  engage: ['อ่านคอมเมนต์ออกเสียงพร้อมชื่อ แล้วตอบทันที', () => 'คุณมิ้นท์ถามว่าส่งฟรีไหม ส่งฟรีทั่วประเทศค่ะ! ใครอยากได้พิมพ์ 1'],
  delivery: ['พูดให้มีพลังและต่อเนื่อง ไม่ปล่อยให้เงียบ', () => 'เตรียมเรื่องสำรอง 3 เรื่อง: รีวิว วิธีใช้ เปรียบเทียบ'],
};

function renderResult(r, m, ai, blob) {
  $('#resMeta').textContent = `${settings.mode === 'live' ? 'ไลฟ์จริง (อัดล่วงหน้า)' : 'ซ้อม'} · ${category().name} · ${fmtTime(r.duration)} · ${new Date().toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}`;
  $('#overall').textContent = r.overall;
  $('#grade').textContent = gradeOf(r.overall);
  $('#headline').textContent = r.overall >= 85 ? 'ระดับมือโปร พร้อมไลฟ์จริงแล้ว'
    : r.overall >= 70 ? 'ดีมาก เก็บรายละเอียดอีกนิด'
      : r.overall >= 50 ? 'มาถูกทางแล้ว ยังขาดหลายจุดที่ทำให้ปิดการขายได้'
        : r.overall >= 30 ? 'ยังต้องฝึกพื้นฐานการขาย ดู 3 ข้อด้านล่างก่อน'
          : 'เพิ่งเริ่มต้น ลองพูดต่อเนื่องและบอกราคาให้ชัดก่อน';
  renderMissionResult();
  renderSales(m);
  renderProTips(r, m);
  renderFeatures(m);
  $('#deltaText').textContent = S.prev
    ? (r.overall - S.prev.overall >= 0 ? `ดีขึ้น +${r.overall - S.prev.overall} จากครั้งก่อน` : `ลดลง ${r.overall - S.prev.overall} จากครั้งก่อน`)
    : 'ครั้งแรกในโหมดนี้ เริ่มเก็บสถิติแล้ว';
  const ring = $('#ringFg');
  ring.style.strokeDashoffset = '326.73';
  requestAnimationFrame(() => requestAnimationFrame(() => (ring.style.strokeDashoffset = String(326.73 * (1 - r.overall / 100)))));

  $('#capsCard').hidden = !r.caps.length;
  $('#capsList').replaceChildren(...r.caps.map((c) => el('li', null, c)));
  $('#scoreSource').textContent = r.source === 'ai' ? 'ให้คะแนนโดยโค้ช AI จากคำพูดจริงของคุณ รวมกับค่าที่วัดได้ (เสียง ใบหน้า การตอบคอมเมนต์)'
    : r.source === 'offline' ? 'โหมดออฟไลน์: ให้คะแนนจากคำสำคัญที่ระบบได้ยิน (คะแนนเนื้อหาสูงสุด 6/10) เปิด AI เพื่อการประเมินที่ละเอียดกว่า'
      : 'ระบบไม่ได้ยินคำพูด ประเมินได้แค่เสียงและบุคลิก';

  const list = $('#critList');
  list.replaceChildren();
  r.crit.forEach((c) => {
    const li = el('li', c.score == null ? 'na' : c.score < 4 ? 'lo' : c.score < 7 ? 'mid' : 'hi');
    const pts = c.score == null ? null : Math.round(c.score / 10 * c.weight * 10) / 10;
    li.append(el('span', 'c-name', c.name), el('span', 'c-score', pts == null ? `ไม่ได้วัด · 0/${c.weight}` : `${pts}/${c.weight}`));
    const bar = el('div', 'bar');
    const fill = el('i');
    fill.style.width = c.score == null ? '0%' : `${c.score * 10}%`;
    bar.append(fill);
    li.append(bar, el('small', null, c.reason || ''));
    if (c.quote) li.append(el('span', 'quote', `“${c.quote}”`));
    list.append(li);
  });

  $('#aiCard').hidden = !ai;
  if (ai) {
    $('#aiSummary').textContent = ai.summary || '';
    $('#aiStrengths').replaceChildren(...(ai.strengths || []).map((s) => el('li', null, s)));
    $('#aiStrengthsWrap').hidden = !(ai.strengths || []).length;
    $('#aiHook').textContent = ai.better_hook || '';
    $('#aiHookWrap').hidden = !ai.better_hook;
  }

  const fl = $('#fixList');
  fl.replaceChildren();
  const p = products()[0] || { name: 'สินค้า', price: 0, orig: 0 };
  const fixes = fixesFor(r, ai, p);
  if (!fixes.length) fl.append(el('li', null, 'ทุกด้านอยู่ในเกณฑ์ดีมาก ลองความยากระดับ “ยาก” ในรอบหน้า'));
  fixes.slice(0, 3).forEach((f) => {
    const li = el('li');
    li.append(el('b', null, f.title));
    if (f.why) li.append(el('p', null, f.why));
    if (f.say_this) li.append(el('blockquote', 'say', `ลองพูด: “${f.say_this}”`));
    fl.append(li);
  });

  const out = $('#outcomes');
  const rows = [['ผู้ชมสูงสุด', String(m.viewers.peak)], ['ผู้ชมตอนจบ', String(m.viewers.end)], ['ยอดสั่งซื้อ', String(m.purchases)], ['ตอบคำถาม', `${m.answered}/${m.asked}`]];
  if (!rehearsal()) rows.splice(0, 4, ['ความยาว', fmtTime(m.D)], ['พูดต่อเนื่อง', pct(m.talk)]);
  out.replaceChildren(...rows.map(([k, v]) => { const d = el('div'); d.append(el('dt', null, k), el('dd', null, v)); return d; }));
  const sp = $('#specialsList');
  const items = [];
  m.specials.forEach((s) => items.push(s.type === 'flash'
    ? `${s.success ? '⚡✅' : '⚡❌'} แฟลชเซลนาทีที่ ${fmtTime(s.start)}: ขายได้ ${s.sold}/${s.target} ชิ้น`
    : `${s.success ? '🚨✅' : '🚨❌'} ช่วงคนออก นาทีที่ ${fmtTime(s.start)}: ${s.success ? 'ดึงผู้ชมกลับมาได้' : 'ดึงกลับไม่ได้'}`));
  sp.replaceChildren(...items.map((t) => el('li', null, t)));

  const vl = $('#violationList');
  if (settings.skin !== 'tiktok') vl.replaceChildren(el('li', 'ok', 'หน้าจอแบบ Shopee Live ไม่มีการตรวจคำต้องห้าม'));
  else if (!settings.strict) vl.replaceChildren(el('li', 'ok', 'ปิดการตรวจคำต้องห้ามไว้ในรอบนี้'));
  else if (!m.srOK) vl.replaceChildren(el('li', 'ok', 'ระบบไม่ได้ยินคำพูด จึงตรวจคำต้องห้ามไม่ได้'));
  else if (!m.violations.length) vl.replaceChildren(el('li', 'ok', '✅ ไม่พบคำต้องห้ามหรือการอ้างเกินจริง'));
  else vl.replaceChildren(...m.violations.map((v) => {
    const li = el('li', `sev${v.severity}`);
    const head = el('span', 'v-head');
    head.append(el('span', 'v-time', fmtTime(v.t)), document.createTextNode(`“${v.word}” · ${v.label}${v.severity === 2 ? ' (ร้ายแรง)' : ''}`));
    li.append(head);
    if (v.text && v.text !== v.word) li.append(el('span', 'v-text', `ประโยคที่พูด: ${v.text}`));
    li.append(el('span', 'v-fix', `ควรพูดแทน: ${v.fix}`));
    return li;
  }));
  if (m.suspended) vl.prepend(el('li', '', `🚫 ไลฟ์ถูกตัดที่นาที ${fmtTime(m.suspended.t)}`));

  renderChart();

  const vc = $('#videoCard');
  const old = $('#playback').src;
  if (old && old.startsWith('blob:')) URL.revokeObjectURL(old);
  if (blob) {
    vc.hidden = false;
    const url = URL.createObjectURL(blob);
    $('#playback').src = url;
    const isMp4 = blob.type.includes('mp4');
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
    const a = $('#downloadBtn');
    a.href = url;
    a.download = `promptlive-${stamp}.${isMp4 ? 'mp4' : 'webm'}`;
    $('#formatNote').textContent = isMp4
      ? `ไฟล์ MP4 ขนาด ${(blob.size / 1048576).toFixed(1)} MB โพสต์ได้ทันที`
      : `ไฟล์ WebM ขนาด ${(blob.size / 1048576).toFixed(1)} MB · บางแอปต้องแปลงเป็น MP4 ก่อนโพสต์`;
  } else vc.hidden = true;

  const ft = $('#finalTranscript');
  ft.replaceChildren();
  if (!S.finals.length) ft.append(el('span', 'muted', SR ? 'ไม่ได้ยินข้อความ' : 'เบราว์เซอร์นี้ยังถอดเสียงไม่ได้'));
  S.finals.forEach((f) => {
    const pEl = el('p');
    pEl.append(el('time', null, fmtTime(f.t)), document.createTextNode(f.text));
    ft.append(pEl);
  });
}

// Which of the planned selling points the host actually said (for information; not part of the score).
function featureCoverage(text) {
  const T = String(text || '').toLowerCase().replace(/\s+/g, '');
  return products().flatMap((p) => (infoOf(p)?.points || []).map((pt) => {
    const toks = pt.toLowerCase().split(/[\s,./()“”"!]+/).filter((x) => x.length >= 2);
    const hit = toks.filter((x) => T.includes(x)).length;
    return { product: p.name, point: pt, said: toks.length > 0 && hit / toks.length >= 0.5 };
  }));
}
function renderFeatures(m) {
  const list = featureCoverage(m.text);
  const card = $('#featuresCard');
  card.hidden = !list.length;
  if (!list.length) return;
  const said = list.filter((x) => x.said).length;
  $('#featuresHead').textContent = `พูดถึงจุดเด่นที่เตรียมไว้ ${said}/${list.length} ข้อ`;
  $('#featuresList').replaceChildren(...list.map((x) => {
    const li = el('li', x.said ? 'done' : 'failed');
    li.append(el('span', null, x.said ? '✅' : '⬜'), document.createTextNode(` ${x.point}`), el('small', null, ` · ${x.product}`));
    return li;
  }));
}

function fixesFor(r, ai, p = products()[0] || { name: 'สินค้า', price: 0, orig: 0 }) {
  return ai?.fixes?.length ? ai.fixes : [...r.crit].filter((c) => c.score == null || c.score < 8)
    .sort((a, b) => ((a.score ?? 0) / 10 * a.weight - a.weight) - ((b.score ?? 0) / 10 * b.weight - b.weight)).slice(0, 3)
    .map((c) => ({ title: LOCAL_FIX[c.key][0], why: c.reason, say_this: LOCAL_FIX[c.key][1](p) }));
}

// How much the host sold in this rehearsal (simulated viewers, real prices).
function renderSales(m) {
  const card = $('#salesCard');
  card.hidden = !rehearsal();
  if (!rehearsal()) return;
  const sl = S.sales || { items: 0, thb: 0, by: {} };
  const mins = Math.max(1, (m.D || 60) / 60);
  $('#salesHead').textContent = sl.items ? `ขายได้ ${num(sl.items).toLocaleString()} ชิ้น · ฿${money(Math.round(sl.thb))}` : 'ยังไม่มีคนซื้อในรอบนี้';
  const rows = Object.entries(sl.by).sort((a, b) => b[1].thb - a[1].thb).map(([n, v]) => {
    const li = el('li');
    li.append(el('b', null, n), el('span', null, `${v.qty} ชิ้น · ฿${money(Math.round(v.thb))}`));
    return li;
  });
  $('#salesList').replaceChildren(...rows);
  const gifts = S.bigGifts || [];
  const extra = [
    `เฉลี่ย ฿${money(Math.round(sl.thb / mins))} ต่อนาที · ผู้ชมสูงสุด ${S.peakViewers || 0} คน · อัตราซื้อ ${S.peakViewers ? Math.round((sl.items / S.peakViewers) * 100) : 0}%`,
    `ของขวัญที่ได้: ${S.gifts || 0} เหรียญ${gifts.length ? ` · สติกเกอร์ใหญ่ ${gifts.map((g) => g.ico).join(' ')}` : ''} · คอมโบหัวใจสูงสุด x${S.maxCombo || 0}`,
  ];
  $('#salesNote').textContent = sl.items ? extra.join('\n') : `${extra[1]}\nลองบอกราคาให้ชัด แล้วชวนกดตะกร้าทุก 2-3 นาที`;
}

function renderProTips(r, m) {
  const card = $('#proCard');
  const weak = [...r.crit].filter((c) => c.score != null).sort((a, b) => a.score / 10 - b.score / 10)[0];
  const areas = [...r.crit].filter((c) => c.score != null).sort((a, b) => (a.score - b.score)).slice(0, 3).map((c) => c.key);
  const used = new Set();
  const tips = [];
  for (const a of areas) {
    const t = PRO_TIPS.find((x) => x.area === a && !used.has(x.key));
    if (t) { used.add(t.key); tips.push(t); }
  }
  if (tips.length < 3) PRO_TIPS.filter((x) => !used.has(x.key) && ['cycle3', 'recap', 'ladder'].includes(x.key)).slice(0, 3 - tips.length).forEach((x) => tips.push(x));
  const p = pinned() || products()[0];
  const vals = { name: shortName(p), price: money(num(p?.price)), orig: money(num(p?.orig) || num(p?.price)) };
  $('#proTips').replaceChildren(...tips.map((x) => {
    const li = el('li');
    li.append(el('b', null, x.title), el('p', null, x.how), el('blockquote', 'say', `ลองพูด: “${fillTip(x.line, vals)}”`));
    return li;
  }));
  const seen = [];
  if (m.s10 > 0 || m.first > 5) seen.push('deadair');
  if (!m.moves.demo) seen.push('nodemo');
  if ((m.moves.price || 0) <= 1 && m.D > 150) seen.push('priceonce');
  if (m.violations.some((v) => ['medical', 'absolute', 'result'].includes(v.rule))) seen.push('overclaim');
  if (m.asked >= 2 && m.answered < m.asked / 2) seen.push('ignorechat');
  if (m.violations.some((v) => v.rule === 'offplatform')) seen.push('offplatform');
  const mist = MISTAKES.filter((x) => seen.includes(x.key));
  $('#proMistakes').replaceChildren(...mist.map((x) => { const li = el('li'); li.append(el('b', null, `⚠️ ${x.title}`), el('span', null, ` → ${x.fix}`)); return li; }));
  $('#proMistakesWrap').hidden = !mist.length;
  $('#proIntro').textContent = weak ? `เลือกจากด้านที่ได้คะแนนน้อยสุด (${weak.name}) — เทคนิคที่นักไลฟ์มืออาชีพใช้จริง` : 'เทคนิคที่นักไลฟ์มืออาชีพใช้จริง';
  card.hidden = false;
}

function renderMissionResult() {
  const card = $('#missionsCard');
  const mr = S.missionResult;
  card.hidden = !mr;
  if (!mr) return;
  const st = $('#statusResult');
  st.replaceChildren(el('span', 'sr-ico', mr.after.ico), el('b', null, mr.after.name));
  const up = mr.before && mr.after.min > mr.before.min, down = mr.before && mr.after.min < mr.before.min;
  const nx = nextStatus(mr.score);
  $('#statusNote').textContent = `คะแนน ${mr.score}/100 · ${!mr.before ? 'สถานะแรกของคุณ!' : up ? `เลื่อนขึ้นจาก “${mr.before.name}” 🎉` : down ? `ลดลงจาก “${mr.before.name}” รอบหน้าเอาคืน!` : 'สถานะเท่าเดิม'}${nx ? ` · ได้ ${nx.min}+ เพื่อเป็น “${nx.name}”` : ''}`;
  $$('#missionsCard .ladder').forEach((x) => x.remove());
  $('#statusResult').after(statusLadder(mr.after));
  if (up || !mr.before) setTimeout(() => { sfxInit(); sfx.cheer(); confetti($('#fxPage'), 120); balloons($('#fxPage'), 18); }, 600);
  $('#missionsList').replaceChildren(...S.missions.map((x) => {
    const li = el('li', x.done ? 'done' : 'failed');
    const val = x.flag ? '' : x.id === 'score' ? ` (${x.progress}%)` : ` (${Math.min(x.progress, x.target)}/${x.target})`;
    li.append(el('span', null, x.done ? '✅' : '❌'), document.createTextNode(` ${x.ico} ${x.text}${val}`));
    return li;
  }));
  $('#missionsVerdict').textContent = mr.doneN === mr.total ? `🏅 ครบทุกภารกิจ ${mr.doneN}/${mr.total}!` : `ทำได้ ${mr.doneN}/${mr.total} ภารกิจ`;
  $('#stageNote').textContent = mr.doneN === mr.total ? 'ลองเพิ่มเวลาไลฟ์รอบหน้า เพื่อเจอภารกิจและชาเลนจ์มากขึ้น' : 'รอบหน้าภารกิจจะสุ่มใหม่ ลองโฟกัสข้อที่ใกล้สำเร็จที่สุดก่อน';
}

function smooth(arr, k) { return arr.map((_, i) => avg(arr.slice(Math.max(0, i - k + 1), i + 1))); }

function renderChart() {
  const T = S.timeline || [];
  const box = $('#chart');
  if (T.length < 3) { box.replaceChildren(el('p', 'note', 'ข้อมูลน้อยเกินไปสำหรับกราฟ')); return; }
  const W = 640, H = 170, pl = 34, pr = 34, pt = 10, pb = 24;
  const n = T.length;
  const x = (i) => pl + (i / (n - 1)) * (W - pl - pr);
  const y = (v) => pt + (1 - v) * (H - pt - pb);
  const energy = smooth(T.map((t) => (t.talk >= 0.3 ? t.energy : 0)), 5);
  const line = energy.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${x(0).toFixed(1)},${y(0)} ${line} ${x(n - 1).toFixed(1)},${y(0)}`;
  const peak = Math.max(1, ...T.map((t) => t.viewers || 0));
  const viewers = rehearsal() ? `<polyline class="v" points="${T.map((t, i) => `${x(i).toFixed(1)},${y((t.viewers || 0) / peak).toFixed(1)}`).join(' ')}"/><text x="${W - pr + 4}" y="${y(1) + 4}">${peak}</text><text x="${W - pr + 4}" y="${y(0) + 4}">0</text>` : '';
  let sil = '', run = 0;
  T.forEach((t, i) => {
    if (t.talk < 0.2) run++;
    if ((t.talk >= 0.2 || i === n - 1) && run >= 4) {
      const end = t.talk < 0.2 ? i : i - 1;
      const start = end - run + 1;
      sil += `<rect class="sil" x="${x(start).toFixed(1)}" y="${pt}" width="${Math.max(2, x(end) - x(start)).toFixed(1)}" height="${H - pt - pb}"/>`;
    }
    if (t.talk >= 0.2) run = 0;
  });
  const grid = [0, 0.5, 1].map((v) => `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/>`).join('');
  const ticks = [0, Math.floor((n - 1) / 2), n - 1].map((i, k) => `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="${['start', 'middle', 'end'][k]}">${fmtTime(i)}</text>`).join('');
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="กราฟผู้ชมและพลังเสียง">${grid}${sil}<polygon class="area" points="${area}"/><polyline class="e" points="${line}"/>${viewers}<text x="${pl - 6}" y="${y(1) + 4}" text-anchor="end">ดัง</text><text x="${pl - 6}" y="${y(0) + 4}" text-anchor="end">เงียบ</text>${ticks}</svg>`;
}

/* ---------------- wiring ---------------- */
function initStudioControls() {
  $('#goBtn').addEventListener('click', go);
  $('#cancelBtn').addEventListener('click', () => { S.listening = false; stopMedia(); showScreen('home'); renderHome(); });
  $$('.js-end').forEach((b) => b.addEventListener('click', () => {
    if (S.running) $('#endModal').hidden = false;
    else if (!$('#ready').hidden) $('#cancelBtn').click();
  }));
  $('#endCancel').addEventListener('click', () => ($('#endModal').hidden = true));
  $('#endConfirm').addEventListener('click', endSession);
  $('#againBtn').addEventListener('click', openStudio);
  $('#homeBtn').addEventListener('click', () => { showScreen('home'); renderHome(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.running) $('#endModal').hidden = !$('#endModal').hidden;
  });
  window.addEventListener('beforeunload', (e) => { if (S.running) { e.preventDefault(); e.returnValue = ''; } });
}

/* ---------------- install to home screen (PWA) ---------------- */
// Shown on phones every time the setup screen opens, until the app is installed.
// When Google sign-in is added, call showInstallCard() right after the first sign-in.
let installPrompt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInApp = /FBAN|FBAV|Instagram|Line\/|LIFF|TikTok|musical_ly/i.test(ua);
const isPhone = () => /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || matchMedia('(pointer: coarse)').matches;

function setSteps(items) {
  const ol = $('#installSteps');
  ol.replaceChildren(...items.map((html) => { const li = el('li'); li.append(...html); return li; }));
  ol.hidden = !items.length;
}

function renderInstallCard() {
  const btn = $('#installBtn');
  $('#installCopy').hidden = true;
  if (isInApp) {
    setSteps([[document.createTextNode('แตะเมนู ⋯ มุมขวาบน')], [document.createTextNode('เลือก '), el('b', null, 'เปิดในเบราว์เซอร์'), document.createTextNode(' (Chrome หรือ Safari)')], [document.createTextNode('กลับมาที่หน้านี้แล้วกดติดตั้ง')]]);
    btn.hidden = true;
    $('#installCopy').hidden = false;
  } else if (installPrompt) {
    setSteps([]);
    btn.hidden = false;
    btn.textContent = 'ติดตั้งเลย';
  } else if (isIOS) {
    setSteps([[document.createTextNode('แตะปุ่ม '), el('b', null, 'แชร์ ⬆︎'), document.createTextNode(' ที่แถบด้านล่างของ Safari')], [document.createTextNode('เลื่อนลงแล้วเลือก '), el('b', null, 'เพิ่มไปยังหน้าจอโฮม')], [document.createTextNode('แตะ '), el('b', null, 'เพิ่ม'), document.createTextNode(' มุมขวาบน')]]);
    btn.hidden = true;
  } else {
    setSteps([[document.createTextNode('แตะเมนู ⋮ มุมขวาบนของ Chrome')], [document.createTextNode('เลือก '), el('b', null, 'ติดตั้งแอป'), document.createTextNode(' หรือ '), el('b', null, 'เพิ่มลงในหน้าจอหลัก')]]);
    btn.hidden = true;
  }
}

function showInstallCard() {
  if (isStandalone() || store.get('pl.installed', false) || !isPhone() || $('#home').hidden || !$('#shopModal').hidden || introOpen()) return;
  renderInstallCard();
  $('#installCard').hidden = false;
}

function initInstall() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('service worker', e));
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    if (!$('#installCard').hidden) renderInstallCard();
  });
  window.addEventListener('appinstalled', () => {
    store.set('pl.installed', true);
    installPrompt = null;
    $('#installCard').hidden = true;
    toastHome('ติดตั้งแล้ว! เปิด PromptLive จากหน้าจอโฮมได้เลย');
  });
  if (isStandalone()) store.set('pl.installed', true);
  $('#installBtn').addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
    installPrompt = null;
    if (outcome === 'accepted') { store.set('pl.installed', true); $('#installCard').hidden = true; }
    else renderInstallCard();
  });
  $('#installCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(location.origin); toastHome('คัดลอกลิงก์แล้ว วางในเบราว์เซอร์ได้เลย'); }
    catch { toastHome(location.origin); }
  });
  $('#installLater').addEventListener('click', () => ($('#installCard').hidden = true)); // asks again next visit
  setTimeout(() => whenIntroClosed(showInstallCard), 1200);
}

/* ---------------- Google sign-in ---------------- */
// Only when the server has GOOGLE_CLIENT_ID + AUTH_SECRET; otherwise (or offline) the app works without an account.
let account = null;
let authOn = false;
let gsiClientId = '';

async function initAuth() {
  $('#signOut').addEventListener('click', signOut);
  $('#openBuy').addEventListener('click', () => openBuy());
  $('#openDash').addEventListener('click', openDashboard);
  $('#openChat').addEventListener('click', openChat);
  $('#chatClose').addEventListener('click', closeChat);
  $('#chatModal').addEventListener('click', (e) => { if (e.target === $('#chatModal')) closeChat(); });
  $('#chatForm').addEventListener('submit', (e) => { e.preventDefault(); sendChat(); });
  $('#chatInput').addEventListener('input', growChatInput);
  $('#chatFile').accept = ACCEPT;
  $('#chatAttach').addEventListener('click', () => $('#chatFile').click());
  $('#chatFile').addEventListener('change', (e) => { pickChatFile(e.target.files[0]); e.target.value = ''; });
  $('#chatInput').addEventListener('paste', (e) => {
    const f = [...(e.clipboardData?.files || [])][0];
    if (f) { e.preventDefault(); pickChatFile(f); }
  });
  $('#chatInput').addEventListener('keydown', (e) => {
    // desktop: Enter sends, Shift+Enter is a new line; phones keep Enter for new lines
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); sendChat(); }
  });
  $('#openAdmin').addEventListener('click', () => { location.href = '/admin/'; });
  $('#dashBack').addEventListener('click', () => { showScreen('home'); renderHome(); });
  $('#reviewBack').addEventListener('click', () => openDashboard());
  $('#buyClose').addEventListener('click', () => ($('#buyModal').hidden = true));
  let j = null;
  try { const r = await fetch('/api/me', { cache: 'no-store' }); j = r.ok ? await r.json() : null; } catch { j = null; }
  if (!j || !j.enabled) {
    // no sign-in on this site: still ask for the shop name once
    if (!store.get('pl.shop', '') && !store.get('pl.shopAsked', false)) { store.set('pl.shopAsked', true); $('#installCard').hidden = true; whenIntroClosed(() => askShopName(() => setTimeout(showInstallCard, 500))); }
    return;
  }
  authOn = true;
  gsiClientId = j.client_id;
  if (j.user) { setAccount(j.user, j.progress, j.account); if (!account.shop && !store.get('pl.shop', '')) whenIntroClosed(() => askShopName()); checkPaidReturn(); return; }
  $('#installCard').hidden = true;
  showScreen('signin');
  loadGsi(j.client_id);
}

function loadGsi(clientId) {
  const start = () => {
    google.accounts.id.initialize({
      client_id: clientId, callback: onGoogleCredential, auto_select: true, cancel_on_tap_outside: false,
      itp_support: true, use_fedcm_for_prompt: true, context: 'signin',
    });
    google.accounts.id.renderButton($('#gsiBtn'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', locale: 'th', width: 300 });
    google.accounts.id.prompt();
  };
  if (window.google?.accounts?.id) { start(); return; }
  const sc = document.createElement('script');
  sc.src = 'https://accounts.google.com/gsi/client';
  sc.async = true;
  sc.onload = start;
  sc.onerror = () => { $('#signinMsg').textContent = 'โหลดปุ่ม Google ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วรีเฟรชหน้า'; };
  document.head.append(sc);
}

async function onGoogleCredential(resp) {
  $('#signinMsg').textContent = 'กำลังเข้าสู่ระบบ...';
  try {
    const r = await fetch('/api/auth/google', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ credential: resp.credential }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.user) throw new Error(j.error || 'failed');
    setAccount(j.user, j.progress, j.account);
    showScreen('home');
    renderHome();
    toastHome(`ยินดีต้อนรับ ${j.user.name || ''} 👋`);
    // first sign-in: name the shop, then (on a phone) offer to install the app
    if (!account.shop) askShopName(() => setTimeout(showInstallCard, 500));
    else setTimeout(showInstallCard, 700);
  } catch {
    $('#signinMsg').textContent = 'เข้าสู่ระบบไม่สำเร็จ ลองกดปุ่มอีกครั้ง';
  }
}

// The shop name: saved on this device and in the account, shown on the live screen every session.
function setShop(name, sync) {
  const shop = String(name || '').trim().slice(0, 60);
  if (!shop) return;
  store.set('pl.shop', shop);
  settings.host = shop;
  saveSettings();
  if ($('#host')) $('#host').value = shop;
  if (sync && authOn && account) {
    account.shop = shop;
    fetch('/api/profile', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ shop }) }).catch(() => {});
  }
}

function askShopName(then) {
  const box = $('#shopModal');
  $('#shopInput').value = store.get('pl.shop', '') || '';
  box.hidden = false;
  setTimeout(() => $('#shopInput').focus(), 100);
  const save = () => {
    const v = $('#shopInput').value.trim();
    if (!v) { $('#shopMsg').textContent = 'พิมพ์ชื่อร้านก่อนนะ'; return; }
    setShop(v, true);
    box.hidden = true;
    toastHome(`บันทึกชื่อร้าน “${v}” แล้ว`);
    if (then) then();
  };
  $('#shopSave').onclick = save;
  $('#shopInput').onkeydown = (e) => { if (e.key === 'Enter') save(); };
}

function renderAccount() {
  if (!account) return;
  const unlimited = account.perms?.unlimited;
  $('#accCredits').textContent = !account.perms ? '' : unlimited ? '👑 แอดมิน · ไม่จำกัด' : `💳 ${account.credits ?? 0} เครดิต · ${account.role === 'creator' ? 'Creator' : 'Seller'}${account.recommended ? ' · ⭐ ทีมงานแนะนำ' : ''}`;
  $('#openBuy').hidden = !account.perms || unlimited;
  $('#openAdmin').hidden = !unlimited;
  renderDurations();
  $('#modeLive').classList.toggle('locked', account.perms ? !account.perms.prerecord : false);
}

async function refreshAccount() {
  if (!authOn || !account) return;
  try {
    const j = await (await fetch('/api/me', { cache: 'no-store' })).json();
    if (j.account) { Object.assign(account, j.account); renderAccount(); }
  } catch { /* offline */ }
}

function setAccount(user, progress, acct) {
  account = { ...user, ...(acct || {}) };
  $('#account').hidden = false;
  renderAccount();
  $('#accName').textContent = user.name || user.email;
  $('#accEmail').textContent = user.email;
  $('#accPic').src = user.picture || '/icons/icon-192.png';
  pollUnread();
  if (progress) mergeProgress(progress);
  if (user.shop) setShop(user.shop, false);
  else if (store.get('pl.shop', '')) setShop(store.get('pl.shop', ''), true);
}

// Combine this device's level and history with the account's, keep the best of both, save both ways.
function mergeProgress(p) {
  const remote = Array.isArray(p.history) ? p.history : [];
  const byTs = new Map([...remote, ...store.get('pl.history', [])].filter((h) => h && h.ts).map((h) => [h.ts, h]));
  const hist = [...byTs.values()].sort((a, b) => a.ts - b.ts).slice(-60);
  store.set('pl.history', hist);
  const changed = hist.length !== remote.length;
  if (!$('#home').hidden) renderHome();
  if (changed) pushProgress();
}

function pushProgress() {
  if (!authOn || !account) return;
  fetch('/api/progress', {
    method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true,
    body: JSON.stringify({ history: store.get('pl.history', []) }),
  }).catch(() => {});
}

async function signOut() {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  try { window.google?.accounts?.id?.disableAutoSelect(); } catch { /* not loaded */ }
  account = null;
  closeChat(); chatMsgs = []; chatLast = 0; chatUnread = 0; renderChatBadge();
  // progress is saved in the account; clear it from this device so the next person starts fresh
  store.set('pl.history', []);
  $('#account').hidden = true;
  showScreen('signin');
  $('#signinMsg').textContent = 'ออกจากระบบแล้ว';
  loadGsi(gsiClientId);
}

/* ---------------- credits: buy with Stripe ---------------- */
// How many credits are missing for a session of `minutes` (0 = enough, or no credit system / unlimited).
function creditShort(minutes) {
  if (!authOn || !account?.perms || account.perms.unlimited) return 0;
  return Math.max(0, minutes - (account.credits ?? 0));
}
// Picked a length the credits do not cover: say so, then open the buy dialog right away.
function checkCredits(minutes) {
  const miss = creditShort(minutes);
  if (!miss) return true;
  toastHome(`⚠️ เครดิตไม่พอสำหรับ ${minLabel(minutes)} · ขาดอีก ${miss} เครดิต`);
  clearTimeout(checkCredits.t);
  checkCredits.t = setTimeout(() => openBuy(`คุณเลือกซ้อม ${minLabel(minutes)} ต้องใช้ ${minutes} เครดิต แต่ตอนนี้มี ${account.credits ?? 0} เครดิต · เติมอีกอย่างน้อย ${miss} เครดิตเพื่อเริ่มได้เลย`, miss), 900);
  return false;
}

function openBuy(reason, need = 0) {
  if (!account?.pricing) { toastHome('เข้าสู่ระบบก่อนเติมเครดิต'); return; }
  const p = account.pricing;
  const box = $('#buyModal');
  box.classList.toggle('short', need > 0);
  $('#buyTitle').textContent = need > 0 ? 'เครดิตไม่พอ 😅' : 'เติมเครดิต';
  $('#buyReason').textContent = reason || `1 เครดิต = ซ้อม 1 นาที · เครดิตละ ${p.credit_thb} บาท`;
  $('#buyBalance').textContent = `ตอนนี้มี ${account.credits ?? 0} เครดิต`;
  // the smallest pack that covers what is missing (or the biggest one if none does)
  const rec = need > 0 ? (p.packs.find((n) => n >= need) ?? p.packs[p.packs.length - 1]) : null;
  $('#buyPacks').replaceChildren(...p.packs.map((n) => {
    const b = el('button', `pack${n === rec ? ' rec' : ''}${need > 0 && n < need ? ' few' : ''}`);
    b.type = 'button';
    if (n === rec) b.append(el('em', null, 'แนะนำ'));
    b.append(el('b', null, `${n} เครดิต`), el('span', null, `฿${money(n * p.credit_thb)}`), el('small', null, `ซ้อมได้ ${minLabel(n)}`));
    b.addEventListener('click', () => checkout(n, b));
    return b;
  }));
  $('#buyMsg').textContent = p.stripe ? 'ชำระผ่าน Stripe (บัตรเครดิต/เดบิต หรือพร้อมเพย์ ถ้าเปิดไว้)' : 'ระบบชำระเงินยังไม่เปิด ติดต่อแอดมินเพื่อเติมเครดิต';
  $('#buyModal').hidden = false;
}

async function checkout(n, btn) {
  btn.disabled = true;
  $('#buyMsg').textContent = 'กำลังไปหน้าชำระเงิน...';
  try {
    const r = await fetch('/api/credits/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ credits: n }) });
    const j = await r.json();
    if (j.url) { location.href = j.url; return; }
    $('#buyMsg').textContent = j.error === 'stripe_off' ? 'ระบบชำระเงินยังไม่เปิด ติดต่อแอดมิน' : 'สร้างรายการชำระเงินไม่สำเร็จ ลองอีกครั้ง';
  } catch { $('#buyMsg').textContent = 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ต'; }
  btn.disabled = false;
}

// Back from Stripe: ?paid=cs_... (or ?paid=cancel)
async function checkPaidReturn() {
  const q = new URLSearchParams(location.search).get('paid');
  if (!q) return;
  history.replaceState(null, '', location.pathname);
  if (q === 'cancel') { toastHome('ยกเลิกการชำระเงินแล้ว'); return; }
  try {
    const r = await fetch('/api/credits/confirm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session_id: q }) });
    const j = await r.json();
    if (j.paid) { account.credits = j.credits; renderAccount(); toastHome(`เติมเครดิตสำเร็จ! ตอนนี้มี ${j.credits} เครดิต 🎉`); sfxInit(); sfx.bell(); confetti($('#fxPage'), 80); }
    else toastHome('กำลังรอยืนยันการชำระเงิน เครดิตจะเข้าเมื่อชำระสำเร็จ');
  } catch { toastHome('ตรวจสอบการชำระเงินไม่สำเร็จ ลองรีเฟรชหน้า'); }
}

/* ---------------- recordings kept on this device (IndexedDB) ---------------- */
const REC_DB = 'promptlive-rec';
const REC_KEEP = 15;
function recDb() {
  return new Promise((res, rej) => {
    const rq = indexedDB.open(REC_DB, 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('rec', { keyPath: 'id' });
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
}
async function recTx(mode, fn) {
  const db = await recDb();
  return new Promise((res, rej) => {
    const tx = db.transaction('rec', mode);
    const out = fn(tx.objectStore('rec'));
    tx.oncomplete = () => res(out?.result ?? out);
    tx.onerror = () => rej(tx.error);
  });
}
async function saveRecording(blob, r, m) {
  try {
    await recTx('readwrite', (st) => st.put({
      id: S.sessionId || String(Date.now()), ts: Date.now(), mode: settings.mode, minutes: Math.round((m.D || 0) / 60), score: r.overall,
      product: pinned()?.name || '', type: blob.type, size: blob.size, blob,
    }));
    const all = (await recTx('readonly', (st) => st.getAll())).sort((a, b) => b.ts - a.ts);
    for (const old of all.slice(REC_KEEP)) await recTx('readwrite', (st) => st.delete(old.id));
  } catch { toastHome('เก็บวิดีโอไว้ในเครื่องไม่ได้ (พื้นที่เต็ม) ดาวน์โหลดจากหน้าสรุปผลแทนได้'); }
}

/* ---------------- my dashboard ---------------- */
const BADGES = [
  ['first', '🎬', 'ซ้อมครั้งแรก', (d) => d.count >= 1],
  ['ten', '🔟', 'ซ้อมครบ 10 ครั้ง', (d) => d.count >= 10],
  ['hour', '⏱️', 'ซ้อมรวม 60 นาที', (d) => d.secs >= 3600],
  ['long', '🕐', 'ไลฟ์ยาว 1 ชั่วโมง', (d) => d.longest >= 55 * 60],
  ['pro', '🔥', 'คะแนน 61+', (d) => d.best >= 61],
  ['god', '👑', 'คะแนน 81+', (d) => d.best >= 81],
  ['sell', '🛒', 'ขายรวม 100 ชิ้น', (d) => d.items >= 100],
  ['mission', '🎯', 'ทำภารกิจครบในรอบเดียว', (d) => d.allMissions],
  ['up', '📈', 'พัฒนาขึ้น 15+ คะแนน', (d) => d.improve >= 15],
  ['star', '⭐', 'ทีมงานแนะนำ', (d) => d.recommended],
];
const LEDGER_LABEL = { trial: 'เครดิตทดลองฟรี', purchase: 'ซื้อเครดิต', session: 'ใช้ซ้อม/ไลฟ์', refund: 'คืนนาทีที่ไม่ได้ใช้', admin: 'ปรับโดยแอดมิน' };
const fmtDate = (ms) => new Date(ms).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtDur = (sec) => { const m = Math.round((sec || 0) / 60); return m >= 60 ? `${Math.floor(m / 60)} ชม. ${m % 60} นาที` : `${m} นาที`; };

async function openDashboard() {
  showScreen('dash');
  $('#dashBody').replaceChildren(el('p', 'note', 'กำลังโหลด...'));
  let data = null;
  if (authOn && account) { try { const r = await fetch('/api/dashboard', { cache: 'no-store' }); if (r.ok) data = await r.json(); } catch { /* offline */ } }
  // without an account (or offline): this device's history
  const local = localReviews();
  const sessions = data ? data.sessions.map((s) => ({ id: s.id, ts: s.started_at, mode: s.mode, dur: s.duration_sec, score: s.score, min: s.minutes, items: s.items, sales: s.sales_thb, done: s.missions_done, total: s.missions_total, advice: s.advice, crit: s.advice?.crit || local.find((r) => r.id === s.id)?.critScores || null, review: Boolean(s.has_review) || local.some((r) => r.id === s.id) }))
    : store.get('pl.history', []).slice().reverse().map((h) => ({ id: h.rid, ts: h.ts, mode: h.mode, dur: h.dur, score: h.overall, min: h.min, items: h.items, sales: h.sales, done: h.missions, total: null, crit: h.crit || null, review: local.some((r) => r.ts === h.ts) }));
  renderDashboard(data, sessions);
}

function renderDashboard(data, sessions) {
  const cards = [];
  const card = (title, ...kids) => { const c = el('section', 'card'); c.append(el('h2', null, title), ...kids); cards.push(c); return c; };
  const reh = sessions.filter((s) => s.mode === 'rehearsal' && s.score != null);
  const scores = reh.slice().reverse().map((s) => s.score);
  const d = {
    count: sessions.length, secs: sessions.reduce((a, s) => a + (s.dur || 0), 0), longest: Math.max(0, ...sessions.map((s) => s.dur || 0)),
    best: Math.max(0, ...scores), avg: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0,
    items: sessions.reduce((a, s) => a + (s.items || 0), 0), sales: sessions.reduce((a, s) => a + (s.sales || 0), 0),
    allMissions: sessions.some((s) => s.total && s.done === s.total), recommended: Boolean(data?.account?.recommended),
    improve: scores.length >= 4 ? Math.round(avg(scores.slice(-3)) - avg(scores.slice(0, 3))) : 0,
  };
  // profile + status
  const last = reh[0];
  const st = last ? statusOf(last.score) : null;
  const prof = el('div', 'dash-prof');
  if (data?.user?.picture) { const im = el('img'); im.src = data.user.picture; im.alt = ''; im.referrerPolicy = 'no-referrer'; prof.append(im); }
  const pt = el('div');
  pt.append(el('b', null, data?.user?.name || 'นักไลฟ์'), el('small', null, [data?.user?.shop || settings.host, data?.account ? ({ admin: 'Admin', creator: 'Creator', seller: 'Seller' })[data.account.role] : ''].filter(Boolean).join(' · ')));
  prof.append(pt);
  card('โปรไฟล์', prof, st ? el('div', 'status-badge', `${st.ico} ${st.name}`) : el('p', 'note', 'ซ้อมครั้งแรกเพื่อรับสถานะ'), ...(d.recommended ? [el('p', 'rec-flag', '⭐ ทีมงานแนะนำ: คุณมีแววเป็นนักไลฟ์มืออาชีพ!')] : []));
  // credits + payments
  if (data?.account) {
    const a = data.account;
    const bal = el('div', 'dash-credits');
    bal.append(el('b', null, a.perms?.unlimited ? 'ไม่จำกัด' : `${a.credits} เครดิต`), el('small', null, a.perms?.unlimited ? 'บัญชีแอดมิน' : `= ซ้อมได้ ${a.credits} นาที`));
    const buy = el('button', 'cta', '💳 เติมเครดิต');
    buy.type = 'button';
    buy.hidden = Boolean(a.perms?.unlimited);
    buy.addEventListener('click', () => openBuy());
    const paid = data.payments.filter((p) => p.status === 'paid');
    const led = el('ul', 'dash-list');
    data.ledger.slice(0, 12).forEach((l) => { const li = el('li'); li.append(el('span', null, `${fmtDate(l.ts)} · ${LEDGER_LABEL[l.reason] || l.reason}`), el('b', l.delta > 0 ? 'plus' : 'minus', `${l.delta > 0 ? '+' : ''}${l.delta}`)); led.append(li); });
    card('เครดิตและการชำระเงิน', bal, buy,
      el('p', 'note', `จ่ายไปแล้วทั้งหมด ฿${money(paid.reduce((s, p) => s + p.amount_thb, 0))} (${paid.length} ครั้ง) · จำกัด ${minLabel(a.perms?.max_minutes || 60)} ต่อครั้ง${a.perms?.prerecord ? '' : ' · ไลฟ์จริงปิดอยู่'}`),
      led);
  }
  // stats
  const grid = el('dl', 'outcomes');
  [['ซ้อม/ไลฟ์ทั้งหมด', `${d.count} ครั้ง`], ['เวลารวม', fmtDur(d.secs)], ['คะแนนเฉลี่ย', d.avg || '-'], ['คะแนนสูงสุด', d.best || '-'],
    ['ขายได้รวม', `${d.items} ชิ้น`], ['ยอดขายรวม', `฿${money(d.sales)}`], ['พัฒนาการ', scores.length >= 4 ? `${d.improve >= 0 ? '+' : ''}${d.improve} คะแนน` : 'ซ้อมอีกนิด']]
    .forEach(([k, v]) => { const w = el('div'); w.append(el('dt', null, k), el('dd', null, String(v))); grid.append(w); });
  card('ผลงานของคุณ', grid);
  card('พัฒนาการของคุณ', ...progressVisuals(sessions, reh, scores));
  // badges
  const bl = el('ul', 'badges');
  BADGES.forEach(([, ico, label, test]) => { const li = el('li', test(d) ? 'on' : ''); li.append(el('span', null, ico), el('small', null, label)); bl.append(li); });
  card(`เหรียญตรา ${BADGES.filter((b) => b[3](d)).length}/${BADGES.length}`, bl);
  // AI advice
  const adv = sessions.find((s) => s.advice && (s.advice.fixes?.length || s.advice.headline));
  const weak = {};
  sessions.forEach((s) => { if (s.advice?.weakest) weak[s.advice.weakest] = (weak[s.advice.weakest] || 0) + 1; });
  const topWeak = Object.entries(weak).sort((a, b) => b[1] - a[1])[0];
  const advKids = [];
  if (adv?.advice?.headline) advKids.push(el('p', 'headline', adv.advice.headline));
  if (adv?.advice?.fixes?.length) { const ol = el('ol', 'fixes'); adv.advice.fixes.forEach((f) => ol.append(el('li', null, f))); advKids.push(ol); }
  if (topWeak) advKids.push(el('p', 'note', `ด้านที่ควรพัฒนาบ่อยที่สุด: ${topWeak[0]} (${topWeak[1]} ครั้ง)`));
  if (!advKids.length) advKids.push(el('p', 'note', 'ซ้อมให้จบสักรอบ แล้วคำแนะนำจาก AI จะมาอยู่ตรงนี้'));
  card('คำแนะนำจาก AI', ...advKids);
  // sessions
  const sl = el('ul', 'dash-list');
  sessions.slice(0, 40).forEach((s) => {
    const li = el('li', s.review ? 'has-review' : '');
    const ss = s.score != null ? statusOf(s.score) : null;
    const info = el('span', null, `${fmtDate(s.ts)} · ${s.mode === 'live' ? 'ไลฟ์จริง' : 'ซ้อม'} ${fmtDur(s.dur)}${s.items ? ` · ขาย ${s.items} ชิ้น` : ''}${s.total ? ` · ภารกิจ ${s.done ?? 0}/${s.total}` : ''}`);
    li.append(info, el('b', null, s.score != null ? `${ss.ico} ${s.score}` : '-'));
    if (s.review) {
      const open = el('button', 'ghost small', 'ดูผล ›');
      open.type = 'button';
      open.setAttribute('aria-label', `ดูผลการซ้อม ${fmtDate(s.ts)}`);
      open.addEventListener('click', () => openReview(s));
      li.append(open);
    }
    sl.append(li);
  });
  card('ประวัติการซ้อม', sessions.length ? el('p', 'note', 'กด “ดูผล” เพื่อย้อนดูคะแนน คอมเมนต์ผู้ชม และคำแนะนำของโค้ชในรอบนั้น') : el('p', 'note', 'ยังไม่มีประวัติ'), ...(sessions.length ? [sl] : []));
  // recordings on this device
  const rc = card('วิดีโอในเครื่องนี้', el('p', 'note', 'วิดีโอซ้อมและไลฟ์จริงเก็บไว้ในเบราว์เซอร์ของเครื่องนี้ (ล่าสุด 15 รายการ) ดาวน์โหลดเก็บไว้ได้เลย'));
  const rl = el('ul', 'dash-list rec-list');
  rc.append(rl);
  recTx('readonly', (st) => st.getAll()).then((list) => {
    list.sort((a, b) => b.ts - a.ts);
    if (!list.length) rl.append(el('li', 'muted', 'ยังไม่มีวิดีโอ (เปิด “บันทึกวิดีโอ” ก่อนเริ่มไลฟ์)'));
    list.forEach((v) => {
      const li = el('li');
      const dl = el('button', 'ghost small', 'ดาวน์โหลด');
      dl.type = 'button';
      dl.addEventListener('click', () => {
        const url = URL.createObjectURL(v.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `promptlive-${new Date(v.ts).toISOString().slice(0, 16).replace(/[-:T]/g, '')}.${v.type.includes('mp4') ? 'mp4' : 'webm'}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      });
      const del = el('button', 'ghost small', 'ลบ');
      del.type = 'button';
      del.addEventListener('click', async () => { await recTx('readwrite', (st) => st.delete(v.id)); li.remove(); });
      li.append(el('span', null, `${fmtDate(v.ts)} · ${v.mode === 'live' ? 'ไลฟ์จริง' : 'ซ้อม'} ${v.minutes} นาที · ${v.score ?? '-'} คะแนน · ${(v.size / 1048576).toFixed(1)} MB`), dl, del);
      rl.append(li);
    });
  }).catch(() => rl.append(el('li', 'muted', 'เบราว์เซอร์นี้เก็บวิดีโอไม่ได้')));
  $('#dashBody').replaceChildren(...cards);
}

function scoreChart(scores) {
  if (scores.length < 2) return el('p', 'note', 'ซ้อม 2 ครั้งขึ้นไปเพื่อดูกราฟพัฒนาการ');
  const W = 320, H = 120, pl = 26, pr = 14, pt = 20, pb = 10, n = scores.length;
  const lo = Math.max(0, Math.floor((Math.min(...scores) - 8) / 10) * 10), hi = Math.min(100, Math.ceil((Math.max(...scores) + 8) / 10) * 10);
  const x = (i) => pl + (i / (n - 1)) * (W - pl - pr);
  const y = (v) => pt + (1 - (v - lo) / Math.max(10, hi - lo)) * (H - pt - pb);
  const pts = scores.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const grid = [20, 40, 60, 80, 100].filter((g) => g >= lo && g <= hi).map((g) => `<line x1="${pl}" x2="${W - pr}" y1="${y(g)}" y2="${y(g)}" class="g"/><text x="${pl - 6}" y="${y(g) + 4}" text-anchor="end">${g}</text>`).join('');
  const bands = [[0, 40, 'b1'], [40, 60, 'b2'], [60, 80, 'b3'], [80, 100, 'b4']].filter(([a, b]) => b > lo && a < hi)
    .map(([a, b, c]) => { const top = y(Math.min(b, hi)), bot = y(Math.max(a, lo)); return `<rect x="${pl}" y="${top.toFixed(1)}" width="${W - pl - pr}" height="${(bot - top).toFixed(1)}" class="${c}"/>`; }).join('');
  const dots = scores.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${i === n - 1 ? 5 : 3}"/>`).join('');
  const last = `<text x="${x(n - 1) - 8}" y="${y(scores[n - 1]) - 9}" text-anchor="end" class="lbl">${scores[n - 1]}</text>`;
  const wrap = el('div', 'spark score-chart');
  wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="กราฟคะแนนการซ้อมแต่ละครั้ง">${bands}${grid}<polyline points="${pts}"/>${dots}${last}</svg>`;
  return wrap;
}

/* ---------------- progress visuals on the dashboard ---------------- */
function progressVisuals(sessions, reh, scores) {
  const out = [];
  // 1. score line with status bands + how far to the next status
  const last = scores[scores.length - 1];
  if (last != null) {
    const nx = nextStatus(last);
    const st = statusOf(last);
    out.push(el('p', 'prog-next', nx ? `${st.ico} ตอนนี้ “${st.name}” · อีก ${nx.min - last} คะแนนจะเป็น ${nx.ico} “${nx.name}”` : `${st.ico} สถานะสูงสุดแล้ว! รักษาฟอร์มไว้`));
  }
  out.push(el('h3', 'sub', 'คะแนนรวมแต่ละครั้ง'), scoreChart(scores));
  if (scores.length >= 2) {
    const legend = el('ul', 'band-legend');
    [['b4', '81–100 โคตรเทพ'], ['b3', '61–80 จารย์'], ['b2', '41–60 ฝึกหัด'], ['b1', '0–40 อ่อนด๋อย']].forEach(([c, t]) => legend.append(el('li', c, t)));
    out.push(legend);
  }
  // 2. each skill: first vs latest, with a mini trend line
  const withCrit = reh.filter((s) => s.crit && Object.keys(s.crit).length).slice().reverse();
  out.push(el('h3', 'sub', 'แต่ละด้านพัฒนาไปแค่ไหน'));
  if (withCrit.length) {
    const ul = el('ul', 'skill-prog');
    CRITERIA.forEach((c) => {
      const ser = withCrit.map((s) => s.crit[c.key]).filter((v) => Number.isFinite(v));
      if (!ser.length) return;
      const now = ser[ser.length - 1];
      const first = avg(ser.slice(0, Math.min(3, Math.max(1, ser.length - 1))));
      const delta = ser.length >= 2 ? Math.round((now - first) * 10) / 10 : null;
      const li = el('li', now < 4 ? 'lo' : now < 7 ? 'mid' : 'hi');
      const top = el('div', 'sp-top');
      top.append(el('span', 'sp-name', c.name), el('b', null, `${now}/10`));
      if (delta != null) top.append(el('em', delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat', delta > 0 ? `▲ ${delta}` : delta < 0 ? `▼ ${Math.abs(delta)}` : '•'));
      const bar = el('div', 'bar');
      const fill = el('i');
      fill.style.width = `${now * 10}%`;
      bar.append(fill);
      if (ser.length >= 2) { const mk = el('span', 'was'); mk.style.left = `${first * 10}%`; mk.title = 'ช่วงแรก'; bar.append(mk); }
      li.append(top, bar);
      if (ser.length >= 3) li.append(miniLine(ser, 10));
      ul.append(li);
    });
    out.push(ul, el('p', 'note', withCrit.length >= 2 ? 'แถบ = คะแนนล่าสุด · ขีดดำ = ช่วงแรกที่เริ่มซ้อม' : 'ซ้อมอีกครั้งเพื่อเทียบว่าแต่ละด้านดีขึ้นแค่ไหน'));
  } else out.push(el('p', 'note', 'ซ้อมให้จบสักรอบ แล้วคะแนนแต่ละด้านจะขึ้นตรงนี้'));
  // 3. sales per session
  const sal = reh.slice(0, 12).reverse();
  if (sal.some((s) => s.sales)) out.push(el('h3', 'sub', 'ยอดขายแต่ละครั้ง (บาท)'), barChart(sal.map((s) => s.sales || 0), sal.map((s) => new Date(s.ts).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })), (v) => `฿${money(v)}`));
  // 4. minutes practised per week (last 8 weeks)
  const wk = Array(8).fill(0);
  const weekMs = 7 * 864e5;
  const start = Date.now() - 8 * weekMs;
  sessions.forEach((s) => { if (s.ts > start) wk[Math.min(7, Math.floor((s.ts - start) / weekMs))] += Math.round((s.dur || 0) / 60); });
  if (wk.some(Boolean)) out.push(el('h3', 'sub', 'นาทีที่ซ้อมต่อสัปดาห์'), barChart(wk, wk.map((_, i) => (i === 7 ? 'สัปดาห์นี้' : `-${7 - i}`)), (v) => `${v} นาที`));
  return out;
}

function miniLine(ser, max) {
  const W = 120, H = 26, n = ser.length;
  const pts = ser.map((v, i) => `${((i / (n - 1)) * (W - 6) + 3).toFixed(1)},${(H - 3 - (v / max) * (H - 6)).toFixed(1)}`).join(' ');
  const w = el('div', 'spark mini-line');
  w.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" vector-effect="non-scaling-stroke"/></svg>`;
  return w;
}

function barChart(vals, labels, fmt) {
  const W = 320, H = 110, pb = 18, pt = 16, n = vals.length, max = Math.max(1, ...vals);
  const bw = (W / n) * 0.62;
  const bars = vals.map((v, i) => {
    const cx = (i + 0.5) * (W / n), h = (v / max) * (H - pb - pt);
    return `<rect x="${(cx - bw / 2).toFixed(1)}" y="${(H - pb - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(v ? 2 : 0, h).toFixed(1)}" rx="3" class="${i === n - 1 ? 'last' : ''}"><title>${labels[i]}: ${fmt(v)}</title></rect>`
      + (n <= 8 || i % 2 === n % 2 ? `<text x="${cx.toFixed(1)}" y="${H - 4}" text-anchor="middle">${labels[i]}</text>` : '');
  }).join('');
  const w = el('div', 'spark bar-chart');
  w.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${labels.map((l, i) => `${l} ${fmt(vals[i])}`).join(', ')}">${bars}<text x="${W - 2}" y="11" text-anchor="end" class="lbl">สูงสุด ${fmt(max)}</text></svg>`;
  return w;
}

/* ---------------- saved reviews: reopen any past session's feedback ---------------- */
function buildReview(r, m, ai) {
  const qs = new Map((S.pending || []).map((q) => [`${q.by}|${q.text}`, q.answered]));
  const p = products()[0] || { name: 'สินค้า', price: 0, orig: 0 };
  return {
    v: 1, ts: Date.now(), id: S.sessionId || null, mode: settings.mode, minutes: rehearsal() ? settings.minutes : null, dur: r.duration,
    skin: settings.skin, diff: settings.difficulty, cat: category().name, products: products().map((x) => x.name).slice(0, 6),
    score: r.overall, grade: gradeOf(r.overall), source: r.source, caps: r.caps || [],
    crit: r.crit.map((c) => ({ key: c.key, name: c.name, weight: c.weight, score: c.score, reason: c.reason || '', quote: c.quote || '' })),
    critScores: Object.fromEntries(r.crit.filter((c) => c.score != null).map((c) => [c.key, c.score])),
    summary: ai?.summary || '', strengths: ai?.strengths || [], hook: ai?.better_hook || '',
    fixes: fixesFor(r, ai, p).slice(0, 3).map((f) => ({ title: f.title || '', why: f.why || '', say: f.say_this || '' })),
    sales: { items: S.sales?.items || 0, thb: Math.round(S.sales?.thb || 0), by: Object.entries(S.sales?.by || {}).map(([n, v]) => [n, v.qty, Math.round(v.thb)]) },
    missions: (S.missions || []).map((x) => ({ ico: x.ico, text: x.text, done: !!x.done })),
    out: { peak: m.viewers?.peak || 0, end: m.viewers?.end || 0, buys: m.purchases || 0, answered: m.answered || 0, asked: m.asked || 0, combo: S.maxCombo || 0, gifts: S.gifts || 0 },
    violations: (m.violations || []).slice(0, 20).map((v) => ({ t: Math.round(v.t), word: v.word, label: v.label, fix: v.fix })),
    hints: (S.hints || []).slice(0, 120).map((h) => ({ t: Math.round(h.t), text: h.text, src: h.source })),
    chat: (S.chatLog || []).map((c) => ({ ...c, ok: c.q ? Boolean(qs.get(`${c.name}|${c.text}`)) : undefined })),
    said: (S.finals || []).slice(0, 300).map((f) => ({ t: Math.round(f.t), text: f.text })),
  };
}
function localReviews() { return store.get('pl.reviews', []); }
function saveReview(rv) {
  let list = [...localReviews().filter((x) => x.ts !== rv.ts), rv].slice(-20);
  // the browser has ~5 MB: drop the oldest reviews until it fits
  while (list.length && !store.set('pl.reviews', list)) list = list.slice(1);
}

async function openReview(s) {
  let rv = localReviews().find((r) => (s.id && r.id === s.id) || r.ts === s.ts) || null;
  if (!rv && s.id && authOn && account) {
    showScreen('review');
    $('#reviewBody').replaceChildren(el('p', 'note', 'กำลังโหลด...'));
    try { const r = await fetch(`/api/session/review?id=${encodeURIComponent(s.id)}`, { cache: 'no-store' }); if (r.ok) rv = await r.json(); } catch { /* offline */ }
  }
  showScreen('review');
  if (!rv) { $('#reviewBody').replaceChildren(el('section', 'card', 'ไม่พบรายละเอียดของรอบนี้ (รอบที่ซ้อมก่อนมีฟีเจอร์นี้จะมีแค่คะแนน)')); return; }
  renderReview(rv);
}

function renderReview(rv) {
  const cards = [];
  const card = (title, ...kids) => { const c = el('section', 'card'); if (title) c.append(el('h2', null, title)); c.append(...kids); cards.push(c); return c; };
  const st = statusOf(rv.score);
  const head = el('div', 'rv-head');
  const sc = el('div', 'rv-score');
  sc.append(el('b', null, String(rv.score)), el('small', null, `เกรด ${rv.grade}`));
  const meta = el('div');
  meta.append(el('div', 'status-badge', `${st.ico} ${st.name}`),
    el('p', 'note', `${fmtDate(rv.ts)} · ${rv.mode === 'live' ? 'ไลฟ์จริง' : 'ซ้อม'} ${fmtTime(rv.dur || 0)} · ${rv.cat || ''}`),
    el('p', 'note', (rv.products || []).join(', ')));
  head.append(sc, meta);
  card(null, head);
  if (rv.missions?.length) {
    const ul = el('ul', 'mlist');
    rv.missions.forEach((x) => ul.append(el('li', x.done ? 'done' : 'fail', `${x.done ? '✅' : '⬜'} ${x.ico || ''} ${x.text}`)));
    card(`ภารกิจ ${rv.missions.filter((x) => x.done).length}/${rv.missions.length}`, ul);
  }
  if (rv.mode !== 'live') {
    const dl = el('dl', 'outcomes');
    [['ขายได้', `${rv.sales?.items || 0} ชิ้น`], ['ยอดขาย', `฿${money(rv.sales?.thb || 0)}`], ['ผู้ชมสูงสุด', String(rv.out?.peak || 0)], ['ตอบคำถาม', `${rv.out?.answered || 0}/${rv.out?.asked || 0}`], ['คอมโบสูงสุด', `x${rv.out?.combo || 0}`], ['ของขวัญ', `${rv.out?.gifts || 0} เหรียญ`]]
      .forEach(([k, v]) => { const w = el('div'); w.append(el('dt', null, k), el('dd', null, v)); dl.append(w); });
    card('ผลลัพธ์ในไลฟ์', dl);
  }
  const crit = el('ul', 'crit');
  (rv.crit || []).forEach((c) => {
    const li = el('li', c.score == null ? 'na' : c.score < 4 ? 'lo' : c.score < 7 ? 'mid' : 'hi');
    const pts = c.score == null ? null : Math.round(c.score / 10 * c.weight * 10) / 10;
    li.append(el('span', 'c-name', c.name), el('span', 'c-score', pts == null ? `ไม่ได้วัด · 0/${c.weight}` : `${pts}/${c.weight}`));
    const bar = el('div', 'bar'); const fill = el('i'); fill.style.width = c.score == null ? '0%' : `${c.score * 10}%`; bar.append(fill);
    li.append(bar, el('small', null, c.reason || ''));
    if (c.quote) li.append(el('span', 'quote', `“${c.quote}”`));
    crit.append(li);
  });
  card('คะแนนแต่ละด้าน', crit);
  if (rv.summary || rv.strengths?.length || rv.hook) {
    const kids = [];
    if (rv.summary) kids.push(el('p', 'headline', rv.summary));
    if (rv.strengths?.length) { const ul = el('ul', 'bullets'); rv.strengths.forEach((x) => ul.append(el('li', null, x))); kids.push(el('h3', 'sub', 'ทำได้ดี'), ul); }
    if (rv.hook) kids.push(el('h3', 'sub', 'ลองเปิดไลฟ์แบบนี้'), el('blockquote', 'say', rv.hook));
    card('โค้ช AI สรุปให้', ...kids);
  }
  if (rv.fixes?.length) {
    const ol = el('ol', 'fixes');
    rv.fixes.forEach((f) => { const li = el('li'); li.append(el('b', null, f.title)); if (f.why) li.append(el('p', null, f.why)); if (f.say) li.append(el('blockquote', 'say', `ลองพูด: “${f.say}”`)); ol.append(li); });
    card('เรื่องที่ควรแก้', ol);
  }
  if (rv.hints?.length) {
    const ul = el('ul', 'rv-timeline');
    rv.hints.forEach((h) => { const li = el('li'); li.append(el('time', null, fmtTime(h.t)), el('span', 'src', h.src === 'ai' ? 'AI' : h.src === 'pro' ? 'มือโปร' : h.src === 'rule' ? 'กฎ' : 'โค้ช'), el('span', null, h.text)); ul.append(li); });
    card(`คำแนะนำระหว่างไลฟ์ (${rv.hints.length})`, ul);
  }
  if (rv.chat?.length) {
    const qs = rv.chat.filter((c) => c.q);
    const ul = el('ul', 'rv-chat');
    rv.chat.forEach((c) => {
      const li = el('li', c.q ? (c.ok ? 'q ok' : 'q miss') : '');
      li.append(el('time', null, fmtTime(c.t)), el('b', null, c.name), el('span', null, c.text));
      if (c.q) li.append(el('em', null, c.ok ? '✅ ตอบแล้ว' : '❌ ยังไม่ตอบ'));
      ul.append(li);
    });
    const filt = el('div', 'rv-filter');
    const all = el('button', 'chip on', `ทั้งหมด ${rv.chat.length}`), only = el('button', 'chip', `เฉพาะคำถาม ${qs.length}`);
    [all, only].forEach((b) => { b.type = 'button'; });
    all.addEventListener('click', () => { ul.classList.remove('only-q'); all.classList.add('on'); only.classList.remove('on'); });
    only.addEventListener('click', () => { ul.classList.add('only-q'); only.classList.add('on'); all.classList.remove('on'); });
    filt.append(all, only);
    card('คอมเมนต์ผู้ชม', filt, ul);
  }
  if (rv.violations?.length) {
    const ul = el('ul', 'violations');
    rv.violations.forEach((v) => { const li = el('li', 'sev1'); li.append(el('span', 'v-head', `${fmtTime(v.t)} “${v.word}” · ${v.label}`), el('span', 'v-fix', `ควรพูดแทน: ${v.fix}`)); ul.append(li); });
    card('คำต้องห้ามที่พูด', ul);
  }
  if (rv.said?.length) {
    const det = el('details', 'rv-said');
    det.append(el('summary', null, `สิ่งที่คุณพูด (${rv.said.length} ประโยค)`));
    const ul = el('ul', 'rv-timeline');
    rv.said.forEach((x) => { const li = el('li'); li.append(el('time', null, fmtTime(x.t)), el('span', null, x.text)); ul.append(li); });
    det.append(ul);
    card(null, det);
  }
  $('#reviewBody').replaceChildren(...cards);
}

/* ---------------- chat with the admins ---------------- */
let chatMsgs = [];
let chatLast = 0;
let chatUnread = 0;
let chatTimer = null;
let chatBusy = false;
const chatIsOpen = () => !$('#chatModal').hidden;

function renderChatBadge() {
  const b = $('#chatBadge');
  b.hidden = !chatUnread;
  b.textContent = chatUnread > 9 ? '9+' : String(chatUnread);
  $('#openChat').setAttribute('aria-label', chatUnread ? `แชตกับแอดมิน มีข้อความใหม่ ${chatUnread} ข้อความ` : 'แชตกับแอดมิน');
}

async function pollUnread() {
  if (!authOn || !account || chatIsOpen()) return;
  try {
    const r = await fetch('/api/chat/unread', { cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    const before = chatUnread;
    chatUnread = j.unread || 0;
    renderChatBadge();
    if (chatUnread > before) toastHome('💬 แอดมินตอบข้อความของคุณแล้ว กดปุ่ม “แชตกับแอดมิน” เพื่ออ่าน');
  } catch { /* offline */ }
}
// check for replies now and then while the app is open on the home screen
setInterval(() => { if (document.visibilityState === 'visible' && !$('#home').hidden) pollUnread(); }, 45000);

const chatTime = (ms) => new Date(ms).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
const chatDay = (ms) => {
  const d = new Date(ms), now = new Date();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'วันนี้';
  if (d.toDateString() === y.toDateString()) return 'เมื่อวาน';
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
};

function renderChat() {
  const list = $('#chatList');
  const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  const out = [];
  const hello = el('div', 'chat-msg them');
  hello.append(el('span', 'chat-who', 'ทีมงาน PromptLive'), el('p', null, 'สวัสดีค่ะ 👋 มีคำถามเรื่องการใช้งาน เครดิต การชำระเงิน หรือเจอปัญหาตรงไหน พิมพ์บอกเราได้เลย ทีมงานจะตอบกลับในแชตนี้ค่ะ'));
  out.push(hello);
  let day = '';
  chatMsgs.forEach((m) => {
    const d = chatDay(m.created_at);
    if (d !== day) { day = d; out.push(el('div', 'chat-day', d)); }
    const b = el('div', `chat-msg ${m.from_admin ? 'them' : 'me'}${m.pending ? ' pending' : ''}${m.failed ? ' failed' : ''}`);
    if (m.from_admin) b.append(el('span', 'chat-who', 'แอดมิน'));
    if (m.att_name) b.append(attachmentEl(m, m.localUrl || `/api/chat/file/${m.id}`));
    if (m.body) b.append(el('p', null, m.body));
    b.append(el('time', null, m.failed ? 'ส่งไม่สำเร็จ' : m.pending ? 'กำลังส่ง...' : `${chatTime(m.created_at)}${!m.from_admin && m.read_at ? ' · อ่านแล้ว' : ''}`));
    out.push(b);
  });
  list.replaceChildren(...out);
  if (nearBottom || !list.dataset.ready) { list.scrollTop = list.scrollHeight; list.dataset.ready = '1'; }
}

async function loadChat(full = false) {
  if (chatBusy || !account) return;
  chatBusy = true;
  try {
    const r = await fetch(`/api/chat?after=${full ? 0 : chatLast}`, { cache: 'no-store' });
    if (r.status === 401) { $('#chatNote').textContent = 'กรุณาเข้าสู่ระบบอีกครั้ง'; return; }
    if (!r.ok) { $('#chatNote').textContent = 'โหลดข้อความไม่ได้ ลองอีกครั้ง'; return; }
    const j = await r.json();
    if (full) chatMsgs = chatMsgs.filter((m) => m.pending || m.failed);
    const known = new Set(chatMsgs.map((m) => m.id));
    const fresh = (j.messages || []).filter((m) => !known.has(m.id));
    if (full || fresh.length) {
      chatMsgs = [...chatMsgs.filter((m) => !m.pending && !m.failed), ...fresh, ...chatMsgs.filter((m) => m.pending || m.failed)];
      chatMsgs.sort((a, b) => (a.pending || a.failed ? 1 : 0) - (b.pending || b.failed ? 1 : 0) || a.id - b.id);
      if (fresh.some((m) => m.from_admin) && !full) { try { sfxInit(); sfx.chime(); } catch { /* no audio */ } }
    }
    chatLast = Math.max(chatLast, ...chatMsgs.filter((m) => m.id && !m.pending).map((m) => m.id), 0);
    // read receipts for my messages: re-check the whole thread now and then
    if (!full && chatMsgs.some((m) => !m.from_admin && !m.read_at && !m.pending)) {
      const all = await (await fetch('/api/chat?after=0', { cache: 'no-store' })).json().catch(() => null);
      if (all?.messages) { const byId = new Map(all.messages.map((m) => [m.id, m])); chatMsgs.forEach((m) => { if (byId.has(m.id)) m.read_at = byId.get(m.id).read_at; }); }
    }
    $('#chatNote').textContent = '';
    renderChat();
  } catch { $('#chatNote').textContent = 'ไม่ได้เชื่อมต่ออินเทอร์เน็ต'; }
  finally { chatBusy = false; }
}

function openChat() {
  if (!authOn || !account) { toastHome('เข้าสู่ระบบก่อนเพื่อแชตกับแอดมิน'); return; }
  $('#chatModal').hidden = false;
  chatUnread = 0; renderChatBadge();
  $('#chatList').dataset.ready = '';
  renderChat();
  loadChat(true);
  clearInterval(chatTimer);
  chatTimer = setInterval(() => { if (document.visibilityState === 'visible' && chatIsOpen()) loadChat(); }, 8000);
  if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => $('#chatInput').focus(), 200);
}

function closeChat() {
  $('#chatModal').hidden = true;
  clearInterval(chatTimer);
  chatTimer = null;
}

function growChatInput() {
  const t = $('#chatInput');
  t.style.height = 'auto';
  t.style.height = `${Math.max(44, Math.min(140, t.scrollHeight + 2))}px`;
}

// A file waiting to be sent with the next message: { blob, name, type, url }
let chatFile = null;
function setChatFile(f) {
  if (chatFile?.url) URL.revokeObjectURL(chatFile.url);
  chatFile = f;
  const box = $('#chatPending');
  box.hidden = !f;
  if (!f) { box.replaceChildren(); return; }
  const thumb = isImage(f.type) ? Object.assign(el('img'), { src: f.url, alt: '' }) : el('span', 'cp-ico', fileIcon(f.type));
  const meta = el('span', 'cp-meta');
  meta.append(el('b', null, f.name), el('small', null, `${fmtSize(f.blob.size)} · พิมพ์ข้อความประกอบได้`));
  const x = el('button', 'cp-x', '✕');
  x.type = 'button';
  x.setAttribute('aria-label', 'ยกเลิกไฟล์นี้');
  x.addEventListener('click', () => setChatFile(null));
  box.replaceChildren(thumb, meta, x);
}
async function pickChatFile(file) {
  if (!file) return;
  $('#chatNote').textContent = '';
  const p = await prepareFile(file);
  if (p.error) { $('#chatNote').textContent = p.error; return; }
  setChatFile({ ...p, url: URL.createObjectURL(p.blob) });
  $('#chatInput').focus({ preventScroll: true });
}

async function sendChat() {
  const t = $('#chatInput');
  const body = t.value.trim();
  const file = chatFile;
  if (!body && !file) return;
  const temp = { id: 0, from_admin: 0, body, created_at: Date.now(), pending: true };
  if (file) Object.assign(temp, { att_name: file.name, att_type: file.type, att_size: file.blob.size, localUrl: file.url });
  chatMsgs.push(temp);
  t.value = ''; growChatInput();
  chatFile = null; $('#chatPending').hidden = true; $('#chatPending').replaceChildren();
  $('#chatList').dataset.ready = '';
  renderChat();
  $('#chatSend').disabled = true;
  const fail = (msg) => {
    temp.pending = false; temp.failed = true;
    $('#chatNote').textContent = msg;
    if (!t.value) t.value = body;
    if (file && !chatFile) setChatFile(file); // keep the file so it can be sent again
  };
  try {
    let j;
    if (file) j = await uploadFile('/api/chat/upload', file, body);
    else {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ body }) });
      j = { ok: r.ok, ...(await r.json().catch(() => ({}))) };
    }
    if (!j.ok) fail(file ? uploadError(j) : j.error === 'slow_down' ? 'ส่งข้อความถี่เกินไป รอสักครู่แล้วลองใหม่' : j.error === 'too_long' ? 'ข้อความยาวเกิน 2,000 ตัวอักษร' : j.error === 'signed_out' ? 'กรุณาเข้าสู่ระบบอีกครั้ง' : 'ส่งไม่สำเร็จ ลองอีกครั้ง');
    else {
      Object.assign(temp, j.message, { pending: false });
      chatLast = Math.max(chatLast, temp.id || 0);
      chatMsgs = chatMsgs.filter((m) => !m.failed);
      $('#chatNote').textContent = '';
    }
  } catch {
    fail(file ? 'อัปโหลดไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่' : 'ไม่ได้เชื่อมต่ออินเทอร์เน็ต ข้อความยังไม่ถูกส่ง');
  }
  $('#chatSend').disabled = false;
  renderChat();
}

/* ---------------- intro tour: what you get from a rehearsal (first visit) ---------------- */
const INTRO = [
  { img: '/intro/live.webp', title: '🎥 ซ้อมบนหน้าจอเหมือนไลฟ์จริง', text: 'หน้าจอแบบ TikTok / Shopee Live ผู้ชม AI คอมเมนต์ ถามคำถาม และกดซื้อตามสิ่งที่คุณพูดจริง มีโค้ชบอกทีละขั้นระหว่างไลฟ์' },
  { img: '/intro/score.webp', title: '🏆 รู้คะแนนทันทีหลังซ้อม', text: 'คะแนนเต็ม 100 พร้อมสถานะนักไลฟ์ ตั้งแต่ “ไลฟ์อ่อนด๋อย” ถึง “โคตรเทพไลฟ์สดล้านแตก” และภารกิจที่ทำสำเร็จ' },
  { img: '/intro/criteria.webp', title: '📊 คะแนนละเอียด 7 ด้าน', text: 'เปิดไลฟ์ นำเสนอสินค้า ความน่าเชื่อถือ ราคา ปิดการขาย การตอบแชต และพลังเสียง พร้อมยกประโยคที่คุณพูดจริงมาให้ดู' },
  { img: '/intro/coach.webp', title: '🧑‍🏫 โค้ช AI บอกว่าต้องแก้อะไร', text: '3 เรื่องที่ควรแก้ก่อน พร้อมเหตุผล และประโยคตัวอย่างที่เอาไปพูดตามในไลฟ์ครั้งหน้าได้เลย' },
  { img: '/intro/sales.webp', title: '🛒 รู้ยอดขายและเทคนิคมือโปร', text: 'ขายได้กี่ชิ้น กี่บาท ของขวัญที่ได้ และเทคนิคที่นักไลฟ์มืออาชีพใช้จริง เลือกมาให้ตรงจุดที่คุณยังอ่อน' },
  { img: '/intro/dashboard.webp', title: '📈 เห็นพัฒนาการทุกครั้ง', text: 'แดชบอร์ดเก็บคะแนน เวลาที่ซ้อม ยอดขาย เหรียญตรา คำแนะนำจาก AI และวิดีโอซ้อมให้ดาวน์โหลด' },
];
let introAfter = [];
const introOpen = () => !$('#introModal').hidden;
function whenIntroClosed(fn) { if (introOpen()) introAfter.push(fn); else fn(); }
function introIndex() { const tr = $('#introTrack'); return Math.round(tr.scrollLeft / Math.max(1, tr.clientWidth)); }
function renderIntroState() {
  const i = introIndex();
  $$('#introDots i').forEach((d, k) => d.classList.toggle('on', k === i));
  $('#introNext').textContent = i >= INTRO.length - 1 ? 'เริ่มซ้อมเลย 🚀' : 'ถัดไป';
}
function showIntro() {
  const tr = $('#introTrack');
  if (!tr.children.length) {
    INTRO.forEach((x, i) => {
      const s = el('figure', 'intro-slide');
      const frame = el('div', 'intro-shot');
      const im = el('img');
      im.src = x.img; im.alt = x.title; im.width = 480; im.height = 800; im.decoding = 'async';
      if (i > 1) im.loading = 'lazy';
      frame.append(im);
      const cap = el('figcaption');
      cap.append(el('h3', null, x.title), el('p', null, x.text));
      s.append(frame, cap);
      tr.append(s);
    });
    $('#introDots').replaceChildren(...INTRO.map(() => el('i')));
    tr.addEventListener('scroll', () => requestAnimationFrame(renderIntroState), { passive: true });
  }
  $('#introModal').hidden = false;
  tr.scrollTo({ left: 0 });
  renderIntroState();
}
function closeIntro() {
  store.set('pl.introSeen', true);
  $('#introModal').hidden = true;
  const q = introAfter;
  introAfter = [];
  q.forEach((fn) => fn());
}
$('#introNext').addEventListener('click', () => {
  const tr = $('#introTrack');
  if (introIndex() >= INTRO.length - 1) closeIntro();
  else tr.scrollTo({ left: (introIndex() + 1) * tr.clientWidth, behavior: 'smooth' });
});
$('#introSkip').addEventListener('click', closeIntro);
$('#introOpenSignin').addEventListener('click', showIntro);
$('#introOpenHome').addEventListener('click', showIntro);
if (!store.get('pl.introSeen', false)) showIntro();

initHome();
initPrompterControls();
initStudioControls();
initInstall();
initAuth();
