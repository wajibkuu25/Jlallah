import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react';
import { cx } from '../lib/util';

type Variant = 'utama' | 'navy' | 'garis' | 'polos' | 'bahaya';
const V: Record<Variant, string> = {
  utama: 'bg-oranye text-navy-3 hover:bg-oranye-2', navy: 'bg-navy text-white hover:bg-navy-2', garis: 'border border-line bg-white text-navy hover:border-navy',
  polos: 'text-navy hover:bg-mist', bahaya: 'border border-merah/40 bg-white text-merah hover:bg-merah hover:text-white',
};
const btn = (v: Variant, small?: boolean) => cx('inline-flex items-center justify-center gap-2 rounded-md font-semibold transition-colors disabled:opacity-50', small ? 'min-h-9 px-3 text-sm' : 'min-h-11 px-5 text-[15px]', V[v]);
export function Button({ variant = 'navy', small, busy, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; small?: boolean; busy?: boolean }) {
  return <button type="button" {...p} disabled={p.disabled || busy} className={cx(btn(variant, small), className)}>{busy && <Loader2 className="size-4 animate-spin" />}{children}</button>;
}
export function LinkButton({ to, variant = 'navy', small, className, children }: { to: string; variant?: Variant; small?: boolean; className?: string; children: ReactNode }) {
  return <Link to={to} className={cx(btn(variant, small), className)}>{children}</Link>;
}
export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return <label className={cx('block', className)}><span className="mb-1.5 block text-sm font-semibold text-navy">{label}</span>{children}{hint && <span className="mt-1 block text-sm text-soft">{hint}</span>}{error && <span className="mt-1 block text-sm text-merah">{error}</span>}</label>;
}
export function Check({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" className="mt-1 size-4 accent-navy" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span><span className="font-semibold text-navy">{label}</span>{hint && <span className="block text-sm text-soft">{hint}</span>}</span></label>;
}
export function Badge({ tone = 'abu', children }: { tone?: 'abu' | 'hijau' | 'merah' | 'kuning' | 'biru'; children: ReactNode }) {
  const t = { abu: 'bg-kosong/70 text-ink', hijau: 'bg-hijau/12 text-[#0f6638]', merah: 'bg-merah/10 text-merah', kuning: 'bg-kuning/25 text-[#6b4e00]', biru: 'bg-biru/10 text-[#164fab]' }[tone];
  return <span className={cx('inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-semibold', t)}>{children}</span>;
}
export function Notice({ tone = 'biru', children }: { tone?: 'biru' | 'kuning' | 'merah' | 'hijau'; children: ReactNode }) {
  const t = { biru: 'border-biru bg-biru/6', kuning: 'border-kuning bg-kuning/12', merah: 'border-merah bg-merah/6', hijau: 'border-hijau bg-hijau/8' }[tone];
  return <div role={tone === 'merah' ? 'alert' : undefined} className={cx('border-l-4 px-4 py-3 text-[15px] leading-relaxed', t)}>{children}</div>;
}
export const Spinner = ({ label = 'Memuat' }: { label?: string }) => <div className="flex items-center gap-3 py-12 text-soft" role="status"><Loader2 className="size-5 animate-spin" />{label}...</div>;
export function Load({ state, children }: { state: { data?: any; error?: string; loading: boolean; reload: () => void }; children: (d: any) => ReactNode }) {
  if (state.data) return <>{children(state.data)}</>;
  if (state.error) return <Notice tone="merah">{state.error} <button className="font-semibold underline" onClick={state.reload}>Muat ulang</button></Notice>;
  return <Spinner />;
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="border border-dashed border-line px-6 py-12 text-center"><p className="text-lg font-bold text-navy">{title}</p>{children && <p className="mx-auto mt-1 max-w-md text-soft">{children}</p>}{action && <div className="mt-5">{action}</div>}</div>;
}
export function PageHead({ title, desc, actions }: { title: string; desc?: ReactNode; actions?: ReactNode }) {
  useEffect(() => { document.title = `${title} - Jlallah`; }, [title]);
  return <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-2xl md:text-[28px]">{title}</h1>{desc && <p className="mt-1 max-w-2xl text-soft">{desc}</p>}</div>{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</div>;
}
export const Panel = ({ title, children, className, actions }: { title?: string; children: ReactNode; className?: string; actions?: ReactNode }) => (
  <section className={cx('min-w-0 rounded-lg border border-line bg-white p-5', className)}>{title && <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-lg">{title}</h2>{actions}</div>}{children}</section>
);
export function Stats({ items }: { items: [label: string, value: ReactNode][] }) {
  return <div className="overflow-hidden rounded-lg border border-line bg-white"><dl className="-mb-px -mr-px grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">{items.map(([l, v]) => <div key={l} className="border-b border-r border-line px-4 py-3.5"><dt className="text-sm text-soft">{l}</dt><dd className="angka mt-0.5 text-xl font-bold text-navy">{v}</dd></div>)}</dl></div>;
}
export function Pager({ page, total, limit, onPage }: { page: number; total: number; limit: number; onPage: (p: number) => void }) {
  const last = Math.max(1, Math.ceil(total / limit));
  if (last === 1) return <p className="mt-3 text-sm text-soft">{total} data</p>;
  return <nav aria-label="Halaman" className="mt-4 flex items-center justify-between gap-3 text-sm text-soft"><span>{(page - 1) * limit + 1}-{Math.min(total, page * limit)} dari {total}</span><span className="flex gap-2"><Button small variant="garis" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="size-4" />Sebelumnya</Button><Button small variant="garis" disabled={page >= last} onClick={() => onPage(page + 1)}>Berikutnya<ChevronRight className="size-4" /></Button></span></nav>;
}
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} className={cx('m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-lg p-0 text-ink', wide ? 'max-w-4xl' : 'max-w-lg')}>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-white px-5 py-3.5"><h2 id={id} className="text-lg">{title}</h2><button aria-label="Tutup" onClick={onClose} className="grid size-9 place-items-center rounded-md hover:bg-mist"><X className="size-5" /></button></div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

// ---- Pesan singkat dan konfirmasi ----
interface Ask { title: string; body: ReactNode; confirm: string; danger?: boolean }
interface UiCtx { toast: (m: string, bad?: boolean) => void; ask: (a: Ask) => Promise<boolean> }
const Ui = createContext<UiCtx>(null!);
export const useUi = () => useContext(Ui);
export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; m: string; bad?: boolean }[]>([]);
  const [q, setQ] = useState<(Ask & { done: (v: boolean) => void }) | null>(null);
  const n = useRef(0);
  const toast = useCallback((m: string, bad?: boolean) => { const id = ++n.current; setToasts((t) => [...t.slice(-2), { id, m, bad }]); setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), bad ? 7000 : 4000); }, []);
  const ask = useCallback((a: Ask) => new Promise<boolean>((done) => setQ({ ...a, done })), []);
  const end = (v: boolean) => { q?.done(v); setQ(null); };
  return (
    <Ui.Provider value={{ toast, ask }}>
      {children}
      {q && <Modal title={q.title} onClose={() => end(false)}><div className="leading-relaxed">{q.body}</div><div className="mt-6 flex flex-wrap justify-end gap-2"><Button variant="garis" onClick={() => end(false)}>Batal</Button><Button variant={q.danger ? 'bahaya' : 'navy'} onClick={() => end(true)}>{q.confirm}</Button></div></Modal>}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-20 z-50 flex flex-col items-center gap-2 md:bottom-6">{toasts.map((t) => <div key={t.id} className={cx('max-w-md rounded-md px-4 py-3 text-[15px] font-medium text-white shadow-lg', t.bad ? 'bg-merah' : 'bg-navy-3')}>{t.m}</div>)}</div>
    </Ui.Provider>
  );
}
/** Menjalankan aksi dengan status sibuk dan pesan galat otomatis. */
export function useAction() {
  const { toast } = useUi();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, okMsg?: string) => {
    setBusy(true);
    try { await fn(); if (okMsg) toast(okMsg); return true; } catch (e: any) { toast(e.message, true); return false; } finally { setBusy(false); }
  };
  return { busy, run };
}
export const Logo = ({ light }: { light?: boolean }) => (
  <span className={cx('flex items-center gap-2.5 text-xl font-extrabold tracking-[-0.03em]', light ? 'text-white' : 'text-navy')}>
    <svg viewBox="0 0 20 20" className="size-6" aria-hidden="true"><path fill="currentColor" d="M0 0h9v9H0zM0 11h9v9H0zM11 11h9v9h-9z" /><path fill="#f26a1b" d="M11 0h9v9h-9z" /></svg>Jlallah
  </span>
);
