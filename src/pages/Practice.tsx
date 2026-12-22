import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { cx, useLoad } from '../lib/util';
import { Button, Check, Field, Load, PageHead, Panel, useAction } from '../components/ui';
import { LockNotice, minutes, Upsell, useAccess } from '../components/Access';

export default function Practice() {
  const [sp] = useSearchParams();
  const go = useNavigate();
  const { busy, run } = useAction();
  const s = useLoad(() => api.get('/categories'), []);
  const acc = useAccess();
  const a = acc.data;
  const [cat, setCat] = useState(sp.get('kategori') || '');
  const [sub, setSub] = useState(sp.get('sub') || '');
  const [count, setCount] = useState(10);
  const [timed, setTimed] = useState(true);
  useEffect(() => { if (s.data && !cat) setCat(s.data.items.find((c: any) => c.question_count)?.id || ''); }, [s.data, cat]);
  return (
    <>
      <PageHead title="Latihan" desc="Pilih materi dan jumlah soal. Soal yang belum pernah Anda kerjakan didahulukan." />
      <LockNotice a={a} />
      {a && !a.locked && !a.features.practice && <div className="mb-6"><Upsell>{`Latihan tidak termasuk paket ${a.planName}.`}</Upsell></div>}
      <Load state={s.data && !a ? { ...acc, data: undefined } : s}>{(d) => {
        const c = d.items.find((x: any) => x.id === cat);
        const available = c ? (sub ? c.subcategories.find((x: any) => x.id === sub)?.question_count ?? 0 : c.question_count) : 0;
        const max = a.sessionQuestions as number;
        const n = Math.min(count, available, max);
        const options = [...new Set([5, 10, 20, 30, 50, 100].filter((x) => x < max).concat(max))];
        const timedMin = Math.max(1, Math.ceil((n * 55) / 60));
        return (
          <div className="grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
            <div className="space-y-6">
              <Panel title="Kategori"><div className="grid gap-2 sm:grid-cols-3">{d.items.map((x: any) => <button key={x.id} aria-pressed={x.id === cat} disabled={!x.question_count} onClick={() => { setCat(x.id); setSub(''); }} className={cx('rounded-md border-2 p-4 text-left transition-colors disabled:opacity-50', x.id === cat ? 'border-navy bg-navy text-white' : 'border-line hover:border-navy')}><span className="block text-2xl font-extrabold">{x.code}</span><span className="mt-1 block text-sm leading-snug">{x.name}</span><span className={cx('mt-2 block text-sm', x.id === cat ? 'text-white/75' : 'text-soft')}>{x.question_count} soal</span></button>)}</div></Panel>
              {c && <Panel title="Subkategori"><div className="flex flex-wrap gap-2">{[{ id: '', name: 'Semua', question_count: c.question_count }, ...c.subcategories].map((x: any) => <button key={x.id} aria-pressed={x.id === sub} disabled={!x.question_count} onClick={() => setSub(x.id)} className={cx('min-h-10 rounded-md border px-3 text-[15px] font-medium disabled:opacity-45', x.id === sub ? 'border-navy bg-navy text-white' : 'border-line hover:border-navy')}>{x.name} <span className="opacity-70">{x.question_count}</span></button>)}</div></Panel>}
            </div>
            <Panel title="Pengaturan" className="lg:sticky lg:top-6"><div className="space-y-5">
              <Field label="Jumlah soal" hint={`Tersedia ${available} soal. Paket ${a.planName}: maksimal ${max} per sesi.`}><select className="input" value={options.includes(count) ? count : max} onChange={(e) => setCount(+e.target.value)}>{options.map((x) => <option key={x} value={x}>{x} soal</option>)}</select></Field>
              <Check label="Pakai batas waktu" hint={timed ? `${timedMin} menit untuk ${n} soal, setara tempo SKD` : 'Kerjakan tanpa terburu-buru. Waktu tetap dicatat.'} checked={timed} onChange={setTimed} />
              {a.studyRemainingMs !== null && <p className="text-sm text-soft">Sisa waktu belajar {minutes(a.studyRemainingMs)}. Waktu terus berjalan sampai sesi Anda akhiri.</p>}
              <Button variant="utama" className="w-full" busy={busy} disabled={!n || a.locked || !a.features.practice} onClick={() => run(async () => { const r = await api.post('/practice', { categoryId: cat, subcategoryId: sub || null, count: n, timed }); go(`/ujian/${r.attemptId}`); })}>Mulai {n} soal</Button>
            </div></Panel>
          </div>
        );
      }}</Load>
    </>
  );
}
