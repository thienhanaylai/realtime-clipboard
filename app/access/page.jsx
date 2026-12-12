import AccessView from '@/components/AccessView';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Chia sẻ môi trường mặc định · RealTime Clipboard' };

export default function DefaultAccessPage() {
  return <AccessView environment="default" />;
}
