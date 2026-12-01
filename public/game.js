// Game layer for rehearsals: missions, challenges, status titles, sound effects and confetti.

// Rehearsal length is free to choose. Longer sessions bring more missions and more challenges.
// Missions never change the 100-point score: the score uses the same rubric for every length and difficulty.
export const LENGTHS = [2, 5, 10, 15, 30, 45, 60];
export const missionCount = (minutes) => (minutes <= 2 ? 3 : minutes <= 5 ? 4 : minutes <= 10 ? 5 : minutes <= 15 ? 6 : minutes <= 30 ? 7 : 8);

// Live challenges switched on by session length (the tough buyer also comes with a hard/extreme audience).
export const CHALLENGES = [
  { id: 'combo', minMinutes: 2, label: '❤️ คอมโบหัวใจเมื่อพูดโดนใจ' },
  { id: 'superfan', minMinutes: 5, label: '👑 ซุปเปอร์แฟนชมคุณกลางจอ' },
  { id: 'tough', minMinutes: 15, label: '🧐 ผู้ซื้อหินถามละเอียด', hardAny: true },
  { id: 'vip', minMinutes: 30, label: '💎 ลูกค้า VIP สั่งทีละหลายชิ้น' },
];
export const challengesFor = (minutes, diff) => CHALLENGES
  .filter((c) => minutes >= c.minMinutes || (c.hardAny && (diff === 'hard' || diff === 'extreme')))
  .map((c) => c.id);

// Status from the score of the latest rehearsal.
export const STATUSES = [
  { min: 81, ico: '👑', name: 'โคตรเทพไลฟ์สดล้านแตก' },
  { min: 61, ico: '🔥', name: 'จารย์ไลฟ์สดมาเอง' },
  { min: 41, ico: '🌱', name: 'นักไลฟ์ฝึกหัด' },
  { min: 0, ico: '🐣', name: 'ไลฟ์อ่อนด๋อย' },
];
export const statusOf = (score) => STATUSES.find((x) => (Number(score) || 0) >= x.min);
export const nextStatus = (score) => [...STATUSES].reverse().find((x) => x.min > (Number(score) || 0)) || null;

// Targets are written for a 15-minute "normal" session and scaled by length.
export const MISSION_POOL = [
  { id: 'viewers', group: 'audience', ico: '👥', base: 60, scale: 'viewers', label: (n) => `มีผู้ชมพร้อมกัน ${n} คน` },
  { id: 'engage', group: 'audience', ico: '💬', base: 100, scale: 'audience', label: (n) => `ได้การมีส่วนร่วม ${n} ครั้ง` },
  { id: 'hearts', group: 'audience', ico: '💗', base: 300, scale: 'audience', label: (n) => `ได้หัวใจ ${n} ดวง` },
  { id: 'orders', group: 'sales', ico: '🛒', base: 10, scale: 'audience', label: (n) => `มีคนซื้อ ${n} ชิ้น` },
  { id: 'cta', group: 'sales', ico: '🧺', base: 5, scale: 'host', label: (n) => `ชวนกดตะกร้า ${n} ครั้ง` },
  { id: 'flash', group: 'sales', ico: '⚡', base: 1, scale: 'flag', minMinutes: 5, label: () => 'ปิดแฟลชเซลสำเร็จ 1 ครั้ง' },
  { id: 'score', group: 'skill', ico: '🏆', base: 70, scale: 'score', end: true, label: (n) => `คะแนนรวม ${n}% ขึ้นไป` },
  { id: 'answers', group: 'skill', ico: '❓', base: 5, scale: 'host', label: (n) => `ตอบคำถามผู้ชม ${n} ข้อ` },
  { id: 'names', group: 'skill', ico: '🙋', base: 4, scale: 'host', label: (n) => `เรียกชื่อผู้ชม ${n} ครั้ง` },
  { id: 'nosilence', group: 'skill', ico: '🔇', base: 1, scale: 'flag', end: true, label: () => 'ไม่เงียบเกิน 10 วินาทีเลย' },
  { id: 'clean', group: 'skill', ico: '✅', base: 1, scale: 'flag', end: true, tiktokOnly: true, label: () => 'ไม่พูดคำต้องห้ามเลย' },
  // product knowledge: say the product's name, prepared selling points, specs and quality/guarantee
  { id: 'pname', group: 'product', ico: '🏷️', base: 8, scale: 'host', label: (n) => `พูดชื่อสินค้า ${n} ครั้ง` },
  { id: 'features', group: 'product', ico: '✨', base: 0, scale: 'points', needs: 'points', label: (n) => `พูดจุดเด่นที่เตรียมไว้ ${n} ข้อ` },
  { id: 'specs', group: 'product', ico: '📐', base: 0, scale: 'specs', needs: 'specs', label: (n) => `พูดสเปก/คุณสมบัติ ${n} ข้อ` },
  { id: 'allproducts', group: 'product', ico: '🔁', base: 0, scale: 'products', needs: 'products', label: (n) => `ขายครบทุกชิ้นตามคิว ${n} ชิ้น` },
  { id: 'quality', group: 'product', ico: '🛡️', base: 1, scale: 'flag', minMinutes: 5, label: () => 'พูดถึงคุณภาพ การรับประกัน หรือใบรับรอง' },
  // challenges (only when that challenge is on for this session)
  { id: 'combo', group: 'challenge', ico: '🔥', base: 20, scale: 'combo', feature: 'combo', minMinutes: 5, label: (n) => `ทำคอมโบหัวใจ x${n}` },
  { id: 'superfan', group: 'challenge', ico: '👑', base: 2, scale: 'feature', feature: 'superfan', label: (n) => `ได้ซุปเปอร์แฟน ${n} คน` },
  { id: 'tough', group: 'challenge', ico: '🧐', base: 3, scale: 'feature', feature: 'tough', label: (n) => `ตอบผู้ซื้อหินครบ ${n} ข้อ` },
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// harder crowds come and buy less, so audience targets come down to stay fair
const DIFF_K = { easy: 1.15, normal: 1, hard: 0.85, extreme: 0.75, chatty: 0.9 };

export function missionTarget(m, minutes, diff, facts = {}) {
  const f = minutes / 15;
  const dk = DIFF_K[diff] || 1;
  switch (m.scale) {
    case 'viewers': return Math.max(10, Math.round(m.base * clamp(0.4 + 0.6 * f, 0.4, 1.5) * dk));
    case 'audience': return Math.max(2, Math.round(m.base * clamp(f, 0.2, 4) * dk));
    case 'host': return Math.max(2, Math.round(m.base * clamp(f, 0.4, 4)));
    case 'combo': return Math.max(8, Math.round(m.base * clamp(0.6 + 0.4 * f, 0.6, 1.4)));
    case 'feature': return Math.max(1, Math.round(m.base * clamp(f, 0.5, 3)));
    case 'points': return Math.min(facts.points || 0, Math.max(2, Math.round((facts.points || 0) * clamp(0.5 + 0.25 * f, 0.5, 1))));
    case 'specs': return Math.min(facts.specs || 0, Math.max(1, Math.round((facts.specs || 0) * clamp(0.4 + 0.3 * f, 0.4, 1))));
    case 'products': return facts.products || 0;
    case 'score': return 70;
    default: return 1;
  }
}

// Missions for this session: one from each group first (product, audience, sales, skill, challenge), the rest random.
// facts = { points, specs }: how many selling points / specs the basket's products have.
export function pickMissions({ minutes, diff, skin, facts = {} }) {
  const on = challengesFor(minutes, diff);
  const ok = MISSION_POOL.filter((m) => (!m.feature || on.includes(m.feature))
    && (!m.tiktokOnly || skin === 'tiktok') && minutes >= (m.minMinutes || 0)
    && (!m.needs || (facts[m.needs] || 0) >= ({ points: 2, specs: 1, products: 2 }[m.needs] || 1)));
  const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
  const n = missionCount(minutes);
  // with several products, selling every one of them in its time slot is always a mission
  const chosen = ok.filter((m) => m.id === 'allproducts');
  for (const g of ['product', 'audience', 'sales', 'skill', 'challenge']) {
    if (chosen.some((x) => x.group === g)) continue;
    if (chosen.length >= n) break;
    const m = shuffle(ok.filter((x) => x.group === g))[0];
    if (m) chosen.push(m);
  }
  for (const m of shuffle(ok)) { if (chosen.length >= n) break; if (!chosen.includes(m)) chosen.push(m); }
  return chosen.map((m) => {
    const target = missionTarget(m, minutes, diff, facts);
    return { id: m.id, ico: m.ico, end: !!m.end, flag: m.scale === 'flag', target, text: m.label(target), done: false, failed: false, progress: 0 };
  });
}

/* ---------------- sound effects (synthesised, no files) ---------------- */
let ac = null;
let muted = false;
export const setMuted = (m) => { muted = m; if (m) music.stop(); };
export function sfxInit() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { ac = null; } }
  ac?.resume?.();
}
function tone(freq, at, dur, type = 'sine', gain = 0.1, slideTo = null, dest = null) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(dest || ac.destination);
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
  // the host got on a roll: a sparkly run of bells
  sparkle() { if (!can()) return; const t = ac.currentTime; [1319, 1568, 1976, 2637].forEach((f, i) => { tone(f, t + i * 0.09, 0.7, 'sine', 0.05); tone(f * 1.5, t + i * 0.09, 0.4, 'sine', 0.015); }); },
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

/* ---------------- hype music: a soft groove while the host is on a roll ---------------- */
// Level 0 = silent, 1 = pad + soft beat, 2 = adds bass, claps and a sparkly arpeggio.
// Kept quiet so it sits under the host's voice; it fades in and out over ~2 s.
const BPM = 104, STEP = 60 / BPM / 4;
const CHORDS = [[261.6, 329.6, 392.0], [196.0, 246.9, 293.7], [220.0, 261.6, 329.6], [174.6, 220.0, 261.6]]; // C G Am F
let mBus = null, mLevel = 0, mTimer = null, mStep = 0, mNext = 0, mStopAt = 0, hatBuf = null;
function hat(at, gain, freq, dur) {
  if (!hatBuf) {
    hatBuf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.3), ac.sampleRate);
    const d = hatBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = hatBuf; f.type = freq > 4000 ? 'highpass' : 'bandpass'; f.frequency.value = freq;
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(mBus);
  src.start(at); src.stop(at + dur + 0.02);
}
function playStep(i, at) {
  const bar = Math.floor(i / 16) % 4, s = i % 16, ch = CHORDS[bar];
  if (s === 0) ch.forEach((f) => tone(f, at, STEP * 16, 'triangle', 0.022, null, mBus)); // pad
  if (s === 0 || s === 8 || (mLevel > 1 && s === 10)) tone(110, at, 0.28, 'sine', 0.16, 42, mBus); // kick
  if (s % 4 === 2) hat(at, 0.03, 7000, 0.05);
  if (mLevel > 1) {
    if ([0, 3, 8, 11].includes(s)) tone(ch[0] / 2, at, STEP * 2.6, 'triangle', 0.06, null, mBus); // bass
    if (s === 4 || s === 12) hat(at, 0.05, 1500, 0.12); // clap
    if (s % 2 === 0) tone(ch[(s / 2) % 3] * 2, at, 0.22, 'sine', 0.018, null, mBus); // arpeggio
  }
}
function schedule() {
  if (!ac) return;
  if (!mLevel && ac.currentTime > mStopAt) { clearInterval(mTimer); mTimer = null; return; }
  while (mNext < ac.currentTime + 0.25) { playStep(mStep++, mNext); mNext += STEP; }
}
export const music = {
  get level() { return mLevel; },
  set(level) {
    if (!can()) level = 0;
    if (level === mLevel) return;
    const t = ac?.currentTime || 0;
    if (level > 0) {
      if (!mBus) { mBus = ac.createGain(); mBus.gain.value = 0.0001; mBus.connect(ac.destination); }
      mBus.gain.cancelScheduledValues(t);
      mBus.gain.setValueAtTime(Math.max(0.0001, mBus.gain.value), t);
      mBus.gain.exponentialRampToValueAtTime(level > 1 ? 0.75 : 0.55, t + 2);
      if (!mTimer) { mStep = 0; mNext = t + 0.05; mTimer = setInterval(schedule, 60); }
    } else if (mBus) {
      mBus.gain.cancelScheduledValues(t);
      mBus.gain.setValueAtTime(Math.max(0.0001, mBus.gain.value), t);
      mBus.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
      mStopAt = t + 2.4;
    }
    mLevel = level;
  },
  stop() {
    mLevel = 0;
    if (mBus && ac) { mBus.gain.cancelScheduledValues(ac.currentTime); mBus.gain.setValueAtTime(0.0001, ac.currentTime); }
    clearInterval(mTimer); mTimer = null;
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
  pname: (l) => `พูดชื่อสินค้าอีก ${l} ครั้ง คนเพิ่งเข้ามาจะได้รู้ว่าขายอะไร 🏷️`,
  features: (l) => `พูดจุดเด่นที่เตรียมไว้อีก ${l} ข้อ! ✨`,
  specs: (l) => `เล่าสเปกอีก ${l} ข้อ! 📐`,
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
