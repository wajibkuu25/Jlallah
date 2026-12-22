import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dur, num, pct, useLoad } from '../lib/util';
import { Empty, LinkButton, Load, Notice, PageHead, Panel, Stats } from '../components/ui';
import { RateBars, TrendChart } from '../components/charts';
import { AttemptList } from './History';
import { AccessPanel, LockNotice, useAccess } from '../components/Access';

export const Insights = ({ items }: { items: { kind: string; text: string }[] }) => <div className="space-y-2.5">{items.map((x) => <Notice key={x.text} tone={x.kind === 'baik' ? 'hijau' : x.kind === 'perhatian' ? 'kuning' : 'biru'}>{x.text}</Notice>)}</div>;
export function Recommendations({ items }: { items: any[] }) {
  return <ul className="divide-y divide-line">{items.map((r) => <li key={r.subcategoryId} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><div><p className="font-semibold text-navy">{r.name}</p><p className="text-sm text-soft">{r.code}, nilai {pct(r.rate)} dari {r.total} soal</p></div><LinkButton small variant="garis" to={`/belajar/latihan?kategori=${r.categoryId}&sub=${r.subcategoryId}`}>Latih</LinkButton></li>)}</ul>;
}
/** Dipakai di dashboard peserta dan detail pengguna di admin. */
export function StatBlocks({ d, own }: { d: any; own?: boolean }) {
  return (
    <div className="space-y-6">
      <Stats items={[['Pengerjaan selesai', d.totals.attempts], ['Simulasi selesai', d.totals.exams], ['Soal dijawab', num(d.totals.answered)], ['Benar', num(d.totals.correct)], ['Salah', num(d.totals.wrong)], ['Waktu belajar', dur(d.totals.duration_ms)], ['Rata-rata per soal', dur(d.totals.avg_time_ms)], ['Nilai simulasi terbaik', num(d.totals.best)]]} />
      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Panel title="Perkembangan nilai"><TrendChart data={d.trend} /><p className="mt-2 text-sm text-soft">Persentase dari nilai maksimal tiap pengerjaan.</p></Panel>
        <Panel title="Nilai per kategori"><RateBars items={d.categories.map((c: any) => ({ label: c.code, rate: c.rate, note: `${pct(c.rate)}, ${dur(c.avgMs)} per soal` }))} /></Panel>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel title="Analisis"><Insights items={d.insights} /></Panel>
        {own && <Panel title="Rekomendasi latihan">{d.recommendations.length ? <Recommendations items={d.recommendations} /> : <p className="text-soft">Belum ada subkategori yang menonjol rendah. Rekomendasi muncul setelah Anda mengerjakan minimal 3 soal di satu subkategori.</p>}</Panel>}
      </div>
    </div>
  );
}
export default function Dashboard() {
  const { user } = useAuth();
  const s = useLoad(() => api.get('/me/stats'), []);
  const h = useLoad(() => api.get('/attempts?limit=5'), []);
  const a = useAccess();
  const running = h.data?.items.find((x: any) => x.status === 'berlangsung');
  return (
    <>
      <PageHead title={`Halo, ${user?.name.split(' ')[0]}`} desc={user?.email} actions={a.data?.features.exam === false ? <LinkButton to="/belajar/latihan">Mulai latihan</LinkButton> : <><LinkButton to="/belajar/latihan" variant="garis">Latihan</LinkButton><LinkButton to="/belajar/simulasi" variant="utama">Mulai simulasi</LinkButton></>} />
      {running && <div className="mb-6"><Notice tone="kuning"><span className="flex flex-wrap items-center justify-between gap-3"><span><b>{running.title}</b> belum selesai.</span><LinkButton small to={`/ujian/${running.id}`}>Lanjutkan</LinkButton></span></Notice></div>}
      {!running && <LockNotice a={a.data} />}
      {a.data && <div className="mb-6"><AccessPanel a={a.data} totals={s.data?.totals} own /></div>}
      <Load state={s}>{(d) => d.totals.attempts === 0 ? <Empty title="Belum ada pengerjaan" action={<LinkButton to="/belajar/latihan">Mulai latihan pertama</LinkButton>}>Statistik dan grafik nilai muncul di sini setelah Anda menyelesaikan satu latihan.</Empty> : <StatBlocks d={d} own />}</Load>
      {!!h.data?.items.length && <Panel title="Riwayat terakhir" className="mt-6" actions={<LinkButton small variant="polos" to="/belajar/riwayat">Lihat semua</LinkButton>}><AttemptList items={h.data.items} /></Panel>}
    </>
  );
}
