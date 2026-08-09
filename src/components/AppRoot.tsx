'use client';

import { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { createClient, hasSupabaseEnv } from '@/lib/supabase/client';
import { ensureTodaySession } from '@/lib/supabase/patients';
import { loadRememberedAuth } from '@/lib/authRemember';
import LoginScreen from './LoginScreen';
import HoiChanApp from './HoiChanApp';

export type CloudCtx = {
  userId: string;
  email: string;
  sessionId: string;
  sessionTitle: string;
  signOut: () => Promise<void>;
};

export default function AppRoot() {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [cloud, setCloud] = useState<CloudCtx | null>(null);
  const [bootError, setBootError] = useState('');
  const [booting, setBooting] = useState(false);

  const bootCloud = useCallback(async (u: User) => {
    setBooting(true);
    setBootError('');
    try {
      const sess = await ensureTodaySession(u.id);
      setCloud({
        userId: u.id,
        email: u.email || '',
        sessionId: sess.id,
        sessionTitle: sess.title,
        signOut: async () => {
          const supabase = createClient();
          await supabase.auth.signOut();
          setUser(null);
          setCloud(null);
        },
      });
    } catch {
      setCloud(null);
      setBootError(
        'Không tải được dữ liệu. Kiểm tra kết nối mạng rồi thử lại.',
      );
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    if (!hasSupabaseEnv()) {
      setReady(true);
      return;
    }
    const supabase = createClient();
    let cancelled = false;

    (async () => {
      const { data } = await supabase.auth.getSession();
      let u = data.session?.user ?? null;

      // Hết phiên nhưng đã ghi nhớ tài khoản → đăng nhập lại im lặng
      if (!u) {
        const saved = loadRememberedAuth();
        if (saved) {
          const { data: signed, error } =
            await supabase.auth.signInWithPassword({
              email: saved.email,
              password: saved.password,
            });
          if (!error) u = signed.session?.user ?? null;
        }
      }

      if (cancelled) return;
      setUser(u);
      setReady(true);
      if (u) void bootCloud(u);
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user ?? null;
      setUser(next);
      if (next) void bootCloud(next);
      else setCloud(null);
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [bootCloud]);

  if (!ready) {
    return (
      <div className="login-wrap">
        <div className="hint">Đang tải…</div>
      </div>
    );
  }

  if (!hasSupabaseEnv()) {
    return <HoiChanApp cloud={null} />;
  }

  if (!user) {
    return <LoginScreen onLoggedIn={() => {}} />;
  }

  if (booting || !cloud) {
    return (
      <div className="login-wrap">
        <div className="login-card card">
          <b>Đang tải dữ liệu…</b>
          {bootError && (
            <div className="login-error" style={{ marginTop: 12 }}>
              {bootError}
              <button
                type="button"
                className="btn wide"
                style={{ marginTop: 10 }}
                onClick={() => void bootCloud(user)}
              >
                Thử lại
              </button>
              <button
                type="button"
                className="btn wide ghost"
                style={{ marginTop: 8 }}
                onClick={async () => {
                  const supabase = createClient();
                  await supabase.auth.signOut();
                  setUser(null);
                }}
              >
                Đăng xuất
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return <HoiChanApp cloud={cloud} />;
}
