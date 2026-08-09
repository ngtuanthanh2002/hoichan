'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Patient, UiState } from '@/lib/types';
import {
  isDone,
  norm,
  patientText,
  reportText,
  routeSort,
  slipSummaryText,
  splitClinical,
  summarizeEMR,
} from '@/lib/patient';
import { parseRoom } from '@/lib/parseRoom';
import { parseSlipText, slipMissing } from '@/lib/parseSlip';
import { checkStorage, loadPatients, savePatients, KEY } from '@/lib/storage';
import { compress, filesFromClipboard } from '@/lib/image';
import { ocrImage, warmOcr } from '@/lib/ocr';
import PatientRow from './PatientRow';
import PatientSheet from './PatientSheet';
import WalkMode from './WalkMode';
import type { CloudCtx } from './AppRoot';
import {
  deleteAllSessionPatients,
  deletePatientRemote,
  fetchSessionPatients,
  resetSessionResults,
  upsertPatients,
} from '@/lib/supabase/patients';

type OcrItem = {
  name: string;
  status: 'pending' | 'running' | 'ok' | 'warn' | 'err';
  label: string;
};

const defaultUi: UiState = {
  tab: 'v-route',
  hideDone: true,
  dirUp: true,
  prioOnly: false,
  reportAll: false,
  openId: null,
  walkIdx: 0,
};

type Props = { cloud: CloudCtx | null };

export default function HoiChanApp({ cloud }: Props) {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [gone, setGone] = useState<string[]>([]);
  const [ui, setUi] = useState<UiState>(defaultUi);
  const [toastMsg, setToastMsg] = useState('');
  const [toastOn, setToastOn] = useState(false);
  const [storageOk, setStorageOk] = useState(true);
  const [syncLabel, setSyncLabel] = useState('Ngoại tuyến');
  const [walkOn, setWalkOn] = useState(false);
  const [slipIn, setSlipIn] = useState('');
  const [ocrLog, setOcrLog] = useState<OcrItem[]>([]);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [showTips, setShowTips] = useState(false);
  const [dropOver, setDropOver] = useState(false);
  const [addPrio, setAddPrio] = useState(false);
  const [addPhoto, setAddPhoto] = useState('');
  const [addPhotoName, setAddPhotoName] = useState('');
  const [addHint, setAddHint] = useState(
    'Buồng 3 số → Nhà cũ · 4 số → Nhà mới. Tầng lấy theo chữ số đầu.',
  );
  const [q, setQ] = useState('');
  const [fBuilding, setFBuilding] = useState('ALL');
  const [fFloor, setFFloor] = useState('ALL');
  const [fStatus, setFStatus] = useState('ALL');
  const [fSort, setFSort] = useState('route');
  const [manual, setManual] = useState({
    name: '',
    room: '',
    bed: '',
    age: '',
    gender: '',
    dept: '',
    diag: '',
    reason: '',
    doctor: '',
  });
  const toastT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cloudTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const patientsRef = useRef(patients);
  const goneRef = useRef(gone);
  const ocrBusyRef = useRef(false);
  const readSlipsRef = useRef<(files: File[]) => Promise<void>>(async () => {});
  const cloudRef = useRef(cloud);
  patientsRef.current = patients;
  goneRef.current = gone;
  cloudRef.current = cloud;

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastOn(true);
    if (toastT.current) clearTimeout(toastT.current);
    toastT.current = setTimeout(() => setToastOn(false), 2200);
  }, []);

  const pushCloud = useCallback(
    (list: Patient[], immediate = false) => {
      const c = cloudRef.current;
      if (!c) return;
      if (cloudTimer.current) clearTimeout(cloudTimer.current);
      const run = () => {
        setSyncLabel('Đang đồng bộ…');
        upsertPatients(list, c.sessionId, c.userId)
          .then(() => setSyncLabel('Đã đồng bộ'))
          .catch(() => {
            setSyncLabel('Chưa đồng bộ');
            toast('⚠️ Không lưu được lên máy chủ — dữ liệu vẫn còn trên máy này');
          });
      };
      if (immediate) run();
      else cloudTimer.current = setTimeout(run, 700);
    },
    [toast],
  );

  const persist = useCallback(
    (
      nextP: Patient[],
      nextGone?: string[],
      opts?: { cloudImmediate?: boolean },
    ) => {
      const g = nextGone ?? goneRef.current;
      if (nextGone) setGone(nextGone);
      patientsRef.current = nextP;
      const r = savePatients(nextP, g);
      if (!r.ok) {
        setPatients(nextP);
        toast('⚠️ Bộ nhớ đầy — hãy xuất JSON rồi xóa bớt dữ liệu');
        return;
      }
      if (r.strippedPhotos) {
        const slim = nextP.map((p) => ({ ...p, photo: '' }));
        patientsRef.current = slim;
        setPatients(slim);
        toast('⚠️ Bộ nhớ gần đầy — đã bỏ ảnh phiếu, giữ lại thông tin BN');
        pushCloud(slim, opts?.cloudImmediate);
        return;
      }
      setPatients(nextP);
      pushCloud(nextP, opts?.cloudImmediate);
    },
    [toast, pushCloud],
  );

  useEffect(() => {
    setStorageOk(checkStorage());
    try {
      setShowTips(localStorage.getItem('hoichan_tips_v1') !== '1');
    } catch {
      setShowTips(true);
    }

    let cancelled = false;
    (async () => {
      const local = loadPatients();
      setGone(local.gone);

      if (!cloud) {
        setPatients(local.patients);
        setSyncLabel('Ngoại tuyến');
        return;
      }

      setSyncLabel('Đang tải…');
      const photos: Record<string, string> = {};
      local.patients.forEach((p) => {
        if (p.photo) photos[p.id] = p.photo;
      });

      try {
        const remote = await fetchSessionPatients(cloud.sessionId, photos);
        if (cancelled) return;
        if (remote.length) {
          patientsRef.current = remote;
          setPatients(remote);
          savePatients(remote, local.gone);
          setSyncLabel('Đã đồng bộ');
          toast(`Đã tải ${remote.length} bệnh nhân`);
        } else if (local.patients.length) {
          patientsRef.current = local.patients;
          setPatients(local.patients);
          await upsertPatients(
            local.patients,
            cloud.sessionId,
            cloud.userId,
          );
          if (cancelled) return;
          setSyncLabel('Đã đồng bộ');
          toast('Đã đồng bộ danh sách lên máy chủ');
        } else {
          setPatients([]);
          setSyncLabel('Đã đồng bộ');
        }
      } catch {
        if (cancelled) return;
        setPatients(local.patients);
        setSyncLabel('Chưa đồng bộ');
        toast('Không tải được máy chủ — đang dùng dữ liệu trên máy');
      }
    })();

    return () => {
      cancelled = true;
    };
    // chỉ boot lại khi đổi buổi / đăng nhập
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloud?.sessionId, cloud?.userId]);

  /* Warm-up OCR khi vào tab Thêm BN */
  useEffect(() => {
    if (ui.tab !== 'v-add') return;
    void warmOcr().catch(() => {
      /* lần chọn ảnh sẽ báo lỗi chi tiết */
    });
  }, [ui.tab]);

  /* Ctrl+V / Cmd+V dán ảnh từ Zalo trên máy tính */
  useEffect(() => {
    if (ui.tab !== 'v-add') return;
    const onPaste = (e: ClipboardEvent) => {
      const files = filesFromClipboard(e);
      if (!files.length) return;
      e.preventDefault();
      void readSlipsRef.current(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [ui.tab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (ui.openId) setUi((u) => ({ ...u, openId: null }));
        else if (walkOn) setWalkOn(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [ui.openId, walkOn]);

  useEffect(() => {
    document.body.style.overflow = ui.openId || walkOn ? 'hidden' : '';
  }, [ui.openId, walkOn]);

  const routeList = useCallback(() => {
    return patients
      .filter((p) => (!ui.hideDone || !isDone(p)) && (!ui.prioOnly || p.priority))
      .sort((a, b) => routeSort(a, b, ui.dirUp));
  }, [patients, ui.hideDone, ui.prioOnly, ui.dirUp]);

  const total = patients.length;
  const done = patients.filter(isDone).length;
  const pending = total - done;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const stops = new Set(routeList().map((p) => p.building + '|' + p.floor)).size;

  const openSheet = (id: string) => setUi((u) => ({ ...u, openId: id }));
  const closeSheet = () => setUi((u) => ({ ...u, openId: null }));

  const updatePatient = (id: string, patch: Partial<Patient>) => {
    const next = patientsRef.current.map((p) =>
      p.id === id ? { ...p, ...patch } : p,
    );
    persist(next);
  };

  const setStatus = (p: Patient, s: Patient['status']) => {
    const next = patientsRef.current.map((x) =>
      x.id === p.id
        ? {
            ...x,
            status: s,
            doneAt: s === 'done' ? new Date().toISOString() : null,
          }
        : x,
    );
    persist(next);
    if (s === 'done') toast('✅ ' + p.name + ' — đã hội chẩn');
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast('📋 Đã sao chép');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        toast('📋 Đã sao chép');
      } catch {
        toast('Không sao chép được');
      }
      ta.remove();
    }
  };

  const download = (name: string, text: string, type?: string) => {
    const b = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  };

  const addFromSlip = (raw: string, photo = '') => {
    const f = parseSlipText(raw);
    if (!f.name && !f.room_number && !f.diagnosis) {
      toast('⚠️ Không nhận ra thông tin phiếu — kiểm tra lại phần chữ');
      return null;
    }
    const miss = slipMissing(f);
    const p = norm({
      ...f,
      review: true,
      missing: miss,
      status: 'pending',
      photo,
    });
    persist([...patientsRef.current, p]);
    toast(
      miss.length
        ? `Đã đọc — còn thiếu ${miss.join(', ')}`
        : '✅ Đã đọc xong phiếu',
    );
    openSheet(p.id);
    return p;
  };

  const readSlips = async (files: File[]) => {
    if (!files.length) return;
    if (ocrBusyRef.current) {
      toast('Đang đọc phiếu — đợi xong rồi thêm tiếp');
      return;
    }
    ocrBusyRef.current = true;
    setOcrBusy(true);
    const items: OcrItem[] = files.map((f, idx) => ({
      name: f.name || `Ảnh ${idx + 1}`,
      status: 'pending',
      label: f.name || `Ảnh ${idx + 1}`,
    }));
    setOcrLog(items);
    toast(`Đang đọc ${files.length} phiếu…`);

    let ok = 0;
    let firstId: string | null = null;

    for (let i = 0; i < files.length; i++) {
      setOcrLog((prev) => {
        const n = [...prev];
        n[i] = {
          ...n[i],
          status: 'running',
          label: `Phiếu ${i + 1}/${files.length} — đang chuẩn bị…`,
        };
        return n;
      });
      try {
        const photo = await compress(files[i]);
        const text = await ocrImage(files[i], ({ pct, status }) => {
          setOcrLog((prev) => {
            const n = [...prev];
            if (n[i])
              n[i] = {
                ...n[i],
                label: `Phiếu ${i + 1}/${files.length} — ${status} ${pct ? pct + '%' : ''}`.trim(),
              };
            return n;
          });
        });
        const f = parseSlipText(text);
        if (!f.name && !f.room_number && !f.diagnosis) {
          throw new Error(
            'Không nhận ra thông tin phiếu — thử ảnh rõ hơn hoặc dán chữ',
          );
        }
        const miss = slipMissing(f);
        const p = norm({
          ...f,
          review: true,
          missing: miss,
          status: 'pending',
          photo,
        });
        persist([...patientsRef.current, p]);
        ok++;
        if (!firstId) firstId = p.id;
        setOcrLog((prev) => {
          const n = [...prev];
          n[i] = {
            ...n[i],
            status: miss.length ? 'warn' : 'ok',
            label: `${p.name} · ${p.room || 'chưa rõ buồng'}${
              miss.length ? ` — thiếu ${miss.join(', ')}` : ''
            }`,
          };
          return n;
        });
      } catch (err) {
        setOcrLog((prev) => {
          const n = [...prev];
          n[i] = {
            ...n[i],
            status: 'err',
            label:
              err instanceof Error
                ? err.message
                : 'Không đọc được ảnh — thử dán chữ hoặc chụp rõ hơn',
          };
          return n;
        });
      }
    }

    setOcrBusy(false);
    ocrBusyRef.current = false;
    if (ok) {
      toast(`✅ Đã đọc ${ok}/${files.length} phiếu — kiểm tra lại giúp tôi`);
      if (firstId) openSheet(firstId);
      setUi((u) => ({ ...u, tab: 'v-route' }));
    } else {
      toast('Không đọc được phiếu nào — xem gợi ý bên dưới');
    }
  };
  readSlipsRef.current = readSlips;

  const onPickFiles = (list: FileList | null) => {
    if (!list) return;
    void readSlips([...list].filter((f) => f.type.startsWith('image/')));
  };

  /* ----- route groups ----- */
  const list = routeList();
  const groups: {
    key: string;
    building: string;
    floor: number;
    items: Patient[];
  }[] = [];
  const seen = new Map<string, (typeof groups)[0]>();
  list.forEach((p) => {
    const k = p.building + '|' + p.floor;
    if (!seen.has(k)) {
      const g = {
        key: k,
        building: p.building,
        floor: p.floor,
        items: [] as Patient[],
      };
      seen.set(k, g);
      groups.push(g);
    }
    seen.get(k)!.items.push(p);
  });

  /* ----- flat list ----- */
  let flat = patients.filter((p) => {
    if (
      q &&
      !`${p.name} ${p.room} ${p.room_number} ${p.department} ${p.diagnosis} ${p.reason} ${p.bed} ${p.request_doctor}`
        .toLowerCase()
        .includes(q.toLowerCase())
    )
      return false;
    if (fBuilding !== 'ALL' && p.building !== fBuilding) return false;
    if (fFloor !== 'ALL' && String(p.floor) !== fFloor) return false;
    if (fStatus !== 'ALL' && p.status !== fStatus) return false;
    return true;
  });
  const cmp: Record<string, (a: Patient, b: Patient) => number> = {
    route: (a, b) => routeSort(a, b, ui.dirUp),
    pending: (a, b) =>
      Number(isDone(a)) - Number(isDone(b)) || routeSort(a, b, ui.dirUp),
    dept: (a, b) =>
      a.department.localeCompare(b.department, 'vi') ||
      routeSort(a, b, ui.dirUp),
    name: (a, b) => a.name.localeCompare(b.name, 'vi'),
    age: (a, b) => b.age - a.age,
  };
  flat = [...flat].sort(cmp[fSort] || cmp.route);
  const floors = [...new Set(patients.map((p) => p.floor))]
    .filter(Boolean)
    .sort((a, b) => a - b);
  const depts = [...new Set(patients.map((p) => p.department).filter(Boolean))];

  const openPatient = patients.find((p) => p.id === ui.openId) || null;

  const tab = (id: string, label: React.ReactNode, pip?: number) => (
    <button
      key={id}
      className={ui.tab === id ? 'on' : ''}
      type="button"
      onClick={() => {
        setUi((u) => ({ ...u, tab: id }));
        window.scrollTo(0, 0);
      }}
    >
      {label}
      {typeof pip === 'number' && (
        <span className={`pip ${pip === 0 ? 'hide' : ''}`}>{pip}</span>
      )}
    </button>
  );

  return (
    <div id="app">
      <div className="topbar">
        <div className="topbar-row">
          <button
            className="icon-btn"
            type="button"
            title="Chế độ đi buồng"
            onClick={() => {
              if (!routeList().length) {
                toast('Không còn bệnh nhân nào cần đi buồng 🎉');
                return;
              }
              setUi((u) => ({ ...u, walkIdx: 0 }));
              setWalkOn(true);
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 4a1 1 0 1 0 0-.001M9 20l3-6 2 3 3 3M6 12l3-4 3 1 2 3"/></svg>
          </button>
          <h1>
            HỘI CHẨN LÂM SÀNG
            <small>Trung tâm Tim mạch · Bệnh viện Đại học Y Hà Nội</small>
          </h1>
          <button
            className="icon-btn"
            type="button"
            title={cloud ? 'Đăng xuất' : 'Địa chỉ app'}
            onClick={() => {
              if (cloud) {
                if (confirm(`Đăng xuất khỏi ${cloud.email}?`)) {
                  void cloud.signOut();
                }
                return;
              }
              const addr = location.host;
              if (
                confirm(
                  `ĐỊA CHỈ CHO ĐỒNG NGHIỆP\n\n    ${addr}\n\n` +
                    'Cùng mạng Wi‑Fi → mở địa chỉ này trên điện thoại/máy khác.\n' +
                    'Mỗi máy có danh sách BN riêng.\n\nBấm OK để sao chép.',
                )
              )
                void copy(addr);
            }}
          >
            {cloud ? (
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>
            ) : (
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM19 19h2M14 21h3"/></svg>
            )}
          </button>
        </div>
        <div className="bar">
          <i id="pbar" style={{ width: pct + '%' }} />
        </div>
        <div className="bar-txt">
          <span>
            Đã hội chẩn {done}/{total} bệnh nhân
          </span>
          <span>
            {ocrBusy ? 'Đang đọc phiếu…' : syncLabel} · {pct}%
          </span>
        </div>
      </div>

      <main>
        {!storageOk && (
          <div
            className="review-banner"
            style={{ background: 'var(--red-l)', color: 'var(--red)' }}
          >
            ⚠️ <b>Trình duyệt này không cho lưu dữ liệu.</b> Kết quả sẽ mất khi
            đóng trang. Hãy tắt chế độ duyệt web riêng tư.
          </div>
        )}

        {/* LỘ TRÌNH */}
        <section className={`view ${ui.tab === 'v-route' ? 'on' : ''}`}>
          <div className="stats">
            <div className="stat t">
              <b>{total}</b>
              <span>Tổng BN</span>
            </div>
            <div className="stat p">
              <b>{pending}</b>
              <span>Chưa khám</span>
            </div>
            <div className="stat d">
              <b>{done}</b>
              <span>Đã xong</span>
            </div>
            <div className="stat s">
              <b>{stops}</b>
              <span>Điểm dừng</span>
            </div>
          </div>
          <div className="toolbar">
            <div className="chips" style={{ flex: 1 }}>
              <button
                type="button"
                className={`chip ${ui.hideDone ? 'on' : ''}`}
                onClick={() => setUi((u) => ({ ...u, hideDone: !u.hideDone }))}
              >
                Ẩn BN đã xong
              </button>
              <button
                type="button"
                className={`chip ${!ui.dirUp ? 'on' : ''}`}
                onClick={() => setUi((u) => ({ ...u, dirUp: !u.dirUp }))}
              >
                {ui.dirUp ? 'Đi từ tầng thấp ↑' : 'Đi từ tầng cao ↓'}
              </button>
              <button
                type="button"
                className={`chip ${ui.prioOnly ? 'on' : ''}`}
                onClick={() => setUi((u) => ({ ...u, prioOnly: !u.prioOnly }))}
              >
                Chỉ ca ưu tiên
              </button>
            </div>
          </div>
          <div>
            {!list.length ? (
              <div className="card empty">
                <b>
                  {patients.length
                    ? 'Đã hội chẩn xong tất cả!'
                    : 'Chưa có bệnh nhân'}
                </b>
                <span>
                  {patients.length
                    ? 'Bỏ chọn "Ẩn BN đã xong" để xem lại.'
                    : 'Vào tab "Thêm BN" để bắt đầu.'}
                </span>
              </div>
            ) : (
              groups.map((g, i) => {
                const left = g.items.filter((p) => !isDone(p)).length;
                const unk = !g.building;
                const rooms = [
                  ...new Set(g.items.map((p) => p.room_number)),
                ].join(', ');
                return (
                  <div className="card group" key={g.key}>
                    <div className={`group-head ${left ? '' : 'zero'}`}>
                      <div
                        className="step-no"
                        style={
                          unk ? { background: 'var(--muted)' } : undefined
                        }
                      >
                        {unk ? '?' : i + 1}
                      </div>
                      <div className="gt">
                        {unk ? (
                          <>
                            <b>Chưa rõ vị trí</b>
                            <span>
                              Cần bổ sung buồng/tầng cho {g.items.length} phiếu
                            </span>
                          </>
                        ) : (
                          <>
                            <b>
                              {g.building} · Tầng {g.floor}
                            </b>
                            <span>Buồng {rooms}</span>
                          </>
                        )}
                      </div>
                      <div className={`pillcount ${left ? '' : 'ok'}`}>
                        {left ? left + ' cần khám' : 'xong'}
                      </div>
                    </div>
                    {g.items.map((p) => (
                      <PatientRow
                        key={p.id}
                        p={p}
                        onOpen={openSheet}
                        onTick={(id) => {
                          const x = patientsRef.current.find((t) => t.id === id);
                          if (!x) return;
                          setStatus(x, isDone(x) ? 'pending' : 'done');
                        }}
                      />
                    ))}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* DANH SÁCH */}
        <section className={`view ${ui.tab === 'v-list' ? 'on' : ''}`}>
          <div className="toolbar">
            <div className="searchbox">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Tên BN, phòng, khoa, chẩn đoán…"
              />
            </div>
          </div>
          <div className="toolbar">
            <select
              value={fBuilding}
              onChange={(e) => setFBuilding(e.target.value)}
            >
              <option value="ALL">🏢 Tất cả tòa nhà</option>
              <option>Nhà cũ</option>
              <option>Nhà mới</option>
            </select>
            <select value={fFloor} onChange={(e) => setFFloor(e.target.value)}>
              <option value="ALL">📶 Tất cả tầng</option>
              {floors.map((f) => (
                <option key={f} value={f}>
                  Tầng {f}
                </option>
              ))}
            </select>
            <select
              value={fStatus}
              onChange={(e) => setFStatus(e.target.value)}
            >
              <option value="ALL">📌 Tất cả trạng thái</option>
              <option value="pending">⏳ Chưa khám</option>
              <option value="doing">🔄 Đang khám</option>
              <option value="done">✅ Đã xong</option>
              <option value="defer">⏸️ Tạm hoãn</option>
            </select>
            <select value={fSort} onChange={(e) => setFSort(e.target.value)}>
              <option value="route">⚡ Theo lộ trình</option>
              <option value="pending">⏳ Chưa khám trước</option>
              <option value="dept">🩺 Theo khoa</option>
              <option value="name">🔤 Theo tên</option>
              <option value="age">👴 Tuổi giảm dần</option>
            </select>
          </div>
          <div className="card">
            {flat.length ? (
              flat.map((p) => (
                <PatientRow
                  key={p.id}
                  p={p}
                  onOpen={openSheet}
                  onTick={(id) => {
                    const x = patientsRef.current.find((t) => t.id === id);
                    if (!x) return;
                    setStatus(x, isDone(x) ? 'pending' : 'done');
                  }}
                />
              ))
            ) : (
              <div className="empty">
                <b>Không tìm thấy bệnh nhân</b>
                <span>Thử đổi từ khóa hoặc bộ lọc.</span>
              </div>
            )}
          </div>
        </section>

        {/* THÊM BN */}
        <section className={`view ${ui.tab === 'v-add' ? 'on' : ''}`}>
          {showTips && (
            <div className="howto card">
              <b>Cách dùng nhanh buổi hội chẩn (~20 phiếu Zalo)</b>
              <ol>
                <li>
                  Từ Zalo: lưu / chụp màn hình các phiếu mời → chọn ảnh bên dưới
                  (có thể chọn nhiều ảnh một lúc).
                </li>
                <li>
                  App xếp lộ trình theo nhà · tầng · buồng — khỏi mở lại Zalo
                  từng khoa.
                </li>
                <li>
                  Tại giường: mở BN → gõ / bấm gợi ý 5 mục kết quả. Có bệnh án
                  điện tử thì dán vào ô tóm tắt AI trong form.
                </li>
                <li>Cuối buổi: tab Báo cáo → Sao chép / Xuất JSON.</li>
              </ol>
              <button
                type="button"
                className="btn wide"
                onClick={() => {
                  setShowTips(false);
                  try {
                    localStorage.setItem('hoichan_tips_v1', '1');
                  } catch {
                    /* ignore */
                  }
                }}
              >
                Đã hiểu — ẩn hướng dẫn
              </button>
            </div>
          )}

          <div
            className={`card dropzone ${ocrBusy ? 'busy' : ''} ${dropOver ? 'over' : ''}`}
            onDragEnter={(e) => {
              e.preventDefault();
              setDropOver(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDropOver(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setDropOver(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDropOver(false);
              void readSlips(
                [...e.dataTransfer.files].filter((f) =>
                  f.type.startsWith('image/'),
                ),
              );
            }}
          >
            <div style={{ fontSize: '2.4rem', lineHeight: 1 }}>📷</div>
            <b>Thêm phiếu từ ảnh Zalo</b>
            <span>
              Chọn nhiều ảnh một lúc (~20 phiếu). Máy đọc chữ ngay trên thiết bị
              — không gửi ảnh lên mạng. Máy tính: có thể <b>Ctrl+V / ⌘V</b> dán
              ảnh vừa copy từ Zalo.
            </span>
            <div className="add-actions">
              <label className={`btn primary lg ${ocrBusy ? 'disabled' : ''}`} htmlFor="a-shots">
                📁 Chọn ảnh / thư viện
              </label>
              <label className={`btn lg ${ocrBusy ? 'disabled' : ''}`} htmlFor="a-camera">
                📸 Chụp phiếu
              </label>
            </div>
            <input
              type="file"
              id="a-shots"
              accept="image/*"
              multiple
              disabled={ocrBusy}
              style={{ display: 'none' }}
              onChange={(e) => {
                onPickFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              type="file"
              id="a-camera"
              accept="image/*"
              capture="environment"
              disabled={ocrBusy}
              style={{ display: 'none' }}
              onChange={(e) => {
                onPickFiles(e.target.files);
                e.target.value = '';
              }}
            />
            {ocrBusy && (
              <div className="hint" style={{ marginTop: 10, fontWeight: 700 }}>
                Đang đọc — giữ app mở, đừng tắt màn hình…
              </div>
            )}
          </div>

          {ocrLog.length > 0 && (
            <div className="card" style={{ marginBottom: 12 }}>
              {ocrLog.map((item, i) => (
                <div className="ocr-item" key={i}>
                  <span className="st">
                    {item.status === 'pending' && '⏳'}
                    {item.status === 'running' && '🔍'}
                    {item.status === 'ok' && '✅'}
                    {item.status === 'warn' && '⚠️'}
                    {item.status === 'err' && '❌'}
                  </span>
                  <span>{item.label}</span>
                </div>
              ))}
            </div>
          )}

          <div className="card" style={{ padding: 14, marginBottom: 12 }}>
            <div className="label">📝 Dự phòng — dán chữ từ ảnh phiếu</div>
            <div className="hint" style={{ marginBottom: 8 }}>
              Khi ảnh mờ / OCR kém: iPhone giữ tay vào chữ → Sao chép; Android /
              Windows dùng Google Lens → dán vào đây.
            </div>
            <textarea
              className="inp"
              style={{ minHeight: 110 }}
              placeholder="Dán toàn bộ chữ trên phiếu vào đây…"
              value={slipIn}
              onChange={(e) => setSlipIn(e.target.value)}
            />
            <button
              className="btn primary wide lg"
              style={{ marginTop: 9 }}
              type="button"
              onClick={() => {
                if (!slipIn.trim()) {
                  toast('Chưa có chữ nào để đọc');
                  return;
                }
                addFromSlip(slipIn);
                setSlipIn('');
              }}
            >
              Đọc phiếu &amp; thêm bệnh nhân
            </button>
          </div>

          <details className="card" style={{ padding: 14 }}>
            <summary
              style={{ fontWeight: 700, fontSize: '.9rem', cursor: 'pointer' }}
            >
              ✏️ Hoặc nhập tay
            </summary>
            <div style={{ marginTop: 12 }}>
              <div className="field">
                <input
                  className="inp"
                  placeholder="Họ tên bệnh nhân *"
                  value={manual.name}
                  onChange={(e) =>
                    setManual((m) => ({ ...m, name: e.target.value }))
                  }
                />
              </div>
              <div className="row2">
                <div className="field">
                  <input
                    className="inp"
                    placeholder="Buồng (VD: 330 / 5026) *"
                    inputMode="numeric"
                    value={manual.room}
                    onChange={(e) => {
                      const room = e.target.value;
                      setManual((m) => ({ ...m, room }));
                      const g = parseRoom(room);
                      setAddHint(
                        g.num
                          ? `→ ${g.building} · Tầng ${g.floor}`
                          : 'Buồng 3 số → Nhà cũ · 4 số → Nhà mới.',
                      );
                    }}
                  />
                </div>
                <div className="field">
                  <input
                    className="inp"
                    placeholder="Giường (VD: H001)"
                    value={manual.bed}
                    onChange={(e) =>
                      setManual((m) => ({ ...m, bed: e.target.value }))
                    }
                  />
                </div>
              </div>
              <div className="hint">{addHint}</div>
              <div className="row2" style={{ marginTop: 11 }}>
                <div className="field">
                  <input
                    className="inp"
                    placeholder="Tuổi"
                    inputMode="numeric"
                    value={manual.age}
                    onChange={(e) =>
                      setManual((m) => ({ ...m, age: e.target.value }))
                    }
                  />
                </div>
                <div className="field">
                  <select
                    value={manual.gender}
                    onChange={(e) =>
                      setManual((m) => ({ ...m, gender: e.target.value }))
                    }
                  >
                    <option value="">Giới tính</option>
                    <option>Nam</option>
                    <option>Nữ</option>
                  </select>
                </div>
              </div>
              <div className="field">
                <input
                  className="inp"
                  placeholder="Khoa yêu cầu"
                  list="dl-dept"
                  value={manual.dept}
                  onChange={(e) =>
                    setManual((m) => ({ ...m, dept: e.target.value }))
                  }
                />
                <datalist id="dl-dept">
                  {depts.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
              <div className="field">
                <textarea
                  className="inp"
                  placeholder="Chẩn đoán"
                  value={manual.diag}
                  onChange={(e) =>
                    setManual((m) => ({ ...m, diag: e.target.value }))
                  }
                />
              </div>
              <div className="field">
                <textarea
                  className="inp"
                  placeholder="Lý do mời hội chẩn"
                  value={manual.reason}
                  onChange={(e) =>
                    setManual((m) => ({ ...m, reason: e.target.value }))
                  }
                />
              </div>
              <div className="field">
                <input
                  className="inp"
                  placeholder="Bác sĩ mời hội chẩn"
                  value={manual.doctor}
                  onChange={(e) =>
                    setManual((m) => ({ ...m, doctor: e.target.value }))
                  }
                />
              </div>
              <div className="field">
                <label className="btn wide ghost" htmlFor="a-photo">
                  📷 Đính kèm ảnh phiếu khám
                </label>
                <input
                  type="file"
                  id="a-photo"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setAddPhotoName('⏳ Đang xử lý ảnh…');
                    try {
                      setAddPhoto(await compress(f));
                      setAddPhotoName('✅ Đã đính kèm ảnh phiếu');
                    } catch {
                      setAddPhotoName('⚠️ Không đọc được ảnh');
                    }
                  }}
                />
                <div className="hint">{addPhotoName}</div>
              </div>
              <label
                className={`chip ${addPrio ? 'on' : ''}`}
                style={{ display: 'inline-flex', marginBottom: 11 }}
                onClick={() => setAddPrio((v) => !v)}
              >
                ⚠️ Đánh dấu ca ưu tiên
              </label>
              <button
                className="btn primary wide lg"
                type="button"
                onClick={() => {
                  const name = manual.name.trim();
                  const room = manual.room.trim();
                  if (!name) {
                    toast('Nhập họ tên bệnh nhân');
                    return;
                  }
                  if (!room) {
                    toast('Nhập số buồng');
                    return;
                  }
                  const g = parseRoom(room);
                  const p = norm({
                    name,
                    room: /^\d+$/.test(room) ? 'Buồng ' + room : room,
                    room_number: g.num,
                    building: g.building,
                    floor: g.floor,
                    bed: manual.bed.trim(),
                    age: Number(manual.age) || 0,
                    gender: manual.gender,
                    department: manual.dept.trim(),
                    diagnosis: manual.diag.trim(),
                    reason: manual.reason.trim(),
                    request_doctor: manual.doctor.trim(),
                    priority: addPrio,
                    photo: addPhoto,
                  });
                  persist([...patientsRef.current, p]);
                  setManual({
                    name: '',
                    room: '',
                    bed: '',
                    age: '',
                    gender: '',
                    dept: '',
                    diag: '',
                    reason: '',
                    doctor: '',
                  });
                  setAddPhoto('');
                  setAddPhotoName('');
                  setAddPrio(false);
                  setAddHint(
                    'Buồng 3 số → Nhà cũ · 4 số → Nhà mới. Tầng lấy theo chữ số đầu.',
                  );
                  toast('✅ Đã thêm ' + name);
                }}
              >
                Thêm vào danh sách hội chẩn
              </button>
            </div>
          </details>
        </section>

        {/* BÁO CÁO */}
        <section className={`view ${ui.tab === 'v-report' ? 'on' : ''}`}>
          <div className="card" style={{ padding: 14, marginBottom: 12 }}>
            <div className="label">Báo cáo buổi hội chẩn</div>
            <div className="chips" style={{ marginBottom: 10 }}>
              <button
                type="button"
                className={`chip ${!ui.reportAll ? 'on' : ''}`}
                onClick={() => setUi((u) => ({ ...u, reportAll: false }))}
              >
                Chỉ BN đã hội chẩn
              </button>
              <button
                type="button"
                className={`chip ${ui.reportAll ? 'on' : ''}`}
                onClick={() => setUi((u) => ({ ...u, reportAll: true }))}
              >
                Tất cả BN
              </button>
            </div>
            <textarea
              className="inp"
              id="report-out"
              readOnly
              value={reportText(patients, ui.reportAll)}
            />
            <div className="row2" style={{ marginTop: 10 }}>
              <button
                className="btn blue"
                type="button"
                onClick={() => void copy(reportText(patients, ui.reportAll))}
              >
                📋 Sao chép
              </button>
              <button
                className="btn"
                type="button"
                onClick={() =>
                  download(
                    `hoi-chan-${new Date().toISOString().slice(0, 10)}.txt`,
                    reportText(patients, ui.reportAll),
                  )
                }
              >
                ⬇️ Tải .txt
              </button>
            </div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div className="label">Dữ liệu</div>
            <div className="row2" style={{ marginBottom: 9 }}>
              <button
                className="btn"
                type="button"
                onClick={() =>
                  download(
                    `hoi-chan-${new Date().toISOString().slice(0, 10)}.json`,
                    JSON.stringify(patients, null, 2),
                    'application/json',
                  )
                }
              >
                💾 Xuất JSON
              </button>
              <label className="btn" htmlFor="d-import" style={{ margin: 0 }}>
                📂 Nhập JSON
              </label>
              <input
                type="file"
                id="d-import"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const fr = new FileReader();
                  fr.onload = () => {
                    try {
                      const d = JSON.parse(String(fr.result));
                      const arr = Array.isArray(d) ? d : d.patients;
                      if (!Array.isArray(arr)) throw 0;
                      let add = 0;
                      const next = [...patientsRef.current];
                      arr.forEach((x: Patient) => {
                        if (!next.some((p) => p.id === x.id)) {
                          next.push(norm(x));
                          add++;
                        }
                      });
                      persist(next);
                      toast(`✅ Nhập ${add} bệnh nhân`);
                    } catch {
                      toast('⚠️ File JSON không hợp lệ');
                    }
                  };
                  fr.readAsText(f);
                  e.target.value = '';
                }}
              />
            </div>
            <button
              className="btn wide"
              type="button"
              style={{ color: 'var(--amber)', borderColor: 'var(--amber)' }}
              onClick={() => {
                if (
                  !confirm(
                    'Bắt đầu buổi hội chẩn mới?\nMọi kết quả sẽ bị xóa, danh sách BN được giữ lại.\nNên Xuất JSON trước.',
                  )
                )
                  return;
                const next = patientsRef.current.map((p) =>
                  Object.assign({}, p, {
                    status: 'pending' as const,
                    doneAt: null,
                    bp: '',
                    hr: '',
                    spo2: '',
                    clinical: '',
                    paraclinical: '',
                    emr: '',
                    conclusion: '',
                    plan: '',
                    note: '',
                    priority: false,
                  }),
                );
                persist(next, undefined, { cloudImmediate: true });
                if (cloud) {
                  void resetSessionResults(
                    next,
                    cloud.sessionId,
                    cloud.userId,
                  ).catch(() => toast('Không cập nhật được máy chủ'));
                }
                toast('🌅 Đã sẵn sàng cho buổi mới');
              }}
            >
              🌅 Bắt đầu buổi hội chẩn mới (xóa kết quả, giữ BN)
            </button>
            <div style={{ height: 9 }} />
            <button
              className="btn wide"
              type="button"
              style={{ color: 'var(--red)', borderColor: 'var(--red)' }}
              onClick={() => {
                if (
                  !confirm(
                    'Xóa toàn bộ dữ liệu buổi hôm nay trên mọi thiết bị đã đăng nhập? Không thể hoàn tác.',
                  )
                )
                  return;
                const sid = cloud?.sessionId;
                localStorage.removeItem(KEY);
                persist([], [], { cloudImmediate: true });
                if (sid) {
                  void deleteAllSessionPatients(sid).catch(() =>
                    toast('Không xóa được trên máy chủ'),
                  );
                }
                toast('Đã xóa toàn bộ');
              }}
            >
              🗑️ Xóa toàn bộ dữ liệu
            </button>
            <div className="hint" style={{ marginTop: 10 }}>
              Dữ liệu lưu ngay trên máy/điện thoại này (offline). Nên bấm{' '}
              <b>Xuất JSON</b> cuối ngày để lưu trữ.
            </div>
          </div>
        </section>
      </main>

      <nav className="tabbar">
        {tab(
          'v-route',
          <>
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 19V9l4-3 4 3 4-3 4 3v10"/><path d="M9 19v-5h6v5"/></svg>
            Lộ trình
          </>,
          pending,
        )}
        {tab(
          'v-list',
          <>
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>
            Danh sách
          </>,
        )}
        {tab(
          'v-add',
          <>
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
            Thêm BN
          </>,
        )}
        {tab(
          'v-report',
          <>
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>
            Báo cáo
          </>,
        )}
      </nav>

      {walkOn && (
        <WalkMode
          patients={patients}
          list={routeList()}
          walkIdx={ui.walkIdx}
          hideDone={ui.hideDone}
          onClose={() => setWalkOn(false)}
          onIdx={(idx) => setUi((u) => ({ ...u, walkIdx: idx }))}
          onOpen={openSheet}
          onDone={(p) => {
            setStatus(p, 'done');
            if (!ui.hideDone) setUi((u) => ({ ...u, walkIdx: u.walkIdx + 1 }));
          }}
        />
      )}

      {openPatient && (
        <PatientSheet
          patient={openPatient}
          onClose={closeSheet}
          onChange={(patch) => updatePatient(openPatient.id, patch)}
          onStatus={(s) => setStatus(openPatient, s)}
          onDelete={() => {
            if (
              !confirm(
                `Xóa bệnh nhân "${openPatient.name}" khỏi danh sách?`,
              )
            )
              return;
            const id = openPatient.id;
            const next = patientsRef.current.filter((x) => x.id !== id);
            const nextGone = goneRef.current.includes(id)
              ? goneRef.current
              : [...goneRef.current, id];
            persist(next, nextGone, { cloudImmediate: true });
            if (cloud) {
              void deletePatientRemote(id).catch(() =>
                toast('Không xóa được trên máy chủ'),
              );
            }
            closeSheet();
            toast('Đã xóa');
          }}
          onCopySlip={() => void copy(slipSummaryText(openPatient))}
          onCopyResult={() => void copy(patientText(openPatient))}
          onConfirmReview={() => {
            updatePatient(openPatient.id, { review: false, missing: [] });
            toast('✓ Đã xác nhận thông tin');
          }}
          onEmr={(src) => {
            const s = splitClinical(summarizeEMR(src, openPatient));
            updatePatient(openPatient.id, {
              emr: src,
              clinical: s.lamSang,
              paraclinical: s.canLamSang,
            });
            toast('✨ Đã tóm tắt — xin kiểm tra lại mục 2 và 3');
          }}
          toast={toast}
        />
      )}

      <div className={`toast ${toastOn ? 'on' : ''}`}>{toastMsg}</div>
    </div>
  );
}
