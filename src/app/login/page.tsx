'use client';
import { useEffect, useState } from 'react';
import { Logo } from '@/components/ui';
import { supabase } from '@/lib/supabase';

function nextUrl() {
  const next = new URLSearchParams(window.location.search).get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

export default function LoginPage() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<{ text: string; ok?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  // Já está logado (sessão salva no navegador)? Vai direto pro app, sem pedir senha.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) window.location.replace(nextUrl());
    });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    if (mode === 'in') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMsg({ text: error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message });
      else {
        window.location.href = nextUrl();
      }
    } else {
      const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
      if (error) setMsg({ text: error.message });
      else if (data.session) window.location.href = '/';
      else setMsg({ text: 'Conta criada! Confirme pelo link enviado ao seu e-mail e depois entre.', ok: true });
    }
    setBusy(false);
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-sm p-6 shadow-xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <Logo size={88} className="mb-4 drop-shadow-[0_8px_24px_rgb(var(--accent)/0.35)]" />
          <h1 className="text-xl font-bold">PrintManager 3D</h1>
          <p className="text-sm text-muted">Filamentos, impressoras, produtos e vendas</p>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <input className="input" type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          <input
            className="input"
            type="password"
            placeholder="Senha (mín. 6 caracteres)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
          />
          {msg && <p className={`text-sm ${msg.ok ? 'text-ok' : 'text-bad'}`}>{msg.text}</p>}
          <button className="btn-primary w-full py-2.5" disabled={busy}>
            {busy ? 'Aguarde…' : mode === 'in' ? 'Entrar' : 'Criar conta'}
          </button>
        </form>
        <button className="mt-4 w-full text-center text-sm text-muted hover:text-fg" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? 'Primeiro acesso? Criar conta' : 'Já tenho conta — entrar'}
        </button>
      </div>
    </div>
  );
}
