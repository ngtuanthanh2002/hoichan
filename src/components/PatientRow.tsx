'use client';

import type { Patient } from '@/lib/types';
import { isDone, unknownLoc } from '@/lib/patient';

type Props = {
  p: Patient;
  onOpen: (id: string) => void;
  onTick: (id: string) => void;
};

export default function PatientRow({ p, onOpen, onTick }: Props) {
  return (
    <div
      className={`prow ${isDone(p) ? 'done' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => onOpen(p.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpen(p.id);
      }}
    >
      <div className={`dot ${p.status}`} />
      <div className="pinfo">
        <div className="pname">
          {p.priority ? <span className="star">⚠️</span> : null}
          {p.name}
          <span
            style={{
              fontWeight: 500,
              color: 'var(--muted)',
              fontSize: '.8rem',
            }}
          >
            {p.age ? p.age + 'T' : ''} {p.gender}
          </span>
          {p.review ? (
            <span className="badge-review">CẦN KIỂM TRA</span>
          ) : null}
        </div>
        <div className="pmeta">
          {[
            unknownLoc(p) ? (
              <span
                key="unk"
                style={{ color: 'var(--amber)', fontWeight: 700 }}
              >
                ⚠️ Chưa rõ buồng — bấm để bổ sung
              </span>
            ) : (
              `🚪 ${p.room || 'Buồng ' + p.room_number} · Giường ${p.bed || '—'}`
            ),
            p.department,
          ]
            .filter(Boolean)
            .map((x, i) => (
              <span key={i}>
                {i > 0 ? ' · ' : ''}
                {x}
              </span>
            ))}
        </div>
        <div className="pdiag">{p.diagnosis}</div>
        {p.handwriting ? (
          <div
            className="pdiag"
            style={{ color: 'var(--amber)', fontWeight: 600 }}
          >
            ✍️ {p.handwriting}
          </div>
        ) : null}
      </div>
      <button
        type="button"
        className={`tick ${isDone(p) ? 'on' : ''}`}
        aria-label="Đánh dấu xong"
        onClick={(e) => {
          e.stopPropagation();
          onTick(p.id);
        }}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </button>
    </div>
  );
}
