'use client';
import { clsx } from 'clsx';
import {
  Calculator,
  ClipboardList,
  Disc3,
  LogOut,
  Moon,
  Plus,
  Printer,
  ScrollText,
  Settings,
  ShoppingCart,
  Sun,
  TrendingDown,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GROUPS, SETTINGS_ITEM, findGroup, findItem, isActive, type NavItem } from '@/lib/nav';
import { fireQuickAction } from '@/lib/quick';
import { remaining } from '@/lib/spool';
import { supabase } from '@/lib/supabase';
import { useApp } from './AppProvider';
import { Logo } from './ui';

const QUICK = [
  { href: '/orders#new', label: 'Novo pedido', icon: ClipboardList, tile: 'bg-accent/15 text-accent' },
  { href: '/spools#new', label: 'Novo carretel', icon: Disc3, tile: 'bg-teal/15 text-teal' },
  { href: '/jobs#new', label: 'Registrar impressão', icon: ScrollText, tile: 'bg-info/15 text-info' },
  { href: '/finance#sale', label: 'Nova venda', icon: ShoppingCart, tile: 'bg-ok/15 text-ok' },
  { href: '/finance#expense', label: 'Nova despesa', icon: TrendingDown, tile: 'bg-bad/15 text-bad' },
  { href: '/calculator', label: 'Calcular preço', icon: Calculator, tile: 'bg-violet/15 text-violet' },
];

export function useTheme() {
  const [dark, setDark] = useState(true);
  useEffect(() => setDark(document.documentElement.classList.contains('dark')), []);
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('theme', next ? 'dark' : 'light');
    } catch {}
  };
  return { dark, toggle };
}

function useBadges() {
  const { settings } = useApp();
  const [badges, setBadges] = useState({ review: 0, low: 0, late: 0 });
  const load = useCallback(async () => {
    const today = new Date().toISOString().slice(0, 10);
    const [{ count }, { data }, { count: late }] = await Promise.all([
      supabase.from('print_jobs').select('id', { count: 'exact', head: true }).eq('status', 'review'),
      supabase.from('spools').select('initial_weight, used_weight').eq('archived', false),
      supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .in('status', ['approved', 'printing', 'finishing'])
        .lte('due_date', today),
    ]);
    setBadges({
      review: count ?? 0,
      low: (data ?? []).filter((s) => remaining(s) <= settings.low_stock_g).length,
      late: late ?? 0,
    });
  }, [settings.low_stock_g]);
  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [load]);
  return badges;
}

function Badge({ n, tone }: { n: number; tone: 'warn' | 'bad' }) {
  if (!n) return null;
  return (
    <span className={clsx('ml-auto min-w-[20px] rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold leading-none', tone === 'warn' ? 'bg-warn text-black' : 'bg-bad text-white')}>
      {n}
    </span>
  );
}

function QuickMenu({ open, onClose, anchor }: { open: boolean; onClose: () => void; anchor: 'top' | 'bottom' }) {
  const router = useRouter();
  if (!open) return null;
  const go = (href: string) => {
    onClose();
    router.push(href);
    const hash = href.includes('#') ? href.slice(href.indexOf('#')) : '';
    if (hash) setTimeout(() => fireQuickAction(hash), 80);
  };
  return (
    <div className="fixed inset-0 z-50" onClick={onClose}>
      <div className={clsx('absolute inset-0 bg-black/50 backdrop-blur-[2px]', anchor === 'top' && 'bg-transparent backdrop-blur-0')} />
      <div
        className={clsx(
          'card absolute p-2 shadow-2xl',
          anchor === 'top' ? 'right-8 top-16 w-64' : 'safe-bottom inset-x-3 bottom-24 rounded-3xl p-3',
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {anchor === 'bottom' && <div className="mb-2 px-2 text-sm font-bold">Ação rápida</div>}
        <div className={clsx(anchor === 'bottom' ? 'grid grid-cols-2 gap-2' : 'space-y-0.5')}>
          {QUICK.map(({ href, label, icon: Icon, tile }) => (
            <button
              key={href}
              onClick={() => go(href)}
              className={clsx(
                'flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm font-semibold transition hover:bg-card2',
                anchor === 'bottom' && 'bg-card2/60 py-3',
              )}
            >
              <span className={clsx('icon-tile h-8 w-8', tile)}>
                <Icon size={17} />
              </span>
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function SidebarLink({ item, active, badge }: { item: NavItem; active: boolean; badge: number }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className={clsx(
        'group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition',
        active ? 'bg-gradient-to-r from-accent/20 to-accent/5 text-fg' : 'text-muted hover:bg-card2 hover:text-fg',
      )}
    >
      <Icon size={18} className={clsx(active ? 'text-accent' : 'text-muted group-hover:text-fg')} />
      {item.label}
      <Badge n={badge} tone={item.badge === 'review' ? 'warn' : 'bad'} />
    </Link>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { settings, session } = useApp();
  const { dark, toggle } = useTheme();
  const badges = useBadges();
  const [quick, setQuick] = useState<'top' | 'bottom' | null>(null);
  const group = findGroup(path);
  const item = findItem(path);
  const mainRef = useRef<HTMLDivElement>(null);

  useEffect(() => setQuick(null), [path]);

  const badgeOf = (i: NavItem) => (i.badge ? badges[i.badge] : 0);
  const groupBadge = (key: string) =>
    GROUPS.find((g) => g.key === key)?.items.reduce((a, i) => a + badgeOf(i), 0) ?? 0;
  const initial = (session?.user.email ?? '?')[0].toUpperCase();

  return (
    <div className="min-h-screen md:flex">
      {/* ================= Sidebar (desktop) ================= */}
      <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-card/70 backdrop-blur md:flex">
        <Link href="/" className="flex items-center gap-3 px-5 py-5">
          <Logo size={40} tile />
          <div className="min-w-0">
            <div className="truncate text-[15px] font-extrabold tracking-tight">PrintManager 3D</div>
            <div className="truncate text-xs text-muted">{settings.business_name}</div>
          </div>
        </Link>
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
          {GROUPS.map((g) => (
            <div key={g.key}>
              {g.key !== 'home' && <div className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-wider text-muted/70">{g.label}</div>}
              <div className="space-y-0.5">
                {g.items.map((i) => (
                  <SidebarLink key={i.href} item={i} active={isActive(path, i.href)} badge={badgeOf(i)} />
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="border-t border-line p-3">
          <SidebarLink item={SETTINGS_ITEM} active={isActive(path, SETTINGS_ITEM.href)} badge={0} />
          <div className="mt-2 flex items-center gap-3 rounded-xl bg-card2/60 p-2.5">
            <span className="icon-tile h-8 w-8 bg-gradient-to-br from-accent2 to-accent text-sm font-bold text-white">{initial}</span>
            <span className="min-w-0 flex-1 truncate text-xs text-muted">{session?.user.email}</span>
            <button className="btn-icon h-8 w-8" title="Sair" onClick={() => supabase.auth.signOut()}>
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* ================= Topo ================= */}
        <header className="no-print sticky top-0 z-30 border-b border-line bg-bg/80 backdrop-blur-xl">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 md:px-8">
            <Link href="/" className="md:hidden">
              <Logo size={34} tile />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-sm font-bold">
                {group ? (
                  <>
                    <span className={clsx('icon-tile h-7 w-7', group.tile)}>
                      <group.icon size={15} />
                    </span>
                    <span className="truncate">{group.label}</span>
                  </>
                ) : (
                  <span className="truncate">{item?.label ?? 'PrintManager 3D'}</span>
                )}
                <span className="hidden truncate font-medium text-muted lg:inline">
                  · {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
                </span>
              </div>
            </div>
            <button className="btn-primary hidden md:inline-flex" onClick={() => setQuick('top')}>
              <Plus size={16} /> Novo
            </button>
            <button onClick={toggle} className="btn-icon" aria-label="Alternar tema" title={dark ? 'Tema claro' : 'Tema escuro'}>
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <Link href="/settings" className="btn-icon md:hidden" aria-label="Configurações">
              <Settings size={18} />
            </Link>
          </div>
          {/* Abas da área atual */}
          {group && group.items.length > 1 && (
            <div className="mx-auto max-w-6xl px-4 md:px-8">
              <div className="no-scrollbar -mb-px flex gap-1 overflow-x-auto">
                {group.items.map((i) => {
                  const active = isActive(path, i.href);
                  const Icon = i.icon;
                  return (
                    <Link
                      key={i.href}
                      href={i.href}
                      className={clsx(
                        'flex shrink-0 items-center gap-2 border-b-2 px-3 pb-2.5 pt-1 text-sm font-semibold transition',
                        active ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg',
                      )}
                    >
                      <Icon size={16} className={active ? 'text-accent' : ''} />
                      {i.label}
                      <Badge n={badgeOf(i)} tone={i.badge === 'review' ? 'warn' : 'bad'} />
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </header>

        <main ref={mainRef} className="px-4 pb-32 pt-5 md:px-8 md:pb-12 md:pt-7">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>

      {/* ================= Barra inferior (celular) ================= */}
      <nav className="no-print safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/90 backdrop-blur-xl md:hidden">
        <div className="relative grid grid-cols-5 items-end">
          {[GROUPS[0], GROUPS[1]].map((g) => (
            <MobileTab key={g.key} href={g.items[0].href} label={g.key === 'home' ? 'Início' : g.label} icon={g.icon} active={group?.key === g.key} badge={groupBadge(g.key)} />
          ))}
          <div className="flex justify-center">
            <button
              onClick={() => setQuick(quick ? null : 'bottom')}
              className="-mt-6 mb-1.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-b from-accent2 to-accent text-white shadow-xl shadow-accent/40 ring-4 ring-bg transition active:scale-95"
              aria-label="Ação rápida"
            >
              {quick ? <X size={26} /> : <Plus size={28} />}
            </button>
          </div>
          {[GROUPS[2], GROUPS[3]].map((g) => (
            <MobileTab key={g.key} href={g.items[0].href} label={g.label} icon={g.icon} active={group?.key === g.key} badge={groupBadge(g.key)} />
          ))}
        </div>
      </nav>

      <QuickMenu open={!!quick} anchor={quick ?? 'bottom'} onClose={() => setQuick(null)} />
    </div>
  );
}

function MobileTab({ href, label, icon: Icon, active, badge }: { href: string; label: string; icon: NavItem['icon']; active: boolean; badge: number }) {
  return (
    <Link href={href} className={clsx('relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold', active ? 'text-accent' : 'text-muted')}>
      <span className={clsx('relative rounded-xl px-3 py-1 transition', active && 'bg-accent/15')}>
        <Icon size={20} />
        {badge > 0 && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-warn ring-2 ring-card" />}
      </span>
      {label}
    </Link>
  );
}
