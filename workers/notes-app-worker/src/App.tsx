/**
 * Notes app shell.
 *
 * Session states:
 *   - loading    → spinner (never flash the login form before the session resolves)
 *   - signed out → LoginForm
 *   - signed in  → the notes, and the passkeys that sign this user in
 */
import { LogOut } from 'lucide-react';
import { Spinner } from '@workers/react-ui';
import { useSession, authClient } from './lib/auth-client';
import { LoginForm } from './components/LoginForm';
import { NotesPage } from './components/NotesPage';
import { PasskeyManager } from '@workers/client-runtime/auth-ui';

function Header({ signedIn }: { signedIn: boolean }) {
  return (
    <header
      className="flex items-center justify-between border-b px-4 py-3"
      style={{ borderColor: 'var(--neutral-6)' }}
    >
      <span className="text-base font-semibold">Notes</span>
      {signedIn && (
        <button
          type="button"
          onClick={() => void authClient.signOut()}
          className="flex items-center gap-1.5 rounded-control px-2.5 py-1.5 text-sm hover:opacity-80"
          style={{ color: 'var(--neutral-11)' }}
        >
          <LogOut className="h-4 w-4" aria-hidden />
          Sign out
        </button>
      )}
    </header>
  );
}

export function App() {
  const { data: session, isPending } = useSession();

  if (isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner size="lg" className="text-neutral-11" aria-label="Loading" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen">
        <Header signedIn={false} />
        <main className="mx-auto flex max-w-md flex-col gap-6 px-4 py-16">
          <LoginForm />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Header signedIn />
      <main className="mx-auto flex max-w-4xl flex-col gap-10 px-4 py-8">
        <NotesPage />
        <PasskeyManager auth={authClient} isAuthenticated title="Passkeys" headingLevel={2} />
      </main>
    </div>
  );
}
