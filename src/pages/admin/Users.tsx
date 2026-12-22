import { useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { dateTime, dur, useDebounced, useLoad } from '../../lib/util';
import { Badge, Button, Check, Field, Load, Modal, PageHead, Pager, Panel, useAction, useUi } from '../../components/ui';
import { Password } from '../Account';
import { StatBlocks } from '../Dashboard';
import { AccessPanel } from '../../components/Access';
import { REASON } from '../Result';

function Manage({ u, onClose }: { u: any; onClose: () => void }) {
  const s = useLoad(() => api.get(`/admin/users/${u.id}/access`), [u.id]);
  const st = useLoad(() => api.get(`/admin/users/${u.id}/stats`), [u.id]);
  const [days, setDays] = useState('30');
  const { busy, run } = useAction();
  const { ask } = useUi();
  const act = async (p: string, m: string, b?: any) => { if (await run(() => api.post(`/admin/users/${u.id}/${p}`, b), m)) void s.reload(); };
  return <Modal wide title={u.name} onClose={onClose}><Load state={s}>{(d) => <div className="space-y-6">
    <AccessPanel a={d.access} totals={st.data?.totals} />
    {!d.access.exempt && <Panel title="Kelola paket"><div className="flex flex-wrap items-end gap-3"><Field label="Masa PREMIUM (hari)"><input className="input !w-36" type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} /></Field><Button busy={busy} onClick={() => act('premium', 'PREMIUM diperbarui', { days: Number(days) })}>{d.access.plan === 'premium' ? 'Perpanjang PREMIUM' : 'Jadikan PREMIUM'}</Button><Button variant="garis" busy={busy} onClick={() => act('reset-limits', 'Batas belajar diatur ulang')}>Atur ulang batas belajar</Button>{d.access.plan === 'premium' && <Button variant="bahaya" busy={busy} onClick={async () => { if (await ask({ title: `Jadikan ${u.name} FREE?`, body: 'PREMIUM berhenti sekarang dan sisa masa aktifnya hilang.', confirm: 'Hentikan PREMIUM', danger: true })) await act('free', 'Paket diubah ke FREE'); }}>Jadikan FREE</Button>}</div><p className="mt-3 text-sm text-soft">Mengatur ulang batas membuka kunci akun dan mengembalikan jatah salah serta waktu belajar.</p></Panel>}
    <Panel title="Riwayat belajar">{d.history.length ? <div className="relative overflow-x-auto"><table className="tabel angka min-w-[640px]"><thead><tr><th>Sesi</th><th>Mulai</th><th>Selesai</th><th>Durasi</th><th>Benar / salah</th></tr></thead><tbody>{d.history.map((x: any) => <tr key={x.id}><td className="font-semibold text-navy">{x.title}<span className="block font-normal text-soft">{x.plan_code === 'premium' ? 'PREMIUM' : 'FREE'}{REASON[x.finish_reason] || (x.finish_reason === 'waktu_habis' ? ', waktu habis' : '')}</span></td><td className="whitespace-nowrap">{dateTime(x.started_at)}</td><td className="whitespace-nowrap">{x.finished_at ? dateTime(x.finished_at) : 'Berjalan'}</td><td className="whitespace-nowrap">{x.finished_at ? dur(x.study_ms) : '-'}</td><td>{x.finished_at ? `${x.correct_count} / ${x.wrong_count}` : '-'}</td></tr>)}</tbody></table></div> : <p className="text-soft">Belum ada sesi belajar.</p>}</Panel>
  </div>}</Load></Modal>;
}
function StatModal({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const s = useLoad(() => api.get(`/admin/users/${id}/stats`), [id]);
  return <Modal wide title={name} onClose={onClose}><Load state={s}>{(d) => d.totals.attempts ? <StatBlocks d={d} /> : <p className="text-soft">Peserta ini belum menyelesaikan ujian atau latihan.</p>}</Load></Modal>;
}
export default function Users() {
  const { user: me } = useAuth();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const s = useLoad(() => api.get(`/admin/users?page=${page}&q=${encodeURIComponent(dq)}`), [page, dq]);
  const [e, setE] = useState<any>(null);
  const [mg, setMg] = useState<any>(null);
  const [st, setSt] = useState<any>(null);
  const { busy, run } = useAction();
  const save = async () => { const b = { name: e.name, role: e.role, is_active: e.is_active, password: e.password || undefined }; if (await run(() => (e.id ? api.patch(`/admin/users/${e.id}`, b) : api.post('/admin/users', { ...b, email: e.email })), 'Pengguna disimpan')) { setE(null); void s.reload(); } };
  return (
    <>
      <PageHead title="Pengguna" actions={<Button variant="utama" onClick={() => setE({ name: '', email: '', role: 'user', is_active: true, password: '' })}>Tambah pengguna</Button>} />
      <Panel><input aria-label="Cari pengguna" className="input mb-4 max-w-md" type="search" placeholder="Cari nama atau email" value={q} onChange={(x) => { setQ(x.target.value); setPage(1); }} />
        <Load state={s}>{(d) => <><div className="relative overflow-x-auto"><table className="tabel min-w-[720px]"><thead><tr><th>Nama</th><th>Peran</th><th>Paket</th><th>Status</th><th>Selesai</th><th>Terakhir masuk</th><th><span className="sr-only">Tindakan</span></th></tr></thead><tbody>{d.items.map((u: any) => <tr key={u.id}><td><b className="text-navy">{u.name}</b><span className="block text-soft">{u.email}</span></td><td>{u.role === 'super_admin' ? 'Super Admin' : 'Peserta'}</td><td className="whitespace-nowrap">{u.role === 'super_admin' ? '-' : <><Badge tone={u.premium ? 'biru' : 'abu'}>{u.premium ? 'PREMIUM' : 'FREE'}</Badge>{u.premium && <span className="block text-sm text-soft">s.d. {dateTime(u.premium_until)}</span>}</>}</td><td><Badge tone={u.is_active ? 'hijau' : 'merah'}>{u.is_active ? 'Aktif' : 'Nonaktif'}</Badge></td><td>{u.results}</td><td className="whitespace-nowrap text-soft">{dateTime(u.last_login_at)}</td><td className="whitespace-nowrap text-right"><Button small variant="polos" onClick={() => setSt(u)}>Statistik</Button><Button small variant="polos" onClick={() => setMg(u)}>Paket</Button><Button small variant="garis" onClick={() => setE({ ...u, password: '' })}>Ubah</Button></td></tr>)}</tbody></table></div><Pager {...d} onPage={setPage} /></>}</Load></Panel>
      {mg && <Manage u={mg} onClose={() => { setMg(null); void s.reload(); }} />}
      {st && <StatModal id={st.id} name={st.name} onClose={() => setSt(null)} />}
      {e && <Modal title={e.id ? 'Ubah pengguna' : 'Tambah pengguna'} onClose={() => setE(null)}><form className="space-y-4" onSubmit={(x) => { x.preventDefault(); void save(); }}>
        <Field label="Nama"><input className="input" required value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} /></Field>
        <Field label="Email"><input className="input" type="email" required disabled={!!e.id} value={e.email} onChange={(x) => setE({ ...e, email: x.target.value })} /></Field>
        <Field label="Peran"><select className="input" disabled={e.id === me?.id} value={e.role} onChange={(x) => setE({ ...e, role: x.target.value })}><option value="user">Peserta</option><option value="super_admin">Super Admin, akses penuh</option></select></Field>
        <div><label className="mb-1.5 block text-sm font-semibold text-navy">{e.id ? 'Kata sandi baru' : 'Kata sandi'}</label>{e.id ? <input aria-label="Kata sandi baru" className="input" type="text" autoComplete="off" value={e.password} onChange={(x) => setE({ ...e, password: x.target.value })} /> : <Password value={e.password} autoComplete="new-password" onChange={(password) => setE({ ...e, password })} />}<p className="mt-1 text-sm text-soft">{e.id ? 'Kosongkan bila tidak diganti. Bila diisi, pengguna harus masuk ulang.' : 'Minimal 8 karakter, ada huruf dan angka.'}</p></div>
        {e.id && e.id !== me?.id && <Check label="Akun aktif" hint="Akun nonaktif langsung dikeluarkan dan tidak bisa masuk." checked={e.is_active} onChange={(v) => setE({ ...e, is_active: v })} />}
        <div className="flex justify-end gap-2"><Button variant="garis" onClick={() => setE(null)}>Batal</Button><Button type="submit" busy={busy}>Simpan</Button></div></form></Modal>}
    </>
  );
}
