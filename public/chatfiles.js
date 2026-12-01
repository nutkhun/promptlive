// Chat attachments, shared by the app chat and the admin inbox.
export const MAX_FILE = 10 * 1024 * 1024;
export const ACCEPT = 'image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.mp4,.mov';

const BY_EXT = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
  pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', zip: 'application/zip',
  doc: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  mp4: 'video/mp4', mov: 'video/quicktime',
};
const ALLOWED = new Set(Object.values(BY_EXT).filter((t) => !/heic|heif/.test(t)));

export const fmtSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export const isImage = (t) => /^image\//.test(t || '');
export const isVideo = (t) => /^video\//.test(t || '');
export function fileIcon(t) {
  if (isImage(t)) return '🖼️';
  if (isVideo(t)) return '🎬';
  if (/pdf/.test(t)) return '📕';
  if (/word|msword/.test(t)) return '📘';
  if (/sheet|excel|csv/.test(t)) return '📗';
  if (/presentation|powerpoint/.test(t)) return '📙';
  if (/zip/.test(t)) return '🗜️';
  return '📄';
}

// Photos are shrunk to at most 1600 px on the long side (JPEG) before upload, so they send fast on mobile data.
async function shrinkImage(file, type) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
  if (!blob) throw new Error('encode');
  return blob;
}

// -> { blob, name, type } ready to upload, or { error } in Thai.
export async function prepareFile(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  let type = (file.type || BY_EXT[ext] || '').toLowerCase();
  if (type === 'image/jpg') type = 'image/jpeg';
  const heic = /heic|heif/.test(type);
  if (!ALLOWED.has(type) && !heic) return { error: 'ส่งไฟล์ชนิดนี้ไม่ได้ ส่งได้: รูปภาพ PDF Word Excel PowerPoint ข้อความ CSV ZIP และวิดีโอ MP4/MOV' };
  // photos (not GIFs): convert/shrink when large or not a web format
  if (isImage(type) && type !== 'image/gif' && (heic || file.size > 1.2 * 1024 * 1024)) {
    try {
      const blob = await shrinkImage(file, type);
      return { blob, type: 'image/jpeg', name: `${file.name.replace(/\.[^.]+$/, '') || 'photo'}.jpg` };
    } catch {
      if (heic) return { error: 'เปิดรูป HEIC นี้ไม่ได้ ลองส่งเป็น JPG หรือถ่ายภาพหน้าจอแทน' };
    }
  }
  if (file.size > MAX_FILE) return { error: `ไฟล์ใหญ่เกิน 10 MB (${fmtSize(file.size)})` };
  if (!file.size) return { error: 'ไฟล์ว่างเปล่า' };
  return { blob: file, type, name: file.name };
}

// The file part of a chat bubble. `url` is where the file is served (or a local preview URL while sending).
export function attachmentEl(m, url) {
  const wrap = document.createElement('div');
  wrap.className = 'att';
  if (isImage(m.att_type)) {
    const a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener';
    const img = document.createElement('img');
    img.src = url; img.alt = m.att_name || 'รูปภาพ'; img.loading = 'lazy'; img.decoding = 'async';
    a.append(img);
    wrap.classList.add('att-img');
    wrap.append(a);
    return wrap;
  }
  if (isVideo(m.att_type)) {
    const v = document.createElement('video');
    v.src = url; v.controls = true; v.preload = 'metadata'; v.playsInline = true;
    wrap.classList.add('att-video');
    wrap.append(v);
    return wrap;
  }
  const a = document.createElement('a');
  a.className = 'att-file';
  a.href = url; a.target = '_blank'; a.rel = 'noopener';
  if (!/pdf/.test(m.att_type)) a.download = m.att_name || '';
  const ico = document.createElement('span');
  ico.className = 'att-ico'; ico.textContent = fileIcon(m.att_type);
  const t = document.createElement('span');
  t.className = 'att-meta';
  const b = document.createElement('b'); b.textContent = m.att_name || 'ไฟล์';
  const s = document.createElement('small'); s.textContent = `${m.att_size ? fmtSize(m.att_size) : ''}${m.att_size ? ' · ' : ''}แตะเพื่อเปิด`;
  t.append(b, s);
  a.append(ico, t);
  wrap.append(a);
  return wrap;
}

// Uploads a prepared file; resolves to the server's JSON ({message} or {error}) and the HTTP status.
export async function uploadFile(endpoint, prepared, caption) {
  const r = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': prepared.type, 'x-file-name': encodeURIComponent(prepared.name), 'x-caption': encodeURIComponent(caption || '') },
    body: prepared.blob,
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, ...j };
}

export const uploadError = (j) => ({
  too_big: 'ไฟล์ใหญ่เกิน 10 MB', bad_type: 'ส่งไฟล์ชนิดนี้ไม่ได้', files_off: 'ระบบแนบไฟล์ยังไม่เปิด', slow_down: 'ส่งข้อความถี่เกินไป รอสักครู่แล้วลองใหม่',
  too_long: 'ข้อความยาวเกิน 2,000 ตัวอักษร', signed_out: 'กรุณาเข้าสู่ระบบอีกครั้ง', empty: 'ไฟล์ว่างเปล่า',
}[j.error] || 'ส่งไม่สำเร็จ ลองอีกครั้ง');
