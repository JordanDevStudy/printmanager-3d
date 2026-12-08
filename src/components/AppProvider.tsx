'use client';
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { setCurrency } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { Settings } from '@/lib/types';

const DEFAULTS: Settings = {
  business_name: 'Minha Impressão 3D',
  currency: 'BRL',
  energy_price: 0.95,
  labor_hour: 25,
  margin_pct: 50,
  fee_pct: 0,
  tax_pct: 0,
  failure_pct: 5,
  low_stock_g: 200,
};

type Ctx = {
  session: Session | null;
  settings: Settings;
  saveSettings: (s: Partial<Settings>) => Promise<void>;
};

const AppCtx = createContext<Ctx>({ session: null, settings: DEFAULTS, saveSettings: async () => {} });
export const useApp = () => useContext(AppCtx);

export function AppProvider({ session, children }: { session: Session; children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('settings').select('*').maybeSingle();
      if (data) {
        setSettings({ ...DEFAULTS, ...data });
        setCurrency(data.currency);
      } else {
        await supabase.from('settings').insert({});
      }
    })();
  }, []);

  const saveSettings = useCallback(async (s: Partial<Settings>) => {
    const next = { ...settings, ...s };
    const { user_id, ...rest } = next as Settings & { user_id?: string };
    const { error } = await supabase
      .from('settings')
      .upsert({ ...rest, user_id: session.user.id, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    setSettings(next);
    setCurrency(next.currency);
  }, [settings, session.user.id]);

  return <AppCtx.Provider value={{ session, settings, saveSettings }}>{children}</AppCtx.Provider>;
}
