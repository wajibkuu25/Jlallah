import path from 'node:path';
import compression from 'compression';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { config } from './config';
import { dbKind, sql } from './db';
import { ApiError, audit, h, idParam, notFound, str } from './lib/http';
import { initAuth, readState, sha256 } from './lib/auth';
import { sweepExpired } from './lib/engine';
import { connectWithCode, fetchDriveFile, processQueue, scheduledBackup } from './lib/drive';
import { authRouter } from './routes/auth';
import { adminRouter } from './routes/admin';
import { learnRouter } from './routes/learn';
import { adminPlanRouter, subscriptionRouter } from './routes/plans';
import { openapi } from './openapi';

export async function createApp() {
  await initAuth();
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: config.production ? {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'blob:'], fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"], objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"],
        // Kosong = boleh tampil di dalam bingkai preview AI Studio. Isi FRAME_ANCESTORS untuk membatasi.
        ...(config.frameAncestors ? { frameAncestors: config.frameAncestors.split(/\s+/) } : {}),
      },
    } : false,
    xFrameOptions: false, crossOriginOpenerPolicy: false, crossOriginEmbedderPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' },
  }));
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));

  const api = express.Router();
  // API memakai header Authorization (tanpa cookie), jadi permintaan lintas situs tidak membawa sesi pengguna (aman dari CSRF).
  api.use((req, res, next) => {
    const o = req.headers.origin;
    if (o && config.corsOrigins.includes(o)) {
      res.setHeader('Access-Control-Allow-Origin', o);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  api.use(rateLimit({ windowMs: 60_000, limit: 1500, standardHeaders: 'draft-7', legacyHeaders: false, validate: false, message: { error: { code: 'rate_limited', message: 'Terlalu banyak permintaan. Tunggu sebentar.' } } }));

  api.get('/health', h(async () => { await sql('SELECT 1'); return { ok: true, database: dbKind }; }));
  api.get('/media/:id', h(async (req, res) => {
    const id = idParam(req);
    const [m] = await sql('SELECT mime, data FROM question_media WHERE id=$1', [id]);
    if (!m) throw notFound('Gambar tidak ditemukan.');
    let buf = m.data ? Buffer.from(m.data) : Buffer.alloc(0);
    let mime = m.mime;
    if (!buf.length) {
      const [g] = await sql(`SELECT drive_file_id FROM google_drive_files WHERE media_id=$1 AND drive_file_id IS NOT NULL LIMIT 1`, [id]);
      if (g?.drive_file_id) {
        const fetched = await fetchDriveFile(g.drive_file_id).catch(() => null);
        if (fetched) {
          buf = fetched.data;
          mime = fetched.mime || mime;
          await sql('UPDATE question_media SET data=$2, size=$3, updated_at=now() WHERE id=$1', [id, buf, buf.length]).catch(() => {});
        }
      }
    }
    if (!buf.length) throw notFound('Gambar tidak ditemukan.');
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.end(buf);
  }));
  api.get('/drive/callback', h(async (req, res) => {
    const page = (ok: boolean, m: string) => res.status(ok ? 200 : 400).type('html').send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Google Drive</title><body style="font-family:system-ui;max-width:32rem;margin:15vh auto;padding:0 1.5rem;color:#12284c"><h1 style="font-size:1.4rem">${ok ? 'Google Drive terhubung' : 'Google Drive belum terhubung'}</h1><p>${m.replace(/[<>&"]/g, '')}</p>`);
    try {
      const uid = readState(str(req.query.state));
      const [u] = await sql(`SELECT 1 FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=$1 AND r.code='super_admin' AND u.is_active`, [uid]);
      if (!u) throw new Error('Akun ini bukan Super Admin.');
      if (req.query.error) throw new Error('Izin dibatalkan di halaman Google.');
      await connectWithCode(str(req.query.code), config.appUrl || `${req.protocol}://${req.get('host')}`);
      await audit(null, 'drive.hubungkan', {}, undefined, uid);
      page(true, 'Tutup halaman ini, lalu kembali ke menu Google Drive di Jlallah dan tekan Sinkronkan.');
    } catch (e: any) { page(false, e.message); }
  }));
  /** Untuk Cloud Scheduler: server Cloud Run bisa tidur, jadi jadwal luar lebih bisa diandalkan. */
  api.post('/cron/run', h(async (req) => {
    if (!config.cronSecret || sha256(str(req.headers['x-cron-secret'])) !== sha256(config.cronSecret)) throw new ApiError(403, 'Kunci cron salah.', 'forbidden');
    return { closed: await sweepExpired(), backup: await scheduledBackup(), queue: await processQueue().then(() => true) };
  }));
  api.get('/openapi.json', (_q, r) => void r.json(openapi));
  api.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: 'Jlallah API' }));
  api.use('/auth', authRouter);
  api.use('/admin', adminPlanRouter);
  api.use('/admin', adminRouter);
  api.use('/subscription', subscriptionRouter);
  api.use(learnRouter);
  api.use((_q, _r, next) => next(notFound('Alamat API tidak ditemukan.')));
  app.use('/api/v1', api);
  app.use('/api', (_q, _r, next) => next(notFound('Alamat API tidak ditemukan.')));
  return app;
}

export function errorHandler(e: any, req: Request, res: Response, _next: NextFunction) {
  if (res.headersSent) return void res.end();
  let status = 500, code = 'server_error', message = 'Terjadi gangguan di server. Coba lagi.', details: unknown;
  if (e instanceof ApiError) ({ status, code, message, details } = { status: e.status, code: e.code, message: e.message, details: e.details });
  else if (e?.name === 'MulterError') { status = 413; code = 'upload'; message = e.code === 'LIMIT_FILE_SIZE' ? 'Berkas terlalu besar. Gambar maksimal 5 MB, dokumen maksimal 20 MB.' : 'Unggahan tidak bisa diproses.'; }
  else if (e?.type === 'entity.parse.failed' || e?.type === 'entity.too.large') { status = 400; code = 'bad_request'; message = 'Data yang dikirim tidak bisa dibaca.'; }
  else if (e?.code === '23505') { status = 409; code = 'duplicate'; message = 'Data yang sama sudah ada.'; }
  else console.error(`[error] ${req.method} ${req.path}`, e);
  res.status(status).json({ error: { code, message, details } });
}

export function startJobs() {
  const run = (f: () => Promise<unknown>) => () => void f().catch((e) => console.error('[jadwal]', e.message));
  const cleanup = async () => {
    await sql('DELETE FROM refresh_tokens WHERE expires_at < now()');
    // Gambar yang diunggah tetapi tidak jadi dipakai; gambar milik import yang masih preview tidak disentuh.
    await sql(`DELETE FROM question_media m WHERE m.question_id IS NULL AND m.updated_at < now() - interval '2 days' AND NOT EXISTS (SELECT 1 FROM import_jobs j WHERE j.status='preview' AND j.rows::text LIKE '%' || m.id::text || '%')`);
  };
  const timers = [setInterval(run(sweepExpired), 30_000), setInterval(run(processQueue), 5 * 60_000), setInterval(run(scheduledBackup), 30 * 60_000), setInterval(run(cleanup), 6 * 3600_000)];
  timers.forEach((t) => t.unref());
}
export const distDir = path.resolve(process.cwd(), 'dist');
