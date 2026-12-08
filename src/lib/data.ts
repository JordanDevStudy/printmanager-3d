'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';

type Order = { column: string; ascending?: boolean };

export function useRows<T>(table: string, select = '*', order: Order = { column: 'id', ascending: false }) {
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from(table)
      .select(select)
      .order(order.column, { ascending: order.ascending ?? false });
    if (error) setError(error.message);
    else {
      setError(null);
      setRows((data ?? []) as T[]);
    }
    setLoading(false);
  }, [table, select, order.column, order.ascending]);

  useEffect(() => {
    load();
  }, [load]);

  return { rows, setRows, loading, error, reload: load };
}

/** Insere (sem id) ou atualiza (com id). Remove campos de relação antes de salvar. */
export async function saveRow<T extends Record<string, any>>(table: string, row: T, strip: string[] = []) {
  const clean: Record<string, any> = { ...row };
  for (const k of ['created_at', 'user_id', 'filament', 'vendor', 'printer', 'product', ...strip]) delete clean[k];
  const id = clean.id;
  delete clean.id;
  if (id) {
    const { data, error } = await supabase.from(table).update(clean).eq('id', id).select().single();
    if (error) throw new Error(error.message);
    return data;
  }
  const { data, error } = await supabase.from(table).insert(clean).select().single();
  if (error) throw new Error(error.message);
  return data;
}

export async function deleteRow(table: string, id: number) {
  const { error } = await supabase.from(table).delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function consumeSpool(spoolId: number, gramsUsed: number) {
  const { error } = await supabase.rpc('use_spool', { p_spool: spoolId, p_grams: gramsUsed });
  if (error) throw new Error(error.message);
}

export async function adjustStock(productId: number, qty: number) {
  const { error } = await supabase.rpc('adjust_stock', { p_product: productId, p_qty: qty });
  if (error) throw new Error(error.message);
}
