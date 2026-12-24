import express from 'express';
import compression from 'compression';
import path from 'node:path';
import { config } from './server/config';

const siteDir = path.resolve(process.cwd(), 'jlallah-github');

async function main() {
  const app = express();
  app.disable('x-powered-by');
  app.use(compression());

  app.get('/api/v1/health', (_req, res) => {
    res.json({ ok: true, source: 'jlallah-github' });
  });

  app.use(
    '/Jlallah',
    express.static(siteDir, {
      index: false,
      setHeaders: (res, p) => {
        if (p.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );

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
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(siteDir, 'index.html'));
  });

  app.get('*', (_req, res) => {
    res.redirect(302, '/Jlallah/');
  });

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`Jlallah (jlallah-github) berjalan di http://localhost:${config.port}/Jlallah/`);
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

