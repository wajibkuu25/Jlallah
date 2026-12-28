import express from 'express';
import path from 'node:path';
import { config } from './server/config';
import { createApp, errorHandler, startJobs } from './server/app';
import { initDb, sql } from './server/db';
import { seed } from './server/seed';
import { issueTokens } from './server/lib/auth';

const port = Number(process.env.PORT) || 3000;
const rootDir = process.cwd();
const assetsDir = path.join(rootDir, 'assets');
const indexHtml = path.join(rootDir, 'index.html');
const faviconSvg = path.join(rootDir, 'favicon.svg');

async function main() {
  await initDb();
  await seed();
  const app = await createApp();
  startJobs();

  // Jembatan RPC lokal untuk Mode Demo (aktif hanya di non-produksi)
  app.post('/Jlallah/api/demo', express.text({ type: '*/*', limit: '2mb' }), async (req, res) => {
    if (!config.demoMode) {
      return res.json({ ok: false, status: 403, code: 'forbidden', message: 'Mode demo tidak aktif di produksi.' });
    }
    try {
      const payload = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const method = String(payload.m || 'GET').toUpperCase();
      const rawPath = String(payload.p || '/');
      const body = payload.b;
      const rawToken = String(payload.t || '');

      if (!rawPath.startsWith('/') || rawPath.startsWith('//') || rawPath.includes('://')) {
        return res.json({ ok: false, status: 400, code: 'bad_request', message: 'Jalur permintaan tidak valid.' });
      }

      // 1-klik login akun demo (menggunakan akun demo terverifikasi di database lokal)
      if (method === 'POST' && rawPath === '/auth/demo-login') {
        const wanted = String(body?.role || 'super_admin');
        const target =
          config.demoAccounts.find((a) => (wanted === 'super_admin' ? a.role === 'super_admin' : a.plan === wanted)) ||
          config.demoAccounts[0];
        const [u] = await sql<{ id: string; name: string; email: string; role: string; token_version: number }>(
          `SELECT u.id, u.name, u.email, r.code AS role, u.token_version
           FROM users u JOIN roles r ON r.id = u.role_id
           WHERE u.email = $1 AND u.is_active LIMIT 1`,
          [target.email],
        );
        if (!u) {
          return res.json({ ok: false, status: 404, code: 'not_found', message: 'Akun demo belum tersedia.' });
        }
        await sql('UPDATE users SET last_login_at = now() WHERE id = $1', [u.id]);
        const tokens = await issueTokens(u.id, u.token_version);
        return res.json({
          ok: true,
          data: {
            accessToken: 'local.' + tokens.accessToken,
            user: { id: u.id, name: u.name, email: u.email, role: u.role },
          },
        });
      }

      const jwt = rawToken.startsWith('local.') ? rawToken.slice(6) : '';
      const base = `http://127.0.0.1:${port}/api/v1`;
      const callApi = async (m: string, p: string, b?: unknown) => {
        const headers: Record<string, string> = {};
        if (jwt) headers.Authorization = `Bearer ${jwt}`;
        if (m !== 'GET' && m !== 'HEAD' && b !== undefined) headers['Content-Type'] = 'application/json';
        const r = await fetch(`${base}${p}`, {
          method: m,
          headers,
          body: m !== 'GET' && m !== 'HEAD' && b !== undefined ? JSON.stringify(b) : undefined,
        });
        const ct = r.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const j = await r.json().catch(() => ({}));
          return { ok: r.ok, status: r.status, json: j };
        }
        const buf = Buffer.from(await r.arrayBuffer());
        return { ok: r.ok, status: r.status, contentType: ct, buf };
      };

      // Endpoint gabungan khusus bundel SPA (/me/home)
      if (method === 'GET' && rawPath === '/me/home') {
        const [acc, st, att] = await Promise.all([
          callApi('GET', '/me/access'),
          callApi('GET', '/me/stats'),
          callApi('GET', '/attempts?page=1'),
        ]);
        if (!acc.ok) {
          return res.json({ ok: false, status: acc.status, code: acc.json?.error?.code || 'unauthorized', message: acc.json?.error?.message || 'Sesi berakhir.' });
        }
        return res.json({
          ok: true,
          data: {
            access: acc.json,
            stats: st.ok ? st.json : { totals: {}, categories: [], trend: [], recommendations: [], insights: [] },
            recent: att.ok && Array.isArray(att.json?.items) ? att.json.items.slice(0, 5) : [],
          },
        });
      }

      // Endpoint info penyimpanan lokal (/admin/storage)
      if (method === 'GET' && rawPath === '/admin/storage') {
        const check = await callApi('GET', '/admin/dashboard');
        if (!check.ok) {
          return res.json({ ok: false, status: check.status, code: check.json?.error?.code || 'forbidden', message: check.json?.error?.message || 'Akses ditolak.' });
        }
        const c = check.json?.counts || {};
        return res.json({
          ok: true,
          data: {
            sheetName: 'Jlallah_Database (Mode Demo Lokal)',
            sheetUrl: 'https://docs.google.com/spreadsheets/d/1lOe4CYbOgabBWAlmesct4sCkr_OTsK7sEKHHlHFcKqM',
            folderName: 'Jlallah (Drive)',
            folderUrl: `https://drive.google.com/drive/folders/${config.google.rootFolderId}`,
            sheetPublic: false,
            folderPublic: false,
            backups: [],
            rows: [
              { name: 'Pengguna', rows: (c.users || 0) + 1 },
              { name: 'Soal', rows: c.questions || 0 },
              { name: 'Ujian', rows: c.exams || 0 },
              { name: 'Pengerjaan', rows: c.finished || 0 },
            ],
          },
        });
      }

      // Endpoint media gambar (/media/:id) -> konversi ke base64 JSON
      if (method === 'GET' && rawPath.startsWith('/media/')) {
        const mRes = await callApi('GET', rawPath);
        if (!mRes.ok || !mRes.buf) {
          return res.json({ ok: false, status: mRes.status, code: 'not_found', message: 'Gambar tidak ditemukan.' });
        }
        return res.json({ ok: true, data: { mime: mRes.contentType || 'image/png', data: mRes.buf.toString('base64') } });
      }

      // Penerusan umum ke Express /api/v1/*
      const forwarded = await callApi(method, rawPath, body);
      if (!forwarded.ok) {
        const err = forwarded.json?.error || {};
        return res.json({
          ok: false,
          status: forwarded.status,
          code: err.code === 'token_expired' || err.code === 'token_revoked' ? 'unauthorized' : (err.code || 'error'),
          message: err.message || 'Permintaan gagal diproses.',
          details: err.details,
        });
      }
      return res.json({ ok: true, data: forwarded.json ?? { ok: true } });
    } catch (e: any) {
      return res.json({ ok: false, status: 500, code: 'server_error', message: e?.message || 'Gagal memproses permintaan demo.' });
    }
  });

  app.use(
    '/Jlallah/assets',
    express.static(assetsDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (path.basename(filePath) === 'index-9bdc951b.js') {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        } else {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );

  app.get('/Jlallah/favicon.svg', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(faviconSvg);
  });

  app.get('/', (_req, res) => {
    res.redirect(302, '/Jlallah/');
  });

  app.get('/Jlallah', (req, res, next) => {
    if (!req.originalUrl.startsWith('/Jlallah/')) {
      return res.redirect(302, '/Jlallah/');
    }
    next();
  });

  app.get(['/Jlallah/', '/Jlallah/*'], (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.sendFile(indexHtml);
  });

  app.use(errorHandler);

  app.get('*', (_req, res) => {
    res.redirect(302, '/Jlallah/');
  });

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Jlallah berjalan di http://localhost:${port}/Jlallah/`);
  });

  const stop = () => {
    const force = setTimeout(() => process.exit(0), 1500);
    force.unref();
    server.close(() => process.exit(0));
    server.closeAllConnections?.();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main().catch((e) => {
  console.error('Jlallah gagal dijalankan:', e.message);
  process.exit(1);
});
