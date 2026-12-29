import express from 'express';
import path from 'node:path';
import { config } from './server/config';
import { createApp, errorHandler, startJobs } from './server/app';
import { getSetting, initDb, sql, tx } from './server/db';
import { seed } from './server/seed';
import { issueTokens } from './server/lib/auth';
import { contentHash, loadCategories, saveMedia, saveQuestion, sniffImage, type QuestionDraft } from './server/lib/questions';
import { learningSettings } from './server/lib/access';

const port = Number(process.env.PORT) || 3000;
const rootDir = process.cwd();
const assetsDir = path.join(rootDir, 'assets');
const indexHtml = path.join(rootDir, 'index.html');
const faviconSvg = path.join(rootDir, 'favicon.svg');

function decodeBase64Payload(raw: unknown): Buffer {
  const s = String(raw || '').trim();
  const clean = s.includes(',') ? s.slice(s.indexOf(',') + 1) : s;
  return Buffer.from(clean, 'base64');
}

async function pickLocalDemoQuestions(excludeIds: string[], limit = 30) {
  const rows = await sql<any>(
    `SELECT q.id, q.body, c.code AS cat,
            (SELECT json_agg(json_build_object('label', o.label, 'body', o.body, 'is_correct', o.is_correct, 'weight', o.weight) ORDER BY o.label)
             FROM question_options o WHERE o.question_id = q.id) AS opts
     FROM questions q
     JOIN categories c ON c.id = q.category_id
     WHERE q.deleted_at IS NULL AND q.status = 'terbit' AND q.body <> ''
     ORDER BY random() LIMIT $1`,
    [limit + excludeIds.length + 10],
  );
  const exSet = new Set(excludeIds);
  const filtered = rows.filter((r) => !exSet.has(r.id) && Array.isArray(r.opts) && r.opts.length >= 2);
  const chosen = (filtered.length >= 5 ? filtered : rows.filter((r) => Array.isArray(r.opts) && r.opts.length >= 2)).slice(0, limit);
  return chosen.map((r) => {
    const opts = r.opts as Array<{ label: string; body: string; is_correct: boolean; weight: number | null }>;
    let k = opts.findIndex((o) => o.is_correct);
    if (k < 0) {
      let best = -Infinity;
      opts.forEach((o, i) => {
        const w = Number(o.weight ?? 0);
        if (w > best) { best = w; k = i; }
      });
    }
    return { id: r.id, c: r.cat, q: r.body, o: opts.map((o) => o.body || ''), k: Math.max(0, k) };
  });
}

async function main() {
  await initDb();
  await seed();
  const app = await createApp();
  startJobs();

  const localBackups: Array<{ name: string; url: string; at: string }> = [];

  // Jembatan RPC lokal untuk Mode Demo (aktif hanya di non-produksi)
  app.post('/Jlallah/api/demo', express.text({ type: '*/*', limit: '15mb' }), async (req, res) => {
    if (!config.demoMode) {
      return res.json({ ok: false, status: 403, code: 'forbidden', message: 'Mode demo tidak aktif di produksi.' });
    }
    try {
      const payload = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const method = String(payload.m || 'GET').toUpperCase();
      const rawPath = String(payload.p || '/');
      const [cleanPath, qsStr] = rawPath.split('?');
      const qp = new URLSearchParams(qsStr || '');
      const body = payload.b;
      const rawToken = String(payload.t || '');

      if (!rawPath.startsWith('/') || rawPath.startsWith('//') || rawPath.includes('://')) {
        return res.json({ ok: false, status: 400, code: 'bad_request', message: 'Jalur permintaan tidak valid.' });
      }

      // 1-klik login akun demo (menggunakan akun demo terverifikasi di database lokal)
      if (method === 'POST' && cleanPath === '/auth/demo-login') {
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

      // Endpoint publik halaman utama (/awal & /demo-questions)
      if (method === 'GET' && cleanPath === '/awal') {
        const [catsRes, regOpen, demoQuestions] = await Promise.all([
          callApi('GET', '/categories'),
          getSetting<boolean>('registration_open', true),
          pickLocalDemoQuestions([], 30),
        ]);
        return res.json({
          ok: true,
          data: {
            needsSetup: false,
            registrationOpen: !!regOpen,
            items: catsRes.ok && Array.isArray(catsRes.json?.items) ? catsRes.json.items : [],
            demoQuestions,
          },
        });
      }
      if (method === 'GET' && cleanPath === '/demo-questions') {
        const exIds = (qp.get('exclude') || '').split(',').filter(Boolean);
        return res.json({ ok: true, data: { items: await pickLocalDemoQuestions(exIds, 30) } });
      }

      // Endpoint gabungan khusus bundel SPA (/me/home)
      if (method === 'GET' && cleanPath === '/me/home') {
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
            stats: st.ok ? st.json : { totals: { attempts: 0, exams: 0, answered: 0, correct: 0, wrong: 0, duration_ms: 0, avg_time_ms: 0, best: 0 }, categories: [], trend: [], recommendations: [], insights: [] },
            recent: att.ok && Array.isArray(att.json?.items) ? att.json.items.slice(0, 5) : [],
          },
        });
      }

      // Endpoint info penyimpanan, backup, dan baca ulang lokal (/admin/storage*)
      if (cleanPath === '/admin/storage' || cleanPath === '/admin/storage/backup' || cleanPath === '/admin/storage/reload') {
        const check = await callApi('GET', '/admin/dashboard');
        if (!check.ok) {
          return res.json({ ok: false, status: check.status, code: check.json?.error?.code || 'forbidden', message: check.json?.error?.message || 'Akses ditolak.' });
        }
        if (method === 'POST' && cleanPath === '/admin/storage/backup') {
          const at = new Date().toISOString();
          localBackups.unshift({
            name: `Backup_Jlallah_${at.slice(0, 10)}.xlsx`,
            url: `https://drive.google.com/drive/folders/${config.google.rootFolderId}`,
            at,
          });
          if (localBackups.length > 14) localBackups.length = 14;
          return res.json({ ok: true, data: { ok: true } });
        }
        if (method === 'POST' && cleanPath === '/admin/storage/reload') {
          return res.json({ ok: true, data: { ok: true, masalah: [] } });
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
            backups: localBackups,
            rows: [
              { name: 'Pengguna', rows: (c.users || 0) + 1 },
              { name: 'Soal', rows: c.questions || 0 },
              { name: 'Ujian', rows: c.exams || 0 },
              { name: 'Pengerjaan', rows: c.finished || 0 },
            ],
          },
        });
      }

      // Upload gambar base64 JSON dari bundel SPA (/admin/media)
      if (method === 'POST' && cleanPath === '/admin/media') {
        const me = await callApi('GET', '/auth/me');
        if (!me.ok || me.json?.user?.role !== 'super_admin') {
          return res.json({ ok: false, status: 403, code: 'forbidden', message: 'Akses ditolak.' });
        }
        const buf = decodeBase64Payload(body?.data);
        if (!buf.length) return res.json({ ok: false, status: 400, code: 'bad_request', message: 'Pilih gambar dulu.' });
        const id = await saveMedia(buf, String(body?.name || 'gambar.png'), config.maxImageBytes);
        return res.json({ ok: true, data: { id } });
      }

      // Import soal JSON dari bundel SPA (/admin/import/check & /admin/import/save)
      if (method === 'POST' && (cleanPath === '/admin/import/check' || cleanPath === '/admin/import/save')) {
        const me = await callApi('GET', '/auth/me');
        if (!me.ok || me.json?.user?.role !== 'super_admin') {
          return res.json({ ok: false, status: 403, code: 'forbidden', message: 'Akses ditolak.' });
        }
        if (cleanPath === '/admin/import/check') {
          const drafts = Array.isArray(body?.items) ? (body.items as QuestionDraft[]) : [];
          const hashes = await Promise.all(drafts.map((d) => contentHash(d)));
          const codes = drafts.map((d) => String(d.code || '').trim().toUpperCase()).filter(Boolean);
          const dbHashes = hashes.length
            ? new Map((await sql<any>('SELECT content_hash, code FROM questions WHERE deleted_at IS NULL AND content_hash = ANY($1::text[])', [hashes])).map((r) => [r.content_hash, r.code]))
            : new Map();
          const dbCodes = codes.length
            ? new Set((await sql<any>('SELECT upper(code) AS c FROM questions WHERE deleted_at IS NULL AND upper(code) = ANY($1::text[])', [codes])).map((r) => r.c))
            : new Set();
          return res.json({
            ok: true,
            data: {
              items: drafts.map((d, i) => {
                const c = String(d.code || '').trim().toUpperCase();
                return { hash: hashes[i], codeUsed: !!(c && dbCodes.has(c)), duplicate: dbHashes.get(hashes[i]) || null };
              }),
            },
          });
        }
        const cats = await loadCategories();
        const items = Array.isArray(body?.items) ? body.items : [];
        let saved = 0;
        await tx(async (q) => {
          for (const it of items) {
            const d = (it?.draft || it) as QuestionDraft;
            await saveQuestion(q, d, cats, me.json.user.id);
            saved++;
          }
        });
        return res.json({ ok: true, data: { imported: saved } });
      }

      // Permintaan PREMIUM base64 JSON dari bundel SPA (POST /subscription/requests)
      if (method === 'POST' && cleanPath === '/subscription/requests') {
        const me = await callApi('GET', '/auth/me');
        if (!me.ok || !me.json?.user?.id) {
          return res.json({ ok: false, status: 401, code: 'unauthorized', message: 'Silakan masuk terlebih dahulu.' });
        }
        const cfgL = await learningSettings();
        const pkg = (cfgL.packages || []).find((x: any) => x.id === body?.packageId);
        if (!pkg) return res.json({ ok: false, status: 400, code: 'bad_request', message: 'Paket harga tidak ditemukan.' });
        const senderName = String(body?.senderName || '').trim();
        if (senderName.length < 2) return res.json({ ok: false, status: 400, code: 'bad_request', message: 'Isi nama pengirim transfer.' });
        const buf = decodeBase64Payload(body?.proof);
        const mime = sniffImage(buf);
        if (!buf.length || !mime) return res.json({ ok: false, status: 400, code: 'bad_request', message: 'Bukti transfer harus berupa gambar PNG, JPG, atau WEBP.' });
        const [pending] = await sql('SELECT 1 FROM subscription_requests WHERE user_id = $1 AND status = \'menunggu\' LIMIT 1', [me.json.user.id]);
        if (pending) return res.json({ ok: false, status: 409, code: 'duplicate', message: 'Permintaan sebelumnya masih menunggu pemeriksaan.' });
        const [ins] = await sql<{ id: string }>(
          `INSERT INTO subscription_requests (user_id, package_name, days, price, sender_name, proof, proof_mime)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [me.json.user.id, pkg.name, pkg.days, pkg.price, senderName, buf, mime],
        );
        return res.json({ ok: true, data: { id: ins.id } });
      }

      // Endpoint media gambar (/media/:id) & bukti transfer (/admin/subscription-requests/:id/proof) -> base64 JSON
      if (method === 'GET' && (cleanPath.startsWith('/media/') || /^\/admin\/subscription-requests\/[^/]+\/proof$/.test(cleanPath))) {
        const mRes = await callApi('GET', rawPath);
        if (!mRes.ok || !mRes.buf) {
          return res.json({ ok: false, status: mRes.status, code: 'not_found', message: 'Gambar tidak ditemukan.' });
        }
        return res.json({ ok: true, data: { mime: mRes.contentType || 'image/png', data: mRes.buf.toString('base64') } });
      }

      // Adaptasi payload PUT /admin/settings (bundel SPA hanya mengirim { registration_open })
      const effectiveBody =
        method === 'PUT' && cleanPath === '/admin/settings'
          ? { backup_interval_hours: await getSetting<number>('backup_interval_hours', 24), ...(body || {}) }
          : body;

      // Penerusan umum ke Express /api/v1/*
      const forwarded = await callApi(method, rawPath, effectiveBody);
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

      // Adaptasi response GET /admin/results agar selalu menyertakan field `ringkas` yang dibaca bundel SPA
      if (method === 'GET' && cleanPath === '/admin/results' && Array.isArray(forwarded.json?.items)) {
        forwarded.json.items = forwarded.json.items.map((it: any) => ({
          ...it,
          ringkas:
            typeof it.ringkas === 'string' && it.ringkas
              ? it.ringkas
              : Array.isArray(it.sections) && it.sections.length
                ? it.sections.map((s: any) => `${s.code} ${s.score}`).join(', ')
                : '-',
        }));
      }

      // Sertakan `access` untuk GET /exams dan GET /attempts/:id/result sesuai kebutuhan bundel SPA
      if (method === 'GET' && (cleanPath === '/exams' || /^\/attempts\/[^/]+\/result$/.test(cleanPath)) && forwarded.json && !forwarded.json.access) {
        const accRes = await callApi('GET', '/me/access');
        if (accRes.ok && accRes.json) forwarded.json.access = accRes.json;
      }

      // Sertakan `times` dan `warnMinutes` pada GET /attempts/:id sesuai kontrak ExamRoom SPA
      const mAttId = cleanPath.match(/^\/attempts\/([^/]+)$/);
      if (method === 'GET' && mAttId && forwarded.json && Array.isArray(forwarded.json.questions)) {
        if (!forwarded.json.times) {
          const tRows = await sql<{ question_id: string; time_spent_ms: number }>(
            'SELECT question_id, time_spent_ms FROM user_answers WHERE attempt_id = $1',
            [mAttId[1]],
          );
          const times: Record<string, number> = {};
          for (const r of tRows) times[r.question_id] = Number(r.time_spent_ms || 0);
          forwarded.json.times = times;
        }
        if (forwarded.json.warnMinutes === undefined) {
          const cfgL = await learningSettings();
          forwarded.json.warnMinutes = Number(cfgL.warn_minutes ?? 5);
        }
      }

      // Pastikan PUT /attempts/:id/progress menyertakan `finished` dan `serverTime`
      if (method === 'PUT' && /^\/attempts\/[^/]+\/progress$/.test(cleanPath) && forwarded.json) {
        if (forwarded.json.finished === undefined) forwarded.json.finished = false;
        if (!forwarded.json.serverTime) forwarded.json.serverTime = new Date().toISOString();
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
