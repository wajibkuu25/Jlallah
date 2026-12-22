import { useState } from 'react';
import { api } from '../lib/api';
import { cx, dateTime, dur, useLoad } from '../lib/util';
import { Badge, Button, Field, Load, Notice, PageHead, Panel, useAction, useUi } from '../components/ui';
import { useAccess } from '../components/Access';

export const rupiah = (n: number) => (n === 0 ? 'Gratis' : `Rp${new Intl.NumberFormat('id-ID').format(n)}`);
export const REQ: Record<string, ['kuning' | 'hijau' | 'merah' | 'abu', string]> = { menunggu: ['kuning', 'Menunggu'], disetujui: ['hijau', 'Disetujui'], ditolak: ['merah', 'Ditolak'], dibatalkan: ['abu', 'Dibatalkan'] };
const P: Record<string, string> = { sesi: 'per sesi', hari: 'per hari', akun: 'per akun' };
const rows: [string, (p: any) => string][] = [
  ['Soal per sesi latihan', (p) => `${p.session_questions} soal`],
  ['Waktu belajar', (p) => (p.study_minutes ? `${dur(p.study_minutes * 60000)} ${P[p.study_period]}` : 'Tanpa batas')],
  ['Batas jawaban salah', (p) => (p.wrong_limit ? `${p.wrong_limit} kali ${P[p.wrong_period]}` : 'Tanpa batas')],
  ['Simulasi CAT', (p) => (p.feature_exam ? 'Ya' : 'Tidak')], ['Pembahasan', (p) => (p.feature_review ? 'Ya' : 'Tidak')],
];
export default function Premium() {
  const s = useLoad(() => api.get('/subscription'), []);
  const a = useAccess();
  const { ask } = useUi();
  const { busy, run } = useAction();
  const [pick, setPick] = useState('');
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  return (
    <>
      <PageHead title="PREMIUM" desc={a.data?.plan === 'premium' ? (a.data.exempt ? 'Akun Super Admin sudah punya akses penuh.' : `PREMIUM Anda berlaku sampai ${dateTime(a.data.premiumUntil)}. Perpanjangan disambung setelah tanggal itu.`) : 'Belajar tanpa batasan paket FREE.'} />
      <Load state={s}>{(d) => {
        const waiting = d.requests.find((r: any) => r.status === 'menunggu');
        const chosen = d.packages.find((p: any) => p.id === (pick || d.packages[0]?.id));
        const send = () => run(async () => { const f = new FormData(); f.set('packageId', chosen.id); f.set('senderName', name); f.set('proof', file!); await api.post('/subscription/requests', f); setFile(null); setName(''); await s.reload(); }, 'Permintaan terkirim');
        return <div className="grid items-start gap-6 lg:grid-cols-2">
          <Panel title="Perbandingan paket"><table className="tabel"><thead><tr><th><span className="sr-only">Aturan</span></th><th>FREE</th><th>PREMIUM</th></tr></thead><tbody>{rows.map(([l, f]) => <tr key={l}><td className="text-soft">{l}</td><td>{f(d.plans.free)}</td><td className="font-semibold text-navy">{f(d.plans.premium)}</td></tr>)}</tbody></table></Panel>
          <div className="space-y-6">
            {a.data?.exempt ? null : waiting ? <Panel title="Permintaan Anda sedang diperiksa"><p className="leading-relaxed">{waiting.package_name}, {rupiah(waiting.price)}, dikirim {dateTime(waiting.created_at)}. PREMIUM aktif setelah admin menyetujui bukti transfer.</p><Button small variant="bahaya" className="mt-4" busy={busy} onClick={async () => { if (await ask({ title: 'Batalkan permintaan?', body: 'Bukti transfer dihapus. Anda bisa mengirim permintaan baru.', confirm: 'Batalkan permintaan', danger: true })) await run(async () => { await api.post(`/subscription/requests/${waiting.id}/cancel`); await s.reload(); }); }}>Batalkan permintaan</Button></Panel>
              : !d.open ? <Notice tone="kuning">Pendaftaran PREMIUM belum dibuka. Hubungi admin untuk informasi lebih lanjut.</Notice>
              : <Panel title="Berlangganan"><form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void send(); }}>
                <fieldset><legend className="mb-2 text-sm font-semibold text-navy">Pilih masa aktif</legend><div className="grid gap-2 sm:grid-cols-2">{d.packages.map((p: any) => <label key={p.id} className={cx('cursor-pointer rounded-md border-2 p-4', chosen.id === p.id ? 'border-navy' : 'border-line hover:border-navy/50')}><input type="radio" name="paket" className="sr-only" checked={chosen.id === p.id} onChange={() => setPick(p.id)} /><span className="block font-semibold text-navy">{p.name}</span><span className="angka block text-xl font-bold text-navy">{rupiah(p.price)}</span><span className="text-sm text-soft">{p.days} hari</span></label>)}</div></fieldset>
                <div><p className="text-sm font-semibold text-navy">Transfer {rupiah(chosen.price)} ke</p><p className="mt-1 whitespace-pre-wrap rounded-md bg-mist p-3 font-semibold">{d.paymentInfo}</p></div>
                <Field label="Nama pengirim transfer"><input className="input" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} /></Field>
                <Field label="Bukti transfer" hint="Gambar PNG, JPG, atau WEBP. Maksimal 5 MB."><input type="file" required accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-line file:bg-white file:px-3 file:py-2 file:font-semibold file:text-navy" /></Field>
                <Button type="submit" variant="utama" busy={busy} disabled={!file}>Kirim permintaan</Button></form></Panel>}
            {d.requests.some((r: any) => r.status !== 'menunggu') && <Panel title="Riwayat permintaan"><ul className="divide-y divide-line">{d.requests.filter((r: any) => r.status !== 'menunggu').map((r: any) => <li key={r.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3"><span><b className="font-semibold text-navy">{r.package_name}</b><span className="block text-sm text-soft">{dateTime(r.created_at)}{r.note && `. ${r.note}`}</span></span><Badge tone={REQ[r.status][0]}>{REQ[r.status][1]}</Badge></li>)}</ul></Panel>}
          </div></div>;
      }}</Load>
    </>
  );
}
