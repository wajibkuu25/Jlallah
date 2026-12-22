import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { useLoad } from '../../lib/util';
import { Badge, Button, Empty, LinkButton, Load, PageHead, Panel, useAction, useUi } from '../../components/ui';

export default function Exams() {
  const s = useLoad(() => api.get('/admin/exams'), []);
  const { ask } = useUi();
  const { run } = useAction();
  return (
    <>
      <PageHead title="Ujian" desc="Atur jumlah soal, durasi, bobot, dan ambang batas setiap simulasi." actions={<LinkButton variant="utama" to="/admin/ujian/baru">Buat ujian</LinkButton>} />
      <Load state={s}>{(d) => d.items.length === 0 ? <Empty title="Belum ada ujian" /> : <div className="space-y-4">{d.items.map((e: any) => (
        <Panel key={e.id}><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="flex flex-wrap items-center gap-2 text-lg"><Link to={`/admin/ujian/${e.id}`} className="hover:underline">{e.title}</Link><Badge tone={e.status === 'terbit' ? 'hijau' : 'abu'}>{e.status === 'terbit' ? 'Terbit' : 'Draf'}</Badge></h2>
          <p className="mt-1 text-soft">{e.pick_mode === 'manual' ? `${e.manual_count} soal pilihan` : e.sections.map((x: any) => `${x.code} ${x.count}`).join(', ')}; {e.duration_minutes} menit; {e.attempts} pengerjaan</p>
          {e.shortage.length > 0 && <p className="mt-2 text-[15px] font-medium text-oranye-3">Soal terbit masih kurang: {e.shortage.map((x: any) => `${x.code} ${x.have} dari ${x.need}`).join(', ')}</p>}</div>
          <div className="flex gap-2"><LinkButton small variant="garis" to={`/admin/ujian/${e.id}`}>Ubah</LinkButton><Button small variant="bahaya" onClick={async () => { if (await ask({ title: `Hapus ${e.title}?`, body: 'Ujian hilang dari daftar peserta. Hasil yang sudah ada tetap tersimpan.', confirm: 'Hapus ujian', danger: true })) if (await run(() => api.del(`/admin/exams/${e.id}`), 'Ujian dihapus')) void s.reload(); }}>Hapus</Button></div></div></Panel>))}</div>}</Load>
    </>
  );
}
