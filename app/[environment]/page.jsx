import { apiJson } from '@/lib/api';
import ClipboardShell from '@/components/ClipboardShell';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const { environment } = await params;
  return { title: `AnySync | ${environment}` };
}

export default async function EnvironmentPage({ params, searchParams }) {
  const { environment } = await params;
  const { tab } = await searchParams;
  const [context, session] = await Promise.all([
    apiJson(`/api/context?environment=${encodeURIComponent(environment)}`, null),
    apiJson('/api/session', { authEnabled: true }),
  ]);

  return (
    <ClipboardShell
      context={context}
      authEnabled={session.authEnabled !== false}
      initialTab={tab || 'main'}
    />
  );
}
