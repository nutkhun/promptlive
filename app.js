// PromptLive prototype. Everything runs in the browser: camera, mic, face analysis,
// Thai speech-to-text, the simulated audience, scoring and recording. Nothing is uploaded.

const CONFIG = {
  rehearsalMinutes: [15, 20, 25, 30], // user picks one for rehearsal
  demoMinutes: 2,                     // short option for trying the app
  liveMaxMinutes: 60,                 // pre-record live cap (adjust later)
  canvasW: 720,                       // saved video is vertical 9:16
  canvasH: 1280,
  videoBitsPerSecond: 2_500_000,
  mediapipeVersion: '0.10.14',
  faceModel: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
};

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
const fmtCount = (n) => (n >= 10000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : n.toLocaleString('en-US'));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } },
};
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
function weighted(weights) {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  let r = Math.random() * entries.reduce((s, [, w]) => s + w, 0);
  for (const [k, w] of entries) { if ((r -= w) <= 0) return k; }
  return entries[entries.length - 1][0];
}
const wordsRegex = (words) => new RegExp([...words].sort((a, b) => b.length - a.length).join('|'), 'gi');
const countMatches = (text, re) => (text.match(re) || []).length;

/* ---------------- Thai language data ---------------- */
const FILLERS = ['เอ่อ', 'อ่า', 'อืม', 'แบบว่า', 'คือแบบ', 'อะไรงี้', 'ประมาณว่า'];
const CTA_WORDS = ['กดตะกร้า', 'ตะกร้า', 'กดสั่ง', 'สั่งเลย', 'สั่งได้', 'กดซื้อ', 'ซื้อเลย', 'ลิงก์', 'ลิ้งค์',
  'โค้ดส่วนลด', 'โค้ด', 'ส่วนลด', 'โปรโมชั่น', 'โปร', 'วันนี้เท่านั้น', 'จำนวนจำกัด', 'หมดแล้วหมดเลย', 'รีบเลย', 'ซีเอฟ', 'cf'];
const FILLER_RE = wordsRegex(FILLERS);
const CTA_RE = wordsRegex(CTA_WORDS);

const NAMES = ['น้ำหวาน', 'มิ้นท์', 'ต้นข้าว', 'พี่ปุ้ย', 'แนนนี่', 'บอส', 'ฟ้าใส', 'จ๋าจ๋า', 'เจ๊หมวย', 'กอล์ฟ', 'ใบเตย',
  'พลอยใส', 'โอ๊ต', 'ป้าแดง', 'นุ่นนิ่ม', 'เฟิร์น', 'ตั้มโอ', 'แพรวา', 'บีม', 'ไอซ์', 'ส้มโอ', 'ขนมผิง', 'ปลาทอง', 'ลุงชัย'];
const HANDLES = ['mint_skincare', 'nong.ploy', 'beauty_jaa', 'golf1990', 'tukta.shop', 'fernn_', 'som_o', 'iceice.th', 'mameaw22'];

const BANK = {
  hello: ['สวัสดีค่าาา', 'มาแล้วค่ะ', 'สวัสดีครับ', 'เพิ่งเข้ามาค่ะ', 'ดูอยู่นะคะ', 'หวัดดีจ้า', 'มาจากหน้าฟีดค่ะ'],
  neutral: ['เสียงชัดดีค่ะ', 'ขอดูใกล้ ๆ หน่อยค่ะ', '{product}น่าสนใจนะ', 'ดูอยู่ค่ะ', 'ขอรีวิวหน่อยค่ะ', 'แสงสวยดี', 'ฟังอยู่ค่ะ', 'อธิบายอีกรอบได้ไหมคะ'],
  hype: ['CF ค่ะ', 'CF 1 ค่ะ', 'CF 2 ชิ้นค่ะ', 'สนใจค่ะ!', 'กดตะกร้าแล้วค่ะ', 'สั่งแล้วนะคะ', 'พูดเก่งมากกก', 'ปังมากแม่',
    'ของดีจริง ใช้อยู่ค่ะ', '{price} บาทคุ้มมาก', 'ตามมาจากไลฟ์ที่แล้วค่ะ', '❤️❤️❤️', 'สู้ ๆ นะคะ', 'ชอบวิธีพูดมากค่ะ'],
  bored: ['เงียบจัง', 'ขายอะไรคะเนี่ย', 'พูดดัง ๆ หน่อย', 'ไม่ค่อยได้ยินเลย', 'ไปละนะ', 'ง่วงเลย', 'ยังไม่เข้าเรื่องอีกหรอ'],
  tough: ['แพงไป ร้านอื่นถูกกว่า', 'ลดได้อีกไหม', 'รีวิวจริงป่าวเนี่ย', 'ใช้แล้วไม่เห็นเหมือนที่พูดเลย', 'ถามไปแล้วไม่ตอบ',
    'ของปลอมรึเปล่า', 'ขายแต่ของแพง', 'เทียบกับยี่ห้ออื่นแล้วต่างกันยังไง'],
};
const GIFTS = [['🌹', 'กุหลาบ'], ['🎁', 'กล่องของขวัญ'], ['💎', 'เพชร'], ['🍦', 'ไอศกรีม'], ['🦄', 'ยูนิคอร์น'], ['🚀', 'จรวด']];

function questionBank() {
  const p = String(settings.price || '').trim();
  const prod = settings.product || 'สินค้า';
  return [
    { text: 'ราคาเท่าไหร่คะ', kws: ['บาท', 'ราคา', p] },
    { text: 'ตัวนี้กี่บาทคะแม่ค้า', kws: ['บาท', 'ราคา', p] },
    { text: 'ส่งต่างจังหวัดไหมคะ', kws: ['ส่ง', 'จังหวัด'] },
    { text: 'ส่งฟรีไหมคะ', kws: ['ส่งฟรี', 'ฟรี', 'ค่าส่ง'] },
    { text: 'สั่งวันนี้กี่วันถึงคะ', kws: ['วัน', 'ถึง', 'ส่ง'] },
    { text: 'ใช้ยังไงคะ', kws: ['ใช้', 'ทา', 'วิธี'] },
    { text: `${prod}ของแท้ไหมคะ`, kws: ['แท้', 'รับรอง', 'อย'] },
    { text: 'มีโปรไหมคะวันนี้', kws: ['โปร', 'ลด', 'แถม', 'โค้ด'] },
    { text: 'มีโค้ดส่วนลดไหมคะ', kws: ['โค้ด', 'ลด', 'โปร'] },
    { text: 'เก็บเงินปลายทางได้ไหมคะ', kws: ['ปลายทาง', 'เก็บเงิน'] },
    { text: 'ดีกว่ายี่ห้ออื่นยังไงคะ', kws: ['ดีกว่า', 'ต่าง', 'จุดเด่น', 'พิเศษ'] },
    { text: 'มีรีวิวลูกค้าไหมคะ', kws: ['รีวิว', 'ลูกค้า'] },
    { text: 'รับประกันไหมคะ', kws: ['ประกัน', 'เคลม', 'คืน', 'เปลี่ยน'] },
  ];
}

const DEFAULT_SCRIPT = `สวัสดีค่ะทุกคน ยินดีต้อนรับเข้าไลฟ์นะคะ ใครเพิ่งเข้ามาพิมพ์ "มาแล้ว" ให้หน่อยค่ะ

ใครผิวหมอง ไม่สดใส ต้องดูตัวนี้เลย เซรั่มวิตามินซีตัวดัง

จุดเด่นที่ 1 เนื้อบางเบา ซึมไว ไม่เหนียวเหนอะหนะ
จุดเด่นที่ 2 ใช้ต่อเนื่อง 7 วัน ผิวดูกระจ่างใสขึ้น
จุดเด่นที่ 3 อ่อนโยน ผิวแพ้ง่ายก็ใช้ได้

ราคาปกติ 590 บาท แต่ในไลฟ์นี้เหลือแค่ 299 บาทเท่านั้น!
กดตะกร้าด้านล่างได้เลยค่ะ ของมีจำนวนจำกัด

ใครมีคำถาม พิมพ์ถามได้เลยนะคะ ตอบทุกคอมเมนต์ค่ะ`;

/* ---------------- settings ---------------- */
const DEFAULTS = {
  mode: 'rehearsal', minutes: 15, skin: 'shortvideo', difficulty: 'normal',
  host: 'ร้านผิวใสบายใจ', product: 'เซรั่มวิตามินซี', price: '299', script: DEFAULT_SCRIPT,
  prompter: true, record: true,
};
let settings = { ...DEFAULTS, ...store.get('pl.settings', {}) };
if (![CONFIG.demoMinutes, ...CONFIG.rehearsalMinutes].includes(settings.minutes)) settings.minutes = DEFAULTS.minutes;
const saveSettings = () => store.set('pl.settings', settings);

function renderHome() {
  $$('.js-livemax').forEach((e) => (e.textContent = CONFIG.liveMaxMinutes));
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
  $$('.chips[data-key]').forEach((group) => {
    group.querySelectorAll('.chip').forEach((c) => {
      const on = String(settings[group.dataset.key]) === c.dataset.value;
      c.classList.toggle('is-on', on);
      c.setAttribute('aria-pressed', String(on));
    });
  });
  renderHistory();
}

function initHome() {
  const dur = $('#durChips');
  [CONFIG.demoMinutes, ...CONFIG.rehearsalMinutes].forEach((m) => {
    const b = el('button', 'chip', m === CONFIG.demoMinutes ? `ทดลอง ${m} นาที` : `${m} นาที`);
    b.type = 'button';
    b.dataset.value = String(m);
    dur.append(b);
  });
  $$('[data-mode]').forEach((b) => b.addEventListener('click', () => { settings.mode = b.dataset.mode; saveSettings(); renderHome(); }));
  $$('.chips[data-key]').forEach((group) => group.addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (!c) return;
    const key = group.dataset.key;
    settings[key] = key === 'minutes' ? Number(c.dataset.value) : c.dataset.value;
    saveSettings(); renderHome();
  }));
  ['host', 'product', 'price', 'script'].forEach((id) => {
    const input = $('#' + id);
    input.value = settings[id];
    input.addEventListener('input', () => { settings[id] = input.value; saveSettings(); });
  });
  ['prompter', 'record'].forEach((id) => {
    const input = $('#' + id);
    input.checked = !!settings[id];
    input.addEventListener('change', () => { settings[id] = input.checked; saveSettings(); });
  });
  $('#startBtn').addEventListener('click', openStudio);
  renderHome();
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

/* ---------------- screens ---------------- */
function showScreen(id) {
  ['home', 'studio', 'result'].forEach((s) => ($('#' + s).hidden = s !== id));
  document.body.classList.toggle('in-studio', id === 'studio');
  window.scrollTo(0, 0);
}

/* ---------------- session state ---------------- */
let S = {};
const elapsed = () => (S.t0 == null ? 0 : (performance.now() - S.t0) / 1000);
const newBucket = () => ({ aN: 0, speakN: 0, eSum: 0, faceN: 0, seen: 0, facing: 0, smile: 0 });
const sensor = (k, state) => { const li = $(`#sensors li[data-k="${k}"]`); if (li) li.dataset.state = state; };

async function openStudio() {
  S = { t0: null, finals: [], interim: '', srResults: 0 };
  showScreen('studio');
  const frame = $('#frame');
  frame.className = `frame skin-${settings.skin} mode-${settings.mode}`;
  document.querySelector('.side').classList.toggle('mode-live-side', settings.mode === 'live');
  const host = settings.host.trim() || 'ร้านของฉัน';
  $('#hostLabel').textContent = host;
  $('#hostAvatar').textContent = Array.from(host.replace(/^[เแโใไ]/, ''))[0] || 'ร';
  $('#hostSub').textContent = settings.skin === 'mall' ? '⭐ 4.9 · ผู้ติดตาม 8.2K' : 'ผู้ติดตาม 12.4K';
  $('#followBtn').textContent = settings.skin === 'mall' ? 'ติดตามร้าน' : 'ติดตาม';
  $('#pName').textContent = settings.product.trim() || 'สินค้าของฉัน';
  $('#pPrice').textContent = '฿' + (settings.price.trim() || '0');
  $('#modeTag').textContent = settings.mode === 'rehearsal' ? `ซ้อม · ${settings.minutes} นาที` : 'อัดไลฟ์';
  $('#timer').textContent = '00:00';
  $('#viewerCount').textContent = '0';
  $('#cartCount').textContent = '0';
  $('#recDot').hidden = true;
  ['comments', 'gifts', 'hearts'].forEach((id) => $('#' + id).replaceChildren());
  $('#coach').hidden = true;
  $('#liveTranscript').replaceChildren(el('span', 'muted', 'ยังไม่มีข้อความ'));
  ['cam', 'mic', 'face', 'speech', 'rec'].forEach((k) => sensor(k, 'wait'));
  if (!settings.record) sensor('rec', 'off');
  setupPrompter();
  $('#ready').hidden = false;
  $('#goBtn').disabled = true;
  $('#goBtn').textContent = settings.mode === 'rehearsal' ? 'เริ่มซ้อม' : 'เริ่มไลฟ์ (เริ่มอัดทันที)';
  $('#readyMsg').textContent = 'กำลังเปิดกล้องและไมโครโฟน...';
  updateSide();
  try {
    await startCamera();
    sensor('cam', 'ok'); sensor('mic', 'ok');
    $('#readyMsg').textContent = 'จัดกล้องให้เห็นหน้าชัด ๆ อยู่กลางจอ แสงอยู่ด้านหน้า แล้วกดเริ่ม';
    $('#goBtn').disabled = false;
  } catch (err) {
    sensor('cam', 'off'); sensor('mic', 'off');
    $('#readyMsg').textContent = cameraErrorText(err);
    return;
  }
  loadFace();
  if (!SR) sensor('speech', 'off');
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
    // auto gain off so loudness reflects how the speaker actually projects
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
  });
  const cam = $('#cam');
  cam.srcObject = S.stream;
  await cam.play().catch(() => {});
}

function stopMedia() {
  S.stream?.getTracks().forEach((t) => t.stop());
  try { S.ac?.close(); } catch { /* already closed */ }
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
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: CONFIG.faceModel, delegate },
        runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true,
      });
      try { faceLm = await mp.FaceLandmarker.createFromOptions(fileset, opts('GPU')); }
      catch { faceLm = await mp.FaceLandmarker.createFromOptions(fileset, opts('CPU')); }
      sensor('face', 'ok');
    } catch (e) {
      console.warn('Face analysis unavailable', e);
      sensor('face', 'off');
    } finally {
      faceLoading = null;
    }
  })();
}

function sampleFace() {
  const cam = $('#cam');
  if (!faceLm || cam.readyState < 2) return;
  let r;
  try { r = faceLm.detectForVideo(cam, performance.now()); } catch { return; }
  const b = S.bucket;
  b.faceN++;
  if (!r.faceLandmarks?.length) return; // no face counts as not looking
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

/* ---------------- audio energy ---------------- */
function initAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    S.ac = new AC();
    S.ac.resume?.();
    const src = S.ac.createMediaStreamSource(S.stream);
    S.an = S.ac.createAnalyser();
    S.an.fftSize = 1024;
    src.connect(S.an);
    S.abuf = new Float32Array(S.an.fftSize);
    S.floor = -60;
  } catch (e) {
    console.warn(e);
    S.an = null;
    sensor('mic', 'off');
  }
}

function sampleAudio() {
  if (!S.an) return;
  S.an.getFloatTimeDomainData(S.abuf);
  let sum = 0;
  for (let i = 0; i < S.abuf.length; i++) sum += S.abuf[i] * S.abuf[i];
  const db = 20 * Math.log10(Math.sqrt(sum / S.abuf.length) + 1e-9);
  // adaptive noise floor: drops fast to quiet moments, creeps up slowly
  if (db < S.floor) S.floor = lerp(S.floor, db, 0.3); else S.floor += 0.015;
  S.floor = Math.max(S.floor, -90);
  const above = db - S.floor;
  const b = S.bucket;
  b.aN++;
  if (above > 10) { b.speakN++; b.eSum += clamp((above - 10) / 28); }
}

/* ---------------- Thai speech recognition ---------------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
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
      if (['not-allowed', 'service-not-allowed', 'language-not-supported'].includes(e.error)) { S.srDead = true; sensor('speech', 'off'); }
    };
    rec.onend = () => {
      if (S.listening && !S.srDead) setTimeout(() => { try { rec.start(); } catch { /* already started */ } }, 250);
    };
    rec.start();
    S.rec = rec;
  } catch {
    sensor('speech', 'off');
  }
}

function onFinal(txt) {
  if (S.t0 == null || !S.running) return;
  const t = elapsed();
  S.srResults++;
  sensor('speech', 'ok');
  S.finals.push({ t, text: txt });
  if (countMatches(txt, CTA_RE)) S.lastCtaAt = t;
  const f = countMatches(txt, FILLER_RE);
  if (f) { S.recentFillerAt = t; S.recentFillers += f; }
  for (const q of S.pending) {
    if (q.answered || t - q.t > 45) continue;
    if (q.kws.some((k) => k && txt.includes(k))) {
      q.answered = true;
      q.el?.classList.add('answered');
      S.boostAt = t;
    }
  }
  for (const n of S.recentNames) {
    if (txt.includes(n)) { S.shoutouts++; S.boostAt = t; S.recentNames.delete(n); }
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

/* ---------------- teleprompter ---------------- */
function setupPrompter() {
  const script = settings.script.trim() || `${settings.product} ราคา ${settings.price} บาท`;
  $('#prompterText').replaceChildren(...script.split(/\n+/).map((p) => el('p', null, p)));
  S.tpOffset = 0;
  S.tpSpeed = store.get('pl.tpSpeed', 1);
  S.tpPlaying = false;
  $('#prompterText').style.transform = 'translateY(0)';
  $('#prompter').hidden = !settings.prompter;
  $('#tpShow').hidden = true;
  $('#frame').classList.toggle('no-prompter', !settings.prompter);
  renderTp();
}
function renderTp() {
  $('#tpSpeed').textContent = `${S.tpSpeed}x`;
  $('#tpPlay').textContent = S.tpPlaying ? '⏸' : '▶';
}
function startPrompter() {
  if (!settings.prompter) return;
  S.tpPlaying = true;
  renderTp();
  let last = performance.now();
  const step = (now) => {
    if (!S.running) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (S.tpPlaying) {
      const max = Math.max(0, $('#prompterText').scrollHeight - $('#prompterView').clientHeight * 0.45);
      S.tpOffset = Math.min(max, S.tpOffset + 16 * S.tpSpeed * dt);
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
  $('#tpHide').addEventListener('click', () => { $('#prompter').hidden = true; $('#tpShow').hidden = false; $('#frame').classList.add('no-prompter'); });
  $('#tpShow').addEventListener('click', () => { $('#prompter').hidden = false; $('#tpShow').hidden = true; $('#frame').classList.remove('no-prompter'); });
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
  try {
    S.recorder = new MediaRecorder(out, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: CONFIG.videoBitsPerSecond });
  } catch {
    try { S.recorder = new MediaRecorder(out); } catch { S.recording = false; sensor('rec', 'off'); return; }
  }
  S.chunks = [];
  S.recorder.ondataavailable = (e) => { if (e.data && e.data.size) S.chunks.push(e.data); };
  S.recorder.start(1000);
  sensor('rec', 'ok');
  $('#recDot').hidden = false;
}

function stopRecording() {
  return new Promise((resolve) => {
    const r = S.recorder;
    const done = () => { S.recording = false; cancelAnimationFrame(S.drawRaf); };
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

async function go() {
  $('#ready').hidden = true;
  initAudio();          // inside the click so audio is allowed to start
  S.listening = true;
  startSpeech();
  await countdown();
  beginSession();
}

function beginSession() {
  Object.assign(S, {
    running: true, t0: performance.now(), timeline: [], bucket: newBucket(),
    mood: settings.mode === 'rehearsal' ? 0.35 : 0, moodLine: [], viewers: 0,
    pending: [], recentNames: new Set(), asked: 0, shoutouts: 0, gifts: 0, cart: 0, cues: [],
    lastCueAt: -99, lastCtaAt: 0, ctaCuedAt: -99, praiseAt: -99, lastQuestionAt: -99, boostAt: -99,
    recentFillerAt: -99, recentFillers: 0, lastSecond: 0, tick: 0, comments: 0,
  });
  S.limit = (settings.mode === 'rehearsal' ? settings.minutes : CONFIG.liveMaxMinutes) * 60;
  if (settings.record) startRecording();
  navigator.wakeLock?.request('screen').then((w) => (S.wake = w)).catch(() => {});
  S.timerId = setInterval(tick, 100);
  if (settings.mode === 'rehearsal') {
    S.viewers = baseViewers() * 0.25;
    scheduleComment(1200);
  }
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
  const b = S.bucket;
  S.timeline.push({
    speak: b.aN ? b.speakN / b.aN : 0,
    energy: b.speakN ? b.eSum / b.speakN : 0,
    facing: b.faceN ? b.facing / b.faceN : null,
    smile: b.faceN ? b.smile / b.faceN : null,
    seen: b.faceN ? b.seen / b.faceN : null,
  });
  S.bucket = newBucket();
  $('#timer').textContent = fmtTime(t);
  const left = S.limit - t;
  if (settings.mode === 'rehearsal') $('#modeTag').textContent = `ซ้อม · เหลือ ${fmtTime(left)}`;
  else if (left <= 60) $('#modeTag').textContent = `เหลือ ${fmtTime(left)}`;
  if (settings.mode === 'rehearsal') {
    updateMood(t);
    updateViewers(t);
    heartsAndGifts();
    coachTick(t);
    S.moodLine.push(S.mood);
  }
  updateSide();
  if (left <= 0) endSession();
}

function silenceRun() {
  let n = 0;
  for (let i = S.timeline.length - 1; i >= 0 && S.timeline[i].speak < 0.2; i--) n++;
  return n;
}

/* ---------------- simulated audience ---------------- */
const baseViewers = () => ({ easy: 180, normal: 420, hard: 850 }[settings.difficulty]);

function updateMood(t) {
  const last = S.timeline.slice(-5);
  const s = avg(last.map((x) => x.speak));
  const e = avg(last.filter((x) => x.speak >= 0.3).map((x) => x.energy));
  const fv = last.map((x) => x.facing).filter((v) => v != null);
  const f = fv.length ? avg(fv) : 0.6;
  let target = 0.1 + 0.4 * e + 0.3 * clamp(s / 0.7) + 0.2 * f;
  const sil = silenceRun();
  if (sil >= 4) target -= 0.25 + Math.min(0.25, (sil - 4) * 0.04);
  if (S.srResults > 0) target -= 0.08 * S.pending.filter((q) => !q.answered && t - q.t > 15 && t - q.t < 60).length;
  if (t - S.boostAt < 6) target += 0.2;
  target += { easy: 0.1, normal: 0, hard: -0.1 }[settings.difficulty];
  S.mood += (clamp(target, 0.03, 1) - S.mood) * 0.15;
}

function updateViewers(t) {
  const growth = 1 + Math.min(1, t / 600) * 0.8;
  const target = baseViewers() * growth * (0.35 + S.mood * 1.4);
  S.viewers += (target - S.viewers) * 0.07 + (Math.random() - 0.5) * S.viewers * 0.02;
  S.viewers = Math.max(3, S.viewers);
  $('#viewerCount').textContent = fmtCount(Math.round(S.viewers));
}

function randomName() {
  if (Math.random() < 0.3) return { display: pick(HANDLES), thai: null };
  const n = pick(NAMES);
  return { display: n, thai: n };
}
const fillTemplate = (s) => s.replaceAll('{product}', settings.product || 'สินค้า').replaceAll('{price}', settings.price || '');

function addComment(name, text, cls) {
  const box = $('#comments');
  const c = el('div', `cm ${cls || ''}`);
  c.append(el('b', 'cm-name', name), el('span', null, text));
  box.append(c);
  while (box.children.length > 8) box.firstElementChild.remove();
  S.comments++;
  return c;
}

function scheduleComment(delay) {
  clearTimeout(S.cTimer);
  S.cTimer = setTimeout(() => {
    if (!S.running) return;
    spawnComment();
    const k = { easy: 1.1, normal: 1, hard: 0.85 }[settings.difficulty];
    scheduleComment(lerp(6500, 1300, S.mood) * k * (0.6 + Math.random() * 0.8));
  }, delay);
}

function spawnComment() {
  const t = elapsed(), m = S.mood, d = settings.difficulty;
  const openQ = S.pending.filter((q) => !q.answered && t - q.t < 45).length;
  const cat = weighted({
    join: t < 20 ? 3 : 0.8,
    hello: t < 30 ? 2.5 : 0.4,
    hype: 0.3 + m * m * 5,
    neutral: 1.2,
    question: openQ < 2 && t - S.lastQuestionAt > 18 ? 2.2 : 0,
    bored: (d === 'easy' ? 1.2 : 4) * (1 - m) * (1 - m),
    tough: d === 'hard' ? 1.8 * (1 - m * 0.4) : d === 'normal' ? 0.25 : 0,
  });
  const name = randomName();
  if (cat === 'join') {
    const c = el('div', 'cm sys', `${name.display} เข้าร่วมแล้ว`);
    $('#comments').append(c);
    return;
  }
  if (name.thai) { S.recentNames.add(name.thai); if (S.recentNames.size > 12) S.recentNames.delete(S.recentNames.values().next().value); }
  if (cat === 'question') {
    const used = new Set(S.pending.slice(-6).map((q) => q.text));
    const q = pick(questionBank().filter((x) => !used.has(x.text)));
    const c = addComment(name.display, q.text, 'q');
    S.pending.push({ t, text: q.text, kws: q.kws, el: c, answered: false, cued: false });
    S.asked++;
    S.lastQuestionAt = t;
    return;
  }
  const text = fillTemplate(pick(BANK[cat]));
  addComment(name.display, text, cat);
  if (cat === 'hype' && /CF|ตะกร้า|สั่ง/.test(text)) { S.cart++; $('#cartCount').textContent = S.cart; }
}

function heartsAndGifts() {
  const m = S.mood;
  const n = Math.round(m * m * 4 + (Math.random() < m ? 1 : 0));
  for (let i = 0; i < n; i++) setTimeout(spawnHeart, Math.random() * 900);
  if (m > 0.6 && Math.random() < (m - 0.55) * 0.3) spawnGift();
}

function spawnHeart() {
  if (!S.running) return;
  const h = el('span', 'heart', pick(['❤️', '💖', '💗', '🧡', '💛']));
  h.style.setProperty('--dx', `${Math.round(Math.random() * 60 - 30)}px`);
  h.style.setProperty('--rot', `${Math.round(Math.random() * 40 - 20)}deg`);
  $('#hearts').append(h);
  setTimeout(() => h.remove(), 2600);
}

function spawnGift() {
  const name = randomName();
  const [ico, label] = pick(GIFTS);
  const x = pick([1, 1, 3, 5, 10]);
  const g = el('div', 'gift');
  const txt = el('div', 'g-txt');
  txt.append(el('b', null, name.display), el('span', null, `ส่ง${label}`));
  g.append(el('span', 'g-av', Array.from(name.display)[0]), txt, el('span', 'g-ico', ico), el('span', 'g-x', `x${x}`));
  const box = $('#gifts');
  box.append(g);
  while (box.children.length > 2) box.firstElementChild.remove();
  setTimeout(() => g.remove(), 3500);
  S.gifts += x;
}

/* ---------------- live coach (rehearsal only) ---------------- */
function cue(text) {
  const t = elapsed();
  S.lastCueAt = t;
  S.cues.push({ t, text });
  $('#coachText').textContent = text;
  const c = $('#coach');
  c.hidden = false;
  c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
  clearTimeout(S.cueHide);
  S.cueHide = setTimeout(() => (c.hidden = true), 4500);
}

function coachTick(t) {
  if (t < 6 || t - S.lastCueAt < 10) return;
  if (silenceRun() >= 5) return cue('เงียบนานไปแล้ว พูดต่อเลย! เล่าจุดเด่นอีกข้อ');
  if (S.srResults > 0) {
    const q = S.pending.find((x) => !x.answered && !x.cued && t - x.t > 8 && t - x.t < 40);
    if (q) { q.cued = true; return cue(`มีคนถาม “${q.text}” ตอบเลย!`); }
  }
  const last = S.timeline.slice(-8);
  const spk = last.filter((x) => x.speak >= 0.3);
  if (spk.length >= 4 && avg(spk.map((x) => x.energy)) < 0.22) return cue('เพิ่มพลังเสียงอีกนิด ผู้ชมกำลังจะเลื่อนผ่าน');
  const fv = S.timeline.slice(-6).map((x) => x.facing).filter((v) => v != null);
  if (fv.length >= 4 && avg(fv) < 0.35) return cue('มองกล้องหน่อย ผู้ชมอยู่ตรงเลนส์');
  if (S.srResults > 0 && t > 75 && t - S.lastCtaAt > 150 && t - S.ctaCuedAt > 90) { S.ctaCuedAt = t; return cue('ได้เวลาชวนกดตะกร้าแล้ว!'); }
  if (t - S.recentFillerAt < 8 && S.recentFillers >= 3) { S.recentFillers = 0; return cue('ระวังคำว่า “เอ่อ / แบบว่า” ลองหยุดหายใจแทน'); }
  if (S.mood > 0.75 && t - S.praiseAt > 60) { S.praiseAt = t; return cue('ไฟลุกมาก! ผู้ชมชอบ รักษาพลังนี้ไว้'); }
}

function updateSide() {
  $('#moodFill').style.width = pct(S.mood || 0);
  const stats = $('#liveStats');
  if (!stats) return;
  const T = S.timeline || [];
  const answered = (S.pending || []).filter((q) => q.answered).length;
  const rows = [
    ['เวลา', fmtTime(elapsed())],
    ['พูดต่อเนื่อง', T.length ? pct(avg(T.map((x) => x.speak))) : '-'],
  ];
  if (settings.mode === 'rehearsal') rows.push(['คอมเมนต์', String(S.comments || 0)], ['ตอบคำถาม', `${answered}/${S.asked || 0}`], ['ของขวัญ', String(S.gifts || 0)]);
  stats.replaceChildren(...rows.flatMap(([k, v]) => [el('dt', null, k), el('dd', null, v)]));
}

/* ---------------- end + scoring ---------------- */
async function endSession() {
  if (!S.running) return;
  S.running = false;
  S.listening = false;
  clearInterval(S.timerId);
  clearTimeout(S.cTimer);
  clearTimeout(S.cueHide);
  cancelAnimationFrame(S.tpRaf);
  $('#endModal').hidden = true;
  $('#processing').hidden = false;
  try { S.rec?.stop(); } catch { /* not running */ }
  const blob = settings.record ? await stopRecording() : null;
  const result = computeScore();
  stopMedia();
  saveHistory(result);
  renderResult(result, blob);
  $('#processing').hidden = true;
  showScreen('result');
}

function computeScore() {
  const T = S.timeline;
  const D = Math.max(1, T.length);
  const mins = D / 60;
  const speaking = T.filter((x) => x.speak >= 0.3);
  const speakRatio = avg(T.map((x) => x.speak));
  const text = S.finals.map((f) => f.text).join(' ');
  const srOK = S.srResults > 0;
  const srReason = SR ? 'ระบบถอดเสียงไม่ได้ยินคำพูด (ลองใช้ Chrome และพูดใกล้ไมค์ขึ้น)' : 'เบราว์เซอร์นี้ยังถอดเสียงภาษาไทยไม่ได้ (แนะนำ Chrome)';
  const prod = settings.product || 'สินค้า';
  const price = String(settings.price || '').trim();
  const crit = [];
  const add = (o) => crit.push({ ...o, score: o.score == null ? null : Math.round(clamp(o.score, 0, 10) * 10) / 10 });

  // 1. Hook: how fast and how strong the first seconds are
  const firstIdx = T.findIndex((x) => x.speak >= 0.3);
  const first = firstIdx < 0 ? D : firstIdx;
  const e10 = avg(T.slice(0, 10).filter((x) => x.speak >= 0.3).map((x) => x.energy));
  const hookStart = first <= 1 ? 10 : first <= 3 ? 8 : first <= 5 ? 5 : 2;
  add({
    key: 'hook', name: 'การเปิดไลฟ์ (วินาทีแรก)', weight: 1.2,
    score: 0.5 * hookStart + 0.5 * clamp(e10 * 12.5, 0, 10),
    evidence: `เริ่มพูดที่วินาทีที่ ${first} · พลังเสียงช่วงเปิด ${pct(e10)}`,
    fix: `เริ่มพูดภายใน 2 วินาที ด้วยประโยคเดียวที่ทำให้คนหยุดเลื่อน เช่น “วันนี้${prod}เหลือแค่ ${price || '...'} บาท!”`,
    at: 0,
  });

  // 2. Vocal energy and variety
  const eAvg = avg(speaking.map((x) => x.energy));
  const eStd = Math.sqrt(avg(speaking.map((x) => (x.energy - eAvg) ** 2)));
  add({
    key: 'energy', name: 'พลังเสียง', weight: 1.2,
    score: speaking.length < 3 ? 0 : eAvg * 11 + Math.min(eStd * 20, 2),
    evidence: `พลังเสียงเฉลี่ย ${pct(eAvg)} · น้ำเสียง${eStd > 0.12 ? 'มีขึ้นลงดี' : 'ค่อนข้างเรียบ'}`,
    fix: 'พูดให้ดังขึ้นและเน้นเสียงตอนบอกราคาและจุดเด่น เหมือนคุยกับเพื่อนที่อยู่อีกฝั่งห้อง',
  });

  // 3. Flow: talking time and dead air
  let longest = { len: 0, start: 0 }, silences = 0, run = 0;
  T.forEach((x, i) => {
    if (x.speak < 0.2) { run++; if (run > longest.len) longest = { len: run, start: i - run + 1 }; }
    else { if (run >= 4) silences++; run = 0; }
  });
  if (run >= 4) silences++;
  const per5 = silences / Math.max(1, mins / 5);
  add({
    key: 'flow', name: 'ความต่อเนื่อง ไม่เงียบ', weight: 1,
    score: clamp(speakRatio / 0.65, 0, 1) * 10 - per5 * 1.2,
    evidence: `พูด ${pct(speakRatio)} ของเวลา · เงียบเกิน 4 วินาที ${silences} ครั้ง${longest.len >= 4 ? ` · นานสุด ${longest.len} วินาที` : ''}`,
    fix: 'เตรียมเรื่องสำรอง 3 เรื่อง (รีวิวลูกค้า วิธีใช้ เปรียบเทียบ) ไว้พูดตอนคิดไม่ออก',
    at: longest.len >= 4 ? longest.start : null,
  });

  // 4. Filler words
  if (srOK) {
    const counts = {};
    (text.match(FILLER_RE) || []).forEach((w) => (counts[w] = (counts[w] || 0) + 1));
    const total = Object.values(counts).reduce((s, v) => s + v, 0);
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    add({
      key: 'fillers', name: 'คำฟุ่มเฟือย (เอ่อ / แบบว่า)', weight: 0.8,
      score: 10 - (total / Math.max(1, mins)) * 2,
      evidence: total ? `พูด “${top[0]}” ${top[1]} ครั้ง · รวม ${total} ครั้ง` : 'แทบไม่มีคำฟุ่มเฟือย',
      fix: 'เวลาจะพูด “เอ่อ” ให้หยุดหายใจสั้น ๆ แทน การเงียบครึ่งวินาทีดูมั่นใจกว่า',
    });
  } else add({ key: 'fillers', name: 'คำฟุ่มเฟือย (เอ่อ / แบบว่า)', weight: 0.8, score: null, evidence: srReason });

  // 5. Eye contact + 6. Expression (face model)
  const fv = T.map((x) => x.facing).filter((v) => v != null);
  if (fv.length >= D * 0.5) {
    const fr = avg(fv);
    const sm = avg(T.map((x) => x.smile).filter((v) => v != null));
    const seen = avg(T.map((x) => x.seen).filter((v) => v != null));
    const seenNote = seen < 0.8 ? ` · เห็นหน้าในกล้องแค่ ${pct(seen)} ของเวลา` : '';
    add({
      key: 'eye', name: 'การมองกล้อง', weight: 1,
      score: ((fr - 0.3) / 0.6) * 10,
      evidence: `มองกล้อง ${pct(fr)} ของเวลา${seenNote}`,
      fix: 'วางเทเลพรอมเตอร์ไว้ใกล้เลนส์ และมองเลนส์ทุกครั้งที่พูดประโยคสำคัญหรือบอกราคา',
    });
    add({
      key: 'smile', name: 'สีหน้า รอยยิ้ม', weight: 0.6,
      score: (sm / 0.35) * 10,
      evidence: `ยิ้ม ${pct(sm)} ของเวลา${seenNote}`,
      fix: 'ยิ้มตอนทักทายและตอนบอกโปรโมชั่น รอยยิ้มทำให้ผู้ชมอยู่ต่อนานขึ้น',
    });
  } else {
    add({ key: 'eye', name: 'การมองกล้อง', weight: 1, score: null, evidence: 'ตัววิเคราะห์ใบหน้าโหลดไม่สำเร็จหรือไม่เห็นหน้า' });
    add({ key: 'smile', name: 'สีหน้า รอยยิ้ม', weight: 0.6, score: null, evidence: 'ตัววิเคราะห์ใบหน้าโหลดไม่สำเร็จหรือไม่เห็นหน้า' });
  }

  // 7. Call to action
  if (srOK) {
    const cta = countMatches(text, CTA_RE);
    const priceSaid = /บาท|ราคา/.test(text) || (price && text.includes(price));
    const expected = Math.max(1, mins / 2.5);
    add({
      key: 'cta', name: 'การปิดการขาย / ชวนซื้อ', weight: 1.2,
      score: Math.min(7.5, (cta / expected) * 7.5) + (priceSaid ? 2.5 : 0),
      evidence: `ชวนซื้อ ${cta} ครั้งใน ${mins.toFixed(1)} นาที · ${priceSaid ? 'บอกราคาแล้ว' : 'ยังไม่ได้บอกราคา'}`,
      fix: 'ชวนกดตะกร้าทุก 2–3 นาที พูดราคาให้ชัด และบอกเหตุผลว่าทำไมต้องซื้อตอนนี้',
    });
  } else add({ key: 'cta', name: 'การปิดการขาย / ชวนซื้อ', weight: 1.2, score: null, evidence: srReason });

  // 8. Engagement with comments (rehearsal only)
  if (settings.mode === 'rehearsal') {
    if (srOK && S.asked > 0) {
      const answered = S.pending.filter((q) => q.answered).length;
      add({
        key: 'engage', name: 'การตอบคอมเมนต์', weight: 1.2,
        score: (answered / S.asked) * 8 + Math.min(2, S.shoutouts),
        evidence: `ตอบคำถาม ${answered}/${S.asked} ข้อ · เรียกชื่อผู้ชม ${S.shoutouts} ครั้ง`,
        fix: 'อ่านคอมเมนต์ออกเสียงพร้อมชื่อคนถาม แล้วตอบทันที เช่น “คุณมิ้นท์ถามว่าส่งฟรีไหม ส่งฟรีค่ะ!”',
      });
    } else add({ key: 'engage', name: 'การตอบคอมเมนต์', weight: 1.2, score: null, evidence: srOK ? 'ยังไม่มีคำถามจากผู้ชม' : srReason });
  }

  const scored = crit.filter((c) => c.score != null);
  const wsum = scored.reduce((s, c) => s + c.weight, 0);
  const overall = wsum ? Math.round((scored.reduce((s, c) => s + c.score * c.weight, 0) / wsum) * 10) : 0;
  const fixes = [...scored].sort((a, b) => a.score - b.score).filter((c) => c.score < 8.5).slice(0, 3);
  return { crit, overall, fixes, duration: D };
}

function gradeOf(n) {
  return n >= 90 ? 'A+' : n >= 85 ? 'A' : n >= 80 ? 'B+' : n >= 70 ? 'B' : n >= 60 ? 'C+' : n >= 50 ? 'C' : 'D';
}

function saveHistory(r) {
  const hist = store.get('pl.history', []);
  S.prev = [...hist].reverse().find((h) => h.mode === settings.mode) || null;
  hist.push({ ts: Date.now(), mode: settings.mode, overall: r.overall, dur: r.duration });
  store.set('pl.history', hist.slice(-30));
}

function renderResult(r, blob) {
  $('#resMeta').textContent = `${settings.mode === 'live' ? 'ไลฟ์จริง (อัดล่วงหน้า)' : 'ซ้อม'} · ${fmtTime(r.duration)} · ${new Date().toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}`;
  $('#overall').textContent = r.overall;
  $('#grade').textContent = gradeOf(r.overall);
  $('#headline').textContent = r.overall >= 85 ? 'ยอดเยี่ยม! พร้อมไลฟ์จริงแล้ว'
    : r.overall >= 70 ? 'ดีมาก เหลืออีกนิดเดียว'
      : r.overall >= 55 ? 'มาถูกทางแล้ว ฝึกอีกสักรอบ'
        : 'เริ่มต้นได้ดี ลองแก้ 3 ข้อด้านล่างก่อน';
  $('#deltaText').textContent = S.prev
    ? (r.overall - S.prev.overall >= 0 ? `ดีขึ้น +${r.overall - S.prev.overall} จากครั้งก่อน` : `ลดลง ${r.overall - S.prev.overall} จากครั้งก่อน`)
    : 'ครั้งแรกในโหมดนี้ เริ่มเก็บสถิติแล้ว';
  const ring = $('#ringFg');
  ring.style.strokeDashoffset = '326.73';
  requestAnimationFrame(() => requestAnimationFrame(() => (ring.style.strokeDashoffset = String(326.73 * (1 - r.overall / 100)))));

  const list = $('#critList');
  list.replaceChildren();
  r.crit.forEach((c) => {
    const li = el('li', c.score == null ? 'na' : c.score < 5 ? 'lo' : c.score < 7.5 ? 'mid' : 'hi');
    li.append(el('span', 'c-name', c.name), el('span', 'c-score', c.score == null ? 'ไม่ได้วัด' : `${c.score.toFixed(1)}/10`));
    const bar = el('div', 'bar');
    const fill = el('i');
    fill.style.width = c.score == null ? '0%' : `${c.score * 10}%`;
    bar.append(fill);
    li.append(bar, el('small', null, c.evidence));
    list.append(li);
  });

  const fl = $('#fixList');
  fl.replaceChildren();
  if (!r.fixes.length) fl.append(el('li', null, 'ทุกด้านอยู่ในเกณฑ์ดีมาก ลองเพิ่มความยาก (ผู้ชมโหด) ในรอบหน้า'));
  r.fixes.forEach((c) => {
    const li = el('li');
    li.append(el('b', null, c.name), el('p', null, c.fix), el('p', null, c.evidence));
    if (c.at != null) li.append(el('span', 'ts', `ดูช่วง ${fmtTime(c.at)} ในวิดีโอ`));
    fl.append(li);
  });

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
      : `ไฟล์ WebM ขนาด ${(blob.size / 1048576).toFixed(1)} MB · บางแอปต้องแปลงเป็น MP4 ก่อนโพสต์ (เวอร์ชันเต็มจะแปลงให้อัตโนมัติ)`;
  } else {
    vc.hidden = true;
  }

  const ft = $('#finalTranscript');
  ft.replaceChildren();
  if (!S.finals.length) ft.append(el('span', 'muted', SR ? 'ไม่ได้ยินข้อความ' : 'เบราว์เซอร์นี้ยังถอดเสียงไม่ได้'));
  S.finals.forEach((f) => {
    const p = el('p');
    p.append(el('time', null, fmtTime(f.t)), document.createTextNode(f.text));
    ft.append(p);
  });
}

function smooth(arr, k) {
  return arr.map((_, i) => avg(arr.slice(Math.max(0, i - k + 1), i + 1)));
}

function renderChart() {
  const T = S.timeline;
  const box = $('#chart');
  if (T.length < 3) { box.replaceChildren(el('p', 'note', 'ข้อมูลน้อยเกินไปสำหรับกราฟ')); return; }
  const W = 640, H = 170, pl = 34, pr = 10, pt = 10, pb = 24;
  const n = T.length;
  const x = (i) => pl + (i / (n - 1)) * (W - pl - pr);
  const y = (v) => pt + (1 - v) * (H - pt - pb);
  const energy = smooth(T.map((t) => (t.speak >= 0.3 ? t.energy : 0)), 5);
  const line = energy.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${x(0).toFixed(1)},${y(0)} ${line} ${x(n - 1).toFixed(1)},${y(0)}`;
  let sil = '', run = 0;
  T.forEach((t, i) => {
    if (t.speak < 0.2) run++;
    if ((t.speak >= 0.2 || i === n - 1) && run >= 4) {
      const end = t.speak < 0.2 ? i : i - 1;
      const start = end - run + 1;
      sil += `<rect class="sil" x="${x(start).toFixed(1)}" y="${pt}" width="${Math.max(2, x(end) - x(start)).toFixed(1)}" height="${H - pt - pb}"/>`;
    }
    if (t.speak >= 0.2) run = 0;
  });
  const mood = settings.mode === 'rehearsal' && S.moodLine.length > 2
    ? `<polyline class="m" points="${S.moodLine.map((v, i) => `${x(Math.min(i, n - 1)).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>` : '';
  const grid = [0, 0.5, 1].map((v) => `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/>`).join('');
  const ticks = [0, Math.floor((n - 1) / 2), n - 1].map((i, k) => `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="${['start', 'middle', 'end'][k]}">${fmtTime(i)}</text>`).join('');
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="กราฟพลังเสียงตลอดไลฟ์">${grid}${sil}<polygon class="area" points="${area}"/><polyline class="e" points="${line}"/>${mood}<text x="${pl - 6}" y="${y(1) + 4}" text-anchor="end">ดัง</text><text x="${pl - 6}" y="${y(0) + 4}" text-anchor="end">เงียบ</text>${ticks}</svg>`;
}

/* ---------------- wiring ---------------- */
function initStudioControls() {
  $('#goBtn').addEventListener('click', go);
  $('#cancelBtn').addEventListener('click', () => { S.listening = false; stopMedia(); showScreen('home'); renderHome(); });
  $('#endBtn').addEventListener('click', () => {
    if (S.running) $('#endModal').hidden = false;
    else if (!$('#ready').hidden) $('#cancelBtn').click();
  });
  $('#endCancel').addEventListener('click', () => ($('#endModal').hidden = true));
  $('#endConfirm').addEventListener('click', endSession);
  $('#againBtn').addEventListener('click', openStudio);
  $('#homeBtn').addEventListener('click', () => { showScreen('home'); renderHome(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.running) $('#endModal').hidden = !$('#endModal').hidden;
  });
  window.addEventListener('beforeunload', (e) => { if (S.running) { e.preventDefault(); e.returnValue = ''; } });
}

initHome();
initPrompterControls();
initStudioControls();
