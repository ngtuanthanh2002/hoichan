import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Hội chẩn lâm sàng — Trung tâm Tim mạch',
  description:
    'App hỗ trợ bác sĩ đi buồng hội chẩn: đọc phiếu mời từ Zalo, xếp lộ trình theo nhà–tầng–buồng, ghi kết quả nhanh và tóm tắt bệnh án điện tử.',
  applicationName: 'Hội chẩn',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Hội chẩn',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#0f766e',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
