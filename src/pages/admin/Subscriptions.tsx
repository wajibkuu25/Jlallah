import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { dateTime, useLoad } from '../../lib/util';
import { Badge, Button, Empty, Field, LinkButton, Load, Modal, PageHead, Pager, Panel, Spinner, useAction, useUi } from '../../components/ui';
import { REQ, rupiah } from '../Premium';

/** Bukti transfer memuat data pribadi, jadi hanya bisa dibuka lewat API dengan token admin. */
function Proof({ id }: { id: string }) {
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { let u = ''; api.blob(`/admin/subscription-requests/${id}/proof`).then((b) => { u = URL.createObjectURL(b); setUrl(u); }).catch((e) => setErr(e.message)); return () => { if (u) URL.revokeObjectURL(u); }; }, [id]);
  return err ? <p className="text-merah">{err}</p> : url ? <img src={url} alt="Bukti transfer" className="mx-auto max-h-[55vh] w-auto max-w-full rounded border border-line object-contain" /> : <Spinner />;
}
export default function Subscriptions() {
  const [status, setStatus] = useState('menunggu');
  const [page, setPage] = useState(1);
  const s = useLoad(() => api.get(`/admin/subscription-requests?page=${page}&status=${status}`), [page, status]);
  const [r, setR] = useState<any>(null);
  const [note, setNote] = useState('');
  const { busy, run } = useAction();
  const { ask } = useUi();
  const act = async (a: 'approve' | 'reject') => {
    if (a === 'approve' && !(await ask({ title: `Aktifkan PREMIUM untuk ${r.name}?`, body: `Pastikan ${rupiah(r.price)} sudah masuk ke rekening Anda. Masa aktif ${r.days} hari mulai berjalan sekarang.`, confirm: 'Setujui' }))) return;
    if (await run(() => api.post(`/admin/subscription-requests/${r.id}/${a}`, { note }), a === 'approve' ? 'PREMIUM diaktifkan' : 'Permintaan ditolak')) { setR(null); void s.reload(); }
  };
  return (
    <>
      <PageHead title="Langganan" desc="Periksa bukti transfer, lalu setujui atau tolak." actions={<LinkButton variant="garis" to="/admin/konfigurasi">Atur harga</LinkButton>} />
      <Panel><select aria-label="Status" className="input mb-4 max-w-xs" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="menunggu">Menunggu persetujuan</option><option value="semua">Semua permintaan</option></select>
        <Load state={s}>{(d) => d.total === 0 ? <Empty title={status === 'menunggu' ? 'Tidak ada permintaan yang menunggu' : 'Belum ada permintaan'} /> : <><div className="relative overflow-x-auto"><table className="tabel min-w-[640px]"><thead><tr><th>Peserta</th><th>Paket</th><th>Dikirim</th><th>Status</th><th><span className="sr-only">Tindakan</span></th></tr></thead><tbody>{d.items.map((x: any) => <tr key={x.id}><td><b className="text-navy">{x.name}</b><span className="block text-soft">{x.email}</span></td><td>{x.package_name}<span className="block text-soft">{rupiah(x.price)}, {x.days} hari</span></td><td className="whitespace-nowrap text-soft">{dateTime(x.created_at)}</td><td><Badge tone={REQ[x.status][0]}>{REQ[x.status][1]}</Badge></td><td className="text-right"><Button small variant="garis" onClick={() => { setR(x); setNote(''); }}>{x.status === 'menunggu' ? 'Periksa' : 'Lihat'}</Button></td></tr>)}</tbody></table></div><Pager {...d} onPage={setPage} /></>}</Load></Panel>
      {r && <Modal title={`Permintaan ${r.name}`} onClose={() => setR(null)}><dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5"><dt className="text-soft">Paket</dt><dd className="font-semibold">{r.package_name}, {r.days} hari</dd><dt className="text-soft">Jumlah</dt><dd className="angka font-semibold">{rupiah(r.price)}</dd><dt className="text-soft">Pengirim</dt><dd className="font-semibold">{r.sender_name}</dd>{r.note && <><dt className="text-soft">Catatan</dt><dd>{r.note}</dd></>}</dl>{r.has_proof ? <Proof id={r.id} /> : <p className="text-soft">Bukti transfer sudah dihapus.</p>}
        {r.status === 'menunggu' && <><Field label="Catatan untuk peserta" hint="Wajib diisi bila ditolak." className="mt-5"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field><div className="mt-5 flex flex-wrap justify-end gap-2"><Button variant="bahaya" busy={busy} disabled={!note.trim()} onClick={() => act('reject')}>Tolak</Button><Button variant="utama" busy={busy} onClick={() => act('approve')}>Setujui</Button></div></>}</Modal>}
    </>
  );
}
