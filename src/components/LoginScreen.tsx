'use client';

import { FormEvent, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  clearRememberedAuth,
  loadRememberedAuth,
  saveRememberedAuth,
} from '@/lib/authRemember';

type Props = {
  onLoggedIn: () => void;
};

type Mode = 'login' | 'signup' | 'forgot';

function friendlyAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : '';
  const lower = msg.toLowerCase();
  if (lower.includes('invalid login') || lower.includes('invalid credentials'))
    return 'Email hoặc mật khẩu không đúng.';
  if (
    lower.includes('already registered') ||
    lower.includes('already been registered')
  )
    return 'Email này đã được đăng ký. Hãy đăng nhập.';
  if (lower.includes('password'))
    return 'Mật khẩu chưa hợp lệ (tối thiểu 6 ký tự).';
  if (lower.includes('rate') || lower.includes('too many'))
    return 'Thử lại sau vài phút.';
  if (lower.includes('user not found') || lower.includes('unable to validate'))
    return 'Không gửi được. Kiểm tra lại email.';
  return 'Không thực hiện được. Vui lòng thử lại.';
}

export default function LoginScreen({ onLoggedIn }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [mode, setMode] = useState<Mode>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    const saved = loadRememberedAuth();
    if (saved) {
      setEmail(saved.email);
      setPassword(saved.password);
      setRemember(true);
    }
  }, []);

  const applyRemember = (em: string, pw: string) => {
    if (remember) saveRememberedAuth(em, pw);
    else clearRememberedAuth();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const supabase = createClient();
      const em = email.trim();
      if (mode === 'forgot') {
        const redirectTo = `${window.location.origin}/dat-lai-mat-khau`;
        const { error: err } = await supabase.auth.resetPasswordForEmail(em, {
          redirectTo,
        });
        if (err) throw err;
        setInfo(
          'Nếu email tồn tại trong hệ thống, bạn sẽ nhận được liên kết đặt lại mật khẩu. Kiểm tra hộp thư (và mục Spam).',
        );
        return;
      }
      if (mode === 'login') {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: em,
          password,
        });
        if (err) throw err;
        applyRemember(em, password);
      } else {
        const { error: err } = await supabase.auth.signUp({
          email: em,
          password,
        });
        if (err) throw err;
        applyRemember(em, password);
      }
      onLoggedIn();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <div className="login-card card">
        <div className="login-brand">HỘI CHẨN LÂM SÀNG</div>
        <p className="login-sub">
          {mode === 'forgot'
            ? 'Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu.'
            : 'Trung tâm Tim mạch · Bệnh viện Đại học Y Hà Nội'}
        </p>
        <form onSubmit={submit}>
          <div className="field">
            <input
              className="inp"
              type="email"
              autoComplete="username"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          {mode !== 'forgot' && (
            <div className="field">
              <input
                className="inp"
                type="password"
                autoComplete={
                  mode === 'login' ? 'current-password' : 'new-password'
                }
                placeholder="Mật khẩu"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>
          )}
          {mode !== 'forgot' && (
            <label className="remember-row">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => {
                  const on = e.target.checked;
                  setRemember(on);
                  if (!on) clearRememberedAuth();
                }}
              />
              <span>Ghi nhớ đăng nhập trên máy này</span>
            </label>
          )}
          {error && <div className="login-error">{error}</div>}
          {info && <div className="login-info">{info}</div>}
          <button
            className="btn primary wide lg"
            type="submit"
            disabled={busy}
          >
            {busy
              ? 'Vui lòng đợi…'
              : mode === 'forgot'
                ? 'Gửi liên kết'
                : mode === 'login'
                  ? 'Đăng nhập'
                  : 'Đăng ký'}
          </button>
        </form>

        {mode === 'login' && (
          <button
            type="button"
            className="btn wide ghost"
            style={{ marginTop: 8 }}
            onClick={() => {
              setMode('forgot');
              setError('');
              setInfo('');
            }}
          >
            Quên mật khẩu?
          </button>
        )}

        <button
          type="button"
          className="btn wide ghost"
          style={{ marginTop: 8 }}
          onClick={() => {
            setMode(
              mode === 'signup'
                ? 'login'
                : mode === 'forgot'
                  ? 'login'
                  : 'signup',
            );
            setError('');
            setInfo('');
          }}
        >
          {mode === 'login'
            ? 'Chưa có tài khoản? Đăng ký'
            : mode === 'signup'
              ? 'Đã có tài khoản? Đăng nhập'
              : 'Quay lại đăng nhập'}
        </button>
      </div>
    </div>
  );
}
