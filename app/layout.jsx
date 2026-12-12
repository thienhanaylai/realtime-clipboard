import './globals.css';

export const metadata = {
  title: 'RealTime Clipboard',
  description:
    'Chia sẻ văn bản và tệp tin theo thời gian thực giữa nhiều thiết bị, có đăng nhập, phân quyền và liên kết chia sẻ.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return (
    <html lang="vi">
      <body className="min-h-screen font-sans text-slate-100 antialiased">{children}</body>
    </html>
  );
}
