'use client';

import { useEffect } from 'react';
import type { Patient } from '@/lib/types';
import { isDone } from '@/lib/patient';

type Props = {
  patients: Patient[];
  list: Patient[];
  walkIdx: number;
  hideDone: boolean;
  onClose: () => void;
  onIdx: (idx: number) => void;
  onOpen: (id: string) => void;
  onDone: (p: Patient) => void;
};

export default function WalkMode({
  patients,
  list,
  walkIdx,
  onClose,
  onIdx,
  onOpen,
  onDone,
}: Props) {
  useEffect(() => {
    if (!list.length) onClose();
  }, [list.length, onClose]);

  if (!list.length) return null;

  const idx = Math.max(0, Math.min(walkIdx, list.length - 1));
  const p = list[idx];
  const nxt = list[idx + 1];
  const pct = patients.length
    ? Math.round((patients.filter(isDone).length / patients.length) * 100)
    : 0;

  return (
    <div id="walk" className="on">
      <div className="walk-top">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button className="icon-btn" type="button" onClick={onClose}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{ fontSize: '.72rem', opacity: 0.9, fontWeight: 600 }}
            >
              Điểm {idx + 1}/{list.length} · {p.building} · Tầng {p.floor}
            </div>
            <div className="big-room">
              {p.room || 'Buồng ' + p.room_number} — G.{p.bed || '—'}
            </div>
          </div>
        </div>
        <div className="bar" style={{ marginTop: 9 }}>
          <i style={{ width: pct + '%' }} />
        </div>
      </div>
      <div className="walk-body">
        <div className="card" style={{ padding: 15, marginBottom: 11 }}>
          <div style={{ fontSize: '1.32rem', fontWeight: 800 }}>
            {p.priority ? '⚠️ ' : ''}
            {p.name}
          </div>
          <div
            style={{ color: 'var(--muted)', fontSize: '.88rem', marginTop: 2 }}
          >
            {p.age ? p.age + ' tuổi · ' : ''}
            {p.gender} · {p.department}
          </div>
          <div className="kv" style={{ marginTop: 10 }}>
            <b>Chẩn đoán</b>
            <span>{p.diagnosis || '—'}</span>
          </div>
          <div className="kv">
            <b>BS mời</b>
            <span>{p.request_doctor || '—'}</span>
          </div>
        </div>
        <button
          className="btn wide primary lg"
          type="button"
          onClick={() => onOpen(p.id)}
        >
          📝 Nhập kết quả hội chẩn
        </button>
        <div style={{ height: 11 }} />
        {nxt ? (
          <div className="card" style={{ padding: 12 }}>
            <div className="label">Tiếp theo</div>
            <div style={{ fontWeight: 700 }}>{nxt.name}</div>
            <div style={{ color: 'var(--muted)', fontSize: '.83rem' }}>
              {nxt.room || nxt.room_number} · {nxt.building} tầng {nxt.floor}
              {nxt.floor !== p.floor ? ' · 🚶 đổi tầng' : ''}
            </div>
          </div>
        ) : (
          <div
            className="card"
            style={{
              padding: 12,
              textAlign: 'center',
              color: 'var(--green)',
              fontWeight: 700,
            }}
          >
            🏁 Bệnh nhân cuối cùng
          </div>
        )}
      </div>
      <div className="walk-foot">
        <button
          className="btn"
          type="button"
          onClick={() => onIdx(idx - 1)}
        >
          ‹
        </button>
        <button
          className="btn green lg"
          type="button"
          onClick={() => onDone(p)}
        >
          ✓ Xong — BN kế tiếp
        </button>
        <button
          className="btn"
          type="button"
          onClick={() => onIdx(idx + 1)}
        >
          ›
        </button>
      </div>
    </div>
  );
}
