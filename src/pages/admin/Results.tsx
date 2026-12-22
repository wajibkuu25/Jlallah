import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { dateTime, dur, num, useDebounced, useLoad } from '../../lib/util';
import { Badge, Empty, Load, PageHead, Pager, Panel } from '../../components/ui';

export default function Results() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const s = useLoad(() => api.get(`/admin/results?page=${page}&q=${encodeURIComponent(dq)}`), [page, dq]);
  return <><PageHead title="Hasil ujian" desc="Semua latihan dan simulasi yang sudah selesai." /><Panel><input aria-label="Cari hasil" className="input mb-4 max-w-md" type="search" placeholder="Cari nama peserta atau judul ujian" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /><Load state={s}>{(d) => d.total === 0 ? <Empty title="Belum ada hasil" /> : <><div className="relative overflow-x-auto"><table className="tabel angka min-w-[760px]"><thead><tr><th>Peserta</th><th>Ujian</th><th>Nilai</th><th>Per kategori</th><th>Waktu</th><th>Selesai</th></tr></thead><tbody>{d.items.map((r: any) => <tr key={r.id} className="hover:bg-mist/60"><td><b className="text-navy">{r.name}</b><span className="block text-soft">{r.email}</span></td><td><Link to={`/admin/hasil/${r.id}`} className="font-semibold text-navy hover:underline">{r.title}</Link></td><td><b>{num(r.total_score)}</b> / {num(r.max_score)}{r.passed !== null && <span className="mt-1 block"><Badge tone={r.passed ? 'hijau' : 'merah'}>{r.passed ? 'Lolos ambang' : 'Di bawah ambang'}</Badge></span>}</td><td>{r.sections.map((x: any) => <span key={x.code} className="block whitespace-nowrap">{x.code} {num(x.score)}</span>)}</td><td className="whitespace-nowrap">{dur(r.duration_ms)}</td><td className="whitespace-nowrap text-soft">{dateTime(r.finished_at)}</td></tr>)}</tbody></table></div><Pager {...d} onPage={setPage} /></>}</Load></Panel></>;
}
