import { Router, type Request } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { config } from '../config';
import { dbKind, getSetting, setSetting, sql, tx, type Row } from '../db';
import { ApiError, audit, bad, h, idParam, isUuid, likeEscape, notFound, paging, parse, str } from '../lib/http';
import { createUser, hashPassword, requireAdmin, requireAuth, signState } from '../lib/auth';
import { emailRule, nameRule, passwordRule } from './auth';
import { contentHash, findCategory, fullQuestions, LABELS, loadCategories, saveMedia, saveQuestion, validateDraft, type CategoryInfo, type QuestionDraft } from '../lib/questions';
import { parseExcel, parseWord, type ParsedImage } from '../lib/importer';
import { excelTemplate, wordTemplate } from '../lib/templates';
import { examSections, examShortage, loadAttempt } from '../lib/engine';
import { resultPayload, userStats } from './learn';
import fs from 'node:fs';
import path from 'node:path';
import { authUrl, backupToDrive, connectAppsScript, createBackup, disconnectDrive, driveConnected, driveStatus, prepareFolders, processQueue, queueDrive, queueMissingMedia, restoreFromDrive, scheduleSpreadsheetSync, syncAllToSpreadsheet } from '../lib/drive';

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

const baseUrl = (req: Request) => config.appUrl || `${req.protocol}://${req.get('host')}`;
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

// ---------- Dashboard ----------
adminRouter.get('/dashboard', h(async () => {
  const [n] = await sql(`SELECT
    (SELECT count(*)::int FROM users u JOIN roles r ON r.id=u.role_id WHERE r.code='user') AS users,
    (SELECT count(*)::int FROM users u WHERE EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id=u.id AND s.stopped_at IS NULL AND s.starts_at <= now() AND s.ends_at > now())) AS premium,
    (SELECT count(*)::int FROM subscription_requests WHERE status='menunggu') AS pending_requests,
    (SELECT count(*)::int FROM users WHERE last_login_at > now() - interval '7 days') AS active_users,
    (SELECT count(*)::int FROM questions WHERE deleted_at IS NULL) AS questions,
    (SELECT count(*)::int FROM questions WHERE deleted_at IS NULL AND status='terbit') AS published,
    (SELECT count(*)::int FROM exams WHERE deleted_at IS NULL) AS exams,
    (SELECT count(*)::int FROM exam_attempts WHERE status='selesai') AS finished,
    (SELECT count(*)::int FROM exam_attempts WHERE status='berlangsung' AND last_seen_at > now() - interval '5 minutes') AS running,
    (SELECT count(*)::int FROM google_drive_files WHERE status='gagal') AS drive_failed`);
  const usage = await sql(`SELECT to_char(d, 'YYYY-MM-DD') AS day, (SELECT count(*)::int FROM exam_attempts a WHERE (a.started_at AT TIME ZONE 'Asia/Jakarta')::date = d::date) AS attempts
    FROM generate_series((now() AT TIME ZONE 'Asia/Jakarta')::date - 29, (now() AT TIME ZONE 'Asia/Jakarta')::date, interval '1 day') d ORDER BY d`);
  const byCategory = await sql(`SELECT c.code, count(q.id)::int AS total, count(q.id) FILTER (WHERE q.status='terbit')::int AS published
    FROM categories c LEFT JOIN questions q ON q.category_id=c.id AND q.deleted_at IS NULL GROUP BY c.id ORDER BY c.sort_order`);
  const recent = await sql(`SELECT l.id, l.action, l.detail, l.created_at, u.name FROM audit_logs l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.created_at DESC LIMIT 8`);
  return { counts: n, usage, byCategory, recent, temporaryDatabase: dbKind === 'lokal' };
}));

// ---------- Kategori ----------
const catSchema = z.object({
  code: z.string().trim().min(2, 'Kode minimal 2 huruf.').max(12).regex(/^[A-Za-z0-9_-]+$/, 'Kode hanya boleh huruf, angka, _ dan -.').transform((s) => s.toUpperCase()),
  name: z.string().trim().min(2, 'Nama kategori wajib diisi.').max(100), description: z.string().trim().max(500).default(''), scoring_type: z.enum(['benar_salah', 'bobot']),
});
const uniq = (e: any, m: string) => { throw e?.code === '23505' ? new ApiError(409, m, 'duplicate') : e; };
adminRouter.post('/categories', h(async (req) => {
  const b = parse(catSchema, req.body);
  const [r] = await sql(`INSERT INTO categories (code,name,description,scoring_type,sort_order) VALUES ($1,$2,$3,$4,(SELECT COALESCE(max(sort_order),0)+1 FROM categories)) RETURNING id`, [b.code, b.name, b.description, b.scoring_type]).catch((e) => uniq(e, `Kode ${b.code} sudah dipakai.`));
  await audit(req, 'kategori.tambah', { code: b.code });
  return r;
}));
adminRouter.put('/categories/:id', h(async (req) => {
  const b = parse(catSchema, req.body);
  const id = idParam(req);
  const [old] = await sql('SELECT scoring_type FROM categories WHERE id=$1', [id]);
  if (!old) throw notFound();
  if (old.scoring_type !== b.scoring_type) {
    const [c] = await sql('SELECT count(*)::int AS n FROM questions WHERE category_id=$1 AND deleted_at IS NULL', [id]);
    if (c.n) throw new ApiError(409, 'Cara penilaian tidak bisa diubah karena kategori ini sudah punya soal.', 'in_use');
  }
  await sql('UPDATE categories SET code=$2,name=$3,description=$4,scoring_type=$5,updated_at=now() WHERE id=$1', [id, b.code, b.name, b.description, b.scoring_type]).catch((e) => uniq(e, `Kode ${b.code} sudah dipakai.`));
  await audit(req, 'kategori.ubah', { code: b.code });
}));
adminRouter.delete('/categories/:id', h(async (req) => {
  const id = idParam(req);
  await tx(async (q) => {
    const [c] = await q(`SELECT (SELECT count(*)::int FROM questions WHERE category_id=$1) AS n, (SELECT count(*)::int FROM exam_sections WHERE category_id=$1) AS e`, [id]);
    if (c.n || c.e) throw new ApiError(409, 'Kategori masih dipakai oleh soal, riwayat, atau ujian. Pindahkan atau hapus dulu isinya.', 'in_use');
    const [d] = await q('DELETE FROM categories WHERE id=$1 RETURNING code', [id]);
    if (!d) throw notFound();
    await audit(req, 'kategori.hapus', { code: d.code }, q);
  });
}));
const subSchema = z.object({ name: z.string().trim().min(2, 'Nama subkategori minimal 2 huruf.').max(100) });
adminRouter.post('/categories/:id/subcategories', h(async (req) => {
  const b = parse(subSchema, req.body);
  const [r] = await sql(`INSERT INTO subcategories (category_id,name,sort_order) SELECT id,$2,(SELECT COALESCE(max(sort_order),0)+1 FROM subcategories WHERE category_id=$1) FROM categories WHERE id=$1 RETURNING id`, [idParam(req), b.name]).catch((e) => uniq(e, 'Subkategori itu sudah ada.'));
  if (!r) throw notFound();
  await audit(req, 'subkategori.tambah', { name: b.name });
  return r;
}));
adminRouter.put('/subcategories/:id', h(async (req) => {
  const b = parse(subSchema, req.body);
  await sql('UPDATE subcategories SET name=$2, updated_at=now() WHERE id=$1', [idParam(req), b.name]).catch((e) => uniq(e, 'Subkategori itu sudah ada.'));
}));
adminRouter.delete('/subcategories/:id', h(async (req) => {
  const [d] = await sql('DELETE FROM subcategories WHERE id=$1 RETURNING name', [idParam(req)]);
  if (!d) throw notFound();
  await audit(req, 'subkategori.hapus', { name: d.name });
}));

// ---------- Soal ----------
const draftSchema = z.object({
  code: z.string().trim().max(40).default(''), category: z.string().trim().max(100), subcategory: z.string().trim().max(100).default(''),
  type: z.enum(['teks', 'gambar']).default('teks'), body: z.string().max(10000).default(''),
  options: z.array(z.object({ label: z.enum(['A', 'B', 'C', 'D', 'E']), body: z.string().max(3000).default(''), mediaId: z.uuid().nullable().default(null), weight: z.number().nullable().default(null) })).max(5),
  answer: z.string().trim().max(20).default(''), explanation: z.string().max(20000).default(''),
  questionMedia: z.array(z.uuid()).max(6).default([]), explanationMedia: z.array(z.uuid()).max(6).default([]),
  difficulty: z.enum(['mudah', 'sedang', 'sulit']).default('sedang'), status: z.enum(['draf', 'terbit']).default('draf'),
});
const toDraft = (q: Row): QuestionDraft => ({
  code: q.code, category: q.category, subcategory: q.subcategory || '', type: q.type, body: q.body, explanation: q.explanation,
  options: LABELS.map((label) => { const o = q.options.find((x: any) => x.label === label); return { label, body: o?.body || '', mediaId: o?.mediaId || null, weight: q.scoring_type === 'bobot' ? o?.weight ?? null : null }; }),
  answer: q.scoring_type === 'bobot' ? '' : q.options.find((o: any) => o.isCorrect)?.label || '', questionMedia: q.questionMedia, explanationMedia: q.explanationMedia, difficulty: q.difficulty, status: q.status,
});

adminRouter.get('/questions', h(async (req) => {
  const { page, limit, offset } = paging(req);
  const w = ['q.deleted_at IS NULL'];
  const p: any[] = [];
  const add = (c: string, v: any) => { p.push(v); w.push(c.replaceAll('?', `$${p.length}`)); };
  if (isUuid(req.query.category)) add('q.category_id=?', req.query.category);
  if (isUuid(req.query.subcategory)) add('q.subcategory_id=?', req.query.subcategory);
  if (['draf', 'terbit'].includes(str(req.query.status))) add('q.status=?', req.query.status);
  if (str(req.query.q)) add('(q.body ILIKE ? OR q.code ILIKE ?)', likeEscape(str(req.query.q)));
  const where = w.join(' AND ');
  const [c] = await sql(`SELECT count(*)::int AS n FROM questions q WHERE ${where}`, p);
  const items = await sql(`SELECT q.id, q.code, q.body, q.type, q.difficulty, q.status, q.updated_at, c.code AS category, s.name AS subcategory,
      EXISTS (SELECT 1 FROM question_options o WHERE o.question_id=q.id AND o.media_id IS NOT NULL) AS has_option_media
    FROM questions q JOIN categories c ON c.id=q.category_id LEFT JOIN subcategories s ON s.id=q.subcategory_id WHERE ${where} ORDER BY q.updated_at DESC, q.code LIMIT ${limit} OFFSET ${offset}`, p);
  return { items, total: c.n, page, limit };
}));
adminRouter.get('/questions/:id', h(async (req) => {
  const q = (await fullQuestions([idParam(req)])).get(req.params.id);
  if (!q) throw notFound('Soal tidak ditemukan.');
  return { id: q.id, draft: toDraft(q) };
}));
async function findDuplicate(hash: string, exceptId?: string) {
  const [d] = await sql('SELECT code FROM questions WHERE content_hash=$1 AND deleted_at IS NULL AND id IS DISTINCT FROM $2::uuid LIMIT 1', [hash, exceptId ?? null]);
  return d?.code as string | undefined;
}
async function save(req: Request, id?: string) {
  const d = parse(draftSchema, req.body.draft) as QuestionDraft;
  if (!req.body.allowDuplicate) {
    const dup = await findDuplicate(await contentHash(d), id);
    if (dup) throw new ApiError(409, `Isi soal ini sama dengan ${dup}. Simpan lagi bila memang disengaja.`, 'duplicate_question');
  }
  const cats = await loadCategories();
  const r = await tx(async (q) => {
    if (id && !(await q('SELECT 1 FROM questions WHERE id=$1 AND deleted_at IS NULL', [id]))[0]) throw notFound('Soal tidak ditemukan.');
    const out = await saveQuestion(q, d, cats, req.user!.id, { id });
    await audit(req, id ? 'soal.ubah' : 'soal.tambah', { code: out.code }, q);
    return out;
  });
  void queueMissingMedia().catch(() => {});
  scheduleSpreadsheetSync();
  return r;
}
adminRouter.post('/questions', h((req) => save(req)));
adminRouter.put('/questions/:id', h((req) => save(req, idParam(req))));
adminRouter.post('/questions/bulk', h(async (req) => {
  const b = parse(z.object({ ids: z.array(z.uuid()).min(1, 'Pilih soal dulu.').max(500), action: z.enum(['terbit', 'draf', 'hapus']) }), req.body);
  await tx(async (q) => {
    if (b.action === 'hapus') {
      // Soal yang pernah dikerjakan hanya disembunyikan supaya riwayat peserta tetap utuh.
      await q(`DELETE FROM questions WHERE id=ANY($1::uuid[]) AND NOT EXISTS (SELECT 1 FROM user_answers a WHERE a.question_id=questions.id)`, [b.ids]);
      await q(`UPDATE questions SET deleted_at=now(), updated_at=now() WHERE id=ANY($1::uuid[])`, [b.ids]);
    } else await q('UPDATE questions SET status=$2, updated_at=now() WHERE id=ANY($1::uuid[]) AND deleted_at IS NULL', [b.ids, b.action]);
    await audit(req, `soal.massal.${b.action}`, { jumlah: b.ids.length }, q);
  });
  scheduleSpreadsheetSync();
}));

// ---------- Gambar ----------
const upImage = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxImageBytes, files: 1 } });
adminRouter.post('/media', upImage.single('file'), h(async (req) => {
  if (!req.file) throw bad('Pilih gambar dulu.');
  return { id: await saveMedia(req.file.buffer, req.file.originalname, config.maxImageBytes) };
}));

// ---------- Template & import ----------
const sendFile = (res: any, name: string, mime: string, data: Buffer) => { res.setHeader('Content-Type', mime); res.setHeader('Content-Disposition', `attachment; filename="${name}"`); res.end(data); };
adminRouter.get('/templates/:kind', h(async (req, res) => {
  if (req.params.kind === 'excel') sendFile(res, 'Template_Soal_Jlallah.xlsx', XLSX, await excelTemplate(await loadCategories()));
  else if (req.params.kind === 'word') sendFile(res, 'Template_Soal_Jlallah.docx', DOCX, await wordTemplate());
  else throw notFound();
}));

interface ImportRow { source: string; draft: QuestionDraft; hash: string; errors: string[]; notes: string[]; duplicate: string | null; include: boolean }
/** Memeriksa ulang seluruh baris: kelengkapan, kode ganda, dan soal ganda (di berkas maupun di bank soal). */
async function checkRows(rows: ImportRow[], cats: CategoryInfo[], touched?: number) {
  const hashes = rows.map((r) => r.hash);
  const codes = rows.map((r) => r.draft.code.trim().toUpperCase()).filter(Boolean);
  const dbHash = new Map((await sql('SELECT content_hash, code FROM questions WHERE deleted_at IS NULL AND content_hash=ANY($1::text[])', [hashes])).map((r) => [r.content_hash, r.code]));
  const dbCode = new Set((await sql('SELECT upper(code) AS c FROM questions WHERE deleted_at IS NULL AND upper(code)=ANY($1::text[])', [codes])).map((r) => r.c));
  const seenHash = new Map<string, string>();
  const seenCode = new Map<string, string>();
  rows.forEach((r, i) => {
    r.errors = validateDraft(r.draft, cats);
    const c = r.draft.code.trim().toUpperCase();
    if (c && dbCode.has(c)) r.errors.push(`Kode ${c} sudah ada di bank soal. Ganti atau kosongkan.`);
    if (c && seenCode.has(c)) r.errors.push(`Kode ${c} sama dengan ${seenCode.get(c)}.`);
    if (c) seenCode.set(c, r.source);
    const was = r.duplicate;
    r.duplicate = dbHash.has(r.hash) ? `Sama dengan ${dbHash.get(r.hash)} di bank soal` : seenHash.has(r.hash) ? `Sama dengan ${seenHash.get(r.hash)}` : null;
    if (!seenHash.has(r.hash)) seenHash.set(r.hash, r.source);
    if (touched === undefined) r.include = !r.duplicate;
    else if (i === touched && was !== r.duplicate) r.include = !r.duplicate;
  });
}
const upDoc = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxDocBytes, files: 101 } });
const jobView = (j: Row) => ({ id: j.id, kind: j.kind, filename: j.filename, status: j.status, rows: j.rows, warnings: j.warnings, importedCount: j.imported_count, createdAt: j.created_at });

adminRouter.post('/imports', upDoc.fields([{ name: 'file', maxCount: 1 }, { name: 'images', maxCount: 100 }]), h(async (req) => {
  const files = req.files as Record<string, Express.Multer.File[]>;
  const f = files?.file?.[0];
  if (!f) throw bad('Pilih berkas Excel atau Word dulu.');
  // multer membaca nama berkas sebagai latin1; kembalikan ke UTF-8.
  const fname = Buffer.from(f.originalname, 'latin1').toString('utf8');
  const kind = /\.xlsx$/i.test(fname) ? 'excel' : /\.docx$/i.test(fname) ? 'word' : null;
  if (!kind) throw bad('Hanya .xlsx dan .docx yang bisa diimpor. Simpan ulang berkas .xls atau .doc ke format baru.');
  const extra: ParsedImage[] = (files.images || []).map((x) => ({ name: Buffer.from(x.originalname, 'latin1').toString('utf8'), data: x.buffer }));
  const parsed = kind === 'excel' ? await parseExcel(f.buffer, extra) : await parseWord(f.buffer);
  const cats = await loadCategories();
  const jobId = await tx(async (q) => {
    const [j] = await q('INSERT INTO import_jobs (user_id, kind, filename, warnings) VALUES ($1,$2,$3,$4::jsonb) RETURNING id', [req.user!.id, kind, fname, JSON.stringify(parsed.warnings)]);
    const rows: ImportRow[] = [];
    for (const it of parsed.items) {
      const put = async (im: ParsedImage) => {
        try { return await saveMedia(im.data, im.name, config.maxImageBytes, q, j.id); }
        catch (e: any) { if (!(e instanceof ApiError)) throw e; it.notes.push(e.message); return null; }
      };
      const many = async (l: ParsedImage[]) => { const o: string[] = []; for (const x of l) { const id = await put(x); if (id) o.push(id); } return o; };
      it.draft.questionMedia = await many(it.images.question);
      it.draft.explanationMedia = await many(it.images.explanation);
      for (const o of it.draft.options) if (it.images.options[o.label]) o.mediaId = await put(it.images.options[o.label]);
      if (it.draft.questionMedia.length) it.draft.type = 'gambar';
      const cat = findCategory(cats, it.draft.category);
      if (cat) it.draft.category = cat.code;
      rows.push({ source: it.source, draft: it.draft, notes: it.notes, hash: await contentHash(it.draft, q), errors: [], duplicate: null, include: true });
    }
    await q('UPDATE import_jobs SET rows=$2::jsonb WHERE id=$1', [j.id, JSON.stringify(rows)]);
    await audit(req, 'import.unggah', { berkas: fname, jumlah: rows.length }, q);
    return j.id as string;
  });
  const [j] = await sql('SELECT * FROM import_jobs WHERE id=$1', [jobId]);
  await checkRows(j.rows, cats);
  await sql('UPDATE import_jobs SET rows=$2::jsonb WHERE id=$1', [jobId, JSON.stringify(j.rows)]);
  const first = j.rows.find((r: ImportRow) => findCategory(cats, r.draft.category));
  await queueDrive({ name: fname, mime: kind === 'excel' ? XLSX : DOCX, folder: `Bank_Soal/${first?.draft.category || 'Lainnya'}`, kind: 'dokumen', data: f.buffer, importJobId: jobId }).catch((e) => console.error('[drive]', e.message));
  return jobView(j);
}));
adminRouter.get('/imports', h(async () => ({ items: await sql(`SELECT j.id, j.kind, j.filename, j.status, j.imported_count, j.created_at, jsonb_array_length(j.rows) AS total, u.name AS user_name FROM import_jobs j LEFT JOIN users u ON u.id=j.user_id ORDER BY j.created_at DESC LIMIT 20`) })));
const getJob = async (req: Request, editing = false) => {
  const [j] = await sql('SELECT * FROM import_jobs WHERE id=$1', [idParam(req)]);
  if (!j) throw notFound('Import tidak ditemukan.');
  if (editing && j.status !== 'preview') throw new ApiError(409, 'Import ini sudah selesai diproses.', 'import_done');
  return j;
};
adminRouter.get('/imports/:id', h(async (req) => jobView(await getJob(req))));
adminRouter.put('/imports/:id/rows/:index', h(async (req) => {
  const j = await getJob(req, true);
  const i = Number(req.params.index);
  const row = j.rows[i] as ImportRow | undefined;
  if (!row) throw notFound('Baris tidak ditemukan.');
  const b = parse(z.object({ draft: draftSchema.optional(), include: z.boolean().optional() }), req.body);
  if (b.draft) { row.draft = b.draft as QuestionDraft; row.hash = await contentHash(row.draft); }
  await checkRows(j.rows, await loadCategories(), i);
  if (b.include !== undefined) row.include = b.include;
  await sql(`UPDATE import_jobs SET rows=$2::jsonb, updated_at=now() WHERE id=$1 AND status='preview'`, [j.id, JSON.stringify(j.rows)]);
  return jobView(j);
}));
adminRouter.post('/imports/:id/confirm', h(async (req) => {
  const b = parse(z.object({ publish: z.enum(['sesuai', 'terbit', 'draf']).default('sesuai') }), req.body ?? {});
  await getJob(req, true);
  const cats = await loadCategories();
  const n = await tx(async (q) => {
    const [j] = await q(`SELECT * FROM import_jobs WHERE id=$1 FOR UPDATE`, [req.params.id]);
    if (j.status !== 'preview') throw new ApiError(409, 'Import ini sudah selesai diproses.', 'import_done');
    const rows = (j.rows as ImportRow[]).filter((r) => r.include && !r.errors.length);
    if (!rows.length) throw bad('Belum ada soal yang siap diimpor. Perbaiki kesalahan atau pilih soal dulu.');
    for (const r of rows) await saveQuestion(q, { ...r.draft, status: b.publish === 'sesuai' ? r.draft.status : b.publish }, cats, req.user!.id, { importJobId: j.id });
    await q(`UPDATE import_jobs SET status='confirmed', imported_count=$2, updated_at=now() WHERE id=$1`, [j.id, rows.length]);
    await audit(req, 'import.konfirmasi', { berkas: j.filename, jumlah: rows.length }, q);
    return rows.length;
  });
  void queueMissingMedia().catch(() => {});
  scheduleSpreadsheetSync();
  return { imported: n };
}));
adminRouter.post('/imports/:id/cancel', h(async (req) => {
  const j = await getJob(req, true);
  await sql(`UPDATE import_jobs SET status='cancelled', updated_at=now() WHERE id=$1`, [j.id]);
  await sql('DELETE FROM question_media WHERE import_job_id=$1 AND question_id IS NULL', [j.id]);
}));

// ---------- Ujian ----------
const when = z.iso.datetime({ offset: true, message: 'Format tanggal tidak benar.' }).nullable().default(null);
const examSchema = z.object({
  title: z.string().trim().min(3, 'Judul minimal 3 huruf.').max(150), description: z.string().trim().max(1000).default(''),
  duration_minutes: z.number({ error: 'Isi durasi ujian.' }).int().min(1, 'Durasi minimal 1 menit.').max(600, 'Durasi maksimal 600 menit.'), status: z.enum(['draf', 'terbit']),
  pick_mode: z.enum(['acak', 'manual']), shuffle_questions: z.boolean(), shuffle_options: z.boolean(), allow_resume: z.boolean(),
  max_attempts: z.number().int().min(0).max(1000), review_mode: z.enum(['langsung', 'ditunda', 'disembunyikan']), review_at: when, opens_at: when, closes_at: when,
  sections: z.array(z.object({
    category_id: z.uuid(), question_count: z.number().int().min(0).max(500), score_correct: z.number().min(0).max(1000), score_wrong: z.number().min(-1000).max(1000),
    score_empty: z.number().min(-1000).max(1000), passing_score: z.number().min(0).nullable(),
  })).min(1, 'Pilih minimal satu kategori.'),
  question_ids: z.array(z.uuid()).max(1000).default([]),
});
adminRouter.get('/exams', h(async () => {
  const items = await sql(`SELECT e.*, (SELECT count(*)::int FROM exam_attempts a WHERE a.exam_id=e.id) AS attempts, (SELECT count(*)::int FROM exam_questions x WHERE x.exam_id=e.id) AS manual_count FROM exams e WHERE e.deleted_at IS NULL ORDER BY e.created_at DESC`);
  for (const e of items) { e.sections = await examSections(e.id); e.shortage = await examShortage(e.id, e.pick_mode); }
  return { items };
}));
adminRouter.get('/exams/:id', h(async (req) => {
  const [e] = await sql('SELECT * FROM exams WHERE id=$1 AND deleted_at IS NULL', [idParam(req)]);
  if (!e) throw notFound('Ujian tidak ditemukan.');
  const questions = await sql(`SELECT q.id, q.code, q.body, c.code AS category FROM exam_questions x JOIN questions q ON q.id=x.question_id JOIN categories c ON c.id=q.category_id WHERE x.exam_id=$1 AND q.deleted_at IS NULL ORDER BY x.sort_order`, [e.id]);
  return { ...e, sections: await sql('SELECT category_id, question_count, score_correct, score_wrong, score_empty, passing_score FROM exam_sections WHERE exam_id=$1 ORDER BY sort_order', [e.id]), questions };
}));
async function saveExam(req: Request, id?: string) {
  const b = parse(examSchema, req.body);
  if (b.review_mode === 'ditunda' && !b.review_at) throw bad('Isi tanggal pembahasan dibuka.');
  if (b.opens_at && b.closes_at && b.opens_at >= b.closes_at) throw bad('Waktu tutup harus setelah waktu buka.');
  const sections = b.pick_mode === 'acak' ? b.sections.filter((s) => s.question_count > 0) : b.sections;
  if (!sections.length) throw bad('Isi jumlah soal untuk minimal satu kategori.');
  if (b.pick_mode === 'manual' && !b.question_ids.length) throw bad('Pilih soal untuk ujian ini.');
  return tx(async (q) => {
    const v = [b.title, b.description, b.duration_minutes, b.status, b.pick_mode, b.shuffle_questions, b.shuffle_options, b.allow_resume, b.max_attempts, b.review_mode, b.review_at, b.opens_at, b.closes_at];
    let ex = id;
    if (ex) {
      const [r] = await q(`UPDATE exams SET title=$1,description=$2,duration_minutes=$3,status=$4,pick_mode=$5,shuffle_questions=$6,shuffle_options=$7,allow_resume=$8,max_attempts=$9,review_mode=$10,review_at=$11,opens_at=$12,closes_at=$13,updated_at=now() WHERE id=$14 AND deleted_at IS NULL RETURNING id`, [...v, ex]);
      if (!r) throw notFound('Ujian tidak ditemukan.');
      await q('DELETE FROM exam_sections WHERE exam_id=$1', [ex]);
      await q('DELETE FROM exam_questions WHERE exam_id=$1', [ex]);
    } else {
      const [r] = await q(`INSERT INTO exams (title,description,duration_minutes,status,pick_mode,shuffle_questions,shuffle_options,allow_resume,max_attempts,review_mode,review_at,opens_at,closes_at,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`, [...v, req.user!.id]);
      ex = r.id as string;
    }
    if (b.pick_mode === 'manual') {
      await q(`INSERT INTO exam_questions (exam_id, question_id, sort_order) SELECT $1, u.id, u.ord FROM unnest($2::uuid[]) WITH ORDINALITY AS u(id, ord) JOIN questions x ON x.id=u.id ON CONFLICT DO NOTHING`, [ex, b.question_ids]);
      const used = new Set((await q('SELECT DISTINCT x.category_id AS c FROM exam_questions e JOIN questions x ON x.id=e.question_id WHERE e.exam_id=$1', [ex])).map((r) => r.c));
      const have = new Set(sections.map((s) => s.category_id));
      if ([...used].some((c) => !have.has(c as string))) throw bad('Ada soal dari kategori yang belum diaktifkan di bagian penilaian.');
      for (let i = sections.length - 1; i >= 0; i--) if (!used.has(sections[i].category_id)) sections.splice(i, 1);
    }
    for (const [i, s] of sections.entries()) await q(`INSERT INTO exam_sections (exam_id,category_id,question_count,score_correct,score_wrong,score_empty,passing_score,sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [ex, s.category_id, s.question_count, s.score_correct, s.score_wrong, s.score_empty, s.passing_score, i]);
    if (b.status === 'terbit') {
      const short = await examShortage(ex, b.pick_mode, q);
      if (short.length) throw new ApiError(409, `Belum bisa diterbitkan. Soal terbit kurang: ${short.map((s) => `${s.code} ${s.have} dari ${s.need}`).join(', ')}. Simpan sebagai draf dulu.`, 'not_enough');
    }
    await audit(req, id ? 'ujian.ubah' : 'ujian.tambah', { judul: b.title }, q);
    return { id: ex };
  });
}
adminRouter.post('/exams', h((req) => saveExam(req)));
adminRouter.put('/exams/:id', h((req) => saveExam(req, idParam(req))));
adminRouter.delete('/exams/:id', h(async (req) => {
  const [e] = await sql(`UPDATE exams SET deleted_at=now(), status='draf' WHERE id=$1 AND deleted_at IS NULL RETURNING title`, [idParam(req)]);
  if (!e) throw notFound('Ujian tidak ditemukan.');
  await audit(req, 'ujian.hapus', { judul: e.title });
}));

// ---------- Pengguna ----------
adminRouter.get('/users', h(async (req) => {
  const { page, limit, offset } = paging(req);
  const s = likeEscape(str(req.query.q));
  const [c] = await sql('SELECT count(*)::int AS n FROM users WHERE name ILIKE $1 OR email ILIKE $1', [s]);
  const items = await sql(`SELECT u.id, u.name, u.email, r.code AS role, u.is_active, u.last_login_at, u.created_at, EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id=u.id AND s.stopped_at IS NULL AND s.starts_at <= now() AND s.ends_at > now()) AS premium,
      (SELECT max(s.ends_at) FROM subscriptions s WHERE s.user_id=u.id AND s.stopped_at IS NULL AND s.ends_at > now()) AS premium_until, (SELECT count(*)::int FROM exam_results x WHERE x.user_id=u.id) AS results
    FROM users u JOIN roles r ON r.id=u.role_id WHERE u.name ILIKE $1 OR u.email ILIKE $1 ORDER BY u.created_at DESC LIMIT $2 OFFSET $3`, [s, limit, offset]);
  return { items, total: c.n, page, limit };
}));
adminRouter.post('/users', h(async (req) => {
  const b = parse(z.object({ name: nameRule, email: emailRule, password: passwordRule, role: z.enum(['super_admin', 'user']) }), req.body);
  const u = await createUser(b.name, b.email, b.password, b.role);
  await audit(req, 'pengguna.tambah', { email: b.email, role: b.role });
  return { id: u.id };
}));
adminRouter.patch('/users/:id', h(async (req) => {
  const id = idParam(req);
  const b = parse(z.object({ name: nameRule, role: z.enum(['super_admin', 'user']), is_active: z.boolean(), password: passwordRule.optional() }), req.body);
  if (id === req.user!.id && (b.role !== 'super_admin' || !b.is_active)) throw bad('Anda tidak bisa menonaktifkan atau menurunkan peran akun sendiri.');
  const hash = b.password ? await hashPassword(b.password) : null;
  const [u] = await sql(`UPDATE users SET name=$2, role_id=(SELECT id FROM roles WHERE code=$3), is_active=$4, password_hash=COALESCE($5, password_hash),
      token_version = token_version + CASE WHEN $5::text IS NOT NULL OR NOT $4 THEN 1 ELSE 0 END, updated_at=now() WHERE id=$1 RETURNING email`, [id, b.name, b.role, b.is_active, hash]);
  if (!u) throw notFound('Pengguna tidak ditemukan.');
  if (hash || !b.is_active) await sql('DELETE FROM refresh_tokens WHERE user_id=$1', [id]);
  await audit(req, 'pengguna.ubah', { email: u.email, role: b.role, aktif: b.is_active, sandiDiganti: !!hash });
}));
adminRouter.get('/users/:id/stats', h(async (req) => {
  const [u] = await sql('SELECT id, name, email FROM users WHERE id=$1', [idParam(req)]);
  if (!u) throw notFound('Pengguna tidak ditemukan.');
  return { user: u, ...(await userStats(u.id)) };
}));

// ---------- Hasil, audit, pengaturan ----------
adminRouter.get('/results', h(async (req) => {
  const { page, limit, offset } = paging(req);
  const s = likeEscape(str(req.query.q));
  const from = `FROM exam_results r JOIN exam_attempts a ON a.id=r.attempt_id JOIN users u ON u.id=r.user_id WHERE (u.name ILIKE $1 OR u.email ILIKE $1 OR a.title ILIKE $1)`;
  const [c] = await sql(`SELECT count(*)::int AS n ${from}`, [s]);
  return { items: await sql(`SELECT a.id, a.title, a.mode, a.finished_at, a.finish_reason, u.name, u.email, r.total_score, r.max_score, r.passed, r.duration_ms, r.sections ${from} ORDER BY r.created_at DESC LIMIT $2 OFFSET $3`, [s, limit, offset]), total: c.n, page, limit };
}));
adminRouter.get('/results/:id', h(async (req) => {
  const a = await loadAttempt(idParam(req), null);
  const [u] = await sql('SELECT name, email FROM users WHERE id=$1', [a.user_id]);
  return { user: u, ...(await resultPayload(a)) };
}));
adminRouter.get('/audit', h(async (req) => {
  const { page, limit, offset } = paging(req, 30);
  const [c] = await sql('SELECT count(*)::int AS n FROM audit_logs');
  return { items: await sql(`SELECT l.id, l.action, l.detail, l.ip, l.created_at, u.name, u.email FROM audit_logs l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.created_at DESC LIMIT $1 OFFSET $2`, [limit, offset]), total: c.n, page, limit };
}));
const settingsSchema = z.object({ registration_open: z.boolean(), backup_interval_hours: z.number().int().min(0).max(720) });
adminRouter.get('/settings', h(async () => ({ registration_open: await getSetting('registration_open', true), backup_interval_hours: await getSetting('backup_interval_hours', 24), database: dbKind })));
adminRouter.put('/settings', h(async (req) => {
  const b = parse(settingsSchema, req.body);
  for (const [k, v] of Object.entries(b)) await setSetting(k, v);
  await audit(req, 'pengaturan.ubah', b);
}));

// ---------- Google Drive & backup ----------
adminRouter.get('/drive', h(async (req) => ({
  status: await driveStatus(baseUrl(req)), lastBackup: await getSetting('backup.last_at', null),
  counts: (await sql(`SELECT count(*) FILTER (WHERE status='menunggu')::int AS menunggu, count(*) FILTER (WHERE status='tersinkron')::int AS tersinkron, count(*) FILTER (WHERE status='gagal')::int AS gagal FROM google_drive_files`))[0],
  files: await sql(`SELECT id, name, folder, kind, size, status, error, web_link, drive_file_id, synced_at, created_at FROM google_drive_files ORDER BY (status='gagal') DESC, created_at DESC LIMIT 100`),
})));
adminRouter.post('/drive/connect', h(async (req) => {
  const s = await driveStatus(baseUrl(req));
  if (!s.oauthReady) throw bad(`Lengkapi dulu di environment server: ${s.missing.join(', ')}.`);
  return { url: authUrl(signState(req.user!.id), baseUrl(req)) };
}));
adminRouter.post('/drive/apps-script', h(async (req) => {
  const b = parse(z.object({ url: z.string().trim().min(10).max(500), token: z.string().max(200).optional() }), req.body);
  const res = await connectAppsScript(b.url, b.token);
  await audit(req, 'drive.hubungkan', { mode: 'apps_script', folderId: res.folderId || config.google.rootFolderId, spreadsheetId: res.spreadsheetId || null });
  // Langsung antrekan gambar soal/jawaban dan sinkronkan seluruh tabel ke Google Spreadsheet.
  void queueMissingMedia().catch(() => {});
  const sheetRes = await syncAllToSpreadsheet().catch(() => null);
  return {
    ok: true,
    folderId: res.folderId || config.google.rootFolderId,
    folderName: res.folderName || null,
    spreadsheetId: sheetRes?.spreadsheetId || res.spreadsheetId || null,
    spreadsheetUrl: sheetRes?.spreadsheetUrl || res.spreadsheetUrl || null,
  };
}));
adminRouter.post('/drive/sync-sheets', h(async (req) => {
  const out = await syncAllToSpreadsheet();
  await audit(req, 'drive.sinkron_spreadsheet', { sheetsUpdated: out.sheetsUpdated, totalRows: out.totalRows });
  return out;
}));
adminRouter.get('/drive/script', h(async () => {
  const folderId = config.google.rootFolderId || '1SEvv78wTlWxXRBkOXR9Ed3Y9wD4nZcDW';
  const raw = fs.readFileSync(path.resolve(process.cwd(), 'google-apps-script/Code.gs'), 'utf8');
  return { folderId, code: raw.replace(/1SEvv78wTlWxXRBkOXR9Ed3Y9wD4nZcDW/g, folderId) };
}));
adminRouter.post('/drive/restore', h(async () => {
  const out = await restoreFromDrive();
  return out;
}));
adminRouter.post('/drive/disconnect', h(async (req) => { await disconnectDrive(); await audit(req, 'drive.putuskan'); }));
adminRouter.post('/drive/sync', h(async (req) => {
  if (!(await driveConnected())) throw new ApiError(409, 'Google Drive belum terhubung.', 'drive_off');
  await prepareFolders().catch((e) => { throw new ApiError(502, e.message, 'drive_error'); });
  await sql(`UPDATE google_drive_files SET status='menunggu', attempts=0, error=NULL WHERE status='gagal'`);
  const images = await queueMissingMedia();
  for (const t of [{ name: 'Template_Soal_Jlallah.xlsx', mime: XLSX, folder: 'Template/Template_Excel', make: async () => excelTemplate(await loadCategories()) }, { name: 'Template_Soal_Jlallah.docx', mime: DOCX, folder: 'Template/Template_Word', make: () => wordTemplate() }]) {
    const [x] = await sql(`SELECT 1 FROM google_drive_files WHERE kind='template' AND name=$1`, [t.name]);
    if (!x) await queueDrive({ name: t.name, mime: t.mime, folder: t.folder, kind: 'template', data: await t.make() });
  }
  void processQueue();
  scheduleSpreadsheetSync();
  await audit(req, 'drive.sinkron', { gambarBaru: images });
}));
adminRouter.post('/backup/drive', h(async (req) => { const name = await backupToDrive(); await audit(req, 'backup.drive', { name }); return { name }; }));
adminRouter.get('/backup/download', h(async (req, res) => {
  const b = await createBackup();
  await audit(req, 'backup.unduh', { name: b.name });
  sendFile(res, b.name, 'application/gzip', b.data);
}));
