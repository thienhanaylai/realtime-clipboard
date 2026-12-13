import { apiJson } from '@/lib/api';
import ClipboardShell from '@/components/ClipboardShell';
import JoinLanding from '@/components/JoinLanding';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'AnySync' };

export default async function HomePage({ searchParams }) {
  const session = await apiJson('/api/session', { authEnabled: true });

  // Visitors without an account land on the share-link entry page first;
  // signing in stays available below it.
  if (session.authEnabled !== false && !session.user) {
    return <JoinLanding registrationOpen={Boolean(session.registrationOpen)} />;
  }

  const { tab } = await searchParams;
  const context = await apiJson('/api/context?environment=default', null);

  return (
    <ClipboardShell
      context={context}
      authEnabled={session.authEnabled !== false}
      initialTab={tab || 'main'}
    />
  );
}
