import { useEffect, useState, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useLoad } from '../../lib/util';
import { Button, Check, Field, Load, Notice, PageHead, Panel, useAction } from '../../components/ui';

const val = (v: string) => (v === '' ? null : Number(v));
/** Durasi disimpan dalam menit; satuan jam hanya cara menampilkan. */
function Duration({ value, onChange, label }: { value: number | null; onChange: (v: number | null) => void; label: string }) {
  const [hour, setHour] = useState(!!value && value % 60 === 0);
  return <span className="flex gap-2"><input aria-label={label} type="number" min={0} step={hour ? 'any' : 1} className="input" value={value === null ? '' : hour ? +(value / 60).toFixed(2) : value} onChange={(e) => { const n = val(e.target.value); onChange(n === null ? null : Math.round(hour ? n * 60 : n)); }} /><select aria-label={`Satuan ${label}`} className="input !w-28" value={hour ? 'j' : 'm'} onChange={(e) => setHour(e.target.value === 'j')}><option value="m">menit</option><option value="j">jam</option></select></span>;
}
const Period = ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => <select aria-label={label} className="input" value={value} onChange={(e) => onChange(e.target.value)}><option value="sesi">Per sesi</option><option value="hari">Per hari (WIB)</option><option value="akun">Akumulasi akun</option></select>;
const Row = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => <div className="grid gap-2 border-t border-line py-4 first:border-0 first:pt-0 sm:grid-cols-[1fr_1.1fr] sm:gap-6"><div><p className="font-semibold text-navy">{label}</p>{hint && <p className="text-sm text-soft">{hint}</p>}</div><div>{children}</div></div>;

function Plan({ p, set, free }: { p: any; set: (x: any) => void; free?: boolean }) {
  const n = free ? 'FREE' : 'PREMIUM';
  return (
    <Panel title={`Paket ${n}`}>
      <Row label="Status paket" hint={free ? 'Bila nonaktif, pengguna FREE tidak bisa memulai sesi belajar.' : 'Bila nonaktif, permintaan baru ditutup. Langganan yang berjalan tetap berlaku.'}><Check label="Aktif" checked={p.is_active} onChange={(v) => set({ is_active: v })} /></Row>
      <Row label="Jumlah soal per sesi" hint="1 sampai 100 soal untuk sekali latihan."><input aria-label={`Jumlah soal per sesi ${n}`} type="number" min={1} max={100} className="input" value={p.session_questions ?? ''} onChange={(e) => set({ session_questions: val(e.target.value) })} /></Row>
      <Row label="Batas kesalahan" hint="0 berarti tanpa batas."><input aria-label={`Batas kesalahan ${n}`} type="number" min={0} className="input" value={p.wrong_limit ?? ''} onChange={(e) => set({ wrong_limit: val(e.target.value) })} /></Row>
      <Row label="Periode penghitungan kesalahan" hint="Per sesi hanya menghentikan sesi itu, tidak mengunci akun."><Period label={`Periode kesalahan ${n}`} value={p.wrong_period} onChange={(v) => set({ wrong_period: v })} />{p.wrong_period === 'sesi' && p.wrong_limit > p.session_questions && <p className="mt-2 text-sm font-medium text-oranye-3">Batas {p.wrong_limit} tidak akan tercapai karena satu sesi hanya {p.session_questions} soal.</p>}</Row>
      <Row label="Durasi belajar" hint="0 berarti tanpa batas."><Duration label={`Durasi belajar ${n}`} value={p.study_minutes} onChange={(v) => set({ study_minutes: v })} /></Row>
      <Row label="Periode durasi belajar"><Period label={`Periode durasi ${n}`} value={p.study_period} onChange={(v) => set({ study_period: v })} /></Row>
      <Row label="Fitur"><div className="space-y-2"><Check label="Latihan" checked={p.feature_practice} onChange={(v) => set({ feature_practice: v })} /><Check label="Simulasi CAT" hint="Jumlah soal mengikuti pengaturan ujian, bukan batas per sesi." checked={p.feature_exam} onChange={(v) => set({ feature_exam: v })} /><Check label="Pembahasan" checked={p.feature_review} onChange={(v) => set({ feature_review: v })} /></div></Row>
    </Panel>
  );
}
export default function LearningConfig() {
  const s = useLoad(() => api.get('/admin/learning-config'), []);
  const [f, setF] = useState<any>(null);
  const { busy, run } = useAction();
  useEffect(() => { if (s.data) setF(structuredClone(s.data)); }, [s.data]);
  const dirty = f && JSON.stringify(f) !== JSON.stringify(s.data);
  const pk = (i: number, p: any) => setF({ ...f, packages: f.packages.map((x: any, n: number) => (n === i ? { ...x, ...p } : x)) });
  const save = () => run(async () => s.setData(await api.put('/admin/learning-config', f)), 'Learning Configuration disimpan');
  return (
    <>
      <PageHead title="Learning Configuration" desc="Aturan paket FREE dan PREMIUM. Batas salah dan sisa jatah langsung mengikuti aturan baru; jumlah soal dan waktu sesi berlaku mulai sesi berikutnya." />
      <Load state={s}>{() => f && <div className="space-y-6 pb-20">
        <Panel title="Pembatasan akun"><div className="grid gap-6 md:grid-cols-2"><Check label="Pembatasan aktif" hint="Bila dimatikan, batas salah dan batas waktu tidak berlaku untuk semua paket. Jumlah soal per sesi tetap berlaku." checked={f.restriction_enabled} onChange={(v) => setF({ ...f, restriction_enabled: v })} /><Field label="Peringatan sebelum waktu habis (menit)"><input type="number" min={0} max={120} className="input" value={f.warn_minutes ?? ''} onChange={(e) => setF({ ...f, warn_minutes: val(e.target.value) })} /></Field></div></Panel>
        <div className="grid items-start gap-6 xl:grid-cols-2"><Plan free p={f.free} set={(x) => setF({ ...f, free: { ...f.free, ...x } })} /><Plan p={f.premium} set={(x) => setF({ ...f, premium: { ...f.premium, ...x } })} /></div>
        <Panel title="Harga dan pembayaran PREMIUM">
          {!f.packages.length && <div className="mb-4"><Notice tone="kuning">Belum ada paket harga. Peserta belum bisa meminta PREMIUM sampai Anda menambahkannya.</Notice></div>}
          <div className="space-y-3">{f.packages.map((p: any, i: number) => <div key={p.id || i} className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_1.3fr_auto]"><Field label="Nama paket"><input className="input" placeholder="1 bulan" value={p.name} onChange={(e) => pk(i, { name: e.target.value })} /></Field><Field label="Masa aktif (hari)"><input className="input" type="number" min={1} value={p.days ?? ''} onChange={(e) => pk(i, { days: val(e.target.value) })} /></Field><Field label="Harga (rupiah)"><input className="input" type="number" min={0} value={p.price ?? ''} onChange={(e) => pk(i, { price: val(e.target.value) })} /></Field><button type="button" aria-label={`Hapus paket ${p.name}`} onClick={() => setF({ ...f, packages: f.packages.filter((_: any, n: number) => n !== i) })} className="grid size-11 place-items-center rounded-md text-merah hover:bg-merah/10"><Trash2 className="size-5" /></button></div>)}</div>
          <Button small variant="garis" className="mt-3" onClick={() => setF({ ...f, packages: [...f.packages, { name: '', days: 30, price: null }] })}><Plus className="size-4" />Tambah paket harga</Button>
          <Field className="mt-5" label="Tujuan pembayaran" hint="Bank, nomor rekening, dan nama pemilik. Tampil kepada peserta yang ingin berlangganan."><textarea className="input min-h-20" value={f.payment_info} onChange={(e) => setF({ ...f, payment_info: e.target.value })} /></Field>
        </Panel>
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white p-4 shadow-lg"><Button variant="utama" busy={busy} disabled={!dirty} onClick={save}>Simpan konfigurasi</Button>{dirty ? <><Button variant="garis" onClick={() => setF(structuredClone(s.data))}>Batalkan perubahan</Button><span className="text-soft">Ada perubahan yang belum disimpan.</span></> : <span className="text-soft">Semua perubahan tersimpan.</span>}</div>
      </div>}</Load>
    </>
  );
}
