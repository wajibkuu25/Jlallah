import zlib from 'node:zlib';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { delSetting, getSetting, setSetting, sql } from '../db';
import { decrypt, encrypt } from './auth';
import { ApiError } from './http';

const TOKEN_KEY = 'drive.oauth_token';
const FOLDERS_KEY = 'drive.folders';
let cached: { token: string; until: number } | null = null;

const sa = () => {
  if (!config.google.serviceAccount) return null;
  try { return JSON.parse(config.google.serviceAccount) as { client_email: string; private_key: string }; }
  catch { throw new ApiError(400, 'GOOGLE_SERVICE_ACCOUNT_JSON bukan JSON yang benar.'); }
};
export const redirectUri = (base: string) => `${config.appUrl || base}/api/v1/drive/callback`;

export async function driveStatus(base: string) {
  const oauth = await getSetting<{ email?: string; at?: string } | null>('drive.account', null);
  const mode = config.google.serviceAccount ? 'service_account' : oauth ? 'oauth' : null;
  return {
    connected: !!mode, mode, account: oauth?.email ?? null, connectedAt: oauth?.at ?? null,
    oauthReady: !!(config.google.clientId && config.google.clientSecret && config.jwtSecret),
    missing: [['GOOGLE_CLIENT_ID', config.google.clientId], ['GOOGLE_CLIENT_SECRET', config.google.clientSecret], ['JWT_SECRET', config.jwtSecret]].filter(([, v]) => !v).map(([k]) => k),
    redirectUri: redirectUri(base), rootFolderId: config.google.rootFolderId || null,
    appsScriptConfigured: !!config.google.appsScriptUrl,
  };
}
export const driveConnected = async () => !!config.google.serviceAccount || !!(await getSetting(TOKEN_KEY, null));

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
export async function disconnectDrive() {
  for (const k of [TOKEN_KEY, 'drive.account', FOLDERS_KEY]) await delSetting(k);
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
async function upload(name: string, mime: string, folder: string, data: Buffer) {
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
     SELECT q.code || '-' || left(m.id::text, 8) || '.' || replace(split_part(m.mime,'/',2),'jpeg','jpg'), m.mime, m.size,
       'Jlallah/' || CASE WHEN m.purpose='pembahasan' THEN 'Gambar_Pembahasan/' ELSE 'Gambar_Soal/' END || c.code, 'gambar', m.id
     FROM question_media m JOIN questions q ON q.id=m.question_id JOIN categories c ON c.id=q.category_id
     WHERE q.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM google_drive_files g WHERE g.media_id=m.id) RETURNING id`);
  if (rows.length) void processQueue();
  return rows.length;
}
export async function prepareFolders() {
  const list = [...['Bank_Soal', 'Gambar_Soal', 'Gambar_Pembahasan'].flatMap((r) => ROOTS.map((c) => `${r}/${c}`)), 'Template/Template_Excel', 'Template/Template_Word', 'Backup/Database', 'Backup/System'];
  for (const p of list) await ensureFolder(`Jlallah/${p}`);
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
        const up = await upload(f.name, f.mime, f.folder, Buffer.from(raw));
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
export async function scheduledBackup() {
  const hours = await getSetting('backup_interval_hours', 24);
  if (!hours || !(await driveConnected())) return false;
  const last = await getSetting<string | null>('backup.last_at', null);
  if (last && Date.now() - +new Date(last) < hours * 3600_000) return false;
  await backupToDrive();
  return true;
}
