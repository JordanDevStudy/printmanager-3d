'use client';
import type { Session } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AppProvider } from '@/components/AppProvider';
import { Shell } from '@/components/Shell';
import { Loading, ToastProvider } from '@/components/ui';
import { isConfigured, supabase } from '@/lib/supabase';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    if (!isConfigured) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session === null) {
      const next = window.location.pathname + window.location.search;
      router.replace('/login' + (next && next !== '/' ? `?next=${encodeURIComponent(next)}` : ''));
    }
  }, [session, router]);

  if (!isConfigured) {
    return (
      <div className="mx-auto max-w-lg p-8">
        <h1 className="text-xl font-bold">Configuração necessária</h1>
        <p className="mt-2 text-sm text-muted">
          Defina as variáveis <code>NEXT_PUBLIC_SUPABASE_URL</code> e <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> (arquivo{' '}
          <code>.env.local</code> ou nas Environment Variables da Vercel). Veja o README.
        </p>
      </div>
    );
  }

  if (!session) return <Loading />;

  return (
    <ToastProvider>
      <AppProvider session={session}>
        <Shell>{children}</Shell>
      </AppProvider>
    </ToastProvider>
  );
}
