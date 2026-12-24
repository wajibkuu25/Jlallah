import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { cx, dateTime, dur, num, useLoad } from '../lib/util';
import { Badge, LinkButton, Load, Notice, PageHead } from '../components/ui';
import { Gambar, Rich } from '../components/Rich';

const S: Record<string, ['hijau' | 'merah' | 'abu', string]> = { benar: ['hijau', 'Benar'], salah: ['merah', 'Salah'], kosong: ['abu', 'Tidak dijawab'] };
function Item({ q }: { q: any }) {
  const w = q.scoringType === 'bobot';
  const mine = q.options.find((o: any) => o.id === q.optionId);
  const keys = q.options.filter((o: any) => o.isCorrect);
  return (
    <article className="rounded-lg border border-line bg-white p-5 md:p-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h2 className="text-lg">Soal {q.position}</h2>{w && q.status !== 'kosong' ? <Badge tone={q.score === q.maxScore ? 'hijau' : 'kuning'}>{num(q.score)} dari {num(q.maxScore)} poin</Badge> : <Badge tone={S[q.status][0]}>{S[q.status][1]}</Badge>}<span className="text-sm text-soft">{q.category}{q.subcategory && `, ${q.subcategory}`}, {dur(q.timeMs)}{!w && `, nilai ${num(q.score)}`}</span></div>
      {q.body && <Rich text={q.body} className="mt-3 text-[17px] leading-relaxed" />}
      {q.media.length > 0 && <div className="mt-3 flex flex-wrap gap-3">{q.media.map((m: string) => <Gambar key={m} id={m} alt={`Gambar soal ${q.position}`} />)}</div>}
      <ul className="mt-4 space-y-1.5">{q.options.map((o: any) => { const me = o.id === q.optionId; return (
        <li key={o.id} className={cx('flex items-center gap-3 rounded-md border px-3 py-2', o.isCorrect ? 'border-hijau bg-hijau/8' : me && !w ? 'border-merah bg-merah/6' : me ? 'border-kuning bg-kuning/12' : 'border-line')}>
          <b className="w-4 text-navy">{o.label}</b><div className="min-w-0 flex-1">{o.body && <Rich text={o.body} />}{o.mediaId && <Gambar small id={o.mediaId} alt={`Pilihan ${o.label}`} />}</div>{w && <span className="angka text-sm font-semibold text-soft">{num(o.weight)} poin</span>}{me && <Badge tone="biru">Jawaban Anda</Badge>}</li>); })}</ul>
      <div className="mt-4 flex flex-wrap items-start gap-x-6 gap-y-2">
        <div className="flex flex-wrap items-center gap-2"><span className="text-soft">Jawaban Anda:</span> <b>{mine?.label ?? 'tidak dijawab'}</b>{mine?.mediaId && <Gambar small id={mine.mediaId} alt={`Gambar jawaban Anda (${mine.label})`} />}</div>
        <div className="flex flex-wrap items-center gap-2"><span className="text-soft">{w ? 'Bobot tertinggi:' : 'Kunci jawaban:'}</span> <b>{keys.map((k: any) => k.label).join(', ')}</b>{keys.filter((k: any) => k.mediaId).map((k: any) => <Gambar key={k.id} small id={k.mediaId} alt={`Gambar kunci ${k.label}`} />)}</div>
      </div>
      <div className="mt-4 border-t border-line pt-4"><h3 className="mb-1.5">Pembahasan</h3>{q.explanation ? <Rich text={q.explanation} className="leading-relaxed" /> : !q.explanationMedia.length && <p className="text-soft">Belum ada pembahasan untuk soal ini.</p>}{q.explanationMedia.length > 0 && <div className="mt-3 flex flex-wrap gap-3">{q.explanationMedia.map((m: string) => <Gambar key={m} id={m} alt={`Gambar pembahasan ${q.position}`} />)}</div>}</div>
    </article>
  );
}
export default function Review() {
  const { id } = useParams();
  const s = useLoad(() => api.get(`/attempts/${id}/review`), [id]);
  const [f, setF] = useState('semua');
  return (
    <Load state={s}>{(d) => {
      const pick: Record<string, (q: any) => boolean> = { semua: () => true, salah: (q) => (q.scoringType === 'bobot' ? q.status !== 'kosong' && q.score < q.maxScore : q.status === 'salah'), kosong: (q) => q.status === 'kosong', benar: (q) => (q.scoringType === 'bobot' ? q.score === q.maxScore : q.status === 'benar') };
      const items = d.items.filter(pick[f]);
      return <>
        <PageHead title="Pembahasan" desc={d.title} actions={<LinkButton variant="garis" to={`/belajar/hasil/${id}`}>Kembali ke hasil</LinkButton>} />
        {!d.open ? <Notice>{d.reason}{d.at && ` Dibuka ${dateTime(d.at)}.`}</Notice> : <>
          <div className="mb-5 flex flex-wrap gap-2">{[['semua', 'Semua'], ['salah', 'Salah atau belum maksimal'], ['kosong', 'Tidak dijawab'], ['benar', 'Benar']].map(([k, l]) => <button key={k} aria-pressed={f === k} onClick={() => setF(k)} className={cx('min-h-10 rounded-md border px-3 text-[15px] font-semibold', f === k ? 'border-navy bg-navy text-white' : 'border-line bg-white hover:border-navy')}>{l} {d.items.filter(pick[k]).length}</button>)}</div>
          <div className="space-y-5">{items.map((q: any) => <Item key={q.position} q={q} />)}{!items.length && <p className="text-soft">Tidak ada soal dengan status ini.</p>}</div></>}
      </>;
    }}</Load>
  );
}
