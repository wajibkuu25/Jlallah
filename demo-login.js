(function () {
  'use strict';

  var API_MARKER = 'script.google.com/macros/s/AKfycbwGivD4BeLiqD89yqc8q29MK5bIxnO8tr9ht5k2wiOMTbrSBz5eSVLRiE3h2boYMdmz/exec';
  var SESI_KEY = 'jlallah.sesi';
  var DB_KEY = 'jlallah.demo.db.v1';
  var HIDE_KEY = 'jlallah.demo.bar_hidden';
  var BASE = '/Jlallah';

  var DEMO_ACCOUNTS = [
    {
      id: 'demo-admin',
      token: 'demo-token-admin',
      label: 'Super Admin',
      badge: 'Admin',
      desc: 'Kelola bank soal, ujian, pengguna, konfigurasi & penyimpanan.',
      name: 'Super Admin Demo',
      email: 'admin@jlallah.id',
      password: 'AdminJlallah123',
      role: 'super_admin',
      plan: 'premium',
      exempt: true,
      home: BASE + '/admin',
    },
    {
      id: 'demo-premium',
      token: 'demo-token-premium',
      label: 'Peserta PREMIUM',
      badge: 'PREMIUM',
      desc: 'Akses penuh latihan dan simulasi CAT CPNS tanpa batas.',
      name: 'Peserta Premium',
      email: 'premium@jlallah.id',
      password: 'PremiumJlallah123',
      role: 'user',
      plan: 'premium',
      exempt: false,
      home: BASE + '/belajar',
    },
    {
      id: 'demo-free',
      token: 'demo-token-free',
      label: 'Peserta FREE',
      badge: 'FREE',
      desc: 'Uji coba akun gratis (batas latihan & kunci simulasi).',
      name: 'Peserta Uji Coba',
      email: 'peserta@jlallah.id',
      password: 'PesertaJlallah123',
      role: 'user',
      plan: 'free',
      exempt: false,
      home: BASE + '/belajar',
    },
  ];

  function byEmail(email) {
    var e = String(email || '').trim().toLowerCase();
    return DEMO_ACCOUNTS.find(function (a) { return a.email === e; }) || null;
  }

  function byToken(token) {
    if (!token) return null;
    return DEMO_ACCOUNTS.find(function (a) { return a.token === token; }) || null;
  }

  function getSession() {
    try {
      var raw = JSON.parse(localStorage.getItem(SESI_KEY) || 'null');
      return raw && raw.token ? raw : null;
    } catch (_) {
      return null;
    }
  }

  function isDemoSession() {
    var s = getSession();
    return !!(s && typeof s.token === 'string' && s.token.indexOf('demo-') === 0);
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function daysFromNow(n) {
    return new Date(Date.now() + n * 86400000).toISOString();
  }

  function uid(prefix) {
    return prefix + '-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  async function hashPassword(email, password) {
    var enc = new TextEncoder();
    var key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    var bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('jlallah:' + email.trim().toLowerCase()), iterations: 210000 },
      key,
      256
    );
    return Array.from(new Uint8Array(bits)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  function initialDb() {
    var cats = [
      {
        id: 'cat-twk', code: 'TWK', name: 'Tes Wawasan Kebangsaan',
        description: 'Nasionalisme, integritas, bela negara, pilar negara, dan bahasa Indonesia.',
        scoring_type: 'benar_salah', sort_order: 1,
        subcategories: [
          { id: 'sub-twk-1', category_id: 'cat-twk', name: 'Pilar Negara', sort_order: 1 },
          { id: 'sub-twk-2', category_id: 'cat-twk', name: 'Bahasa Indonesia', sort_order: 2 },
          { id: 'sub-twk-3', category_id: 'cat-twk', name: 'Nasionalisme & Bela Negara', sort_order: 3 },
        ],
      },
      {
        id: 'cat-tiu', code: 'TIU', name: 'Tes Intelegensi Umum',
        description: 'Kemampuan verbal, numerik, dan figural/penalaran logis.',
        scoring_type: 'benar_salah', sort_order: 2,
        subcategories: [
          { id: 'sub-tiu-1', category_id: 'cat-tiu', name: 'Deret & Numerik', sort_order: 1 },
          { id: 'sub-tiu-2', category_id: 'cat-tiu', name: 'Analogi & Silogisme', sort_order: 2 },
        ],
      },
      {
        id: 'cat-tkp', code: 'TKP', name: 'Tes Karakteristik Pribadi',
        description: 'Pelayanan publik, jejaring kerja, sosial budaya, TIK, dan profesionalisme.',
        scoring_type: 'bobot', sort_order: 3,
        subcategories: [
          { id: 'sub-tkp-1', category_id: 'cat-tkp', name: 'Pelayanan Publik', sort_order: 1 },
          { id: 'sub-tkp-2', category_id: 'cat-tkp', name: 'Profesionalisme', sort_order: 2 },
        ],
      },
    ];

    function qBs(id, code, catId, subId, body, opts, correctIdx, explanation) {
      return {
        id: id, code: code, category_id: catId, subcategory_id: subId,
        type: 'pilihan_ganda', body: body, difficulty: 'sedang', status: 'terbit',
        media: [], explanation: explanation, explanationMedia: [],
        options: opts.map(function (text, i) {
          return {
            id: id + '-o' + i, label: 'ABCDE'[i], body: text,
            is_correct: i === correctIdx, weight: i === correctIdx ? 5 : 0, mediaId: null,
          };
        }),
        created_at: daysFromNow(-7),
      };
    }

    function qTkp(id, code, subId, body, optsWeights, explanation) {
      var maxW = Math.max.apply(null, optsWeights.map(function (x) { return x[1]; }));
      return {
        id: id, code: code, category_id: 'cat-tkp', subcategory_id: subId,
        type: 'pilihan_ganda', body: body, difficulty: 'sedang', status: 'terbit',
        media: [], explanation: explanation, explanationMedia: [],
        options: optsWeights.map(function (pair, i) {
          return {
            id: id + '-o' + i, label: 'ABCDE'[i], body: pair[0],
            is_correct: pair[1] === maxW, weight: pair[1], mediaId: null,
          };
        }),
        created_at: daysFromNow(-7),
      };
    }

    var questions = [
      qBs('q-twk-1', 'TWK-001', 'cat-twk', 'sub-twk-1', 'Pasal dalam UUD 1945 yang mengatur bahwa negara berdasar atas Ketuhanan Yang Maha Esa adalah ...', ['Pasal 28 ayat (1)', 'Pasal 29 ayat (1)', 'Pasal 30 ayat (1)', 'Pasal 31 ayat (1)', 'Pasal 33 ayat (1)'], 1, 'Pasal 29 ayat (1) UUD 1945 menegaskan bahwa Negara berdasar atas Ketuhanan Yang Maha Esa.'),
      qBs('q-twk-2', 'TWK-002', 'cat-twk', 'sub-twk-3', 'Hari Kebangkitan Nasional diperingati setiap tanggal ...', ['1 Juni', '20 Mei', '28 Oktober', '10 November', '17 Agustus'], 1, 'Berdirinya Boedi Oetomo pada 20 Mei 1908 diperingati sebagai Hari Kebangkitan Nasional.'),
      qBs('q-twk-3', 'TWK-003', 'cat-twk', 'sub-twk-2', 'Penulisan kata baku sesuai KBBI di bawah ini adalah ...', ['praktek', 'analisa', 'apotik', 'praktik', 'resiko'], 3, 'Bentuk baku menurut KBBI adalah praktik, analisis, apotek, dan risiko.'),
      qBs('q-twk-4', 'TWK-004', 'cat-twk', 'sub-twk-1', 'Semboyan Bhinneka Tunggal Ika berasal dari kitab ...', ['Negarakertagama', 'Sutasoma', 'Pararaton', 'Arjunawiwaha', 'Bharatayuddha'], 1, 'Bhinneka Tunggal Ika dikutip dari Kakawin Sutasoma karya Mpu Tantular.'),
      qBs('q-twk-5', 'TWK-005', 'cat-twk', 'sub-twk-3', 'Sumpah Pemuda diikrarkan pada Kongres Pemuda II tanggal ...', ['20 Mei 1908', '28 Oktober 1928', '1 Juni 1945', '18 Agustus 1945', '10 November 1945'], 1, 'Kongres Pemuda II menghasilkan ikrar Sumpah Pemuda pada 28 Oktober 1928.'),
      qBs('q-twk-6', 'TWK-006', 'cat-twk', 'sub-twk-2', 'Kalimat yang menggunakan ejaan baku untuk penulisan kata depan adalah ...', ['Buku itu disimpan dilemari.', 'Ia berangkat kekantor pagi ini.', 'Surat tersebut dikirim ke daerah.', 'Mereka berkumpul dihalaman sekolah.', 'Kunci tertinggal didalam tas.'], 2, 'Kata depan "di" dan "ke" yang menunjukkan tempat ditulis terpisah dari kata yang mengikutinya.'),

      qBs('q-tiu-1', 'TIU-001', 'cat-tiu', 'sub-tiu-1', '4, 9, 16, 25, 36, ... Bilangan berikutnya adalah ...', ['42', '45', '48', '49', '54'], 3, 'Pola bilangan kuadrat berurutan: 2^2, 3^2, 4^2, 5^2, 6^2, maka selanjutnya 7^2 = 49.'),
      qBs('q-tiu-2', 'TIU-002', 'cat-tiu', 'sub-tiu-1', '15% dari 240 adalah ...', ['24', '30', '36', '40', '42'], 2, '15/100 x 240 = 0,15 x 240 = 36.'),
      qBs('q-tiu-3', 'TIU-003', 'cat-tiu', 'sub-tiu-2', 'DOKTER : PASIEN = GURU : ...', ['Sekolah', 'Buku', 'Murid', 'Kelas', 'Ujian'], 2, 'Hubungan profesi dengan pihak yang dilayani/dididik: Dokter melayani Pasien, Guru mendidik Murid.'),
      qBs('q-tiu-4', 'TIU-004', 'cat-tiu', 'sub-tiu-2', 'Semua ASN wajib disiplin. Sebagian pegawai di ruang A adalah ASN. Kesimpulan yang tepat adalah ...', ['Semua pegawai di ruang A wajib disiplin.', 'Sebagian pegawai di ruang A wajib disiplin.', 'Tidak ada pegawai di ruang A yang disiplin.', 'Semua yang disiplin adalah pegawai ruang A.', 'Pegawai ruang A bukan ASN.'], 1, 'Dari premis umum (semua ASN disiplin) dan premis partikular (sebagian ruang A adalah ASN), kesimpulannya sebagian pegawai di ruang A wajib disiplin.'),
      qBs('q-tiu-5', 'TIU-005', 'cat-tiu', 'sub-tiu-1', 'Jika 3x + 7 = 28, maka nilai 2x - 1 adalah ...', ['11', '13', '14', '15', '17'], 1, '3x = 21 sehingga x = 7. Maka 2(7) - 1 = 13.'),
      qBs('q-tiu-6', 'TIU-006', 'cat-tiu', 'sub-tiu-1', 'Sebuah mobil menempuh 180 km dalam 3 jam. Dengan kecepatan sama, jarak yang ditempuh dalam 5 jam adalah ...', ['240 km', '270 km', '300 km', '320 km', '360 km'], 2, 'Kecepatan = 180/3 = 60 km/jam. Dalam 5 jam = 60 x 5 = 300 km.'),

      qTkp('q-tkp-1', 'TKP-001', 'sub-tkp-1', 'Saat jam istirahat, seorang warga lanjut usia datang mengurus dokumen yang mendesak karena berasal dari desa jauh. Sikap Anda adalah ...', [
        ['Meminta warga menunggu sampai jam istirahat selesai tanpa penjelasan.', 1],
        ['Menyarankan warga datang kembali besok pagi.', 2],
        ['Meminta rekan lain yang menggantikan sementara Anda istirahat.', 3],
        ['Memberi penjelasan ramah dan mengarahkan ke loket piket layanan cepat.', 4],
        ['Membantu melayani kebutuhan mendesaknya terlebih dahulu secara sigap dan ramah.', 5],
      ], 'Pelayanan publik mengutamakan empati, responsif, dan solusi cepat terutama bagi kelompok rentan/lansia.'),
      qTkp('q-tkp-2', 'TKP-002', 'sub-tkp-2', 'Atasan meminta laporan diselesaikan lebih cepat dari jadwal semula karena dibutuhkan untuk rapat pimpinan. Tindakan Anda ...', [
        ['Mengeluh karena beban kerja sudah terlalu banyak.', 1],
        ['Menunda pekerjaan lain dan mengerjakan seadanya agar cepat selesai.', 2],
        ['Mengerjakan sesuai jadwal lama karena sudah direncanakan.', 3],
        ['Menyusun prioritas kerja dan mengupayakan selesai tepat waktu.', 4],
        ['Segera memetakan prioritas, berkoordinasi bila perlu, dan menyelesaikan laporan dengan teliti tepat waktu.', 5],
      ], 'Profesionalisme menuntut adaptif terhadap target mendesak tanpa mengorbankan kualitas dan ketelitian.'),
      qTkp('q-tkp-3', 'TKP-003', 'sub-tkp-1', 'Pemohon layanan marah karena antrean panjang akibat gangguan sistem. Respon terbaik Anda adalah ...', [
        ['Membalas dengan nada tinggi agar pemohon tenang.', 1],
        ['Mengabaikan keluhannya karena gangguan bukan salah Anda.', 2],
        ['Menyuruh pemohon melapor ke bagian IT saja.', 3],
        ['Meminta maaf dan meminta pemohon menunggu dengan sabar.', 4],
        ['Mendengarkan dengan tenang, meminta maaf, menjelaskan estimasi perbaikan, dan menawarkan solusi antrean yang tertib.', 5],
      ], 'Komunikasi empatik, transparan, dan solutif adalah standar utama pelayanan publik.'),
      qTkp('q-tkp-4', 'TKP-004', 'sub-tkp-2', 'Anda menemukan kesalahan kecil pada data laporan yang sudah siap dikirim oleh rekan satu tim. Sikap Anda adalah ...', [
        ['Membiarkannya karena bukan bagian tugas Anda.', 1],
        ['Melaporkan langsung kesalahannya ke atasan.', 2],
        ['Membicarakannya di belakang rekan tersebut.', 3],
        ['Memberitahu rekan bahwa ada kesalahan agar ia perbaiki sendiri.', 4],
        ['Menyampaikan secara sopan dan bersama-sama segera memperbaikinya sebelum dikirim.', 5],
      ], 'Kolaborasi dan integritas tim diwujudkan dengan koreksi konstruktif dan kerja sama perbaikan.'),
      qTkp('q-tkp-5', 'TKP-005', 'sub-tkp-2', 'Instansi Anda menerapkan aplikasi digital baru yang belum familiar bagi sebagian pegawai senior. Sikap Anda adalah ...', [
        ['Tetap memakai cara manual yang lama.', 1],
        ['Mempelajari sendiri tanpa peduli rekan lain.', 2],
        ['Menunggu pelatihan resmi baru mau mencoba.', 3],
        ['Mempelajari aplikasi baru dan menggunakannya untuk pekerjaan sendiri.', 4],
        ['Aktif mempelajari aplikasi baru dan bersedia membantu rekan senior agar tim cepat beradaptasi.', 5],
      ], 'Penguasaan TIK yang dibarengi jejaring kerja membantu transformasi digital instansi lebih lancar.'),
      qTkp('q-tkp-6', 'TKP-006', 'sub-tkp-1', 'Seorang kenalan meminta berkasnya didahulukan melewati antrean resmi dengan imbalan ucapan terima kasih. Sikap Anda adalah ...', [
        ['Mendahulukannya diam-diam agar tidak terlihat.', 1],
        ['Meminta izin atasan agar kenalan bisa didahulukan.', 2],
        ['Menolak dengan kasar agar tidak mengulangi.', 3],
        ['Menolak permintaan tersebut tanpa banyak bicara.', 4],
        ['Menolak secara sopan dan tegas, lalu mengarahkannya mengikuti antrean sesuai prosedur yang adil bagi semua.', 5],
      ], 'Integritas pelayanan publik mewajibkan perlakuan adil, bebas diskriminasi, dan sesuai prosedur.'),
    ];

    var exams = [
      {
        id: 'exam-skd-mini',
        title: 'Simulasi Mini SKD CPNS (Demo)',
        description: 'Paket simulasi cepat TWK, TIU, dan TKP lengkap dengan ambang batas dan pembahasan.',
        duration_minutes: 20,
        status: 'terbit',
        pick_mode: 'otomatis',
        shuffle_questions: true,
        shuffle_options: false,
        allow_resume: true,
        max_attempts: 0,
        review_mode: 'langsung',
        opens_at: null,
        closes_at: null,
        sections: [
          { category_id: 'cat-twk', code: 'TWK', count: 5, passing: 15, sort_order: 1 },
          { category_id: 'cat-tiu', code: 'TIU', count: 5, passing: 15, sort_order: 2 },
          { category_id: 'cat-tkp', code: 'TKP', count: 5, passing: 18, sort_order: 3 },
        ],
      },
    ];

    var users = DEMO_ACCOUNTS.map(function (a) {
      return {
        id: a.id,
        name: a.name,
        email: a.email,
        role: a.role,
        is_active: true,
        plan: a.plan,
        premium_until: a.plan === 'premium' && !a.exempt ? daysFromNow(30) : null,
        last_login_at: nowIso(),
        created_at: daysFromNow(-10),
      };
    });

    var learningConfig = {
      plans: {
        free: {
          code: 'free', name: 'FREE', is_active: true,
          session_questions: 7, wrong_limit: 9, wrong_period: 'hari',
          study_minutes: 45, study_period: 'hari',
          feature_practice: true, feature_exam: false, feature_review: true,
        },
        premium: {
          code: 'premium', name: 'PREMIUM', is_active: true,
          session_questions: 100, wrong_limit: 0, wrong_period: 'sesi',
          study_minutes: null, study_period: 'hari',
          feature_practice: true, feature_exam: true, feature_review: true,
        },
      },
      packages: [
        { id: 'pkg-30', name: 'PREMIUM 30 Hari', days: 30, price: 49000 },
        { id: 'pkg-90', name: 'PREMIUM 90 Hari', days: 90, price: 119000 },
      ],
      payment_info: 'Mode Demo: tidak perlu transfer sungguhan. Gunakan tombol Login Cepat Peserta PREMIUM di atas.',
    };

    return {
      categories: cats,
      questions: questions,
      exams: exams,
      users: users,
      attempts: [],
      subscriptionRequests: [],
      learningConfig: learningConfig,
      settings: { registration_open: true },
      audit: [
        { id: 'aud-1', name: 'Super Admin Demo', action: 'auth.login', detail: { email: 'admin@jlallah.id' }, created_at: nowIso() },
      ],
      backups: [
        { name: 'Jlallah_Database_backup_demo', url: 'https://drive.google.com/drive/folders/1SEvv78wTlWxXRBkOXR9Ed3Y9wD4nZcDW', at: daysFromNow(-1) },
      ],
    };
  }

  function loadDb() {
    try {
      var raw = JSON.parse(localStorage.getItem(DB_KEY) || 'null');
      if (raw && Array.isArray(raw.categories) && Array.isArray(raw.questions)) return raw;
    } catch (_) {}
    var fresh = initialDb();
    saveDb(fresh);
    return fresh;
  }

  function saveDb(db) {
    try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (_) {}
  }

  function addAudit(db, user, action, detail) {
    db.audit.unshift({
      id: uid('aud'),
      name: user ? user.name : 'Sistem',
      action: action,
      detail: detail || {},
      created_at: nowIso(),
    });
    if (db.audit.length > 100) db.audit.length = 100;
  }

  function categoriesWithCounts(db) {
    var pub = db.questions.filter(function (q) { return q.status === 'terbit'; });
    return db.categories.map(function (c) {
      var cCount = pub.filter(function (q) { return q.category_id === c.id; }).length;
      return {
        id: c.id, code: c.code, name: c.name, description: c.description,
        scoring_type: c.scoring_type, sort_order: c.sort_order, question_count: cCount,
        subcategories: (c.subcategories || []).map(function (s) {
          return {
            id: s.id, category_id: c.id, name: s.name, sort_order: s.sort_order,
            question_count: pub.filter(function (q) { return q.subcategory_id === s.id; }).length,
          };
        }),
      };
    });
  }

  function userAccess(db, user) {
    var rec = db.users.find(function (u) { return u.id === user.id; }) || user;
    var exempt = rec.role === 'super_admin';
    var planCode = exempt ? 'premium' : (rec.plan || 'free');
    var plan = db.learningConfig.plans[planCode] || db.learningConfig.plans.free;
    var myFinished = db.attempts.filter(function (a) { return a.userId === rec.id && a.status === 'selesai'; });
    var studyUsedMs = myFinished.reduce(function (s, a) { return s + (a.durationMs || 0); }, 0);
    var wrongUsed = myFinished.reduce(function (s, a) { return s + (a.wrong || 0); }, 0);
    var studyLimitMs = !exempt && plan.study_minutes ? plan.study_minutes * 60000 : null;
    var wrongLimit = !exempt && plan.wrong_limit ? plan.wrong_limit : null;
    var studyRemainingMs = studyLimitMs === null ? null : Math.max(0, studyLimitMs - studyUsedMs);
    var wrongRemaining = wrongLimit === null ? null : Math.max(0, wrongLimit - wrongUsed);
    var locked = (!exempt && !plan.is_active) || (studyRemainingMs !== null && studyRemainingMs <= 0) || (wrongRemaining !== null && wrongRemaining <= 0);
    return {
      plan: planCode,
      planName: plan.name,
      exempt: exempt,
      locked: locked,
      message: locked ? 'Batas belajar paket FREE hari ini sudah habis. Coba akun PREMIUM atau atur ulang dari Admin.' : null,
      premiumUntil: rec.premium_until || null,
      sessionQuestions: exempt ? 100 : (plan.session_questions || 7),
      wrongLimit: wrongLimit,
      wrongRemaining: wrongRemaining,
      wrongPeriod: plan.wrong_period || 'hari',
      studyLimitMs: studyLimitMs,
      studyRemainingMs: studyRemainingMs,
      studyUsedMs: studyUsedMs,
      studyPeriod: plan.study_period || 'hari',
      features: {
        practice: exempt ? true : !!plan.feature_practice,
        exam: exempt ? true : !!plan.feature_exam,
        review: exempt ? true : !!plan.feature_review,
      },
    };
  }

  function computeUserStats(db, userId) {
    var done = db.attempts.filter(function (a) { return a.userId === userId && a.status === 'selesai'; });
    var totals = {
      attempts: done.length,
      exams: done.filter(function (a) { return a.mode === 'ujian'; }).length,
      answered: 0, correct: 0, wrong: 0, duration_ms: 0, avg_time_ms: 0, best: 0,
    };
    var catMap = {};
    db.categories.forEach(function (c) { catMap[c.id] = { code: c.code, score: 0, max: 0, ms: 0, count: 0 }; });
    done.forEach(function (a) {
      totals.answered += a.answered || 0;
      totals.correct += a.correct || 0;
      totals.wrong += a.wrong || 0;
      totals.duration_ms += a.durationMs || 0;
      if (a.mode === 'ujian' && a.totalScore > totals.best) totals.best = a.totalScore;
      (a.sections || []).forEach(function (sec) {
        if (!catMap[sec.categoryId]) catMap[sec.categoryId] = { code: sec.code, score: 0, max: 0, ms: 0, count: 0 };
        catMap[sec.categoryId].score += sec.score || 0;
        catMap[sec.categoryId].max += sec.max || 0;
        catMap[sec.categoryId].ms += sec.ms || 0;
        catMap[sec.categoryId].count += sec.total || 0;
      });
    });
    totals.avg_time_ms = totals.answered ? Math.round(totals.duration_ms / totals.answered) : 0;
    var trend = done.slice(-10).map(function (a, i) {
      return { label: '#' + (i + 1), rate: a.maxScore ? a.totalScore / a.maxScore : 0, score: a.totalScore, max: a.maxScore, title: a.title };
    });
    var categories = Object.keys(catMap).map(function (k) {
      var x = catMap[k];
      return { code: x.code, rate: x.max ? x.score / x.max : 0, avgMs: x.count ? Math.round(x.ms / x.count) : 0 };
    });
    var insights = done.length
      ? [{ kind: 'baik', text: 'Anda sudah menyelesaikan ' + done.length + ' sesi di mode demo. Buka pembahasan untuk meninjau setiap soal.' }]
      : [{ kind: 'info', text: 'Mulai latihan pertama Anda untuk melihat analisis nilai dan waktu per soal.' }];
    return { totals: totals, trend: trend, categories: categories, insights: insights, recommendations: [] };
  }

  function finishAttempt(db, attempt) {
    if (attempt.status === 'selesai') return attempt;
    var catById = {};
    db.categories.forEach(function (c) { catById[c.id] = c; });
    var subName = {};
    db.categories.forEach(function (c) { (c.subcategories || []).forEach(function (s) { subName[s.id] = s.name; }); });

    var totalScore = 0, maxScore = 0, correct = 0, wrong = 0, empty = 0, answered = 0, totalMs = 0;
    var secMap = {};
    var peta = [];
    var fastest = null, slowest = null;

    attempt.items.forEach(function (it, idx) {
      var q = db.questions.find(function (x) { return x.id === it.questionId; });
      if (!q) return;
      var cat = catById[q.category_id] || { id: q.category_id, code: 'UMUM', scoring_type: 'benar_salah' };
      var isBobot = cat.scoring_type === 'bobot';
      var qMax = Math.max.apply(null, q.options.map(function (o) { return o.weight || 0; }).concat([5]));
      var chosen = it.optionId ? q.options.find(function (o) { return o.id === it.optionId; }) : null;
      var score = chosen ? (chosen.weight || 0) : 0;
      var status = !chosen ? 'kosong' : (isBobot ? (score === qMax ? 'benar' : 'sebagian') : (chosen.is_correct ? 'benar' : 'salah'));
      var ms = Math.max(1000, Number(attempt.times[q.id] || 5000));
      totalScore += score;
      maxScore += qMax;
      totalMs += ms;
      if (!chosen) empty++;
      else {
        answered++;
        if (chosen.is_correct || (isBobot && score === qMax)) correct++;
        else wrong++;
      }
      it.score = score;
      it.maxScore = qMax;
      it.status = status === 'sebagian' ? 'benar' : status;
      it.timeMs = ms;
      peta.push({ s: status, ms: ms });
      if (!fastest || ms < fastest.ms) fastest = { position: idx + 1, ms: ms };
      if (!slowest || ms > slowest.ms) slowest = { position: idx + 1, ms: ms };

      if (!secMap[cat.id]) {
        var examSec = (attempt.examSections || []).find(function (s) { return s.category_id === cat.id; });
        secMap[cat.id] = {
          categoryId: cat.id, code: cat.code, scoringType: cat.scoring_type,
          score: 0, max: 0, total: 0, ms: 0,
          passing: examSec ? examSec.passing : null, subsMap: {},
        };
      }
      var sec = secMap[cat.id];
      sec.score += score; sec.max += qMax; sec.total += 1; sec.ms += ms;
      var sid = q.subcategory_id || 'umum';
      if (!sec.subsMap[sid]) sec.subsMap[sid] = { id: sid, name: subName[sid] || cat.code, total: 0, score: 0, max: 0, ms: 0 };
      sec.subsMap[sid].total += 1; sec.subsMap[sid].score += score; sec.subsMap[sid].max += qMax; sec.subsMap[sid].ms += ms;
    });

    var sections = Object.keys(secMap).map(function (k) {
      var s = secMap[k];
      return {
        categoryId: s.categoryId, code: s.code, scoringType: s.scoringType,
        score: s.score, max: s.max, total: s.total, ms: s.ms,
        passing: s.passing,
        passed: s.passing === null ? null : s.score >= s.passing,
        subs: Object.keys(s.subsMap).map(function (sk) { return s.subsMap[sk]; }),
      };
    });
    var hasPassing = sections.some(function (s) { return s.passing !== null; });
    attempt.status = 'selesai';
    attempt.finishedAt = nowIso();
    attempt.totalScore = totalScore;
    attempt.maxScore = maxScore;
    attempt.correct = correct;
    attempt.wrong = wrong;
    attempt.empty = empty;
    attempt.answered = answered;
    attempt.totalQuestions = attempt.items.length;
    attempt.durationMs = totalMs;
    attempt.avgTimeMs = attempt.items.length ? Math.round(totalMs / attempt.items.length) : 0;
    attempt.passed = hasPassing ? sections.every(function (s) { return s.passing === null || s.passed; }) : null;
    attempt.sections = sections;
    attempt.peta = peta;
    attempt.fastest = fastest;
    attempt.slowest = slowest;
    saveDb(db);
    return attempt;
  }

  function attemptListItem(a) {
    return {
      id: a.id, title: a.title, mode: a.mode, status: a.status,
      total_score: a.totalScore || 0, max_score: a.maxScore || 0,
      passed: a.passed === undefined ? null : a.passed,
      started_at: a.startedAt, finished_at: a.finishedAt || null,
    };
  }

  function ok(data) { return { ok: true, data: data }; }
  function err(status, message, code) { return { ok: false, status: status, code: code || 'error', message: message }; }

  async function handleDemoApi(method, rawPath, body, token) {
    var db = loadDb();
    var u = new URL('https://demo.local' + rawPath);
    var p = u.pathname;
    var qs = u.searchParams;
    var sessionAcc = byToken(token);
    var sessionUser = sessionAcc ? (db.users.find(function (x) { return x.id === sessionAcc.id; }) || sessionAcc) : null;

    // Public auth & categories
    if (method === 'GET' && p === '/auth/status') {
      return ok({ needsSetup: false, setupKeyRequired: false, registrationOpen: db.settings.registration_open });
    }
    if (method === 'GET' && p === '/categories') {
      return ok({ items: categoriesWithCounts(db) });
    }
    if (method === 'POST' && p === '/auth/login') {
      var email = String((body && body.email) || '').trim().toLowerCase();
      var acc = byEmail(email);
      if (!acc) return err(401, 'Di mode demo, gunakan akun demo (admin@jlallah.id, premium@jlallah.id, atau peserta@jlallah.id).', 'invalid_credentials');
      var expectedHash = await hashPassword(acc.email, acc.password);
      var provided = String((body && body.password) || '');
      if (provided !== acc.password && provided !== expectedHash) {
        return err(401, 'Kata sandi salah. Sandi demo untuk ' + acc.email + ' adalah ' + acc.password + '.', 'invalid_credentials');
      }
      var rec = db.users.find(function (x) { return x.id === acc.id; }) || acc;
      rec.last_login_at = nowIso();
      addAudit(db, rec, 'auth.login', { email: rec.email });
      saveDb(db);
      return ok({ accessToken: acc.token, user: { id: rec.id, name: rec.name, email: rec.email, role: rec.role } });
    }
    if (method === 'POST' && p === '/auth/register') {
      var rEmail = String((body && body.email) || '').trim().toLowerCase();
      var rName = String((body && body.name) || 'Peserta Baru').trim();
      var existing = db.users.find(function (x) { return x.email === rEmail; });
      if (existing) return err(409, 'Email sudah terdaftar di mode demo.');
      var newU = { id: uid('demo-user'), name: rName, email: rEmail, role: 'user', is_active: true, plan: 'free', premium_until: null, last_login_at: nowIso(), created_at: nowIso() };
      var newTok = 'demo-token-' + newU.id;
      DEMO_ACCOUNTS.push({ id: newU.id, token: newTok, label: rName, badge: 'FREE', desc: 'Akun demo baru', name: rName, email: rEmail, password: '', role: 'user', plan: 'free', exempt: false, home: BASE + '/belajar' });
      db.users.push(newU);
      addAudit(db, newU, 'auth.register', { email: rEmail });
      saveDb(db);
      return ok({ accessToken: newTok, user: { id: newU.id, name: newU.name, email: newU.email, role: newU.role } });
    }

    if (!sessionUser) return err(401, 'Sesi berakhir. Silakan masuk kembali.', 'unauthorized');

    if (method === 'GET' && p === '/auth/me') {
      return ok({ user: { id: sessionUser.id, name: sessionUser.name, email: sessionUser.email, role: sessionUser.role } });
    }
    if (method === 'PATCH' && p === '/auth/me') {
      if (body && body.name) sessionUser.name = String(body.name).trim();
      saveDb(db);
      return ok({ user: { id: sessionUser.id, name: sessionUser.name, email: sessionUser.email, role: sessionUser.role } });
    }
    if (method === 'POST' && p === '/auth/change-password') {
      addAudit(db, sessionUser, 'auth.change_password', {});
      saveDb(db);
      return ok({ ok: true });
    }

    // Learner endpoints
    if (method === 'GET' && p === '/me/access') {
      return ok(userAccess(db, sessionUser));
    }
    if (method === 'GET' && p === '/me/home') {
      var recent = db.attempts.filter(function (a) { return a.userId === sessionUser.id; }).slice(0, 5).map(attemptListItem);
      return ok({ access: userAccess(db, sessionUser), stats: computeUserStats(db, sessionUser.id), recent: recent });
    }
    if (method === 'GET' && p === '/attempts') {
      var list = db.attempts.filter(function (a) { return a.userId === sessionUser.id; }).map(attemptListItem);
      return ok({ items: list, total: list.length, page: 1, pages: 1, limit: 20 });
    }
    if (method === 'GET' && p === '/exams') {
      var exItems = db.exams.filter(function (e) { return e.status === 'terbit'; }).map(function (e) {
        var running = db.attempts.find(function (a) { return a.userId === sessionUser.id && a.examId === e.id && a.status === 'berlangsung'; });
        var myCount = db.attempts.filter(function (a) { return a.userId === sessionUser.id && a.examId === e.id && a.status === 'selesai'; }).length;
        return {
          id: e.id, title: e.title, description: e.description, duration_minutes: e.duration_minutes,
          allow_resume: e.allow_resume, max_attempts: e.max_attempts || 0, opens_at: e.opens_at, closes_at: e.closes_at,
          sections: e.sections, question_count: e.sections.reduce(function (s, x) { return s + x.count; }, 0),
          running_attempt_id: running ? running.id : null, my_attempts: myCount, shortage: [],
        };
      });
      return ok({ items: exItems });
    }
    if (method === 'POST' && p === '/practice') {
      var catId = body && body.categoryId;
      var subId = body && body.subcategoryId;
      var pool = db.questions.filter(function (q) {
        return q.status === 'terbit' && (!catId || q.category_id === catId) && (!subId || q.subcategory_id === subId);
      });
      if (!pool.length) return err(400, 'Belum ada soal di kategori ini.');
      var accInfo = userAccess(db, sessionUser);
      var cnt = Math.min(Number((body && body.count) || 5), pool.length, accInfo.sessionQuestions);
      var picked = pool.slice(0, cnt);
      var cat = db.categories.find(function (c) { return c.id === catId; });
      var mins = body && body.timed ? Math.max(1, Math.ceil((cnt * 55) / 60)) : null;
      var att = {
        id: uid('att'), userId: sessionUser.id, examId: null, mode: 'latihan',
        title: 'Latihan ' + (cat ? cat.code : 'CPNS') + ' (' + cnt + ' soal)',
        status: 'berlangsung', startedAt: nowIso(), durationMinutes: mins,
        expiresAt: mins ? new Date(Date.now() + mins * 60000).toISOString() : null,
        currentPosition: 1, times: {},
        items: picked.map(function (q, i) { return { questionId: q.id, position: i + 1, optionId: null, flagged: false }; }),
      };
      db.attempts.unshift(att);
      saveDb(db);
      return ok({ attemptId: att.id });
    }
    var mExamStart = p.match(/^\/exams\/([^/]+)\/start$/);
    if (method === 'POST' && mExamStart) {
      var ex = db.exams.find(function (x) { return x.id === mExamStart[1]; });
      if (!ex) return err(404, 'Simulasi tidak ditemukan.');
      var existingRun = db.attempts.find(function (a) { return a.userId === sessionUser.id && a.examId === ex.id && a.status === 'berlangsung'; });
      if (existingRun) return ok({ attemptId: existingRun.id });
      var pickedQs = [];
      ex.sections.forEach(function (sec) {
        var cPool = db.questions.filter(function (q) { return q.status === 'terbit' && q.category_id === sec.category_id; });
        pickedQs = pickedQs.concat(cPool.slice(0, sec.count));
      });
      var att2 = {
        id: uid('att'), userId: sessionUser.id, examId: ex.id, mode: 'ujian',
        title: ex.title, status: 'berlangsung', startedAt: nowIso(), durationMinutes: ex.duration_minutes,
        expiresAt: new Date(Date.now() + ex.duration_minutes * 60000).toISOString(),
        currentPosition: 1, times: {}, examSections: ex.sections,
        items: pickedQs.map(function (q, i) { return { questionId: q.id, position: i + 1, optionId: null, flagged: false }; }),
      };
      db.attempts.unshift(att2);
      addAudit(db, sessionUser, 'ujian.mulai', { judul: ex.title });
      saveDb(db);
      return ok({ attemptId: att2.id });
    }

    var mAtt = p.match(/^\/attempts\/([^/]+)(?:\/(progress|finish|result|review))?$/);
    if (mAtt) {
      var attObj = db.attempts.find(function (a) { return a.id === mAtt[1]; });
      if (!attObj) return err(404, 'Sesi ujian tidak ditemukan.');
      var subAction = mAtt[2] || '';
      if (method === 'GET' && !subAction) {
        var catCode = {};
        db.categories.forEach(function (c) { catCode[c.id] = c.code; });
        var qsList = attObj.items.map(function (it) {
          var q = db.questions.find(function (x) { return x.id === it.questionId; });
          return {
            id: q.id, position: it.position, category: catCode[q.category_id] || 'CPNS',
            body: q.body, media: q.media || [], optionId: it.optionId, flagged: !!it.flagged,
            options: q.options.map(function (o) { return { id: o.id, label: o.label, body: o.body, mediaId: o.mediaId || null }; }),
          };
        });
        return ok({
          id: attObj.id, title: attObj.title, mode: attObj.mode, status: attObj.status,
          serverTime: nowIso(), expiresAt: attObj.expiresAt, warnMinutes: 5,
          allowResume: true, currentPosition: attObj.currentPosition || 1,
          times: attObj.times || {}, questions: qsList,
        });
      }
      if (method === 'PUT' && subAction === 'progress') {
        if (attObj.status === 'selesai') return ok({ finished: true, serverTime: nowIso() });
        if (body && Array.isArray(body.answers)) {
          body.answers.forEach(function (ans) {
            var it = attObj.items.find(function (x) { return x.questionId === ans.questionId; });
            if (it) {
              if ('optionId' in ans) it.optionId = ans.optionId;
              if ('flagged' in ans) it.flagged = !!ans.flagged;
            }
          });
        }
        if (body && body.times) Object.assign(attObj.times, body.times);
        if (body && body.currentPosition) attObj.currentPosition = body.currentPosition;
        saveDb(db);
        return ok({ finished: false, serverTime: nowIso() });
      }
      if (method === 'POST' && subAction === 'finish') {
        if (body && Array.isArray(body.answers)) {
          body.answers.forEach(function (ans) {
            var it = attObj.items.find(function (x) { return x.questionId === ans.questionId; });
            if (it) {
              if ('optionId' in ans) it.optionId = ans.optionId;
              if ('flagged' in ans) it.flagged = !!ans.flagged;
            }
          });
        }
        if (body && body.times) Object.assign(attObj.times, body.times);
        finishAttempt(db, attObj);
        return ok({ ok: true, id: attObj.id });
      }
      if (method === 'GET' && subAction === 'result') {
        if (attObj.status !== 'selesai') finishAttempt(db, attObj);
        return ok({
          id: attObj.id, title: attObj.title, mode: attObj.mode, examId: attObj.examId,
          finishedAt: attObj.finishedAt, finishReason: 'selesai',
          totalScore: attObj.totalScore, maxScore: attObj.maxScore, passed: attObj.passed,
          correct: attObj.correct, wrong: attObj.wrong, empty: attObj.empty,
          answered: attObj.answered, totalQuestions: attObj.totalQuestions,
          durationMs: attObj.durationMs, durationMinutes: attObj.durationMinutes,
          avgTimeMs: attObj.avgTimeMs, fastest: attObj.fastest, slowest: attObj.slowest,
          sections: attObj.sections, peta: attObj.peta,
          review: { open: true, reason: null, at: null },
          access: userAccess(db, sessionUser),
          recommendations: [],
        });
      }
      if (method === 'GET' && subAction === 'review') {
        if (attObj.status !== 'selesai') finishAttempt(db, attObj);
        var catMap2 = {};
        var subMap2 = {};
        db.categories.forEach(function (c) {
          catMap2[c.id] = c;
          (c.subcategories || []).forEach(function (s) { subMap2[s.id] = s.name; });
        });
        var revItems = attObj.items.map(function (it) {
          var q = db.questions.find(function (x) { return x.id === it.questionId; });
          var cat = catMap2[q.category_id] || { code: 'CPNS', scoring_type: 'benar_salah' };
          return {
            position: it.position, category: cat.code, subcategory: subMap2[q.subcategory_id] || '',
            scoringType: cat.scoring_type, body: q.body, media: q.media || [],
            optionId: it.optionId, score: it.score || 0, maxScore: it.maxScore || 5,
            status: it.status || 'kosong', timeMs: it.timeMs || 5000,
            explanation: q.explanation || '', explanationMedia: q.explanationMedia || [],
            options: q.options.map(function (o) {
              return { id: o.id, label: o.label, body: o.body, weight: o.weight, isCorrect: !!o.is_correct, mediaId: o.mediaId || null };
            }),
          };
        });
        return ok({ title: attObj.title, open: true, reason: null, at: null, items: revItems });
      }
    }

    if (method === 'GET' && p === '/subscription') {
      return ok({
        plans: db.learningConfig.plans,
        packages: db.learningConfig.packages,
        paymentInfo: db.learningConfig.payment_info,
        requests: db.subscriptionRequests.filter(function (r) { return r.user_id === sessionUser.id; }),
      });
    }
    if (method === 'POST' && p === '/subscription/requests') {
      var pkg = db.learningConfig.packages.find(function (x) { return x.id === (body && body.packageId); }) || db.learningConfig.packages[0];
      var reqObj = {
        id: uid('sub'), user_id: sessionUser.id, user_name: sessionUser.name, user_email: sessionUser.email,
        package_name: pkg.name, days: pkg.days, price: pkg.price,
        sender_name: (body && body.senderName) || sessionUser.name, status: 'menunggu', note: '', created_at: nowIso(),
      };
      db.subscriptionRequests.unshift(reqObj);
      addAudit(db, sessionUser, 'langganan.minta', { email: sessionUser.email, hari: pkg.days });
      saveDb(db);
      return ok(reqObj);
    }

    // Admin endpoints
    if (p.indexOf('/admin/') === 0) {
      if (sessionUser.role !== 'super_admin') return err(403, 'Hanya Super Admin yang dapat membuka halaman ini.');

      if (method === 'GET' && p === '/admin/dashboard') {
        var pubQ = db.questions.filter(function (q) { return q.status === 'terbit'; });
        return ok({
          counts: {
            users: db.users.filter(function (u) { return u.role !== 'super_admin'; }).length,
            premium: db.users.filter(function (u) { return u.role !== 'super_admin' && u.plan === 'premium'; }).length,
            active_users: db.users.length,
            questions: db.questions.length,
            published: pubQ.length,
            exams: db.exams.length,
            finished: db.attempts.filter(function (a) { return a.status === 'selesai'; }).length,
            running: db.attempts.filter(function (a) { return a.status === 'berlangsung'; }).length,
            pending_requests: db.subscriptionRequests.filter(function (r) { return r.status === 'menunggu'; }).length,
          },
          usage: [
            { day: 'H-4', total: 2 }, { day: 'H-3', total: 4 }, { day: 'H-2', total: 3 },
            { day: 'H-1', total: 5 }, { day: 'Hari ini', total: Math.max(1, db.attempts.length) },
          ],
          byCategory: db.categories.map(function (c) {
            return {
              code: c.code,
              published: db.questions.filter(function (q) { return q.category_id === c.id && q.status === 'terbit'; }).length,
              total: db.questions.filter(function (q) { return q.category_id === c.id; }).length,
            };
          }),
          recent: db.audit.slice(0, 8),
        });
      }

      if (method === 'GET' && p === '/admin/questions') {
        var qText = (qs.get('q') || '').toLowerCase();
        var fCat = qs.get('category') || '';
        var fSub = qs.get('subcategory') || '';
        var fSt = qs.get('status') || '';
        var catCodeMap = {};
        var subNameMap = {};
        db.categories.forEach(function (c) {
          catCodeMap[c.id] = c.code;
          (c.subcategories || []).forEach(function (s) { subNameMap[s.id] = s.name; });
        });
        var filtered = db.questions.filter(function (q) {
          if (fCat && q.category_id !== fCat) return false;
          if (fSub && q.subcategory_id !== fSub) return false;
          if (fSt && q.status !== fSt) return false;
          if (qText && (q.body + ' ' + q.code).toLowerCase().indexOf(qText) === -1) return false;
          return true;
        }).map(function (q) {
          return {
            id: q.id, code: q.code, body: q.body, status: q.status, difficulty: q.difficulty,
            category_code: catCodeMap[q.category_id] || '-', subcategory_name: subNameMap[q.subcategory_id] || '-',
            created_at: q.created_at,
          };
        });
        return ok({ items: filtered, total: filtered.length, page: 1, pages: 1, limit: 50 });
      }

      if (method === 'POST' && p === '/admin/questions/bulk') {
        var ids = (body && body.ids) || [];
        var act = body && body.action;
        if (act === 'hapus') db.questions = db.questions.filter(function (q) { return ids.indexOf(q.id) === -1; });
        else if (act === 'terbit' || act === 'draf') db.questions.forEach(function (q) { if (ids.indexOf(q.id) !== -1) q.status = act; });
        saveDb(db);
        return ok({ ok: true });
      }

      if (method === 'GET' && p === '/admin/exams') {
        return ok({
          items: db.exams.map(function (e) {
            return {
              id: e.id, title: e.title, status: e.status, pick_mode: e.pick_mode, manual_count: 0,
              duration_minutes: e.duration_minutes, sections: e.sections, shortage: [],
              attempts: db.attempts.filter(function (a) { return a.examId === e.id; }).length,
            };
          }),
        });
      }

      if (method === 'GET' && p === '/admin/users') {
        var uq = (qs.get('q') || '').toLowerCase();
        var uItems = db.users.filter(function (u) {
          return !uq || (u.name + ' ' + u.email).toLowerCase().indexOf(uq) !== -1;
        });
        return ok({ items: uItems, total: uItems.length, page: 1, pages: 1, limit: 50 });
      }
      var mUserSub = p.match(/^\/admin\/users\/([^/]+)\/(access|stats|premium|free|reset-limits)$/);
      if (mUserSub) {
        var targetU = db.users.find(function (u) { return u.id === mUserSub[1]; });
        if (!targetU) return err(404, 'Pengguna tidak ditemukan.');
        if (mUserSub[2] === 'access') return ok({ access: userAccess(db, targetU) });
        if (mUserSub[2] === 'stats') return ok(computeUserStats(db, targetU.id));
        if (mUserSub[2] === 'premium') {
          targetU.plan = 'premium';
          targetU.premium_until = daysFromNow(Number((body && body.days) || 30));
          addAudit(db, sessionUser, 'pengguna.premium', { email: targetU.email, hari: Number((body && body.days) || 30) });
          saveDb(db);
          return ok({ ok: true });
        }
        if (mUserSub[2] === 'free') {
          targetU.plan = 'free'; targetU.premium_until = null;
          addAudit(db, sessionUser, 'pengguna.free', { email: targetU.email });
          saveDb(db);
          return ok({ ok: true });
        }
        if (mUserSub[2] === 'reset-limits') {
          addAudit(db, sessionUser, 'pengguna.reset_batas', { email: targetU.email });
          saveDb(db);
          return ok({ ok: true });
        }
      }

      if (method === 'GET' && p === '/admin/results') {
        var rItems = db.attempts.filter(function (a) { return a.status === 'selesai'; }).map(function (a) {
          var owner = db.users.find(function (u) { return u.id === a.userId; }) || { name: 'Peserta', email: '-' };
          return {
            id: a.id, name: owner.name, email: owner.email, title: a.title,
            total_score: a.totalScore, max_score: a.maxScore, passed: a.passed,
            sections: a.sections, duration_ms: a.durationMs, finished_at: a.finishedAt,
          };
        });
        return ok({ items: rItems, total: rItems.length, page: 1, pages: 1, limit: 20 });
      }
      var mAdminRes = p.match(/^\/admin\/results\/([^/]+)$/);
      if (method === 'GET' && mAdminRes) {
        var attR = db.attempts.find(function (a) { return a.id === mAdminRes[1]; });
        if (!attR) return err(404, 'Hasil tidak ditemukan.');
        var ow = db.users.find(function (u) { return u.id === attR.userId; }) || { name: 'Peserta', email: '-' };
        return ok({
          id: attR.id, user: { name: ow.name, email: ow.email }, title: attR.title, mode: attR.mode, examId: attR.examId,
          finishedAt: attR.finishedAt, finishReason: 'selesai',
          totalScore: attR.totalScore, maxScore: attR.maxScore, passed: attR.passed,
          correct: attR.correct, wrong: attR.wrong, empty: attR.empty,
          answered: attR.answered, totalQuestions: attR.totalQuestions,
          durationMs: attR.durationMs, durationMinutes: attR.durationMinutes,
          avgTimeMs: attR.avgTimeMs, fastest: attR.fastest, slowest: attR.slowest,
          sections: attR.sections, peta: attR.peta, review: { open: true }, recommendations: [],
        });
      }

      if (method === 'GET' && p === '/admin/learning-config') {
        return ok(db.learningConfig);
      }
      if (method === 'PUT' && p === '/admin/learning-config') {
        db.learningConfig = body;
        addAudit(db, sessionUser, 'konfigurasi.belajar', {});
        saveDb(db);
        return ok(db.learningConfig);
      }

      if (method === 'GET' && p === '/admin/subscription-requests') {
        return ok({ items: db.subscriptionRequests, total: db.subscriptionRequests.length, page: 1, pages: 1, limit: 20 });
      }

      if (method === 'GET' && p === '/admin/storage') {
        return ok({
          sheetName: 'Jlallah_Database (Mode Demo)',
          sheetUrl: 'https://docs.google.com/spreadsheets/d/1LeR9S43XmgG5eGN16-CrXcBP84iLfOJKgIAFvUwr-Rg/edit',
          folderName: 'Jlallah (Google Drive)',
          folderUrl: 'https://drive.google.com/drive/folders/1SEvv78wTlWxXRBkOXR9Ed3Y9wD4nZcDW',
          sheetPublic: false, folderPublic: false,
          backups: db.backups,
          rows: [
            { name: 'Pengguna', rows: db.users.length },
            { name: 'Kategori', rows: db.categories.length },
            { name: 'Soal', rows: db.questions.length },
            { name: 'Ujian', rows: db.exams.length },
            { name: 'Pengerjaan', rows: db.attempts.length },
          ],
        });
      }
      if (method === 'POST' && p === '/admin/storage/backup') {
        db.backups.unshift({ name: 'Jlallah_Backup_Demo_' + nowIso().slice(0, 10), url: 'https://drive.google.com/drive/folders/1SEvv78wTlWxXRBkOXR9Ed3Y9wD4nZcDW', at: nowIso() });
        addAudit(db, sessionUser, 'backup.drive', {});
        saveDb(db);
        return ok({ ok: true });
      }
      if (method === 'POST' && p === '/admin/storage/reload') {
        return ok({ masalah: [] });
      }

      if (method === 'GET' && p === '/admin/audit') {
        return ok({ items: db.audit, total: db.audit.length, page: 1, pages: 1, limit: 50 });
      }
      if (method === 'GET' && p === '/admin/settings') {
        return ok(db.settings);
      }
      if (method === 'PUT' && p === '/admin/settings') {
        db.settings = Object.assign({}, db.settings, body || {});
        addAudit(db, sessionUser, 'pengaturan.ubah', {});
        saveDb(db);
        return ok(db.settings);
      }
    }

    return err(404, 'Endpoint demo belum tersedia untuk: ' + method + ' ' + p);
  }

  // Intercept Apps Script calls for Demo sessions OR when Apps Script is not yet ready
  var nativeFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf(API_MARKER) !== -1 && init && typeof init.body === 'string') {
      var payload = null;
      try { payload = JSON.parse(init.body); } catch (_) {}
      if (payload && payload.m && payload.p) {
        var useDemoDirectly =
          (payload.t && String(payload.t).indexOf('demo-') === 0) ||
          (payload.p === '/auth/login' && payload.b && byEmail(payload.b.email));

        if (useDemoDirectly) {
          var demoRes = await handleDemoApi(payload.m, payload.p, payload.b, payload.t);
          return new Response(JSON.stringify(demoRes), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }

        // Try live Apps Script first; if not ready / error, gracefully fall back to demo data on public GETs
        try {
          var liveResp = await nativeFetch(input, init);
          var text = await liveResp.text();
          var parsed = null;
          try { parsed = JSON.parse(text); } catch (_) {}
          if (parsed && (parsed.ok === true || (parsed.ok === false && parsed.status))) {
            return new Response(text, { status: liveResp.status, headers: { 'Content-Type': 'application/json' } });
          }
        } catch (_) {}

        if (payload.m === 'GET' && (payload.p === '/auth/status' || payload.p === '/categories')) {
          var fb = await handleDemoApi(payload.m, payload.p, payload.b, payload.t);
          return new Response(JSON.stringify(fb), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
      }
    }
    return nativeFetch(input, init);
  };

  function quickLogin(acc) {
    var db = loadDb();
    var rec = db.users.find(function (u) { return u.id === acc.id; }) || acc;
    rec.last_login_at = nowIso();
    addAudit(db, rec, 'auth.login', { email: rec.email });
    saveDb(db);
    localStorage.setItem(SESI_KEY, JSON.stringify({
      token: acc.token,
      user: { id: rec.id, name: rec.name, email: rec.email, role: rec.role },
    }));
    window.location.href = acc.home;
  }

  function logoutDemo() {
    localStorage.removeItem(SESI_KEY);
    window.location.href = BASE + '/';
  }

  function mountDemoBar() {
    if (document.getElementById('jlallah-demo-bar')) return;

    var style = document.createElement('style');
    style.textContent = [
      '#jlallah-demo-bar{position:sticky;top:0;z-index:9999;background:#0d1f3c;color:#fff;border-bottom:1px solid rgba(255,255,255,.14);font-family:"Plus Jakarta Sans",system-ui,-apple-system,sans-serif;font-size:13px;}',
      '#jlallah-demo-bar .jd-in{max-width:72rem;margin:0 auto;padding:8px 16px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;}',
      '#jlallah-demo-bar .jd-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;}',
      '#jlallah-demo-bar .jd-title{font-weight:700;color:#fff;display:inline-flex;align-items:center;gap:6px;}',
      '#jlallah-demo-bar .jd-dot{width:8px;height:8px;border-radius:999px;background:#f26a1b;display:inline-block;}',
      '#jlallah-demo-bar button{cursor:pointer;border-radius:6px;padding:5px 11px;font-size:12px;font-weight:700;font-family:inherit;transition:background .15s,opacity .15s;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.1);color:#fff;}',
      '#jlallah-demo-bar button:hover{background:rgba(255,255,255,.2);}',
      '#jlallah-demo-bar button.jd-admin{background:#f26a1b;border-color:#f26a1b;color:#0d1f3c;}',
      '#jlallah-demo-bar button.jd-admin:hover{background:#ff7c30;}',
      '#jlallah-demo-bar button.jd-ghost{background:transparent;border-color:transparent;color:rgba(255,255,255,.78);padding:4px 8px;text-decoration:underline;}',
      '#jlallah-demo-bar .jd-creds{max-width:72rem;margin:0 auto;padding:10px 16px 12px;border-top:1px solid rgba(255,255,255,.12);display:none;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;background:#09162b;}',
      '#jlallah-demo-bar .jd-creds.open{display:grid;}',
      '#jlallah-demo-bar .jd-card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:10px 12px;}',
      '#jlallah-demo-bar .jd-card b{display:block;font-size:13px;margin-bottom:3px;color:#fff;}',
      '#jlallah-demo-bar .jd-card p{margin:0 0 6px;color:rgba(255,255,255,.72);font-size:12px;line-height:1.4;}',
      '#jlallah-demo-bar .jd-card code{background:rgba(255,255,255,.14);padding:1px 5px;border-radius:4px;font-size:11.5px;color:#ffd2b3;}',
      '#jlallah-demo-fab{position:fixed;right:14px;bottom:14px;z-index:9999;background:#12284c;color:#fff;border:1px solid #f26a1b;border-radius:999px;padding:8px 14px;font-family:"Plus Jakarta Sans",system-ui,sans-serif;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.28);display:none;}',
    ].join('');
    document.head.appendChild(style);

    var bar = document.createElement('div');
    bar.id = 'jlallah-demo-bar';

    var fab = document.createElement('button');
    fab.id = 'jlallah-demo-fab';
    fab.type = 'button';
    fab.textContent = 'Login Demo';

    var sesi = getSession();
    var activeDemo = sesi && byToken(sesi.token);

    var inner = document.createElement('div');
    inner.className = 'jd-in';

    var left = document.createElement('div');
    left.className = 'jd-row';
    var title = document.createElement('span');
    title.className = 'jd-title';
    title.innerHTML = '<span class="jd-dot"></span>' + (activeDemo ? ('Mode Demo: ' + activeDemo.label) : 'Login Cepat Demo:');
    left.appendChild(title);

    var btns = document.createElement('div');
    btns.className = 'jd-row';

    DEMO_ACCOUNTS.slice(0, 3).forEach(function (acc) {
      var b = document.createElement('button');
      b.type = 'button';
      if (acc.role === 'super_admin') b.className = 'jd-admin';
      b.textContent = activeDemo && activeDemo.id === acc.id ? ('Aktif: ' + acc.label) : ('Masuk ' + acc.label);
      b.onclick = function () { quickLogin(acc); };
      btns.appendChild(b);
    });

    var infoBtn = document.createElement('button');
    infoBtn.type = 'button';
    infoBtn.className = 'jd-ghost';
    infoBtn.textContent = 'Lihat email & sandi';
    btns.appendChild(infoBtn);

    if (activeDemo) {
      var outBtn = document.createElement('button');
      outBtn.type = 'button';
      outBtn.className = 'jd-ghost';
      outBtn.textContent = 'Keluar Demo';
      outBtn.onclick = logoutDemo;
      btns.appendChild(outBtn);
    }

    var hideBtn = document.createElement('button');
    hideBtn.type = 'button';
    hideBtn.className = 'jd-ghost';
    hideBtn.textContent = 'Tutup';
    btns.appendChild(hideBtn);

    inner.appendChild(left);
    inner.appendChild(btns);
    bar.appendChild(inner);

    var creds = document.createElement('div');
    creds.className = 'jd-creds';
    DEMO_ACCOUNTS.slice(0, 3).forEach(function (acc) {
      var card = document.createElement('div');
      card.className = 'jd-card';
      card.innerHTML =
        '<b>' + acc.label + '</b>' +
        '<p>' + acc.desc + '</p>' +
        '<div>Email: <code>' + acc.email + '</code></div>' +
        '<div style="margin-top:3px">Sandi: <code>' + acc.password + '</code></div>';
      creds.appendChild(card);
    });
    bar.appendChild(creds);

    infoBtn.onclick = function () {
      creds.classList.toggle('open');
      infoBtn.textContent = creds.classList.contains('open') ? 'Sembunyikan sandi' : 'Lihat email & sandi';
    };

    function applyHidden(hidden) {
      bar.style.display = hidden ? 'none' : 'block';
      fab.style.display = hidden ? 'block' : 'none';
      try { sessionStorage.setItem(HIDE_KEY, hidden ? '1' : '0'); } catch (_) {}
    }

    hideBtn.onclick = function () { applyHidden(true); };
    fab.onclick = function () { applyHidden(false); };

    document.body.insertBefore(bar, document.body.firstChild);
    document.body.appendChild(fab);

    var wasHidden = false;
    try { wasHidden = sessionStorage.getItem(HIDE_KEY) === '1'; } catch (_) {}
    if (window.location.pathname.indexOf('/ujian/') !== -1) wasHidden = true;
    applyHidden(wasHidden);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountDemoBar);
  } else {
    mountDemoBar();
  }
})();
