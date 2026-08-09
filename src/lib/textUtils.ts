/** Escape HTML entities */
export const esc = (s: unknown): string =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[
        c
      ] as string),
  );

/** Bỏ dấu tiếng Việt, GIỮ NGUYÊN độ dài để cắt chuỗi theo vị trí tìm được */
export function deacc(s: string): string {
  let out = '';
  for (const ch of String(s)) {
    if (ch === 'đ') {
      out += 'd';
      continue;
    }
    if (ch === 'Đ') {
      out += 'D';
      continue;
    }
    const b = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    out += b.length === 1 ? b : ch;
  }
  return out;
}

/** Phần đuôi phiếu bị OCR nối nhầm vào chẩn đoán */
export const TAIL_RE =
  /(noi thuc hien|yeu cau kham|kham chuyen khoa|voi benh nhan noi tru|nguoi in|ngay in|isofh|phieu chi dinh|ky ten|bac si kham benh|bs kham benh|ngay \d{1,2} thang \d{1,2} nam)/;

export function cutTail(v: string): string {
  if (!v) return v;
  const n = deacc(v).toLowerCase();
  if (n.length !== v.length) return v;
  const m = n.match(TAIL_RE);
  return m && m.index != null && m.index > 0
    ? v
        .slice(0, m.index)
        .trim()
        .replace(/[.,:;\-–]+$/, '')
        .trim()
    : v;
}

export const normVN = (s: string): string =>
  deacc(String(s)).toLowerCase().replace(/\s+/g, ' ').trim();

export const normKeep = (s: string): string | null => {
  const o = deacc(String(s)).toLowerCase();
  return o.length === String(s).length ? o : null;
};

export const trimEdges = (s: string): string =>
  String(s)
    .replace(/^[\s.,:;–—-]+/, '')
    .replace(/[\s.,:;–—-]+$/, '');

/** Độ giống nhau, để chịu được sai sót chính tả của máy quét chữ */
export function similar(a: string, b: string): number {
  if (a === b) return 1;
  const m = a.length,
    n = b.length;
  if (!m || !n) return 0;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++)
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    prev = cur;
  }
  return 1 - prev[n]! / Math.max(m, n);
}

/* Bỏ phần in sẵn của phiếu, chỉ giữ lý do bác sĩ thực sự viết */
const NOI_TRU_RE = /\s*[[(]?\s*voi benh nhan noi tru\s*[\])]?\s*/g;
const BOILER_HEAD_RE = /^kham chuyen khoa\s*[-–—]?\s*(?:hoi chan)?\s*/;

export function cleanReason(v: string): string {
  v = String(v || '')
    .replace(/\s+/g, ' ')
    .trim();
  const n = normKeep(v);
  if (n === null) return trimEdges(v);
  const parts: string[] = [];
  let pos = 0;
  let m: RegExpExecArray | null;
  NOI_TRU_RE.lastIndex = 0;
  while ((m = NOI_TRU_RE.exec(n))) {
    parts.push(v.slice(pos, m.index));
    pos = m.index + m[0].length;
  }
  parts.push(v.slice(pos));
  let s = parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join(' ');

  const n2 = normKeep(s);
  if (n2) {
    const m2 = n2.match(BOILER_HEAD_RE);
    if (m2 && m2[0].length < s.length) s = s.slice(m2[0].length);
  }
  return trimEdges(s);
}

/** Mục "1. Lâm sàng" chứa cả phần cận lâm sàng — tách đôi */
export function splitClinical(text: string): {
  lamSang: string;
  canLamSang: string;
} {
  const c = String(text || '').trim();
  const n = deacc(c).toLowerCase();
  const m = n.length === c.length ? n.match(/can lam sang\s*:?\s*/) : null;
  const flat = (s: string) =>
    s
      .replace(/\s*\n\s*/g, ' ')
      .trim()
      .replace(/^[.,;:\s]+/, '');
  return m && m.index != null
    ? {
        lamSang: flat(c.slice(0, m.index)),
        canLamSang: flat(c.slice(m.index + m[0].length)),
      }
    : { lamSang: flat(c), canLamSang: '' };
}
