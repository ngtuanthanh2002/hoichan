'use client';

import dynamic from 'next/dynamic';

const ResetPasswordForm = dynamic(
  () => import('@/components/ResetPasswordForm'),
  {
    ssr: false,
    loading: () => (
      <div className="login-wrap">
        <div className="hint">Đang tải…</div>
      </div>
    ),
  },
);

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
