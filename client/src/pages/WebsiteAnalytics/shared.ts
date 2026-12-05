import { useCallback, useEffect, useState } from 'react';

/* ── shared bits ───────────────────────────────────────────────────────────── */
export const DAY = 86_400_000;
export const istDay = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
export const today = () => istDay(new Date());
export const daysAgo = (n: number) => istDay(new Date(Date.now() - n * DAY));
export const PRESETS: { key: string; label: string; range: () => [string, string] }[] = [
  { key: 'today', label: 'Today', range: () => [today(), today()] },
  { key: 'yesterday', label: 'Yesterday', range: () => [daysAgo(1), daysAgo(1)] },
  { key: '7', label: '7 days', range: () => [daysAgo(6), today()] },
  { key: '30', label: '30 days', range: () => [daysAgo(29), today()] },
  { key: '90', label: '90 days', range: () => [daysAgo(89), today()] },
];
export const num = (n: number) => (n >= 100_000 ? `${(n / 1000).toFixed(0)}K` : n >= 10_000 ? `${(n / 1000).toFixed(1)}K` : n.toLocaleString('en-IN'));
export const secs = (s: number) => (!s ? '—' : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`);
export const shortDay = (d: string) => new Date(`${d}T12:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
export const ago = (iso: string) => { const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000)); return s < 60 ? `${s}s ago` : `${Math.floor(s / 60)} min ago`; };
export const DEVICE_ICON: Record<string, string> = { mobile: 'bi-phone', desktop: 'bi-laptop', tablet: 'bi-tablet' };
export const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function useApi<T>(load: () => Promise<any>, deps: any[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const reload = useCallback(() => {
    setLoading(true);
    load().then((r: any) => { if (r?.success === false) throw new Error(r.message); setData(r?.data ?? null); setError(''); })
      .catch((e: any) => setError(e?.message || 'Could not load'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload };
}

