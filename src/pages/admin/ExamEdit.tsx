import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { api } from '../../lib/api';
import { fromLocalInput, toLocalInput, useDebounced, useLoad } from '../../lib/util';
import { Badge, Button, Check, Field, LinkButton, Notice, PageHead, Panel, Spinner, useUi } from '../../components/ui';

type Sec = { category_id: string; on: boolean; question_count: number; score_correct: number; score_wrong: number; score_empty: number; passing_score: number | null };
function Picker({ picked, onAdd }: { picked: Set<string>; onAdd: (q: any) => void }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const s = useLoad(() => api.get(`/admin/questions?status=terbit&limit=15&q=${encodeURIComponent(dq)}`), [dq]);
  return <div><input aria-label="Cari soal terbit" className="input" type="search" placeholder="Cari soal terbit" value={q} onChange={(e) => setQ(e.target.value)} /><ul className="mt-2 max-h-96 divide-y divide-line overflow-y-auto border border-line">{s.data?.items.map((x: any) => <li key={x.id} className="flex items-center gap-3 px-3 py-2"><span className="min-w-0 flex-1"><b className="text-sm text-navy">{x.code}</b><span className="line-clamp-1 text-[15px]">{x.body || '(soal gambar)'}</span></span><Button small variant="garis" disabled={picked.has(x.id)} onClick={() => onAdd(x)}>{picked.has(x.id) ? 'Terpilih' : 'Pilih'}</Button></li>)}</ul></div>;
}
export default function ExamEdit() {
  const { id } = useParams();
  const isNew = id === 'baru';
  const go = useNavigate();
  const { toast } = useUi();
  const [cats, setCats] = useState<any[]>([]);
  const [f, setF] = useState<any>(null);
  const [secs, setSecs] = useState<Sec[]>([]);
  const [qs, setQs] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    Promise.all([api.get('/categories'), isNew ? null : api.get(`/admin/exams/${id}`)]).then(([c, e]) => {
      setCats(c.items);
      setF(e ?? { title: '', description: '', duration_minutes: 100, status: 'draf', pick_mode: 'acak', shuffle_questions: true, shuffle_options: false, allow_resume: true, max_attempts: 0, review_mode: 'langsung', review_at: null, opens_at: null, closes_at: null });
      setQs(e?.questions || []);
      setSecs(c.items.map((x: any) => { const o = e?.sections.find((y: any) => y.category_id === x.id); return { category_id: x.id, on: !!o, question_count: 10, score_correct: 5, score_wrong: 0, score_empty: 0, passing_score: null, ...o }; }));
    }).catch((e) => setErr(e.message));
  }, [id, isNew]);
  if (!f) return err ? <Notice tone="merah">{err}</Notice> : <Spinner />;
  const manual = f.pick_mode === 'manual';
  const up = (p: any) => setF({ ...f, ...p });
  const sec = (i: number, p: Partial<Sec>) => setSecs(secs.map((s, n) => (n === i ? { ...s, ...p } : s)));
  const n = (v: string) => (v === '' ? 0 : Number(v));
  const on = secs.filter((s) => (manual ? qs.some((q) => q.category === cats.find((c) => c.id === s.category_id)?.code) : s.on));
  const total = manual ? qs.length : on.reduce((a, s) => a + s.question_count, 0);
  const move = (i: number, d: number) => { const l = [...qs]; [l[i], l[i + d]] = [l[i + d], l[i]]; setQs(l); };
  const save = async (status: string) => {
    setBusy(true); setErr('');
    try {
      const b = { ...f, status, sections: on.map(({ on: _, ...s }) => ({ ...s, question_count: manual ? qs.filter((q) => q.category === cats.find((c) => c.id === s.category_id)?.code).length : s.question_count })), question_ids: manual ? qs.map((q) => q.id) : [] };
      await (isNew ? api.post('/admin/exams', b) : api.put(`/admin/exams/${id}`, b));
      toast(status === 'terbit' ? 'Ujian diterbitkan' : 'Ujian disimpan sebagai draf'); go('/admin/ujian');
    } catch (e: any) { setErr(e.message); window.scrollTo(0, 0); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHead title={isNew ? 'Buat ujian' : 'Ubah ujian'} actions={<LinkButton variant="garis" to="/admin/ujian">Kembali</LinkButton>} />
      {err && <div className="mb-5"><Notice tone="merah">{err}</Notice></div>}
      <div className="space-y-6">
        <Panel title="Identitas"><div className="grid gap-4 sm:grid-cols-[2fr_1fr]"><Field label="Judul"><input className="input" value={f.title} onChange={(e) => up({ title: e.target.value })} /></Field><Field label="Durasi (menit)"><input className="input" type="number" min={1} max={600} value={f.duration_minutes} onChange={(e) => up({ duration_minutes: n(e.target.value) })} /></Field><Field label="Deskripsi" className="sm:col-span-2"><textarea className="input" value={f.description} onChange={(e) => up({ description: e.target.value })} /></Field></div></Panel>
        <Panel title="Soal dan penilaian">
          <Field label="Cara memilih soal" className="mb-5 max-w-md"><select className="input" value={f.pick_mode} onChange={(e) => up({ pick_mode: e.target.value })}><option value="acak">Acak dari bank soal, berbeda tiap peserta</option><option value="manual">Pilih soal satu per satu</option></select></Field>
          {manual && <div className="mb-6 grid gap-5 lg:grid-cols-2"><Picker picked={new Set(qs.map((q) => q.id))} onAdd={(q) => setQs([...qs, q])} /><div><p className="mb-2 font-semibold text-navy">{qs.length} soal terpilih</p><ol className="max-h-96 divide-y divide-line overflow-y-auto border border-line">{qs.map((q, i) => <li key={q.id} className="flex items-center gap-2 px-3 py-1.5"><span className="angka w-6 text-sm text-soft">{i + 1}</span><Badge>{q.category}</Badge><span className="min-w-0 flex-1 truncate text-[15px]">{q.body || q.code}</span><button aria-label="Naikkan" disabled={i === 0} onClick={() => move(i, -1)} className="p-1.5 disabled:opacity-30"><ArrowUp className="size-4" /></button><button aria-label="Turunkan" disabled={i === qs.length - 1} onClick={() => move(i, 1)} className="p-1.5 disabled:opacity-30"><ArrowDown className="size-4" /></button><button aria-label="Lepas soal" onClick={() => setQs(qs.filter((x) => x.id !== q.id))} className="p-1.5 text-merah"><X className="size-4" /></button></li>)}{!qs.length && <li className="px-3 py-6 text-center text-soft">Pilih soal dari daftar.</li>}</ol></div></div>}
          <div className="relative overflow-x-auto"><table className="tabel min-w-[760px]"><thead><tr><th>Kategori</th>{!manual && <th>Jumlah soal</th>}<th>Nilai benar</th><th>Nilai salah</th><th>Nilai kosong</th><th>Ambang batas</th></tr></thead><tbody>{secs.map((s, i) => { const c = cats.find((x) => x.id === s.category_id); if (manual && !on.includes(s)) return null; const w = c.scoring_type === 'bobot'; const inp = (k: keyof Sec, label: string, dis = false) => <input aria-label={`${label} ${c.code}`} type="number" step="any" className="input !w-24" disabled={dis || (!manual && !s.on)} value={(s[k] as any) ?? ''} onChange={(e) => sec(i, { [k]: k === 'passing_score' && e.target.value === '' ? null : n(e.target.value) } as any)} />; return (
            <tr key={s.category_id}><td className="!align-middle">{manual ? <b className="text-navy">{c.code}</b> : <label className="flex items-center gap-2 font-bold text-navy"><input type="checkbox" className="size-4 accent-navy" checked={s.on} onChange={(e) => sec(i, { on: e.target.checked })} />{c.code}</label>}{!manual && <span className="block text-soft">{c.question_count} tersedia</span>}</td>{!manual && <td>{inp('question_count', 'Jumlah soal')}</td>}{w ? <td colSpan={2} className="!align-middle text-soft">Memakai bobot tiap pilihan pada soal</td> : <><td>{inp('score_correct', 'Nilai benar')}</td><td>{inp('score_wrong', 'Nilai salah')}</td></>}<td>{inp('score_empty', 'Nilai kosong')}</td><td>{inp('passing_score', 'Ambang batas')}</td></tr>); })}</tbody></table></div>
          <p className="mt-3 text-soft">Total <b className="text-navy">{total} soal</b>{f.duration_minutes > 0 && total > 0 && `, sekitar ${Math.round((f.duration_minutes * 60) / total)} detik per soal`}. Kosongkan ambang batas bila tidak dipakai. Isi nilai salah dengan angka minus untuk pengurangan nilai.</p>
        </Panel>
        <Panel title="Aturan pengerjaan"><div className="grid gap-5 md:grid-cols-2">
          <div className="space-y-4"><Check label="Acak urutan soal" hint="Diacak di dalam kategori masing-masing." checked={f.shuffle_questions} onChange={(v) => up({ shuffle_questions: v })} /><Check label="Acak urutan pilihan" checked={f.shuffle_options} onChange={(v) => up({ shuffle_options: v })} /><Check label="Boleh dilanjutkan" hint="Bila dimatikan, ujian ditutup saat peserta meninggalkan halaman lebih dari 90 detik." checked={f.allow_resume} onChange={(v) => up({ allow_resume: v })} /></div>
          <div className="space-y-4"><Field label="Batas pengerjaan per peserta" hint="0 berarti tanpa batas."><input className="input" type="number" min={0} value={f.max_attempts} onChange={(e) => up({ max_attempts: n(e.target.value) })} /></Field><Field label="Pembahasan"><select className="input" value={f.review_mode} onChange={(e) => up({ review_mode: e.target.value })}><option value="langsung">Dibuka setelah ujian selesai</option><option value="ditunda">Dibuka pada tanggal tertentu</option><option value="disembunyikan">Tidak dibuka</option></select></Field>{f.review_mode === 'ditunda' && <Field label="Pembahasan dibuka"><input className="input" type="datetime-local" value={toLocalInput(f.review_at)} onChange={(e) => up({ review_at: fromLocalInput(e.target.value) })} /></Field>}</div>
          <Field label="Ujian dibuka (opsional)"><input className="input" type="datetime-local" value={toLocalInput(f.opens_at)} onChange={(e) => up({ opens_at: fromLocalInput(e.target.value) })} /></Field><Field label="Ujian ditutup (opsional)"><input className="input" type="datetime-local" value={toLocalInput(f.closes_at)} onChange={(e) => up({ closes_at: fromLocalInput(e.target.value) })} /></Field>
        </div></Panel>
        <div className="flex flex-wrap gap-2"><Button variant="utama" busy={busy} onClick={() => save('terbit')}>{f.status === 'terbit' ? 'Simpan perubahan' : 'Terbitkan ujian'}</Button><Button variant="garis" busy={busy} onClick={() => save('draf')}>Simpan sebagai draf</Button></div>
      </div>
    </>
  );
}
