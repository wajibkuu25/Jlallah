import crypto from 'node:crypto';
import { sql, type Row, type Sql } from '../db';
import { bad } from './http';

export const LABELS = ['A', 'B', 'C', 'D', 'E'];

export interface OptionDraft { label: string; body: string; mediaId: string | null; weight: number | null }
/** Bentuk soal yang sama dipakai oleh form manual dan hasil import. */
export interface QuestionDraft {
  code: string;
  category: string; // kode kategori
  subcategory: string; // nama subkategori
  type: 'teks' | 'gambar';
  body: string;
  options: OptionDraft[];
  answer: string; // label kunci; untuk kategori berbobot diisi otomatis dari bobot tertinggi
  explanation: string;
  questionMedia: string[];
  explanationMedia: string[];
  difficulty: 'mudah' | 'sedang' | 'sulit';
  status: 'draf' | 'terbit';
}
export interface CategoryInfo { id: string; code: string; name: string; scoring_type: 'benar_salah' | 'bobot'; subs: { id: string; name: string }[] }

export async function loadCategories(q: Sql = sql): Promise<CategoryInfo[]> {
  const cats = await q('SELECT id, code, name, scoring_type FROM categories ORDER BY sort_order, name');
  const subs = await q('SELECT id, category_id, name FROM subcategories ORDER BY sort_order, name');
  return cats.map((c) => ({ ...(c as any), subs: subs.filter((s) => s.category_id === c.id).map((s) => ({ id: s.id, name: s.name })) }));
}
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
export const findCategory = (cats: CategoryInfo[], v: string) =>
  cats.find((c) => norm(c.code) === norm(v)) || cats.find((c) => norm(c.name) === norm(v)) || cats.find((c) => norm(v).startsWith(norm(c.code) + ' '));

/** Mengembalikan daftar kesalahan dalam bahasa yang bisa langsung ditindaklanjuti. */
export function validateDraft(d: QuestionDraft, cats: CategoryInfo[]): string[] {
  const e: string[] = [];
  const cat = d.category ? findCategory(cats, d.category) : undefined;
  if (!d.category) e.push('Kategori belum diisi.');
  else if (!cat) e.push(`Kategori "${d.category}" tidak dikenal. Pakai: ${cats.map((c) => c.code).join(', ')}.`);
  if (cat && d.subcategory && !cat.subs.some((s) => norm(s.name) === norm(d.subcategory))) e.push(`Subkategori "${d.subcategory}" tidak ada di ${cat.code}.`);
  if (!d.body.trim() && !d.questionMedia.length) e.push('Pertanyaan kosong. Isi teks atau tambahkan gambar.');
  if (d.type === 'gambar' && !d.questionMedia.length) e.push('Jenis soal gambar, tetapi gambarnya belum ada.');
  if (d.body.length > 10000 || d.explanation.length > 20000) e.push('Teks soal atau pembahasan terlalu panjang.');
  const filled = d.options.filter((o) => o.body.trim() || o.mediaId);
  if (filled.length < 2) e.push('Pilihan jawaban minimal dua.');
  const gap = d.options.findIndex((o) => !o.body.trim() && !o.mediaId);
  if (gap >= 0 && d.options.slice(gap).some((o) => o.body.trim() || o.mediaId)) e.push(`Pilihan ${LABELS[gap]} kosong padahal pilihan sesudahnya terisi.`);
  const texts = filled.filter((o) => !o.mediaId).map((o) => norm(o.body));
  if (new Set(texts).size !== texts.length) e.push('Ada dua pilihan jawaban dengan isi yang sama.');
  if (cat?.scoring_type === 'bobot') {
    const w = filled.map((o) => o.weight);
    if (w.some((x) => x === null || !Number.isFinite(x))) e.push(`${cat.code} memakai bobot. Isi bobot untuk setiap pilihan.`);
    else if (w.length && Math.max(...(w as number[])) <= 0) e.push('Bobot tertinggi harus lebih dari 0.');
  } else if (cat) {
    if (!d.answer) e.push('Kunci jawaban belum diisi.');
    else if (!filled.some((o) => o.label === d.answer)) e.push(`Kunci jawaban "${d.answer}" tidak cocok dengan pilihan yang tersedia.`);
  }
  return e;
}

export async function contentHash(d: QuestionDraft, q: Sql = sql) {
  const ids = [...d.questionMedia, ...d.options.map((o) => o.mediaId).filter(Boolean)] as string[];
  const rows = ids.length ? await q(`SELECT encode(sha256(data), 'hex') AS h FROM question_media WHERE id = ANY($1::uuid[])`, [ids]) : [];
  const parts = [norm(d.body), ...d.options.map((o) => norm(o.body)).filter(Boolean).sort(), ...rows.map((r) => r.h).sort()];
  return crypto.createHash('sha256').update(parts.join('\u0001')).digest('hex');
}

export async function nextCode(q: Sql, catCode: string) {
  const [r] = await q(
    `SELECT COALESCE(MAX((substring(code from '([0-9]{1,9})$'))::int), 0) AS n FROM questions WHERE upper(code) ~ ('^' || $1 || '-[0-9]{1,9}$') AND deleted_at IS NULL`,
    [catCode.toUpperCase().replace(/[^A-Z0-9_-]/g, '')]);
  return `${catCode.toUpperCase()}-${String(Number(r.n) + 1).padStart(4, '0')}`;
}

export async function saveQuestion(q: Sql, d: QuestionDraft, cats: CategoryInfo[], userId: string | null, opts: { id?: string; importJobId?: string } = {}) {
  const errors = validateDraft(d, cats);
  if (errors.length) throw bad(errors[0], errors);
  const cat = findCategory(cats, d.category)!;
  const sub = cat.subs.find((s) => norm(s.name) === norm(d.subcategory));
  const code = d.code.trim() || (await nextCode(q, cat.code));
  const [dup] = await q('SELECT 1 FROM questions WHERE upper(code) = upper($1) AND deleted_at IS NULL AND id IS DISTINCT FROM $2::uuid', [code, opts.id ?? null]);
  if (dup) throw bad(`Kode soal ${code} sudah dipakai.`);
  const hash = await contentHash(d, q);
  const type = d.questionMedia.length ? 'gambar' : 'teks';
  let id = opts.id;
  if (id) {
    await q(`UPDATE questions SET code=$2, category_id=$3, subcategory_id=$4, type=$5, body=$6, difficulty=$7, status=$8, content_hash=$9, updated_at=now() WHERE id=$1`,
      [id, code, cat.id, sub?.id ?? null, type, d.body.trim(), d.difficulty, d.status, hash]);
  } else {
    const [r] = await q(
      `INSERT INTO questions (code, category_id, subcategory_id, type, body, difficulty, status, content_hash, import_job_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [code, cat.id, sub?.id ?? null, type, d.body.trim(), d.difficulty, d.status, hash, opts.importJobId ?? null, userId]);
    id = r.id as string;
  }
  // Media: pasangkan yang dipakai, lepaskan yang tidak lagi dipakai.
  const used: [string, string][] = [
    ...d.questionMedia.map((m) => [m, 'soal'] as [string, string]),
    ...d.explanationMedia.map((m) => [m, 'pembahasan'] as [string, string]),
    ...d.options.filter((o) => o.mediaId).map((o) => [o.mediaId!, 'opsi'] as [string, string]),
  ];
  await q('UPDATE question_media SET question_id = NULL WHERE question_id = $1 AND NOT (id = ANY($2::uuid[]))', [id, used.map((u) => u[0])]);
  for (const [m, purpose] of used) await q('UPDATE question_media SET question_id=$1, purpose=$2, updated_at=now() WHERE id=$3', [id, purpose, m]);
  // Pilihan diperbarui per label agar jawaban lama peserta tetap terhubung.
  const filled = d.options.filter((o) => o.body.trim() || o.mediaId);
  const top = Math.max(...filled.map((o) => o.weight ?? 0));
  for (const o of filled) {
    const weighted = cat.scoring_type === 'bobot';
    await q(
      `INSERT INTO question_options (question_id, label, body, media_id, is_correct, weight) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (question_id, label) DO UPDATE SET body=EXCLUDED.body, media_id=EXCLUDED.media_id, is_correct=EXCLUDED.is_correct, weight=EXCLUDED.weight, updated_at=now()`,
      [id, o.label, o.body.trim(), o.mediaId, weighted ? o.weight === top : o.label === d.answer, weighted ? o.weight : o.label === d.answer ? 1 : 0]);
  }
  await q('DELETE FROM question_options WHERE question_id=$1 AND NOT (label = ANY($2::text[]))', [id, filled.map((o) => o.label)]);
  await q(`INSERT INTO question_explanations (question_id, body) VALUES ($1,$2) ON CONFLICT (question_id) DO UPDATE SET body=EXCLUDED.body, updated_at=now()`, [id, d.explanation.trim()]);
  return { id, code };
}

/** Mengambil soal lengkap (termasuk kunci). Hanya untuk admin dan halaman pembahasan. */
export async function fullQuestions(ids: string[], q: Sql = sql): Promise<Map<string, Row>> {
  if (!ids.length) return new Map();
  const [qs, opts, media] = await Promise.all([
    q(`SELECT q.id, q.code, q.type, q.body, q.difficulty, q.status, q.category_id, q.subcategory_id, c.code AS category, c.name AS category_name, c.scoring_type,
         s.name AS subcategory, COALESCE(e.body, '') AS explanation, q.updated_at
       FROM questions q JOIN categories c ON c.id = q.category_id LEFT JOIN subcategories s ON s.id = q.subcategory_id
       LEFT JOIN question_explanations e ON e.question_id = q.id WHERE q.id = ANY($1::uuid[])`, [ids]),
    q('SELECT id, question_id, label, body, media_id, is_correct, weight FROM question_options WHERE question_id = ANY($1::uuid[]) ORDER BY label', [ids]),
    q(`SELECT id, question_id, purpose FROM question_media WHERE question_id = ANY($1::uuid[]) AND purpose <> 'opsi' ORDER BY created_at, id`, [ids]),
  ]);
  return new Map(qs.map((r) => [r.id, {
    ...r,
    options: opts.filter((o) => o.question_id === r.id).map((o) => ({ id: o.id, label: o.label, body: o.body, mediaId: o.media_id, isCorrect: o.is_correct, weight: o.weight })),
    questionMedia: media.filter((m) => m.question_id === r.id && m.purpose === 'soal').map((m) => m.id),
    explanationMedia: media.filter((m) => m.question_id === r.id && m.purpose === 'pembahasan').map((m) => m.id),
  }]));
}

// ---- Gambar ----
export function sniffImage(b: Buffer): string | null {
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
export async function saveMedia(data: Buffer, filename: string, maxBytes: number, q: Sql = sql, importJobId: string | null = null) {
  const mime = sniffImage(data);
  if (!mime) throw bad(`${filename || 'Berkas'} bukan gambar PNG, JPG, atau WEBP.`);
  if (data.length > maxBytes) throw bad(`${filename || 'Gambar'} lebih besar dari ${Math.round(maxBytes / 1048576)} MB.`);
  const [r] = await q('INSERT INTO question_media (filename, mime, size, data, import_job_id) VALUES ($1,$2,$3,$4,$5) RETURNING id', [filename.slice(0, 200), mime, data.length, data, importJobId]);
  return r.id as string;
}
