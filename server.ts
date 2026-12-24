import express from 'express';
import path from 'node:path';
import { config } from './server/config';
import { closeDb, dbKind, initDb } from './server/db';
import { createApp, distDir, errorHandler, startJobs } from './server/app';
import { seed } from './server/seed';

async function main() {
  await initDb();
  await seed();
  const app = await createApp();

  if (config.production) {
    // Bundel server berada di folder yang sama dengan berkas web; jangan pernah dikirim ke browser.
    app.use((req, res, next) => (/^\/+server\.cjs/i.test(decodeURIComponent(req.path.replace(/%(?![0-9a-f]{2})/gi, '%25'))) ? void res.sendStatus(404) : next()));
    app.use(express.static(distDir, { index: false, setHeaders: (res, p) => { if (p.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); } }));
    app.get('*', (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(distDir, 'index.html')); });
  } else {
    const { createServer } = await import('vite');
    const noHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createServer({
      server: { middlewareMode: true, allowedHosts: true, hmr: !noHmr, watch: noHmr ? null : {} },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }
  app.use(errorHandler);
  startJobs();

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`Jlallah berjalan di http://localhost:${config.port} (database: ${dbKind})`);
    if (dbKind === 'lokal') console.warn('[db] DATABASE_URL belum diisi. Data disimpan di database sementara dan bisa hilang saat server dibuat ulang.');
  });
  const stop = () => {
    const force = setTimeout(() => process.exit(0), 2500);
    force.unref();
    server.close(() => void closeDb().finally(() => process.exit(0)));
    server.closeAllConnections?.();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main().catch((e) => {
  console.error('Jlallah gagal dijalankan:', e.message);
  process.exit(1);
});
