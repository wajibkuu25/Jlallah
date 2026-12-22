import { useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { api } from '../lib/api';
import { cx } from '../lib/util';
import { Button, Field, useUi } from './ui';
import { Gambar, Rich } from './Rich';

export const emptyDraft = () => ({ code: '', category: '', subcategory: '', type: 'teks', body: '', options: 'ABCDE'.split('').map((label) => ({ label, body: '', mediaId: null as string | null, weight: null as number | null })), answer: '', explanation: '', questionMedia: [] as string[], explanationMedia: [] as string[], difficulty: 'sedang', status: 'draf' });
export type Draft = ReturnType<typeof emptyDraft>;

function Upload({ onDone, label }: { onDone: (id: string) => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const { toast } = useUi();
  const [busy, setBusy] = useState(false);
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try { const d = new FormData(); d.set('file', f); onDone((await api.post('/admin/media', d)).id); } catch (e: any) { toast(e.message, true); } finally { setBusy(false); if (ref.current) ref.current.value = ''; }
  };
  return <><input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void pick(e.target.files?.[0])} /><Button small variant="garis" busy={busy} onClick={() => ref.current?.click()}><ImagePlus className="size-4" />{label}</Button></>;
}
const Thumbs = ({ ids, onRemove, alt }: { ids: string[]; onRemove: (id: string) => void; alt: string }) => <>{ids.map((m) => <span key={m} className="relative inline-block"><Gambar small id={m} alt={alt} /><button type="button" aria-label={`Hapus ${alt}`} onClick={() => onRemove(m)} className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full bg-merah text-white"><X className="size-3.5" /></button></span>)}</>;

/** Form soal yang sama dipakai di bank soal dan perbaikan hasil import. */
export function DraftForm({ d, set, cats }: { d: Draft; set: (d: Draft) => void; cats: any[] }) {
  const c = cats.find((x) => x.code === d.category);
  const weighted = c?.scoring_type === 'bobot';
  const opt = (i: number, p: Partial<Draft['options'][0]>) => set({ ...d, options: d.options.map((o, n) => (n === i ? { ...o, ...p } : o)) });
  const math = (d.body + d.explanation + d.options.map((o) => o.body).join('')).includes('$');
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Kategori"><select className="input" value={c ? d.category : ''} onChange={(e) => set({ ...d, category: e.target.value, subcategory: '' })}><option value="">Pilih kategori</option>{cats.map((x) => <option key={x.id} value={x.code}>{x.code}, {x.name}</option>)}</select></Field>
        <Field label="Subkategori"><select className="input" disabled={!c} value={c?.subcategories.find((s: any) => s.name.toLowerCase() === d.subcategory.toLowerCase())?.name ?? ''} onChange={(e) => set({ ...d, subcategory: e.target.value })}><option value="">Tanpa subkategori</option>{c?.subcategories.map((s: any) => <option key={s.id}>{s.name}</option>)}</select></Field>
        <Field label="Kode soal"><input className="input" placeholder="Dibuat otomatis" value={d.code} onChange={(e) => set({ ...d, code: e.target.value })} /></Field>
      </div>
      <Field label="Pertanyaan" hint={<>Tulis rumus di antara tanda dolar, misalnya <code>$\frac{'{1}{2}'}$</code>.</>}><textarea className="input font-soal min-h-28" value={d.body} onChange={(e) => set({ ...d, body: e.target.value })} /></Field>
      <div className="flex flex-wrap items-center gap-3"><Thumbs ids={d.questionMedia} alt="gambar soal" onRemove={(m) => { const questionMedia = d.questionMedia.filter((x) => x !== m); set({ ...d, questionMedia, type: questionMedia.length ? 'gambar' : 'teks' }); }} /><Upload label="Tambah gambar soal" onDone={(m) => set({ ...d, questionMedia: [...d.questionMedia, m], type: 'gambar' })} />{d.type === 'gambar' && !d.questionMedia.length && <Button small variant="polos" onClick={() => set({ ...d, type: 'teks' })}>Ini soal teks, tanpa gambar</Button>}</div>
      <fieldset><legend className="mb-2 text-sm font-semibold text-navy">Pilihan jawaban</legend>
        <p className="mb-3 text-sm text-soft">{weighted ? 'Isi bobot nilai untuk setiap pilihan, misalnya 1 sampai 5.' : 'Tekan huruf untuk menandai kunci jawaban.'}</p>
        <div className="space-y-2">{d.options.map((o, i) => { const key = !weighted && d.answer === o.label; return (
          <div key={o.label} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            {weighted ? <b className="grid size-10 shrink-0 place-items-center text-navy">{o.label}</b> : <button type="button" aria-pressed={key} aria-label={`Jadikan ${o.label} kunci jawaban`} onClick={() => set({ ...d, answer: o.label })} className={cx('grid size-10 shrink-0 place-items-center rounded-full border-2 font-bold', key ? 'border-hijau bg-hijau text-white' : 'border-line hover:border-navy')}>{o.label}</button>}
            <input aria-label={`Teks pilihan ${o.label}`} className="input font-soal min-w-0 flex-1" value={o.body} onChange={(e) => opt(i, { body: e.target.value })} />
            {weighted && <input aria-label={`Bobot ${o.label}`} placeholder="Bobot" type="number" step="any" className="input !w-24" value={o.weight ?? ''} onChange={(e) => opt(i, { weight: e.target.value === '' ? null : +e.target.value })} />}
            {o.mediaId ? <Thumbs ids={[o.mediaId]} alt={`gambar pilihan ${o.label}`} onRemove={() => opt(i, { mediaId: null })} /> : <Upload label="Gambar" onDone={(m) => opt(i, { mediaId: m })} />}
          </div>); })}</div></fieldset>
      <Field label="Pembahasan"><textarea className="input font-soal min-h-24" value={d.explanation} onChange={(e) => set({ ...d, explanation: e.target.value })} /></Field>
      <div className="flex flex-wrap items-center gap-3"><Thumbs ids={d.explanationMedia} alt="gambar pembahasan" onRemove={(m) => set({ ...d, explanationMedia: d.explanationMedia.filter((x) => x !== m) })} /><Upload label="Tambah gambar pembahasan" onDone={(m) => set({ ...d, explanationMedia: [...d.explanationMedia, m] })} /></div>
      {math && <div className="rounded-md border border-line bg-mist p-4"><p className="mb-2 text-sm font-semibold text-navy">Pratinjau rumus</p><Rich text={d.body} />{d.options.filter((o) => o.body).map((o) => <div key={o.label} className="mt-1 flex gap-2"><b>{o.label}.</b><Rich text={o.body} /></div>)}{d.explanation && <Rich text={d.explanation} className="mt-3 border-t border-line pt-3" />}</div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tingkat kesulitan"><select className="input" value={d.difficulty} onChange={(e) => set({ ...d, difficulty: e.target.value })}><option value="mudah">Mudah</option><option value="sedang">Sedang</option><option value="sulit">Sulit</option></select></Field>
        <Field label="Status"><select className="input" value={d.status} onChange={(e) => set({ ...d, status: e.target.value })}><option value="draf">Draf, belum dipakai di ujian</option><option value="terbit">Terbit, bisa dikerjakan peserta</option></select></Field>
      </div>
    </div>
  );
}
