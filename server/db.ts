import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { config } from './config';
import { migrations } from './migrations';

export type Row = Record<string, any>;
export interface Sql {
  <T = Row>(text: string, params?: any[]): Promise<T[]>;
}

/** 'postgres' = DATABASE_URL (Supabase, dll). 'lokal' = PostgreSQL tertanam (PGlite). */
export let dbKind: 'postgres' | 'lokal' = 'lokal';

let q: Sql;
let runTx: <T>(fn: (sql: Sql) => Promise<T>) => Promise<T>;
let execRaw: (text: string) => Promise<void>;
let closeFn: () => Promise<void> = async () => {};

export const sql: Sql = (text, params) => q(text, params);
export const tx = <T>(fn: (sql: Sql) => Promise<T>) => runTx(fn);
export const closeDb = () => closeFn();

async function openPostgres(url: string) {
  const u = new URL(url);
  const local = ['localhost', '127.0.0.1', 'db', 'postgres'].includes(u.hostname);
  const noSsl = local || u.searchParams.get('sslmode') === 'disable';
  u.searchParams.delete('sslmode');
  const pool = new pg.Pool({
    connectionString: u.toString(),
    max: 10,
    connectionTimeoutMillis: 10_000,
    ssl: noSsl ? undefined : config.databaseCa ? { ca: config.databaseCa } : { rejectUnauthorized: false },
  });
  pool.on('error', (e) => console.error('[db] koneksi menganggur terputus:', e.message));
  await pool.query('SELECT 1');
  dbKind = 'postgres';
  q = async (t, p) => (await pool.query(t, p)).rows as any;
  execRaw = async (t) => void (await pool.query(t));
  runTx = async (fn) => {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const out = await fn(async (t, p) => (await c.query(t, p)).rows as any);
      await c.query('COMMIT');
      return out;
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  };
  closeFn = () => pool.end();
}

async function openLocal() {
  const mem = config.localDbDir === 'memory';
  const dir = mem ? undefined : path.resolve(config.localDbDir);
  if (dir) {
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    // Hapus postmaster.pid sisa proses sebelumnya yang terhenti paksa agar PGlite tidak macet saat start ulang.
    fs.rmSync(path.join(dir, 'postmaster.pid'), { force: true });
  }
  let db: PGlite;
  try {
    db = await PGlite.create(dir);
  } catch (e: any) {
    if (!dir) throw e;
    console.warn('[db] Database lokal rusak setelah henti paksa, membuat ulang:', e?.message || e);
    fs.rmSync(dir, { recursive: true, force: true });
    db = await PGlite.create(dir);
  }
  dbKind = 'lokal';
  q = async (t, p) => (await db.query(t, p)).rows as any;
  execRaw = async (t) => void (await db.exec(t));
  runTx = (fn) => db.transaction((t) => fn(async (s, p) => (await t.query(s, p)).rows as any)) as any;
  closeFn = () => db.close();
}

export async function initDb() {
  if (config.databaseUrl) await openPostgres(config.databaseUrl);
  else {
    if (config.databaseUrlIgnored) {
      console.warn('[db] DATABASE_URL bukan alamat PostgreSQL (postgres://). Menggunakan database lokal sementara; sinkronisasi Google Spreadsheet tetap diatur melalui Apps Script.');
    }
    await openLocal();
  }
  await execRaw(`CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  await execRaw(`ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY`);
  const done = new Set((await sql<{ id: string }>('SELECT id FROM schema_migrations')).map((r) => r.id));
  for (const m of migrations) {
    if (done.has(m.id)) continue;
    await execRaw(`BEGIN;\n${m.sql}\nINSERT INTO schema_migrations (id) VALUES ('${m.id}');\nCOMMIT;`);
    console.log(`[db] migrasi ${m.id} selesai`);
  }
}

// ---- system_settings ----
export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const [r] = await sql('SELECT value FROM system_settings WHERE key = $1', [key]);
  return r ? (r.value as T) : fallback;
}
export async function setSetting(key: string, value: unknown, secret = false) {
  await sql(
    `INSERT INTO system_settings (key, value, is_secret) VALUES ($1, $2::jsonb, $3)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, is_secret = EXCLUDED.is_secret, updated_at = now()`,
    [key, JSON.stringify(value), secret],
  );
}
export async function delSetting(key: string) {
  await sql('DELETE FROM system_settings WHERE key = $1', [key]);
}
