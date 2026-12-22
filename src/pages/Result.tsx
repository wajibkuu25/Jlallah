import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { cx, dateTime, dur, num, useLoad } from '../lib/util';
import { Badge, Button, LinkButton, Load, Notice, PageHead, Panel, Stats, useAction } from '../components/ui';
import { RateBars } from '../components/charts';
import { LockNotice, useAccess } from '../components/Access';
import { Insights, Recommendations } from './Dashboard';

export const REASON: Record<string, string> = { ditinggalkan: ', ditutup karena halaman ditinggalkan', waktu_belajar: ', waktu belajar habis', batas_salah: ', batas jawaban salah tercapai' };

export default function Result({ admin }: { admin?: boolean }) {
  const { id } = useParams();
  const go = useNavigate();
  const { busy, run } = useAction();
  const s = useLoad(() => api.get(admin ? `/admin/results/${id}` : `/attempts/${id}/result`), [id]);
  const a = useAccess().data;
  const again = (d: any) => run(async () => {
    if (d.examId) { const r = await api.post(`/exams/${d.examId}/start`); go(`/ujian/${r.attemptId}`); }
    else go(`/belajar/latihan?kategori=${d.sections[0].categoryId}`);
  });
  return (
    <Load state={s}>{(d) => (
      <>
        <PageHead title={d.title} desc={<>{admin && <b>{d.user.name} ({d.user.email}). </b>}Selesai {dateTime(d.finishedAt)}{d.finishReason === 'waktu_habis' ? ', waktu habis' : REASON[d.finishReason] || ''}</>} />
        {!admin && <LockNotice a={a} />}
        {!admin && a && !a.locked && d.finishReason === 'batas_salah' && <div className="mb-6"><Notice tone="kuning">Sesi berhenti karena jatah jawaban salah sudah habis. Soal yang belum dibuka dihitung kosong.</Notice></div>}
        <div className="space-y-6">
          <section className="grid gap-6 rounded-lg bg-navy p-6 text-white sm:grid-cols-[auto_1fr] sm:items-center sm:gap-12 md:p-8">
            <div><p className="text-white/75">Nilai akhir</p><p className="angka text-6xl font-extrabold tracking-tight">{num(d.totalScore)}</p><p className="angka text-white/75">dari maksimal {num(d.maxScore)}</p></div>
            <div>{d.passed !== null && <p className={cx('mb-4 inline-block rounded px-3 py-1.5 font-bold', d.passed ? 'bg-hijau text-white' : 'bg-white text-merah')}>{d.passed ? 'Memenuhi semua ambang batas simulasi' : 'Belum memenuhi ambang batas simulasi'}</p>}
              <div className="flex flex-wrap gap-x-10 gap-y-4">{d.sections.map((x: any) => <div key={x.code}><p className="text-white/75">Nilai {x.code}</p><p className="angka text-2xl font-bold">{num(x.score)}</p>{x.passing !== null && <p className={cx('text-sm', x.passed ? 'text-[#8fe3b4]' : 'text-[#ffb3a7]')}>{x.passed ? 'Lolos' : 'Kurang'}, ambang {num(x.passing)}</p>}</div>)}</div></div>
          </section>
          {!admin && <div className="flex flex-wrap gap-2">{d.review.open && <LinkButton to={`/belajar/pembahasan/${d.id}`} variant="utama">Lihat pembahasan</LinkButton>}<Button variant="garis" busy={busy} disabled={a?.locked} onClick={() => again(d)}>{d.mode === 'ujian' ? 'Ulangi simulasi' : 'Ulangi latihan'}</Button><LinkButton to="/belajar/riwayat" variant="garis">Lihat riwayat</LinkButton><LinkButton to="/belajar" variant="garis">Kembali ke dashboard</LinkButton></div>}
          {!admin && !d.review.open && <Notice>{d.review.reason}{d.review.at && ` Dibuka ${dateTime(d.review.at)}.`}</Notice>}
          <Stats items={[
            ...(d.sections.some((x: any) => x.scoringType === 'benar_salah') ? [['Jawaban benar', d.correct], ['Jawaban salah', d.wrong]] as [string, any][] : []),
            ['Soal dijawab', `${d.answered} / ${d.totalQuestions}`], ['Tidak dijawab', d.empty], ['Waktu digunakan', dur(d.durationMs)], ...(d.durationMinutes ? [['Durasi ujian', `${d.durationMinutes} menit`]] as [string, any][] : []),
            ['Rata-rata per soal', dur(d.avgTimeMs)], ...(d.fastest ? [['Soal tercepat', <>No. {d.fastest.position} <span className="text-sm font-medium text-soft">{dur(d.fastest.ms)}</span></>], ['Soal terlama', <>No. {d.slowest.position} <span className="text-sm font-medium text-soft">{dur(d.slowest.ms)}</span></>]] as [string, any][] : [])]} />
          {d.sections.some((x: any) => x.scoringType === 'bobot') && d.sections.length > 1 && <p className="!mt-2 text-sm text-soft">Benar dan salah hanya dihitung untuk kategori yang dinilai benar/salah. Kategori berbobot dihitung dari poin pilihan.</p>}
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <Panel title="Performa per kategori"><RateBars items={d.sections.map((x: any) => ({ label: `${x.code}, ${x.name}`, rate: x.max ? x.score / x.max : 0, mark: x.passing !== null && x.max ? x.passing / x.max : null, note: `${num(x.score)} / ${num(x.max)}` }))} />{d.sections.some((x: any) => x.passing !== null) && <p className="mt-4 flex items-center gap-2 text-sm text-soft"><span className="h-4 w-[3px] bg-oranye" />Ambang batas</p>}</Panel>
            <Panel title="Analisis"><Insights items={d.insights} /></Panel>
          </div>
          <div className="grid items-start gap-6 lg:grid-cols-[1.5fr_1fr]">
            <Panel title="Rincian subkategori"><div className="relative overflow-x-auto"><table className="tabel angka"><thead><tr><th>Subkategori</th><th>Soal</th><th>Nilai</th><th>Waktu per soal</th></tr></thead><tbody>{d.sections.flatMap((x: any) => x.subs.map((b: any) => <tr key={x.code + b.id}><td><Badge>{x.code}</Badge> <span className="font-medium">{b.name}</span></td><td>{b.total}</td><td>{num(b.score)} / {num(b.max)}</td><td>{dur(b.ms / b.total)}</td></tr>))}</tbody></table></div></Panel>
            {!admin && <Panel title="Rekomendasi latihan">{d.recommendations.length ? <Recommendations items={d.recommendations} /> : <p className="text-soft">Semua subkategori sudah mencapai minimal 80%. Coba simulasi dengan soal lain.</p>}</Panel>}
          </div>
        </div>
      </>)}</Load>
  );
}
