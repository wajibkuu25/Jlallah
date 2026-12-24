import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { cx, useLoad } from '../lib/util';
import { Button, LinkButton, Logo } from '../components/ui';
import { NumberGrid, Legend } from '../components/NumberGrid';

const LINKS = [['#tentang', 'Tentang'], ['#fitur', 'Fitur'], ['#kategori', 'Kategori soal'], ['#cara', 'Cara menggunakan']];
const DEMO = [
  { c: 'TWK', q: 'Hari Kebangkitan Nasional diperingati setiap tanggal ...', o: ['1 Juni', '20 Mei', '28 Oktober', '10 November'], k: 1 },
  { c: 'TIU', q: '4, 9, 16, 25, ... Bilangan berikutnya adalah ...', o: ['30', '34', '36', '49'], k: 2 },
  { c: 'TIU', q: 'DOKTER : PASIEN = GURU : ...', o: ['Sekolah', 'Buku', 'Murid', 'Kelas'], k: 2 },
  { c: 'TWK', q: 'Penulisan kata yang baku adalah ...', o: ['praktek', 'praktik', 'peraktek', 'peraktik'], k: 1 },
  { c: 'TIU', q: '15% dari 240 adalah ...', o: ['24', '30', '36', '42'], k: 2 },
];

/** Contoh kecil layar ujian yang bisa langsung dicoba tanpa akun. */
function Demo() {
  const [i, setI] = useState(0);
  const [ans, setAns] = useState<(number | null)[]>(DEMO.map(() => null));
  const [flag, setFlag] = useState<boolean[]>(DEMO.map(() => false));
  const [left, setLeft] = useState(300);
  const [done, setDone] = useState(false);
  useEffect(() => { if (done) return; const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000); return () => clearInterval(t); }, [done]);
  useEffect(() => { if (left === 0) setDone(true); }, [left]);
  const q = DEMO[i];
  const benar = ans.filter((a, n) => a === DEMO[n].k).length;
  return (
    <div className="rounded-lg bg-white text-ink shadow-[0_24px_60px_-20px_rgb(0_0_0/0.55)]">
      <div className="flex items-center justify-between border-b border-line px-5 py-3"><p className="font-bold text-navy">Coba layar ujiannya</p><p className="angka text-lg font-bold text-navy" aria-label="Sisa waktu contoh">{String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}</p></div>
      {done ? (
        <div className="px-5 py-10 text-center"><p className="angka text-4xl font-extrabold text-navy">{benar} dari {DEMO.length} benar</p><p className="mx-auto mt-2 max-w-xs text-soft">Selesai dalam {300 - left} detik. Di simulasi penuh, setiap soal juga punya pembahasan.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2"><Button variant="garis" onClick={() => { setAns(DEMO.map(() => null)); setFlag(DEMO.map(() => false)); setI(0); setLeft(300); setDone(false); }}>Ulangi</Button><LinkButton to="/daftar" variant="utama">Buat akun</LinkButton></div></div>
      ) : (
        <div className="p-5">
          <p className="text-sm font-semibold text-soft">Soal {i + 1}, {q.c}</p>
          <p className="font-soal mt-1 min-h-14 text-lg leading-snug">{q.q}</p>
          <div role="radiogroup" aria-label="Pilihan jawaban" className="mt-3 space-y-2">{q.o.map((o, n) => (
            <button key={o} role="radio" aria-checked={ans[i] === n} onClick={() => setAns(ans.map((a, x) => (x === i ? n : a)))} className={cx('flex min-h-11 w-full items-center gap-3 rounded-md border px-3 text-left transition-colors', ans[i] === n ? 'border-biru bg-biru/8' : 'border-line hover:border-navy')}>
              <span className={cx('grid size-7 shrink-0 place-items-center rounded-full border text-sm font-bold', ans[i] === n ? 'border-biru bg-biru text-white' : 'border-line text-soft')}>{'ABCD'[n]}</span><span className="font-soal">{o}</span></button>))}</div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <NumberGrid small items={DEMO.map((_, n) => ({ answered: ans[n] !== null, flagged: flag[n] }))} active={i} onPick={setI} />
            <div className="flex gap-2"><Button small variant="garis" onClick={() => setFlag(flag.map((f, x) => (x === i ? !f : f)))}>{flag[i] ? 'Hapus tanda' : 'Tandai'}</Button>{i < DEMO.length - 1 ? <Button small onClick={() => setI(i + 1)}>Berikutnya</Button> : <Button small variant="utama" onClick={() => setDone(true)}>Selesai</Button>}</div>
          </div>
        </div>
      )}
    </div>
  );
}

const FITUR = [
  ['Jawaban tidak hilang', 'Setiap jawaban disimpan ke server. Halaman tertutup atau internet terputus? Buka lagi dan lanjutkan dari soal yang sama.'],
  ['Waktu dicatat per soal', 'Setelah ujian, lihat soal tercepat, soal terlama, dan kategori yang paling banyak menghabiskan waktu Anda.'],
  ['Nilai langsung keluar', 'TWK dan TIU dihitung benar atau salah, TKP dihitung dari bobot tiap pilihan, lalu dibandingkan dengan ambang batas simulasi.'],
  ['Pembahasan lengkap', 'Penjelasan teks, rumus, dan gambar langkah penyelesaian untuk soal hitungan. Gambar bisa diperbesar.'],
];
const CARA = [['Buat akun', 'Cukup nama, email, dan kata sandi.'], ['Latihan per kategori', 'Pilih TWK, TIU, atau TKP, lalu tentukan jumlah soalnya.'], ['Ikuti simulasi', 'Kerjakan paket soal dengan batas waktu dan navigasi nomor seperti CAT.'], ['Pelajari hasilnya', 'Buka pembahasan dan ulangi subkategori yang nilainya masih rendah.']];

export default function Landing() {
  const { user, signIn } = useAuth();
  const [menu, setMenu] = useState(false);
  const [demoBusy, setDemoBusy] = useState<string | null>(null);
  const cats = useLoad(() => api.get('/categories'), []);
  const status = useLoad(() => api.get('/auth/status'), []);
  const home = user?.role === 'super_admin' ? '/admin' : '/belajar';
  useEffect(() => { document.title = 'Jlallah - Latihan dan simulasi CAT CPNS'; }, []);
  const quickLogin = async (email: string, password: string) => {
    setDemoBusy(email);
    try {
      signIn(await api.post('/auth/login', { email, password }));
    } finally {
      setDemoBusy(null);
    }
  };
  const demos: any[] = !user && status.data?.demoMode ? (status.data.demoAccounts || []) : [];
  return (
    <div>
      {status.data?.needsSetup && <div className="bg-oranye px-4 py-3 text-center font-semibold text-navy-3">Aplikasi belum punya Super Admin. <Link to="/setup" className="underline underline-offset-2">Buat akun Super Admin sekarang</Link></div>}
      {demos.length > 0 && (
        <div className="border-b border-navy-2 bg-navy-3 px-4 py-2.5 text-sm text-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 md:px-4">
            <span className="font-semibold text-white/90">Uji coba cepat:</span>
            <div className="flex flex-wrap items-center gap-2">
              {demos.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={demoBusy !== null}
                  onClick={() => void quickLogin(acc.email, acc.password)}
                  className={cx('rounded border px-3 py-1 text-xs font-semibold transition-colors', acc.role === 'super_admin' ? 'border-oranye bg-oranye text-navy-3 hover:bg-oranye-2' : 'border-white/30 bg-white/10 text-white hover:bg-white/20')}
                >
                  {demoBusy === acc.email ? 'Masuk...' : `Masuk ${acc.label}`}
                </button>
              ))}
              <Link to="/masuk" className="ml-1 text-xs text-white/80 underline underline-offset-2 hover:text-white">Lihat email & sandi</Link>
            </div>
          </div>
        </div>
      )}
      <div className="bg-navy text-white">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 md:px-8">
          <Link to="/" aria-label="Jlallah, beranda"><Logo light /></Link>
          <nav aria-label="Navigasi" className="hidden items-center gap-7 text-[15px] font-semibold lg:flex">{LINKS.map(([h, l]) => <a key={h} href={h} className="text-white/85 hover:text-white">{l}</a>)}</nav>
          <div className="flex items-center gap-2">
            {user ? <LinkButton to={home} variant="utama" small>Buka dashboard</LinkButton> : <><Link to="/masuk" className="hidden px-3 py-2 text-[15px] font-semibold hover:underline sm:block">Masuk</Link><LinkButton to="/daftar" variant="utama" small>Daftar</LinkButton></>}
            <button aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)} className="grid size-11 place-items-center rounded-md hover:bg-white/10 lg:hidden">{menu ? <X /> : <Menu />}</button>
          </div>
        </header>
        {menu && <nav className="border-t border-white/15 px-4 pb-4 lg:hidden" aria-label="Navigasi ponsel">{[...LINKS.map(([h, l]) => <a key={h} href={h} onClick={() => setMenu(false)} className="block py-3 font-semibold">{l}</a>), !user && <Link key="m" to="/masuk" className="block py-3 font-semibold">Masuk</Link>]}</nav>}
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-8 md:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pb-24 lg:pt-14">
          <div>
            <h1 className="text-[2.35rem] font-extrabold leading-[1.08] tracking-[-0.035em] text-white sm:text-5xl lg:text-[3.6rem]">Terbiasa dengan layar CAT sebelum hari ujian.</h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-white/80">Jlallah menyediakan latihan TWK, TIU, dan TKP serta simulasi CPNS berbatas waktu. Nilai, pembahasan, dan catatan waktu per soal muncul begitu Anda selesai.</p>
            <div className="mt-8 flex flex-wrap gap-3"><LinkButton to={user ? home : '/daftar'} variant="utama">{user ? 'Lanjutkan belajar' : 'Mulai latihan'}</LinkButton><a href="#cara" className="inline-flex min-h-11 items-center rounded-md border border-white/40 px-5 text-[15px] font-semibold hover:border-white">Lihat cara kerjanya</a></div>
          </div>
          <Demo />
        </div>
      </div>

      <section id="tentang" className="mx-auto grid max-w-6xl scroll-mt-6 gap-6 px-4 py-16 md:px-8 md:py-20 lg:grid-cols-[1fr_1.4fr] lg:gap-16">
        <h2 className="text-3xl md:text-4xl">Tentang Jlallah</h2>
        <div className="space-y-4 text-lg leading-relaxed text-soft"><p>Jlallah adalah tempat belajar mandiri untuk calon peserta seleksi CPNS. Anda berlatih dengan soal yang dikelompokkan per kategori, lalu menguji diri lewat simulasi yang aturannya dibuat menyerupai Computer Assisted Test.</p><p>Jlallah bukan situs resmi pemerintah. Untuk jadwal dan ketentuan seleksi, selalu rujuk pengumuman BKN dan Kementerian PANRB.</p></div>
      </section>

      <section id="fitur" className="scroll-mt-6 bg-mist"><div className="mx-auto max-w-6xl px-4 py-16 md:px-8 md:py-20">
        <h2 className="max-w-xl text-3xl md:text-4xl">Yang Anda dapatkan di setiap ujian</h2>
        <div className="mt-10 grid items-start gap-10 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
          <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">{FITUR.map(([t, d]) => <div key={t}><dt className="text-lg font-bold text-navy">{t}</dt><dd className="mt-1.5 leading-relaxed text-soft">{d}</dd></div>)}</dl>
          <div className="rounded-lg border border-line bg-white p-5"><p className="mb-4 font-bold text-navy">Navigasi nomor soal</p><NumberGrid items={Array.from({ length: 30 }, (_, n) => ({ answered: n < 17 && n !== 6, flagged: [6, 11, 15].includes(n) }))} active={17} /><div className="mt-5"><Legend /></div></div>
        </div>
      </div></section>

      <section id="kategori" className="mx-auto max-w-6xl scroll-mt-6 px-4 py-16 md:px-8 md:py-20">
        <h2 className="text-3xl md:text-4xl">Kategori soal</h2>
        <div className="mt-8 divide-y divide-line border-y border-line">{(cats.data?.items || []).map((c: any) => (
          <div key={c.id} className="grid gap-3 py-6 md:grid-cols-[7rem_1fr_1.4fr] md:gap-8"><p className="text-3xl font-extrabold tracking-tight text-navy">{c.code}</p><div><h3 className="text-lg">{c.name}</h3><p className="mt-1 text-soft">{c.scoring_type === 'bobot' ? 'Setiap pilihan punya bobot nilai.' : 'Dinilai benar atau salah.'}</p></div><p className="leading-relaxed text-soft">{c.subcategories.map((s: any) => s.name).join(', ')}</p></div>))}
        </div>
      </section>

      <section id="cara" className="scroll-mt-6 bg-navy text-white"><div className="mx-auto max-w-6xl px-4 py-16 md:px-8 md:py-20">
        <h2 className="text-3xl text-white md:text-4xl">Cara menggunakan</h2>
        <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">{CARA.map(([t, d], n) => <li key={t}><span className="grid size-10 place-items-center rounded bg-white text-lg font-extrabold text-navy">{n + 1}</span><h3 className="mt-4 text-lg text-white">{t}</h3><p className="mt-1 leading-relaxed text-white/75">{d}</p></li>)}</ol>
        <LinkButton to={user ? home : '/daftar'} variant="utama" className="mt-12">{user ? 'Buka dashboard' : 'Buat akun'}</LinkButton>
      </div></section>
      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-soft md:px-8"><Logo /><p>Platform belajar mandiri, tidak berafiliasi dengan BKN atau instansi pemerintah.</p></footer>
    </div>
  );
}
