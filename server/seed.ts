import { config } from './config';
import { getSetting, setSetting, sql, tx } from './db';
import { createUser, hasAdmin } from './lib/auth';
import { grantPremium } from './lib/plans';
import { LABELS, loadCategories, saveMedia, saveQuestion } from './lib/questions';
import { seedImages } from './seed-images';

const CATS = [
  { code: 'TWK', name: 'Tes Wawasan Kebangsaan', type: 'benar_salah', desc: 'Nasionalisme, integritas, bela negara, pilar negara, dan bahasa Indonesia.', subs: ['Nasionalisme', 'Integritas', 'Bela Negara', 'Pilar Negara', 'Bahasa Indonesia'] },
  { code: 'TIU', name: 'Tes Intelegensia Umum', type: 'benar_salah', desc: 'Kemampuan verbal, numerik, figural, dan penalaran logis.', subs: ['Kemampuan Verbal', 'Analogi', 'Silogisme', 'Numerik', 'Aritmetika', 'Deret Angka', 'Figural', 'Penalaran Logis'] },
  { code: 'TKP', name: 'Tes Karakteristik Pribadi', type: 'bobot', desc: 'Setiap pilihan punya bobot nilai. Pilih sikap yang paling tepat.', subs: ['Pelayanan Publik', 'Jejaring Kerja', 'Sosial Budaya', 'Teknologi Informasi', 'Profesionalisme', 'Anti Radikalisme'] },
];

type Q = { c: string; s: string; b: string; o: string[]; k?: string; w?: number[]; x: string; img?: string; oimg?: string[]; ximg?: string };
/** Soal awal buatan sendiri (bukan soal resmi BKN) agar latihan langsung bisa dicoba. */
const QUESTIONS: Q[] = [
  { c: 'TWK', s: 'Pilar Negara', b: 'Rumusan Pancasila yang sah sebagai dasar negara tercantum dalam ...', o: ['Piagam Jakarta', 'Pembukaan UUD 1945 alinea keempat', 'Batang tubuh UUD 1945 Pasal 1', 'Dekrit Presiden 5 Juli 1959', 'Naskah Proklamasi'], k: 'B', x: 'Rumusan Pancasila yang sah terdapat pada Pembukaan UUD 1945 alinea keempat, yang disahkan PPKI pada 18 Agustus 1945.' },
  { c: 'TWK', s: 'Pilar Negara', b: 'Menurut Pasal 1 ayat (2) UUD 1945 hasil perubahan, kedaulatan berada di tangan rakyat dan dilaksanakan ...', o: ['sepenuhnya oleh MPR', 'oleh Presiden dan DPR', 'menurut Undang-Undang Dasar', 'oleh DPR dan DPD', 'melalui pemilihan umum saja'], k: 'C', x: 'Sejak perubahan ketiga UUD 1945, kedaulatan rakyat dilaksanakan menurut Undang-Undang Dasar, tidak lagi sepenuhnya oleh MPR.' },
  { c: 'TWK', s: 'Pilar Negara', b: 'Semboyan "Bhinneka Tunggal Ika" berasal dari kitab ...', o: ['Negarakertagama karya Mpu Prapanca', 'Sutasoma karya Mpu Tantular', 'Arjunawiwaha karya Mpu Kanwa', 'Bharatayuddha karya Mpu Sedah', 'Pararaton'], k: 'B', x: 'Semboyan ini dikutip dari kitab Sutasoma karya Mpu Tantular yang ditulis pada masa Majapahit.' },
  { c: 'TWK', s: 'Nasionalisme', b: 'Organisasi pergerakan nasional yang didirikan pada 20 Mei 1908 dan hari lahirnya diperingati sebagai Hari Kebangkitan Nasional adalah ...', o: ['Sarekat Islam', 'Indische Partij', 'Budi Utomo', 'Muhammadiyah', 'Perhimpunan Indonesia'], k: 'C', x: 'Budi Utomo didirikan pada 20 Mei 1908 oleh para pelajar STOVIA. Tanggal itu diperingati sebagai Hari Kebangkitan Nasional.' },
  { c: 'TWK', s: 'Nasionalisme', b: 'Kongres Pemuda II yang menghasilkan ikrar Sumpah Pemuda berlangsung pada ...', o: ['27-28 Oktober 1928', '30 April-2 Mei 1926', '28 Oktober 1945', '17-18 Agustus 1945', '20-21 Mei 1908'], k: 'A', x: 'Kongres Pemuda II diadakan pada 27-28 Oktober 1928 di Batavia. Kongres pada 1926 adalah Kongres Pemuda I.' },
  { c: 'TWK', s: 'Bela Negara', b: 'Pasal 27 ayat (3) UUD 1945 mengatur bahwa setiap warga negara ...', o: ['berhak mendapat pendidikan', 'bebas memeluk agama', 'berhak atas pekerjaan yang layak', 'berhak dan wajib ikut serta dalam upaya pembelaan negara', 'wajib membayar pajak'], k: 'D', x: 'Pasal 27 ayat (3) menyatakan hak sekaligus kewajiban warga negara dalam upaya pembelaan negara. Pekerjaan yang layak diatur pada ayat (2).' },
  { c: 'TWK', s: 'Bela Negara', b: 'Contoh sikap bela negara yang paling tepat dilakukan pelajar dalam kehidupan sehari-hari adalah ...', o: ['Membentuk kelompok bersenjata di lingkungan', 'Belajar sungguh-sungguh dan tidak menyebarkan berita bohong', 'Menolak semua produk dan budaya asing', 'Menunggu panggilan wajib militer', 'Mengkritik setiap kebijakan tanpa data'], k: 'B', x: 'Bela negara dilakukan sesuai peran masing-masing. Bagi pelajar, belajar sungguh-sungguh dan menjaga ruang informasi adalah bentuk nyata bela negara.' },
  { c: 'TWK', s: 'Integritas', b: 'Seorang pegawai menolak bingkisan dari penyedia jasa yang sedang mengikuti lelang di kantornya, lalu melaporkannya. Tindakan itu terutama mencerminkan nilai ...', o: ['toleransi', 'integritas', 'musyawarah', 'efisiensi', 'kesetiakawanan'], k: 'B', x: 'Menolak dan melaporkan pemberian yang berkaitan dengan jabatan menunjukkan integritas: tindakan selaras dengan aturan dan nilai kejujuran walau tidak diawasi.' },
  { c: 'TWK', s: 'Bahasa Indonesia', b: 'Penulisan kata yang seluruhnya baku terdapat pada ...', o: ['apotik, izin, sistem', 'apotek, ijin, sistem', 'apotek, izin, sistem', 'apotek, izin, sistim', 'apotik, ijin, sistim'], k: 'C', x: 'Menurut KBBI, bentuk bakunya adalah apotek, izin, dan sistem.' },
  { c: 'TWK', s: 'Bahasa Indonesia', b: 'Kalimat yang efektif di bawah ini adalah ...', o: ['Para tamu-tamu dipersilakan duduk.', 'Bagi seluruh peserta diharapkan hadir tepat waktu.', 'Karena hujan deras, sehingga rapat ditunda.', 'Rapat ditunda karena hujan deras.', 'Dalam rapat itu membahas anggaran tahunan.'], k: 'D', x: 'Pilihan D memiliki subjek dan predikat yang jelas serta tidak berlebihan. Pilihan lain mengandung kata ganda, subjek yang kabur, atau dua penghubung yang bertumpuk.' },

  { c: 'TIU', s: 'Analogi', b: 'PETANI : CANGKUL = NELAYAN : ...', o: ['Laut', 'Ikan', 'Jala', 'Perahu motor', 'Pantai'], k: 'C', x: 'Petani memakai cangkul sebagai alat kerja utama. Dengan hubungan yang sama, nelayan memakai jala untuk menangkap ikan.' },
  { c: 'TIU', s: 'Kemampuan Verbal', b: 'Sinonim dari kata MITIGASI adalah ...', o: ['Penundaan', 'Pengurangan risiko', 'Pemindahan', 'Penyelidikan', 'Penggandaan'], k: 'B', x: 'Mitigasi berarti upaya mengurangi risiko atau dampak suatu kejadian, misalnya mitigasi bencana.' },
  { c: 'TIU', s: 'Silogisme', b: 'Semua pegawai mengikuti pelatihan.\nSebagian peserta rapat adalah pegawai.\n\nKesimpulan yang tepat adalah ...', o: ['Semua peserta rapat mengikuti pelatihan', 'Sebagian peserta rapat mengikuti pelatihan', 'Semua yang mengikuti pelatihan adalah pegawai', 'Tidak ada peserta rapat yang mengikuti pelatihan', 'Semua pegawai adalah peserta rapat'], k: 'B', x: 'Sebagian peserta rapat adalah pegawai, dan semua pegawai mengikuti pelatihan. Jadi, sebagian peserta rapat itu pasti mengikuti pelatihan.' },
  { c: 'TIU', s: 'Penalaran Logis', b: 'Jika hujan turun, maka jalan basah. Kenyataannya, jalan tidak basah.\n\nKesimpulan yang tepat adalah ...', o: ['Hujan turun', 'Hujan tidak turun', 'Jalan akan basah', 'Hujan turun sebentar', 'Tidak dapat disimpulkan'], k: 'B', x: 'Bentuknya modus tollens: jika P maka Q, dan Q salah, maka P juga salah. Karena jalan tidak basah, hujan tidak turun.' },
  { c: 'TIU', s: 'Penalaran Logis', b: 'Andi lebih tinggi daripada Budi. Cici lebih pendek daripada Budi. Dedi lebih tinggi daripada Andi. Siapa yang paling pendek?', o: ['Andi', 'Budi', 'Cici', 'Dedi', 'Tidak dapat ditentukan'], k: 'C', x: 'Urutan dari yang tertinggi: Dedi, Andi, Budi, Cici. Jadi, Cici paling pendek.' },
  { c: 'TIU', s: 'Deret Angka', b: '3, 6, 12, 24, 48, ...\n\nBilangan berikutnya adalah ...', o: ['60', '72', '84', '96', '108'], k: 'D', x: 'Setiap bilangan dikalikan 2. Jadi $48 \\times 2 = 96$.' },
  { c: 'TIU', s: 'Deret Angka', b: '2, 3, 5, 8, 12, 17, ...\n\nBilangan berikutnya adalah ...', o: ['21', '22', '23', '24', '25'], k: 'C', x: 'Selisihnya bertambah satu: 1, 2, 3, 4, 5, lalu 6. Jadi $17 + 6 = 23$.' },
  { c: 'TIU', s: 'Numerik', b: 'Hasil dari $\\frac{3}{4} + 0{,}5 \\times \\frac{1}{2}$ adalah ...', o: ['$\\frac{5}{8}$', '$\\frac{7}{8}$', '1', '$\\frac{9}{8}$', '$\\frac{5}{4}$'], k: 'C', x: 'Kerjakan perkalian lebih dulu:\n$$0{,}5 \\times \\frac{1}{2} = \\frac{1}{4}$$\nLalu jumlahkan:\n$$\\frac{3}{4} + \\frac{1}{4} = 1$$' },
  { c: 'TIU', s: 'Aritmetika', b: 'Sebuah kereta menempuh 240 km dalam 3 jam. Dengan kecepatan yang sama, jarak yang ditempuh dalam 5 jam adalah ...', o: ['320 km', '360 km', '380 km', '400 km', '420 km'], k: 'D', x: 'Cari kecepatannya dulu, lalu kalikan dengan 5 jam. Langkahnya ada pada gambar.', ximg: 'steps' },
  { c: 'TIU', s: 'Aritmetika', b: 'Harga sebuah tas Rp250.000 mendapat diskon 20%, lalu diskon tambahan 10% dari harga setelah diskon pertama. Harga yang dibayar adalah ...', o: ['Rp175.000', 'Rp180.000', 'Rp185.000', 'Rp190.000', 'Rp200.000'], k: 'B', x: 'Setelah diskon 20%: 80% × 250.000 = 200.000. Setelah diskon tambahan 10%: 90% × 200.000 = 180.000.' },
  { c: 'TIU', s: 'Figural', b: 'Gambar yang tepat untuk melengkapi pola adalah ...', o: ['', '', '', '', ''], oimg: ['dotA', 'dotB', 'dotC', 'dotD', 'dotE'], k: 'D', img: 'dotQ', x: 'Titik berpindah searah jarum jam dari satu sudut ke sudut berikutnya: kiri atas, kanan atas, kanan bawah, lalu kiri bawah.' },
  { c: 'TIU', s: 'Figural', b: 'Bangun yang tepat untuk mengisi tanda tanya adalah ...', o: ['Lingkaran', 'Segi tiga', 'Segi empat', 'Segi lima', 'Segi enam'], k: 'E', img: 'polyQ', x: 'Jumlah sisi bertambah satu: 3, 4, 5, lalu 6. Bangun berikutnya adalah segi enam.' },

  { c: 'TKP', s: 'Pelayanan Publik', b: 'Seorang warga lanjut usia kebingungan mengisi formulir digital, sementara antrean di belakangnya panjang. Sikap Anda ...', o: ['Memintanya pulang dan datang bersama keluarga', 'Membantunya langsung sampai selesai walau antrean berhenti', 'Meminta rekan melayani antrean, lalu mendampingi warga itu mengisi formulir', 'Memintanya menunggu sampai antrean habis', 'Menunjukkan poster petunjuk pengisian'], w: [1, 4, 5, 2, 3], x: 'Pilihan terbaik memenuhi kebutuhan khusus warga tanpa mengorbankan pelayanan bagi yang lain.' },
  { c: 'TKP', s: 'Pelayanan Publik', b: 'Warga menyampaikan keluhan dengan nada tinggi karena berkasnya terlambat selesai. Sikap Anda ...', o: ['Mendengarkan, meminta maaf atas keterlambatan, lalu mengecek status dan memberi kepastian waktu', 'Menjelaskan bahwa keterlambatan bukan kesalahan Anda', 'Memanggil petugas keamanan', 'Mendengarkan sampai warga itu tenang', 'Mengarahkannya menulis di kotak saran'], w: [5, 3, 1, 4, 2], x: 'Mendengarkan itu perlu, tetapi nilai tertinggi diberikan pada sikap yang juga menyelesaikan masalah dan memberi kepastian.' },
  { c: 'TKP', s: 'Jejaring Kerja', b: 'Anda ditunjuk memimpin tim dengan anggota dari beberapa bagian yang belum saling mengenal. Langkah pertama Anda ...', o: ['Langsung membagi tugas agar cepat selesai', 'Mengadakan pertemuan untuk saling mengenal, menyamakan tujuan, dan menyepakati cara kerja', 'Mengerjakan bagian terbesar sendiri', 'Menunggu arahan atasan', 'Membuat grup percakapan dan membagikan jadwal'], w: [3, 5, 1, 2, 4], x: 'Tujuan dan cara kerja yang disepakati bersama adalah dasar kerja sama lintas bagian.' },
  { c: 'TKP', s: 'Jejaring Kerja', b: 'Usulan Anda ditolak dalam rapat, dan rapat memilih usulan rekan. Sikap Anda ...', o: ['Tetap menjalankan usulan sendiri', 'Menerima dengan berat hati dan mengerjakan seperlunya', 'Mendukung keputusan dan menyumbangkan bagian usulan Anda yang masih berguna', 'Menerima keputusan dan menjalankan tugas', 'Meminta rapat diulang'], w: [1, 3, 5, 4, 2], x: 'Menerima keputusan bersama sambil tetap berkontribusi aktif menunjukkan kerja sama yang matang.' },
  { c: 'TKP', s: 'Sosial Budaya', b: 'Anda ditempatkan di daerah dengan adat yang sangat berbeda dari daerah asal Anda. Sikap Anda ...', o: ['Mengajukan pindah tugas', 'Mempelajari adat setempat dan terlibat dalam kegiatan warga sambil tetap menjalankan tugas', 'Menghormati adat setempat tanpa perlu ikut terlibat', 'Bergaul dengan sesama perantau saja', 'Mengajak warga mengikuti kebiasaan Anda'], w: [1, 5, 4, 3, 2], x: 'Keterbukaan untuk belajar dan terlibat membuat pelayanan lebih mudah diterima masyarakat.' },
  { c: 'TKP', s: 'Sosial Budaya', b: 'Dua rekan berselisih karena candaan yang menyinggung suku salah satunya. Sikap Anda ...', o: ['Membiarkan karena urusan pribadi', 'Ikut membela yang satu suku dengan Anda', 'Mengajak keduanya bicara, menjelaskan dampak candaan itu, dan membantu mereka berdamai', 'Melaporkan keduanya kepada atasan', 'Meminta keduanya berhenti bertengkar'], w: [2, 1, 5, 3, 4], x: 'Penyelesaian terbaik menyentuh akar masalah dan memulihkan hubungan, bukan hanya menghentikan pertengkaran.' },
  { c: 'TKP', s: 'Teknologi Informasi', b: 'Kantor Anda beralih ke aplikasi persuratan digital. Sebagian rekan senior kesulitan memakainya. Sikap Anda ...', o: ['Mengerjakan semua surat mereka', 'Membuat panduan singkat dan mendampingi mereka sampai lancar', 'Menyarankan kembali ke cara manual', 'Mempelajari aplikasi untuk keperluan sendiri', 'Menjawab bila mereka bertanya'], w: [3, 5, 1, 2, 4], x: 'Pendampingan membuat rekan mandiri dan perubahan berjalan untuk semua, bukan hanya untuk diri sendiri.' },
  { c: 'TKP', s: 'Profesionalisme', b: 'Anda menemukan kesalahan hitung pada laporan yang sudah dikirim kepada pimpinan. Tidak ada orang lain yang menyadarinya. Sikap Anda ...', o: ['Diam karena tidak ada yang tahu', 'Segera melapor, mengirim perbaikan, dan mengecek penyebabnya agar tidak terulang', 'Memperbaikinya pada laporan bulan depan', 'Memperbaiki berkas tanpa memberi tahu', 'Melapor bila pimpinan bertanya'], w: [1, 5, 4, 3, 2], x: 'Mengakui kesalahan dengan cepat dan mencegahnya terulang adalah wujud tanggung jawab profesional.' },
  { c: 'TKP', s: 'Profesionalisme', b: 'Atasan memberi tugas mendesak saat Anda sedang menyelesaikan pekerjaan lain dengan tenggat hari ini. Sikap Anda ...', o: ['Menolak karena sudah penuh', 'Mengerjakan yang mendesak dan membiarkan yang lama terlambat', 'Menyampaikan kondisi kepada atasan, menyepakati prioritas, lalu menyelesaikan keduanya sesuai urutan', 'Mengerjakan keduanya sekaligus dengan terburu-buru', 'Menyerahkan salah satunya kepada rekan tanpa bicara dengan atasan'], w: [1, 3, 5, 4, 2], x: 'Prioritas yang disepakati secara terbuka menjaga mutu dan tenggat kedua pekerjaan.' },
  { c: 'TKP', s: 'Anti Radikalisme', b: 'Di grup percakapan kantor, seorang rekan membagikan ajakan yang membenarkan kekerasan terhadap kelompok lain. Sikap Anda ...', o: ['Keluar dari grup', 'Mengabaikannya', 'Meneruskannya untuk meminta pendapat teman lain', 'Mengingatkan rekan itu secara pribadi, meminta pesannya dihapus, dan melapor sesuai prosedur bila berlanjut', 'Menegurnya di grup dengan keras'], w: [3, 2, 1, 5, 4], x: 'Pencegahan yang baik menghentikan penyebaran, mengajak bicara, dan memakai jalur resmi bila diperlukan.' },
];

export async function seed() {
  if (config.superAdmin.email && config.superAdmin.password && !(await hasAdmin())) {
    if (config.superAdmin.password.length < 8) throw new Error('SUPER_ADMIN_PASSWORD minimal 8 karakter.');
    await createUser(config.superAdmin.name, config.superAdmin.email, config.superAdmin.password, 'super_admin');
    console.log(`[seed] Super Admin dibuat: ${config.superAdmin.email}`);
  }
  if (config.demoMode) {
    let adminId: string | null = null;
    for (const acc of config.demoAccounts) {
      const [existing] = await sql<{ id: string }>('SELECT id FROM users WHERE email = $1', [acc.email]);
      let uid = existing?.id;
      if (!uid) {
        if (acc.role === 'super_admin' && (await hasAdmin())) {
          const [adm] = await sql<{ id: string }>(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE r.code='super_admin' LIMIT 1`);
          adminId = adm?.id ?? null;
          continue;
        }
        const created = await createUser(acc.name, acc.email, acc.password, acc.role);
        uid = created.id;
        console.log(`[seed] Akun uji coba (${acc.label}) dibuat: ${acc.email}`);
      }
      if (acc.role === 'super_admin') adminId = uid;
      if (acc.plan === 'premium' && uid) {
        const [activeSub] = await sql(`SELECT 1 FROM subscriptions WHERE user_id = $1 AND stopped_at IS NULL AND ends_at > now() LIMIT 1`, [uid]);
        if (!activeSub) {
          await tx(async (q) => { await grantPremium(q, uid, 30, adminId ?? uid); });
        }
      }
    }
  }
  if (await getSetting('seeded', false)) return;
  const [any] = await sql('SELECT 1 FROM categories LIMIT 1');
  if (!any) {
    for (const [i, c] of CATS.entries()) {
      const [r] = await sql('INSERT INTO categories (code,name,description,scoring_type,sort_order) VALUES ($1,$2,$3,$4,$5) RETURNING id', [c.code, c.name, c.desc, c.type, i + 1]);
      for (const [j, s] of c.subs.entries()) await sql('INSERT INTO subcategories (category_id,name,sort_order) VALUES ($1,$2,$3)', [r.id, s, j + 1]);
    }
    const cats = await loadCategories();
    await tx(async (q) => {
      const img = (k: string) => saveMedia(Buffer.from(seedImages[k], 'base64'), `${k}.png`, 1e6, q);
      for (const x of QUESTIONS) {
        const media: (string | null)[] = [];
        for (let i = 0; i < 5; i++) media.push(x.oimg ? await img(x.oimg[i]) : null);
        await saveQuestion(q, {
          code: '', category: x.c, subcategory: x.s, type: x.img ? 'gambar' : 'teks', body: x.b, answer: x.k || '', explanation: x.x, difficulty: 'sedang', status: 'terbit',
          questionMedia: x.img ? [await img(x.img)] : [], explanationMedia: x.ximg ? [await img(x.ximg)] : [],
          options: LABELS.map((label, i) => ({ label, body: x.o[i] || '', mediaId: media[i], weight: x.w ? x.w[i] : null })),
        }, cats, null);
      }
      const id = (code: string) => cats.find((c) => c.code === code)!.id;
      const exam = async (title: string, desc: string, min: number, status: string, rows: [string, number, number | null][]) => {
        const [e] = await q(`INSERT INTO exams (title, description, duration_minutes, status) VALUES ($1,$2,$3,$4) RETURNING id`, [title, desc, min, status]);
        for (const [i, [c, n, pass]] of rows.entries()) await q('INSERT INTO exam_sections (exam_id,category_id,question_count,passing_score,sort_order) VALUES ($1,$2,$3,$4,$5)', [e.id, id(c), n, pass, i]);
      };
      await exam('Simulasi Mini SKD', '32 soal dengan pembagian waktu seperti SKD. Ambang batas disesuaikan dengan jumlah soal.', 30, 'terbit', [['TWK', 10, 25], ['TIU', 12, 30], ['TKP', 10, 37]]);
      await exam('Simulasi SKD Lengkap', 'Format 110 soal dalam 100 menit. Terbitkan setelah bank soal mencukupi. Periksa ambang batas sesuai ketentuan seleksi yang berlaku.', 100, 'draf', [['TWK', 30, 65], ['TIU', 35, 80], ['TKP', 45, 166]]);
    });
  }
  await setSetting('seeded', true);
}
