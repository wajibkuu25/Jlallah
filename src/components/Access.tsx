import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { api } from '../lib/api';
import { cx, dateTime, dur, num, useLoad } from '../lib/util';
import { Badge, LinkButton, Panel } from './ui';

export const PERIOD: Record<string, string> = { sesi: 'per sesi', hari: 'hari ini', akun: 'total akun' };
export const useAccess = () => useLoad(() => api.get('/me/access'), []);
export const minutes = (ms: number) => (ms < 60_000 ? dur(ms) : dur(Math.floor(ms / 60_000) * 60_000));

/** Muncul saat akses belajar dikunci, lengkap dengan alasan dan langkah berikutnya. */
export function LockNotice({ a }: { a: any }) {
  if (!a?.locked) return null;
  return (
    <section role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border-2 border-merah bg-white p-5">
      <div className="flex max-w-2xl gap-4"><Lock className="mt-1 size-6 shrink-0 text-merah" /><div><h2 className="text-lg">Akses belajar dikunci</h2><p className="mt-1 leading-relaxed">{a.message}</p></div></div>
      {a.plan === 'free' && <LinkButton to="/belajar/premium" variant="utama">Lihat paket PREMIUM</LinkButton>}
    </section>
  );
}
function Meter({ label, left, note, ratio }: { label: string; left: string; note: string; ratio: number | null }) {
  return <div><p className="text-sm text-soft">{label}</p><p className="angka mt-0.5 text-2xl font-bold text-navy">{left}</p>{ratio !== null && <div className="mt-2 h-2.5 rounded-sm bg-kosong/70"><div className={cx('h-full rounded-sm', ratio <= 0.2 ? 'bg-merah' : 'bg-hijau')} style={{ width: `${Math.min(100, Math.max(0, ratio * 100))}%` }} /></div>}<p className="mt-1.5 text-sm text-soft">{note}</p></div>;
}
export function AccessPanel({ a, totals, own }: { a: any; totals?: any; own?: boolean }) {
  return (
    <Panel title="Paket belajar" actions={own && a.plan === 'free' ? <LinkButton small to="/belajar/premium" variant="utama">Berlangganan PREMIUM</LinkButton> : undefined}>
      <p className="mb-5 flex flex-wrap items-center gap-2"><Badge tone={a.plan === 'premium' ? 'biru' : 'abu'}>{a.exempt ? 'Super Admin' : a.planName}</Badge><Badge tone={a.locked ? 'merah' : 'hijau'}>{a.locked ? 'Terkunci' : 'Akses aktif'}</Badge>{a.premiumUntil && <span className="text-soft">Berlaku sampai {dateTime(a.premiumUntil)}</span>}{a.exempt && <span className="text-soft">Tanpa pembatasan</span>}</p>
      <div className="grid gap-6 sm:grid-cols-3">
        <Meter label="Sisa waktu belajar" left={a.studyRemainingMs === null ? 'Tanpa batas' : minutes(a.studyRemainingMs)} ratio={a.studyLimitMs ? a.studyRemainingMs / a.studyLimitMs : null} note={a.studyLimitMs ? `dari ${minutes(a.studyLimitMs)} ${PERIOD[a.studyPeriod]}` : `Terpakai ${dur(a.studyUsedMs)} ${PERIOD[a.studyPeriod]}`} />
        <Meter label="Sisa kesempatan salah" left={a.wrongRemaining === null ? 'Tanpa batas' : `${a.wrongRemaining} kali`} ratio={a.wrongLimit ? a.wrongRemaining / a.wrongLimit : null} note={a.wrongLimit ? `dari ${a.wrongLimit} ${PERIOD[a.wrongPeriod]}, dihitung dari latihan TWK dan TIU` : 'Salah tidak mengunci akun'} />
        <Meter label="Soal per sesi latihan" left={`${a.sessionQuestions} soal`} ratio={null} note={totals ? `${num(totals.answered)} dijawab: ${num(totals.correct)} benar, ${num(totals.wrong)} salah` : 'Batas maksimal'} />
      </div>
    </Panel>
  );
}
export const Upsell = ({ children }: { children: string }) => <p className="text-soft">{children} <Link to="/belajar/premium" className="font-semibold text-navy underline underline-offset-2">Lihat PREMIUM</Link></p>;
