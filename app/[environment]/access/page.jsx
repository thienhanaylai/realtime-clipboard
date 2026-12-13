import AccessView from '@/components/AccessView';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const { environment } = await params;
  return { title: `Chia sẻ /${environment} · AnySync` };
}

export default async function AccessPage({ params }) {
  const { environment } = await params;
  return <AccessView environment={environment} />;
}
