'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function ResetPasswordForm() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data.session) setAllowed(true);
      setReady(true);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) {
        setAllowed(true);
        setReady(true);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      setError('Mật khẩu tối thiểu 6 ký tự.');
      return;
    }
    if (password !== confirm) {
      setError('Hai mật khẩu không khớp.');
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) throw err;
      setDone(true);
      setTimeout(() => router.replace('/'), 1500);
    } catch {
      setError('Không đổi được mật khẩu. Thử gửi lại liên kết từ màn đăng nhập.');
    } finally {
      setBusy(false);
    }
  };

  if (!ready) {
    return (
      <div className="login-wrap">
        <div className="login-card card">
          <p className="login-sub">Đang xác minh liên kết…</p>
        </div>
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="login-wrap">
        <div className="login-card card">
          <div className="login-brand">Đặt lại mật khẩu</div>
          <p className="login-sub">
            Liên kết không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu gửi lại từ
            màn đăng nhập.
          </p>
          <button
            type="button"
            className="btn primary wide"
            onClick={() => router.replace('/')}
          >
            Về trang đăng nhập
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="login-wrap">
      <div className="login-card card">
        <div className="login-brand">Đặt lại mật khẩu</div>
        <p className="login-sub">Nhập mật khẩu mới cho tài khoản của bạn.</p>
        {done ? (
          <div className="login-info">Đã cập nhật. Đang chuyển vào app…</div>
        ) : (
          <form onSubmit={submit}>
            <div className="field">
              <input
                className="inp"
                type="password"
                autoComplete="new-password"
                placeholder="Mật khẩu mới"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>
            <div className="field">
              <input
                className="inp"
                type="password"
                autoComplete="new-password"
                placeholder="Nhập lại mật khẩu mới"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
                minLength={6}
              />
            </div>
            {error && <div className="login-error">{error}</div>}
            <button
              className="btn primary wide lg"
              type="submit"
              disabled={busy}
            >
              {busy ? 'Vui lòng đợi…' : 'Lưu mật khẩu mới'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
