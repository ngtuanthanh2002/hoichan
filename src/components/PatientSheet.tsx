'use client';

import { useEffect, useRef, useState } from 'react';
import type { Patient } from '@/lib/types';
import {
  isDone,
  slipSummary,
  suggest,
  SUG_LYDO,
} from '@/lib/patient';
import { parseRoom } from '@/lib/parseRoom';

type Props = {
  patient: Patient;
  onClose: () => void;
  onChange: (patch: Partial<Patient>) => void;
  onStatus: (s: Patient['status']) => void;
  onDelete: () => void;
  onCopySlip: () => void;
  onCopyResult: () => void;
  onConfirmReview: () => void;
  onEmr: (src: string) => void;
  toast: (msg: string) => void;
};

function SugBox({
  field,
  arr,
  onIns,
}: {
  field: string;
  arr: string[];
  onIns: (field: string, text: string) => void;
}) {
  const top = arr.slice(0, 2);
  const rest = arr.slice(2);
  return (
    <>
      <div className="chips" style={{ marginTop: 8 }}>
        {top.map((t) => (
          <button
            key={t}
            type="button"
            className="chip sug"
            onClick={() => onIns(field, t)}
          >
            {t}
          </button>
        ))}
      </div>
      {rest.length > 0 && (
        <details className="sug-more">
          <summary>💡 Thêm {rest.length} gợi ý</summary>
          <div className="chips" style={{ marginTop: 7 }}>
            {rest.map((t) => (
              <button
                key={t}
                type="button"
                className="chip sug"
                onClick={() => onIns(field, t)}
              >
                {t}
              </button>
            ))}
          </div>
        </details>
      )}
    </>
  );
}

function AutoTextarea({
  value,
  field,
  placeholder,
  onChange,
  onMic,
}: {
  value: string;
  field: string;
  placeholder: string;
  onChange: (v: string) => void;
  onMic: (field: string, btn: HTMLButtonElement) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const ta = ref.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.max(70, ta.scrollHeight + 2) + 'px';
  }, [value]);

  return (
    <div className="ta-wrap">
      <textarea
        ref={ref}
        className="inp"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        className="mic"
        title="Đọc để nhập"
        onClick={(e) => onMic(field, e.currentTarget)}
      >
        🎤
      </button>
    </div>
  );
}

export default function PatientSheet({
  patient: p,
  onClose,
  onChange,
  onStatus,
  onDelete,
  onCopySlip,
  onCopyResult,
  onConfirmReview,
  onEmr,
  toast,
}: Props) {
  const [showImg, setShowImg] = useState(false);
  const [emr, setEmr] = useState(p.emr);
  const recRef = useRef<SpeechRecognition | null>(null);

  useEffect(() => {
    setEmr(p.emr);
    setShowImg(false);
  }, [p.id, p.emr]);

  const old = p.building === 'Nhà cũ';
  const sug = suggest(p);

  const setField = (f: keyof Patient, raw: string) => {
    let v: string | number = raw;
    if (f === 'age') v = Number(raw) || 0;
    const patch: Partial<Patient> = { [f]: v } as Partial<Patient>;
    if (f === 'room') {
      const g = parseRoom(raw);
      patch.room_number = g.num;
      patch.building = g.building;
      patch.floor = g.floor;
    }
    onChange(patch);
  };

  const insert = (field: string, text: string) => {
    const cur = String(p[field as keyof Patient] ?? '');
    const next = cur.trim()
      ? cur.trim().replace(/\.?$/, '. ') + text
      : text;
    setField(field as keyof Patient, next);
  };

  const voice = (field: string, btn: HTMLButtonElement) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      toast('Thiết bị chưa hỗ trợ nhập giọng nói');
      return;
    }
    if (recRef.current) {
      recRef.current.stop();
      return;
    }
    const rec = new SR();
    rec.lang = 'vi-VN';
    rec.interimResults = false;
    rec.continuous = false;
    recRef.current = rec;
    btn.classList.add('rec');
    rec.onresult = (e) => {
      const txt = Array.from(e.results)
        .map((r) => r[0].transcript)
        .join(' ')
        .trim();
      const cur = String(p[field as keyof Patient] ?? '');
      setField(
        field as keyof Patient,
        (cur ? cur.replace(/\s*$/, '') + ' ' : '') + txt,
      );
    };
    rec.onerror = () => toast('Không nghe được, thử lại');
    rec.onend = () => {
      btn.classList.remove('rec');
      recRef.current = null;
    };
    rec.start();
    toast('🎤 Đang nghe…');
  };

  return (
    <>
      <div className="backdrop on" onClick={onClose} />
      <div className="sheet on" id="sheet">
        <div className="sheet-head">
          <div className="grab" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: '1.02rem' }}>{p.name}</div>
            <div style={{ fontSize: '.76rem', color: 'var(--muted)' }}>
              {[
                p.age && p.age + ' tuổi',
                p.gender,
                p.room ||
                  (p.room_number && 'Buồng ' + p.room_number) ||
                  'chưa rõ buồng',
                p.bed && 'Giường ' + p.bed,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>
          <button
            className="icon-btn"
            type="button"
            onClick={onClose}
            style={{ background: 'var(--bg)', color: 'var(--muted)' }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </div>
        <div className="sheet-body">
          {p.review && (
            <div className="review-banner">
              📄 Thông tin do máy đọc từ ảnh phiếu
              {p.missing?.length ? (
                <>
                  {' '}
                  — <b>chưa đọc được: {p.missing.join(', ')}</b>
                </>
              ) : null}
              . Xin đối chiếu với ảnh rồi bấm xác nhận.
              <button
                className="btn wide green"
                style={{ marginTop: 9 }}
                type="button"
                onClick={onConfirmReview}
              >
                ✓ Thông tin đã đúng
              </button>
            </div>
          )}

          <div className="block">
            <div className="badges">
              {p.building && (
                <span className={`badge ${old ? 'b-old' : 'b-new'}`}>
                  {old ? '🏢' : '🏥'} {p.building}
                </span>
              )}
              {!!p.floor && (
                <span className="badge b-floor">Tầng {p.floor}</span>
              )}
              {p.room || p.bed ? (
                <span className="badge b-room">
                  🚪 {p.room || p.room_number || '?'}
                  {p.bed ? ' · G.' + p.bed : ''}
                </span>
              ) : (
                <span
                  className="badge b-room"
                  style={{
                    background: 'var(--amber-l)',
                    color: 'var(--amber)',
                  }}
                >
                  ⚠️ Chưa rõ buồng
                </span>
              )}
              {p.department && (
                <span className="badge b-dept">{p.department}</span>
              )}
            </div>
            <div style={{ marginTop: 9 }}>
              {slipSummary(p).length ? (
                slipSummary(p).map(([k, v]) => (
                  <div className="kv" key={k}>
                    <b>{k}</b>
                    <span>{v}</span>
                  </div>
                ))
              ) : (
                <div className="kv">
                  <span style={{ color: 'var(--muted)' }}>
                    Chưa có thông tin phiếu
                  </span>
                </div>
              )}
            </div>
            {p.doneAt && (
              <div className="kv">
                <b>Hoàn thành</b>
                <span>{new Date(p.doneAt).toLocaleString('vi-VN')}</span>
              </div>
            )}
            <button
              className="btn wide ghost"
              style={{ marginTop: 9 }}
              type="button"
              onClick={onCopySlip}
            >
              📋 Sao chép tóm tắt phiếu
            </button>
            {(p.filename || p.photo) && (
              <>
                <button
                  className="btn wide ghost"
                  style={{ marginTop: 9 }}
                  type="button"
                  onClick={() => setShowImg((v) => !v)}
                >
                  🖼️ {p.review ? 'Đối chiếu ảnh phiếu' : 'Xem phiếu khám'}
                </button>
                {showImg && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    className="receipt"
                    style={{ marginTop: 9 }}
                    src={p.photo || p.filename}
                    alt="Phiếu khám"
                  />
                )}
              </>
            )}
          </div>

          <div className="block">
            <div className="label">Trạng thái</div>
            <div className="statuses">
              {(
                [
                  ['pending', '⏳ Chưa'],
                  ['doing', '🔄 Đang'],
                  ['done', '✅ Xong'],
                  ['defer', '⏸️ Hoãn'],
                ] as const
              ).map(([s, t]) => (
                <button
                  key={s}
                  type="button"
                  data-s={s}
                  className={p.status === s ? 'on' : ''}
                  onClick={() => onStatus(s)}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="block">
            <div className="label">Sinh hiệu tại giường</div>
            <div className="vitals">
              <div>
                <label>HA (mmHg)</label>
                <input
                  value={p.bp}
                  placeholder="130/80"
                  inputMode="numeric"
                  onChange={(e) => setField('bp', e.target.value)}
                />
              </div>
              <div>
                <label>Mạch (l/ph)</label>
                <input
                  value={p.hr}
                  placeholder="78"
                  inputMode="numeric"
                  onChange={(e) => setField('hr', e.target.value)}
                />
              </div>
              <div>
                <label>SpO₂ (%)</label>
                <input
                  value={p.spo2}
                  placeholder="97"
                  inputMode="numeric"
                  onChange={(e) => setField('spo2', e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="block">
            <div className="label">1. Lý do hội chẩn</div>
            <AutoTextarea
              value={p.reason}
              field="reason"
              placeholder="Lý do khoa bạn mời hội chẩn…"
              onChange={(v) => setField('reason', v)}
              onMic={voice}
            />
            <SugBox field="reason" arr={SUG_LYDO} onIns={insert} />
          </div>

          <div className="block emr-block">
            <div className="label">2. Lâm sàng</div>
            <AutoTextarea
              value={p.clinical}
              field="clinical"
              placeholder="BN …, vào viện vì …"
              onChange={(v) => setField('clinical', v)}
              onMic={voice}
            />
            <div className="emr-box">
              <div className="label" style={{ marginBottom: 6 }}>
                Dán bệnh án điện tử / bản tóm tắt AI của bệnh viện
              </div>
              <div className="hint" style={{ marginBottom: 8 }}>
                Copy từ phần mềm bệnh án (hoặc bản AI tóm tắt) → dán vào đây →
                bấm tóm tắt. App tách ra mục Lâm sàng và Cận lâm sàng để bạn
                chỉnh lại nhanh.
              </div>
              <textarea
                className="inp"
                style={{ minHeight: 100 }}
                placeholder="Dán đoạn bệnh án điện tử hoặc tóm tắt AI vào đây…"
                value={emr}
                onChange={(e) => {
                  setEmr(e.target.value);
                  setField('emr', e.target.value);
                }}
              />
              <button
                className="btn wide blue"
                style={{ marginTop: 7 }}
                type="button"
                onClick={() => {
                  if (!emr.trim()) {
                    toast('Chưa có nội dung bệnh án để tóm tắt');
                    return;
                  }
                  onEmr(emr);
                }}
              >
                ✨ Tóm tắt vào mục 2 và 3
              </button>
            </div>
          </div>

          <div className="block">
            <div className="label">3. Cận lâm sàng</div>
            <AutoTextarea
              value={p.paraclinical}
              field="paraclinical"
              placeholder="Điện tim: … Siêu âm tim: … Men tim: … ProBNP: …"
              onChange={(v) => setField('paraclinical', v)}
              onMic={voice}
            />
          </div>

          <div className="block">
            <div className="label">4. Kết luận hội chẩn</div>
            <AutoTextarea
              value={p.conclusion}
              field="conclusion"
              placeholder="Kết luận của bác sĩ hội chẩn…"
              onChange={(v) => setField('conclusion', v)}
              onMic={voice}
            />
            <SugBox field="conclusion" arr={sug.kl} onIns={insert} />
          </div>

          <div className="block">
            <div className="label">5. Đề xuất</div>
            <AutoTextarea
              value={p.plan}
              field="plan"
              placeholder="Hướng xử trí, thuốc, xét nghiệm bổ sung…"
              onChange={(v) => setField('plan', v)}
              onMic={voice}
            />
            <SugBox field="plan" arr={sug.xt} onIns={insert} />
          </div>

          <div className="block">
            <div className="label">Ghi chú thêm</div>
            <AutoTextarea
              value={p.note}
              field="note"
              placeholder="Ghi chú riêng, cần theo dõi, hẹn khám lại…"
              onChange={(v) => setField('note', v)}
              onMic={voice}
            />
            <button
              className="btn wide ghost"
              style={{ marginTop: 10 }}
              type="button"
              onClick={onCopyResult}
            >
              📋 Sao chép kết quả BN này
            </button>
          </div>

          <details className="block" open={p.review}>
            <summary
              style={{ fontWeight: 700, fontSize: '.88rem', cursor: 'pointer' }}
            >
              ✏️ Sửa thông tin hành chính
            </summary>
            <div style={{ marginTop: 11 }}>
              <div className="field">
                <input
                  className="inp"
                  value={p.name}
                  placeholder="Họ tên"
                  onChange={(e) => setField('name', e.target.value)}
                />
              </div>
              <div className="row2">
                <div className="field">
                  <input
                    className="inp"
                    value={p.room}
                    placeholder="Buồng"
                    onChange={(e) => setField('room', e.target.value)}
                  />
                </div>
                <div className="field">
                  <input
                    className="inp"
                    value={p.bed}
                    placeholder="Giường"
                    onChange={(e) => setField('bed', e.target.value)}
                  />
                </div>
              </div>
              <div className="row2">
                <div className="field">
                  <input
                    className="inp"
                    value={p.age || ''}
                    placeholder="Tuổi"
                    inputMode="numeric"
                    onChange={(e) => setField('age', e.target.value)}
                  />
                </div>
                <div className="field">
                  <input
                    className="inp"
                    value={p.gender}
                    placeholder="Giới tính"
                    onChange={(e) => setField('gender', e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <input
                  className="inp"
                  value={p.department}
                  placeholder="Khoa"
                  onChange={(e) => setField('department', e.target.value)}
                />
              </div>
              <div className="field">
                <textarea
                  className="inp"
                  value={p.diagnosis}
                  placeholder="Chẩn đoán"
                  onChange={(e) => setField('diagnosis', e.target.value)}
                />
              </div>
              <div className="field">
                <input
                  className="inp"
                  value={p.handwriting}
                  placeholder="Bút tích viết tay trên phiếu"
                  onChange={(e) => setField('handwriting', e.target.value)}
                />
              </div>
              <div className="field">
                <input
                  className="inp"
                  value={p.code}
                  placeholder="Mã hồ sơ / số vào viện"
                  inputMode="numeric"
                  onChange={(e) => setField('code', e.target.value)}
                />
              </div>
              <div className="field">
                <input
                  className="inp"
                  value={p.request_doctor}
                  placeholder="BS mời hội chẩn"
                  onChange={(e) => setField('request_doctor', e.target.value)}
                />
              </div>
              <button
                className="btn wide"
                type="button"
                style={{ color: 'var(--red)', borderColor: 'var(--red)' }}
                onClick={onDelete}
              >
                🗑️ Xóa bệnh nhân này
              </button>
            </div>
          </details>
          <div style={{ height: 6 }} />
        </div>
        <div className="sheet-foot">
          <button
            className="btn"
            type="button"
            style={{
              flex: 'none',
              background: p.priority ? 'var(--red-l)' : undefined,
            }}
            onClick={() => onChange({ priority: !p.priority })}
          >
            ⚠️
          </button>
          <button
            className={`btn ${isDone(p) ? '' : 'green'}`}
            type="button"
            style={{ flex: 1 }}
            onClick={() => {
              const markingDone = !isDone(p);
              onStatus(markingDone ? 'done' : 'pending');
              if (markingDone) onClose();
            }}
          >
            {isDone(p)
              ? '↩︎ Bỏ đánh dấu hoàn thành'
              : '✓ Hoàn thành hội chẩn'}
          </button>
        </div>
      </div>
    </>
  );
}
