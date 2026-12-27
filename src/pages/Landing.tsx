import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { cx, useLoad } from '../lib/util';
import { Button, LinkButton, Logo } from '../components/ui';
import { NumberGrid, Legend } from '../components/NumberGrid';

import { Rich } from '../components/Rich';

type DemoQuestion = { id: string; c: string; q: string; o: string[]; k: number };

const LINKS = [['#tentang', 'Tentang'], ['#fitur', 'Fitur'], ['#kategori', 'Kategori soal'], ['#cara', 'Cara menggunakan']];
const DEMO_POOL: DemoQuestion[] = [
  { id: 'twk-1', c: 'TWK', q: 'Rumusan Pancasila yang sah sebagai dasar negara tercantum dalam ...', o: ['Piagam Jakarta', 'Pembukaan UUD 1945 alinea keempat', 'Batang tubuh UUD 1945 Pasal 1', 'Dekrit Presiden 5 Juli 1959', 'Naskah Proklamasi'], k: 1 },
  { id: 'twk-2', c: 'TWK', q: 'Menurut Pasal 1 ayat (2) UUD 1945 hasil perubahan, kedaulatan berada di tangan rakyat dan dilaksanakan ...', o: ['sepenuhnya oleh MPR', 'oleh Presiden dan DPR', 'menurut Undang-Undang Dasar', 'oleh DPR dan DPD', 'melalui pemilihan umum saja'], k: 2 },
  { id: 'twk-3', c: 'TWK', q: 'Semboyan "Bhinneka Tunggal Ika" berasal dari kitab ...', o: ['Negarakertagama karya Mpu Prapanca', 'Sutasoma karya Mpu Tantular', 'Arjunawiwaha karya Mpu Kanwa', 'Bharatayuddha karya Mpu Sedah', 'Pararaton'], k: 1 },
  { id: 'twk-4', c: 'TWK', q: 'Organisasi pergerakan nasional yang didirikan pada 20 Mei 1908 dan hari lahirnya diperingati sebagai Hari Kebangkitan Nasional adalah ...', o: ['Sarekat Islam', 'Indische Partij', 'Budi Utomo', 'Muhammadiyah', 'Perhimpunan Indonesia'], k: 2 },
  { id: 'twk-5', c: 'TWK', q: 'Kongres Pemuda II yang menghasilkan ikrar Sumpah Pemuda berlangsung pada ...', o: ['27-28 Oktober 1928', '30 April-2 Mei 1926', '28 Oktober 1945', '17-18 Agustus 1945', '20-21 Mei 1908'], k: 0 },
  { id: 'twk-6', c: 'TWK', q: 'Pasal 27 ayat (3) UUD 1945 mengatur bahwa setiap warga negara ...', o: ['berhak mendapat pendidikan', 'bebas memeluk agama', 'berhak atas pekerjaan yang layak', 'berhak dan wajib ikut serta dalam upaya pembelaan negara', 'wajib membayar pajak'], k: 3 },
  { id: 'twk-7', c: 'TWK', q: 'Contoh sikap bela negara yang paling tepat dilakukan pelajar dalam kehidupan sehari-hari adalah ...', o: ['Membentuk kelompok bersenjata di lingkungan', 'Belajar sungguh-sungguh dan tidak menyebarkan berita bohong', 'Menolak semua produk dan budaya asing', 'Menunggu panggilan wajib militer', 'Mengkritik setiap kebijakan tanpa data'], k: 1 },
  { id: 'twk-8', c: 'TWK', q: 'Seorang pegawai menolak bingkisan dari penyedia jasa yang sedang mengikuti lelang di kantornya, lalu melaporkannya. Tindakan itu terutama mencerminkan nilai ...', o: ['toleransi', 'integritas', 'musyawarah', 'efisiensi', 'kesetiakawanan'], k: 1 },
  { id: 'twk-9', c: 'TWK', q: 'Penulisan kata yang seluruhnya baku terdapat pada ...', o: ['apotik, izin, sistem', 'apotek, ijin, sistem', 'apotek, izin, sistem', 'apotek, izin, sistim', 'apotik, ijin, sistim'], k: 2 },
  { id: 'twk-10', c: 'TWK', q: 'Kalimat yang efektif di bawah ini adalah ...', o: ['Para tamu-tamu dipersilakan duduk.', 'Bagi seluruh peserta diharapkan hadir tepat waktu.', 'Karena hujan deras, sehingga rapat ditunda.', 'Rapat ditunda karena hujan deras.', 'Dalam rapat itu membahas anggaran tahunan.'], k: 3 },
  { id: 'tiu-1', c: 'TIU', q: 'PETANI : CANGKUL = NELAYAN : ...', o: ['Laut', 'Ikan', 'Jala', 'Perahu motor', 'Pantai'], k: 2 },
  { id: 'tiu-2', c: 'TIU', q: 'Sinonim dari kata MITIGASI adalah ...', o: ['Penundaan', 'Pengurangan risiko', 'Pemindahan', 'Penyelidikan', 'Penggandaan'], k: 1 },
  { id: 'tiu-3', c: 'TIU', q: 'Semua pegawai mengikuti pelatihan.\nSebagian peserta rapat adalah pegawai.\n\nKesimpulan yang tepat adalah ...', o: ['Semua peserta rapat mengikuti pelatihan', 'Sebagian peserta rapat mengikuti pelatihan', 'Semua yang mengikuti pelatihan adalah pegawai', 'Tidak ada peserta rapat yang mengikuti pelatihan', 'Semua pegawai adalah peserta rapat'], k: 1 },
  { id: 'tiu-4', c: 'TIU', q: 'Jika hujan turun, maka jalan basah. Kenyataannya, jalan tidak basah.\n\nKesimpulan yang tepat adalah ...', o: ['Hujan turun', 'Hujan tidak turun', 'Jalan akan basah', 'Hujan turun sebentar', 'Tidak dapat disimpulkan'], k: 1 },
  { id: 'tiu-5', c: 'TIU', q: 'Andi lebih tinggi daripada Budi. Cici lebih pendek daripada Budi. Dedi lebih tinggi daripada Andi. Siapa yang paling pendek?', o: ['Andi', 'Budi', 'Cici', 'Dedi', 'Tidak dapat ditentukan'], k: 2 },
  { id: 'tiu-6', c: 'TIU', q: '3, 6, 12, 24, 48, ... Bilangan berikutnya adalah ...', o: ['60', '72', '84', '96', '108'], k: 3 },
  { id: 'tiu-7', c: 'TIU', q: '2, 3, 5, 8, 12, 17, ... Bilangan berikutnya adalah ...', o: ['21', '22', '23', '24', '25'], k: 2 },
  { id: 'tiu-8', c: 'TIU', q: 'Hasil dari $\\frac{3}{4} + 0{,}5 \\times \\frac{1}{2}$ adalah ...', o: ['$\\frac{5}{8}$', '$\\frac{7}{8}$', '1', '$\\frac{9}{8}$', '$\\frac{5}{4}$'], k: 2 },
  { id: 'tiu-9', c: 'TIU', q: 'Sebuah kereta menempuh 240 km dalam 3 jam. Dengan kecepatan yang sama, jarak yang ditempuh dalam 5 jam adalah ...', o: ['320 km', '360 km', '380 km', '400 km', '420 km'], k: 3 },
  { id: 'tiu-10', c: 'TIU', q: 'Harga sebuah tas Rp250.000 mendapat diskon 20%, lalu diskon tambahan 10% dari harga setelah diskon pertama. Harga yang dibayar adalah ...', o: ['Rp175.000', 'Rp180.000', 'Rp185.000', 'Rp190.000', 'Rp200.000'], k: 1 },
  { id: 'tkp-1', c: 'TKP', q: 'Seorang warga lanjut usia kebingungan mengisi formulir digital, sementara antrean di belakangnya panjang. Sikap Anda ...', o: ['Memintanya pulang dan datang bersama keluarga', 'Membantunya langsung sampai selesai walau antrean berhenti', 'Meminta rekan melayani antrean, lalu mendampingi warga itu mengisi formulir', 'Memintanya menunggu sampai antrean habis', 'Menunjukkan poster petunjuk pengisian'], k: 2 },
  { id: 'tkp-2', c: 'TKP', q: 'Warga menyampaikan keluhan dengan nada tinggi karena berkasnya terlambat selesai. Sikap Anda ...', o: ['Mendengarkan, meminta maaf atas keterlambatan, lalu mengecek status dan memberi kepastian waktu', 'Menjelaskan bahwa keterlambatan bukan kesalahan Anda', 'Memanggil petugas keamanan', 'Mendengarkan sampai warga itu tenang', 'Mengarahkannya menulis di kotak saran'], k: 0 },
  { id: 'tkp-3', c: 'TKP', q: 'Anda ditunjuk memimpin tim dengan anggota dari beberapa bagian yang belum saling mengenal. Langkah pertama Anda ...', o: ['Langsung membagi tugas agar cepat selesai', 'Mengadakan pertemuan untuk saling mengenal, menyamakan tujuan, dan menyepakati cara kerja', 'Mengerjakan bagian terbesar sendiri', 'Menunggu arahan atasan', 'Membuat grup percakapan dan membagikan jadwal'], k: 1 },
  { id: 'tkp-4', c: 'TKP', q: 'Usulan Anda ditolak dalam rapat, dan rapat memilih usulan rekan. Sikap Anda ...', o: ['Tetap menjalankan usulan sendiri', 'Menerima dengan berat hati dan mengerjakan seperlunya', 'Mendukung keputusan dan menyumbangkan bagian usulan Anda yang masih berguna', 'Menerima keputusan dan menjalankan tugas', 'Meminta rapat diulang'], k: 2 },
  { id: 'tkp-5', c: 'TKP', q: 'Anda ditempatkan di daerah dengan adat yang sangat berbeda dari daerah asal Anda. Sikap Anda ...', o: ['Mengajukan pindah tugas', 'Mempelajari adat setempat dan terlibat dalam kegiatan warga sambil tetap menjalankan tugas', 'Menghormati adat setempat tanpa perlu ikut terlibat', 'Bergaul dengan sesama perantau saja', 'Mengajak warga mengikuti kebiasaan Anda'], k: 1 },
  { id: 'tkp-6', c: 'TKP', q: 'Dua rekan berselisih karena candaan yang menyinggung suku salah satunya. Sikap Anda ...', o: ['Membiarkan karena urusan pribadi', 'Ikut membela yang satu suku dengan Anda', 'Mengajak keduanya bicara, menjelaskan dampak candaan itu, dan membantu mereka berdamai', 'Melaporkan keduanya kepada atasan', 'Meminta keduanya berhenti bertengkar'], k: 2 },
  { id: 'tkp-7', c: 'TKP', q: 'Kantor Anda beralih ke aplikasi persuratan digital. Sebagian rekan senior kesulitan memakainya. Sikap Anda ...', o: ['Mengerjakan semua surat mereka', 'Membuat panduan singkat dan mendampingi mereka sampai lancar', 'Menyarankan kembali ke cara manual', 'Mempelajari aplikasi untuk keperluan sendiri', 'Menjawab bila mereka bertanya'], k: 1 },
  { id: 'tkp-8', c: 'TKP', q: 'Anda menemukan kesalahan hitung pada laporan yang sudah dikirim kepada pimpinan. Tidak ada orang lain yang menyadarinya. Sikap Anda ...', o: ['Diam karena tidak ada yang tahu', 'Segera melapor, mengirim perbaikan, dan mengecek penyebabnya agar tidak terulang', 'Memperbaikinya pada laporan bulan depan', 'Memperbaiki berkas tanpa memberi tahu', 'Melapor bila pimpinan bertanya'], k: 1 },
  { id: 'tkp-9', c: 'TKP', q: 'Atasan memberi tugas mendesak saat Anda sedang menyelesaikan pekerjaan lain dengan tenggat hari ini. Sikap Anda ...', o: ['Menolak karena sudah penuh', 'Mengerjakan yang mendesak dan membiarkan yang lama terlambat', 'Menyampaikan kondisi kepada atasan, menyepakati prioritas, lalu menyelesaikan keduanya sesuai urutan', 'Mengerjakan keduanya sekaligus dengan terburu-buru', 'Menyerahkan salah satunya kepada rekan tanpa bicara dengan atasan'], k: 2 },
  { id: 'tkp-10', c: 'TKP', q: 'Di grup percakapan kantor, seorang rekan membagikan ajakan yang membenarkan kekerasan terhadap kelompok lain. Sikap Anda ...', o: ['Keluar dari grup', 'Mengabaikannya', 'Meneruskannya untuk meminta pendapat teman lain', 'Mengingatkan rekan itu secara pribadi, meminta pesannya dihapus, dan melapor sesuai prosedur bila berlanjut', 'Menegurnya di grup dengan keras'], k: 3 },
];

function shuffleList<T>(arr: T[]): T[] {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickRandomDemo(pool: DemoQuestion[], prevIds: string[] = []): DemoQuestion[] {
  const seenKey = 'jlallah.demo.seen';
  let seen: string[] = [];
  try { seen = JSON.parse(sessionStorage.getItem(seenKey) || '[]'); } catch {}
  const prevSet = new Set(prevIds);
  const seenSet = new Set(seen);
  let cand = pool.filter((x) => !seenSet.has(x.id) && !prevSet.has(x.id));
  if (cand.length < 5) {
    seen = [];
    cand = pool.filter((x) => !prevSet.has(x.id));
    if (cand.length < 5) cand = pool.slice();
  }
  const chosen: DemoQuestion[] = [];
  const used = new Set<string>();
  const take = (arr: DemoQuestion[], n: number) => {
    for (const x of arr) {
      if (chosen.length >= 5 || n <= 0) break;
      if (!used.has(x.id)) { used.add(x.id); chosen.push(x); n--; }
    }
  };
  take(shuffleList(cand.filter((x) => x.c === 'TWK')), 2);
  take(shuffleList(cand.filter((x) => x.c === 'TIU')), 2);
  take(shuffleList(cand.filter((x) => x.c === 'TKP')), 1);
  take(shuffleList(cand), 5 - chosen.length);
  if (chosen.length < 5) take(shuffleList(pool), 5 - chosen.length);
  const picked = chosen.map((item) => {
    const order = shuffleList(item.o.map((_, idx) => idx));
    return { ...item, o: order.map((idx) => item.o[idx]), k: order.indexOf(item.k) };
  });
  try { sessionStorage.setItem(seenKey, JSON.stringify([...new Set([...seen, ...picked.map((x) => x.id)])])); } catch {}
  return picked;
}

/** Contoh kecil layar ujian yang diambil acak dari bank soal dan selalu berganti. */
function Demo() {
  const [qs, setQs] = useState<DemoQuestion[]>(() => pickRandomDemo(DEMO_POOL));
  const [i, setI] = useState(0);
  const [ans, setAns] = useState<(number | null)[]>(() => qs.map(() => null));
  const [flag, setFlag] = useState<boolean[]>(() => qs.map(() => false));
  const [left, setLeft] = useState(300);
  const [done, setDone] = useState(false);
  useEffect(() => { if (done) return; const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000); return () => clearInterval(t); }, [done]);
  useEffect(() => { if (left === 0) setDone(true); }, [left]);
  const restart = () => {
    const next = pickRandomDemo(DEMO_POOL, qs.map((x) => x.id));
    setQs(next); setAns(next.map(() => null)); setFlag(next.map(() => false)); setI(0); setLeft(300); setDone(false);
  };
  const q = qs[i] || qs[0];
  const benar = ans.filter((a, n) => a === qs[n]?.k).length;
  return (
    <div className="rounded-lg bg-white text-ink shadow-[0_24px_60px_-20px_rgb(0_0_0/0.55)]">
      <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3">
        <p className="font-bold text-navy">Coba layar ujiannya</p>
        <div className="flex items-center gap-2">
          {!done && <button type="button" onClick={restart} className="rounded-md border border-line px-2.5 py-1 text-xs font-semibold text-navy hover:border-navy">Acak soal</button>}
          <p className="angka text-lg font-bold text-navy" aria-label="Sisa waktu contoh">{String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}</p>
        </div>
      </div>
      {done ? (
        <div className="px-5 py-10 text-center"><p className="angka text-4xl font-extrabold text-navy">{benar} dari {qs.length} benar</p><p className="mx-auto mt-2 max-w-xs text-soft">Selesai dalam {300 - left} detik. Di simulasi penuh, setiap soal juga punya pembahasan.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2"><Button variant="garis" onClick={restart}>Coba 5 soal baru</Button><LinkButton to="/daftar" variant="utama">Buat akun</LinkButton></div></div>
      ) : (
        <div className="p-5">
          <p className="text-sm font-semibold text-soft">Soal {i + 1}, {q.c}</p>
          <div className="font-soal mt-1 min-h-14 text-lg leading-snug"><Rich text={q.q} /></div>
          <div role="radiogroup" aria-label="Pilihan jawaban" className="mt-3 space-y-2">{q.o.map((o, n) => (
            <button key={`${q.id}-${n}`} role="radio" aria-checked={ans[i] === n} onClick={() => setAns(ans.map((a, x) => (x === i ? n : a)))} className={cx('flex min-h-11 w-full items-center gap-3 rounded-md border px-3 py-2 text-left transition-colors', ans[i] === n ? 'border-biru bg-biru/8' : 'border-line hover:border-navy')}>
              <span className={cx('grid size-7 shrink-0 place-items-center rounded-full border text-sm font-bold', ans[i] === n ? 'border-biru bg-biru text-white' : 'border-line text-soft')}>{'ABCDE'[n]}</span><span className="font-soal"><Rich text={o} /></span></button>))}</div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <NumberGrid small items={qs.map((_, n) => ({ answered: ans[n] !== null, flagged: flag[n] }))} active={i} onPick={setI} />
            <div className="flex gap-2"><Button small variant="garis" onClick={() => setFlag(flag.map((f, x) => (x === i ? !f : f)))}>{flag[i] ? 'Hapus tanda' : 'Tandai'}</Button>{i < qs.length - 1 ? <Button small onClick={() => setI(i + 1)}>Berikutnya</Button> : <Button small variant="utama" onClick={() => setDone(true)}>Selesai</Button>}</div>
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
