// Game layer for rehearsals: levels, random missions, sound effects and confetti.
// Missions never change the 100-point score: the score uses the same rubric at every level.

// Pass a level by completing 3 of its 5 missions in a full session of at least `passMin` minutes.
export const STAGES = [
  { n: 1, name: 'มือใหม่หัดไลฟ์', minutes: [2, 5], diffs: ['easy', 'normal'], features: [], passMin: 5 },
  { n: 2, name: 'นักขายฝึกหัด', minutes: [2, 5, 15], diffs: ['easy', 'normal'], features: ['combo'], passMin: 15 },
  { n: 3, name: 'นักขายตัวจริง', minutes: [2, 5, 15, 30], diffs: ['easy', 'normal', 'hard'], features: ['combo', 'superfan', 'tough'], passMin: 30 },
  { n: 4, name: 'ไลฟ์สตาร์', minutes: [2, 5, 15, 30, 60], diffs: ['easy', 'normal', 'hard', 'extreme'], features: ['combo', 'superfan', 'tough', 'vip'], passMin: 60 },
  { n: 5, name: 'ตำนานไลฟ์', minutes: [2, 5, 15, 30, 60], diffs: ['easy', 'normal', 'hard', 'extreme'], features: ['combo', 'superfan', 'tough', 'vip'], passMin: null },
];
export const PASS_NEED = 3;
export const FEATURE_LABEL = {
  combo: '❤️ คอมโบหัวใจเมื่อพูดโดนใจ',
  superfan: '👑 ซุปเปอร์แฟนชมคุณกลางจอ',
  tough: '🧐 ผู้ซื้อหินถามละเอียด (ระดับยาก)',
  vip: '💎 ลูกค้า VIP สั่งทีละหลายชิ้น',
};
export const DIFF_UNLOCK_LABEL = { hard: 'ยาก', extreme: 'นรก' };

// Targets are written for a 15-minute level-2 "normal" session and scaled from there.
export const MISSION_POOL = [
  { id: 'viewers', group: 'audience', ico: '👥', base: 60, scale: 'viewers', label: (n) => `มีผู้ชมพร้อมกัน ${n} คน` },
  { id: 'engage', group: 'audience', ico: '💬', base: 100, scale: 'audience', label: (n) => `ได้การมีส่วนร่วม ${n} ครั้ง` },
  { id: 'hearts', group: 'audience', ico: '💗', base: 300, scale: 'audience', label: (n) => `ได้หัวใจ ${n} ดวง` },
  { id: 'orders', group: 'sales', ico: '🛒', base: 10, scale: 'audience', label: (n) => `มีคนซื้อ ${n} ชิ้น` },
  { id: 'cta', group: 'sales', ico: '🧺', base: 5, scale: 'host', label: (n) => `ชวนกดตะกร้า ${n} ครั้ง` },
  { id: 'flash', group: 'sales', ico: '⚡', base: 1, scale: 'flag', label: () => 'ปิดแฟลชเซลสำเร็จ 1 ครั้ง' },
  { id: 'score', group: 'skill', ico: '🏆', base: 70, scale: 'score', end: true, label: (n) => `คะแนนรวม ${n}% ขึ้นไป` },
  { id: 'answers', group: 'skill', ico: '❓', base: 5, scale: 'host', label: (n) => `ตอบคำถามผู้ชม ${n} ข้อ` },
  { id: 'names', group: 'skill', ico: '🙋', base: 4, scale: 'host', label: (n) => `เรียกชื่อผู้ชม ${n} ครั้ง` },
  { id: 'nosilence', group: 'skill', ico: '🔇', base: 1, scale: 'flag', end: true, label: () => 'ไม่เงียบเกิน 10 วินาทีเลย' },
  { id: 'clean', group: 'skill', ico: '✅', base: 1, scale: 'flag', end: true, tiktokOnly: true, label: () => 'ไม่พูดคำต้องห้ามเลย' },
  { id: 'combo', group: 'feature', ico: '🔥', base: 20, scale: 'combo', feature: 'combo', label: (n) => `ทำคอมโบหัวใจ x${n}` },
  { id: 'superfan', group: 'feature', ico: '👑', base: 2, scale: 'feature', feature: 'superfan', label: (n) => `ได้ซุปเปอร์แฟน ${n} คน` },
  { id: 'tough', group: 'feature', ico: '🧐', base: 3, scale: 'feature', feature: 'tough', hardOnly: true, label: (n) => `ตอบผู้ซื้อหินครบ ${n} ข้อ` },
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const STAGE_K = [0.8, 1, 1.15, 1.3, 1.45];
// harder crowds come and buy less, so audience targets come down to stay fair
const DIFF_K = { easy: 1.15, normal: 1, hard: 0.85, extreme: 0.75 };
const SCORE_TARGET = [60, 70, 75, 80, 85];

export function missionTarget(m, minutes, stage, diff) {
  const f = minutes / 15;
  const sk = STAGE_K[stage - 1] || 1;
  const dk = DIFF_K[diff] || 1;
  switch (m.scale) {
    case 'viewers': return Math.max(10, Math.round(m.base * clamp(0.4 + 0.6 * f, 0.4, 1.5) * sk * dk));
    case 'audience': return Math.max(2, Math.round(m.base * clamp(f, 0.2, 4) * sk * dk));
    case 'host': return Math.max(2, Math.round(m.base * clamp(f, 0.4, 4) * sk));
    case 'combo': return Math.max(8, Math.round(m.base * clamp(0.6 + 0.4 * f, 0.6, 1.4) * sk));
    case 'feature': return Math.max(1, Math.round(m.base * clamp(f, 0.5, 3)));
    case 'score': return SCORE_TARGET[stage - 1] || 70;
    default: return 1;
  }
}

// Five random missions: at least one audience, one sales and one skill mission, the rest random.
export function pickMissions({ minutes, stage, diff, skin }) {
  const st = STAGES[stage - 1];
  const ok = MISSION_POOL.filter((m) => (!m.feature || st.features.includes(m.feature))
    && (!m.tiktokOnly || skin === 'tiktok') && (!m.hardOnly || diff === 'hard' || diff === 'extreme') && (m.id !== 'flash' || minutes >= 5));
  const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
  const chosen = [];
  for (const g of ['audience', 'sales', 'skill']) { const m = shuffle(ok.filter((x) => x.group === g))[0]; if (m) chosen.push(m); }
  for (const m of shuffle(ok)) { if (chosen.length >= 5) break; if (!chosen.includes(m)) chosen.push(m); }
  return chosen.map((m) => {
    const target = missionTarget(m, minutes, stage, diff);
    return { id: m.id, ico: m.ico, end: !!m.end, flag: m.scale === 'flag', target, text: m.label(target), done: false, failed: false, progress: 0 };
  });
}

/* ---------------- sound effects (synthesised, no files) ---------------- */
let ac = null;
let muted = false;
export const setMuted = (m) => { muted = m; };
export function sfxInit() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { ac = null; } }
  ac?.resume?.();
}
function tone(freq, at, dur, type = 'sine', gain = 0.1, slideTo = null) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(ac.destination);
  o.start(at); o.stop(at + dur + 0.05);
}
function noise(at, dur, gain = 0.08, freq = 1800) {
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i / 900));
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.7;
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(ac.destination);
  src.start(at);
}
const can = () => ac && !muted && ac.state === 'running';
export const sfx = {
  // a sale: shop-counter bell
  bell() { if (!can()) return; const t = ac.currentTime; tone(1568, t, 0.9, 'sine', 0.09); tone(2352, t, 0.6, 'sine', 0.04); tone(3136, t + 0.01, 0.35, 'sine', 0.02); },
  // the host hit a selling point: soft rising chime
  chime() { if (!can()) return; const t = ac.currentTime; [1047, 1319, 1568].forEach((f, i) => tone(f, t + i * 0.07, 0.35, 'triangle', 0.05)); },
  // combo milestone
  combo() { if (!can()) return; const t = ac.currentTime; [784, 988, 1175, 1568].forEach((f, i) => tone(f, t + i * 0.06, 0.3, 'square', 0.025)); },
  // superfan, mission done, level up: crowd cheer + fanfare
  cheer() {
    if (!can()) return;
    const t = ac.currentTime;
    for (let i = 0; i < 6; i++) noise(t + i * 0.12, 0.5, 0.05, 1200 + Math.random() * 1600);
    [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.09, 0.45, 'triangle', 0.06));
    tone(600, t + 0.1, 0.5, 'sine', 0.03, 1200);
  },
};

/* ---------------- confetti ---------------- */
const COLORS = ['#ff2e63', '#ffb627', '#36d399', '#6aa8ff', '#c084fc', '#ffffff'];
export function confetti(container, n = 60) {
  if (!container || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    p.className = 'confetti';
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = COLORS[i % COLORS.length];
    p.style.setProperty('--dx', `${Math.round(Math.random() * 160 - 80)}px`);
    p.style.setProperty('--rot', `${Math.round(Math.random() * 720 - 360)}deg`);
    p.style.animationDelay = `${Math.random() * 0.35}s`;
    p.style.animationDuration = `${1.6 + Math.random() * 1.2}s`;
    container.append(p);
    setTimeout(() => p.remove(), 3400);
  }
}

// Balloons that float up from the bottom.
export function balloons(container, n = 8) {
  if (!container || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < n; i++) {
    const b = document.createElement('i');
    b.className = 'balloon';
    b.textContent = '🎈';
    b.style.left = `${4 + Math.random() * 86}%`;
    b.style.filter = `hue-rotate(${Math.round(Math.random() * 360)}deg)`;
    b.style.animationDelay = `${Math.random() * 0.9}s`;
    b.style.animationDuration = `${3 + Math.random() * 1.6}s`;
    container.append(b);
    setTimeout(() => b.remove(), 5800);
  }
}

// Praise for a selling move, and "almost there" lines for missions.
export const PRAISE = {
  greet: ['ทักทายอบอุ่นมาก 👋', 'เปิดไลฟ์ได้ดี! 👋'],
  benefit: ['จุดเด่นชัดเจน ✨', 'อธิบายเข้าใจง่าย 👍'],
  demo: ['โชว์สินค้าเห็นภาพ! 👀', 'เดโมดีมาก 👀'],
  proof: ['เพิ่มความน่าเชื่อถือ 💯', 'รีวิวช่วยได้เยอะ 💯'],
  price: ['บอกราคาชัด ดีมาก! 💰', 'ราคาโดนใจ 💰'],
  urgency: ['เร่งได้จังหวะ ⏰', 'สร้างความตื่นเต้นได้ดี ⏰'],
  cta: ['ชวนกดตะกร้าได้ดี! 🧺', 'ปิดการขายชัดเจน 🧺'],
  engage: ['ชวนคุยเก่งมาก 💬', 'ผู้ชมอยากคุยด้วย 💬'],
  any: ['ทำดีมาก! 👏', 'เยี่ยมเลย! 🔥', 'ผู้ชมชอบมาก 💖', 'ปังมาก! ✨', 'มาถูกทางแล้ว 💪'],
};
export const NUDGE = {
  viewers: (l, t) => `อีกแค่ ${l} คน จะมีผู้ชมครบ ${t} คน! 👥`,
  engage: (l, t) => `อีก ${l} ครั้ง การมีส่วนร่วมจะครบ ${t}! 💬`,
  hearts: (l, t) => `อีก ${l} หัวใจ จะครบ ${t} ดวง! 💗`,
  orders: (l, t) => `ใกล้แล้ว! อีก ${l} ชิ้นจะขายได้ครบ ${t} ชิ้น 🛒`,
  cta: (l) => `ชวนกดตะกร้าอีก ${l} ครั้ง ภารกิจสำเร็จ! 🧺`,
  answers: (l) => `ตอบคำถามอีก ${l} ข้อ ก็ครบภารกิจ! ❓`,
  names: (l) => `เรียกชื่อผู้ชมอีก ${l} คน ก็ครบ! 🙋`,
  combo: (l, t) => `อีก ${l} คอมโบจะถึง x${t}! ❤️`,
  superfan: (l) => `อีก ${l} ซุปเปอร์แฟนก็ครบ! 👑`,
  tough: (l) => `ตอบผู้ซื้อหินอีก ${l} ข้อ! 🧐`,
};

// Tough-buyer questions from the product's real facts, plus haggling.
const STOP = new Set(['ได้', 'และ', 'ไม่', 'ค่ะ', 'ครับ', 'มี', 'เป็น', 'ที่', 'ใน', 'ของ', 'แต่', 'ถ้า', 'ควร', 'ทั้ง', 'แบบ']);
const tokens = (s) => String(s).split(/[\s,./()“”"]+/).map((x) => x.trim()).filter((x) => x.length >= 2 && !STOP.has(x));
export function toughQuestions(info, price) {
  const qs = [];
  if (info) {
    info.faq.forEach(([q, a]) => qs.push({ t: `${q} ตอบให้ชัดนะคะ`, k: tokens(a || q).slice(0, 5) }));
    info.specs.slice(0, 3).forEach(([k, v]) => qs.push({ t: `${k}เท่าไหร่คะ ขอแบบละเอียด`, k: [...tokens(v).slice(0, 3), k] }));
    qs.push({ t: `รับประกันยังไงคะ ถ้าเสียทำยังไง`, k: [...tokens(info.guarantee || '').slice(0, 4), 'รับประกัน', 'เปลี่ยน', 'คืน'] });
    if (info.cert || info.quality) qs.push({ t: 'มีใบรับรองหรือมาตรฐานอะไรบ้างคะ ของแท้ไหม', k: [...tokens(`${info.cert || ''} ${info.quality || ''}`).slice(0, 4), 'อย', 'มาตรฐาน', 'แท้'] });
  }
  qs.push({ t: `${price} ยังแพงไป ลดได้อีกไหมคะ ถ้าซื้อ 2 ชิ้น`, k: ['ลด', 'แถม', 'โปร', 'ชิ้น', 'คุ้ม'] });
  qs.push({ t: 'ทำไมต้องซื้อร้านนี้ ร้านอื่นถูกกว่า', k: ['รับประกัน', 'ของแท้', 'แถม', 'คุณภาพ', 'รีวิว'] });
  return qs.map((x) => ({ ...x, k: x.k.length ? x.k : ['ค่ะ'] }));
}
