import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { api } from '../../lib/api';
import { cx, dateTime, useLoad } from '../../lib/util';
import { Badge, Button, LinkButton, Load, Modal, Notice, PageHead, Pager, Panel, Spinner, useAction, useUi } from '../../components/ui';
import { Gambar, Rich } from '../../components/Rich';
import { DraftForm, type Draft } from '../../components/DraftForm';

const ST: Record<string, ['kuning' | 'hijau' | 'abu', string]> = { preview: ['kuning', 'Menunggu konfirmasi'], confirmed: ['hijau', 'Sudah diimpor'], cancelled: ['abu', 'Dibatalkan'] };
function Start() {
  const go = useNavigate();
  const { busy, run } = useAction();
  const xls = useRef<HTMLInputElement>(null), doc = useRef<HTMLInputElement>(null);
  const [images, setImages] = useState<File[]>([]);
  const jobs = useLoad(() => api.get('/admin/imports'), []);
  const send = (f?: File) => f && run(async () => {
    const d = new FormData();
    if (/\.xlsx$/i.test(f.name)) images.forEach((x) => d.append('images', x));
    d.append('file', f);
    go(`/admin/import/${(await api.post('/admin/imports', d)).id}`);
  }).finally(() => { for (const r of [xls, doc]) if (r.current) r.current.value = ''; });
  const dl = (k: string, n: string) => run(() => api.download(`/admin/templates/${k}`, n));
  return (
    <>
      <PageHead title="Import soal" desc="Unggah berkas, periksa hasil bacanya, lalu konfirmasi. Soal baru masuk ke bank soal setelah Anda konfirmasi." />
      {busy && <div className="mb-4"><Spinner label="Memproses berkas" /></div>}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel title="Excel (.xlsx)"><p className="mb-4 text-soft">Satu baris untuk satu soal. Cocok untuk soal dalam jumlah banyak.</p>
          <div className="flex flex-wrap gap-2"><Button variant="utama" disabled={busy} onClick={() => xls.current?.click()}><FileSpreadsheet className="size-[18px]" />Import Excel</Button><Button variant="garis" disabled={busy} onClick={() => dl('excel', 'Template_Soal_Jlallah.xlsx')}><Download className="size-[18px]" />Download Template Excel</Button></div>
          <input ref={xls} hidden type="file" accept=".xlsx" onChange={(e) => void send(e.target.files?.[0])} />
          <label className="mt-5 block border-t border-line pt-4"><span className="text-sm font-semibold text-navy">Gambar pendamping (opsional)</span><span className="mb-2 block text-sm text-soft">Pilih ini dulu bila kolom gambar di Excel berisi nama berkas, bukan gambar yang ditempel.</span><input type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={(e) => setImages([...(e.target.files || [])])} className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-line file:bg-white file:px-3 file:py-2 file:font-semibold file:text-navy" /></label></Panel>
        <Panel title="Word (.docx)"><p className="mb-4 text-soft">Setiap soal diawali baris "SOAL 001". Gambar bisa disisipkan langsung di dokumen.</p>
          <div className="flex flex-wrap gap-2"><Button variant="utama" disabled={busy} onClick={() => doc.current?.click()}><FileText className="size-[18px]" />Import Word</Button><Button variant="garis" disabled={busy} onClick={() => dl('word', 'Template_Soal_Jlallah.docx')}><Download className="size-[18px]" />Download Template Word</Button></div>
          <input ref={doc} hidden type="file" accept=".docx" onChange={(e) => void send(e.target.files?.[0])} />
          <p className="mt-5 border-t border-line pt-4 text-sm text-soft">Rumus Equation bawaan Word tidak bisa dibaca. Tulis rumus sebagai LaTeX di antara tanda dolar, atau tempel sebagai gambar.</p></Panel>
      </div>
      {!!jobs.data?.items.length && <Panel title="Riwayat import" className="mt-6"><div className="relative overflow-x-auto"><table className="tabel"><thead><tr><th>Berkas</th><th>Waktu</th><th>Soal</th><th>Status</th></tr></thead><tbody>{jobs.data.items.map((j: any) => <tr key={j.id}><td><Link to={`/admin/import/${j.id}`} className="font-semibold text-navy hover:underline">{j.filename}</Link></td><td className="whitespace-nowrap text-soft">{dateTime(j.created_at)}</td><td>{j.status === 'confirmed' ? `${j.imported_count} dari ${j.total}` : j.total}</td><td><Badge tone={ST[j.status][0]}>{ST[j.status][1]}</Badge></td></tr>)}</tbody></table></div></Panel>}
    </>
  );
}
const SIZE = 25;
function Preview({ id }: { id: string }) {
  const go = useNavigate();
  const s = useLoad(() => api.get(`/admin/imports/${id}`), [id]);
  const cats = useLoad(() => api.get('/categories'), []);
  const { ask, toast } = useUi();
  const { busy, run } = useAction();
  const [f, setF] = useState('semua');
  const [page, setPage] = useState(1);
  const [publish, setPublish] = useState('sesuai');
  const [edit, setEdit] = useState<{ i: number; d: Draft } | null>(null);
  const rows: any[] = s.data?.rows || [];
  const g = useMemo(() => { const a = rows.map((r, i) => ({ ...r, i })); return { semua: a, siap: a.filter((r) => !r.errors.length && r.include), salah: a.filter((r) => r.errors.length), duplikat: a.filter((r) => r.duplicate) } as Record<string, any[]>; }, [rows]);
  const put = (i: number, b: any) => run(async () => s.setData(await api.put(`/admin/imports/${id}/rows/${i}`, b)));
  const open = s.data?.status === 'preview';
  const ready = g.siap.length;
  return (
    <>
      <PageHead title="Periksa hasil import" desc={s.data?.filename} actions={<LinkButton variant="garis" to="/admin/import">Kembali</LinkButton>} />
      <Load state={s}>{(d) => <div className="space-y-5">
        {!open && <Notice tone={d.status === 'confirmed' ? 'hijau' : 'kuning'}>{d.status === 'confirmed' ? `${d.importedCount} soal dari berkas ini sudah masuk ke bank soal.` : 'Import ini dibatalkan.'}</Notice>}
        {d.warnings.map((w: string) => <Notice key={w} tone="kuning">{w}</Notice>)}
        {open && <Panel className="sticky top-2 z-10"><div className="flex flex-wrap items-center justify-between gap-4"><p><b className="angka text-xl text-navy">{ready}</b> soal siap diimpor{g.salah.length > 0 && <>, <b className="text-merah">{g.salah.length} perlu diperbaiki</b></>}{g.duplikat.length > 0 && <>, {g.duplikat.length} duplikat</>}</p>
          <div className="flex flex-wrap items-center gap-2"><select aria-label="Status setelah import" className="input !w-auto" value={publish} onChange={(e) => setPublish(e.target.value)}><option value="sesuai">Status sesuai berkas</option><option value="draf">Simpan sebagai draf</option><option value="terbit">Langsung terbit</option></select>
            <Button variant="bahaya" disabled={busy} onClick={async () => { if (await ask({ title: 'Batalkan import ini?', body: 'Hasil baca berkas dihapus. Bank soal tidak berubah.', confirm: 'Batalkan import', danger: true })) await run(async () => { await api.post(`/admin/imports/${id}/cancel`); go('/admin/import'); }); }}>Batalkan</Button>
            <Button variant="utama" busy={busy} disabled={!ready} onClick={() => run(async () => { const r = await api.post(`/admin/imports/${id}/confirm`, { publish }); toast(`${r.imported} soal masuk ke bank soal`); go('/admin/soal'); })}>Import {ready} soal</Button></div></div></Panel>}
        <div className="flex flex-wrap gap-2">{[['semua', 'Semua'], ['siap', 'Siap'], ['salah', 'Perlu diperbaiki'], ['duplikat', 'Duplikat']].map(([k, l]) => <button key={k} aria-pressed={f === k} onClick={() => { setF(k); setPage(1); }} className={cx('min-h-10 rounded-md border px-3 text-[15px] font-semibold', f === k ? 'border-navy bg-navy text-white' : 'border-line bg-white hover:border-navy')}>{l} {g[k].length}</button>)}</div>
        <div className="space-y-3">{g[f].slice((page - 1) * SIZE, page * SIZE).map((r) => (
          <article key={r.i} className={cx('rounded-lg border bg-white p-4', r.errors.length ? 'border-merah/50' : 'border-line', !r.include && 'opacity-70')}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">{open && <input type="checkbox" aria-label={`Ikutkan ${r.source}`} className="size-4 accent-navy" disabled={busy || r.errors.length > 0} checked={r.include && !r.errors.length} onChange={(e) => put(r.i, { include: e.target.checked })} />}<b className="text-navy">{r.source}</b><span className="text-sm text-soft">{[r.draft.code, r.draft.category, r.draft.subcategory].filter(Boolean).join(', ')}</span>{r.errors.length > 0 ? <Badge tone="merah">Perlu diperbaiki</Badge> : r.duplicate ? <Badge tone="kuning">Duplikat</Badge> : <Badge tone="hijau">Siap</Badge>}{open && <Button small variant="garis" className="ml-auto" onClick={() => setEdit({ i: r.i, d: r.draft })}>Perbaiki</Button>}</div>
            {(r.errors.length > 0 || r.notes.length > 0 || r.duplicate) && <ul className="mt-2 list-disc pl-5 text-[15px]">{r.errors.map((e: string) => <li key={e} className="text-merah">{e}</li>)}{r.duplicate && <li>{r.duplicate}. Centang bila tetap ingin diimpor.</li>}{r.notes.map((e: string) => <li key={e} className="text-soft">{e}</li>)}</ul>}
            {r.draft.body && <Rich text={r.draft.body} className="mt-3" />}{r.draft.questionMedia.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{r.draft.questionMedia.map((m: string) => <Gambar small key={m} id={m} alt="Gambar soal" />)}</div>}
            <ul className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">{r.draft.options.filter((o: any) => o.body || o.mediaId).map((o: any) => <li key={o.label} className={cx('flex items-start gap-2', r.draft.answer === o.label && 'font-semibold text-hijau')}><b>{o.label}.</b>{o.body && <Rich text={o.body} />}{o.mediaId && <Gambar small id={o.mediaId} alt={`Pilihan ${o.label}`} />}{o.weight !== null && <span className="text-sm text-soft">({o.weight} poin)</span>}</li>)}</ul>
            {(r.draft.explanation || r.draft.explanationMedia.length > 0) && <details className="mt-3"><summary className="text-sm font-semibold text-navy">Pembahasan</summary><Rich text={r.draft.explanation} className="mt-2" />{r.draft.explanationMedia.map((m: string) => <Gambar small key={m} id={m} alt="Gambar pembahasan" />)}</details>}
          </article>))}{!g[f].length && <p className="text-soft">Tidak ada soal di kelompok ini.</p>}</div>
        {g[f].length > SIZE && <Pager page={page} total={g[f].length} limit={SIZE} onPage={(p) => { setPage(p); window.scrollTo(0, 0); }} />}
      </div>}</Load>
      {edit && cats.data && <Modal wide title={`Perbaiki ${rows[edit.i].source}`} onClose={() => setEdit(null)}><DraftForm d={edit.d} set={(d) => setEdit({ ...edit, d })} cats={cats.data.items} /><div className="mt-6 flex justify-end gap-2"><Button variant="garis" onClick={() => setEdit(null)}>Batal</Button><Button variant="utama" busy={busy} onClick={async () => { if (await put(edit.i, { draft: edit.d })) setEdit(null); }}>Simpan perbaikan</Button></div></Modal>}
    </>
  );
}
export default function Import() { const { id } = useParams(); return id ? <Preview key={id} id={id} /> : <Start />; }
