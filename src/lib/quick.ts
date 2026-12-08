'use client';
import { useEffect, useRef } from 'react';

/** Ações rápidas: o menu "+" navega para "/pagina#acao" e a página abre o formulário. */
export const QUICK_EVENT = 'quick-action';

export function fireQuickAction(hash: string) {
  window.dispatchEvent(new CustomEvent(QUICK_EVENT, { detail: hash }));
}

export function useQuickAction(hash: string, cb: () => void) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    const run = (h: string) => {
      if (h !== hash) return;
      ref.current();
      history.replaceState(null, '', window.location.pathname + window.location.search);
    };
    if (window.location.hash === hash) setTimeout(() => run(hash), 50);
    const onEvt = (e: Event) => run((e as CustomEvent<string>).detail);
    window.addEventListener(QUICK_EVENT, onEvt);
    return () => window.removeEventListener(QUICK_EVENT, onEvt);
  }, [hash]);
}
