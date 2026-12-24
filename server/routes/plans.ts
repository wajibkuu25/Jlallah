import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { config } from '../config';
import { setSetting, sql, tx } from '../db';
import { ApiError, audit, bad, h, idParam, notFound, paging, parse } from '../lib/http';
import { requireAdmin, requireAuth } from '../lib/auth';
import { getAccess, LEARNING_KEY, learningSettings } from '../lib/access';
import { grantPremium, stopPremium } from '../lib/plans';
import { sniffImage } from '../lib/questions';
import { scheduleSpreadsheetSync } from '../lib/drive';

const REQ = 'r.id, r.package_name, r.days, r.price, r.sender_name, r.status, r.note, r.created_at, r.reviewed_at, (r.proof IS NOT NULL) AS has_proof';

// ---------- Peserta ----------
export const subscriptionRouter = Router();
subscriptionRouter.use(requireAuth);
const premiumOpen = async () => (await sql(`SELECT is_active FROM plans WHERE code='premium'`))[0].is_active as boolean;

subscriptionRouter.get('/', h(async (req) => {
  const s = await learningSettings();
  const [free, premium] = await Promise.all(['free', 'premium'].map(async (c) => (await sql('SELECT name, session_questions, wrong_limit, wrong_period, study_minutes, study_period, feature_practice, feature_exam, feature_review FROM plans WHERE code=$1', [c]))[0]));
  return {
    open: (await premiumOpen()) && s.packages.length > 0, packages: s.packages, paymentInfo: s.payment_info, plans: { free, premium },
    requests: await sql(`SELECT ${REQ} FROM subscription_requests r WHERE r.user_id=$1 ORDER BY r.created_at DESC LIMIT 20`, [req.user!.id]),
  };
}));

const upProof = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxImageBytes, files: 1 } });
subscriptionRouter.post('/requests', upProof.single('proof'), h(async (req) => {
  const b = parse(z.object({ packageId: z.string().max(60), senderName: z.string().trim().min(2, 'Isi nama pengirim transfer.').max(100) }), req.body);
  if (!(await premiumOpen())) throw new ApiError(403, 'Paket PREMIUM sedang ditutup.', 'premium_off');
  // Harga dan masa aktif diambil dari database, bukan dari browser.
  const p = (await learningSettings()).packages.find((x) => x.id === b.packageId);
  if (!p) throw bad('Paket ini tidak tersedia lagi. Muat ulang halaman.');
  if (!req.file) throw bad('Unggah bukti transfer.');
  const mime = sniffImage(req.file.buffer);
  if (!mime) throw bad('Bukti transfer harus berupa gambar PNG, JPG, atau WEBP.');
  const [r] = await sql(
    `INSERT INTO subscription_requests (user_id, package_name, days, price, sender_name, proof, proof_mime) VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (user_id) WHERE status='menunggu' DO NOTHING RETURNING id`, [req.user!.id, p.name, p.days, p.price, b.senderName, req.file.buffer, mime]);
  if (!r) throw new ApiError(409, 'Permintaan sebelumnya masih menunggu persetujuan admin.', 'pending');
  await audit(req, 'langganan.minta', { name: p.name });
  return r;
}));
subscriptionRouter.post('/requests/:id/cancel', h(async (req) => {
  const [r] = await sql(`UPDATE subscription_requests SET status='dibatalkan', proof=NULL, updated_at=now() WHERE id=$1 AND user_id=$2 AND status='menunggu' RETURNING id`, [idParam(req), req.user!.id]);
  if (!r) throw notFound('Permintaan tidak ditemukan atau sudah diproses.');
}));

// ---------- Super Admin ----------
export const adminPlanRouter = Router();
adminPlanRouter.use(requireAuth, requireAdmin);

const planSchema = z.object({
  is_active: z.boolean(),
  session_questions: z.number({ error: 'Isi jumlah soal per sesi.' }).int().min(1, 'Jumlah soal per sesi minimal 1.').max(100, 'Jumlah soal per sesi maksimal 100.'),
  wrong_limit: z.number({ error: 'Isi batas kesalahan.' }).int().min(0, 'Batas kesalahan tidak boleh minus.').max(100000), wrong_period: z.enum(['sesi', 'hari', 'akun']),
  study_minutes: z.number({ error: 'Isi durasi belajar.' }).int().min(0, 'Durasi belajar tidak boleh minus.').max(525600, 'Durasi belajar terlalu besar.'), study_period: z.enum(['sesi', 'hari', 'akun']),
  feature_practice: z.boolean(), feature_exam: z.boolean(), feature_review: z.boolean(),
});
const configSchema = z.object({
  free: planSchema, premium: planSchema, restriction_enabled: z.boolean(),
  warn_minutes: z.number({ error: 'Isi menit peringatan.' }).int().min(0).max(120, 'Peringatan maksimal 120 menit sebelum habis.'),
  payment_info: z.string().trim().max(1000),
  packages: z.array(z.object({ id: z.string().max(60).optional(), name: z.string().trim().min(2, 'Nama paket minimal 2 huruf.').max(60), days: z.number({ error: 'Isi masa aktif paket.' }).int().min(1, 'Masa aktif minimal 1 hari.').max(3660), price: z.number({ error: 'Isi harga paket.' }).int().min(0, 'Harga tidak boleh minus.').max(100_000_000) })).max(10),
});
const FIELDS = Object.keys(planSchema.shape) as (keyof z.infer<typeof planSchema>)[];
async function readConfig() {
  const rows = await sql(`SELECT code, ${FIELDS.join(', ')} FROM plans`);
  const pick = (c: string) => { const { code: _, ...r } = rows.find((x) => x.code === c)!; return r; };
  return { free: pick('free'), premium: pick('premium'), ...(await learningSettings()) } as z.infer<typeof configSchema>;
}
adminPlanRouter.get('/learning-config', h(readConfig));
adminPlanRouter.put('/learning-config', h(async (req) => {
  const b = parse(configSchema, req.body);
  if (b.packages.length && !b.payment_info) throw bad('Isi tujuan pembayaran sebelum membuka paket PREMIUM.');
  const packages = b.packages.map((p) => ({ ...p, id: p.id || crypto.randomUUID() }));
  const old = await readConfig();
  const changes: Record<string, unknown> = {};
  const note = (k: string, a: unknown, z: unknown) => { if (JSON.stringify(a) !== JSON.stringify(z)) changes[k] = { dari: a, menjadi: z }; };
  for (const c of ['free', 'premium'] as const) for (const f of FIELDS) note(`${c}.${f}`, old[c][f], b[c][f]);
  for (const k of ['restriction_enabled', 'warn_minutes', 'payment_info'] as const) note(k, old[k], b[k]);
  const plain = (l: { name: string; days: number; price: number }[]) => l.map((p) => `${p.name}: ${p.days} hari, Rp${p.price}`);
  note('packages', plain(old.packages), plain(packages));
  await tx(async (q) => {
    for (const c of ['free', 'premium'] as const)
      await q(`UPDATE plans SET ${FIELDS.map((f, i) => `${f}=$${i + 2}`).join(', ')}, updated_at=now() WHERE code=$1`, [c, ...FIELDS.map((f) => b[c][f])]);
    await q(`INSERT INTO system_settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`,
      [LEARNING_KEY, JSON.stringify({ restriction_enabled: b.restriction_enabled, warn_minutes: b.warn_minutes, payment_info: b.payment_info, packages })]);
    if (Object.keys(changes).length) await audit(req, 'konfigurasi.belajar', { perubahan: changes }, q);
  });
  return readConfig();
}));

adminPlanRouter.get('/subscription-requests', h(async (req) => {
  const { page, limit, offset } = paging(req);
  const pending = req.query.status === 'menunggu';
  const w = pending ? `WHERE r.status='menunggu'` : '';
  const [c] = await sql(`SELECT count(*)::int AS n, count(*) FILTER (WHERE r.status='menunggu')::int AS pending FROM subscription_requests r`);
  return { items: await sql(`SELECT ${REQ}, u.name, u.email FROM subscription_requests r JOIN users u ON u.id=r.user_id ${w} ORDER BY (r.status='menunggu') DESC, r.created_at DESC LIMIT $1 OFFSET $2`, [limit, offset]), total: pending ? c.pending : c.n, pending: c.pending, page, limit };
}));
adminPlanRouter.get('/subscription-requests/:id/proof', h(async (req, res) => {
  const [r] = await sql('SELECT proof, proof_mime FROM subscription_requests WHERE id=$1', [idParam(req)]);
  if (!r?.proof) throw notFound('Bukti transfer tidak ada.');
  res.setHeader('Content-Type', r.proof_mime);
  res.setHeader('Cache-Control', 'no-store');
  res.end(Buffer.from(r.proof));
}));
adminPlanRouter.post('/subscription-requests/:id/:action', h(async (req) => {
  const act = req.params.action;
  if (act !== 'approve' && act !== 'reject') throw notFound();
  const b = parse(z.object({ note: z.string().trim().max(500).default('') }), req.body ?? {});
  if (act === 'reject' && !b.note) throw bad('Tulis alasan penolakan agar peserta tahu apa yang harus diperbaiki.');
  return tx(async (q) => {
    const [r] = await q('SELECT r.*, u.email FROM subscription_requests r JOIN users u ON u.id=r.user_id WHERE r.id=$1 FOR UPDATE OF r', [idParam(req)]);
    if (!r) throw notFound('Permintaan tidak ditemukan.');
    if (r.status !== 'menunggu') throw new ApiError(409, 'Permintaan ini sudah diproses.', 'done');
    await q('UPDATE subscription_requests SET status=$2, note=$3, reviewed_by=$4, reviewed_at=now(), updated_at=now() WHERE id=$1', [r.id, act === 'approve' ? 'disetujui' : 'ditolak', b.note, req.user!.id]);
    const until = act === 'approve' ? await grantPremium(q, r.user_id, r.days, req.user!.id, r.id) : null;
    await audit(req, act === 'approve' ? 'langganan.setujui' : 'langganan.tolak', { email: r.email, name: r.package_name }, q);
    scheduleSpreadsheetSync();
    return { until };
  });
}));

const target = async (id: string) => { const [u] = await sql(`SELECT u.id, u.email, r.code AS role FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=$1`, [id]); if (!u) throw notFound('Pengguna tidak ditemukan.'); return u; };
adminPlanRouter.get('/users/:id/access', h(async (req) => {
  const u = await target(idParam(req));
  return {
    access: await getAccess(u.id),
    history: await sql(`SELECT a.id, a.title, a.mode, a.status, a.plan_code, a.started_at, a.finished_at, a.finish_reason, a.study_ms, r.correct_count, r.wrong_count, r.answered_count, r.total_questions
      FROM exam_attempts a LEFT JOIN exam_results r ON r.attempt_id=a.id WHERE a.user_id=$1 ORDER BY a.started_at DESC LIMIT 30`, [u.id]),
  };
}));
adminPlanRouter.post('/users/:id/premium', h(async (req) => {
  const b = parse(z.object({ days: z.number({ error: 'Isi jumlah hari.' }).int().min(1, 'Minimal 1 hari.').max(3660, 'Maksimal 3660 hari.') }), req.body);
  const u = await target(idParam(req));
  if (u.role === 'super_admin') throw bad('Super Admin sudah punya akses penuh.');
  const out = await tx(async (q) => { const until = await grantPremium(q, u.id, b.days, req.user!.id); await audit(req, 'pengguna.premium', { email: u.email, hari: b.days }, q); return { until }; });
  scheduleSpreadsheetSync();
  return out;
}));
adminPlanRouter.post('/users/:id/free', h(async (req) => {
  const u = await target(idParam(req));
  await tx(async (q) => { if (!(await stopPremium(q, u.id))) throw bad('Pengguna ini sudah memakai paket FREE.'); await audit(req, 'pengguna.free', { email: u.email }, q); });
  scheduleSpreadsheetSync();
}));
adminPlanRouter.post('/users/:id/reset-limits', h(async (req) => {
  const u = await target(idParam(req));
  await sql('UPDATE users SET limits_reset_at=now(), updated_at=now() WHERE id=$1', [u.id]);
  await audit(req, 'pengguna.reset_batas', { email: u.email });
}));
