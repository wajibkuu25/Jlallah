import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { dateTime, num, useLoad } from '../lib/util';
import { Button, Empty, Load, PageHead, Panel, useAction, useUi } from '../components/ui';
import { LockNotice, Upsell, useAccess } from '../components/Access';

export default function Exams() {
  const s = useLoad(() => api.get('/exams'), []);
  const a = useAccess().data;
  const go = useNavigate();
  const { busy, run } = useAction();
  const { ask } = useUi();
  const start = async (e: any) => {
    if (!e.running_attempt_id && !(await ask({
      title: `Mulai ${e.title}?`, confirm: 'Mulai sekarang',
      body: <ul className="list-disc space-y-1 pl-5"><li>{e.question_count} soal dalam {e.duration_minutes} menit. Waktu berjalan begitu dimulai dan tidak bisa dijeda.</li><li>Jawaban tersimpan otomatis.</li><li>{e.allow_resume ? 'Jika halaman tertutup, Anda bisa melanjutkan selama waktu masih ada.' : 'Jangan meninggalkan halaman lebih dari 90 detik. Ujian akan ditutup.'}</li></ul>,
    }))) return;
    await run(async () => { const r = await api.post(`/exams/${e.id}/start`); go(`/ujian/${r.attemptId}`); });
  };
  return (
    <>
      <PageHead title="Simulasi" desc="Paket soal lengkap dengan batas waktu, seperti ujian CAT." />
      <LockNotice a={a} />
      {a && !a.locked && !a.features.exam && <div className="mb-6 border-l-4 border-oranye bg-white px-4 py-3"><Upsell>{`Simulasi tidak termasuk paket ${a.planName}.`}</Upsell></div>}
      <Load state={s}>{(d) => d.items.length === 0 ? <Empty title="Belum ada simulasi">Admin belum menerbitkan simulasi. Sementara itu, Anda bisa mengerjakan latihan per kategori.</Empty> : (
        <div className="space-y-4">{d.items.map((e: any) => {
          const now = Date.now();
          const block = e.running_attempt_id ? null : a?.locked ? 'Akses belajar dikunci' : a && !a.features.exam ? 'Khusus PREMIUM' : e.opens_at && +new Date(e.opens_at) > now ? `Dibuka ${dateTime(e.opens_at)}` : e.closes_at && +new Date(e.closes_at) < now ? 'Sudah ditutup' : e.max_attempts && e.my_attempts >= e.max_attempts ? 'Kesempatan sudah habis' : e.shortage.length ? 'Bank soal belum cukup' : null;
          return (
            <Panel key={e.id}><div className="flex flex-wrap items-start justify-between gap-5"><div className="max-w-xl"><h2 className="text-xl">{e.title}</h2>{e.description && <p className="mt-1 text-soft">{e.description}</p>}
              <p className="mt-3 font-semibold text-navy">{e.question_count} soal, {e.duration_minutes} menit</p>
              <table className="angka mt-3 text-[15px]"><thead><tr className="text-left text-sm text-soft"><th className="pr-6 font-medium">Kategori</th><th className="pr-6 font-medium">Soal</th><th className="font-medium">Ambang batas</th></tr></thead><tbody>{e.sections.map((x: any) => <tr key={x.code}><td className="pr-6 font-semibold text-navy">{x.code}</td><td className="pr-6">{x.count || '-'}</td><td>{x.passing === null ? 'Tidak ada' : num(x.passing)}</td></tr>)}</tbody></table>
              {(e.max_attempts > 0 || e.closes_at) && <p className="mt-3 text-sm text-soft">{e.max_attempts > 0 && `Kesempatan terpakai ${e.my_attempts} dari ${e.max_attempts}. `}{e.closes_at && `Ditutup ${dateTime(e.closes_at)}.`}</p>}</div>
              <div className="text-right"><Button variant="utama" busy={busy} disabled={!!block} onClick={() => start(e)}>{e.running_attempt_id ? 'Lanjutkan ujian' : 'Mulai simulasi'}</Button>{block && <p className="mt-2 text-sm text-soft">{block}</p>}</div></div></Panel>
          );
        })}</div>)}</Load>
    </>
  );
}
