import type { Printer, PrinterStatus } from './types';

export const STATE_LABEL: Record<string, { label: string; cls: string }> = {
  printing: { label: 'Imprimindo', cls: 'bg-info/15 text-info' },
  paused: { label: 'Pausada', cls: 'bg-warn/15 text-warn' },
  idle: { label: 'Livre', cls: 'bg-ok/15 text-ok' },
  finished: { label: 'Concluída', cls: 'bg-ok/15 text-ok' },
  failed: { label: 'Falhou', cls: 'bg-bad/15 text-bad' },
  offline: { label: 'Offline', cls: 'bg-card2 text-muted' },
  unknown: { label: 'Sem dados', cls: 'bg-card2 text-muted' },
};

export function liveState(p: Printer): PrinterStatus['state'] {
  if (!p.status || !p.status_updated_at) return 'unknown';
  if (Date.now() - new Date(p.status_updated_at).getTime() > 3 * 60 * 1000) return 'offline';
  return p.status.state;
}
