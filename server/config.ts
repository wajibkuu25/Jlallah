import 'dotenv/config';

const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
const rawDatabaseUrl = (process.env.DATABASE_URL || '').trim();
const isPostgresUrl = /^postgres(?:ql)?:\/\//i.test(rawDatabaseUrl);
const sheetIdFromUrl = (raw: string) => {
  const m = raw.match(/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]+)/i);
  return m ? m[1] : '';
};

/** Semua konfigurasi dibaca dari environment (AI Studio: Settings > Secrets). */
export const config = {
  production: process.env.NODE_ENV === 'production',
  port: num(process.env.PORT, 3000),
  appUrl: (process.env.APP_URL || '').replace(/\/$/, ''),
  databaseUrl: isPostgresUrl ? rawDatabaseUrl : '',
  databaseUrlIgnored: !!rawDatabaseUrl && !isPostgresUrl,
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
    spreadsheetId: (process.env.GOOGLE_SPREADSHEET_ID || '').trim() || sheetIdFromUrl(rawDatabaseUrl),
    appsScriptUrl: process.env.GOOGLE_APPS_SCRIPT_URL || '',
    appsScriptToken: process.env.GOOGLE_APPS_SCRIPT_TOKEN || '',
    // Hanya diganti saat pengujian otomatis.
    apiBase: process.env.GOOGLE_API_BASE || 'https://www.googleapis.com',
    tokenUrl: process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token',
  },
  // Akun uji coba dan login instan hanya aktif di mode preview non-produksi (bukan produksi atau test in-memory).
  demoMode: process.env.NODE_ENV !== 'production' && (process.env.LOCAL_DB_DIR || './data/pglite') !== 'memory' && process.env.ENABLE_DEMO_LOGIN !== 'false',
  demoAccounts: [
    {
      label: 'Super Admin',
      badge: 'Admin',
      desc: 'Kelola bank soal, ujian, pengguna, Google Drive & Spreadsheet.',
      role: 'super_admin' as const,
      plan: 'admin' as const,
      name: 'Super Admin Jlallah',
      email: (process.env.DEMO_ADMIN_EMAIL || 'admin@jlallah.id').trim().toLowerCase(),
      password: process.env.DEMO_ADMIN_PASSWORD || 'AdminJlallah123',
    },
    {
      label: 'Peserta PREMIUM',
      badge: 'PREMIUM',
      desc: 'Akses penuh latihan dan simulasi CAT CPNS tanpa batas.',
      role: 'user' as const,
      plan: 'premium' as const,
      name: 'Peserta Premium',
      email: (process.env.DEMO_PREMIUM_EMAIL || 'premium@jlallah.id').trim().toLowerCase(),
      password: process.env.DEMO_PREMIUM_PASSWORD || 'PremiumJlallah123',
    },
    {
      label: 'Peserta FREE',
      badge: 'FREE',
      desc: 'Uji coba akun gratis (batas latihan & kunci simulasi).',
      role: 'user' as const,
      plan: 'free' as const,
      name: 'Peserta Uji Coba',
      email: (process.env.DEMO_USER_EMAIL || 'peserta@jlallah.id').trim().toLowerCase(),
      password: process.env.DEMO_USER_PASSWORD || 'PesertaJlallah123',
    },
  ],
  accessTokenMinutes: 30,
  refreshTokenDays: 30,
  maxDocBytes: 20 * 1024 * 1024,
  maxImageBytes: 5 * 1024 * 1024,
};
