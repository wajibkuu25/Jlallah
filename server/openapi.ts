type Op = [method: string, path: string, tag: string, summary: string, body?: string, isPublic?: boolean];
const ops: Op[] = [
  ['get', '/health', 'Sistem', 'Status server dan database', undefined, true],
  ['get', '/auth/status', 'Akun', 'Apakah perlu setup Super Admin dan apakah pendaftaran dibuka', undefined, true],
  ['post', '/auth/setup', 'Akun', 'Membuat Super Admin pertama (hanya bila belum ada)', 'Setup', true],
  ['post', '/auth/register', 'Akun', 'Mendaftar sebagai peserta', 'Register', true],
  ['post', '/auth/login', 'Akun', 'Masuk; mengembalikan accessToken dan refreshToken', 'Login', true],
  ['post', '/auth/refresh', 'Akun', 'Menukar refreshToken dengan token baru', 'Refresh', true],
  ['post', '/auth/logout', 'Akun', 'Keluar dan menghapus refreshToken', 'Refresh', true],
  ['get', '/auth/me', 'Akun', 'Profil akun yang masuk'],
  ['patch', '/auth/me', 'Akun', 'Mengubah nama atau email', 'Profile'],
  ['post', '/auth/change-password', 'Akun', 'Mengganti kata sandi; sesi lain otomatis keluar', 'ChangePassword'],
  ['get', '/categories', 'Belajar', 'Kategori, subkategori, dan jumlah soal terbit', undefined, true],
  ['get', '/media/{id}', 'Belajar', 'Berkas gambar soal atau pembahasan', undefined, true],
  ['get', '/exams', 'Belajar', 'Daftar simulasi yang terbit'],
  ['post', '/exams/{id}/start', 'Ujian', 'Memulai simulasi, atau melanjutkan sesi yang masih berjalan'],
  ['post', '/practice', 'Ujian', 'Memulai latihan per kategori', 'Practice'],
  ['get', '/attempts', 'Hasil', 'Riwayat pengerjaan milik sendiri'],
  ['get', '/attempts/{id}', 'Ujian', 'Soal dan jawaban tersimpan. Tidak memuat kunci jawaban'],
  ['put', '/attempts/{id}/progress', 'Ujian', 'Simpan otomatis jawaban, tanda tinjau, dan waktu per soal', 'Progress'],
  ['post', '/attempts/{id}/finish', 'Ujian', 'Mengakhiri ujian dan menghitung nilai', 'Progress'],
  ['get', '/attempts/{id}/result', 'Hasil', 'Nilai, analisis waktu, dan rekomendasi'],
  ['get', '/attempts/{id}/review', 'Hasil', 'Pembahasan; tertutup bila aturan ujian belum mengizinkan'],
  ['get', '/me/stats', 'Hasil', 'Statistik dan perkembangan nilai'],
  ['get', '/me/access', 'Paket', 'Paket aktif, sisa waktu belajar, sisa kesempatan salah, dan status kunci'],
  ['get', '/subscription', 'Paket', 'Daftar paket PREMIUM, tujuan pembayaran, dan permintaan milik sendiri'],
  ['post', '/subscription/requests', 'Paket', 'Minta PREMIUM (multipart: packageId, senderName, proof)'],
  ['post', '/subscription/requests/{id}/cancel', 'Paket', 'Batalkan permintaan yang masih menunggu'],
  ['get', '/admin/learning-config', 'Admin', 'Learning Configuration'], ['put', '/admin/learning-config', 'Admin', 'Simpan Learning Configuration; perubahan dicatat di audit log', 'Any'],
  ['get', '/admin/subscription-requests', 'Admin', 'Permintaan PREMIUM'], ['get', '/admin/subscription-requests/{id}/proof', 'Admin', 'Bukti transfer'],
  ['post', '/admin/subscription-requests/{id}/approve', 'Admin', 'Setujui permintaan', 'Any'], ['post', '/admin/subscription-requests/{id}/reject', 'Admin', 'Tolak permintaan (note wajib)', 'Any'],
  ['get', '/admin/users/{id}/access', 'Admin', 'Status akses dan riwayat belajar pengguna'], ['post', '/admin/users/{id}/premium', 'Admin', 'Beri atau perpanjang PREMIUM (days)', 'Any'],
  ['post', '/admin/users/{id}/free', 'Admin', 'Hentikan PREMIUM'], ['post', '/admin/users/{id}/reset-limits', 'Admin', 'Atur ulang hitungan salah dan waktu belajar'],
  ['get', '/admin/dashboard', 'Admin', 'Ringkasan sistem'],
  ['post', '/admin/categories', 'Admin', 'Tambah kategori', 'Any'], ['put', '/admin/categories/{id}', 'Admin', 'Ubah kategori', 'Any'], ['delete', '/admin/categories/{id}', 'Admin', 'Hapus kategori'],
  ['post', '/admin/categories/{id}/subcategories', 'Admin', 'Tambah subkategori', 'Any'], ['put', '/admin/subcategories/{id}', 'Admin', 'Ubah subkategori', 'Any'], ['delete', '/admin/subcategories/{id}', 'Admin', 'Hapus subkategori'],
  ['get', '/admin/questions', 'Admin', 'Cari soal (q, category, subcategory, status, page)'], ['post', '/admin/questions', 'Admin', 'Tambah soal', 'Any'], ['get', '/admin/questions/{id}', 'Admin', 'Detail soal'], ['put', '/admin/questions/{id}', 'Admin', 'Ubah soal', 'Any'],
  ['post', '/admin/questions/bulk', 'Admin', 'Terbitkan, jadikan draf, atau hapus banyak soal', 'Any'], ['post', '/admin/media', 'Admin', 'Unggah gambar (multipart, field "file")'],
  ['get', '/admin/templates/{kind}', 'Admin', 'Unduh template (excel atau word)'], ['get', '/admin/imports', 'Admin', 'Riwayat import'], ['post', '/admin/imports', 'Admin', 'Unggah .xlsx/.docx untuk preview (multipart, field "file" dan "images")'],
  ['get', '/admin/imports/{id}', 'Admin', 'Preview import'], ['put', '/admin/imports/{id}/rows/{index}', 'Admin', 'Perbaiki satu soal di preview', 'Any'], ['post', '/admin/imports/{id}/confirm', 'Admin', 'Konfirmasi import', 'Any'], ['post', '/admin/imports/{id}/cancel', 'Admin', 'Batalkan import'],
  ['get', '/admin/exams', 'Admin', 'Daftar ujian'], ['post', '/admin/exams', 'Admin', 'Buat ujian', 'Any'], ['get', '/admin/exams/{id}', 'Admin', 'Detail ujian'], ['put', '/admin/exams/{id}', 'Admin', 'Ubah ujian', 'Any'], ['delete', '/admin/exams/{id}', 'Admin', 'Hapus ujian'],
  ['get', '/admin/users', 'Admin', 'Daftar pengguna'], ['post', '/admin/users', 'Admin', 'Tambah pengguna', 'Any'], ['patch', '/admin/users/{id}', 'Admin', 'Ubah peran, status, atau kata sandi', 'Any'], ['get', '/admin/users/{id}/stats', 'Admin', 'Statistik satu pengguna'],
  ['get', '/admin/results', 'Admin', 'Semua hasil ujian'], ['get', '/admin/results/{id}', 'Admin', 'Detail hasil'], ['get', '/admin/audit', 'Admin', 'Audit log'], ['get', '/admin/settings', 'Admin', 'Pengaturan'], ['put', '/admin/settings', 'Admin', 'Simpan pengaturan', 'Any'],
  ['get', '/admin/drive', 'Admin', 'Status Drive dan daftar berkas'], ['post', '/admin/drive/connect', 'Admin', 'Alamat izin Google'], ['post', '/admin/drive/disconnect', 'Admin', 'Putuskan Drive'], ['post', '/admin/drive/sync', 'Admin', 'Sinkronkan dan ulangi yang gagal'],
  ['post', '/admin/backup/drive', 'Admin', 'Backup ke Google Drive'], ['get', '/admin/backup/download', 'Admin', 'Unduh backup'],
];
const s = (extra = {}) => ({ type: 'string', ...extra });
const uuid = s({ format: 'uuid' });
const obj = (properties: any, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const schemas: any = {
  Login: obj({ email: s({ format: 'email' }), password: s() }), Register: obj({ name: s(), email: s({ format: 'email' }), password: s({ minLength: 8 }) }),
  Setup: obj({ name: s(), email: s({ format: 'email' }), password: s({ minLength: 8 }), setupKey: s() }, ['name', 'email', 'password']), Refresh: obj({ refreshToken: s() }),
  Profile: obj({ name: s(), email: s(), currentPassword: s() }, ['name', 'email']), ChangePassword: obj({ currentPassword: s(), newPassword: s() }),
  Practice: obj({ categoryId: uuid, subcategoryId: { ...uuid, nullable: true }, count: { type: 'integer', minimum: 1, maximum: 100 }, timed: { type: 'boolean' } }, ['categoryId', 'count', 'timed']),
  Progress: obj({
    position: { type: 'integer' },
    answers: { type: 'array', items: obj({ questionId: uuid, optionId: { ...uuid, nullable: true }, flagged: { type: 'boolean' } }) },
    visits: { type: 'array', description: 'Potongan waktu per soal. id dibuat oleh aplikasi, sehingga aman dikirim ulang.', items: obj({ id: uuid, questionId: uuid, durationMs: { type: 'integer' } }) },
  }, []),
  Any: { type: 'object', additionalProperties: true },
  Error: obj({ error: obj({ code: s(), message: s(), details: {} }, ['code', 'message']) }),
};
const paths: any = {};
for (const [m, p, tag, summary, body, pub] of ops) {
  (paths[p] ||= {})[m] = {
    tags: [tag], summary, ...(pub ? { security: [] } : {}),
    parameters: [...p.matchAll(/\{(\w+)\}/g)].map((x) => ({ name: x[1], in: 'path', required: true, schema: s() })),
    ...(body ? { requestBody: { content: { 'application/json': { schema: { $ref: `#/components/schemas/${body}` } } } } } : {}),
    responses: { 200: { description: 'Berhasil' }, 400: { description: 'Permintaan ditolak', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } }, ...(pub ? {} : { 401: { description: 'Belum masuk atau sesi berakhir' } }), ...(tag === 'Admin' ? { 403: { description: 'Bukan Super Admin' } } : {}) },
  };
}
export const openapi = {
  openapi: '3.0.3', info: { title: 'Jlallah API', version: '1.0.0', description: 'Satu API untuk web, Android, dan iOS. Kirim header `Authorization: Bearer <accessToken>`.' },
  servers: [{ url: '/api/v1' }], security: [{ bearer: [] }], paths,
  components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } }, schemas },
};
