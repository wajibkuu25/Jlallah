import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, CloudOff, Flag, LayoutGrid } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { cx } from '../lib/util';
import { Button, LinkButton, Modal, Notice, Spinner } from '../components/ui';
import { Gambar, Rich } from '../components/Rich';
import { Legend, NumberGrid } from '../components/NumberGrid';

interface Q { id: string; position: number; category: string; body: string; media: string[]; options: { id: string; label: string; body: string; mediaId: string | null }[]; optionId: string | null; flagged: boolean }
interface Exam { limitedBy: string | null; id: string; title: string; mode: string; status: string; currentPosition: number; expiresAt: string | null; serverTime: string; questions: Q[] }
interface Pending { answers: Record<string, { optionId: string | null; flagged: boolean }>; visits: { id: string; questionId: string; durationMs: number }[] }
const FLUSH_MS = 10_000;
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16)));

export default function ExamRoom() {
  const { id } = useParams();
  const go = useNavigate();
  const [exam, setExam] = useState<Exam | null>(null);
  const [error, setError] = useState('');
  const [qs, setQs] = useState<Q[]>([]);
  const [i, setI] = useState(0);
  const [left, setLeft] = useState<number | null>(null);
  const [net, setNet] = useState<'ok' | 'saving' | 'offline'>('ok');
  const [sheet, setSheet] = useState(false);
  const [warn, setWarn] = useState(0);
  const [hideWarn, setHideWarn] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [ending, setEnding] = useState('');

  const store = `jlallah.ujian.${id}`;
  const pend = useRef<Pending>({ answers: {}, visits: [] }); // perubahan yang belum diterima server
  const inflight = useRef<Promise<void> | null>(null);
  const seg = useRef<{ q: string; at: number } | null>(null);
  const clock = useRef({ server: 0, perf: 0 });
  const pos = useRef(0);
  const finished = useRef(false);
  const latest = useRef<Q[]>([]);
  latest.current = qs;

  // Jam mengikuti waktu server, jadi mengubah jam perangkat tidak berpengaruh.
  const sync = (t: string) => { clock.current = { server: +new Date(t), perf: performance.now() }; };
  const now = () => clock.current.server + performance.now() - clock.current.perf;
  const persist = () => { try { localStorage.setItem(store, JSON.stringify(pend.current)); } catch { /* penyimpanan penuh atau diblokir */ } };
  const clear = () => { try { localStorage.removeItem(store); } catch { /* abaikan */ } };
  const toResult = useCallback(() => { finished.current = true; clear(); go(`/belajar/hasil/${id}`, { replace: true }); }, [id]); // eslint-disable-line

  /** Menutup potongan waktu soal yang sedang dibuka. */
  const cut = (nextQ?: string) => {
    const t = performance.now();
    if (seg.current && t - seg.current.at >= 50) pend.current.visits.push({ id: uuid(), questionId: seg.current.q, durationMs: Math.round(t - seg.current.at) });
    seg.current = { q: nextQ ?? seg.current?.q ?? '', at: t };
  };
  const body = () => ({ position: pos.current + 1, answers: Object.entries(pend.current.answers).slice(0, 500).map(([questionId, a]) => ({ questionId, ...a })), visits: pend.current.visits.slice(0, 1000) });
  const save = useCallback((): Promise<void> => {
    if (inflight.current) return inflight.current;
    const b = body();
    setNet((n) => (n === 'offline' ? n : 'saving'));
    inflight.current = api.put(`/attempts/${id}/progress`, b).then((r) => {
      if (r.finished) return toResult(); // jatah jawaban salah habis
      sync(r.serverTime);
      const sent = new Set(b.visits.map((v) => v.id));
      pend.current.visits = pend.current.visits.filter((v) => !sent.has(v.id));
      for (const a of b.answers) { const p = pend.current.answers[a.questionId]; if (p && p.optionId === a.optionId && p.flagged === a.flagged) delete pend.current.answers[a.questionId]; }
      persist(); setNet('ok');
    }).catch((e: ApiError) => { if (e.code === 'finished' || e.status === 404) toResult(); else { persist(); setNet('offline'); } }).finally(() => { inflight.current = null; });
    return inflight.current;
  }, [id, toResult]); // eslint-disable-line

  useEffect(() => {
    let dead = false;
    api.get('/me/access').then((a) => !dead && setWarn(a.warnMinutes)).catch(() => {});
    finished.current = false;
    api.get<Exam>(`/attempts/${id}`).then((e) => {
      if (dead) return;
      if (e.status === 'selesai') return toResult();
      sync(e.serverTime);
      try { const p = JSON.parse(localStorage.getItem(store) || 'null'); if (p?.answers && Array.isArray(p.visits)) pend.current = p; } catch { /* abaikan */ }
      const known = new Set(e.questions.map((q) => q.id));
      for (const k of Object.keys(pend.current.answers)) if (!known.has(k)) delete pend.current.answers[k];
      setQs(e.questions.map((q) => ({ ...q, ...(pend.current.answers[q.id] || {}) })));
      const p = Math.min(Math.max(0, e.currentPosition - 1), e.questions.length - 1);
      pos.current = p; setI(p);
      seg.current = { q: e.questions[p].id, at: performance.now() };
      if (e.expiresAt) setLeft(+new Date(e.expiresAt) - now());
      setExam(e);
      document.title = `${e.title} - Jlallah`;
    }).catch((e) => !dead && setError(e.message));
    return () => { dead = true; };
  }, [id]); // eslint-disable-line

  const finish = useCallback(async (auto: boolean) => {
    if (finished.current) return;
    finished.current = true;
    setConfirm(false);
    setEnding(auto ? (exam?.limitedBy ? 'Waktu belajar habis.' : 'Waktu habis.') + ' Mengumpulkan jawaban' : 'Mengumpulkan jawaban');
    cut();
    if (inflight.current) await inflight.current;
    for (let n = 0; ; n++) {
      try { await api.post(`/attempts/${id}/finish`, body()); return toResult(); } catch (e: any) {
        if (e.code === 'finished' || e.status === 404) return toResult();
        persist();
        setEnding(e.status === 0 ? 'Koneksi terputus. Jawaban aman di perangkat ini, mencoba mengirim lagi' : 'Server belum menjawab, mencoba lagi');
        await new Promise((r) => setTimeout(r, Math.min(10_000, 1500 * (n + 1))));
      }
    }
  }, [id, toResult, exam]); // eslint-disable-line

  useEffect(() => {
    if (!exam) return;
    const tick = setInterval(() => { if (!exam.expiresAt) return; const l = +new Date(exam.expiresAt) - now(); setLeft(l); if (l <= 0) void finish(true); }, 250);
    const flush = setInterval(() => { if (!finished.current) { cut(); void save(); } }, FLUSH_MS);
    const vis = () => { if (finished.current) return; cut(); persist(); void save(); };
    const online = () => void save();
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('pagehide', vis);
    window.addEventListener('online', online);
    return () => { clearInterval(tick); clearInterval(flush); document.removeEventListener('visibilitychange', vis); window.removeEventListener('pagehide', vis); window.removeEventListener('online', online); if (!finished.current) vis(); };
  }, [exam, finish, save]);

  const debounce = useRef<ReturnType<typeof setTimeout>>(undefined);
  const update = (patch: Partial<Pick<Q, 'optionId' | 'flagged'>>) => {
    const n = { ...latest.current[pos.current], ...patch };
    setQs((l) => l.map((q) => (q.id === n.id ? n : q)));
    pend.current.answers[n.id] = { optionId: n.optionId, flagged: n.flagged };
    persist();
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => { if (!finished.current) void save(); }, 400);
  };
  const open = useCallback((n: number) => {
    const q = latest.current[n];
    if (!q || n === pos.current) return setSheet(false);
    cut(q.id); pos.current = n; setI(n); setSheet(false);
    document.getElementById('soal')?.scrollTo(0, 0); window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!exam || sheet || confirm || ending || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowRight') open(pos.current + 1);
      else if (e.key === 'ArrowLeft') open(pos.current - 1);
      else { const o = latest.current[pos.current]?.options.find((x) => x.label.toLowerCase() === e.key.toLowerCase()); if (o) update({ optionId: o.id }); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const groups = useMemo(() => { const g: { c: string; from: number; items: Q[] }[] = []; qs.forEach((q, n) => { const l = g.at(-1); if (l && l.c === q.category) l.items.push(q); else g.push({ c: q.category, from: n, items: [q] }); }); return g; }, [qs]);

  if (error) return <div className="mx-auto max-w-lg space-y-5 p-6 pt-24"><Notice tone="merah">{error}</Notice><LinkButton to="/belajar">Kembali ke beranda</LinkButton></div>;
  if (ending) return <div className="grid min-h-dvh place-items-center p-6"><Spinner label={ending} /></div>;
  if (!exam) return <div className="grid min-h-dvh place-items-center"><Spinner label="Menyiapkan soal" /></div>;
  const q = qs[i];
  const answered = qs.filter((x) => x.optionId).length, flagged = qs.filter((x) => x.flagged).length;
  const s = left === null ? 0 : Math.max(0, Math.ceil(left / 1000));
  const time = `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const grid = <div className="space-y-5">{groups.map((g) => <div key={g.from}><p className="mb-2 flex justify-between text-sm"><span className="font-bold text-navy">{g.c}</span><span className="angka text-soft">{g.items.filter((x) => x.optionId).length}/{g.items.length}</span></p><NumberGrid items={g.items.map((x) => ({ answered: !!x.optionId, flagged: x.flagged }))} offset={g.from} active={i} onPick={open} /></div>)}<div className="border-t border-line pt-4"><Legend /></div></div>;

  return (
    <div className="flex min-h-dvh flex-col bg-white lg:h-dvh lg:overflow-hidden">
      <header className="sticky top-0 z-20 bg-navy text-white">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 lg:px-6">
          <div className="min-w-0"><p className="truncate font-bold">{exam.title}</p><p className={cx('flex items-center gap-1.5 text-sm', net === 'offline' ? 'font-semibold text-oranye-2' : 'text-white/70')} aria-live="polite">{net === 'offline' ? <><CloudOff className="size-4 shrink-0" />Belum terkirim</> : net === 'saving' ? 'Menyimpan...' : 'Jawaban tersimpan'}</p></div>
          <div className="flex shrink-0 items-center gap-3">
            {left !== null && <div role="timer" aria-label="Sisa waktu" className={cx('angka rounded px-3 py-1.5 text-xl font-extrabold', s <= 60 ? 'bg-merah text-white' : s <= 300 ? 'bg-kuning text-navy-3' : 'bg-white text-navy')}>{time}</div>}
            <Button variant="utama" small onClick={() => setConfirm(true)}>Akhiri ujian</Button>
          </div>
        </div>
      </header>
      {left !== null && left > 0 && left <= warn * 60_000 && !hideWarn && <div role="alert" className="flex items-center justify-between gap-3 bg-kuning px-4 py-2 text-[15px] font-semibold text-navy-3 lg:px-6"><span>{exam.limitedBy ? 'Waktu belajar Anda' : 'Waktu ujian'} hampir habis. Sesi ditutup otomatis dan jawaban tetap dinilai.</span><button className="shrink-0 underline" onClick={() => setHideWarn(true)}>Tutup</button></div>}
      <div className="grid min-h-0 flex-1 lg:grid-cols-[1fr_21rem]">
        <main id="soal" className="min-h-0 overflow-y-auto px-4 pb-28 pt-5 lg:px-10 lg:pb-8 lg:pt-8"><div className="mx-auto max-w-3xl">
          <div className="flex items-center justify-between gap-3"><h1 className="text-lg">Soal {i + 1} <span className="font-medium text-soft">dari {qs.length}, {q.category}</span></h1>{q.flagged && <span className="flex items-center gap-1.5 rounded bg-kuning px-2 py-1 text-sm font-bold text-navy-3"><Flag className="size-3.5" />Ditandai</span>}</div>
          {q.body && <Rich text={q.body} className="mt-4 text-[19px] leading-relaxed" />}
          {q.media.length > 0 && <div className="mt-4 flex flex-wrap gap-3">{q.media.map((m) => <Gambar key={m} id={m} alt={`Gambar soal ${i + 1}`} />)}</div>}
          <div role="radiogroup" aria-label="Pilihan jawaban" className="mt-6 space-y-2.5">{q.options.map((o) => { const on = q.optionId === o.id; return (
            <div key={o.id} role="radio" aria-checked={on} tabIndex={0} onClick={() => update({ optionId: o.id })} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); update({ optionId: o.id }); } }} className={cx('flex min-h-14 cursor-pointer items-center gap-4 rounded-md border-2 px-4 py-2.5 transition-colors', on ? 'border-biru bg-biru/8' : 'border-line hover:border-navy/50')}>
              <span className={cx('grid size-9 shrink-0 place-items-center rounded-full border-2 font-bold', on ? 'border-biru bg-biru text-white' : 'border-line text-soft')}>{o.label}</span>
              <div className="min-w-0 space-y-2">{o.body && <Rich text={o.body} className="text-[17px] leading-snug" />}{o.mediaId && <Gambar pick id={o.mediaId} alt={`Pilihan ${o.label}`} />}</div></div>); })}</div>
          {q.optionId && <button className="mt-3 text-sm font-semibold text-soft underline underline-offset-2 hover:text-navy" onClick={() => update({ optionId: null })}>Kosongkan jawaban</button>}
        </div></main>
        <aside className="hidden min-h-0 overflow-y-auto border-l border-line bg-mist p-5 lg:block"><p className="mb-5 text-soft"><b className="angka text-navy">{answered}</b> dari {qs.length} soal dijawab</p>{grid}</aside>
      </div>
      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:static"><div className="mx-auto flex items-center justify-between gap-2 px-3 py-2.5 lg:px-10">
        <Button variant="garis" className="px-3 sm:px-5" disabled={i === 0} onClick={() => open(i - 1)}><ChevronLeft className="size-5" /><span className="sr-only sm:not-sr-only">Sebelumnya</span></Button>
        <div className="flex gap-2"><Button variant="garis" className={cx('px-3 sm:px-5', q.flagged && 'border-kuning bg-kuning/25')} aria-pressed={q.flagged} onClick={() => update({ flagged: !q.flagged })}><Flag className="size-[18px]" />{q.flagged ? 'Hapus tanda' : 'Tandai'}</Button><Button variant="garis" className="px-3 lg:hidden" onClick={() => setSheet(true)}><LayoutGrid className="size-[18px]" /><span className="angka">{answered}/{qs.length}</span></Button></div>
        {i < qs.length - 1 ? <Button className="px-3 sm:px-5" onClick={() => open(i + 1)}><span className="sr-only sm:not-sr-only">Berikutnya</span><ChevronRight className="size-5" /></Button> : <Button variant="utama" className="px-4" onClick={() => setConfirm(true)}>Akhiri</Button>}
      </div></footer>
      {sheet && <Modal title={`${answered} dari ${qs.length} dijawab`} onClose={() => setSheet(false)}>{grid}<Button variant="utama" className="mt-6 w-full" onClick={() => { setSheet(false); setConfirm(true); }}>Akhiri ujian</Button></Modal>}
      {confirm && <Modal title="Akhiri ujian sekarang?" onClose={() => setConfirm(false)}><dl className="angka grid grid-cols-3 gap-px overflow-hidden rounded-md border border-line bg-line text-center">{[['Dijawab', answered], ['Belum dijawab', qs.length - answered], ['Ditandai', flagged]].map(([l, v]) => <div key={l} className="bg-white px-2 py-3"><dd className="text-2xl font-extrabold text-navy">{v}</dd><dt className="text-sm text-soft">{l}</dt></div>)}</dl><p className="mt-4 leading-relaxed">{left !== null && <>Sisa waktu <b className="angka">{time}</b>. </>}Setelah diakhiri, jawaban tidak bisa diubah lagi.</p><div className="mt-6 flex flex-wrap justify-end gap-2"><Button variant="garis" onClick={() => setConfirm(false)}>Kembali ke soal</Button><Button variant="utama" onClick={() => void finish(false)}>Akhiri ujian</Button></div></Modal>}
    </div>
  );
}
