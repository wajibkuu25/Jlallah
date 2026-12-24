import zlib from 'node:zlib';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { delSetting, getSetting, setSetting, sql, tx } from '../db';
import { decrypt, encrypt } from './auth';
import { ApiError } from './http';

const TOKEN_KEY = 'drive.oauth_token';
const FOLDERS_KEY = 'drive.folders';
const APPS_SCRIPT_URL_KEY = 'drive.apps_script_url';
const APPS_SCRIPT_TOKEN_KEY = 'drive.apps_script_token';
const APPS_SCRIPT_META_KEY = 'drive.apps_script_meta';
let cached: { token: string; until: number } | null = null;

export const DEFAULT_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwvp6nF_HXCkuoD16BE1qXbs_1ztzC-QR0I8cqLRojBhx9VxNs7av05fM5m0d-iQTtc9g/exec';

export function validateAppsScriptUrl(raw: string): string {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new ApiError(400, 'Alamat Web App Apps Script tidak valid.'); }
  if (u.protocol !== 'https:' || u.hostname !== 'script.google.com' || !/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname)) {
    throw new ApiError(400, 'Gunakan URL Web App Google Apps Script resmi berakhiran /exec.');
  }
  return `${u.origin}${u.pathname}`;
}

async function getAppsScriptConfig() {
  const url = config.google.appsScriptUrl || (await getSetting<string | null>(APPS_SCRIPT_URL_KEY, null)) || '';
  if (!url) return null;
  let token = config.google.appsScriptToken || '';
  if (!token) {
    const enc = await getSetting<string | null>(APPS_SCRIPT_TOKEN_KEY, null);
    if (enc) {
      try { token = decrypt(enc); } catch { token = ''; }
    }
  }
  return { url: validateAppsScriptUrl(url), token };
}

async function appsScriptCall(url: string, token: string, body: Record<string, unknown>) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...body, ...(token ? { token } : {}) }),
    redirect: 'follow',
    signal: AbortSignal.timeout(60_000),
  });
  const text = await r.text();
  let j: any = null;
  try { j = JSON.parse(text); } catch { /* bukan JSON */ }
  if (!j) {
    if (/Script function not found/i.test(text)) {
      throw new ApiError(502, 'Apps Script belum memiliki fungsi doPost(e) yang sesuai. Salin isi Code.gs ke proyek Apps Script lalu deploy ulang Web App.');
    }
    if (/accounts\.google\.com|ServiceLogin/i.test(text)) {
      throw new ApiError(502, 'Apps Script meminta login Google. Pada Deploy Web App, atur "Who has access" menjadi "Anyone".');
    }
    throw new ApiError(502, `Respons Apps Script bukan JSON (HTTP ${r.status}). Pastikan Code.gs sudah dipasang dan di-deploy sebagai Web App.`);
  }
  if (!r.ok || !j.ok) {
    throw new ApiError(502, j.error || `Apps Script menolak permintaan (HTTP ${r.status}).`);
  }
  return j;
}

async function activeMode(): Promise<'service_account' | 'apps_script' | 'oauth' | null> {
  if (config.google.serviceAccount) return 'service_account';
  if (await getAppsScriptConfig()) return 'apps_script';
  if (await getSetting(TOKEN_KEY, null)) return 'oauth';
  return null;
}

const sa = () => {
  if (!config.google.serviceAccount) return null;
  try { return JSON.parse(config.google.serviceAccount) as { client_email: string; private_key: string }; }
  catch { throw new ApiError(400, 'GOOGLE_SERVICE_ACCOUNT_JSON bukan JSON yang benar.'); }
};
export const redirectUri = (base: string) => `${config.appUrl || base}/api/v1/drive/callback`;

export async function driveStatus(base: string) {
  const oauth = await getSetting<{ email?: string; at?: string } | null>('drive.account', null);
  const scriptMeta = await getSetting<{ folderName?: string; folderUrl?: string; spreadsheetId?: string; spreadsheetName?: string; spreadsheetUrl?: string; at?: string } | null>(APPS_SCRIPT_META_KEY, null);
  const lastSheetSync = await getSetting<{ at: string; sheetsUpdated: number; totalRows: number } | null>('drive.last_sheet_sync', null);
  const scriptCfg = await getAppsScriptConfig();
  const mode = await activeMode();
  return {
    connected: !!mode,
    mode,
    account: mode === 'apps_script' ? (scriptMeta?.folderName ? `Apps Script (${scriptMeta.folderName})` : 'Apps Script Web App') : oauth?.email ?? null,
    connectedAt: mode === 'apps_script' ? (scriptMeta?.at ?? null) : (oauth?.at ?? null),
    oauthReady: !!(config.google.clientId && config.google.clientSecret && config.jwtSecret),
    missing: [['GOOGLE_CLIENT_ID', config.google.clientId], ['GOOGLE_CLIENT_SECRET', config.google.clientSecret], ['JWT_SECRET', config.jwtSecret]].filter(([, v]) => !v).map(([k]) => k),
    redirectUri: redirectUri(base),
    rootFolderId: config.google.rootFolderId || null,
    appsScriptUrl: scriptCfg?.url || DEFAULT_APPS_SCRIPT_URL,
    appsScriptConfigured: !!scriptCfg,
    appsScriptHasToken: !!(scriptCfg?.token),
    spreadsheetId: scriptMeta?.spreadsheetId || config.google.spreadsheetId || null,
    spreadsheetName: scriptMeta?.spreadsheetName || 'Jlallah_Database',
    spreadsheetUrl: scriptMeta?.spreadsheetUrl || (config.google.spreadsheetId ? `https://docs.google.com/spreadsheets/d/${config.google.spreadsheetId}/edit` : null),
    lastSheetSync,
  };
}
export const driveConnected = async () => (await activeMode()) !== null;

async function form(body: Record<string, string>) {
  const r = await fetch(config.google.tokenUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body), signal: AbortSignal.timeout(20_000) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Google menolak autentikasi: ${j.error_description || j.error || r.status}`);
  return j;
}

export function authUrl(state: string, base: string) {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search = new URLSearchParams({
    client_id: config.google.clientId, redirect_uri: redirectUri(base), response_type: 'code', access_type: 'offline', prompt: 'consent', state,
    scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
  }).toString();
  return u.toString();
}
export async function connectWithCode(code: string, base: string) {
  const t = await form({ code, client_id: config.google.clientId, client_secret: config.google.clientSecret, redirect_uri: redirectUri(base), grant_type: 'authorization_code' });
  if (!t.refresh_token) throw new Error('Google tidak memberi refresh token. Cabut akses Jlallah di myaccount.google.com/permissions lalu hubungkan ulang.');
  const me: any = await fetch(`${config.google.apiBase}/oauth2/v2/userinfo`, { headers: { authorization: `Bearer ${t.access_token}` } }).then((r) => r.json()).catch(() => ({}));
  await setSetting(TOKEN_KEY, encrypt(t.refresh_token), true);
  await setSetting('drive.account', { email: me.email || null, at: new Date().toISOString() });
  await delSetting(FOLDERS_KEY);
  cached = null;
}
export async function connectAppsScript(rawUrl: string, token?: string) {
  const url = validateAppsScriptUrl(rawUrl);
  const cleanToken = (token || '').trim();
  const res = await appsScriptCall(url, cleanToken, {
    action: 'ping',
    folderId: config.google.rootFolderId || '1SEvv78wTlWxXRBkOXR9Ed3Y9wD4nZcDW',
    spreadsheetId: config.google.spreadsheetId || undefined,
    spreadsheetName: 'Jlallah_Database',
  });
  await setSetting(APPS_SCRIPT_URL_KEY, url);
  if (cleanToken) await setSetting(APPS_SCRIPT_TOKEN_KEY, encrypt(cleanToken), true);
  else await delSetting(APPS_SCRIPT_TOKEN_KEY);
  await setSetting(APPS_SCRIPT_META_KEY, {
    folderId: res.folderId || config.google.rootFolderId,
    folderName: res.folderName || null,
    folderUrl: res.folderUrl || null,
    spreadsheetId: res.spreadsheetId || null,
    spreadsheetName: res.spreadsheetName || 'Jlallah_Database',
    spreadsheetUrl: res.spreadsheetUrl || null,
    at: new Date().toISOString(),
  });
  await delSetting(FOLDERS_KEY);
  return res;
}
export async function disconnectDrive() {
  for (const k of [TOKEN_KEY, 'drive.account', FOLDERS_KEY, APPS_SCRIPT_URL_KEY, APPS_SCRIPT_TOKEN_KEY, APPS_SCRIPT_META_KEY, 'drive.last_sheet_sync']) await delSetting(k);
  cached = null;
}

async function accessToken() {
  if (cached && cached.until > Date.now()) return cached.token;
  const s = sa();
  let t: any;
  if (s) {
    const assertion = jwt.sign({ scope: 'https://www.googleapis.com/auth/drive' }, s.private_key, { algorithm: 'RS256', issuer: s.client_email, audience: 'https://oauth2.googleapis.com/token', expiresIn: 3600 });
    t = await form({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion });
  } else {
    const enc = await getSetting<string | null>(TOKEN_KEY, null);
    if (!enc) throw new Error('Google Drive belum terhubung.');
    t = await form({ client_id: config.google.clientId, client_secret: config.google.clientSecret, refresh_token: decrypt(enc), grant_type: 'refresh_token' });
  }
  cached = { token: t.access_token, until: Date.now() + (Number(t.expires_in || 3600) - 120) * 1000 };
  return cached.token;
}
async function api(path: string, init: RequestInit = {}) {
  const r = await fetch(config.google.apiBase + path, { ...init, headers: { ...init.headers, authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) {
    if (r.status === 401) cached = null;
    const j: any = await r.json().catch(() => ({}));
    const e: any = new Error(`Google Drive ${r.status}: ${j.error?.message || 'permintaan ditolak'}`);
    e.status = r.status;
    throw e;
  }
  return r.status === 204 ? null : ((await r.json()) as any);
}

async function ensureFolder(path: string): Promise<string> {
  const map = await getSetting<Record<string, string>>(FOLDERS_KEY, {});
  if (map[path]) return map[path];
  if ((await activeMode()) === 'apps_script') {
    const cfg = await getAppsScriptConfig();
    if (!cfg) throw new Error('Apps Script belum dikonfigurasi.');
    const res = await appsScriptCall(cfg.url, cfg.token, {
      action: 'ensure_folder',
      folderId: config.google.rootFolderId || '1SEvv78wTlWxXRBkOXR9Ed3Y9wD4nZcDW',
      folder: path,
    });
    const id = String(res.id || path);
    await setSetting(FOLDERS_KEY, { ...(await getSetting<Record<string, string>>(FOLDERS_KEY, {})), [path]: id });
    return id;
  }
  const i = path.lastIndexOf('/');
  const name = path.slice(i + 1);
  const parent = i > 0 ? await ensureFolder(path.slice(0, i)) : config.google.rootFolderId || 'root';
  const esc = name.replace(/['\\]/g, '\\$&');
  const q = encodeURIComponent(`name='${esc}' and '${parent}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const found = await api(`/drive/v3/files?q=${q}&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true`);
  const id = found.files?.[0]?.id || (await api('/drive/v3/files?supportsAllDrives=true&fields=id', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [parent] }),
  })).id;
  await setSetting(FOLDERS_KEY, { ...(await getSetting<Record<string, string>>(FOLDERS_KEY, {})), [path]: id });
  return id;
}
async function upload(name: string, mime: string, folder: string, data: Buffer, kind?: string) {
  if ((await activeMode()) === 'apps_script') {
    const cfg = await getAppsScriptConfig();
    if (!cfg) throw new Error('Apps Script belum dikonfigurasi.');
    const res = await appsScriptCall(cfg.url, cfg.token, {
      action: 'upload',
      folderId: config.google.rootFolderId || '1SEvv78wTlWxXRBkOXR9Ed3Y9wD4nZcDW',
      folder,
      name,
      mimeType: mime,
      dataBase64: data.toString('base64'),
      ...(kind === 'backup' ? { saveAsLatest: 'jlallah-latest.json.gz' } : {}),
    });
    return { id: String(res.id), webViewLink: res.webViewLink ?? null };
  }
  const parent = await ensureFolder(folder);
  const boundary = 'jlallah' + crypto.randomBytes(12).toString('hex');
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [parent] })}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`),
    data, Buffer.from(`\r\n--${boundary}--`),
  ]);
  return api('/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,webViewLink', { method: 'POST', headers: { 'content-type': `multipart/related; boundary=${boundary}` }, body: body as any });
}

export interface QueueItem { name: string; mime: string; folder: string; kind: 'dokumen' | 'gambar' | 'template' | 'backup'; data?: Buffer; mediaId?: string; importJobId?: string }
/** Menaruh berkas di antrean unggah. Tidak melakukan apa pun bila Drive belum terhubung. */
export async function queueDrive(f: QueueItem) {
  if (!(await driveConnected())) return false;
  await sql(`INSERT INTO google_drive_files (name, mime, size, folder, kind, media_id, import_job_id, payload) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [f.name, f.mime, f.data?.length ?? 0, `Jlallah/${f.folder}`, f.kind, f.mediaId ?? null, f.importJobId ?? null, f.data ?? null]);
  void processQueue();
  return true;
}
const ROOTS = ['TWK', 'TIU', 'TKP'];
export async function queueMissingMedia() {
  if (!(await driveConnected())) return 0;
  const rows = await sql(
    `INSERT INTO google_drive_files (name, mime, size, folder, kind, media_id)
     SELECT q.code || '-' || m.purpose || '-' || left(m.id::text, 8) || '.' || replace(split_part(m.mime,'/',2),'jpeg','jpg'), m.mime, m.size,
       'Jlallah/' || CASE WHEN m.purpose='pembahasan' THEN 'Gambar_Pembahasan/' WHEN m.purpose='opsi' THEN 'Gambar_Jawaban/' ELSE 'Gambar_Soal/' END || c.code, 'gambar', m.id
     FROM question_media m JOIN questions q ON q.id=m.question_id JOIN categories c ON c.id=q.category_id
     WHERE q.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM google_drive_files g WHERE g.media_id=m.id) RETURNING id`);
  if (rows.length) void processQueue();
  return rows.length;
}
export async function prepareFolders() {
  const list = [...['Bank_Soal', 'Gambar_Soal', 'Gambar_Jawaban', 'Gambar_Pembahasan'].flatMap((r) => ROOTS.map((c) => `${r}/${c}`)), 'Template/Template_Excel', 'Template/Template_Word', 'Backup/Database', 'Backup/System'];
  for (const p of list) await ensureFolder(`Jlallah/${p}`);
}
export async function fetchDriveFile(driveFileId: string): Promise<{ mime: string; data: Buffer } | null> {
  if ((await activeMode()) !== 'apps_script') return null;
  const cfg = await getAppsScriptConfig();
  if (!cfg) return null;
  const res = await appsScriptCall(cfg.url, cfg.token, { action: 'get_file', fileId: driveFileId });
  if (!res?.dataBase64) return null;
  return { mime: String(res.mimeType || 'image/png'), data: Buffer.from(String(res.dataBase64), 'base64') };
}

let busy = false;
export async function processQueue() {
  if (busy) return;
  busy = true;
  try {
    if (!(await driveConnected())) return;
    for (;;) {
      const [f] = await sql(`SELECT g.*, m.data AS media_data FROM google_drive_files g LEFT JOIN question_media m ON m.id=g.media_id WHERE g.status='menunggu' ORDER BY g.created_at LIMIT 1`);
      if (!f) return;
      try {
        const raw = f.media_data || f.payload;
        if (!raw) throw new Error('Isi berkas sudah tidak ada di database.');
        const up = await upload(f.name, f.mime, f.folder, Buffer.from(raw), f.kind);
        await sql(`UPDATE google_drive_files SET status='tersinkron', drive_file_id=$2, web_link=$3, error=NULL, payload=NULL, size=$4, attempts=attempts+1, synced_at=now(), updated_at=now() WHERE id=$1`, [f.id, up.id, up.webViewLink ?? null, raw.length]);
      } catch (e: any) {
        // Folder yang terhapus di Drive dibuat ulang pada percobaan berikutnya.
        if (e.status === 404) await delSetting(FOLDERS_KEY);
        const final = f.attempts + 1 >= 3;
        await sql(`UPDATE google_drive_files SET status=$2, error=$3, attempts=attempts+1, updated_at=now() WHERE id=$1`, [f.id, final ? 'gagal' : 'menunggu', String(e.message).slice(0, 500)]);
        if (!final) return; // coba lagi pada putaran terjadwal berikutnya
      }
    }
  } catch (e: any) {
    console.error('[drive]', e.message);
  } finally { busy = false; }
}

// ---- Backup ----
export const BACKUP_TABLES = ['roles', 'users', 'categories', 'subcategories', 'import_jobs', 'questions', 'question_media', 'question_options', 'question_explanations', 'exams', 'exam_sections', 'exam_questions',
  'plans', 'subscription_requests', 'subscriptions', 'exam_attempts', 'user_answers', 'question_time_logs', 'exam_results', 'google_drive_files', 'audit_logs', 'system_settings'];
/** Backup logis seluruh tabel (JSON terkompresi). Token dan rahasia tidak ikut disalin. */
export async function createBackup(): Promise<{ name: string; data: Buffer }> {
  const tables: Record<string, unknown[]> = {};
  for (const t of BACKUP_TABLES) {
    const where = t === 'system_settings' ? 'WHERE NOT is_secret' : '';
    const rows = await sql(`SELECT * FROM ${t} ${where}`);
    tables[t] = rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'payload').map(([k, v]) => [k, v instanceof Uint8Array ? { $b64: Buffer.from(v).toString('base64') } : v])));
  }
  const now = new Date();
  const name = `jlallah-backup-${now.toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json.gz`;
  return { name, data: zlib.gzipSync(JSON.stringify({ app: 'jlallah', version: 1, createdAt: now, tables })) };
}
export async function backupToDrive() {
  if (!(await driveConnected())) throw new ApiError(409, 'Google Drive belum terhubung.');
  const b = await createBackup();
  await queueDrive({ name: b.name, mime: 'application/gzip', folder: 'Backup/Database', kind: 'backup', data: b.data });
  await setSetting('backup.last_at', new Date().toISOString());
  return b.name;
}
export async function restoreBackupBuffer(gzipped: Buffer) {
  const dump = JSON.parse(zlib.gunzipSync(gzipped).toString());
  if (dump?.app !== 'jlallah' || !dump?.tables || typeof dump.tables !== 'object') {
    throw new ApiError(400, 'Berkas backup bukan backup Jlallah yang valid.');
  }
  const counts: Record<string, number> = {};
  await tx(async (q) => {
    await q(`TRUNCATE ${BACKUP_TABLES.join(', ')}, refresh_tokens CASCADE`);
    for (const t of BACKUP_TABLES) {
      const jsonCols = new Set((await q(`SELECT column_name AS c FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1 AND data_type='jsonb'`, [t])).map((r) => r.c));
      const rows = Array.isArray(dump.tables[t]) ? dump.tables[t] : [];
      for (const row of rows) {
        const cols = Object.keys(row);
        const vals = cols.map((c) => (jsonCols.has(c) ? JSON.stringify(row[c]) : row[c]?.$b64 !== undefined ? Buffer.from(row[c].$b64, 'base64') : row[c]));
        await q(`INSERT INTO ${t} (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${cols.map((c, i) => `$${i + 1}${jsonCols.has(c) ? '::jsonb' : ''}`).join(',')})`, vals);
      }
      counts[t] = rows.length;
    }
  });
  return { createdAt: dump.createdAt || null, counts };
}
export async function restoreFromDrive() {
  const cfg = await getAppsScriptConfig();
  if (!cfg) throw new ApiError(409, 'Pemulihan langsung memerlukan koneksi Apps Script Web App.');
  const res = await appsScriptCall(cfg.url, cfg.token, {
    action: 'latest_backup',
    folderId: config.google.rootFolderId || '1SEvv78wTlWxXRBkOXR9Ed3Y9wD4nZcDW',
    folder: 'Jlallah/Backup/Database',
  });
  if (!res.dataBase64) throw new ApiError(502, 'Data backup dari Drive kosong.');
  const out = await restoreBackupBuffer(Buffer.from(String(res.dataBase64), 'base64'));
  return { name: String(res.name || 'backup.json.gz'), updatedAt: res.updatedAt || out.createdAt, counts: out.counts };
}
export async function syncAllToSpreadsheet() {
  const cfg = await getAppsScriptConfig();
  if (!cfg) throw new ApiError(409, 'Sinkronisasi Spreadsheet memerlukan koneksi Apps Script Web App.');

  const [
    users, categories, subcategories, questions, questionOptions,
    exams, examSections, plans, subscriptions, subscriptionRequests,
    examAttempts, examResults, userAnswers, driveFiles, auditLogs, systemSettings,
  ] = await Promise.all([
    sql(`SELECT u.id, u.name, u.email, r.code AS role, u.is_active, u.last_login_at, u.created_at, u.updated_at FROM users u JOIN roles r ON r.id=u.role_id ORDER BY u.created_at`),
    sql(`SELECT id, code, name, description, scoring_type, sort_order, created_at FROM categories ORDER BY sort_order, name`),
    sql(`SELECT s.id, c.code AS category, s.name, s.sort_order, s.created_at FROM subcategories s JOIN categories c ON c.id=s.category_id ORDER BY c.sort_order, s.sort_order`),
    sql(`SELECT q.id, q.code, c.code AS category, COALESCE(s.name,'') AS subcategory, q.type, q.body, q.difficulty, q.status, COALESCE(e.body,'') AS explanation,
           COALESCE((SELECT string_agg(COALESCE(g.web_link, '/api/v1/media/' || m.id::text), ', ') FROM question_media m LEFT JOIN google_drive_files g ON g.media_id=m.id WHERE m.question_id=q.id AND m.purpose='soal'), '') AS gambar_soal_drive,
           COALESCE((SELECT string_agg(COALESCE(g.web_link, '/api/v1/media/' || m.id::text), ', ') FROM question_media m LEFT JOIN google_drive_files g ON g.media_id=m.id WHERE m.question_id=q.id AND m.purpose='pembahasan'), '') AS gambar_pembahasan_drive,
           q.created_at, q.updated_at
         FROM questions q JOIN categories c ON c.id=q.category_id LEFT JOIN subcategories s ON s.id=q.subcategory_id LEFT JOIN question_explanations e ON e.question_id=q.id
         WHERE q.deleted_at IS NULL ORDER BY q.code`),
    sql(`SELECT o.id, q.code AS question_code, o.label, o.body, o.is_correct, o.weight, o.media_id, COALESCE(g.drive_file_id,'') AS drive_file_id, COALESCE(g.web_link,'') AS drive_image_url
         FROM question_options o JOIN questions q ON q.id=o.question_id LEFT JOIN google_drive_files g ON g.media_id=o.media_id
         WHERE q.deleted_at IS NULL ORDER BY q.code, o.label`),
    sql(`SELECT id, title, description, duration_minutes, status, pick_mode, shuffle_questions, shuffle_options, allow_resume, max_attempts, review_mode, opens_at, closes_at, created_at FROM exams WHERE deleted_at IS NULL ORDER BY created_at`),
    sql(`SELECT es.id, ex.title AS exam_title, c.code AS category, es.question_count, es.passing_score, es.sort_order FROM exam_sections es JOIN exams ex ON ex.id=es.exam_id JOIN categories c ON c.id=es.category_id ORDER BY ex.title, es.sort_order`),
    sql(`SELECT code, name, is_active, session_questions, wrong_limit, wrong_period, study_minutes, study_period, feature_practice, feature_exam, feature_review, updated_at FROM plans ORDER BY code`),
    sql(`SELECT s.id, u.email AS user_email, s.starts_at, s.ends_at, s.stopped_at, s.created_at FROM subscriptions s JOIN users u ON u.id=s.user_id ORDER BY s.created_at DESC`),
    sql(`SELECT sr.id, u.email AS user_email, sr.package_name, sr.days, sr.price, sr.sender_name, sr.status, sr.note, sr.reviewed_at, sr.created_at FROM subscription_requests sr JOIN users u ON u.id=sr.user_id ORDER BY sr.created_at DESC LIMIT 500`),
    sql(`SELECT a.id, u.email AS user_email, a.mode, a.title, a.plan_code, a.status, a.finish_reason, a.study_ms, a.started_at, a.finished_at FROM exam_attempts a JOIN users u ON u.id=a.user_id ORDER BY a.started_at DESC LIMIT 1000`),
    sql(`SELECT r.id, r.attempt_id, u.email AS user_email, a.title, a.mode, r.total_score, r.max_score, r.correct_count, r.wrong_count, r.empty_count, r.total_questions, r.duration_ms, r.passed, r.created_at FROM exam_results r JOIN users u ON u.id=r.user_id JOIN exam_attempts a ON a.id=r.attempt_id ORDER BY r.created_at DESC LIMIT 1000`),
    sql(`SELECT ua.id, ua.attempt_id, q.code AS question_code, ua.position, o.label AS chosen_label, ua.is_correct, ua.score, ua.time_spent_ms, ua.answered_at FROM user_answers ua JOIN questions q ON q.id=ua.question_id LEFT JOIN question_options o ON o.id=ua.option_id ORDER BY ua.created_at DESC LIMIT 2000`),
    sql(`SELECT id, name, folder, kind, mime, size, status, drive_file_id, web_link, error, synced_at, created_at FROM google_drive_files ORDER BY created_at DESC LIMIT 1000`),
    sql(`SELECT l.id, COALESCE(u.email,'') AS user_email, l.action, l.detail, l.ip, l.created_at FROM audit_logs l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.created_at DESC LIMIT 500`),
    sql(`SELECT key, value, updated_at FROM system_settings WHERE NOT is_secret ORDER BY key`),
  ]);

  const sheets = [
    { name: 'users', headers: ['id', 'name', 'email', 'role', 'is_active', 'last_login_at', 'created_at', 'updated_at'], rows: users },
    { name: 'categories', headers: ['id', 'code', 'name', 'description', 'scoring_type', 'sort_order', 'created_at'], rows: categories },
    { name: 'subcategories', headers: ['id', 'category', 'name', 'sort_order', 'created_at'], rows: subcategories },
    { name: 'questions', headers: ['id', 'code', 'category', 'subcategory', 'type', 'body', 'difficulty', 'status', 'explanation', 'gambar_soal_drive', 'gambar_pembahasan_drive', 'created_at', 'updated_at'], rows: questions },
    { name: 'question_options', headers: ['id', 'question_code', 'label', 'body', 'is_correct', 'weight', 'media_id', 'drive_file_id', 'drive_image_url'], rows: questionOptions },
    { name: 'exams', headers: ['id', 'title', 'description', 'duration_minutes', 'status', 'pick_mode', 'shuffle_questions', 'shuffle_options', 'allow_resume', 'max_attempts', 'review_mode', 'opens_at', 'closes_at', 'created_at'], rows: exams },
    { name: 'exam_sections', headers: ['id', 'exam_title', 'category', 'question_count', 'passing_score', 'sort_order'], rows: examSections },
    { name: 'plans', headers: ['code', 'name', 'is_active', 'session_questions', 'wrong_limit', 'wrong_period', 'study_minutes', 'study_period', 'feature_practice', 'feature_exam', 'feature_review', 'updated_at'], rows: plans },
    { name: 'subscriptions', headers: ['id', 'user_email', 'starts_at', 'ends_at', 'stopped_at', 'created_at'], rows: subscriptions },
    { name: 'subscription_requests', headers: ['id', 'user_email', 'package_name', 'days', 'price', 'sender_name', 'status', 'note', 'reviewed_at', 'created_at'], rows: subscriptionRequests },
    { name: 'exam_attempts', headers: ['id', 'user_email', 'mode', 'title', 'plan_code', 'status', 'finish_reason', 'study_ms', 'started_at', 'finished_at'], rows: examAttempts },
    { name: 'exam_results', headers: ['id', 'attempt_id', 'user_email', 'title', 'mode', 'total_score', 'max_score', 'correct_count', 'wrong_count', 'empty_count', 'total_questions', 'duration_ms', 'passed', 'created_at'], rows: examResults },
    { name: 'user_answers', headers: ['id', 'attempt_id', 'question_code', 'position', 'chosen_label', 'is_correct', 'score', 'time_spent_ms', 'answered_at'], rows: userAnswers },
    { name: 'google_drive_files', headers: ['id', 'name', 'folder', 'kind', 'mime', 'size', 'status', 'drive_file_id', 'web_link', 'error', 'synced_at', 'created_at'], rows: driveFiles },
    { name: 'audit_logs', headers: ['id', 'user_email', 'action', 'detail', 'ip', 'created_at'], rows: auditLogs },
    { name: 'system_settings', headers: ['key', 'value', 'updated_at'], rows: systemSettings },
  ];

  const res = await appsScriptCall(cfg.url, cfg.token, {
    action: 'sync_sheets',
    folderId: config.google.rootFolderId || '1SEvv78wTlWxXRBkOXR9Ed3Y9wD4nZcDW',
    spreadsheetId: config.google.spreadsheetId || undefined,
    spreadsheetName: 'Jlallah_Database',
    sheets,
  });

  const meta = await getSetting<Record<string, any>>(APPS_SCRIPT_META_KEY, {});
  await setSetting(APPS_SCRIPT_META_KEY, {
    ...meta,
    spreadsheetId: res.spreadsheetId || meta.spreadsheetId || null,
    spreadsheetName: res.spreadsheetName || meta.spreadsheetName || 'Jlallah_Database',
    spreadsheetUrl: res.spreadsheetUrl || meta.spreadsheetUrl || null,
  });
  const summary = {
    at: String(res.syncedAt || new Date().toISOString()),
    sheetsUpdated: Number(res.sheetsUpdated || sheets.length),
    totalRows: Number(res.totalRows || 0),
  };
  await setSetting('drive.last_sheet_sync', summary);
  return { ...summary, spreadsheetId: res.spreadsheetId || null, spreadsheetUrl: res.spreadsheetUrl || null };
}

let sheetSyncTimer: ReturnType<typeof setTimeout> | null = null;
/** Menjadwalkan sinkronisasi otomatis ke Google Spreadsheet (debounced) bila Apps Script terhubung. */
export function scheduleSpreadsheetSync() {
  if (sheetSyncTimer) clearTimeout(sheetSyncTimer);
  sheetSyncTimer = setTimeout(() => {
    sheetSyncTimer = null;
    void (async () => {
      if ((await activeMode()) !== 'apps_script') return;
      await syncAllToSpreadsheet();
    })().catch((e) => console.error('[sheets]', e.message));
  }, 4000);
  sheetSyncTimer.unref?.();
}

export async function scheduledBackup() {
  const hours = await getSetting('backup_interval_hours', 24);
  if (!hours || !(await driveConnected())) return false;
  const last = await getSetting<string | null>('backup.last_at', null);
  if (last && Date.now() - +new Date(last) < hours * 3600_000) return false;
  await backupToDrive();
  if ((await activeMode()) === 'apps_script') {
    await syncAllToSpreadsheet().catch((e) => console.error('[sheets]', e.message));
  }
  return true;
}
