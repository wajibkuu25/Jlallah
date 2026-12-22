import 'dotenv/config';

const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);

/** Semua konfigurasi dibaca dari environment (AI Studio: Settings > Secrets). */
export const config = {
  production: process.env.NODE_ENV === 'production',
  port: num(process.env.PORT, 3000),
  appUrl: (process.env.APP_URL || '').replace(/\/$/, ''),
  databaseUrl: process.env.DATABASE_URL || '',
  databaseCa: process.env.DATABASE_SSL_CA || '',
  localDbDir: process.env.LOCAL_DB_DIR || './data/pglite',
  jwtSecret: process.env.JWT_SECRET || '',
  corsOrigins: (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  frameAncestors: process.env.FRAME_ANCESTORS || '',
  superAdmin: {
    name: process.env.SUPER_ADMIN_NAME || 'Super Admin',
    email: (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase(),
    password: process.env.SUPER_ADMIN_PASSWORD || '',
  },
  setupKey: process.env.SETUP_KEY || '',
  cronSecret: process.env.CRON_SECRET || '',
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    serviceAccount: process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '',
    rootFolderId: process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || '1SEvv78wTlWxXRBkOXR9Ed3Y9wD4nZcDW',
    appsScriptUrl: process.env.GOOGLE_APPS_SCRIPT_URL || '',
    // Hanya diganti saat pengujian otomatis.
    apiBase: process.env.GOOGLE_API_BASE || 'https://www.googleapis.com',
    tokenUrl: process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token',
  },
  accessTokenMinutes: 30,
  refreshTokenDays: 30,
  maxDocBytes: 20 * 1024 * 1024,
  maxImageBytes: 5 * 1024 * 1024,
};
