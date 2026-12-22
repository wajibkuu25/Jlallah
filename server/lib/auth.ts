import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { config } from '../config';
import { delSetting, getSetting, setSetting, sql } from '../db';
import { ApiError } from './http';

export type Role = 'super_admin' | 'user';
export interface AuthUser { id: string; name: string; email: string; role: Role }
declare global {
  namespace Express { interface Request { user?: AuthUser } }
}

let secret = '';
export async function initAuth() {
  secret = config.jwtSecret;
  if (secret && secret.length < 32) throw new Error('JWT_SECRET minimal 32 karakter.');
  if (!secret) {
    // Tanpa JWT_SECRET, buat rahasia acak sekali dan simpan agar sesi bertahan setelah restart.
    secret = await getSetting('auth.jwt_secret', '');
    if (!secret) {
      secret = crypto.randomBytes(48).toString('hex');
      await setSetting('auth.jwt_secret', secret, true);
    }
  } else await delSetting('auth.jwt_secret');
}

export const hashPassword = (p: string) => bcrypt.hash(p, 11);
export const checkPassword = (p: string, hash: string) => bcrypt.compare(p, hash);
export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export async function issueTokens(userId: string, tokenVersion: number) {
  const accessToken = jwt.sign({ sub: userId, v: tokenVersion }, secret, { expiresIn: `${config.accessTokenMinutes}m`, algorithm: 'HS256' });
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  await sql(`INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`, [
    userId, sha256(refreshToken), config.refreshTokenDays,
  ]);
  return { accessToken, refreshToken, expiresIn: config.accessTokenMinutes * 60 };
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    if (!token) throw new ApiError(401, 'Silakan masuk terlebih dahulu.', 'unauthorized');
    let p: { sub: string; v: number };
    try {
      p = jwt.verify(token, secret, { algorithms: ['HS256'] }) as any;
    } catch {
      throw new ApiError(401, 'Sesi berakhir. Silakan masuk kembali.', 'token_expired');
    }
    // Dibaca dari database tiap permintaan supaya akun nonaktif/ganti sandi langsung berlaku.
    const [u] = await sql(
      `SELECT u.id, u.name, u.email, u.is_active, u.token_version, r.code AS role
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`, [p.sub]);
    if (!u || !u.is_active || u.token_version !== p.v) throw new ApiError(401, 'Sesi berakhir. Silakan masuk kembali.', 'token_revoked');
    req.user = { id: u.id, name: u.name, email: u.email, role: u.role };
    next();
  } catch (e) {
    next(e);
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.role !== 'super_admin') return next(new ApiError(403, 'Halaman ini khusus Super Admin.', 'forbidden'));
  next();
}

export async function createUser(name: string, email: string, password: string, role: Role) {
  const hash = await hashPassword(password);
  const [u] = await sql(
    `INSERT INTO users (role_id, name, email, password_hash)
     SELECT id, $2, $3, $4 FROM roles WHERE code = $1
     ON CONFLICT (email) DO NOTHING RETURNING id, token_version`, [role, name, email, hash]);
  if (!u) throw new ApiError(409, 'Email ini sudah terdaftar. Silakan masuk.', 'email_taken');
  return u as { id: string; token_version: number };
}
export async function hasAdmin() {
  const [r] = await sql(`SELECT 1 AS x FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'super_admin' LIMIT 1`);
  return !!r;
}

// Enkripsi AES-256-GCM untuk token Google Drive.
const encKey = () => {
  if (!config.jwtSecret) throw new ApiError(400, 'Isi JWT_SECRET di environment dulu. Kunci ini dipakai mengenkripsi token Google Drive.');
  return crypto.createHash('sha256').update('drive:' + config.jwtSecret).digest();
};
export function encrypt(text: string) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', encKey(), iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
export function decrypt(b64: string) {
  const b = Buffer.from(b64, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', encKey(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
export const signState = (userId: string) => jwt.sign({ sub: userId, k: 'drive' }, secret, { expiresIn: '10m' });
export function readState(s: string): string {
  try {
    const p = jwt.verify(s, secret) as any;
    if (p.k === 'drive') return p.sub;
  } catch { /* jatuh ke bawah */ }
  throw new ApiError(400, 'Permintaan koneksi Drive kedaluwarsa. Ulangi dari menu Google Drive.');
}
