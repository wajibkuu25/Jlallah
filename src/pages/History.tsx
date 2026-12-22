import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { dateTime, dur, num, useLoad } from '../lib/util';
import { Badge, Empty, LinkButton, Load, PageHead, Pager, Panel } from '../components/ui';

export function AttemptList({ items }: { items: any[] }) {
  return <ul className="divide-y divide-line">{items.map((a) => (
    <li key={a.id}><Link to={a.status === 'selesai' ? `/belajar/hasil/${a.id}` : `/ujian/${a.id}`} className="-mx-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded px-2 py-3 hover:bg-mist">
      <span><span className="block font-semibold text-navy">{a.title}</span><span className="text-sm text-soft">{dateTime(a.started_at)}{a.status === 'selesai' && `, ${a.answered_count}/${a.total_questions} dijawab, ${dur(a.duration_ms)}`}</span></span>
      <span className="flex items-center gap-3">{a.status !== 'selesai' ? <Badge tone="kuning">Belum selesai</Badge> : <>{a.passed !== null && <Badge tone={a.passed ? 'hijau' : 'merah'}>{a.passed ? 'Lolos ambang' : 'Di bawah ambang'}</Badge>}<span className="angka text-lg font-bold text-navy">{num(a.total_score)}<span className="text-sm font-medium text-soft"> / {num(a.max_score)}</span></span></>}</span>
    </Link></li>))}</ul>;
}
export default function History() {
  const [page, setPage] = useState(1);
  const s = useLoad(() => api.get(`/attempts?page=${page}`), [page]);
  return <><PageHead title="Riwayat" desc="Semua latihan dan simulasi yang pernah Anda kerjakan." /><Load state={s}>{(d) => d.total === 0 ? <Empty title="Riwayat masih kosong" action={<LinkButton to="/belajar/latihan">Mulai latihan</LinkButton>} /> : <Panel><AttemptList items={d.items} /><Pager {...d} onPage={setPage} /></Panel>}</Load></>;
}
