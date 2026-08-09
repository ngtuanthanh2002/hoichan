import { parseRoom } from './parseRoom';
import type { SlipFields } from './types';
import {
  cleanReason,
  cutTail,
  deacc,
  normKeep,
  normVN,
  similar,
  trimEdges,
} from './textUtils';

export const SLIP_FIELDS: Record<string, string[]> = {
  name: [
    'ho va ten',
    'ho ten',
    'ho va ten nguoi benh',
    'ten nguoi benh',
    'ho va ten benh nhan',
    'ten benh nhan',
  ],
  age: ['tuoi', 'nam sinh', 'ngay sinh', 'ngay thang nam sinh'],
  gender: ['gioi tinh', 'gioi', 'nam nu'],
  code: [
    'so vao vien',
    'so vv',
    'ma nguoi benh',
    'ma benh nhan',
    'ma bn',
    'ma y te',
    'ma ho so',
    'so ho so',
    'so benh an',
    'ma luot kham',
  ],
  _skip: [
    'kinh gui',
    'kinh chuyen',
    'dia chi',
    'doi tuong',
    'ngay vao vien',
    'so the bhyt',
  ],
  department: [
    'khoa',
    'khoa dieu tri',
    'khoa phong',
    'noi dieu tri',
    'khoa lam sang',
    'don vi dieu tri',
  ],
  room: [
    'buong',
    'phong',
    'buong benh',
    'phong dieu tri',
    'buong dieu tri',
    'buong phong',
    'phong benh',
  ],
  bed: ['giuong', 'giuong benh', 'so giuong'],
  diagnosis: [
    'chan doan',
    'chan doan hien tai',
    'chan doan benh chinh',
    'chan doan vao vien',
    'chan doan so bo',
  ],
  reason: [
    'ly do moi hoi chan',
    'ly do hoi chan',
    'ly do moi kham',
    'ly do kham',
    'ly do',
    'yeu cau hoi chan',
    'noi dung hoi chan',
    'muc dich hoi chan',
    'van de can hoi chan',
  ],
  doctor: [
    'bac si moi hoi chan',
    'nguoi moi hoi chan',
    'bac si kham benh',
    'bs kham benh',
    'bac si moi',
    'bac si chi dinh',
    'bac si dieu tri',
    'bs dieu tri',
    'bs chi dinh',
    'bac si',
    'bs',
  ],
  sender: ['noi gui', 'khoa moi', 'khoa gui', 'khoa moi hoi chan', 'noi thuc hien'],
};

// nhãn dài khớp trước để "khoa phong" không bị "khoa" giành mất
const SLIP_LABELS: [string, string][] = Object.entries(SLIP_FIELDS)
  .flatMap(([f, as]) => as.map((a): [string, string] => [a, f]))
  .sort((x, y) => y[0].length - x[0].length);

const SLIP_MULTILINE = new Set(['diagnosis', 'reason']);
const SLIP_NO_COLON = new Set([
  'bac si kham benh',
  'bs kham benh',
  'bac si moi hoi chan',
  'nguoi moi hoi chan',
]);

// khoảng trắng trong chữ dán ra có thể nhiều hơn một dấu cách
const flexRe = (s: string, tail = '') =>
  new RegExp(
    s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+') + tail,
    'g',
  );

const TAILRE =
  /noi\s+thuc\s+hien|yeu\s+cau\s+kham|kham\s+chuyen\s+khoa|voi\s+benh\s+nhan\s+noi\s+tru|nguoi\s+in|ngay\s+in|isofh|phieu\s+chi\s+dinh|ky\s+ten|ky\s+va\s+ghi\s+ro|bac\s+si\s+kham\s+benh|bs\s+kham\s+benh|trang\s+\d|ngay\s+\d{1,2}\s+thang\s+\d{1,2}\s+nam/;
const REQ_HEAD = /^yeu cau kham chuyen khoa\b/;
const REQ_BOILER =
  /^kham\s+chuyen\s+khoa\s*[-–—]?\s*hoi\s+chan\s*(?:\[[^\]]*\]|\([^)]*\))?\s*/;
// Chỉ những dòng này mới kết thúc khung yêu cầu. Không dùng TAILRE ở đây vì câu
// in sẵn có chứa "với bệnh nhân nội trú" — máy quét chữ làm hỏng câu đó thì
// TAILRE sẽ nuốt luôn phần bác sĩ viết.
const REQ_END =
  /nguoi\s+in|ngay\s+in|isofh|bac\s+si\s+kham\s+benh|bs\s+kham\s+benh|ky\s+ten|ky\s+va\s+ghi\s+ro|ngay\s+\d{1,2}\s+thang\s+\d{1,2}\s+nam|trang\s+\d/;

/** Cắt bỏ phần lấn sang mục khác nằm cùng dòng */
function cutValue(v: string): string {
  const n = normKeep(v);
  if (n === null) return trimEdges(v);
  let cut = v.length;
  const m = n.match(TAILRE);
  if (m && m.index != null && m.index > 0) cut = Math.min(cut, m.index);
  for (const [alias] of SLIP_LABELS) {
    const re = flexRe(alias, '\\s*:');
    let mm: RegExpExecArray | null;
    while ((mm = re.exec(n))) if (mm.index > 0) cut = Math.min(cut, mm.index);
  }
  return trimEdges(v.slice(0, cut));
}

/** Nhận diện nhãn ở đầu dòng → [trường, giá trị] */
function matchLabel(text: string): [string | null, string | null] {
  const i = text.search(/[:：]/);
  if (i >= 0) {
    const key = normVN(text.slice(0, i)).replace(/^[\d\-.)\s]+/, '');
    if (key.length <= 40) {
      for (const [alias, field] of SLIP_LABELS)
        if (key === alias || similar(key, alias) >= 0.82)
          return [field, cutValue(text.slice(i + 1))];
    }
  }
  // nhãn in hoa không có dấu hai chấm, vd "BÁC SĨ KHÁM BỆNH  Th.BS. Nguyễn Văn A"
  const n = normVN(text);
  for (const [alias, field] of SLIP_LABELS)
    if (SLIP_NO_COLON.has(alias) && n.startsWith(alias) && normKeep(text))
      return [field, cutValue(text.slice(alias.length))];
  return [null, null];
}

/** Chữ đã sao chép từ ảnh phiếu → thông tin bệnh nhân */
export function parseSlipText(raw: string): SlipFields {
  const lines = String(raw || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const got: Record<string, string> = {};
  let last: string | null = null;
  let inRequest = false;

  for (const text of lines) {
    const n = normVN(text);
    if (REQ_HEAD.test(n)) {
      inRequest = true;
      last = null;
      continue;
    }

    const [field, value] = matchLabel(text);
    if (field) {
      if (!got[field]) got[field] = value!;
      last = field;
      inRequest = false;
      continue;
    }
    if (inRequest) {
      if (REQ_END.test(n)) {
        inRequest = false;
        last = null;
        continue;
      }
      const m = n.match(REQ_BOILER);
      let body: string;
      if (m) body = text.slice(m[0].length);
      // câu in sẵn bị đọc hỏng nhưng còn dấu ] của "[với bệnh nhân nội trú]"
      else if (text.includes(']')) body = text.slice(text.lastIndexOf(']') + 1);
      else body = text;
      body = trimEdges(body);
      if (body) {
        got.reason = ((got.reason || '') + ' ' + body).trim();
        last = 'reason';
      }
      continue;
    }
    if (TAILRE.test(n)) {
      last = null;
      continue;
    }

    if (last && !got[last]) got[last] = text;
    else if (SLIP_MULTILINE.has(last!) && got[last!] && text.length > 3)
      got[last!] = (got[last!] + ' ' + text).trim();
    else last = null;
  }

  // vớt tên khi phiếu không ghi nhãn rõ: dòng in hoa toàn phần
  if (!got.name) {
    for (const t of lines.slice(0, 14)) {
      const s = trimEdges(t),
        w = s.split(/\s+/);
      if (
        w.length >= 2 &&
        w.length <= 7 &&
        s === s.toUpperCase() &&
        /^[A-Z\s]+$/.test(deacc(s).toUpperCase()) &&
        !/(benh vien|khoa|phieu|giay|hoi chan|ha noi|truong dai hoc)/.test(
          normVN(s),
        )
      ) {
        got.name = s;
        break;
      }
    }
  }

  const g = parseRoom(got.room || '');
  const ageRaw = got.age || '';
  const ageNum = (ageRaw.match(/\b(\d{1,3})\b/) || [])[1];
  const age = ageNum
    ? Number(ageNum) > 130
      ? new Date().getFullYear() - Number(ageNum)
      : Number(ageNum)
    : 0;
  const gn = normVN(got.gender || '');

  return {
    name: trimEdges(String(got.name || '').replace(/\s+/g, ' ')).split(
      /\s{3,}/,
    )[0]!,
    age,
    gender: /\bnu\b/.test(gn) ? 'Nữ' : /\bnam\b/.test(gn) ? 'Nam' : '',
    code: String(got.code || '')
      .replace(/\D/g, '')
      .slice(0, 12),
    department: trimEdges(String(got.department || '').replace(/\s+/g, ' ')),
    room: trimEdges(String(got.room || '').replace(/\s+/g, ' ')),
    room_number: g.num,
    building: g.building,
    floor: g.floor,
    bed: trimEdges(String(got.bed || '').split(/\s+/)[0] || ''),
    diagnosis: cutTail(
      trimEdges(String(got.diagnosis || '').replace(/\s+/g, ' ')),
    ),
    reason: cleanReason(got.reason || ''),
    request_doctor: trimEdges(
      String(got.doctor || '').replace(/\s+/g, ' '),
    ),
    sender: trimEdges(String(got.sender || '').replace(/\s+/g, ' ')),
  };
}

/** Mục quan trọng chưa đọc được — app sẽ nhắc bổ sung */
export function slipMissing(f: Partial<SlipFields>): string[] {
  return (
    [
      ['name', 'họ tên'],
      ['room_number', 'số buồng'],
      ['department', 'khoa'],
      ['diagnosis', 'chẩn đoán'],
    ] as const
  )
    .filter(([k]) => !f[k])
    .map(([, vi]) => vi);
}
