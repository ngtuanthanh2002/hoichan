import { parseRoom } from './parseRoom';
import { cleanReason, cutTail, deacc, splitClinical } from './textUtils';
import type { Patient } from './types';

/* ---------- Gợi ý kết luận / xử trí (tim mạch – tiền phẫu) ---------- */
export const SUG_KL = [
  'Nguy cơ tim mạch thấp — đủ điều kiện phẫu thuật/gây mê',
  'Nguy cơ tim mạch trung bình — mổ được, theo dõi sát trong và sau mổ',
  'Nguy cơ tim mạch cao — cần tối ưu nội khoa trước, hội chẩn lại',
  'Chưa đủ dữ kiện — đề nghị siêu âm tim trước khi kết luận',
  'THA chưa kiểm soát — trì hoãn mổ phiên tới khi HA đạt đích',
  'Rung nhĩ đáp ứng thất nhanh — cần kiểm soát tần số trước mổ',
  'Suy tim còn bù, EF bảo tồn',
  'Không có chống chỉ định tim mạch với phẫu thuật cấp cứu',
];

export const SUG_LYDO = [
  'Khám chuyên khoa',
  'Xin ý kiến điều trị',
  'Xin hướng điều trị',
  'Xin ý kiến tim mạch trước phẫu thuật',
  'Xin ý kiến điều trị tăng huyết áp',
  'Xin ý kiến điều trị rung nhĩ',
  'Xin ý kiến chỉnh chống đông',
];

export const SUG_XT = [
  'Tiếp tục thuốc huyết áp đang dùng, uống cả sáng ngày mổ (trừ ƯCMC/ƯCTT)',
  'Ngừng ƯCMC/ƯCTT buổi sáng ngày phẫu thuật',
  'Duy trì chẹn beta, không ngừng đột ngột',
  'Ngừng kháng vitamin K 5 ngày, bắc cầu heparin TLPT thấp',
  'Ngừng DOAC 48h trước mổ (chỉnh theo mức lọc cầu thận)',
  'Kiểm soát tần số thất: tối ưu liều chẹn beta',
  'Bù kali, điều chỉnh điện giải trước mổ',
  'Đề nghị siêu âm tim qua thành ngực',
  'Đề nghị Holter điện tim 24h',
  'Dự phòng huyết khối tĩnh mạch sau mổ',
  'Theo dõi ECG & troponin sau mổ 24–48h',
  'Khám lại chuyên khoa Tim mạch sau ra viện',
];

/** Chuẩn hóa 1 bản ghi: bổ sung các trường hội chẩn còn thiếu */
export function norm(p: Partial<Patient> & { checked?: boolean }): Patient {
  const r = Object.assign(
    {
      id: String(Date.now()) + Math.random().toString(36).slice(2, 6),
      name: '(Chưa có tên)',
      age: 0,
      gender: '',
      department: '',
      room: '',
      room_number: '',
      building: '',
      floor: 0,
      bed: '',
      diagnosis: '',
      reason: '',
      request_doctor: '',
      sender: '',
      code: '',
      handwriting: '',
      filename: '',
      status: 'pending' as const,
      priority: false,
      review: false,
      missing: [] as string[],
      bp: '',
      hr: '',
      spo2: '',
      clinical: '',
      paraclinical: '',
      emr: '',
      conclusion: '',
      plan: '',
      note: '',
      doneAt: null as string | null,
      photo: '',
    },
    p,
  ) as Patient;

  if (p && p.checked === true && !p.status) r.status = 'done';
  if (p && p.checked === true && p.status === 'pending') r.status = 'done';
  const g = parseRoom(r.room_number || r.room);
  if (!g.num) {
    // không có chữ số nào ⇒ chưa rõ vị trí
    r.room_number = '';
    r.building = '';
    r.floor = 0;
  } else {
    r.room_number = r.room_number || g.num;
    r.building = r.building || g.building;
    r.floor = Number(r.floor) || g.floor;
  }
  r.floor = Number(r.floor) || 0;
  r.age = Number(r.age) || 0;
  r.diagnosis = cutTail(r.diagnosis);
  r.reason = cleanReason(r.reason);
  // Trước đây cận lâm sàng nằm chung trong mục lâm sàng — tách ra ô riêng
  if (!r.paraclinical && r.clinical) {
    const s = splitClinical(r.clinical);
    if (s.canLamSang) {
      r.clinical = s.lamSang;
      r.paraclinical = s.canLamSang;
    }
  }
  return r;
}

export const isDone = (p: Patient): boolean => p.status === 'done';

export const unknownLoc = (p: Patient): boolean => !p.room_number;

/** Sắp xếp lộ trình. `dirUp` = true → tầng thấp trước (mặc định như UI.dirUp). */
export function routeSort(a: Patient, b: Patient, dirUp = true): number {
  if (unknownLoc(a) !== unknownLoc(b)) return unknownLoc(a) ? 1 : -1;
  if (a.building !== b.building) return a.building === 'Nhà cũ' ? -1 : 1;
  if (a.floor !== b.floor) return dirUp ? a.floor - b.floor : b.floor - a.floor;
  const ra = parseInt(a.room_number) || 0,
    rb = parseInt(b.room_number) || 0;
  if (ra !== rb) return ra - rb;
  return String(a.bed).localeCompare(String(b.bed), 'vi');
}

/* ═══════ Tóm tắt phiếu mời hội chẩn ═══════ */
export function slipSummary(p: Patient): [string, string][] {
  const khoa = [p.department, [p.room, p.bed && 'Giường: ' + p.bed].filter(Boolean).join(' ')]
    .filter(Boolean)
    .join('. ');
  const ten = [p.name, p.gender && p.gender.toLowerCase(), p.age && p.age + ' tuổi']
    .filter(Boolean)
    .join(' ');
  return (
    [
      p.code && (['Mã hồ sơ', p.code] as [string, string]),
      ten && (['Họ tên BN', ten] as [string, string]),
      khoa && (['Khoa', khoa] as [string, string]),
      p.diagnosis && (['Chẩn đoán', p.diagnosis] as [string, string]),
      p.reason && (['Lý do hội chẩn', p.reason] as [string, string]),
      p.handwriting && (['Bút tích viết tay', p.handwriting] as [string, string]),
      p.request_doctor &&
        (['BS mời hội chẩn', p.request_doctor] as [string, string]),
    ] as ([string, string] | false | '' | 0 | null | undefined)[]
  ).filter(Boolean) as [string, string][];
}

export const slipSummaryText = (p: Patient): string =>
  slipSummary(p)
    .map(([k, v]) => `• ${k}: ${v}`)
    .join('\n');

/** Kết quả hội chẩn để dán vào bệnh án — đúng 5 mục */
export function patientText(p: Patient): string {
  const flat = (s: string) =>
    String(s || '')
      .replace(/\s*\n\s*/g, ' ')
      .trim();
  return [
    `1. Lý do hội chẩn: ${p.reason || ''}`,
    `2. Lâm sàng: ${flat(p.clinical)}`,
    `3. Cận lâm sàng: ${flat(p.paraclinical)}`,
    `4. Kết luận hội chẩn: ${p.conclusion || ''}`,
    `5. Đề xuất: ${p.plan || ''}`,
  ].join('\n');
}

/** Báo cáo buổi hội chẩn. `reportAll` tương đương UI.reportAll. */
export function reportText(
  patients: Patient[],
  reportAll = false,
): string {
  const now = new Date();
  const list = patients
    .filter((p) => reportAll || isDone(p))
    .sort((a, b) => routeSort(a, b));
  const head =
    `BÁO CÁO HỘI CHẨN LÂM SÀNG — ${now.toLocaleDateString('vi-VN')}\n` +
    `Trung tâm Tim mạch — Bệnh viện Đại học Y Hà Nội\n` +
    `Tổng ${patients.length} BN · Đã hội chẩn ${patients.filter(isDone).length} · Còn lại ${patients.filter((p) => !isDone(p)).length}\n` +
    '='.repeat(46) +
    '\n\n';
  if (!list.length) return head + '(Chưa có bệnh nhân nào được hội chẩn)\n';
  return (
    head +
    list
      .map((p, i) => {
        const v = [
          p.bp && 'HA ' + p.bp,
          p.hr && 'M ' + p.hr + ' l/ph',
          p.spo2 && 'SpO2 ' + p.spo2 + '%',
        ]
          .filter(Boolean)
          .join(' · ');
        const st = {
          pending: 'Chưa khám',
          doing: 'Đang khám',
          done: 'Đã hội chẩn',
          defer: 'Tạm hoãn',
        }[p.status];
        return [
          `${i + 1}. ${p.name}${p.age ? ', ' + p.age + ' tuổi' : ''}${p.gender ? ', ' + p.gender : ''}${p.priority ? '  [ƯU TIÊN]' : ''}`,
          `   Vị trí : ${p.building} · Tầng ${p.floor} · ${p.room || p.room_number} · Giường ${p.bed || '—'}`,
          `   Khoa   : ${p.department}${p.request_doctor ? '  (BS mời: ' + p.request_doctor + ')' : ''}`,
          p.code && `   Mã hồ sơ: ${p.code}`,
          `   CĐ     : ${p.diagnosis || '—'}`,
          p.reason && `   Lý do mời: ${p.reason}`,
          p.handwriting && `   Bút tích: ${p.handwriting}`,
          v && `   Sinh hiệu: ${v}`,
          p.clinical &&
            '   2. Lâm sàng: ' + p.clinical.replace(/\n/g, '\n      '),
          p.paraclinical &&
            '   3. Cận lâm sàng: ' + p.paraclinical.replace(/\n/g, '\n      '),
          p.conclusion && `   4. Kết luận hội chẩn: ${p.conclusion}`,
          p.plan && `   5. Đề xuất: ${p.plan}`,
          p.note && `   Ghi chú : ${p.note}`,
          `   Trạng thái: ${st}${p.doneAt ? ' — ' + new Date(p.doneAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : ''}`,
        ]
          .filter(Boolean)
          .join('\n');
      })
      .join('\n\n') +
    '\n'
  );
}

/* Gợi ý theo chẩn đoán — đẩy mục liên quan lên đầu */
export function suggest(p: Patient): { kl: string[]; xt: string[] } {
  const d = (p.diagnosis || '').toLowerCase();
  const boost = (arr: string[], keys: string[]) => {
    const hit: string[] = [],
      rest: string[] = [];
    arr.forEach((t) =>
      (keys.some((k) => t.toLowerCase().includes(k)) ? hit : rest).push(t),
    );
    return hit.concat(rest);
  };
  let kl = SUG_KL.slice(),
    xt = SUG_XT.slice();
  if (d.includes('rung nhĩ')) {
    kl = boost(kl, ['rung nhĩ']);
    xt = boost(xt, ['tần số', 'kháng vitamin k', 'doac']);
  }
  if (d.includes('tha') || d.includes('tăng huyết áp')) {
    kl = boost(kl, ['tha']);
    xt = boost(xt, ['huyết áp', 'ưcmc']);
  }
  if (d.includes('suy tim') || d.includes('ef')) kl = boost(kl, ['suy tim']);
  return { kl, xt };
}

/* ═══════ Tóm tắt bệnh án điện tử ═══════ */
const SYMPTOMS: [RegExp, string][] = [
  [/\bdau nguc\b/, 'đau ngực'],
  [/\bkho tho\b/, 'khó thở'],
  [/\bhoi hop\b|\btrong nguc\b/, 'hồi hộp trống ngực'],
  [/\btim dap nhanh\b|\bnhip nhanh\b/, 'tim đập nhanh'],
  [/\bngat\b/, 'ngất'],
  [/\bchoang\b/, 'choáng'],
  [/\bchong mat\b/, 'chóng mặt'],
  [/\bphu\b(?! san)/, 'phù'],
  [/\bmet\b|\bmet moi\b/, 'mệt'],
  [/\bdau dau\b/, 'đau đầu'],
  [/\bho ra mau\b/, 'ho ra máu'],
  [/\bsot\b/, 'sốt'],
  [/\bdau bung\b/, 'đau bụng'],
];

const CLS_STOP =
  /[\n;]|\.\s|(?:sieu am|dien tim|dien tam do|\becg\b|men tim|troponin|pro\s*-?\s*bnp|\bbnp\b|x[- ]?quang|xet nghiem|cong thuc mau|sinh hoa|chan doan|ket luan|de xuat|dien giai)/;

export function summarizeEMR(raw: string, p: Pick<Patient, 'gender' | 'age'>): string {
  const T = String(raw || '')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (!T) return '';
  const N = deacc(T).toLowerCase();
  const aligned = N.length === T.length;

  const after = (patterns: RegExp[], maxLen = 170): string => {
    if (!aligned) return '';
    for (const re of patterns) {
      const m = N.match(re);
      if (!m || m.index == null) continue;
      const start = m.index + m[0].length;
      const rest = N.slice(start, start + maxLen);
      const stop = rest.search(CLS_STOP);
      const end = start + (stop > 0 ? stop : Math.min(maxLen, rest.length));
      const val = T.slice(start, end)
        .replace(/^[:：\-–\s]+/, '')
        .replace(/[.,;:\s]+$/, '')
        .trim();
      if (val) return val;
    }
    return '';
  };

  const num = (re: RegExp): string => {
    const m = N.match(re);
    return m ? m[1]! : '';
  };

  const gender =
    p.gender ||
    (/\bgioi tinh\s*:?\s*nu\b/.test(N)
      ? 'Nữ'
      : /\bgioi tinh\s*:?\s*nam\b/.test(N)
        ? 'Nam'
        : '');
  const age =
    p.age ||
    num(/\b(\d{1,3})\s*tuoi\b/) ||
    num(/\btuoi\s*:?\s*(\d{1,3})\b/);

  const lyDo = after([
    /(?:ly do vao vien|ly do nhap vien|ly do den kham|vao vien vi|ly do vao)\s*:?\s*/,
  ]);
  const mach = num(
    /(?:tan so tim|nhip tim|\bmach\b|\btst\b)\s*:?\s*(\d{2,3})/,
  );
  const trieu = [
    ...new Set(SYMPTOMS.filter(([re]) => re.test(N)).map(([, vi]) => vi)),
  ].join(', ');

  const ecg = after([/(?:dien tam do|dien tim|\becg\b)\s*:?\s*/]);
  const sieuAm = after([
    /sieu am (?:doppler )?tim\s*:?\s*/,
    /\bsieu am\s*:?\s*/,
  ]);
  const menTim = after([
    /(?:men tim|hs\s*-?\s*troponin\s*t?|troponin\s*t?(?:\s*hs)?|ck\s*-?\s*mb)\s*:?\s*/,
  ]);
  const bnp = after([
    /(?:nt\s*-?\s*pro\s*-?\s*bnp|pro\s*-?\s*bnp|\bbnp\b)\s*:?\s*/,
  ]);

  const f = (v: string | number) => v || '[]';
  const who = [
    gender ? 'BN ' + String(gender).toLowerCase() : 'BN',
    age ? age + ' tuổi' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    `${who}, vào viện vì ${f(lyDo)}.\n` +
    `Hiện tại, BN ${f(trieu)}, tim ${mach || '[]'} chu kì/phút.\n` +
    `Cận lâm sàng: Điện tim: ${f(ecg)}. Siêu âm tim: ${f(sieuAm)}. ` +
    `Men tim: ${f(menTim)}. ProBNP: ${f(bnp)}.`
  );
}

export { splitClinical };
