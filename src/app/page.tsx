'use client';

import dynamic from 'next/dynamic';

const AppRoot = dynamic(() => import('@/components/AppRoot'), {
  ssr: false,
  loading: () => (
    <div
      style={{
        padding: 40,
        textAlign: 'center',
        color: 'var(--muted, #64748b)',
      }}
    >
      Đang tải app…
    </div>
  ),
});

export default function Page() {
  return <AppRoot />;
}
