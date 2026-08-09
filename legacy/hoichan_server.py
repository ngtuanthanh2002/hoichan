#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Server cho app Hội chẩn lâm sàng — Trung tâm Tim mạch, BV Đại học Y Hà Nội.

Đọc phiếu mời hội chẩn từ ảnh bằng bộ nhận dạng chữ Vision có sẵn của macOS
(ngoại tuyến, không cần cài thư viện nào), rồi tự điền các trường thông tin.

    python3 hoichan_server.py
    → mở http://localhost:8000/hoichan.html
"""

import os, re, sys, json, time, unicodedata, subprocess, difflib, datetime
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

# line_buffering để dòng nhật ký hiện ra ngay trong Terminal, không bị đệm lại
sys.stdout.reconfigure(encoding='utf-8', line_buffering=True)
sys.stderr.reconfigure(encoding='utf-8', line_buffering=True)

DIR        = os.path.dirname(os.path.abspath(__file__))
OCR_BIN    = os.path.join(DIR, 'ocr')
OCR_SRC    = os.path.join(DIR, 'ocr.swift')
DATA_FILE  = os.path.join(DIR, 'patients_data.json')
UPLOAD_DIR = os.path.join(DIR, 'phieu')          # ảnh phiếu tải lên nằm ở đây


# ─────────────────────────── Bộ đọc chữ (macOS Vision) ───────────────────────────

def ocr_binary_runs():
    """Bản đã dịch có thực sự chạy được trên máy NÀY không?

    Chép thư mục sang máy khác thì file đã dịch có thể không chạy (khác đời máy,
    khác phiên bản macOS). Chỉ so ngày tháng là không đủ — phải thử chạy thật.
    """
    if not os.path.exists(OCR_BIN):
        return False
    try:
        # gọi không kèm tham số: chương trình phải báo lỗi cách dùng (mã 2)
        return subprocess.run([OCR_BIN], capture_output=True, timeout=20).returncode == 2
    except Exception:
        return False


def ensure_ocr_binary():
    """Biên dịch ocr.swift nếu chưa có, mã nguồn mới hơn, hoặc bản dịch không chạy."""
    if not os.path.exists(OCR_SRC):
        print('⚠️  Thiếu file ocr.swift — không đọc được ảnh.')
        return False
    fresh = (os.path.exists(OCR_BIN)
             and os.path.getmtime(OCR_BIN) >= os.path.getmtime(OCR_SRC)
             and ocr_binary_runs())
    if fresh:
        return True
    print('🔨 Đang biên dịch bộ đọc chữ (chỉ lần đầu, khoảng 10 giây)…')
    r = subprocess.run(['swiftc', '-O', OCR_SRC, '-o', OCR_BIN],
                       capture_output=True, text=True)
    if r.returncode != 0:
        print('❌ Biên dịch thất bại:\n' + (r.stderr or '')[:800])
        print('   Cần Xcode Command Line Tools: chạy  xcode-select --install')
        return False
    print('✅ Đã sẵn sàng đọc ảnh phiếu.')
    return True


def read_image_text(path):
    """Trả về (danh sách dòng {text, conf}, thông báo lỗi nếu có)."""
    if not os.path.exists(OCR_BIN):
        return [], 'Chưa có bộ đọc chữ (ocr). Khởi động lại server để biên dịch.'
    try:
        r = subprocess.run([OCR_BIN, path], capture_output=True, timeout=60)
    except subprocess.TimeoutExpired:
        return [], 'Đọc ảnh quá lâu, đã dừng.'
    if r.returncode != 0:
        return [], (r.stderr.decode('utf-8', 'replace').strip() or 'Không đọc được ảnh.')
    try:
        data = json.loads(r.stdout.decode('utf-8'))
    except Exception:
        return [], 'Kết quả đọc ảnh không hợp lệ.'
    return [{'text': l['text'].strip(), 'conf': float(l.get('conf', 1))}
            for l in data.get('lines', []) if l['text'].strip()], None


# ──────────────────────────── Chuẩn hoá & so khớp nhãn ────────────────────────────

def deaccent(s):
    """Bỏ dấu tiếng Việt, giữ nguyên độ dài chuỗi."""
    out = []
    for ch in s:
        if ch in 'đĐ':
            out.append('d' if ch == 'đ' else 'D')
            continue
        base = ''.join(c for c in unicodedata.normalize('NFD', ch)
                       if not unicodedata.combining(c))
        out.append(base if len(base) == 1 else ch)
    return ''.join(out)


def norm(s):
    """Dạng để so khớp: bỏ dấu, thường hoá, gộp khoảng trắng."""
    return re.sub(r'\s+', ' ', deaccent(s)).strip().lower()


def norm_keep(s):
    """Như norm() nhưng GIỮ NGUYÊN độ dài, để cắt chuỗi theo vị trí tìm được."""
    out = deaccent(s).lower()
    return out if len(out) == len(s) else None


# Mỗi trường kèm các cách viết nhãn thường gặp trên phiếu (đã bỏ dấu).
FIELDS = {
    'name':       ['ho va ten', 'ho ten', 'ho va ten nguoi benh', 'ten nguoi benh',
                   'ho va ten benh nhan', 'ten benh nhan'],
    'age':        ['tuoi', 'nam sinh', 'ngay sinh', 'ngay thang nam sinh'],
    'gender':     ['gioi tinh', 'gioi', 'nam nu'],
    'code':       ['so vao vien', 'so vv', 'ma nguoi benh', 'ma benh nhan', 'ma bn',
                   'ma y te', 'ma ho so', 'so ho so', 'so benh an', 'ma luot kham'],
    # Nhận diện để KHÔNG bị gán nhầm sang trường khác; không dùng tới giá trị.
    '_bo_qua':    ['kinh gui', 'kinh chuyen', 'dia chi', 'doi tuong',
                   'ngay vao vien', 'so the bhyt'],
    'department': ['khoa', 'khoa dieu tri', 'khoa phong', 'noi dieu tri',
                   'khoa lam sang', 'don vi dieu tri'],
    'room':       ['buong', 'phong', 'buong benh', 'phong dieu tri', 'buong dieu tri',
                   'buong phong', 'phong benh'],
    'bed':        ['giuong', 'giuong benh', 'so giuong'],
    'diagnosis':  ['chan doan', 'chan doan hien tai', 'chan doan benh chinh',
                   'chan doan vao vien', 'chan doan so bo'],
    'reason':     ['ly do moi hoi chan', 'ly do hoi chan', 'ly do moi kham',
                   'ly do kham', 'ly do', 'yeu cau hoi chan',
                   'noi dung hoi chan', 'muc dich hoi chan', 'van de can hoi chan'],
    'doctor':     ['bac si moi hoi chan', 'nguoi moi hoi chan', 'bac si kham benh',
                   'bs kham benh', 'bac si moi', 'bac si chi dinh', 'bac si dieu tri',
                   'bs dieu tri', 'bs chi dinh', 'bac si', 'bs'],
    'sender':     ['noi gui', 'khoa moi', 'khoa gui', 'khoa moi hoi chan',
                   'noi thuc hien'],
}

# Dòng tiêu đề mục / chân phiếu — không mang thông tin bệnh nhân.
# Gặp là bỏ qua và ngừng nối tiếp vào chẩn đoán, lý do mời hội chẩn.
TAIL_RE = re.compile(
    r'(yeu cau kham|kham chuyen khoa|voi benh nhan noi tru|nguoi in|ngay in'
    r'|isofh|phieu chi dinh|ky ten|ky va ghi ro|bac si kham benh|bs kham benh'
    r'|noi thuc hien|ngay \d{1,2} thang \d{1,2} nam|trang \d)')

# Vài nhãn trên phiếu in hoa, không có dấu hai chấm. Chỉ những nhãn
# trong danh sách này mới được nhận khi thiếu dấu hai chấm.
NO_COLON = {'bac si kham benh', 'bs kham benh', 'bac si moi hoi chan',
            'nguoi moi hoi chan'}

# Tiêu đề khung yêu cầu — nội dung ngay dưới nó chính là lý do mời hội chẩn.
REQ_HEAD_RE = re.compile(r'^yeu cau kham chuyen khoa\b')

# Câu khuôn mẫu in sẵn trong khung, cần bỏ để lấy phần bác sĩ thực sự viết:
# "Khám chuyên khoa - hội chẩn [với bệnh nhân nội trú] Xin ý kiến điều trị…"
REQ_BOILER_RE = re.compile(
    r'^kham chuyen khoa\s*[-–—]?\s*hoi chan\s*(?:\[[^\]]*\]|\([^)]*\))?\s*')

# Chỉ những dòng này mới kết thúc khung yêu cầu. KHÔNG dùng TAIL_RE ở đây vì
# câu in sẵn có chứa "với bệnh nhân nội trú" — nếu máy đọc làm hỏng câu đó thì
# TAIL_RE sẽ nuốt luôn cả phần bác sĩ viết.
REQ_END_RE = re.compile(
    r'(nguoi in|ngay in|isofh|bac si kham benh|bs kham benh|ky ten|ky va ghi ro'
    r'|ngay \d{1,2} thang \d{1,2} nam|trang \d)')

# Chữ viết tay được máy đọc với độ tin cậy thấp hơn hẳn chữ in.
HANDWRITING_CONF = 0.5
# Nhãn dài khớp trước để "khoa phong" không bị "khoa" giành mất.
LABELS = sorted(((alias, field) for field, aliases in FIELDS.items() for alias in aliases),
                key=lambda t: -len(t[0]))

# Trường có thể dài, tràn sang dòng sau
MULTILINE = {'diagnosis', 'reason'}


def cut_value(value):
    """Cắt bỏ phần lấn sang mục khác nằm cùng dòng.

    Ví dụ: "Sau mổ lấy thai - tiền sản giật nặng Nơi thực hiện: Phòng 5067 …"
    chỉ giữ lại "Sau mổ lấy thai - tiền sản giật nặng".
    """
    n = norm_keep(value)
    if n is None:
        return value.strip(' .,:-')
    cut = len(value)
    m = TAIL_RE.search(n)
    if m and m.start() > 0:
        cut = min(cut, m.start())
    for alias, _ in LABELS:                       # nhãn khác kèm dấu hai chấm
        for m2 in re.finditer(re.escape(alias) + r'\s*:', n):
            if m2.start() > 0:
                cut = min(cut, m2.start())
    return value[:cut].strip(' .,:-')


def match_label(text):
    """Nhận diện nhãn ở đầu chuỗi (chịu được sai sót của OCR). Trả về (field, phần giá trị)."""
    for sep in (':', '：'):
        if sep in text:
            left, right = text.split(sep, 1)
            key = norm(left)
            # bỏ số thứ tự kiểu "1." hoặc "-" ở đầu nhãn
            key = re.sub(r'^[\d\-\.\)\s]+', '', key)
            if len(key) > 40:
                break
            for alias, field in LABELS:
                if key == alias or difflib.SequenceMatcher(None, key, alias).ratio() >= 0.82:
                    return field, cut_value(right)
            break

    # Nhãn không có dấu hai chấm, ví dụ "BÁC SĨ KHÁM BỆNH BSCKII Vương Thị Quỳnh Nga"
    n = norm(text)
    for alias, field in LABELS:
        if alias in NO_COLON and n.startswith(alias) and norm_keep(text):
            # Nhãn có thể đứng một mình ("BÁC SĨ KHÁM BỆNH" rồi tên ở dòng dưới)
            # nên vẫn nhận, trả về giá trị rỗng để dòng kế tiếp lấp vào.
            return field, cut_value(text[len(alias):].strip(' .:-'))
    return None, None


# ───────────────────────────── Làm sạch từng loại giá trị ─────────────────────────────

OCR_DIGIT_FIX = str.maketrans({'Ø': '0', 'O': '0', 'o': '0', 'l': '1', 'I': '1', '|': '1'})


def clean_age(v):
    m = re.search(r'\b(\d{1,3})\b', v)
    if not m:
        return 0
    n = int(m.group(1))
    if n > 130:                                   # có vẻ là năm sinh
        return max(0, datetime.date.today().year - n)
    return n


def clean_gender(v):
    n = norm(v)
    if re.search(r'\bnu\b', n):  return 'Nữ'
    if re.search(r'\bnam\b', n): return 'Nam'
    return ''


def clean_bed(v):
    v = v.strip().split()[0] if v.strip() else ''
    v = v.rstrip('.,;')
    # mã giường kiểu H032 / K002: chữ cái đầu rồi tới số
    m = re.match(r'^([A-Za-zĐđ]{0,2})[\s\-]?([0-9OoØlI|]{1,4})$', v)
    if m:
        return (m.group(1).upper() + m.group(2).translate(OCR_DIGIT_FIX)).strip()
    return v


def clean_name(v):
    v = re.sub(r'\s+', ' ', v).strip(' .,:-')
    # tên trên phiếu viết hoa; cắt bỏ phần đuôi lọt sang từ cột bên cạnh
    v = re.split(r'\s{3,}', v)[0].strip()
    return v


# Cụm in sẵn trên phiếu, không phải lý do bác sĩ viết
NOI_TRU_RE = re.compile(r'\s*[\[(]?\s*voi benh nhan noi tru\s*[\])]?\s*')
BOILER_HEAD_RE = re.compile(r'^kham chuyen khoa\s*[-–—]?\s*(?:hoi chan)?\s*')


def clean_reason(v):
    """Bỏ phần in sẵn của phiếu, chỉ giữ lý do bác sĩ thực sự viết."""
    v = re.sub(r'\s+', ' ', v or '').strip()
    n = norm_keep(v)
    if n is None:
        return v.strip(' .,:-')
    parts, pos = [], 0
    for m in NOI_TRU_RE.finditer(n):        # cắt cụm "[với bệnh nhân nội trú]"
        parts.append(v[pos:m.start()])
        pos = m.end()
    parts.append(v[pos:])
    s = ' '.join(p.strip() for p in parts if p.strip())

    n2 = norm_keep(s)                        # bỏ nốt câu in sẵn còn sót ở đầu
    if n2:
        m2 = BOILER_HEAD_RE.match(n2)
        if m2 and m2.end() < len(s):
            s = s[m2.end():]
    return s.strip(' .,:-')


def parse_room(text):
    """Buồng 3 chữ số → Nhà cũ, từ 4 chữ số → Nhà mới; tầng là chữ số đầu."""
    digits = re.findall(r'\d+', text or '')
    if not digits:
        return '', 0, ''
    num = max(digits, key=len)
    return ('Nhà mới' if len(num) >= 4 else 'Nhà cũ'), int(num[0]), num


# ────────────────────────────────── Bộ đọc phiếu ──────────────────────────────────

def parse_slip(lines):
    """Từ các dòng chữ đọc được → dict thông tin bệnh nhân.

    `lines` là danh sách {text, conf} theo đúng thứ tự đọc trên phiếu.
    """
    got, last = {}, None
    in_request = False          # đang ở trong khung "YÊU CẦU KHÁM CHUYÊN KHOA"
    handwriting = []            # dòng có độ tin cậy thấp → nhiều khả năng là chữ viết tay

    for item in lines:
        text = (item['text'] if isinstance(item, dict) else item).strip()
        conf = item.get('conf', 1.0) if isinstance(item, dict) else 1.0
        if not text:
            continue
        n = norm(text)

        # Tiêu đề khung yêu cầu: các dòng ngay sau nó là lý do mời hội chẩn
        if REQ_HEAD_RE.match(n):
            in_request, last = True, None
            continue

        field, value = match_label(text)
        if field:
            # Lần xuất hiện đầu tiên được ưu tiên. Nếu giá trị trống thì nhãn
            # đứng một mình — dòng kế tiếp sẽ lấp vào (xử lý ở nhánh dưới).
            if not got.get(field):
                got[field] = value
            last = field
            in_request = False
            continue

        # Chữ viết tay: máy đọc kém tự tin hơn hẳn chữ in.
        # Giữ nguyên `last` để nhãn đang chờ vẫn nhận được dòng chữ in kế tiếp.
        if conf < HANDWRITING_CONF and len(text) <= 60:
            handwriting.append(text)
            continue

        # Trong khung yêu cầu: bỏ câu in sẵn, phần còn lại là lý do mời hội chẩn
        if in_request:
            if REQ_END_RE.search(n):        # hết khung yêu cầu
                in_request, last = False, None
                continue
            m = REQ_BOILER_RE.match(n)
            if m:
                body = text[m.end():]
            elif ']' in text:
                # Máy đọc làm hỏng câu in sẵn nhưng còn dấu ] của "[với bệnh
                # nhân nội trú]" — phần bác sĩ viết nằm sau dấu đó.
                body = text[text.rindex(']') + 1:]
            else:
                body = text
            body = body.strip(' .,:-')
            if body:
                got['reason'] = (got.get('reason', '') + ' ' + body).strip()
                last = 'reason'
            continue

        # Dòng tiêu đề mục / chân phiếu → bỏ qua, ngừng nối tiếp
        if TAIL_RE.search(n):
            last = None
            continue

        # Dòng không có nhãn: nối tiếp cho trường trước đó nếu trường đó có thể dài,
        # hoặc lấp vào nhãn đang trống.
        if last and not got.get(last):
            got[last] = text
        elif last in MULTILINE and got.get(last) and len(text) > 3:
            got[last] = (got[last] + ' ' + text).strip()
        else:
            last = None

    got['handwriting'] = ' '.join(handwriting).strip()

    # Vớt tên khi phiếu không ghi nhãn rõ: dòng in hoa toàn phần, nhiều chữ
    if not got.get('name'):
        for item in lines[:14]:
            t = (item['text'] if isinstance(item, dict) else item).strip(' .,:-')
            words = t.split()
            if (2 <= len(words) <= 7 and t == t.upper()
                    and re.fullmatch(r'[A-ZÀ-Ỹ\s]+', deaccent(t).upper().replace('Đ', 'D'))
                    and not any(k in norm(t) for k in
                                ('benh vien', 'khoa', 'phieu', 'giay', 'hoi chan', 'ha noi'))):
                got['name'] = t
                break

    room_text = got.get('room', '')
    building, floor, room_num = parse_room(room_text)

    return {
        'name':           clean_name(got.get('name', '')),
        'age':            clean_age(got.get('age', '')),
        'gender':         clean_gender(got.get('gender', '')),
        'code':           re.sub(r'\D', '', got.get('code', ''))[:12],
        'department':     re.sub(r'\s+', ' ', got.get('department', '')).strip(' .,:-'),
        'room':           re.sub(r'\s+', ' ', room_text).strip(' .,:-'),
        'room_number':    room_num,
        'building':       building,
        'floor':          floor,
        'bed':            clean_bed(got.get('bed', '')),
        'diagnosis':      re.sub(r'\s+', ' ', got.get('diagnosis', '')).strip(' .,:-'),
        'reason':         clean_reason(got.get('reason', '')),
        'request_doctor': re.sub(r'\s+', ' ', got.get('doctor', '')).strip(' .,:-'),
        'sender':         re.sub(r'\s+', ' ', got.get('sender', '')).strip(' .,:-'),
        'handwriting':    re.sub(r'\s+', ' ', got.get('handwriting', '')).strip(' .,:-'),
    }


def missing_fields(f):
    """Những mục quan trọng chưa đọc được — app sẽ nhắc bác sĩ bổ sung."""
    # buồng phải có chữ số thì mới xếp được vào lộ trình (nhà / tầng)
    need = {'name': 'họ tên', 'room_number': 'số buồng',
            'department': 'khoa', 'diagnosis': 'chẩn đoán'}
    return [vi for key, vi in need.items() if not f.get(key)]


# ────────────────────────────────────── HTTP ──────────────────────────────────────

def sh(*cmd):
    """Chạy một lệnh hệ thống, trả về kết quả dạng chữ (rỗng nếu lỗi)."""
    try:
        return subprocess.run(cmd, capture_output=True, text=True).stdout.strip()
    except Exception:
        return ''


def load_patients():
    if os.path.exists(DATA_FILE):
        try:
            with open(DATA_FILE, encoding='utf-8') as fh:
                return json.load(fh)
        except Exception as e:
            print('Lỗi đọc patients_data.json:', e)
    return []


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=DIR, **kw)

    def log_message(self, fmt, *args):
        if '/api/' in (args[0] if args else ''):
            super().log_message(fmt, *args)

    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-Filename')
        self.end_headers()

    def do_GET(self):
        if self.path.split('?')[0] == '/api/patients':
            return self._json(load_patients())
        if self.path.split('?')[0] == '/api/host':
            # tên .local bền hơn IP: không đổi khi máy chuyển sang mạng Wi-Fi khác
            name = sh('scutil', '--get', 'LocalHostName')
            return self._json({'local': (name + '.local') if name else ''})
        if self.path == '/':                       # vào thẳng app mới
            self.send_response(302)
            self.send_header('Location', '/hoichan.html')
            self.end_headers()
            return
        return super().do_GET()

    def do_POST(self):
        if self.path.split('?')[0] != '/api/ocr':
            return self._json({'error': 'not found'}, 404)

        length = int(self.headers.get('Content-Length', 0))
        if not length:
            return self._json({'ok': False, 'error': 'Ảnh rỗng'}, 400)
        blob = self.rfile.read(length)

        os.makedirs(UPLOAD_DIR, exist_ok=True)
        sent = self.headers.get('X-Filename', '')
        ext = os.path.splitext(sent)[1].lower()
        if ext not in ('.jpg', '.jpeg', '.png', '.heic', '.heif', '.webp'):
            ext = '.jpg'
        fname = f'phieu_{int(time.time()*1000)}{ext}'
        fpath = os.path.join(UPLOAD_DIR, fname)
        with open(fpath, 'wb') as fh:
            fh.write(blob)

        lines, err = read_image_text(fpath)
        if err:
            print('❌ OCR:', err)
            return self._json({'ok': False, 'error': err, 'photo': 'phieu/' + fname})

        fields = parse_slip(lines)
        fields['photo'] = 'phieu/' + fname
        miss = missing_fields(fields)
        print(f"📄 {fname} → {fields['name'] or '(chưa rõ tên)'} · "
              f"{fields['room'] or '?'} · {len(lines)} dòng"
              + (f" · bút tích: {fields['handwriting']}" if fields['handwriting'] else '')
              + (f" · thiếu: {', '.join(miss)}" if miss else ''))
        return self._json({'ok': True, 'fields': fields, 'missing': miss,
                           'text': '\n'.join(l['text'] for l in lines)})


def main(port=8000):
    ensure_ocr_binary()
    os.makedirs(UPLOAD_DIR, exist_ok=True)

    host = sh('scutil', '--get', 'LocalHostName')
    ip = sh('ipconfig', 'getifaddr', 'en0') or sh('ipconfig', 'getifaddr', 'en1')

    print('\n' + '═' * 58)
    print('  APP HỘI CHẨN ĐANG CHẠY — cứ để cửa sổ này mở')
    print('═' * 58)
    print(f'  Trên máy này      :  localhost:{port}')
    if host:
        print(f'  Cho đồng nghiệp   :  {host}.local:{port}   ← nên dùng địa chỉ này')
    if ip:
        print(f'  (hoặc theo IP)    :  {ip}:{port}')
    print('\n  Đồng nghiệp gõ địa chỉ trên vào Safari/Chrome, cùng mạng Wi-Fi.')
    print('  Địa chỉ .local không đổi khi máy đổi mạng, IP thì có.')
    print('  Dừng server: bấm Control + C')
    print('═' * 58 + '\n')

    # ThreadingHTTPServer để nhiều bác sĩ tải ảnh cùng lúc không phải chờ nhau
    ThreadingHTTPServer(('', port), Handler).serve_forever()


if __name__ == '__main__':
    try:
        main(int(sys.argv[1]) if len(sys.argv) > 1 else 8000)
    except KeyboardInterrupt:
        print('\n👋 Đã dừng server.')
