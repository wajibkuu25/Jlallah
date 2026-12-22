import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { dateTime, num, useLoad } from '../../lib/util';
import { LinkButton, Load, Notice, PageHead, Panel, Stats } from '../../components/ui';
import { UsageChart } from '../../components/charts';
import { actionLabel } from './Audit';

export default function Home() {
  const s = useLoad(() => api.get('/admin/dashboard'), []);
  return (
    <>
      <PageHead title="Ringkasan" actions={<><LinkButton variant="garis" to="/admin/soal/baru">Tambah soal</LinkButton><LinkButton variant="utama" to="/admin/import">Import soal</LinkButton></>} />
      <Load state={s}>{(d) => (
        <div className="space-y-6">
          {d.temporaryDatabase && <Notice tone="kuning"><b>Database masih sementara.</b> Akun, soal, dan nilai bisa hilang saat server dibuat ulang. Isi DATABASE_URL dengan database Supabase sebelum aplikasi dipakai peserta. Langkahnya ada di berkas README.</Notice>}
          {d.counts.pending_requests > 0 && <Notice>{d.counts.pending_requests} permintaan PREMIUM menunggu persetujuan. <Link to="/admin/langganan" className="font-semibold underline">Periksa sekarang</Link></Notice>}
          {d.counts.drive_failed > 0 && <Notice tone="merah">{d.counts.drive_failed} berkas gagal dikirim ke Google Drive. <Link to="/admin/drive" className="font-semibold underline">Periksa berkasnya</Link></Notice>}
          <Stats items={[['Peserta', num(d.counts.users)], ['PREMIUM aktif', num(d.counts.premium)], ['Masuk 7 hari terakhir', num(d.counts.active_users)], ['Soal di bank soal', num(d.counts.questions)], ['Soal terbit', num(d.counts.published)], ['Ujian', d.counts.exams], ['Pengerjaan selesai', num(d.counts.finished)], ['Sedang mengerjakan', d.counts.running]]} />
          <div className="grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]"><Panel title="Pengerjaan per hari"><UsageChart data={d.usage} /></Panel>
            <Panel title="Soal per kategori"><table className="tabel angka"><thead><tr><th>Kategori</th><th>Terbit</th><th>Total</th></tr></thead><tbody>{d.byCategory.map((c: any) => <tr key={c.code}><td className="font-semibold text-navy">{c.code}</td><td>{c.published}</td><td>{c.total}</td></tr>)}</tbody></table></Panel></div>
          <Panel title="Aktivitas terbaru" actions={<LinkButton small variant="polos" to="/admin/audit">Lihat semua</LinkButton>}><ul className="divide-y divide-line">{d.recent.map((l: any) => <li key={l.id} className="flex flex-wrap justify-between gap-x-6 py-2.5"><span><b className="font-semibold text-navy">{l.name || 'Sistem'}</b> {actionLabel(l)}</span><span className="text-sm text-soft">{dateTime(l.created_at)}</span></li>)}</ul></Panel>
        </div>)}</Load>
    </>
  );
}
