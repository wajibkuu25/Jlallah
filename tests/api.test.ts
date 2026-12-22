import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import ExcelJS from 'exceljs';
import { Document, ImageRun, Packer, Paragraph, TextRun } from 'docx';

// Tiruan server Google agar alur Drive ikut teruji tanpa akun sungguhan.
const drive = { files: [] as any[], fail: 0 };
const google = http.createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on('data', (c) => chunks.push(c)).on('end', () => {
    const send = (s: number, j: any) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    const url = new URL(req.url!, 'http://x');
    if (url.pathname === '/token') return send(200, { access_token: 'at', refresh_token: 'RAHASIA-REFRESH', expires_in: 3600 });
    if (url.pathname === '/oauth2/v2/userinfo') return send(200, { email: 'drive@contoh.id' });
    if (req.method === 'GET') { const n = url.searchParams.get('q')!.match(/name='(.*?)' and '(.*?)'/)!; return send(200, { files: drive.files.filter((f) => f.name === n[1] && f.parent === n[2]) }); }
    if (url.pathname.startsWith('/upload') && drive.fail > 0) { drive.fail--; return send(503, { error: { message: 'gangguan' } }); }
    const body = Buffer.concat(chunks).toString('latin1');
    const meta = JSON.parse(url.pathname.startsWith('/upload') ? body.match(/\r\n\r\n(\{.*?\})\r\n/)![1] : body);
    const f = { id: `f${drive.files.length + 1}`, name: meta.name, parent: meta.parents[0] };
    drive.files.push(f);
    send(200, { id: f.id, webViewLink: `https://drive/${f.id}` });
  });
});
const G = 45871;
Object.assign(process.env, {
  LOCAL_DB_DIR: 'memory', JWT_SECRET: 'rahasia-pengujian-yang-panjangnya-cukup-123', GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'cs', CRON_SECRET: 'cron-uji',
  GOOGLE_API_BASE: `http://127.0.0.1:${G}`, GOOGLE_TOKEN_URL: `http://127.0.0.1:${G}/token`, SUPER_ADMIN_EMAIL: '', SUPER_ADMIN_PASSWORD: '', DATABASE_URL: process.env.TEST_DATABASE_URL || '',
});

let base = '', server: http.Server, db: typeof import('../server/db');
let admin = '', budi = '', sari = '';
type Res = { status: number; body: any; raw: Buffer };
async function call(method: string, path: string, token = '', body?: any): Promise<Res> {
  const isForm = body instanceof FormData;
  const r = await fetch(base + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body && !isForm ? { 'content-type': 'application/json' } : {}) }, body: isForm ? body : body ? JSON.stringify(body) : undefined });
  const raw = Buffer.from(await r.arrayBuffer());
  let j: any = null;
  try { j = JSON.parse(raw.toString()); } catch { /* berkas biner */ }
  return { status: r.status, body: j, raw };
}
const ok = (r: Res) => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const upload = (name: string, data: Buffer, images: [string, Buffer][] = []) => { const f = new FormData(); f.set('file', new Blob([new Uint8Array(data)]), name); for (const [n, d] of images) f.append('images', new Blob([new Uint8Array(d)]), n); return f; };

before(async () => {
  await new Promise<void>((r) => google.listen(G, () => r()));
  db = await import('../server/db');
  await db.initDb();
  await (await import('../server/seed')).seed();
  const { createApp, errorHandler } = await import('../server/app');
  const app = await createApp();
  app.use(errorHandler);
  await new Promise<void>((r) => { server = app.listen(0, () => r()); });
  base = `http://127.0.0.1:${(server.address() as any).port}/api/v1`;
});
after(async () => { server.close(); google.close(); await db.closeDb(); });

test('setup Super Admin hanya bisa sekali', async () => {
  assert.equal(ok(await call('GET', '/auth/status')).needsSetup, true);
  admin = ok(await call('POST', '/auth/setup', '', { name: 'Admin', email: 'Admin@Contoh.id', password: 'sandiadmin1' })).accessToken;
  assert.equal((await call('POST', '/auth/setup', '', { name: 'Lain', email: 'x@contoh.id', password: 'sandiadmin1' })).status, 403);
});

test('registrasi, login, refresh, dan penolakan sandi salah', async () => {
  budi = ok(await call('POST', '/auth/register', '', { name: 'Budi', email: 'budi@contoh.id', password: 'sandibudi1' })).accessToken;
  sari = ok(await call('POST', '/auth/register', '', { name: 'Sari', email: 'sari@contoh.id', password: 'sandisari1' })).accessToken;
  assert.equal((await call('POST', '/auth/register', '', { name: 'Budi', email: 'BUDI@contoh.id', password: 'sandibudi1' })).status, 409);
  assert.equal((await call('POST', '/auth/register', '', { name: 'Zed', email: 'z@contoh.id', password: 'pendek' })).status, 422);
  assert.equal((await call('POST', '/auth/login', '', { email: 'budi@contoh.id', password: 'salah' })).status, 401);
  const l = ok(await call('POST', '/auth/login', '', { email: 'budi@contoh.id', password: 'sandibudi1' }));
  assert.equal(l.user.role, 'user');
  assert.ok(ok(await call('POST', '/auth/refresh', '', { refreshToken: l.refreshToken })).accessToken);
  assert.equal((await call('POST', '/auth/refresh', '', { refreshToken: 'x'.repeat(40) })).status, 401);
});

test('peserta tidak bisa membuka API admin', async () => {
  for (const p of ['/admin/dashboard', '/admin/questions', '/admin/users', '/admin/results', '/admin/backup/download', '/admin/drive']) {
    assert.equal((await call('GET', p, budi)).status, 403, p);
    assert.equal((await call('GET', p)).status, 401, p);
  }
});

const premium = async (email: string, days = 30) => { const u = ok(await call('GET', `/admin/users?q=${email}`, admin)).items[0]; ok(await call('POST', `/admin/users/${u.id}/premium`, admin, { days })); return u.id as string; };
test('akun baru FREE: simulasi terkunci sampai PREMIUM', async () => {
  const a = ok(await call('GET', '/me/access', budi));
  assert.deepEqual([a.plan, a.sessionQuestions, a.wrongLimit, a.wrongRemaining, a.studyLimitMs, a.locked, a.features.exam], ['free', 7, 9, 9, 1_800_000, false, false]);
  const e = ok(await call('GET', '/exams', budi)).items[0].id;
  assert.equal((await call('POST', `/exams/${e}/start`, budi)).body.error.code, 'feature_off');
  await premium('budi'); await premium('sari');
  assert.equal(ok(await call('GET', '/me/access', budi)).plan, 'premium');
});

test('simulasi: kunci tidak bocor, simpan otomatis, nilai benar', async () => {
  const ex = ok(await call('GET', '/exams', budi)).items;
  assert.equal(ex.length, 1, 'ujian draf tidak tampil');
  const id = ok(await call('POST', `/exams/${ex[0].id}/start`, budi)).attemptId;
  assert.equal(ok(await call('POST', `/exams/${ex[0].id}/start`, budi)).attemptId, id, 'mulai ulang melanjutkan sesi yang sama');
  const r = await call('GET', `/attempts/${id}`, budi);
  const a = ok(r);
  assert.equal(a.questions.length, 32);
  assert.doesNotMatch(r.raw.toString(), /isCorrect|is_correct|weight|explanation|bobot|pembahasan/i);
  assert.equal((await call('GET', `/attempts/${id}`, sari)).status, 404, 'peserta lain tidak bisa melihat');
  assert.equal(ok(await call('GET', `/attempts/${id}/review`, budi)).open, false);
  assert.equal((await call('GET', `/attempts/${id}/result`, budi)).status, 400);

  // Kunci diambil langsung dari database untuk menyusun skenario nilai.
  const keys = await db.sql('SELECT question_id, id, is_correct, weight FROM question_options');
  const best = (q: string) => keys.find((k) => k.question_id === q && k.is_correct)!.id;
  const worst = (q: string) => keys.filter((k) => k.question_id === q).sort((x, y) => x.weight - y.weight)[0].id;
  const by = (c: string) => a.questions.filter((q: any) => q.category === c);
  const answers = [
    ...by('TWK').map((q: any, i: number) => ({ questionId: q.id, optionId: i < 6 ? best(q.id) : i < 9 ? worst(q.id) : null, flagged: i === 0 })),
    ...by('TIU').map((q: any) => ({ questionId: q.id, optionId: best(q.id), flagged: false })),
    ...by('TKP').map((q: any, i: number) => ({ questionId: q.id, optionId: i < 5 ? best(q.id) : worst(q.id), flagged: false })),
  ];
  const visit = { id: crypto.randomUUID(), questionId: a.questions[0].id, durationMs: 40 };
  ok(await call('PUT', `/attempts/${id}/progress`, budi, { position: 7, answers, visits: [visit] }));
  ok(await call('PUT', `/attempts/${id}/progress`, budi, { answers: [], visits: [visit] })); // kirim ulang tidak menggandakan waktu
  const re = ok(await call('GET', `/attempts/${id}`, budi));
  assert.equal(re.currentPosition, 7);
  assert.equal(re.questions.filter((q: any) => q.optionId).length, 31);
  assert.equal(re.questions.filter((q: any) => q.flagged).length, 1);
  assert.equal((await call('PUT', `/attempts/${id}/progress`, budi, { answers: [{ questionId: a.questions[0].id, optionId: best(a.questions[1].id), flagged: false }] })).status, 400, 'pilihan milik soal lain ditolak');
  assert.equal((await call('PUT', `/attempts/${id}/progress`, sari, { answers })).status, 404);

  await Promise.all([call('POST', `/attempts/${id}/finish`, budi, {}), call('POST', `/attempts/${id}/finish`, budi, {})]); // klik ganda
  const s = ok(await call('GET', `/attempts/${id}/result`, budi));
  const sec = (c: string) => s.sections.find((x: any) => x.code === c);
  assert.deepEqual([sec('TWK').score, sec('TIU').score, sec('TKP').score], [30, 60, 30]);
  assert.equal(s.totalScore, 120);
  assert.deepEqual([s.correct, s.wrong, s.empty, s.answered], [18, 3, 1, 31]);
  assert.equal(s.passed, false, 'TKP 30 di bawah ambang 37');
  assert.equal(sec('TWK').passed, true);
  assert.equal(s.fastest.ms, 40);
  assert.ok(s.insights.length > 1);
  const rv = ok(await call('GET', `/attempts/${id}/review`, budi));
  assert.equal(rv.open, true);
  assert.equal(rv.items.filter((x: any) => x.status === 'kosong').length, 1);
  assert.ok(rv.items.every((x: any) => x.explanation));
  assert.equal((await call('PUT', `/attempts/${id}/progress`, budi, { answers })).status, 409, 'jawaban terkunci setelah selesai');
  assert.equal((await call('GET', `/attempts/${id}/result`, sari)).status, 404);
  assert.equal(ok(await call('GET', '/attempts', sari)).total, 0);
  assert.equal(ok(await call('GET', '/me/stats', budi)).totals.answered, 31);
  assert.equal(ok(await call('GET', '/admin/results', admin)).total, 1);
});

test('waktu habis menutup ujian di server walau browser tertutup', async () => {
  const c = ok(await call('GET', '/categories')).items[1];
  const id = ok(await call('POST', '/practice', sari, { categoryId: c.id, count: 5, timed: true })).attemptId;
  const a = ok(await call('GET', `/attempts/${id}`, sari));
  assert.equal(Math.round((+new Date(a.expiresAt) - +new Date(a.startedAt)) / 60000), 5);
  ok(await call('PUT', `/attempts/${id}/progress`, sari, { answers: [{ questionId: a.questions[0].id, optionId: a.questions[0].options[0].id, flagged: false }] }));
  await db.sql(`UPDATE exam_attempts SET started_at=started_at - interval '10 minutes', expires_at=expires_at - interval '10 minutes' WHERE id=$1`, [id]);
  const { sweepExpired } = await import('../server/lib/engine');
  assert.equal(await sweepExpired(), 1);
  const r = ok(await call('GET', `/attempts/${id}/result`, sari));
  assert.equal(r.finishReason, 'waktu_habis');
  assert.equal(r.answered, 1);
  assert.equal(r.durationMs, 300_000, 'durasi berhenti di batas waktu');
});

const examBody = async (over: any = {}) => {
  const c = ok(await call('GET', '/categories')).items;
  return { title: 'Ujian Uji', description: '', duration_minutes: 10, status: 'terbit', pick_mode: 'acak', shuffle_questions: true, shuffle_options: true, allow_resume: true, max_attempts: 1, review_mode: 'ditunda', review_at: new Date(Date.now() + 86400000).toISOString(),
    opens_at: null, closes_at: null, question_ids: [], sections: [{ category_id: c[0].id, question_count: 3, score_correct: 4, score_wrong: -1, score_empty: 0, passing_score: 8 }], ...over };
};
test('ujian: nilai minus, pembahasan ditunda, batas percobaan, kecukupan soal', async () => {
  const b = await examBody();
  assert.equal((await call('POST', '/admin/exams', admin, { ...b, sections: [{ ...b.sections[0], question_count: 99 }] })).status, 409, 'bank soal kurang');
  const e = ok(await call('POST', '/admin/exams', admin, b)).id;
  const id = ok(await call('POST', `/exams/${e}/start`, budi)).attemptId;
  const a = ok(await call('GET', `/attempts/${id}`, budi));
  const wrong = await Promise.all(a.questions.map(async (q: any) => (await db.sql('SELECT id FROM question_options WHERE question_id=$1 AND NOT is_correct LIMIT 1', [q.id]))[0].id));
  ok(await call('POST', `/attempts/${id}/finish`, budi, { answers: a.questions.map((q: any, i: number) => ({ questionId: q.id, optionId: i < 2 ? wrong[i] : null, flagged: false })) }));
  const r = ok(await call('GET', `/attempts/${id}/result`, budi));
  assert.equal(r.totalScore, -2);
  assert.equal(r.maxScore, 12);
  assert.equal(r.review.open, false);
  assert.equal(ok(await call('GET', `/attempts/${id}/review`, budi)).items.length, 0);
  assert.equal((await call('POST', `/exams/${e}/start`, budi)).status, 403, 'kesempatan habis');
  ok(await call('PUT', `/admin/exams/${e}`, admin, { ...b, review_mode: 'langsung', review_at: null }));
  assert.equal(ok(await call('GET', `/attempts/${id}/review`, budi)).open, true, 'admin membuka pembahasan');
  // Mode manual dengan ujian yang tidak boleh ditinggalkan
  const qs = ok(await call('GET', '/admin/questions?limit=4&category=' + b.sections[0].category_id, admin)).items;
  const m = ok(await call('POST', '/admin/exams', admin, { ...b, pick_mode: 'manual', allow_resume: false, max_attempts: 0, shuffle_questions: false, question_ids: qs.map((q: any) => q.id) })).id;
  const mid = ok(await call('POST', `/exams/${m}/start`, sari)).attemptId;
  assert.deepEqual(ok(await call('GET', `/attempts/${mid}`, sari)).questions.map((q: any) => q.id), qs.map((q: any) => q.id));
  await db.sql(`UPDATE exam_attempts SET last_seen_at=now() - interval '5 minutes' WHERE id=$1`, [mid]);
  assert.equal(ok(await call('GET', `/attempts/${mid}`, sari)).status, 'selesai');
});

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
test('import Excel: template, preview, perbaikan, duplikat, gambar, konfirmasi', async () => {
  const t = await call('GET', '/admin/templates/excel', admin);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(t.raw as any);
  const ws = wb.getWorksheet('Soal')!;
  ws.getRow(5).values = ['', 'TIU', 'Aritmetika', 'Teks', 'Berapa 7 × 8?', '54', '55', '56', '57', '58', 'F', 'Tujuh kali delapan.', '', '', 'Sulit', 'Terbit']; // baris 5: kunci salah
  ws.getRow(6).values = ['', 'TIU', 'Aritmetika', 'Teks', 'berapa 7 × 8?', '58', '57', '56', '55', '54', 'C', '', '', '', '', '']; // baris 6: duplikat baris 5
  ws.getRow(7).values = ['', 'XYZ', '', '', '', 'a', '', '', '', '', 'A', '']; // baris 7: banyak salah
  ws.getRow(8).values = ['PIC-1', 'TIU', 'Figural', 'Gambar', '', '1', '2', '3', '', '', 'B', 'Lihat gambar', '', 'jawab.png', '', 'Terbit']; // baris 8
  ws.addImage(wb.addImage({ buffer: png as any, extension: 'png' }), { tl: { col: 12, row: 7 }, ext: { width: 20, height: 20 } });
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  const j = ok(await call('POST', '/admin/imports', admin, upload('soal.xlsx', buf, [['jawab.png', png]])));
  assert.equal(j.rows.length, 7);
  assert.deepEqual(j.rows.slice(0, 3).map((r: any) => r.errors), [[], [], []]);
  assert.equal(j.rows[2].draft.options[1].weight, 5);
  assert.match(j.rows[3].errors[0], /Kunci jawaban/);
  assert.match(j.rows[4].duplicate, /Baris 5/);
  assert.ok(j.rows[5].errors.length >= 3);
  assert.deepEqual([j.rows[6].errors, j.rows[6].draft.questionMedia.length, j.rows[6].draft.explanationMedia.length], [[], 1, 1]);
  const before = ok(await call('GET', '/admin/questions', admin)).total;
  const fixed = ok(await call('PUT', `/admin/imports/${j.id}/rows/3`, admin, { draft: { ...j.rows[3].draft, answer: 'C' } }));
  assert.deepEqual(fixed.rows[3].errors, []);
  assert.equal(ok(await call('GET', '/admin/questions', admin)).total, before, 'belum tersimpan sebelum konfirmasi');
  assert.equal(ok(await call('POST', `/admin/imports/${j.id}/confirm`, admin, { publish: 'sesuai' })).imported, 5);
  assert.equal(ok(await call('GET', '/admin/questions', admin)).total, before + 5);
  assert.equal(ok(await call('GET', '/admin/questions?status=draf', admin)).total, 3, 'status mengikuti berkas');
  assert.equal((await call('POST', `/admin/imports/${j.id}/confirm`, admin, {})).status, 409);
  const again = ok(await call('POST', '/admin/imports', admin, upload('soal.xlsx', buf)));
  assert.match(again.rows[0].duplicate, /di bank soal/);
  const q = ok(await call('GET', '/admin/questions?q=PIC-1', admin)).items[0];
  const d = ok(await call('GET', `/admin/questions/${q.id}`, admin)).draft;
  assert.equal((await call('GET', `/media/${d.questionMedia[0]}`)).raw.equals(png), true);
});

test('import Word: format PRD, gambar, pangkat, penomoran otomatis', async () => {
  const p = (...c: any[]) => new Paragraph({ children: c.map((x) => (typeof x === 'string' ? new TextRun(x) : x)) });
  const im = () => new ImageRun({ type: 'png', data: png, transformation: { width: 20, height: 20 } });
  const li = (t: string) => new Paragraph({ text: t, numbering: { reference: 'abc', level: 0 } });
  const doc = await Packer.toBuffer(new Document({
    numbering: { config: [{ reference: 'abc', levels: [{ level: 0, format: 'upperLetter', text: '%1.' }] }] },
    sections: [{ children: [
      p('SOAL 001'), p(''), p('Kategori: TIU'), p(''), p('Pertanyaan:'), p('Jika 5 + 5 = 10, berapakah hasil 10 x 5?'), p('A. 25'), p('B. 40'), p('C. 50'), p('D. 60'), p('E. 70'), p('Kunci Jawaban: C'), p('Pembahasan:'), p('Hasil perkalian 10 x 5 adalah 50.'), p('Gambar:'), p(im()),
      p('SOAL 002'), p('Kategori: TIU'), p('Pertanyaan:'), p('Hasil 3', new TextRun({ text: '2', superScript: true }), ' + 1 adalah'), li('8'), li('9'), li('10'), p('Kunci Jawaban: C'), p('Pembahasan: Tiga kuadrat sembilan.'), p(im()),
      p('SOAL 003'), p('Kategori: TKP'), p('Pertanyaan: Sikap Anda?'), p('A. Satu'), p('B. Dua'), p('Bobot: A=5, B=1'),
      p('SOAL 004'), p('Kategori: TWK'), p('Pertanyaan: Tanpa kunci'), p('A. Satu'), p('B. Dua'),
    ] }],
  }));
  const j = ok(await call('POST', '/admin/imports', admin, upload('soal.docx', doc)));
  const [a, b, c, d] = j.rows;
  assert.equal(j.rows.length, 4);
  assert.deepEqual([a.errors, a.draft.answer, a.draft.options.map((o: any) => o.body), a.draft.questionMedia.length], [[], 'C', ['25', '40', '50', '60', '70'], 1]);
  assert.equal(a.draft.explanation, 'Hasil perkalian 10 x 5 adalah 50.');
  assert.deepEqual([b.errors, b.draft.body, b.draft.options[2].body, b.draft.explanationMedia.length], [[], 'Hasil 3² + 1 adalah', '10', 1]);
  assert.deepEqual([c.errors, c.draft.options[0].weight], [[], 5]);
  assert.match(d.errors[0], /Kunci jawaban belum/);
  const w = await call('GET', '/admin/templates/word', admin);
  const jt = ok(await call('POST', '/admin/imports', admin, upload('t.docx', w.raw)));
  assert.deepEqual(jt.rows.map((r: any) => r.errors.filter((e: string) => !/Kode/.test(e))), [[], [], []], 'template Word bisa langsung dibaca');
});

test('berkas palsu ditolak', async () => {
  assert.equal((await call('POST', '/admin/imports', admin, upload('a.xlsx', Buffer.from('bukan excel')))).status, 400);
  assert.equal((await call('POST', '/admin/imports', admin, upload('a.exe', png))).status, 400);
  assert.equal((await call('POST', '/admin/media', admin, upload('a.png', Buffer.from('<svg onload=alert(1)>')))).status, 400);
  assert.equal((await call('POST', '/admin/media', admin, upload('a.png', Buffer.alloc(6e6)))).status, 413);
});

test('CRUD kategori dan soal, hapus soal tidak merusak riwayat', async () => {
  const c = ok(await call('POST', '/admin/categories', admin, { code: 'skb', name: 'Seleksi Kompetensi Bidang', scoring_type: 'benar_salah' })).id;
  assert.equal((await call('POST', '/admin/categories', admin, { code: 'SKB', name: 'Lagi', scoring_type: 'bobot' })).status, 409);
  ok(await call('POST', `/admin/categories/${c}/subcategories`, admin, { name: 'Umum' }));
  const draft = { code: '', category: 'SKB', subcategory: 'Umum', body: "Soal '; DROP TABLE users; -- <script>", options: [{ label: 'A', body: 'ya' }, { label: 'B', body: 'tidak' }], answer: 'A', status: 'terbit' };
  const q = ok(await call('POST', '/admin/questions', admin, { draft }));
  assert.equal(q.code, 'SKB-0001');
  assert.equal((await call('POST', '/admin/questions', admin, { draft })).status, 409, 'duplikat terdeteksi');
  assert.equal((await call('DELETE', `/admin/categories/${c}`, admin)).status, 409);
  ok(await call('PUT', `/admin/questions/${q.id}`, admin, { draft: { ...draft, code: q.code, answer: 'B' } }));
  const at = ok(await call('POST', '/practice', budi, { categoryId: c, count: 1, timed: false })).attemptId;
  ok(await call('POST', `/attempts/${at}/finish`, budi, {}));
  ok(await call('POST', '/admin/questions/bulk', admin, { ids: [q.id], action: 'hapus' }));
  assert.equal(ok(await call('GET', '/admin/questions?q=DROP', admin)).total, 0);
  assert.equal(ok(await call('GET', `/attempts/${at}/review`, budi)).items.length, 1);
});

test('pengguna: nonaktif langsung keluar, ganti sandi mematikan sesi lama', async () => {
  const u = ok(await call('GET', '/admin/users?q=sari', admin)).items[0];
  ok(await call('PATCH', `/admin/users/${u.id}`, admin, { name: u.name, role: 'user', is_active: false }));
  assert.equal((await call('GET', '/auth/me', sari)).status, 401);
  ok(await call('PATCH', `/admin/users/${u.id}`, admin, { name: u.name, role: 'user', is_active: true, password: 'sandibaru9' }));
  ok(await call('POST', '/auth/login', '', { email: 'sari@contoh.id', password: 'sandibaru9' }));
  const n = ok(await call('POST', '/auth/change-password', budi, { currentPassword: 'sandibudi1', newPassword: 'sandibudi2' }));
  assert.equal((await call('GET', '/auth/me', budi)).status, 401);
  ok(await call('GET', '/auth/me', n.accessToken));
  budi = n.accessToken;
});

test('Google Drive: hubungkan, folder, unggah, gagal lalu ulang, backup, token terenkripsi', async () => {
  const url = new URL(ok(await call('POST', '/admin/drive/connect', admin)).url);
  assert.equal((await call('GET', '/drive/callback?code=x&state=palsu')).status, 400);
  const cb = await call('GET', `/drive/callback?code=x&state=${url.searchParams.get('state')}`);
  assert.equal(cb.status, 200);
  const [tok] = await db.sql(`SELECT value::text AS v FROM system_settings WHERE key='drive.oauth_token'`);
  assert.doesNotMatch(tok.v, /RAHASIA/);
  drive.fail = 1;
  ok(await call('POST', '/admin/drive/sync', admin));
  ok(await call('POST', '/admin/backup/drive', admin));
  const { processQueue } = await import('../server/lib/drive');
  for (let i = 0; i < 40; i++) { await processQueue(); const d = ok(await call('GET', '/admin/drive', admin)); if (!d.counts.menunggu) break; await new Promise((r) => setTimeout(r, 100)); }
  const d = ok(await call('GET', '/admin/drive', admin));
  assert.deepEqual([d.counts.menunggu, d.counts.gagal], [0, 0]);
  assert.ok(d.files.every((f: any) => f.drive_file_id));
  for (const n of ['Jlallah', 'Bank_Soal', 'Gambar_Pembahasan', 'Template_Excel', 'Backup', 'System']) assert.equal(drive.files.filter((f) => f.name === n).length, 1, n);
  assert.ok(drive.files.some((f) => /backup.*\.json\.gz$/.test(f.name)));
  assert.equal((await call('POST', '/cron/run')).status, 403);
});

test('dashboard, audit, pengaturan, dan dokumentasi API', async () => {
  const d = ok(await call('GET', '/admin/dashboard', admin));
  assert.equal(d.usage.length, 30);
  assert.ok(d.usage.at(-1).attempts > 0, 'aktivitas hari ini tercatat');
  assert.ok(ok(await call('GET', '/admin/audit', admin)).total > 10);
  ok(await call('PUT', '/admin/settings', admin, { registration_open: false, backup_interval_hours: 12 }));
  assert.equal((await call('POST', '/auth/register', '', { name: 'Tono', email: 't@contoh.id', password: 'sanditono1' })).status, 403);
  assert.ok(ok(await call('GET', '/openapi.json')).paths['/exams/{id}/start']);
  assert.equal((await call('GET', '/tidak-ada', budi)).status, 404);
});

// ================= TAHAP 2 =================
const cfg = async (free: any = {}, over: any = {}) => { const c = ok(await call('GET', '/admin/learning-config', admin)); return call('PUT', '/admin/learning-config', admin, { ...c, ...over, free: { ...c.free, ...free }, premium: { ...c.premium, ...(over.premium || {}) } }); };
const newUser = async (n: string) => { const email = `${n}@contoh.id`; const id = ok(await call('POST', '/admin/users', admin, { name: n, email, password: 'sandiuji123', role: 'user' })).id as string; return { id, t: ok(await call('POST', '/auth/login', '', { email, password: 'sandiuji123' })).accessToken as string }; };
const tiu = async () => ok(await call('GET', '/categories')).items.find((c: any) => c.code === 'TIU').id as string;
const startP = async (t: string, over: any = {}) => call('POST', '/practice', t, { categoryId: await tiu(), count: 7, timed: false, ...over });
/** Mulai latihan dan siapkan jawaban: `wrong` soal salah, sisanya benar. */
const session = async (t: string, wrong: number) => {
  const id = ok(await startP(t)).attemptId as string;
  const qs = ok(await call('GET', `/attempts/${id}`, t)).questions as any[];
  const answers = [];
  for (const [i, q] of qs.entries()) { const [o] = await db.sql(`SELECT id FROM question_options WHERE question_id=$1 AND is_correct=$2 LIMIT 1`, [q.id, i >= wrong]); answers.push({ questionId: q.id, optionId: o.id, flagged: false }); }
  return { id, qs, answers };
};
const play = async (t: string, wrong: number) => { const x = await session(t, wrong); ok(await call('POST', `/attempts/${x.id}/finish`, t, { answers: x.answers, position: 1 })); return x.id; };

test('RBAC: peserta tidak bisa mengubah aturan, paket, atau peran', async () => {
  const u = await newUser('nakal');
  const c = ok(await call('GET', '/admin/learning-config', admin));
  const tries: [string, string, any?][] = [['GET', '/admin/learning-config'], ['PUT', '/admin/learning-config', c], ['GET', '/admin/subscription-requests'], ['POST', `/admin/users/${u.id}/premium`, { days: 99 }], ['POST', `/admin/users/${u.id}/reset-limits`], ['GET', `/admin/users/${u.id}/access`], ['PATCH', `/admin/users/${u.id}`, { name: 'x', role: 'super_admin', is_active: true }], ['POST', '/admin/users', { name: 'Adm', email: 'adm@contoh.id', password: 'sandiuji123', role: 'super_admin' }]];
  for (const [m, p, b] of tries) { assert.equal((await call(m, p, u.t, b)).status, 403, `${m} ${p}`); assert.equal((await call(m, p, '', b)).status, 401, `${m} ${p}`); }
  // Peran dan paket yang diselipkan ke profil diabaikan.
  ok(await call('PATCH', '/auth/me', u.t, { name: 'Nakal', email: 'nakal@contoh.id', role: 'super_admin', plan: 'premium' }));
  assert.equal(ok(await call('GET', '/auth/me', u.t)).user.role, 'user');
  assert.equal(ok(await call('GET', '/me/access', u.t)).plan, 'free');
  // Token dengan tanda tangan palsu ditolak.
  const [hd, pl] = admin.split('.');
  assert.equal((await call('GET', '/admin/dashboard', `${hd}.${pl}.palsu`)).status, 401);
});

test('FREE: 7 soal per sesi walau browser meminta 100, satu sesi berjalan', async () => {
  const u = await newUser('tujuh');
  const id = ok(await startP(u.t, { count: 100 })).attemptId;
  const a = ok(await call('GET', `/attempts/${id}`, u.t));
  assert.equal(a.questions.length, 7);
  assert.equal(a.limitedBy, 'belajar');
  const r = await startP(u.t);
  assert.deepEqual([r.status, r.body.error.code, r.body.error.details.attemptId], [409, 'running', id]);
  const v = await newUser('serentak');
  const many = await Promise.all(Array.from({ length: 5 }, () => startP(v.t)));
  assert.equal(many.filter((x) => x.status === 200).length, 1, 'mulai serentak hanya satu yang berhasil');
});

test('FREE: akun dikunci pada salah ke-9, admin bisa atur ulang, PREMIUM membuka', async () => {
  const u = await newUser('kunci');
  await play(u.t, 7);
  let a = ok(await call('GET', '/me/access', u.t));
  assert.deepEqual([a.wrongUsed, a.wrongRemaining, a.locked], [7, 2, false]);
  // Sesi kedua: berhenti otomatis setelah salah ke-2 (total 9) ketika pindah soal.
  const x = await session(u.t, 7);
  assert.equal(ok(await call('PUT', `/attempts/${x.id}/progress`, u.t, { position: 2, answers: x.answers.slice(0, 2) })).finished, undefined, 'soal yang sedang dibuka belum dihitung');
  assert.equal(ok(await call('PUT', `/attempts/${x.id}/progress`, u.t, { position: 3, answers: [] })).finished, true);
  assert.equal(ok(await call('GET', `/attempts/${x.id}/result`, u.t)).finishReason, 'batas_salah');
  a = ok(await call('GET', '/me/access', u.t));
  assert.deepEqual([a.wrongUsed, a.wrongRemaining, a.locked, a.reason], [9, 0, true, 'salah']);
  assert.match(a.message, /PREMIUM/);
  assert.ok(+new Date(a.resetsAt) > Date.now() && +new Date(a.resetsAt) - Date.now() <= 86_400_000);
  assert.equal((await startP(u.t)).body.error.code, 'locked');
  ok(await call('POST', `/admin/users/${u.id}/reset-limits`, admin));
  assert.equal(ok(await call('GET', '/me/access', u.t)).wrongRemaining, 9);
  await play(u.t, 7); await play(u.t, 7);
  assert.equal((await startP(u.t)).status, 403);
  ok(await call('POST', `/admin/users/${u.id}/premium`, admin, { days: 30 }));
  for (let i = 0; i < 3; i++) await play(u.t, 7);
  assert.deepEqual([ok(await call('GET', '/me/access', u.t)).locked, ok(await call('GET', '/me/access', u.t)).wrongLimit], [false, null], 'PREMIUM tidak terkena batas salah');
  // Masa aktif habis: kembali FREE dengan hitungan baru.
  await db.sql(`UPDATE subscriptions SET starts_at=now() - interval '31 days', ends_at=now() WHERE user_id=$1`, [u.id]);
  a = ok(await call('GET', '/me/access', u.t));
  assert.deepEqual([a.plan, a.wrongRemaining], ['free', 9]);
});

test('periode salah: per hari pulih, akumulasi tetap, per sesi tidak mengunci', async () => {
  const u = await newUser('periode');
  await play(u.t, 7); await play(u.t, 7);
  assert.equal(ok(await call('GET', '/me/access', u.t)).locked, true);
  await db.sql(`UPDATE exam_attempts SET started_at=started_at - interval '1 day', finished_at=finished_at - interval '1 day' WHERE user_id=$1`, [u.id]);
  assert.equal(ok(await call('GET', '/me/access', u.t)).wrongRemaining, 9, 'hari berikutnya pulih');
  ok(await cfg({ wrong_period: 'akun' }));
  const a = ok(await call('GET', '/me/access', u.t));
  assert.deepEqual([a.locked, a.resetsAt], [true, null], 'akumulasi akun tetap terkunci');
  ok(await cfg({ wrong_period: 'sesi', wrong_limit: 3 }));
  assert.equal(ok(await call('GET', '/me/access', u.t)).locked, false);
  const x = await session(u.t, 7);
  assert.equal(ok(await call('PUT', `/attempts/${x.id}/progress`, u.t, { position: 7, answers: x.answers.slice(0, 3) })).finished, true, 'sesi berhenti di batasnya');
  assert.equal(ok(await call('GET', '/me/access', u.t)).locked, false, 'sesi baru boleh dimulai');
  ok(await cfg({ wrong_period: 'hari', wrong_limit: 9 }));
});

test('waktu belajar FREE: sesi berhenti di server, jatah harian habis lalu terkunci', async () => {
  ok(await cfg({ study_minutes: 2 }));
  const u = await newUser('waktu');
  const id = ok(await startP(u.t)).attemptId;
  const a = ok(await call('GET', `/attempts/${id}`, u.t));
  assert.ok(Math.abs(+new Date(a.expiresAt) - +new Date(a.startedAt) - 120_000) < 2000);
  await db.sql(`UPDATE exam_attempts SET started_at=started_at - interval '3 minutes', expires_at=expires_at - interval '3 minutes', last_seen_at=expires_at - interval '3 minutes' WHERE id=$1`, [id]);
  assert.equal(ok(await call('GET', `/attempts/${id}`, u.t)).status, 'selesai');
  assert.equal(ok(await call('GET', `/attempts/${id}/result`, u.t)).finishReason, 'waktu_belajar');
  const x = ok(await call('GET', '/me/access', u.t));
  assert.deepEqual([x.locked, x.reason, x.studyRemainingMs], [true, 'waktu', 0]);
  assert.equal((await startP(u.t)).status, 403);
  ok(await cfg({ study_minutes: 60 }));
  const y = ok(await call('GET', '/me/access', u.t));
  assert.ok(!y.locked && y.studyRemainingMs > 57 * 60_000, 'durasi baru langsung berlaku');
  assert.equal(ok(await call('GET', `/admin/users/${u.id}/access`, admin)).history[0].finish_reason, 'waktu_belajar');
  ok(await cfg({ study_minutes: 30 }));
});

test('Learning Configuration: berlaku langsung, tervalidasi, tercatat di audit', async () => {
  const u = await newUser('atur');
  ok(await cfg({ session_questions: 3 }));
  const id = ok(await startP(u.t, { count: 50 })).attemptId;
  assert.equal(ok(await call('GET', `/attempts/${id}`, u.t)).questions.length, 3);
  ok(await call('POST', `/attempts/${id}/finish`, u.t, {}));
  const [l] = await db.sql(`SELECT detail FROM audit_logs WHERE action='konfigurasi.belajar' ORDER BY created_at DESC LIMIT 1`);
  assert.deepEqual(l.detail.perubahan, { 'free.session_questions': { dari: 7, menjadi: 3 } });
  for (const b of [{ session_questions: 0 }, { wrong_limit: -1 }, { study_minutes: 1.5 }, { wrong_period: 'minggu' }]) assert.equal((await cfg(b)).status, 422, JSON.stringify(b));
  ok(await cfg({ session_questions: 7, is_active: false }));
  assert.equal(ok(await call('GET', '/me/access', u.t)).reason, 'paket_nonaktif');
  ok(await cfg({ is_active: true, feature_practice: false }));
  assert.equal((await startP(u.t)).body.error.code, 'feature_off');
  ok(await cfg({ feature_practice: true, feature_review: false }));
  assert.equal(ok(await call('GET', `/attempts/${id}/review`, u.t)).open, false);
  ok(await cfg({ feature_review: true }));
  await play(u.t, 7); await play(u.t, 7);
  assert.equal(ok(await call('GET', '/me/access', u.t)).locked, true);
  ok(await cfg({}, { restriction_enabled: false }));
  assert.equal(ok(await call('GET', '/me/access', u.t)).locked, false, 'pembatasan dimatikan');
  ok(await cfg({}, { restriction_enabled: true, premium: { wrong_limit: 5 } }));
  ok(await call('POST', `/admin/users/${u.id}/premium`, admin, { days: 1 }));
  assert.equal(ok(await call('GET', '/me/access', u.t)).wrongLimit, 5, 'batas PREMIUM bisa diatur');
  ok(await cfg({}, { premium: { wrong_limit: 0 } }));
});

test('langganan: bukti transfer, harga dari server, setujui sekali, tolak, perpanjang', async () => {
  const u = await newUser('langgan'), v = await newUser('intip');
  const send = (t: string, packageId: string, file: Buffer = png) => { const f = new FormData(); f.set('packageId', packageId); f.set('senderName', 'Langgan'); f.set('price', '1'); f.set('days', '9999'); f.set('proof', new Blob([new Uint8Array(file)]), 'b.png'); return call('POST', '/subscription/requests', t, f); };
  assert.equal(ok(await call('GET', '/subscription', u.t)).open, false, 'tertutup sebelum admin mengisi paket');
  assert.equal((await cfg({}, { packages: [{ name: '1 bulan', days: 30, price: 50000 }] })).status, 400, 'tujuan pembayaran wajib');
  const pk = ok(await cfg({}, { payment_info: 'BANK UJI 000 a.n. Uji', packages: [{ name: '1 bulan', days: 30, price: 50000 }] })).packages[0].id;
  assert.equal((await send(u.t, 'palsu')).status, 400);
  assert.equal((await send(u.t, pk, Buffer.from('bukan gambar'))).status, 400);
  const id = ok(await send(u.t, pk)).id;
  assert.equal((await send(u.t, pk)).status, 409, 'satu permintaan menunggu');
  const row = ok(await call('GET', '/admin/subscription-requests?status=menunggu', admin)).items[0];
  assert.deepEqual([row.price, row.days], [50000, 30], 'harga kiriman browser diabaikan');
  assert.equal((await call('GET', `/admin/subscription-requests/${id}/proof`, u.t)).status, 403);
  assert.equal((await call('GET', `/admin/subscription-requests/${id}/proof`, admin)).raw.equals(png), true);
  assert.equal((await call('POST', `/subscription/requests/${id}/cancel`, v.t)).status, 404);
  const two = await Promise.all([1, 2].map(() => call('POST', `/admin/subscription-requests/${id}/approve`, admin, {})));
  assert.deepEqual(two.map((r) => r.status).sort(), [200, 409], 'klik ganda tidak menggandakan masa aktif');
  const until = +new Date(ok(await call('GET', '/me/access', u.t)).premiumUntil);
  assert.ok(Math.abs(until - Date.now() - 30 * 86400_000) < 60_000);
  const id2 = ok(await send(u.t, pk)).id;
  assert.equal((await call('POST', `/admin/subscription-requests/${id2}/reject`, admin, {})).status, 400, 'alasan wajib');
  ok(await call('POST', `/admin/subscription-requests/${id2}/reject`, admin, { note: 'Nominal kurang' }));
  assert.equal(ok(await call('GET', '/subscription', u.t)).requests[0].note, 'Nominal kurang');
  ok(await call('POST', `/admin/users/${u.id}/premium`, admin, { days: 30 }));
  assert.ok(Math.abs(+new Date(ok(await call('GET', '/me/access', u.t)).premiumUntil) - until - 30 * 86400_000) < 1000, 'perpanjangan menyambung');
  ok(await call('POST', `/admin/users/${u.id}/free`, admin));
  assert.equal(ok(await call('GET', '/me/access', u.t)).plan, 'free');
  const d = ok(await call('GET', '/admin/dashboard', admin)).counts;
  assert.equal(d.pending_requests, 0);
});

test('login dibatasi setelah berkali-kali salah', async () => {
  let last = 0;
  for (let i = 0; i < 12; i++) last = (await call('POST', '/auth/login', '', { email: 'korban@contoh.id', password: 'salah' })).status;
  assert.equal(last, 429);
});
