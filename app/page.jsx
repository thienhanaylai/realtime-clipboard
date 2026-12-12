import { apiJson } from '@/lib/api';
import ClipboardShell from '@/components/ClipboardShell';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'RealTime Clipboard' };

export default async function HomePage() {
  const [context, session] = await Promise.all([
    apiJson('/api/context?environment=default', null),
    apiJson('/api/session', { authEnabled: true }),
  ]);

  return <ClipboardShell context={context} authEnabled={session.authEnabled !== false} />;
}
