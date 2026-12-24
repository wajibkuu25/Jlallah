import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config';
import { getSetting, sql } from '../db';
import { ApiError, audit, bad, h, parse } from '../lib/http';
import { checkPassword, createUser, hasAdmin, hashPassword, issueTokens, requireAuth, sha256 } from '../lib/auth';
import { scheduleSpreadsheetSync } from '../lib/drive';

export const authRouter = Router();
const msg = (m: string) => ({ error: { code: 'rate_limited', message: m } });
const loginLimit = rateLimit({
  windowMs: 15 * 60_000, limit: 10, skipSuccessfulRequests: true, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: (r) => `${r.ip}|${String(r.body?.email || '').toLowerCase()}`,
  message: msg('Terlalu banyak percobaan masuk. Coba lagi 15 menit lagi.'), validate: false,
});
const signupLimit = rateLimit({ windowMs: 60 * 60_000, limit: 200, legacyHeaders: false, message: msg('Terlalu banyak pendaftaran dari jaringan ini. Coba lagi nanti.'), validate: false });

export const passwordRule = z.string({ error: 'Kata sandi wajib diisi.' }).min(8, 'Kata sandi minimal 8 karakter.').max(72, 'Kata sandi maksimal 72 karakter.')
  .regex(/[A-Za-z]/, 'Kata sandi harus memuat huruf.').regex(/\d/, 'Kata sandi harus memuat angka.');
export const emailRule = z.string({ error: 'Email wajib diisi.' }).trim().toLowerCase().max(200).pipe(z.email('Format email tidak benar.'));
export const nameRule = z.string({ error: 'Nama wajib diisi.' }).trim().min(2, 'Nama minimal 2 huruf.').max(100, 'Nama maksimal 100 huruf.');

const profile = async (id: string) =>
  (await sql(`SELECT u.id, u.name, u.email, r.code AS role, u.created_at FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`, [id]))[0];

authRouter.get('/status', h(async () => ({
  needsSetup: !(await hasAdmin()),
  setupKeyRequired: config.production,
  registrationOpen: await getSetting('registration_open', true),
  demoMode: config.demoMode,
  ...(config.demoMode ? {
    demoAccounts: config.demoAccounts.map(({ label, badge, desc, role, email, password }) => ({ label, badge, desc, role, email, password })),
  } : {}),
})));

/** Membuat Super Admin pertama. Hanya berfungsi selama belum ada satu pun Super Admin. */
authRouter.post('/setup', signupLimit, h(async (req) => {
  const b = parse(z.object({ name: nameRule, email: emailRule, password: passwordRule, setupKey: z.string().optional() }), req.body);
  if (await hasAdmin()) throw new ApiError(403, 'Super Admin sudah ada. Silakan masuk.', 'setup_done');
  if (config.production) {
    if (!config.setupKey) throw new ApiError(403, 'Isi SETUP_KEY atau SUPER_ADMIN_EMAIL dan SUPER_ADMIN_PASSWORD di environment server.', 'setup_locked');
    if (sha256(b.setupKey || '') !== sha256(config.setupKey)) throw new ApiError(403, 'Kunci setup salah.', 'setup_key');
  }
  const u = await createUser(b.name, b.email, b.password, 'super_admin');
  await audit(req, 'setup.super_admin', { email: b.email }, undefined, u.id);
  scheduleSpreadsheetSync();
  return { user: await profile(u.id), ...(await issueTokens(u.id, u.token_version)) };
}));

authRouter.post('/register', signupLimit, h(async (req) => {
  if (!(await getSetting('registration_open', true))) throw new ApiError(403, 'Pendaftaran sedang ditutup oleh admin.', 'registration_closed');
  const b = parse(z.object({ name: nameRule, email: emailRule, password: passwordRule }), req.body);
  const u = await createUser(b.name, b.email, b.password, 'user');
  await audit(req, 'auth.register', { email: b.email }, undefined, u.id);
  scheduleSpreadsheetSync();
  return { user: await profile(u.id), ...(await issueTokens(u.id, u.token_version)) };
}));

const DUMMY = '$2b$11$CwTycUXWue0Thq9StjUM0uJ8E2m8q1l2vZz0eYV1Zy5nq5yHq9v6e';
authRouter.post('/login', loginLimit, h(async (req) => {
  const b = parse(z.object({ email: emailRule, password: z.string().min(1, 'Kata sandi wajib diisi.').max(200) }), req.body);
  const [u] = await sql('SELECT id, password_hash, is_active, token_version FROM users WHERE email = $1', [b.email]);
  const ok = await checkPassword(b.password, u?.password_hash || DUMMY);
  if (!u || !ok) throw new ApiError(401, 'Email atau kata sandi salah.', 'invalid_credentials');
  if (!u.is_active) throw new ApiError(403, 'Akun ini dinonaktifkan. Hubungi admin.', 'inactive');
  await sql('UPDATE users SET last_login_at = now() WHERE id = $1', [u.id]);
  await audit(req, 'auth.login', {}, undefined, u.id);
  return { user: await profile(u.id), ...(await issueTokens(u.id, u.token_version)) };
}));

authRouter.post('/refresh', h(async (req) => {
  const b = parse(z.object({ refreshToken: z.string().min(20) }), req.body);
  const [t] = await sql(
    `SELECT t.id, t.user_id, u.token_version, u.is_active FROM refresh_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = $1 AND t.expires_at > now()`, [sha256(b.refreshToken)]);
  if (!t || !t.is_active) throw new ApiError(401, 'Sesi berakhir. Silakan masuk kembali.', 'refresh_invalid');
  // Token lama masih berlaku 60 detik agar dua tab yang menyegarkan bersamaan tidak saling mengeluarkan.
  await sql(`UPDATE refresh_tokens SET expires_at = LEAST(expires_at, now() + interval '60 seconds') WHERE id = $1`, [t.id]);
  return issueTokens(t.user_id, t.token_version);
}));

authRouter.post('/logout', h(async (req) => {
  const rt = req.body?.refreshToken;
  if (typeof rt === 'string') await sql('DELETE FROM refresh_tokens WHERE token_hash = $1', [sha256(rt)]);
}));

authRouter.get('/me', requireAuth, h(async (req) => ({ user: await profile(req.user!.id) })));

authRouter.patch('/me', requireAuth, h(async (req) => {
  const b = parse(z.object({ name: nameRule, email: emailRule, currentPassword: z.string().optional() }), req.body);
  if (b.email !== req.user!.email) {
    const [u] = await sql('SELECT password_hash FROM users WHERE id = $1', [req.user!.id]);
    if (!(await checkPassword(b.currentPassword || '', u.password_hash))) throw bad('Isi kata sandi saat ini untuk mengganti email.');
    const [dup] = await sql('SELECT 1 FROM users WHERE email = $1 AND id <> $2', [b.email, req.user!.id]);
    if (dup) throw new ApiError(409, 'Email ini sudah dipakai akun lain.', 'email_taken');
  }
  await sql('UPDATE users SET name = $1, email = $2, updated_at = now() WHERE id = $3', [b.name, b.email, req.user!.id]);
  return { user: await profile(req.user!.id) };
}));

authRouter.post('/change-password', requireAuth, h(async (req) => {
  const b = parse(z.object({ currentPassword: z.string().min(1, 'Isi kata sandi saat ini.'), newPassword: passwordRule }), req.body);
  const [u] = await sql('SELECT password_hash FROM users WHERE id = $1', [req.user!.id]);
  if (!(await checkPassword(b.currentPassword, u.password_hash))) throw bad('Kata sandi saat ini salah.');
  const [n] = await sql('UPDATE users SET password_hash = $1, token_version = token_version + 1, updated_at = now() WHERE id = $2 RETURNING token_version',
    [await hashPassword(b.newPassword), req.user!.id]);
  await sql('DELETE FROM refresh_tokens WHERE user_id = $1', [req.user!.id]);
  await audit(req, 'auth.change_password');
  return issueTokens(req.user!.id, n.token_version);
}));
