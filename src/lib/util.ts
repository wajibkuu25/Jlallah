import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
export const num = (n: number) => nf.format(n);
export const pct = (r: number) => `${Math.round(r * 100)}%`;
export const dateTime = (d: string | null) => (d ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d)) : '-');
export const day = (d: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(new Date(d));
export function dur(ms: number) {
  if (ms > 0 && ms < 9950) return `${nf.format(Math.max(0.1, ms / 1000))} detik`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} detik`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 && m < 10 ? `${m} mnt ${s % 60} dtk` : `${Math.round(s / 60)} menit`;
  return `${Math.floor(m / 60)} jam ${m % 60} mnt`;
}
export const toLocalInput = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso); return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

export function useLoad<T = any>(fn: () => Promise<T>, deps: DependencyList) {
  const [state, set] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const run = useRef(0);
  const load = useCallback(async () => {
    const id = ++run.current;
    set((s) => ({ ...s, loading: true, error: undefined }));
    try { const data = await fn(); if (id === run.current) set({ data, loading: false }); }
    catch (e: any) { if (id === run.current) set((s) => ({ ...s, error: e.message, loading: false })); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { void load(); }, [load]);
  return { ...state, reload: load, setData: (data: T) => set({ data, loading: false }) };
}
export function useDebounced<T>(v: T, ms = 300) {
  const [d, set] = useState(v);
  useEffect(() => { const t = setTimeout(() => set(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}
