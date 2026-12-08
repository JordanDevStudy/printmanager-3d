import {
  Boxes,
  Calculator,
  CircleDollarSign,
  ClipboardList,
  Disc3,
  LayoutDashboard,
  Package,
  Printer,
  ScrollText,
  Settings,
  type LucideIcon,
} from 'lucide-react';

export type NavItem = { href: string; label: string; icon: LucideIcon; badge?: 'review' | 'low' | 'late' };
export type NavGroup = { key: string; label: string; icon: LucideIcon; color: string; tile: string; items: NavItem[] };

// color = texto, tile = fundo do ícone
export const GROUPS: NavGroup[] = [
  {
    key: 'home',
    label: 'Visão geral',
    icon: LayoutDashboard,
    color: 'text-accent',
    tile: 'bg-accent/15 text-accent',
    items: [{ href: '/', label: 'Painel', icon: LayoutDashboard }],
  },
  {
    key: 'stock',
    label: 'Estoque',
    icon: Disc3,
    color: 'text-teal',
    tile: 'bg-teal/15 text-teal',
    items: [
      { href: '/spools', label: 'Carretéis', icon: Disc3, badge: 'low' },
      { href: '/filaments', label: 'Filamentos', icon: Boxes },
    ],
  },
  {
    key: 'production',
    label: 'Produção',
    icon: Printer,
    color: 'text-info',
    tile: 'bg-info/15 text-info',
    items: [
      { href: '/printers', label: 'Impressoras', icon: Printer },
      { href: '/jobs', label: 'Impressões', icon: ScrollText, badge: 'review' },
    ],
  },
  {
    key: 'sales',
    label: 'Vendas',
    icon: CircleDollarSign,
    color: 'text-ok',
    tile: 'bg-ok/15 text-ok',
    items: [
      { href: '/orders', label: 'Pedidos', icon: ClipboardList, badge: 'late' },
      { href: '/products', label: 'Produtos', icon: Package },
      { href: '/calculator', label: 'Calculadora', icon: Calculator },
      { href: '/finance', label: 'Financeiro', icon: CircleDollarSign },
    ],
  },
];

export const SETTINGS_ITEM: NavItem = { href: '/settings', label: 'Configurações', icon: Settings };

export function isActive(path: string, href: string) {
  return href === '/' ? path === '/' : path === href || path.startsWith(href + '/');
}

export function findGroup(path: string) {
  return GROUPS.find((g) => g.items.some((i) => isActive(path, i.href)));
}

export function findItem(path: string) {
  for (const g of GROUPS) for (const i of g.items) if (isActive(path, i.href)) return i;
  if (isActive(path, SETTINGS_ITEM.href)) return SETTINGS_ITEM;
  return null;
}
