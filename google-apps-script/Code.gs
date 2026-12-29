/**
 * Jlallah - Mesin Google Apps Script (Google Sheets + Google Drive)
 *
 * Cara pasang (cukup 3 langkah):
 * 1. Hapus semua isi Code.gs / Kode.gs lama di editor Apps Script, tempel seluruh kode ini, lalu klik Simpan.
 * 2. Di dropdown pilih fungsi (sebelah tombol Jalankan/Run), pilih "pasang", lalu klik Jalankan (Run) 1 kali.
 *    (Opsional keamanan: pilih "kunciAkses" lalu klik Jalankan agar Sheet & Folder hanya bisa dibuka akun Anda).
 * 3. Setiap kali memperbarui kode: JANGAN klik "Deployment baru", melainkan klik
 *    Terapkan (Deploy) > Kelola deployment (Manage deployments) > pilih deployment tetap
 *    (AKfycbyhIni9ulv3FggGFQ4S5pCY01m7b2tKpGZW4REtcl_HiN-mworK1Dd1RSniV6WgblUV) >
 *    ikon pensil (Edit) > Versi: Versi baru (New version) > Terapkan (Deploy).
 *    ID penerapan tetap sama selamanya sehingga website otomatis memakai versi terbaru tanpa update link lagi.
 *    Pastikan: Execute as = Me, Who has access = Anyone.
 *
 * Referensi Library Script ID: 19M_N-vJuLO3LoymPqxu_YB0LMymnZgB_8Ze4QcY-phJMpH1a4l5aR5qp
 */

var SHEET_ID = '1lOe4CYbOgabBWAlmesct4sCkr_OTsK7sEKHHlHFcKqM';
var FOLDER_ID = '1SEvv78wTlWxXRBkOXR9Ed3Y9wD4nZcDW';
var SETUP_KEY = ''; // Opsional: isi jika ingin melindungi halaman /setup dengan kode rahasia.

var TABS = {
  PENGATURAN: 'Pengaturan',
  KATEGORI: 'Kategori',
  SUBKATEGORI: 'Subkategori',
  SOAL: 'Soal',
  UJIAN: 'Ujian',
  PENGGUNA: 'Pengguna',
  PERMINTAAN: 'Permintaan_Langganan',
  PENGERJAAN: 'Pengerjaan',
  AKTIVITAS: 'Aktivitas',
};

var HEADERS = {};
HEADERS[TABS.PENGATURAN] = ['kunci', 'nilai', 'diubah'];
HEADERS[TABS.KATEGORI] = ['id', 'code', 'name', 'description', 'scoring_type', 'sort_order'];
HEADERS[TABS.SUBKATEGORI] = ['id', 'category_id', 'name', 'sort_order'];
HEADERS[TABS.SOAL] = ['id', 'sidik', 'code', 'category_id', 'subcategory_id', 'type', 'body', 'options_json', 'answer', 'explanation', 'question_media_json', 'explanation_media_json', 'difficulty', 'status', 'created_at', 'updated_at'];
HEADERS[TABS.UJIAN] = ['id', 'title', 'description', 'duration_minutes', 'status', 'pick_mode', 'shuffle_questions', 'shuffle_options', 'allow_resume', 'max_attempts', 'review_mode', 'opens_at', 'closes_at', 'sections_json', 'manual_ids_json', 'created_at'];
HEADERS[TABS.PENGGUNA] = ['id', 'name', 'email', 'password_hash', 'salt', 'role', 'is_active', 'plan', 'premium_until', 'reset_at', 'last_login_at', 'created_at'];
HEADERS[TABS.PERMINTAAN] = ['id', 'user_id', 'name', 'email', 'package_name', 'days', 'price', 'sender_name', 'proof_id', 'status', 'note', 'reviewed_at', 'created_at'];
HEADERS[TABS.PENGERJAAN] = ['id', 'user_id', 'exam_id', 'mode', 'title', 'status', 'finish_reason', 'started_at', 'finished_at', 'expires_at', 'duration_minutes', 'duration_ms', 'total_score', 'max_score', 'passed', 'correct', 'wrong', 'empty', 'total_questions', 'payload_json'];
HEADERS[TABS.AKTIVITAS] = ['id', 'user_id', 'name', 'action', 'detail_json', 'created_at'];

// ---- Utilitas dasar ----

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function nowIso() {
  return new Date().toISOString();
}

function wibDayKey(iso) {
  var d = iso ? new Date(iso) : new Date();
  var wib = new Date(d.getTime() + 7 * 3600000);
  return wib.toISOString().slice(0, 10);
}

function uid(prefix) {
  return (prefix || 'id') + '_' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
}

function safeJson(str, fallback) {
  if (!str) return fallback;
  try { return JSON.parse(String(str)); } catch (e) { return fallback; }
}

function toHex(bytes) {
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i];
    if (b < 0) b += 256;
    var h = b.toString(16);
    out += h.length === 1 ? '0' + h : h;
  }
  return out;
}

function sha256(str) {
  return toHex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str), Utilities.Charset.UTF_8));
}

function hmac256(str, secret) {
  return toHex(Utilities.computeHmacSha256Signature(String(str), String(secret)));
}

var _cachedSecret = null;
var _cachedSS = null;
var _sheetCache = {};

function clearRequestCache() {
  _sheetCache = {};
}

function getSecret() {
  if (_cachedSecret) return _cachedSecret;
  var props = PropertiesService.getScriptProperties();
  var sec = props.getProperty('JLALLAH_SECRET');
  if (!sec) {
    sec = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('JLALLAH_SECRET', sec);
  }
  _cachedSecret = sec;
  return sec;
}

function signToken(userId, role, email) {
  var payload = Utilities.base64EncodeWebSafe(JSON.stringify({
    uid: String(userId || ''),
    email: String(email || '').trim().toLowerCase(),
    role: role,
    exp: Date.now() + 30 * 86400000,
  }));
  var sig = hmac256(payload, getSecret());
  return payload + '.' + sig;
}

function verifyToken(token) {
  if (!token || String(token).indexOf('.') === -1) return null;
  var parts = String(token).split('.');
  if (parts.length !== 2) return null;
  var expected = hmac256(parts[0], getSecret());
  if (parts[1] !== expected) return null;
  try {
    var raw = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString();
    var data = JSON.parse(raw);
    if (!data || (!data.uid && !data.email) || (data.exp && Date.now() > data.exp)) return null;
    return data;
  } catch (e) {
    return null;
  }
}

function hashStoredPassword(salt, clientPasswordHash) {
  return sha256(salt + ':' + String(clientPasswordHash || ''));
}

function sha256B64(str) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str), Utilities.Charset.UTF_8));
}

function sha256B64Url(str) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str), Utilities.Charset.UTF_8)).replace(/=+$/, '');
}

function hmac256B64(str, secret) {
  return Utilities.base64Encode(Utilities.computeHmacSha256Signature(String(str), String(secret)));
}

function hmac256B64Url(str, secret) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(str), String(secret))).replace(/=+$/, '');
}

function matchSaltHash(salt, pw, targetHash) {
  var hRaw = String(targetHash || '').trim();
  var hLow = hRaw.toLowerCase();
  var hUrl = hRaw.replace(/=+$/, '');
  if (!hRaw) return false;
  var combos = [
    salt + ':' + pw,
    pw + ':' + salt,
    salt + '|' + pw,
    pw + '|' + salt,
    salt + '$' + pw,
    pw + '$' + salt,
    salt + pw,
    pw + salt,
  ];
  for (var i = 0; i < combos.length; i++) {
    if (sha256(combos[i]) === hLow) return true;
    if (sha256B64(combos[i]) === hRaw) return true;
    if (sha256B64Url(combos[i]) === hUrl) return true;
  }
  if (hmac256(pw, salt) === hLow || hmac256(salt, pw) === hLow) return true;
  if (hmac256B64(pw, salt) === hRaw || hmac256B64(salt, pw) === hRaw) return true;
  if (hmac256B64Url(pw, salt) === hUrl || hmac256B64Url(salt, pw) === hUrl) return true;
  return false;
}

function verifyStoredPassword(found, clientPasswordHash) {
  var stored = String((found && found.password_hash) || '').trim();
  var pw = String(clientPasswordHash || '').trim();
  if (!stored || !pw) return false;
  var storedLow = stored.toLowerCase();
  var storedUrl = stored.replace(/=+$/, '');
  var pwLow = pw.toLowerCase();

  var salt = String((found && found.salt) || '').trim();
  if (salt && matchSaltHash(salt, pw, stored)) return true;

  // Format langsung atau SHA-256 tunggal dari client PBKDF2 hash
  if (storedLow === pwLow) return true;
  if (sha256(pw) === storedLow || sha256B64(pw) === stored || sha256B64Url(pw) === storedUrl) return true;

  var email = String((found && found.email) || '').trim().toLowerCase();
  if (email && matchSaltHash(email, pw, stored)) return true;

  // Format gabungan dalam 1 kolom: "salt:hash", "salt$hash", "salt|hash", "salt.hash", "v1:salt:hash", atau terbalik "hash:salt"
  var seps = ['$', ':', '|', '.'];
  for (var si = 0; si < seps.length; si++) {
    var sep = seps[si];
    if (stored.indexOf(sep) === -1) continue;
    var parts = stored.split(sep);
    if (parts.length === 2) {
      if (matchSaltHash(parts[0], pw, parts[1])) return true;
      if (matchSaltHash(parts[1], pw, parts[0])) return true;
    } else if (parts.length >= 3) {
      if (matchSaltHash(parts[parts.length - 2], pw, parts[parts.length - 1])) return true;
      if (matchSaltHash(parts[1], pw, parts[2])) return true;
    }
  }

  try {
    var allProps = PropertiesService.getScriptProperties().getProperties();
    var pKeys = Object.keys(allProps);
    for (var i = 0; i < pKeys.length; i++) {
      var secVal = String(allProps[pKeys[i]] || '');
      if (!secVal) continue;
      if (matchSaltHash(secVal, pw, stored)) return true;
    }
  } catch (e) {}

  return false;
}

function getSS() {
  if (_cachedSS) return _cachedSS;
  try {
    var active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) {
      _cachedSS = active;
      return _cachedSS;
    }
  } catch (e) {}
  if (SHEET_ID && String(SHEET_ID).trim()) {
    _cachedSS = SpreadsheetApp.openById(String(SHEET_ID).trim());
    return _cachedSS;
  }
  var folder = getRootFolder();
  var iter = folder.getFilesByName('Jlallah_Database');
  while (iter.hasNext()) {
    var f = iter.next();
    if (f.getMimeType() === MimeType.GOOGLE_SHEETS && !f.isTrashed()) {
      _cachedSS = SpreadsheetApp.openById(f.getId());
      return _cachedSS;
    }
  }
  throw new Error('Spreadsheet tidak ditemukan. Pastikan SHEET_ID benar.');
}

function getRootFolder() {
  return DriveApp.getFolderById(String(FOLDER_ID).trim());
}

function ensureSubfolder(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function sanitizeCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  var s = String(v);
  if (/^[=+\-@]/.test(s)) return "'" + s;
  return s;
}

var TAB_COL_ALIASES = {};
TAB_COL_ALIASES[TABS.PENGATURAN] = {
  kunci: 'kunci', key: 'kunci', nama: 'kunci', kode: 'kunci',
  nilai: 'nilai', value: 'nilai', isi: 'nilai',
  diubah: 'diubah', updated_at: 'diubah', diperbarui: 'diubah', waktu: 'diubah',
};
TAB_COL_ALIASES[TABS.KATEGORI] = {
  id: 'id',
  code: 'code', kode: 'code', singkatan: 'code',
  name: 'name', nama: 'name', judul: 'name',
  description: 'description', deskripsi: 'description', keterangan: 'description',
  scoring_type: 'scoring_type', penilaian: 'scoring_type', jenis_penilaian: 'scoring_type', tipe_penilaian: 'scoring_type', tipe_nilai: 'scoring_type', cara_nilai: 'scoring_type',
  sort_order: 'sort_order', urutan: 'sort_order',
};
TAB_COL_ALIASES[TABS.SUBKATEGORI] = {
  id: 'id',
  category_id: 'category_id', kategori_id: 'category_id', id_kategori: 'category_id', kategori: 'category_id',
  name: 'name', nama: 'name',
  sort_order: 'sort_order', urutan: 'sort_order',
};
TAB_COL_ALIASES[TABS.SOAL] = {
  id: 'id',
  sidik: 'sidik', sidik_jari: 'sidik', hash: 'sidik',
  code: 'code', kode: 'code', kode_soal: 'code',
  category_id: 'category_id', kategori_id: 'category_id', id_kategori: 'category_id', kategori: 'category_id',
  subcategory_id: 'subcategory_id', subkategori_id: 'subcategory_id', id_subkategori: 'subcategory_id', subkategori: 'subcategory_id',
  type: 'type', jenis: 'type', tipe: 'type',
  body: 'body', teks: 'body', soal: 'body', pertanyaan: 'body', isi: 'body',
  options_json: 'options_json', pilihan: 'options_json', pilihan_json: 'options_json', opsi: 'options_json', opsi_json: 'options_json',
  answer: 'answer', kunci: 'answer', jawaban: 'answer', kunci_jawaban: 'answer',
  explanation: 'explanation', pembahasan: 'explanation', penjelasan: 'explanation',
  question_media_json: 'question_media_json', media_soal: 'question_media_json', gambar_soal: 'question_media_json', media_soal_json: 'question_media_json',
  explanation_media_json: 'explanation_media_json', media_pembahasan: 'explanation_media_json', gambar_pembahasan: 'explanation_media_json', media_pembahasan_json: 'explanation_media_json',
  difficulty: 'difficulty', kesulitan: 'difficulty', tingkat: 'difficulty',
  status: 'status',
  created_at: 'created_at', dibuat: 'created_at',
  updated_at: 'updated_at', diubah: 'updated_at', diperbarui: 'updated_at',
};
TAB_COL_ALIASES[TABS.UJIAN] = {
  id: 'id',
  title: 'title', judul: 'title', nama: 'title',
  description: 'description', deskripsi: 'description', keterangan: 'description',
  duration_minutes: 'duration_minutes', durasi: 'duration_minutes', durasi_menit: 'duration_minutes', menit: 'duration_minutes',
  status: 'status',
  pick_mode: 'pick_mode', mode_pilih: 'pick_mode', cara_pilih: 'pick_mode',
  shuffle_questions: 'shuffle_questions', acak_soal: 'shuffle_questions',
  shuffle_options: 'shuffle_options', acak_pilihan: 'shuffle_options', acak_opsi: 'shuffle_options',
  allow_resume: 'allow_resume', boleh_lanjut: 'allow_resume', lanjutkan: 'allow_resume',
  max_attempts: 'max_attempts', maks_coba: 'max_attempts', batas_coba: 'max_attempts',
  review_mode: 'review_mode', mode_ulas: 'review_mode', mode_review: 'review_mode',
  opens_at: 'opens_at', buka: 'opens_at', mulai: 'opens_at',
  closes_at: 'closes_at', tutup: 'closes_at', selesai: 'closes_at',
  sections_json: 'sections_json', bagian: 'sections_json', bagian_json: 'sections_json', komposisi: 'sections_json',
  manual_ids_json: 'manual_ids_json', soal_manual: 'manual_ids_json', manual_ids: 'manual_ids_json',
  created_at: 'created_at', dibuat: 'created_at',
};
TAB_COL_ALIASES[TABS.PENGGUNA] = {
  id: 'id', uid: 'id',
  name: 'name', nama: 'name', nama_lengkap: 'name',
  email: 'email', surel: 'email', alamat_email: 'email', email_pengguna: 'email',
  password_hash: 'password_hash', sandi: 'password_hash', kata_sandi: 'password_hash', hash_sandi: 'password_hash', sandi_hash: 'password_hash', hash_kata_sandi: 'password_hash', kunci_sandi: 'password_hash', pw_hash: 'password_hash', pass_hash: 'password_hash', password: 'password_hash', hash: 'password_hash',
  salt: 'salt', garam: 'salt', sandi_garam: 'salt', garam_sandi: 'salt', salt_sandi: 'salt',
  role: 'role', peran: 'role', jabatan: 'role', hak_akses: 'role', akses: 'role', level: 'role',
  is_active: 'is_active', aktif: 'is_active', status_aktif: 'is_active', status: 'is_active',
  plan: 'plan', paket: 'plan', langganan: 'plan',
  premium_until: 'premium_until', berlaku_sampai: 'premium_until', premium_sampai: 'premium_until', masa_aktif: 'premium_until',
  reset_at: 'reset_at', reset_pada: 'reset_at',
  last_login_at: 'last_login_at', masuk_terakhir: 'last_login_at', login_terakhir: 'last_login_at',
  created_at: 'created_at', dibuat: 'created_at',
};
TAB_COL_ALIASES[TABS.PERMINTAAN] = {
  id: 'id',
  user_id: 'user_id', pengguna_id: 'user_id', id_pengguna: 'user_id',
  name: 'name', nama: 'name',
  email: 'email',
  package_name: 'package_name', paket: 'package_name', nama_paket: 'package_name',
  days: 'days', hari: 'days', durasi_hari: 'days',
  price: 'price', harga: 'price', nominal: 'price',
  sender_name: 'sender_name', pengirim: 'sender_name', nama_pengirim: 'sender_name',
  proof_id: 'proof_id', bukti: 'proof_id', bukti_id: 'proof_id', id_bukti: 'proof_id',
  status: 'status',
  note: 'note', catatan: 'note',
  reviewed_at: 'reviewed_at', diperiksa: 'reviewed_at', ditinjau: 'reviewed_at',
  created_at: 'created_at', dibuat: 'created_at',
};
TAB_COL_ALIASES[TABS.PENGERJAAN] = {
  id: 'id',
  user_id: 'user_id', pengguna_id: 'user_id', id_pengguna: 'user_id',
  exam_id: 'exam_id', ujian_id: 'exam_id', id_ujian: 'exam_id',
  mode: 'mode',
  title: 'title', judul: 'title',
  status: 'status',
  finish_reason: 'finish_reason', alasan_selesai: 'finish_reason',
  started_at: 'started_at', mulai: 'started_at',
  finished_at: 'finished_at', selesai: 'finished_at',
  expires_at: 'expires_at', kadaluarsa: 'expires_at', habis: 'expires_at',
  duration_minutes: 'duration_minutes', durasi: 'duration_minutes', durasi_menit: 'duration_minutes',
  duration_ms: 'duration_ms', waktu_ms: 'duration_ms',
  total_score: 'total_score', skor: 'total_score', nilai: 'total_score', total_skor: 'total_score',
  max_score: 'max_score', skor_maks: 'max_score', nilai_maks: 'max_score',
  passed: 'passed', lulus: 'passed',
  correct: 'correct', benar: 'correct',
  wrong: 'wrong', salah: 'wrong',
  empty: 'empty', kosong: 'empty',
  total_questions: 'total_questions', jumlah_soal: 'total_questions', total_soal: 'total_questions',
  payload_json: 'payload_json', data: 'payload_json', data_json: 'payload_json', rincian: 'payload_json',
};
TAB_COL_ALIASES[TABS.AKTIVITAS] = {
  id: 'id',
  user_id: 'user_id', pengguna_id: 'user_id', id_pengguna: 'user_id',
  name: 'name', nama: 'name',
  action: 'action', aksi: 'action', tindakan: 'action',
  detail_json: 'detail_json', detail: 'detail_json', rincian: 'detail_json',
  created_at: 'created_at', dibuat: 'created_at', waktu: 'created_at',
};

function normColKey(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[\s\-]+/g, '_');
}

function canonicalCol(tabName, raw) {
  var k = normColKey(raw);
  var map = TAB_COL_ALIASES[tabName];
  if (map && map[k]) return map[k];
  return k;
}

function isSuperAdminRole(role) {
  var r = String(role || '').toLowerCase().trim().replace(/[\s\-]+/g, '_');
  return r === 'super_admin' || r === 'superadmin' || r === 'admin';
}

function isUserActive(u) {
  if (!u) return false;
  if (u.is_active === undefined || u.is_active === null || String(u.is_active).trim() === '') return true;
  return asBool(u.is_active);
}

function ensureSheetHeaders(sh, tabName) {
  var expected = HEADERS[tabName] || [];
  var lastCol = sh.getLastColumn();
  if (lastCol < 1 || sh.getLastRow() < 1) {
    if (expected.length) {
      sh.getRange(1, 1, 1, expected.length).setValues([expected]);
      sh.setFrozenRows(1);
    }
    return expected.slice();
  }
  var current = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h || '').trim(); });
  var haveCanon = {};
  for (var i = 0; i < current.length; i++) {
    haveCanon[canonicalCol(tabName, current[i])] = true;
  }
  var missing = [];
  for (var j = 0; j < expected.length; j++) {
    if (!haveCanon[expected[j]]) missing.push(expected[j]);
  }
  if (missing.length) {
    sh.getRange(1, current.length + 1, 1, missing.length).setValues([missing]);
    current = current.concat(missing);
  }
  return current;
}

function getSheet(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    var hdr = HEADERS[name] || [];
    if (hdr.length) {
      sh.getRange(1, 1, 1, hdr.length).setValues([hdr]);
      sh.setFrozenRows(1);
    }
  }
  return sh;
}

function readAll(ss, name) {
  if (_sheetCache[name]) return _sheetCache[name].slice();
  var sh = ss.getSheetByName(name);
  if (!sh) return [];
  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 1) {
    _sheetCache[name] = [];
    return [];
  }
  var vals = sh.getRange(1, 1, lastRow, lastCol).getValues();
  var hdr = vals[0].map(function (h) { return String(h || '').trim(); });
  var canonHdr = hdr.map(function (h) { return canonicalCol(name, h); });
  var out = [];
  for (var i = 1; i < vals.length; i++) {
    var row = vals[i];
    var empty = true;
    var obj = { _row: i + 1, _cols: [] };
    for (var c = 0; c < hdr.length; c++) {
      var val = row[c];
      if (val !== '' && val !== null && val !== undefined) empty = false;
      if (val instanceof Date) val = val.toISOString();
      obj._cols.push(val);
      if (hdr[c] && (obj[hdr[c]] === undefined || obj[hdr[c]] === '' || val !== '')) {
        obj[hdr[c]] = val;
      }
      if (canonHdr[c] && (obj[canonHdr[c]] === undefined || obj[canonHdr[c]] === '')) {
        obj[canonHdr[c]] = val;
      }
    }
    if (name === TABS.PENGATURAN && obj.kunci === undefined && obj._cols.length >= 2) {
      obj.kunci = obj._cols[0];
      obj.nilai = obj._cols[1];
    }
    if (name === TABS.PENGGUNA && !obj.password_hash) {
      for (var hc = 0; hc < obj._cols.length; hc++) {
        var cv = String(obj._cols[hc] || '').trim();
        if (cv.length >= 40 && cv.indexOf(' ') === -1 && cv.indexOf('@') === -1 && !/^\d{4}-\d{2}-\d{2}T/.test(cv) && cv !== String(obj.id || '')) {
          obj.password_hash = cv;
          break;
        }
      }
    }
    if (!empty) out.push(obj);
  }
  _sheetCache[name] = out;
  return out.slice();
}

function buildRowValues(tabName, rawHdr, obj) {
  return rawHdr.map(function (rawCol) {
    var canon = canonicalCol(tabName, rawCol);
    var v = obj[canon];
    if (v === undefined && rawCol) v = obj[rawCol];
    return sanitizeCell(v);
  });
}

function appendObj(ss, name, obj) {
  var sh = getSheet(ss, name);
  var rawHdr = ensureSheetHeaders(sh, name);
  var row = buildRowValues(name, rawHdr, obj);
  sh.appendRow(row);
  delete _sheetCache[name];
}

function updateRow(ss, name, rowNum, obj) {
  var sh = getSheet(ss, name);
  var rawHdr = ensureSheetHeaders(sh, name);
  var row = buildRowValues(name, rawHdr, obj);
  sh.getRange(rowNum, 1, 1, rawHdr.length).setValues([row]);
  delete _sheetCache[name];
}

function deleteRows(ss, name, rowNums) {
  var sh = ss.getSheetByName(name);
  if (!sh || !rowNums.length) return;
  rowNums.sort(function (a, b) { return b - a; });
  for (var i = 0; i < rowNums.length; i++) {
    sh.deleteRow(rowNums[i]);
  }
  delete _sheetCache[name];
}

function asBool(v) {
  if (typeof v === 'boolean') return v;
  var s = String(v || '').toUpperCase().trim();
  return s === 'TRUE' || s === '1' || s === 'YA' || s === 'AKTIF';
}

function asNum(v, fallback) {
  if (v === '' || v === null || v === undefined) return fallback;
  var n = Number(v);
  return isNaN(n) ? fallback : n;
}

function getSetting(ss, key, fallback) {
  var rows = readAll(ss, TABS.PENGATURAN);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].kunci) === key) {
      return safeJson(rows[i].nilai, fallback);
    }
  }
  return fallback;
}

function setSetting(ss, key, value) {
  var rows = readAll(ss, TABS.PENGATURAN);
  var str = JSON.stringify(value);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].kunci) === key) {
      updateRow(ss, TABS.PENGATURAN, rows[i]._row, { kunci: key, nilai: str, diubah: nowIso() });
      return;
    }
  }
  appendObj(ss, TABS.PENGATURAN, { kunci: key, nilai: str, diubah: nowIso() });
}

function addAudit(ss, user, action, detail) {
  appendObj(ss, TABS.AKTIVITAS, {
    id: uid('aud'),
    user_id: user ? user.id : '',
    name: user ? user.name : 'Sistem',
    action: action,
    detail_json: JSON.stringify(detail || {}),
    created_at: nowIso(),
  });
}

function isInstalled() {
  try {
    var ss = getSS();
    var required = [TABS.PENGATURAN, TABS.KATEGORI, TABS.SOAL, TABS.PENGGUNA, TABS.PENGERJAAN];
    for (var i = 0; i < required.length; i++) {
      if (!ss.getSheetByName(required[i])) return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

// ---- Fungsi instalasi & keamanan (dijalankan manual dari editor Apps Script) ----

function defaultLearningConfig() {
  var freePlan = {
    code: 'free', name: 'FREE', is_active: true,
    session_questions: 7, wrong_limit: 9, wrong_period: 'hari',
    study_minutes: 45, study_period: 'hari',
    feature_practice: true, feature_exam: false, feature_review: true,
  };
  var premiumPlan = {
    code: 'premium', name: 'PREMIUM', is_active: true,
    session_questions: 100, wrong_limit: 0, wrong_period: 'sesi',
    study_minutes: null, study_period: 'hari',
    feature_practice: true, feature_exam: true, feature_review: true,
  };
  return {
    restriction_enabled: true,
    warn_minutes: 5,
    free: freePlan,
    premium: premiumPlan,
    plans: { free: freePlan, premium: premiumPlan },
    packages: [
      { id: 'pkg-30', name: 'PREMIUM 30 Hari', days: 30, price: 49000 },
      { id: 'pkg-90', name: 'PREMIUM 90 Hari', days: 90, price: 119000 },
    ],
    payment_info: 'Isi nomor rekening tujuan pembayaran melalui Admin > Learning Configuration.',
  };
}

function pasang() {
  clearRequestCache();
  var ss = getSS();
  var tabKeys = Object.keys(TABS);
  for (var i = 0; i < tabKeys.length; i++) {
    getSheet(ss, TABS[tabKeys[i]]);
  }

  // Pastikan folder media & backup tersedia di Google Drive (tidak memblokir pemasangan Sheet bila gagal)
  try {
    var root = getRootFolder();
    var sub = ensureSubfolder(root, 'Jlallah');
    ensureSubfolder(sub, 'Gambar_Soal');
    ensureSubfolder(sub, 'Gambar_Jawaban');
    ensureSubfolder(sub, 'Gambar_Pembahasan');
    ensureSubfolder(sub, 'Bukti_Transfer');
    ensureSubfolder(sub, 'Backup');
  } catch (driveErr) {
    Logger.log('Peringatan folder Drive (dilewati): ' + driveErr);
  }

  // Seed kategori & subkategori awal bila masih kosong
  if (readAll(ss, TABS.KATEGORI).length === 0) {
    var cats = [
      { id: 'cat-twk', code: 'TWK', name: 'Tes Wawasan Kebangsaan', description: 'Nasionalisme, integritas, bela negara, pilar negara, dan bahasa Indonesia.', scoring_type: 'benar_salah', sort_order: 1 },
      { id: 'cat-tiu', code: 'TIU', name: 'Tes Intelegensia Umum', description: 'Kemampuan verbal, numerik, dan penalaran logis.', scoring_type: 'benar_salah', sort_order: 2 },
      { id: 'cat-tkp', code: 'TKP', name: 'Tes Karakteristik Pribadi', description: 'Pelayanan publik, jejaring kerja, sosial budaya, TIK, dan profesionalisme.', scoring_type: 'bobot', sort_order: 3 },
    ];
    for (var c = 0; c < cats.length; c++) appendObj(ss, TABS.KATEGORI, cats[c]);

    var subs = [
      { id: 'sub-twk-1', category_id: 'cat-twk', name: 'Pilar Negara', sort_order: 1 },
      { id: 'sub-twk-2', category_id: 'cat-twk', name: 'Bahasa Indonesia', sort_order: 2 },
      { id: 'sub-twk-3', category_id: 'cat-twk', name: 'Nasionalisme & Bela Negara', sort_order: 3 },
      { id: 'sub-twk-4', category_id: 'cat-twk', name: 'Integritas', sort_order: 4 },
      { id: 'sub-tiu-1', category_id: 'cat-tiu', name: 'Deret & Numerik', sort_order: 1 },
      { id: 'sub-tiu-2', category_id: 'cat-tiu', name: 'Analogi & Verbal', sort_order: 2 },
      { id: 'sub-tiu-3', category_id: 'cat-tiu', name: 'Silogisme & Penalaran Logis', sort_order: 3 },
      { id: 'sub-tkp-1', category_id: 'cat-tkp', name: 'Pelayanan Publik', sort_order: 1 },
      { id: 'sub-tkp-2', category_id: 'cat-tkp', name: 'Profesionalisme', sort_order: 2 },
      { id: 'sub-tkp-3', category_id: 'cat-tkp', name: 'Jejaring & Sosial Budaya', sort_order: 3 },
    ];
    for (var s = 0; s < subs.length; s++) appendObj(ss, TABS.SUBKATEGORI, subs[s]);
  }

  // Seed 30 soal bank soal awal bila masih kosong
  if (readAll(ss, TABS.SOAL).length === 0) {
    var now = nowIso();
    var seedQ = [
      ['TWK-001', 'cat-twk', 'sub-twk-1', 'Rumusan Pancasila yang sah sebagai dasar negara tercantum dalam ...', ['Piagam Jakarta', 'Pembukaan UUD 1945 alinea keempat', 'Batang tubuh UUD 1945 Pasal 1', 'Dekrit Presiden 5 Juli 1959', 'Naskah Proklamasi'], 'B', null, 'Rumusan Pancasila yang sah terdapat pada Pembukaan UUD 1945 alinea keempat, disahkan PPKI pada 18 Agustus 1945.'],
      ['TWK-002', 'cat-twk', 'sub-twk-1', 'Menurut Pasal 1 ayat (2) UUD 1945 hasil perubahan, kedaulatan berada di tangan rakyat dan dilaksanakan ...', ['sepenuhnya oleh MPR', 'oleh Presiden dan DPR', 'menurut Undang-Undang Dasar', 'oleh DPR dan DPD', 'melalui pemilihan umum saja'], 'C', null, 'Sejak perubahan ketiga UUD 1945, kedaulatan rakyat dilaksanakan menurut Undang-Undang Dasar.'],
      ['TWK-003', 'cat-twk', 'sub-twk-1', 'Semboyan "Bhinneka Tunggal Ika" berasal dari kitab ...', ['Negarakertagama karya Mpu Prapanca', 'Sutasoma karya Mpu Tantular', 'Arjunawiwaha karya Mpu Kanwa', 'Bharatayuddha karya Mpu Sedah', 'Pararaton'], 'B', null, 'Semboyan ini dikutip dari kitab Sutasoma karya Mpu Tantular pada masa Majapahit.'],
      ['TWK-004', 'cat-twk', 'sub-twk-3', 'Organisasi pergerakan nasional yang didirikan pada 20 Mei 1908 dan hari lahirnya diperingati sebagai Hari Kebangkitan Nasional adalah ...', ['Sarekat Islam', 'Indische Partij', 'Budi Utomo', 'Muhammadiyah', 'Perhimpunan Indonesia'], 'C', null, 'Budi Utomo didirikan pada 20 Mei 1908 oleh para pelajar STOVIA.'],
      ['TWK-005', 'cat-twk', 'sub-twk-3', 'Kongres Pemuda II yang menghasilkan ikrar Sumpah Pemuda berlangsung pada ...', ['27-28 Oktober 1928', '30 April-2 Mei 1926', '28 Oktober 1945', '17-18 Agustus 1945', '20-21 Mei 1908'], 'A', null, 'Kongres Pemuda II diadakan pada 27-28 Oktober 1928 di Batavia.'],
      ['TWK-006', 'cat-twk', 'sub-twk-3', 'Pasal 27 ayat (3) UUD 1945 mengatur bahwa setiap warga negara ...', ['berhak mendapat pendidikan', 'bebas memeluk agama', 'berhak atas pekerjaan yang layak', 'berhak dan wajib ikut serta dalam upaya pembelaan negara', 'wajib membayar pajak'], 'D', null, 'Pasal 27 ayat (3) menyatakan hak sekaligus kewajiban warga negara dalam upaya pembelaan negara.'],
      ['TWK-007', 'cat-twk', 'sub-twk-3', 'Contoh sikap bela negara yang paling tepat dilakukan pelajar dalam kehidupan sehari-hari adalah ...', ['Membentuk kelompok bersenjata di lingkungan', 'Belajar sungguh-sungguh dan tidak menyebarkan berita bohong', 'Menolak semua produk dan budaya asing', 'Menunggu panggilan wajib militer', 'Mengkritik setiap kebijakan tanpa data'], 'B', null, 'Bela negara dilakukan sesuai peran masing-masing, termasuk belajar sungguh-sungguh dan menjaga ruang informasi.'],
      ['TWK-008', 'cat-twk', 'sub-twk-4', 'Seorang pegawai menolak bingkisan dari penyedia jasa yang sedang mengikuti lelang di kantornya, lalu melaporkannya. Tindakan itu terutama mencerminkan nilai ...', ['toleransi', 'integritas', 'musyawarah', 'efisiensi', 'kesetiakawanan'], 'B', null, 'Menolak dan melaporkan gratifikasi mencerminkan integritas: selaras dengan aturan dan kejujuran.'],
      ['TWK-009', 'cat-twk', 'sub-twk-2', 'Penulisan kata yang seluruhnya baku terdapat pada ...', ['apotik, izin, sistem', 'apotek, ijin, sistem', 'apotek, izin, sistem', 'apotek, izin, sistim', 'apotik, ijin, sistim'], 'C', null, 'Menurut KBBI, bentuk bakunya adalah apotek, izin, dan sistem.'],
      ['TWK-010', 'cat-twk', 'sub-twk-2', 'Kalimat yang efektif di bawah ini adalah ...', ['Para tamu-tamu dipersilakan duduk.', 'Bagi seluruh peserta diharapkan hadir tepat waktu.', 'Karena hujan deras, sehingga rapat ditunda.', 'Rapat ditunda karena hujan deras.', 'Dalam rapat itu membahas anggaran tahunan.'], 'D', null, 'Pilihan D memiliki subjek dan predikat yang jelas serta tidak berlebihan.'],

      ['TIU-001', 'cat-tiu', 'sub-tiu-2', 'PETANI : CANGKUL = NELAYAN : ...', ['Laut', 'Ikan', 'Jala', 'Perahu motor', 'Pantai'], 'C', null, 'Petani memakai cangkul sebagai alat kerja utama; nelayan memakai jala.'],
      ['TIU-002', 'cat-tiu', 'sub-tiu-2', 'Sinonim dari kata MITIGASI adalah ...', ['Penundaan', 'Pengurangan risiko', 'Pemindahan', 'Penyelidikan', 'Penggandaan'], 'B', null, 'Mitigasi berarti upaya mengurangi risiko atau dampak suatu kejadian.'],
      ['TIU-003', 'cat-tiu', 'sub-tiu-3', 'Semua pegawai mengikuti pelatihan.\nSebagian peserta rapat adalah pegawai.\n\nKesimpulan yang tepat adalah ...', ['Semua peserta rapat mengikuti pelatihan', 'Sebagian peserta rapat mengikuti pelatihan', 'Semua yang mengikuti pelatihan adalah pegawai', 'Tidak ada peserta rapat yang mengikuti pelatihan', 'Semua pegawai adalah peserta rapat'], 'B', null, 'Sebagian peserta rapat adalah pegawai, dan semua pegawai mengikuti pelatihan.'],
      ['TIU-004', 'cat-tiu', 'sub-tiu-3', 'Jika hujan turun, maka jalan basah. Kenyataannya, jalan tidak basah.\n\nKesimpulan yang tepat adalah ...', ['Hujan turun', 'Hujan tidak turun', 'Jalan akan basah', 'Hujan turun sebentar', 'Tidak dapat disimpulkan'], 'B', null, 'Modus tollens: jika P maka Q, dan Q salah, maka P juga salah.'],
      ['TIU-005', 'cat-tiu', 'sub-tiu-3', 'Andi lebih tinggi daripada Budi. Cici lebih pendek daripada Budi. Dedi lebih tinggi daripada Andi. Siapa yang paling pendek?', ['Andi', 'Budi', 'Cici', 'Dedi', 'Tidak dapat ditentukan'], 'C', null, 'Urutan dari tertinggi: Dedi, Andi, Budi, Cici. Jadi Cici paling pendek.'],
      ['TIU-006', 'cat-tiu', 'sub-tiu-1', '3, 6, 12, 24, 48, ... Bilangan berikutnya adalah ...', ['60', '72', '84', '96', '108'], 'D', null, 'Setiap bilangan dikalikan 2, sehingga 48 x 2 = 96.'],
      ['TIU-007', 'cat-tiu', 'sub-tiu-1', '2, 3, 5, 8, 12, 17, ... Bilangan berikutnya adalah ...', ['21', '22', '23', '24', '25'], 'C', null, 'Selisihnya bertambah satu: 1, 2, 3, 4, 5, lalu 6. Jadi 17 + 6 = 23.'],
      ['TIU-008', 'cat-tiu', 'sub-tiu-1', 'Hasil dari $\\frac{3}{4} + 0{,}5 \\times \\frac{1}{2}$ adalah ...', ['$\\frac{5}{8}$', '$\\frac{7}{8}$', '1', '$\\frac{9}{8}$', '$\\frac{5}{4}$'], 'C', null, 'Perkalian dulu: 0,5 x 1/2 = 1/4. Lalu 3/4 + 1/4 = 1.'],
      ['TIU-009', 'cat-tiu', 'sub-tiu-1', 'Sebuah kereta menempuh 240 km dalam 3 jam. Dengan kecepatan yang sama, jarak yang ditempuh dalam 5 jam adalah ...', ['320 km', '360 km', '380 km', '400 km', '420 km'], 'D', null, 'Kecepatan = 240 / 3 = 80 km/jam. Dalam 5 jam = 80 x 5 = 400 km.'],
      ['TIU-010', 'cat-tiu', 'sub-tiu-1', 'Harga sebuah tas Rp250.000 mendapat diskon 20%, lalu diskon tambahan 10% dari harga setelah diskon pertama. Harga yang dibayar adalah ...', ['Rp175.000', 'Rp180.000', 'Rp185.000', 'Rp190.000', 'Rp200.000'], 'B', null, 'Setelah diskon 20%: Rp200.000. Setelah diskon 10% lagi: 90% x Rp200.000 = Rp180.000.'],

      ['TKP-001', 'cat-tkp', 'sub-tkp-1', 'Seorang warga lanjut usia kebingungan mengisi formulir digital, sementara antrean di belakangnya panjang. Sikap Anda ...', ['Memintanya pulang dan datang bersama keluarga', 'Membantunya langsung sampai selesai walau antrean berhenti', 'Meminta rekan melayani antrean, lalu mendampingi warga itu mengisi formulir', 'Memintanya menunggu sampai antrean habis', 'Menunjukkan poster petunjuk pengisian'], '', [1, 4, 5, 2, 3], 'Pilihan terbaik memenuhi kebutuhan khusus warga tanpa mengorbankan antrean lain.'],
      ['TKP-002', 'cat-tkp', 'sub-tkp-1', 'Warga menyampaikan keluhan dengan nada tinggi karena berkasnya terlambat selesai. Sikap Anda ...', ['Mendengarkan, meminta maaf atas keterlambatan, lalu mengecek status dan memberi kepastian waktu', 'Menjelaskan bahwa keterlambatan bukan kesalahan Anda', 'Memanggil petugas keamanan', 'Mendengarkan sampai warga itu tenang', 'Mengarahkannya menulis di kotak saran'], '', [5, 3, 1, 4, 2], 'Nilai tertinggi diberikan pada sikap empatik yang menyelesaikan masalah dan memberi kepastian.'],
      ['TKP-003', 'cat-tkp', 'sub-tkp-3', 'Anda ditunjuk memimpin tim dengan anggota dari beberapa bagian yang belum saling mengenal. Langkah pertama Anda ...', ['Langsung membagi tugas agar cepat selesai', 'Mengadakan pertemuan untuk saling mengenal, menyamakan tujuan, dan menyepakati cara kerja', 'Mengerjakan bagian terbesar sendiri', 'Menunggu arahan atasan', 'Membuat grup percakapan dan membagikan jadwal'], '', [3, 5, 1, 2, 4], 'Tujuan dan cara kerja bersama adalah dasar kolaborasi lintas bagian.'],
      ['TKP-004', 'cat-tkp', 'sub-tkp-3', 'Usulan Anda ditolak dalam rapat, dan rapat memilih usulan rekan. Sikap Anda ...', ['Tetap menjalankan usulan sendiri', 'Menerima dengan berat hati dan mengerjakan seperlunya', 'Mendukung keputusan dan menyumbangkan bagian usulan Anda yang masih berguna', 'Menerima keputusan dan menjalankan tugas', 'Meminta rapat diulang'], '', [1, 3, 5, 4, 2], 'Menerima keputusan bersama sambil tetap berkontribusi aktif menunjukkan kerja sama matang.'],
      ['TKP-005', 'cat-tkp', 'sub-tkp-3', 'Anda ditempatkan di daerah dengan adat yang sangat berbeda dari daerah asal Anda. Sikap Anda ...', ['Mengajukan pindah tugas', 'Mempelajari adat setempat dan terlibat dalam kegiatan warga sambil tetap menjalankan tugas', 'Menghormati adat setempat tanpa perlu ikut terlibat', 'Bergaul dengan sesama perantau saja', 'Mengajak warga mengikuti kebiasaan Anda'], '', [1, 5, 4, 3, 2], 'Keterbukaan untuk belajar dan terlibat membuat pelayanan lebih diterima masyarakat.'],
      ['TKP-006', 'cat-tkp', 'sub-tkp-3', 'Dua rekan berselisih karena candaan yang menyinggung suku salah satunya. Sikap Anda ...', ['Membiarkan karena urusan pribadi', 'Ikut membela yang satu suku dengan Anda', 'Mengajak keduanya bicara, menjelaskan dampak candaan itu, dan membantu mereka berdamai', 'Melaporkan keduanya kepada atasan', 'Meminta keduanya berhenti bertengkar'], '', [2, 1, 5, 3, 4], 'Penyelesaian terbaik menyentuh akar masalah dan memulihkan hubungan.'],
      ['TKP-007', 'cat-tkp', 'sub-tkp-2', 'Kantor Anda beralih ke aplikasi persuratan digital. Sebagian rekan senior kesulitan memakainya. Sikap Anda ...', ['Mengerjakan semua surat mereka', 'Membuat panduan singkat dan mendampingi mereka sampai lancar', 'Menyarankan kembali ke cara manual', 'Mempelajari aplikasi untuk keperluan sendiri', 'Menjawab bila mereka bertanya'], '', [3, 5, 1, 2, 4], 'Pendampingan membuat rekan mandiri dan transformasi digital berjalan untuk semua.'],
      ['TKP-008', 'cat-tkp', 'sub-tkp-2', 'Anda menemukan kesalahan hitung pada laporan yang sudah dikirim kepada pimpinan. Tidak ada orang lain yang menyadarinya. Sikap Anda ...', ['Diam karena tidak ada yang tahu', 'Segera melapor, mengirim perbaikan, dan mengecek penyebabnya agar tidak terulang', 'Memperbaikinya pada laporan bulan depan', 'Memperbaiki berkas tanpa memberi tahu', 'Melapor bila pimpinan bertanya'], '', [1, 5, 4, 3, 2], 'Mengakui kesalahan dengan cepat dan mencegahnya terulang adalah wujud tanggung jawab profesional.'],
      ['TKP-009', 'cat-tkp', 'sub-tkp-2', 'Atasan memberi tugas mendesak saat Anda sedang menyelesaikan pekerjaan lain dengan tenggat hari ini. Sikap Anda ...', ['Menolak karena sudah penuh', 'Mengerjakan yang mendesak dan membiarkan yang lama terlambat', 'Menyampaikan kondisi kepada atasan, menyepakati prioritas, lalu menyelesaikan keduanya sesuai urutan', 'Mengerjakan keduanya sekaligus dengan terburu-buru', 'Menyerahkan salah satunya kepada rekan tanpa bicara dengan atasan'], '', [1, 3, 5, 4, 2], 'Prioritas yang disepakati secara terbuka menjaga mutu dan tenggat kedua pekerjaan.'],
      ['TKP-010', 'cat-tkp', 'sub-tkp-2', 'Di grup percakapan kantor, seorang rekan membagikan ajakan yang membenarkan kekerasan terhadap kelompok lain. Sikap Anda ...', ['Keluar dari grup', 'Mengabaikannya', 'Meneruskannya untuk meminta pendapat teman lain', 'Mengingatkan rekan itu secara pribadi, meminta pesannya dihapus, dan melapor sesuai prosedur bila berlanjut', 'Menegurnya di grup dengan keras'], '', [3, 2, 1, 5, 4], 'Pencegahan yang baik menghentikan penyebaran, mengajak bicara, dan memakai jalur resmi bila diperlukan.'],
    ];

    var labels = ['A', 'B', 'C', 'D', 'E'];
    for (var qi = 0; qi < seedQ.length; qi++) {
      var sq = seedQ[qi];
      var qId = uid('q');
      var opts = [];
      for (var oi = 0; oi < sq[4].length; oi++) {
        var lbl = labels[oi];
        var w = sq[6] ? sq[6][oi] : (lbl === sq[5] ? 5 : 0);
        opts.push({ id: qId + '_' + lbl, label: lbl, body: sq[4][oi], mediaId: null, weight: w, isCorrect: sq[6] ? w === 5 : lbl === sq[5] });
      }
      appendObj(ss, TABS.SOAL, {
        id: qId,
        sidik: sha256(sq[1] + '|' + sq[3].toLowerCase().trim()),
        code: sq[0],
        category_id: sq[1],
        subcategory_id: sq[2],
        type: 'teks',
        body: sq[3],
        options_json: JSON.stringify(opts),
        answer: sq[5] || 'E',
        explanation: sq[7],
        question_media_json: '[]',
        explanation_media_json: '[]',
        difficulty: 'sedang',
        status: 'terbit',
        created_at: now,
        updated_at: now,
      });
    }
  }

  // Seed 1 simulasi awal bila kosong
  if (readAll(ss, TABS.UJIAN).length === 0) {
    appendObj(ss, TABS.UJIAN, {
      id: 'exam-skd-awal',
      title: 'Simulasi Mini SKD CPNS',
      description: 'Simulasi latihan 30 soal TWK, TIU, dan TKP dengan batas waktu dan pembahasan lengkap.',
      duration_minutes: 30,
      status: 'terbit',
      pick_mode: 'acak',
      shuffle_questions: true,
      shuffle_options: true,
      allow_resume: true,
      max_attempts: 0,
      review_mode: 'langsung',
      opens_at: '',
      closes_at: '',
      sections_json: JSON.stringify([
        { category_id: 'cat-twk', code: 'TWK', count: 10, passing: 25 },
        { category_id: 'cat-tiu', code: 'TIU', count: 10, passing: 25 },
        { category_id: 'cat-tkp', code: 'TKP', count: 10, passing: 35 },
      ]),
      manual_ids_json: '[]',
      created_at: nowIso(),
    });
  }

  if (!getSetting(ss, 'learning_config', null)) {
    setSetting(ss, 'learning_config', defaultLearningConfig());
  }
  if (getSetting(ss, 'registration_open', null) === null) {
    setSetting(ss, 'registration_open', true);
  }
  setSetting(ss, 'terpasang', true);
  getSecret();

  // Hapus tab bawaan Sheet1 bila sudah ada tab Jlallah
  var s1 = ss.getSheetByName('Sheet1');
  if (s1 && ss.getSheets().length > 1) {
    try { ss.deleteSheet(s1); } catch (e) {}
  }

  Logger.log('Pemasangan Jlallah selesai. Spreadsheet: ' + ss.getUrl());
  return { ok: true, spreadsheetUrl: ss.getUrl() };
}

function ensureInstalled() {
  if (isInstalled()) return true;
  var lock = LockService.getScriptLock();
  if (lock.tryLock(25000)) {
    try {
      clearRequestCache();
      if (!isInstalled()) pasang();
    } finally {
      lock.releaseLock();
    }
  }
  return isInstalled();
}

function kunciAkses() {
  var ss = getSS();
  DriveApp.getFileById(ss.getId()).setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  getRootFolder().setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  Logger.log('Akses Google Sheet dan Folder Drive berhasil dikunci (Private).');
  return { ok: true };
}

// ---- HTTP Entrypoints ----

function doGet() {
  clearRequestCache();
  try {
    var ready = ensureInstalled();
    return jsonOut({
      ok: ready,
      aplikasi: 'Jlallah',
      terpasang: ready,
      versi: 10,
      masalah: ready ? null : 'Gagal memasang tabel di Google Sheet.',
    });
  } catch (err) {
    return jsonOut({
      ok: false,
      aplikasi: 'Jlallah',
      terpasang: false,
      versi: 10,
      masalah: String(err && err.message ? err.message : err),
    });
  }
}

function doPost(e) {
  clearRequestCache();
  var lock = null;
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOut({ ok: false, status: 400, code: 'bad_request', message: 'Permintaan kosong.' });
    }
    var req = JSON.parse(e.postData.contents);
    var method = String(req.m || 'GET').toUpperCase();
    var rawPath = String(req.p || '/');
    var body = req.b || {};
    var token = req.t || '';

    if (method !== 'GET') {
      lock = LockService.getScriptLock();
      if (!lock.tryLock(25000)) {
        return jsonOut({ ok: false, status: 503, code: 'busy', message: 'Server sedang sibuk. Coba sesaat lagi.' });
      }
    }

    var ss = getSS();
    if (!isInstalled()) {
      if (lock) {
        pasang();
      } else {
        ensureInstalled();
      }
      ss = getSS();
    }

    var parsed = parsePath(rawPath);
    var result = dispatch(ss, method, parsed.path, parsed.query, body, token);
    return jsonOut({ ok: true, data: result });
  } catch (err) {
    var status = (err && err.status) || 500;
    var code = (err && err.code) || 'error';
    var msg = (err && err.message) ? String(err.message) : String(err);
    return jsonOut({ ok: false, status: status, code: code, message: msg });
  } finally {
    if (lock) {
      try { lock.releaseLock(); } catch (e2) {}
    }
  }
}

function apiError(status, message, code) {
  var e = new Error(message);
  e.status = status;
  e.code = code || 'error';
  return e;
}

function parsePath(raw) {
  var qIdx = raw.indexOf('?');
  var path = qIdx === -1 ? raw : raw.slice(0, qIdx);
  var query = {};
  if (qIdx !== -1) {
    var qs = raw.slice(qIdx + 1).split('&');
    for (var i = 0; i < qs.length; i++) {
      if (!qs[i]) continue;
      var kv = qs[i].split('=');
      query[decodeURIComponent(kv[0])] = decodeURIComponent((kv[1] || '').replace(/\+/g, ' '));
    }
  }
  return { path: path, query: query };
}

// ---- Domain Helpers ----

function loadCategories(ss) {
  var cats = readAll(ss, TABS.KATEGORI);
  var subs = readAll(ss, TABS.SUBKATEGORI);
  var qs = readAll(ss, TABS.SOAL).filter(function (q) { return String(q.status) === 'terbit'; });
  cats.sort(function (a, b) { return asNum(a.sort_order, 0) - asNum(b.sort_order, 0); });
  return cats.map(function (c) {
    var cSubs = subs.filter(function (s) { return s.category_id === c.id; });
    cSubs.sort(function (a, b) { return asNum(a.sort_order, 0) - asNum(b.sort_order, 0); });
    return {
      id: c.id,
      code: String(c.code || c.id || ''),
      name: String(c.name || c.code || c.id || ''),
      description: String(c.description || ''),
      scoring_type: String(c.scoring_type || 'benar_salah'),
      sort_order: asNum(c.sort_order, 0),
      question_count: qs.filter(function (q) { return q.category_id === c.id; }).length,
      subcategories: cSubs.map(function (s) {
        return {
          id: s.id,
          category_id: c.id,
          name: String(s.name || s.id || ''),
          sort_order: asNum(s.sort_order, 0),
          question_count: qs.filter(function (q) { return q.subcategory_id === s.id; }).length,
        };
      }),
    };
  });
}

function normalizeLearningConfig(raw) {
  var def = defaultLearningConfig();
  var src = raw || {};
  var freePlan = Object.assign({}, def.free, (src.plans && src.plans.free) || {}, src.free || {});
  var premiumPlan = Object.assign({}, def.premium, (src.plans && src.plans.premium) || {}, src.premium || {});
  return {
    restriction_enabled: src.restriction_enabled !== undefined ? !!src.restriction_enabled : true,
    warn_minutes: src.warn_minutes !== undefined && src.warn_minutes !== null ? asNum(src.warn_minutes, 5) : 5,
    free: freePlan,
    premium: premiumPlan,
    plans: { free: freePlan, premium: premiumPlan },
    packages: Array.isArray(src.packages) ? src.packages : def.packages,
    payment_info: src.payment_info !== undefined ? String(src.payment_info) : def.payment_info,
  };
}

function getLearningConfig(ss) {
  return normalizeLearningConfig(getSetting(ss, 'learning_config', defaultLearningConfig()));
}

function effectivePlan(user) {
  if (isSuperAdminRole(user.role)) return 'premium';
  if (user.plan === 'premium' && user.premium_until && new Date(user.premium_until).getTime() > Date.now()) {
    return 'premium';
  }
  return 'free';
}

function computeAccess(ss, user) {
  var cfg = getLearningConfig(ss);
  var exempt = isSuperAdminRole(user.role);
  var planCode = effectivePlan(user);
  var plan = cfg.plans[planCode] || cfg.plans.free;
  var resetAt = user.reset_at ? new Date(user.reset_at).getTime() : 0;
  var today = wibDayKey();

  var attempts = readAll(ss, TABS.PENGERJAAN).filter(function (a) {
    if (a.user_id !== user.id || a.status !== 'selesai') return false;
    var fin = a.finished_at ? new Date(a.finished_at).getTime() : 0;
    return fin >= resetAt;
  });

  var studyUsedMs = 0;
  var wrongUsed = 0;
  for (var i = 0; i < attempts.length; i++) {
    var a = attempts[i];
    var sameDay = wibDayKey(a.finished_at) === today;
    if (plan.study_period === 'akun' || (plan.study_period === 'hari' && sameDay)) {
      studyUsedMs += asNum(a.duration_ms, 0);
    }
    if (a.mode === 'latihan') {
      if (plan.wrong_period === 'akun' || (plan.wrong_period === 'hari' && sameDay)) {
        wrongUsed += asNum(a.wrong, 0);
      }
    }
  }

  var studyLimitMs = (!exempt && plan.study_minutes) ? Number(plan.study_minutes) * 60000 : null;
  var wrongLimit = (!exempt && plan.wrong_limit) ? Number(plan.wrong_limit) : null;
  var studyRemainingMs = studyLimitMs === null ? null : Math.max(0, studyLimitMs - studyUsedMs);
  var wrongRemaining = wrongLimit === null ? null : Math.max(0, wrongLimit - wrongUsed);
  var locked = (!exempt && !plan.is_active) ||
    (studyRemainingMs !== null && studyRemainingMs <= 0) ||
    (wrongRemaining !== null && wrongRemaining <= 0);

  return {
    plan: planCode,
    planName: plan.name,
    exempt: exempt,
    locked: locked,
    message: locked ? 'Batas belajar untuk paket ' + plan.name + ' telah tercapai.' : null,
    premiumUntil: planCode === 'premium' && !exempt ? (user.premium_until || null) : null,
    sessionQuestions: exempt ? 100 : asNum(plan.session_questions, 7),
    wrongLimit: wrongLimit,
    wrongRemaining: wrongRemaining,
    wrongPeriod: plan.wrong_period || 'hari',
    studyLimitMs: studyLimitMs,
    studyRemainingMs: studyRemainingMs,
    studyUsedMs: studyUsedMs,
    studyPeriod: plan.study_period || 'hari',
    features: {
      practice: exempt ? true : !!plan.feature_practice,
      exam: exempt ? true : !!plan.feature_exam,
      review: exempt ? true : !!plan.feature_review,
    },
  };
}

function computeStats(ss, userId) {
  var cats = readAll(ss, TABS.KATEGORI);
  var done = readAll(ss, TABS.PENGERJAAN).filter(function (a) { return a.user_id === userId && a.status === 'selesai'; });
  var totals = { attempts: done.length, exams: 0, answered: 0, correct: 0, wrong: 0, duration_ms: 0, avg_time_ms: 0, best: 0 };
  var catMap = {};
  for (var c = 0; c < cats.length; c++) {
    catMap[cats[c].id] = { code: cats[c].code, score: 0, max: 0, ms: 0, total: 0 };
  }
  var subAgg = {};
  var trend = [];
  for (var i = 0; i < done.length; i++) {
    var a = done[i];
    var p = safeJson(a.payload_json, {});
    if (a.mode === 'ujian') {
      totals.exams++;
      if (asNum(a.total_score, 0) > totals.best) totals.best = asNum(a.total_score, 0);
    }
    var ans = asNum(a.total_questions, 0) - asNum(a.empty, 0);
    totals.answered += Math.max(0, ans);
    totals.correct += asNum(a.correct, 0);
    totals.wrong += asNum(a.wrong, 0);
    totals.duration_ms += asNum(a.duration_ms, 0);
    var maxS = asNum(a.max_score, 0);
    trend.push({ label: '#' + (i + 1), rate: maxS ? asNum(a.total_score, 0) / maxS : 0, score: asNum(a.total_score, 0), max: maxS, title: a.title });
    var secs = p.sections || [];
    for (var si = 0; si < secs.length; si++) {
      var s = secs[si];
      if (!catMap[s.categoryId]) catMap[s.categoryId] = { code: s.code, score: 0, max: 0, ms: 0, total: 0 };
      catMap[s.categoryId].score += s.score || 0;
      catMap[s.categoryId].max += s.max || 0;
      catMap[s.categoryId].ms += s.ms || 0;
      catMap[s.categoryId].total += s.total || 0;
      var subs = s.subs || [];
      for (var k = 0; k < subs.length; k++) {
        var sb = subs[k];
        if (!sb.id || sb.id === 'umum') continue;
        if (!subAgg[sb.id]) subAgg[sb.id] = { subcategoryId: sb.id, categoryId: s.categoryId, code: s.code, name: sb.name, total: 0, score: 0, max: 0 };
        subAgg[sb.id].total += sb.total || 0;
        subAgg[sb.id].score += sb.score || 0;
        subAgg[sb.id].max += sb.max || 0;
      }
    }
  }
  totals.avg_time_ms = totals.answered ? Math.round(totals.duration_ms / totals.answered) : 0;
  var categories = Object.keys(catMap).map(function (id) {
    var x = catMap[id];
    return { code: x.code, rate: x.max ? x.score / x.max : 0, avgMs: x.total ? Math.round(x.ms / x.total) : 0 };
  });
  var recs = Object.keys(subAgg).map(function (k) {
    var r = subAgg[k];
    r.rate = r.max ? r.score / r.max : 0;
    return r;
  }).filter(function (r) { return r.total >= 3 && r.rate < 0.8; }).sort(function (a, b) { return a.rate - b.rate; }).slice(0, 5);

  var insights = [];
  if (done.length === 0) {
    insights.push({ kind: 'info', text: 'Belum ada pengerjaan selesai. Mulai latihan pertama untuk melihat analisis nilai.' });
  } else {
    insights.push({ kind: 'baik', text: 'Anda telah menyelesaikan ' + done.length + ' sesi latihan/simulasi.' });
    if (recs.length) {
      insights.push({ kind: 'perhatian', text: 'Fokuskan latihan pada subkategori ' + recs[0].name + ' (' + recs[0].code + ').' });
    }
  }
  return { totals: totals, trend: trend.slice(-15), categories: categories, insights: insights, recommendations: recs };
}

function shuffleArr(arr) {
  var a = arr.slice();
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function scoreAttempt(ss, attRow, reason) {
  if (attRow.status === 'selesai') return safeJson(attRow.payload_json, {});
  var payload = safeJson(attRow.payload_json, {});
  var cats = readAll(ss, TABS.KATEGORI);
  var subs = readAll(ss, TABS.SUBKATEGORI);
  var qs = readAll(ss, TABS.SOAL);
  var catById = {}, subById = {}, qById = {};
  for (var i = 0; i < cats.length; i++) catById[cats[i].id] = cats[i];
  for (var j = 0; j < subs.length; j++) subById[subs[j].id] = subs[j].name;
  for (var k = 0; k < qs.length; k++) qById[qs[k].id] = qs[k];

  var items = payload.items || [];
  var times = payload.times || {};
  var examSections = payload.examSections || [];
  var totalScore = 0, maxScore = 0, correct = 0, wrong = 0, empty = 0, answered = 0, totalMs = 0;
  var peta = [];
  var fastest = null, slowest = null;
  var secMap = {};

  for (var idx = 0; idx < items.length; idx++) {
    var it = items[idx];
    var q = qById[it.questionId];
    if (!q) continue;
    var opts = safeJson(q.options_json, []);
    var cat = catById[q.category_id] || { id: q.category_id, code: 'UMUM', scoring_type: 'benar_salah' };
    var isBobot = String(cat.scoring_type) === 'bobot';
    var qMax = 5;
    for (var oi = 0; oi < opts.length; oi++) {
      if (asNum(opts[oi].weight, 0) > qMax) qMax = asNum(opts[oi].weight, 0);
    }
    var chosen = null;
    for (var ci = 0; ci < opts.length; ci++) {
      if (opts[ci].id === it.optionId) { chosen = opts[ci]; break; }
    }
    var score = chosen ? asNum(chosen.weight, chosen.isCorrect ? 5 : 0) : 0;
    var petaStatus = !chosen ? 'kosong' : (isBobot ? (score === qMax ? 'benar' : 'sebagian') : (chosen.isCorrect ? 'benar' : 'salah'));
    var ms = Math.max(1000, asNum(times[q.id], 5000));
    totalScore += score;
    maxScore += qMax;
    totalMs += ms;
    if (!chosen) empty++;
    else {
      answered++;
      if (chosen.isCorrect || (isBobot && score === qMax)) correct++;
      else wrong++;
    }
    it.score = score;
    it.maxScore = qMax;
    it.status = petaStatus === 'sebagian' ? 'benar' : petaStatus;
    it.timeMs = ms;
    peta.push({ s: petaStatus, ms: ms });
    if (!fastest || ms < fastest.ms) fastest = { position: idx + 1, ms: ms };
    if (!slowest || ms > slowest.ms) slowest = { position: idx + 1, ms: ms };

    if (!secMap[cat.id]) {
      var exSec = null;
      for (var es = 0; es < examSections.length; es++) {
        if (examSections[es].category_id === cat.id) { exSec = examSections[es]; break; }
      }
      secMap[cat.id] = {
        categoryId: cat.id, code: cat.code, scoringType: cat.scoring_type,
        score: 0, max: 0, total: 0, ms: 0,
        passing: exSec && exSec.passing !== null && exSec.passing !== undefined ? Number(exSec.passing) : null,
        subsMap: {},
      };
    }
    var sec = secMap[cat.id];
    sec.score += score; sec.max += qMax; sec.total += 1; sec.ms += ms;
    var sid = q.subcategory_id || 'umum';
    if (!sec.subsMap[sid]) sec.subsMap[sid] = { id: sid, name: subById[sid] || cat.code, total: 0, score: 0, max: 0, ms: 0 };
    sec.subsMap[sid].total += 1; sec.subsMap[sid].score += score; sec.subsMap[sid].max += qMax; sec.subsMap[sid].ms += ms;
  }

  var sections = Object.keys(secMap).map(function (id) {
    var s = secMap[id];
    return {
      categoryId: s.categoryId, code: s.code, scoringType: s.scoringType,
      score: s.score, max: s.max, total: s.total, ms: s.ms,
      passing: s.passing,
      passed: s.passing === null ? null : s.score >= s.passing,
      subs: Object.keys(s.subsMap).map(function (sk) { return s.subsMap[sk]; }),
    };
  });
  var hasPassing = sections.some(function (s) { return s.passing !== null; });
  var passed = hasPassing ? sections.every(function (s) { return s.passing === null || s.passed; }) : null;
  var finishedAt = nowIso();

  payload.items = items;
  payload.sections = sections;
  payload.peta = peta;
  payload.fastest = fastest;
  payload.slowest = slowest;
  payload.answered = answered;
  payload.avgTimeMs = items.length ? Math.round(totalMs / items.length) : 0;

  attRow.status = 'selesai';
  attRow.finish_reason = reason || 'selesai';
  attRow.finished_at = finishedAt;
  attRow.duration_ms = totalMs;
  attRow.total_score = totalScore;
  attRow.max_score = maxScore;
  attRow.passed = passed === null ? '' : passed;
  attRow.correct = correct;
  attRow.wrong = wrong;
  attRow.empty = empty;
  attRow.total_questions = items.length;
  attRow.payload_json = JSON.stringify(payload);
  updateRow(ss, TABS.PENGERJAAN, attRow._row, attRow);
  return payload;
}

function attemptSummary(a) {
  return {
    id: a.id, title: a.title, mode: a.mode, status: a.status,
    total_score: asNum(a.total_score, 0), max_score: asNum(a.max_score, 0),
    passed: a.passed === '' || a.passed === null || a.passed === undefined ? null : asBool(a.passed),
    started_at: a.started_at, finished_at: a.finished_at || null,
  };
}

function buildQuestionFromDraft(ss, draft, existing) {
  var cats = readAll(ss, TABS.KATEGORI);
  var cat = null;
  var catKey = String(draft.category || draft.categoryId || '').trim().toLowerCase();
  for (var i = 0; i < cats.length; i++) {
    if (cats[i].id === draft.categoryId || String(cats[i].code).toLowerCase() === catKey || String(cats[i].name).toLowerCase() === catKey) {
      cat = cats[i]; break;
    }
  }
  if (!cat) throw apiError(400, 'Kategori tidak ditemukan.');
  var subs = readAll(ss, TABS.SUBKATEGORI).filter(function (s) { return s.category_id === cat.id; });
  var subId = '';
  var subKey = String(draft.subcategory || draft.subcategoryId || '').trim().toLowerCase();
  if (subKey) {
    for (var si = 0; si < subs.length; si++) {
      if (subs[si].id === draft.subcategoryId || String(subs[si].name).toLowerCase() === subKey) {
        subId = subs[si].id; break;
      }
    }
  }
  var qId = existing ? existing.id : uid('q');
  var isBobot = String(cat.scoring_type) === 'bobot';
  var ans = String(draft.answer || '').trim().toUpperCase();
  var rawOpts = Array.isArray(draft.options) ? draft.options : [];
  var maxW = 0;
  for (var oi = 0; oi < rawOpts.length; oi++) {
    if (asNum(rawOpts[oi].weight, 0) > maxW) maxW = asNum(rawOpts[oi].weight, 0);
  }
  var opts = rawOpts.map(function (o, idx) {
    var lbl = String(o.label || 'ABCDE'[idx] || 'A').toUpperCase();
    var w = isBobot ? asNum(o.weight, 0) : (lbl === ans ? 5 : 0);
    return {
      id: o.id || (qId + '_' + lbl),
      label: lbl,
      body: String(o.body || ''),
      mediaId: o.mediaId || null,
      weight: w,
      isCorrect: isBobot ? (maxW > 0 && w === maxW) : (lbl === ans),
    };
  });
  var code = String(draft.code || '').trim().toUpperCase() || (cat.code + '-' + String(Date.now()).slice(-5));
  var bodyText = String(draft.body || '').trim();
  return {
    id: qId,
    sidik: sha256(cat.id + '|' + bodyText.toLowerCase()),
    code: code,
    category_id: cat.id,
    subcategory_id: subId,
    type: String(draft.type || 'teks'),
    body: bodyText,
    options_json: JSON.stringify(opts),
    answer: ans,
    explanation: String(draft.explanation || ''),
    question_media_json: JSON.stringify(draft.questionMedia || draft.media || []),
    explanation_media_json: JSON.stringify(draft.explanationMedia || []),
    difficulty: String(draft.difficulty || 'sedang'),
    status: String(draft.status || 'draf'),
    created_at: existing ? existing.created_at : nowIso(),
    updated_at: nowIso(),
  };
}

function getUserSeenOrder(ss, userId) {
  var atts = readAll(ss, TABS.PENGERJAAN).filter(function (a) { return a.user_id === userId; });
  var seen = {};
  for (var i = 0; i < atts.length; i++) {
    var p = safeJson(atts[i].payload_json, {});
    var items = p.items || [];
    for (var j = 0; j < items.length; j++) {
      var qid = items[j].questionId;
      if (qid) seen[qid] = (seen[qid] || 0) + 1;
    }
  }
  return seen;
}

function pickUnseenFirst(pool, seenMap, count) {
  var buckets = {};
  for (var i = 0; i < pool.length; i++) {
    var c = seenMap[pool[i].id] || 0;
    if (!buckets[c]) buckets[c] = [];
    buckets[c].push(pool[i]);
  }
  var keys = Object.keys(buckets).map(Number).sort(function (a, b) { return a - b; });
  var out = [];
  for (var k = 0; k < keys.length && out.length < count; k++) {
    var sh = shuffleArr(buckets[keys[k]]);
    for (var j = 0; j < sh.length && out.length < count; j++) out.push(sh[j]);
  }
  return shuffleArr(out);
}

function buildShuffledOptionOrder(q, shouldShuffle) {
  var opts = safeJson(q.options_json, []);
  var ids = opts.map(function (o) { return o.id; });
  return shouldShuffle ? shuffleArr(ids) : ids;
}

function applyOptionOrder(opts, optionOrder) {
  var labels = ['A', 'B', 'C', 'D', 'E'];
  var ordered = opts;
  if (Array.isArray(optionOrder) && optionOrder.length) {
    var byId = {};
    for (var i = 0; i < opts.length; i++) byId[opts[i].id] = opts[i];
    var list = [];
    for (var j = 0; j < optionOrder.length; j++) {
      if (byId[optionOrder[j]]) list.push(byId[optionOrder[j]]);
    }
    for (var k = 0; k < opts.length; k++) {
      if (list.indexOf(opts[k]) === -1) list.push(opts[k]);
    }
    ordered = list;
  }
  return ordered.map(function (o, idx) {
    return {
      id: o.id,
      label: labels[idx] || o.label,
      body: o.body,
      weight: asNum(o.weight, 0),
      isCorrect: !!o.isCorrect,
      mediaId: o.mediaId || null,
    };
  });
}

function pickDemoQuestions(ss, excludeIds, limit) {
  var cats = readAll(ss, TABS.KATEGORI);
  var catCode = {};
  for (var c = 0; c < cats.length; c++) catCode[cats[c].id] = String(cats[c].code || 'TWK').toUpperCase();
  var exSet = {};
  for (var e = 0; e < (excludeIds || []).length; e++) exSet[excludeIds[e]] = true;
  var all = readAll(ss, TABS.SOAL).filter(function (q) {
    if (q.status !== 'terbit' || !String(q.body || '').trim()) return false;
    var qm = safeJson(q.question_media_json, []);
    if (qm.length > 0) return false;
    var opts = safeJson(q.options_json, []);
    if (opts.length < 2) return false;
    for (var oi = 0; oi < opts.length; oi++) {
      if (!String(opts[oi].body || '').trim() || opts[oi].mediaId) return false;
    }
    return true;
  });
  var fresh = all.filter(function (q) { return !exSet[q.id]; });
  var source = fresh.length >= 5 ? fresh : all;
  var chosen = shuffleArr(source).slice(0, limit || 30);
  return chosen.map(function (q) {
    var opts = safeJson(q.options_json, []);
    var bestIdx = 0;
    var bestW = -1;
    for (var i = 0; i < opts.length; i++) {
      if (opts[i].isCorrect) { bestIdx = i; break; }
      var w = asNum(opts[i].weight, 0);
      if (w > bestW) { bestW = w; bestIdx = i; }
    }
    return {
      id: q.id,
      c: catCode[q.category_id] || 'TWK',
      q: String(q.body),
      o: opts.map(function (o) { return String(o.body || ''); }),
      k: bestIdx,
    };
  });
}

// ---- Router utama ----

function dispatch(ss, method, path, query, body, token) {
  var users = readAll(ss, TABS.PENGGUNA);
  var hasAdmin = users.some(function (u) { return isSuperAdminRole(u.role) && isUserActive(u); });

  // Publik
  if (method === 'GET' && path === '/awal') {
    return {
      needsSetup: !hasAdmin,
      registrationOpen: !!getSetting(ss, 'registration_open', true),
      items: loadCategories(ss),
      demoQuestions: pickDemoQuestions(ss, [], 30),
    };
  }
  if (method === 'GET' && path === '/demo-questions') {
    var exRaw = String(query.exclude || '');
    var exIds = exRaw ? exRaw.split(',').filter(Boolean) : [];
    return { items: pickDemoQuestions(ss, exIds, 30) };
  }
  if (method === 'GET' && path === '/auth/status') {
    return {
      needsSetup: !hasAdmin,
      setupKeyRequired: !!SETUP_KEY,
      registrationOpen: !!getSetting(ss, 'registration_open', true),
    };
  }
  if (method === 'GET' && path === '/categories') {
    return { items: loadCategories(ss) };
  }
  if (method === 'POST' && path === '/auth/setup') {
    if (hasAdmin) throw apiError(409, 'Super Admin sudah ada.');
    if (SETUP_KEY && String(body.setupKey || '') !== SETUP_KEY) throw apiError(403, 'Kunci setup salah.');
    var sEmail = String(body.email || '').trim().toLowerCase();
    var sName = String(body.name || 'Super Admin').trim();
    if (!sEmail || !body.password) throw apiError(400, 'Nama, email, dan kata sandi wajib diisi.');
    var sSalt = uid('salt');
    var admin = {
      id: uid('usr'), name: sName, email: sEmail,
      password_hash: hashStoredPassword(sSalt, body.password), salt: sSalt,
      role: 'super_admin', is_active: true, plan: 'premium', premium_until: '',
      reset_at: '', last_login_at: nowIso(), created_at: nowIso(),
    };
    appendObj(ss, TABS.PENGGUNA, admin);
    addAudit(ss, admin, 'setup.super_admin', { email: sEmail });
    return { accessToken: signToken(admin.id, admin.role), user: { id: admin.id, name: admin.name, email: admin.email, role: admin.role } };
  }
  if (method === 'POST' && path === '/auth/register') {
    if (!getSetting(ss, 'registration_open', true)) throw apiError(403, 'Pendaftaran sedang ditutup oleh admin.');
    var rEmail = String(body.email || '').trim().toLowerCase();
    var rName = String(body.name || '').trim();
    if (!rEmail || !rName || !body.password) throw apiError(400, 'Nama, email, dan kata sandi wajib diisi.');
    if (users.some(function (u) { return String(u.email).toLowerCase() === rEmail; })) throw apiError(409, 'Email sudah terdaftar.');
    var rSalt = uid('salt');
    var newU = {
      id: uid('usr'), name: rName, email: rEmail,
      password_hash: hashStoredPassword(rSalt, body.password), salt: rSalt,
      role: 'user', is_active: true, plan: 'free', premium_until: '',
      reset_at: '', last_login_at: nowIso(), created_at: nowIso(),
    };
    appendObj(ss, TABS.PENGGUNA, newU);
    addAudit(ss, newU, 'auth.register', { email: rEmail });
    return { accessToken: signToken(newU.id, newU.role), user: { id: newU.id, name: newU.name, email: newU.email, role: newU.role } };
  }
  if (method === 'POST' && path === '/auth/login') {
    var lEmail = String(body.email || '').trim().toLowerCase();
    var found = null;
    for (var i = 0; i < users.length; i++) {
      if (String(users[i].email).toLowerCase() === lEmail) {
        if (!found || isUserActive(users[i])) found = users[i];
        if (isUserActive(users[i])) break;
      }
    }
    if (!found || !verifyStoredPassword(found, body.password)) {
      throw apiError(401, 'Email atau kata sandi salah.');
    }
    if (!isUserActive(found)) throw apiError(403, 'Akun dinonaktifkan oleh admin.');
    if (!found.id) found.id = uid('usr');
    found.last_login_at = nowIso();
    updateRow(ss, TABS.PENGGUNA, found._row, found);
    addAudit(ss, found, 'auth.login', { email: lEmail });
    var foundRole = isSuperAdminRole(found.role) ? 'super_admin' : (found.role || 'user');
    return { accessToken: signToken(found.id, foundRole, found.email), user: { id: String(found.id), name: found.name, email: found.email, role: foundRole } };
  }

  // Media (boleh diakses publik/terautentikasi untuk menampilkan gambar soal & jawaban dari Drive)
  var mMedia = path.match(/^\/media\/([^/]+)$/);
  if (method === 'GET' && mMedia) {
    var f = DriveApp.getFileById(mMedia[1]);
    var blob = f.getBlob();
    return { mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
  }

  // Autentikasi wajib
  var tok = verifyToken(token);
  if (!tok) throw apiError(401, 'Sesi berakhir. Silakan masuk kembali.', 'unauthorized');
  var me = null;
  for (var ui = 0; ui < users.length; ui++) {
    if ((tok.uid && String(users[ui].id) === String(tok.uid)) || (tok.email && String(users[ui].email).trim().toLowerCase() === tok.email)) {
      if (!me || isUserActive(users[ui])) me = users[ui];
      if (isUserActive(users[ui])) break;
    }
  }
  if (!me || !isUserActive(me)) throw apiError(401, 'Akun tidak aktif.', 'unauthorized');
  var meRole = isSuperAdminRole(me.role) ? 'super_admin' : (me.role || 'user');

  if (method === 'GET' && path === '/auth/me') {
    return { user: { id: me.id, name: me.name, email: me.email, role: meRole } };
  }
  if (method === 'PATCH' && path === '/auth/me') {
    if (body.name) me.name = String(body.name).trim();
    updateRow(ss, TABS.PENGGUNA, me._row, me);
    return { user: { id: me.id, name: me.name, email: me.email, role: meRole } };
  }
  if (method === 'POST' && path === '/auth/change-password') {
    if (!verifyStoredPassword(me, body.currentPassword)) {
      throw apiError(400, 'Kata sandi lama salah.');
    }
    var nSalt = uid('salt');
    me.salt = nSalt;
    me.password_hash = hashStoredPassword(nSalt, body.newPassword);
    updateRow(ss, TABS.PENGGUNA, me._row, me);
    addAudit(ss, me, 'auth.change_password', {});
    return { ok: true };
  }

  // Peserta
  if (method === 'GET' && path === '/me/access') {
    return computeAccess(ss, me);
  }
  if (method === 'GET' && path === '/me/home') {
    var myAtts = readAll(ss, TABS.PENGERJAAN).filter(function (a) { return a.user_id === me.id; }).reverse();
    return {
      access: computeAccess(ss, me),
      stats: computeStats(ss, me.id),
      recent: myAtts.slice(0, 5).map(attemptSummary),
    };
  }
  if (method === 'GET' && path === '/attempts') {
    var page = Math.max(1, asNum(query.page, 1));
    var limit = 20;
    var allMine = readAll(ss, TABS.PENGERJAAN).filter(function (a) { return a.user_id === me.id; }).reverse().map(attemptSummary);
    return { items: allMine.slice((page - 1) * limit, page * limit), total: allMine.length, page: page, pages: Math.max(1, Math.ceil(allMine.length / limit)), limit: limit };
  }
  if (method === 'GET' && path === '/exams') {
    var allEx = readAll(ss, TABS.UJIAN).filter(function (e) { return e.status === 'terbit'; });
    var myA = readAll(ss, TABS.PENGERJAAN).filter(function (a) { return a.user_id === me.id; });
    var pubQs = readAll(ss, TABS.SOAL).filter(function (q) { return q.status === 'terbit'; });
    var catByIdEx = {};
    readAll(ss, TABS.KATEGORI).forEach(function (c) { catByIdEx[c.id] = c.code; });
    return {
      access: computeAccess(ss, me),
      items: allEx.map(function (e) {
        var rawSecs = safeJson(e.sections_json, []);
        var secs = rawSecs.map(function (s) {
          var cid = s.category_id || s.categoryId || '';
          var cnt = asNum(s.count !== undefined ? s.count : s.question_count, 0);
          var passVal = s.passing !== undefined ? s.passing : (s.passing_score !== undefined ? s.passing_score : null);
          return {
            category_id: cid,
            code: s.code || catByIdEx[cid] || 'SKD',
            count: cnt,
            passing: passVal === '' || passVal === undefined ? null : (passVal === null ? null : asNum(passVal, 0)),
          };
        });
        var manualIds = safeJson(e.manual_ids_json, []);
        var run = myA.filter(function (a) { return a.exam_id === e.id && a.status === 'berlangsung'; })[0];
        var doneC = myA.filter(function (a) { return a.exam_id === e.id && a.status === 'selesai'; }).length;
        var shortage = [];
        if (e.pick_mode !== 'manual') {
          for (var si = 0; si < secs.length; si++) {
            var have = pubQs.filter(function (q) { return q.category_id === secs[si].category_id; }).length;
            if (have < secs[si].count) shortage.push({ code: secs[si].code, have: have, need: secs[si].count });
          }
        }
        return {
          id: e.id, title: e.title, description: e.description,
          duration_minutes: asNum(e.duration_minutes, 100),
          allow_resume: asBool(e.allow_resume), max_attempts: asNum(e.max_attempts, 0),
          opens_at: e.opens_at || null, closes_at: e.closes_at || null,
          sections: secs,
          question_count: e.pick_mode === 'manual' ? manualIds.length : secs.reduce(function (s, x) { return s + asNum(x.count, 0); }, 0),
          running_attempt_id: run ? run.id : null, my_attempts: doneC, shortage: shortage,
        };
      }),
    };
  }
  if (method === 'POST' && path === '/practice') {
    var acc = computeAccess(ss, me);
    if (acc.locked || !acc.features.practice) throw apiError(403, acc.message || 'Akses latihan tidak tersedia.');
    var pub = readAll(ss, TABS.SOAL).filter(function (q) {
      return q.status === 'terbit' && (!body.categoryId || q.category_id === body.categoryId) && (!body.subcategoryId || q.subcategory_id === body.subcategoryId);
    });
    if (!pub.length) throw apiError(400, 'Belum ada soal terbit pada kategori ini.');
    var cnt = Math.min(asNum(body.count, 5), pub.length, acc.sessionQuestions);
    var seenPractice = getUserSeenOrder(ss, me.id);
    var picked = pickUnseenFirst(pub, seenPractice, cnt);
    var cats = readAll(ss, TABS.KATEGORI);
    var catObj = cats.filter(function (c) { return c.id === body.categoryId; })[0];
    var mins = body.timed ? Math.max(1, Math.ceil((cnt * 55) / 60)) : 0;
    var attId = uid('att');
    var payload = {
      currentPosition: 1,
      times: {},
      items: picked.map(function (q, i) {
        return {
          questionId: q.id,
          position: i + 1,
          optionId: null,
          flagged: false,
          optionOrder: buildShuffledOptionOrder(q, true),
        };
      }),
    };
    appendObj(ss, TABS.PENGERJAAN, {
      id: attId, user_id: me.id, exam_id: '', mode: 'latihan',
      title: 'Latihan ' + (catObj ? catObj.code : 'CPNS') + ' (' + cnt + ' soal)',
      status: 'berlangsung', finish_reason: '', started_at: nowIso(), finished_at: '',
      expires_at: mins ? new Date(Date.now() + mins * 60000).toISOString() : '',
      duration_minutes: mins, duration_ms: 0, total_score: 0, max_score: 0, passed: '',
      correct: 0, wrong: 0, empty: 0, total_questions: cnt, payload_json: JSON.stringify(payload),
    });
    return { attemptId: attId };
  }
  var mExStart = path.match(/^\/exams\/([^/]+)\/start$/);
  if (method === 'POST' && mExStart) {
    var acc2 = computeAccess(ss, me);
    if (acc2.locked || !acc2.features.exam) throw apiError(403, acc2.message || 'Simulasi hanya tersedia untuk paket PREMIUM.');
    var ex = readAll(ss, TABS.UJIAN).filter(function (x) { return x.id === mExStart[1]; })[0];
    if (!ex) throw apiError(404, 'Simulasi tidak ditemukan.');
    var running = readAll(ss, TABS.PENGERJAAN).filter(function (a) { return a.user_id === me.id && a.exam_id === ex.id && a.status === 'berlangsung'; })[0];
    if (running) return { attemptId: running.id };
    var allPub = readAll(ss, TABS.SOAL).filter(function (q) { return q.status === 'terbit'; });
    var secs = safeJson(ex.sections_json, []);
    var manualIds = safeJson(ex.manual_ids_json, []);
    var seenExam = getUserSeenOrder(ss, me.id);
    var doShufQ = asBool(ex.shuffle_questions);
    var doShufO = asBool(ex.shuffle_options);
    var pickedQs = [];
    if (ex.pick_mode === 'manual') {
      for (var mi = 0; mi < manualIds.length; mi++) {
        var mq = allPub.filter(function (q) { return q.id === manualIds[mi]; })[0];
        if (mq) pickedQs.push(mq);
      }
      if (doShufQ) pickedQs = shuffleArr(pickedQs);
    } else {
      for (var si = 0; si < secs.length; si++) {
        var catPool = allPub.filter(function (q) { return q.category_id === secs[si].category_id; });
        pickedQs = pickedQs.concat(pickUnseenFirst(catPool, seenExam, asNum(secs[si].count, 5)));
      }
    }
    if (!pickedQs.length) throw apiError(400, 'Bank soal belum cukup untuk simulasi ini.');
    var attId2 = uid('att');
    var durMin = asNum(ex.duration_minutes, 100);
    var p2 = {
      currentPosition: 1, times: {}, examSections: secs,
      items: pickedQs.map(function (q, i) {
        return {
          questionId: q.id,
          position: i + 1,
          optionId: null,
          flagged: false,
          optionOrder: buildShuffledOptionOrder(q, doShufO),
        };
      }),
    };
    appendObj(ss, TABS.PENGERJAAN, {
      id: attId2, user_id: me.id, exam_id: ex.id, mode: 'ujian',
      title: ex.title, status: 'berlangsung', finish_reason: '', started_at: nowIso(), finished_at: '',
      expires_at: new Date(Date.now() + durMin * 60000).toISOString(),
      duration_minutes: durMin, duration_ms: 0, total_score: 0, max_score: 0, passed: '',
      correct: 0, wrong: 0, empty: 0, total_questions: pickedQs.length, payload_json: JSON.stringify(p2),
    });
    addAudit(ss, me, 'ujian.mulai', { judul: ex.title });
    return { attemptId: attId2 };
  }

  var mAtt = path.match(/^\/attempts\/([^/]+)(?:\/(progress|finish|result|review))?$/);
  if (mAtt) {
    var att = readAll(ss, TABS.PENGERJAAN).filter(function (a) { return a.id === mAtt[1]; })[0];
    if (!att || (att.user_id !== me.id && !isSuperAdminRole(me.role))) throw apiError(404, 'Sesi ujian tidak ditemukan.');
    var act = mAtt[2] || '';
    var pAtt = safeJson(att.payload_json, {});

    if (method === 'GET' && !act) {
      if (att.status === 'berlangsung' && att.expires_at && new Date(att.expires_at).getTime() <= Date.now()) {
        scoreAttempt(ss, att, 'waktu_habis');
      }
      var cats2 = readAll(ss, TABS.KATEGORI);
      var qs2 = readAll(ss, TABS.SOAL);
      var catCode = {}, qById = {};
      for (var c2 = 0; c2 < cats2.length; c2++) catCode[cats2[c2].id] = cats2[c2].code;
      for (var q2 = 0; q2 < qs2.length; q2++) qById[qs2[q2].id] = qs2[q2];
      var outQs = (pAtt.items || []).map(function (it) {
        var q = qById[it.questionId] || { body: '(soal dihapus)', options_json: '[]', question_media_json: '[]', category_id: '' };
        var opts = applyOptionOrder(safeJson(q.options_json, []), it.optionOrder);
        return {
          id: it.questionId, position: it.position, category: catCode[q.category_id] || 'CPNS',
          body: q.body, media: safeJson(q.question_media_json, []),
          optionId: it.optionId || null, flagged: !!it.flagged,
          options: opts.map(function (o) { return { id: o.id, label: o.label, body: o.body, mediaId: o.mediaId || null }; }),
        };
      });
      return {
        id: att.id, title: att.title, mode: att.mode, status: att.status,
        serverTime: nowIso(), expiresAt: att.expires_at || null, warnMinutes: 5,
        allowResume: true, currentPosition: pAtt.currentPosition || 1,
        times: pAtt.times || {}, questions: outQs,
      };
    }
    if (method === 'PUT' && act === 'progress') {
      if (att.status === 'selesai') return { finished: true, serverTime: nowIso() };
      if (Array.isArray(body.answers)) {
        for (var ai = 0; ai < body.answers.length; ai++) {
          var ans = body.answers[ai];
          for (var ii = 0; ii < (pAtt.items || []).length; ii++) {
            if (pAtt.items[ii].questionId === ans.questionId) {
              if ('optionId' in ans) pAtt.items[ii].optionId = ans.optionId;
              if ('flagged' in ans) pAtt.items[ii].flagged = !!ans.flagged;
            }
          }
        }
      }
      if (body.times) {
        pAtt.times = pAtt.times || {};
        var tk = Object.keys(body.times);
        for (var ti = 0; ti < tk.length; ti++) pAtt.times[tk[ti]] = body.times[tk[ti]];
      }
      if (body.currentPosition) pAtt.currentPosition = body.currentPosition;
      att.payload_json = JSON.stringify(pAtt);
      updateRow(ss, TABS.PENGERJAAN, att._row, att);
      return { finished: false, serverTime: nowIso() };
    }
    if (method === 'POST' && act === 'finish') {
      if (att.status !== 'selesai') {
        if (Array.isArray(body.answers)) {
          for (var fa = 0; fa < body.answers.length; fa++) {
            var an = body.answers[fa];
            for (var fi = 0; fi < (pAtt.items || []).length; fi++) {
              if (pAtt.items[fi].questionId === an.questionId) {
                if ('optionId' in an) pAtt.items[fi].optionId = an.optionId;
                if ('flagged' in an) pAtt.items[fi].flagged = !!an.flagged;
              }
            }
          }
        }
        if (body.times) {
          pAtt.times = pAtt.times || {};
          var fk = Object.keys(body.times);
          for (var fti = 0; fti < fk.length; fti++) pAtt.times[fk[fti]] = body.times[fk[fti]];
        }
        att.payload_json = JSON.stringify(pAtt);
        scoreAttempt(ss, att, 'selesai');
      }
      return { ok: true, id: att.id };
    }
    if (method === 'GET' && act === 'result') {
      if (att.status !== 'selesai') pAtt = scoreAttempt(ss, att, 'selesai');
      var myAcc = computeAccess(ss, me);
      return {
        id: att.id, title: att.title, mode: att.mode, examId: att.exam_id || null,
        finishedAt: att.finished_at, finishReason: att.finish_reason || 'selesai',
        totalScore: asNum(att.total_score, 0), maxScore: asNum(att.max_score, 0),
        passed: att.passed === '' ? null : asBool(att.passed),
        correct: asNum(att.correct, 0), wrong: asNum(att.wrong, 0), empty: asNum(att.empty, 0),
        answered: asNum(pAtt.answered, asNum(att.total_questions, 0) - asNum(att.empty, 0)),
        totalQuestions: asNum(att.total_questions, 0),
        durationMs: asNum(att.duration_ms, 0), durationMinutes: asNum(att.duration_minutes, 0) || null,
        avgTimeMs: asNum(pAtt.avgTimeMs, 0), fastest: pAtt.fastest || null, slowest: pAtt.slowest || null,
        sections: pAtt.sections || [], peta: pAtt.peta || [],
        review: { open: myAcc.features.review, reason: myAcc.features.review ? null : 'Pembahasan tidak termasuk paket Anda.', at: null },
        access: myAcc, recommendations: [],
      };
    }
    if (method === 'GET' && act === 'review') {
      if (att.status !== 'selesai') pAtt = scoreAttempt(ss, att, 'selesai');
      var cats3 = readAll(ss, TABS.KATEGORI);
      var subs3 = readAll(ss, TABS.SUBKATEGORI);
      var qs3 = readAll(ss, TABS.SOAL);
      var cMap3 = {}, sMap3 = {}, qMap3 = {};
      for (var c3 = 0; c3 < cats3.length; c3++) cMap3[cats3[c3].id] = cats3[c3];
      for (var s3 = 0; s3 < subs3.length; s3++) sMap3[subs3[s3].id] = subs3[s3].name;
      for (var q3 = 0; q3 < qs3.length; q3++) qMap3[qs3[q3].id] = qs3[q3];
      var rItems = (pAtt.items || []).map(function (it) {
        var q = qMap3[it.questionId] || { body: '', options_json: '[]', question_media_json: '[]', explanation: '', explanation_media_json: '[]', category_id: '', subcategory_id: '' };
        var cat = cMap3[q.category_id] || { code: 'CPNS', scoring_type: 'benar_salah' };
        return {
          position: it.position, category: cat.code, subcategory: sMap3[q.subcategory_id] || '',
          scoringType: cat.scoring_type, body: q.body, media: safeJson(q.question_media_json, []),
          optionId: it.optionId || null, score: asNum(it.score, 0), maxScore: asNum(it.maxScore, 5),
          status: it.status || 'kosong', timeMs: asNum(it.timeMs, 0),
          explanation: q.explanation || '', explanationMedia: safeJson(q.explanation_media_json, []),
          options: applyOptionOrder(safeJson(q.options_json, []), it.optionOrder),
        };
      });
      return { title: att.title, open: true, reason: null, at: null, items: rItems };
    }
  }

  // Langganan peserta
  if (method === 'GET' && path === '/subscription') {
    var cfgS = getLearningConfig(ss);
    var reqs = readAll(ss, TABS.PERMINTAAN).filter(function (r) { return r.user_id === me.id; }).reverse();
    var isOpen = !!(cfgS.premium && cfgS.premium.is_active && (cfgS.packages || []).length > 0 && String(cfgS.payment_info || '').trim());
    return { plans: cfgS.plans, packages: cfgS.packages, paymentInfo: cfgS.payment_info, open: isOpen, requests: reqs };
  }
  if (method === 'POST' && path === '/subscription/requests') {
    var cfgR = getLearningConfig(ss);
    var pkg = (cfgR.packages || []).filter(function (x) { return x.id === body.packageId; })[0] || cfgR.packages[0];
    var proofId = '';
    if (body.proof) {
      var pf = ensureSubfolder(ensureSubfolder(getRootFolder(), 'Jlallah'), 'Bukti_Transfer');
      var bytes = Utilities.base64Decode(String(body.proof));
      var created = pf.createFile(Utilities.newBlob(bytes, 'image/jpeg', 'bukti_' + Date.now() + '.jpg'));
      proofId = created.getId();
    }
    var reqObj = {
      id: uid('sub'), user_id: me.id, name: me.name, email: me.email,
      package_name: pkg.name, days: pkg.days, price: pkg.price,
      sender_name: String(body.senderName || me.name), proof_id: proofId,
      status: 'menunggu', note: '', reviewed_at: '', created_at: nowIso(),
    };
    appendObj(ss, TABS.PERMINTAAN, reqObj);
    addAudit(ss, me, 'langganan.minta', { email: me.email, hari: pkg.days });
    return reqObj;
  }
  var mSubCancel = path.match(/^\/subscription\/requests\/([^/]+)\/cancel$/);
  if (method === 'POST' && mSubCancel) {
    var rRow = readAll(ss, TABS.PERMINTAAN).filter(function (r) { return r.id === mSubCancel[1] && r.user_id === me.id; })[0];
    if (!rRow) throw apiError(404, 'Permintaan tidak ditemukan.');
    rRow.status = 'dibatalkan';
    updateRow(ss, TABS.PERMINTAAN, rRow._row, rRow);
    return { ok: true };
  }

  // ---- Admin (hanya Super Admin) ----
  if (path.indexOf('/admin/') === 0) {
    if (!isSuperAdminRole(me.role)) throw apiError(403, 'Hanya Super Admin yang dapat membuka halaman ini.');

    if (method === 'GET' && path === '/admin/dashboard') {
      var allQ = readAll(ss, TABS.SOAL);
      var allE = readAll(ss, TABS.UJIAN);
      var allA = readAll(ss, TABS.PENGERJAAN);
      var allR = readAll(ss, TABS.PERMINTAAN);
      var allC = readAll(ss, TABS.KATEGORI);
      var allAud = readAll(ss, TABS.AKTIVITAS).reverse();
      var weekAgo = Date.now() - 7 * 86400000;
      var nonAdmin = users.filter(function (u) { return !isSuperAdminRole(u.role); });
      var byDay = {};
      for (var d = 6; d >= 0; d--) {
        var dk = wibDayKey(new Date(Date.now() - d * 86400000).toISOString());
        byDay[dk] = 0;
      }
      for (var ai = 0; ai < allA.length; ai++) {
        var ak = wibDayKey(allA[ai].started_at);
        if (ak in byDay) byDay[ak]++;
      }
      return {
        counts: {
          users: nonAdmin.length,
          premium: nonAdmin.filter(function (u) { return effectivePlan(u) === 'premium'; }).length,
          active_users: users.filter(function (u) { return u.last_login_at && new Date(u.last_login_at).getTime() >= weekAgo; }).length,
          questions: allQ.length,
          published: allQ.filter(function (q) { return q.status === 'terbit'; }).length,
          exams: allE.length,
          finished: allA.filter(function (a) { return a.status === 'selesai'; }).length,
          running: allA.filter(function (a) { return a.status === 'berlangsung'; }).length,
          pending_requests: allR.filter(function (r) { return r.status === 'menunggu'; }).length,
        },
        usage: Object.keys(byDay).map(function (k) { return { day: k.slice(5), total: byDay[k] }; }),
        byCategory: allC.map(function (c) {
          return {
            code: c.code,
            published: allQ.filter(function (q) { return q.category_id === c.id && q.status === 'terbit'; }).length,
            total: allQ.filter(function (q) { return q.category_id === c.id; }).length,
          };
        }),
        recent: allAud.slice(0, 8).map(function (a) {
          return { id: a.id, name: a.name, action: a.action, detail: safeJson(a.detail_json, {}), created_at: a.created_at };
        }),
      };
    }

    // Upload media ke Drive
    if (method === 'POST' && path === '/admin/media') {
      if (!body.data) throw apiError(400, 'Data gambar kosong.');
      var purpose = String(body.purpose || 'soal');
      var subName = purpose === 'pembahasan' ? 'Gambar_Pembahasan' : (purpose === 'opsi' ? 'Gambar_Jawaban' : 'Gambar_Soal');
      var target = ensureSubfolder(ensureSubfolder(getRootFolder(), 'Jlallah'), subName);
      var imgBytes = Utilities.base64Decode(String(body.data));
      var fileName = (String(body.name || 'gambar').replace(/[^a-zA-Z0-9_-]/g, '_')) + '_' + Date.now() + '.png';
      var fCreated = target.createFile(Utilities.newBlob(imgBytes, 'image/png', fileName));
      return { id: fCreated.getId() };
    }

    // Bank soal
    if (method === 'GET' && path === '/admin/questions') {
      var catsQ = readAll(ss, TABS.KATEGORI);
      var subsQ = readAll(ss, TABS.SUBKATEGORI);
      var cCode = {}, sName = {};
      for (var c4 = 0; c4 < catsQ.length; c4++) cCode[catsQ[c4].id] = catsQ[c4].code;
      for (var s4 = 0; s4 < subsQ.length; s4++) sName[subsQ[s4].id] = subsQ[s4].name;
      var qStr = String(query.q || '').toLowerCase();
      var fCat = query.category || '';
      var fSub = query.subcategory || '';
      var fSt = query.status || '';
      var pg = Math.max(1, asNum(query.page, 1));
      var lim = Math.min(100, Math.max(1, asNum(query.limit, 25)));
      var allQs = readAll(ss, TABS.SOAL).reverse().filter(function (q) {
        if (fCat && q.category_id !== fCat) return false;
        if (fSub && q.subcategory_id !== fSub) return false;
        if (fSt && q.status !== fSt) return false;
        if (qStr && (String(q.body) + ' ' + String(q.code)).toLowerCase().indexOf(qStr) === -1) return false;
        return true;
      }).map(function (q) {
        return {
          id: q.id, code: q.code, body: q.body, status: q.status, difficulty: q.difficulty,
          category_code: cCode[q.category_id] || '-', subcategory_name: sName[q.subcategory_id] || '-',
          created_at: q.created_at,
        };
      });
      return { items: allQs.slice((pg - 1) * lim, pg * lim), total: allQs.length, page: pg, pages: Math.max(1, Math.ceil(allQs.length / lim)), limit: lim };
    }
    if (method === 'POST' && path === '/admin/questions') {
      var newQ = buildQuestionFromDraft(ss, body.draft || body, null);
      appendObj(ss, TABS.SOAL, newQ);
      addAudit(ss, me, 'soal.tambah', { code: newQ.code });
      return { id: newQ.id, code: newQ.code };
    }
    if (method === 'POST' && path === '/admin/questions/bulk') {
      var ids = body.ids || [];
      var bAct = body.action;
      var qRows = readAll(ss, TABS.SOAL);
      if (bAct === 'hapus') {
        var delNums = [];
        for (var di = 0; di < qRows.length; di++) if (ids.indexOf(qRows[di].id) !== -1) delNums.push(qRows[di]._row);
        deleteRows(ss, TABS.SOAL, delNums);
      } else if (bAct === 'terbit' || bAct === 'draf') {
        for (var ui2 = 0; ui2 < qRows.length; ui2++) {
          if (ids.indexOf(qRows[ui2].id) !== -1) {
            qRows[ui2].status = bAct;
            qRows[ui2].updated_at = nowIso();
            updateRow(ss, TABS.SOAL, qRows[ui2]._row, qRows[ui2]);
          }
        }
      }
      addAudit(ss, me, 'soal.massal.' + bAct, { jumlah: ids.length });
      return { ok: true };
    }
    var mQId = path.match(/^\/admin\/questions\/([^/]+)$/);
    if (mQId) {
      var qTarget = readAll(ss, TABS.SOAL).filter(function (q) { return q.id === mQId[1]; })[0];
      if (!qTarget) throw apiError(404, 'Soal tidak ditemukan.');
      if (method === 'GET') {
        var catObjQ = readAll(ss, TABS.KATEGORI).filter(function (c) { return c.id === qTarget.category_id; })[0];
        var subObjQ = readAll(ss, TABS.SUBKATEGORI).filter(function (s) { return s.id === qTarget.subcategory_id; })[0];
        return {
          id: qTarget.id, code: qTarget.code,
          category: catObjQ ? catObjQ.code : '', subcategory: subObjQ ? subObjQ.name : '',
          type: qTarget.type, body: qTarget.body,
          options: safeJson(qTarget.options_json, []),
          answer: qTarget.answer, explanation: qTarget.explanation,
          questionMedia: safeJson(qTarget.question_media_json, []),
          explanationMedia: safeJson(qTarget.explanation_media_json, []),
          difficulty: qTarget.difficulty, status: qTarget.status,
        };
      }
      if (method === 'PUT') {
        var updatedQ = buildQuestionFromDraft(ss, body.draft || body, qTarget);
        updateRow(ss, TABS.SOAL, qTarget._row, updatedQ);
        addAudit(ss, me, 'soal.ubah', { code: updatedQ.code });
        return { id: updatedQ.id };
      }
      if (method === 'DELETE') {
        deleteRows(ss, TABS.SOAL, [qTarget._row]);
        addAudit(ss, me, 'soal.massal.hapus', { jumlah: 1 });
        return { ok: true };
      }
    }

    // Import Excel / Word
    if (method === 'POST' && path === '/admin/import/check') {
      var curQ = readAll(ss, TABS.SOAL);
      var usedCodes = {}, usedHashes = {};
      for (var ic = 0; ic < curQ.length; ic++) {
        usedCodes[String(curQ[ic].code).toUpperCase()] = true;
        usedHashes[String(curQ[ic].sidik)] = curQ[ic].code;
      }
      var checkItems = (body.items || []).map(function (d) {
        var cUp = String(d.code || '').trim().toUpperCase();
        var h = sha256(String(d.category || '').toLowerCase() + '|' + String(d.body || '').toLowerCase().trim());
        return { hash: h, codeUsed: !!usedCodes[cUp], duplicate: usedHashes[h] || null };
      });
      return { items: checkItems };
    }
    if (method === 'POST' && path === '/admin/import/save') {
      var listImp = body.items || [];
      for (var ii3 = 0; ii3 < listImp.length; ii3++) {
        var built = buildQuestionFromDraft(ss, listImp[ii3], null);
        appendObj(ss, TABS.SOAL, built);
      }
      addAudit(ss, me, 'import.konfirmasi', { berkas: body.filename || 'import', jumlah: listImp.length });
      return { count: listImp.length };
    }

    // Kategori & Subkategori
    if (method === 'POST' && path === '/admin/categories') {
      var cNew = {
        id: uid('cat'), code: String(body.code || '').trim().toUpperCase(),
        name: String(body.name || '').trim(), description: String(body.description || ''),
        scoring_type: String(body.scoring_type || 'benar_salah'),
        sort_order: readAll(ss, TABS.KATEGORI).length + 1,
      };
      appendObj(ss, TABS.KATEGORI, cNew);
      addAudit(ss, me, 'kategori.tambah', { code: cNew.code });
      return cNew;
    }
    var mCatSub = path.match(/^\/admin\/categories\/([^/]+)\/subcategories$/);
    if (method === 'POST' && mCatSub) {
      var sNew = { id: uid('sub'), category_id: mCatSub[1], name: String(body.name || '').trim(), sort_order: readAll(ss, TABS.SUBKATEGORI).length + 1 };
      appendObj(ss, TABS.SUBKATEGORI, sNew);
      addAudit(ss, me, 'subkategori.tambah', { name: sNew.name });
      return sNew;
    }
    var mCatId = path.match(/^\/admin\/categories\/([^/]+)$/);
    if (mCatId) {
      var cRow = readAll(ss, TABS.KATEGORI).filter(function (c) { return c.id === mCatId[1]; })[0];
      if (!cRow) throw apiError(404, 'Kategori tidak ditemukan.');
      if (method === 'PUT') {
        cRow.code = String(body.code || cRow.code).trim().toUpperCase();
        cRow.name = String(body.name || cRow.name).trim();
        cRow.description = String(body.description || '');
        cRow.scoring_type = String(body.scoring_type || cRow.scoring_type);
        updateRow(ss, TABS.KATEGORI, cRow._row, cRow);
        addAudit(ss, me, 'kategori.ubah', { code: cRow.code });
        return cRow;
      }
      if (method === 'DELETE') {
        deleteRows(ss, TABS.KATEGORI, [cRow._row]);
        addAudit(ss, me, 'kategori.hapus', { code: cRow.code });
        return { ok: true };
      }
    }
    var mSubId = path.match(/^\/admin\/subcategories\/([^/]+)$/);
    if (mSubId) {
      var sRow = readAll(ss, TABS.SUBKATEGORI).filter(function (s) { return s.id === mSubId[1]; })[0];
      if (!sRow) throw apiError(404, 'Subkategori tidak ditemukan.');
      if (method === 'PUT') {
        sRow.name = String(body.name || sRow.name).trim();
        updateRow(ss, TABS.SUBKATEGORI, sRow._row, sRow);
        return sRow;
      }
      if (method === 'DELETE') {
        deleteRows(ss, TABS.SUBKATEGORI, [sRow._row]);
        addAudit(ss, me, 'subkategori.hapus', { name: sRow.name });
        return { ok: true };
      }
    }

    // Ujian
    if (method === 'GET' && path === '/admin/exams') {
      var exList = readAll(ss, TABS.UJIAN).reverse();
      var attsAll = readAll(ss, TABS.PENGERJAAN);
      var pubAll = readAll(ss, TABS.SOAL).filter(function (q) { return q.status === 'terbit'; });
      var catById = {};
      readAll(ss, TABS.KATEGORI).forEach(function (c) { catById[c.id] = c.code; });
      return {
        items: exList.map(function (e) {
          var rawSecs = safeJson(e.sections_json, []);
          var secs = (Array.isArray(rawSecs) ? rawSecs : []).map(function (sc) {
            var cid = sc.category_id || sc.categoryId || '';
            var cnt = asNum(sc.question_count !== undefined ? sc.question_count : sc.count, 0);
            return {
              category_id: cid,
              code: sc.code || catById[cid] || 'SKD',
              count: cnt,
              question_count: cnt,
              passing_score: sc.passing_score !== undefined ? sc.passing_score : (sc.passingGrade || null),
            };
          });
          var mids = safeJson(e.manual_ids_json, []);
          if (!Array.isArray(mids)) mids = [];
          var shrt = [];
          if (e.pick_mode !== 'manual') {
            for (var si = 0; si < secs.length; si++) {
              var hv = pubAll.filter(function (q) { return q.category_id === secs[si].category_id; }).length;
              if (hv < secs[si].count) shrt.push({ code: secs[si].code, have: hv, need: secs[si].count });
            }
          }
          return {
            id: e.id, title: e.title, status: e.status, pick_mode: e.pick_mode,
            manual_count: mids.length, duration_minutes: asNum(e.duration_minutes, 100),
            sections: secs, shortage: shrt,
            attempts: attsAll.filter(function (a) { return a.exam_id === e.id; }).length,
          };
        }),
      };
    }
    if (method === 'POST' && path === '/admin/exams') {
      var eNew = {
        id: uid('exm'), title: String(body.title || 'Simulasi Baru'), description: String(body.description || ''),
        duration_minutes: asNum(body.duration_minutes, 100), status: String(body.status || 'draf'),
        pick_mode: String(body.pick_mode || 'acak'), shuffle_questions: !!body.shuffle_questions,
        shuffle_options: !!body.shuffle_options, allow_resume: body.allow_resume !== false,
        max_attempts: asNum(body.max_attempts, 0), review_mode: String(body.review_mode || 'langsung'),
        opens_at: body.opens_at || '', closes_at: body.closes_at || '',
        sections_json: JSON.stringify(body.sections || []),
        manual_ids_json: JSON.stringify(body.question_ids || body.questionIds || []),
        created_at: nowIso(),
      };
      appendObj(ss, TABS.UJIAN, eNew);
      addAudit(ss, me, 'ujian.tambah', { judul: eNew.title });
      return { id: eNew.id };
    }
    var mExId = path.match(/^\/admin\/exams\/([^/]+)$/);
    if (mExId) {
      var exRow = readAll(ss, TABS.UJIAN).filter(function (e) { return e.id === mExId[1]; })[0];
      if (!exRow) throw apiError(404, 'Ujian tidak ditemukan.');
      if (method === 'GET') {
        var exMids = safeJson(exRow.manual_ids_json, []);
        var allQsEx = readAll(ss, TABS.SOAL);
        var catCodeEx = {};
        readAll(ss, TABS.KATEGORI).forEach(function (c) { catCodeEx[c.id] = c.code; });
        var manQs = (Array.isArray(exMids) ? exMids : []).map(function (qid) {
          var mq = allQsEx.filter(function (x) { return x.id === qid; })[0];
          return mq ? { id: mq.id, code: mq.code, category: catCodeEx[mq.category_id] || '', body: mq.body } : null;
        }).filter(Boolean);
        return {
          id: exRow.id, title: exRow.title, description: exRow.description,
          duration_minutes: asNum(exRow.duration_minutes, 100), status: exRow.status,
          pick_mode: exRow.pick_mode, shuffle_questions: asBool(exRow.shuffle_questions),
          shuffle_options: asBool(exRow.shuffle_options), allow_resume: asBool(exRow.allow_resume),
          max_attempts: asNum(exRow.max_attempts, 0), review_mode: exRow.review_mode || 'langsung',
          opens_at: exRow.opens_at || null, closes_at: exRow.closes_at || null,
          sections: safeJson(exRow.sections_json, []), questionIds: exMids, questions: manQs,
        };
      }
      if (method === 'PUT') {
        exRow.title = String(body.title || exRow.title);
        exRow.description = String(body.description || '');
        exRow.duration_minutes = asNum(body.duration_minutes, 100);
        exRow.status = String(body.status || exRow.status);
        exRow.pick_mode = String(body.pick_mode || 'acak');
        exRow.shuffle_questions = !!body.shuffle_questions;
        exRow.shuffle_options = !!body.shuffle_options;
        exRow.allow_resume = body.allow_resume !== false;
        exRow.max_attempts = asNum(body.max_attempts, 0);
        exRow.review_mode = String(body.review_mode || 'langsung');
        exRow.opens_at = body.opens_at || '';
        exRow.closes_at = body.closes_at || '';
        exRow.sections_json = JSON.stringify(body.sections || []);
        exRow.manual_ids_json = JSON.stringify(body.question_ids || body.questionIds || []);
        updateRow(ss, TABS.UJIAN, exRow._row, exRow);
        addAudit(ss, me, 'ujian.ubah', { judul: exRow.title });
        return { id: exRow.id };
      }
      if (method === 'DELETE') {
        deleteRows(ss, TABS.UJIAN, [exRow._row]);
        addAudit(ss, me, 'ujian.hapus', { judul: exRow.title });
        return { ok: true };
      }
    }

    // Pengguna
    if (method === 'GET' && path === '/admin/users') {
      var uq = String(query.q || '').toLowerCase();
      var doneByUser = {};
      readAll(ss, TABS.PENGERJAAN).forEach(function (a) {
        if (a.status === 'selesai') doneByUser[a.user_id] = (doneByUser[a.user_id] || 0) + 1;
      });
      var uList = users.filter(function (u) {
        return !uq || (String(u.name) + ' ' + String(u.email)).toLowerCase().indexOf(uq) !== -1;
      }).map(function (u) {
        var ep = effectivePlan(u);
        return {
          id: u.id, name: u.name, email: u.email, role: u.role,
          is_active: asBool(u.is_active), plan: ep,
          premium: !isSuperAdminRole(u.role) && ep === 'premium',
          results: doneByUser[u.id] || 0,
          premium_until: u.premium_until || null, last_login_at: u.last_login_at || null, created_at: u.created_at,
        };
      });
      return { items: uList, total: uList.length, page: 1, pages: 1, limit: 100 };
    }
    if (method === 'POST' && path === '/admin/users') {
      var nuEmail = String(body.email || '').trim().toLowerCase();
      if (!nuEmail || !body.name || !body.password) throw apiError(400, 'Nama, email, dan sandi wajib diisi.');
      if (users.some(function (u) { return String(u.email).toLowerCase() === nuEmail; })) throw apiError(409, 'Email sudah terdaftar.');
      var nuSalt = uid('salt');
      var nuObj = {
        id: uid('usr'), name: String(body.name).trim(), email: nuEmail,
        password_hash: hashStoredPassword(nuSalt, body.password), salt: nuSalt,
        role: body.role === 'super_admin' ? 'super_admin' : 'user',
        is_active: body.is_active !== false, plan: 'free', premium_until: '',
        reset_at: '', last_login_at: '', created_at: nowIso(),
      };
      appendObj(ss, TABS.PENGGUNA, nuObj);
      addAudit(ss, me, 'pengguna.tambah', { email: nuEmail });
      return { id: nuObj.id };
    }
    var mUAct = path.match(/^\/admin\/users\/([^/]+)(?:\/(access|stats|premium|free|reset-limits))?$/);
    if (mUAct) {
      var tU = users.filter(function (u) { return u.id === mUAct[1]; })[0];
      if (!tU) throw apiError(404, 'Pengguna tidak ditemukan.');
      var uSub = mUAct[2] || '';
      if (method === 'PATCH' && !uSub) {
        if (body.name) tU.name = String(body.name).trim();
        if (typeof body.is_active === 'boolean') tU.is_active = body.is_active;
        if (body.role) tU.role = body.role === 'super_admin' ? 'super_admin' : 'user';
        if (body.password) {
          tU.salt = uid('salt');
          tU.password_hash = hashStoredPassword(tU.salt, body.password);
        }
        updateRow(ss, TABS.PENGGUNA, tU._row, tU);
        addAudit(ss, me, 'pengguna.ubah', { email: tU.email });
        return { ok: true };
      }
      if (method === 'GET' && uSub === 'access') {
        var uHist = readAll(ss, TABS.PENGERJAAN).filter(function (a) { return a.user_id === tU.id; }).reverse().slice(0, 30).map(function (a) {
          return {
            id: a.id, title: a.title, plan_code: a.plan_code || effectivePlan(tU),
            finish_reason: a.finish_reason || 'selesai', started_at: a.started_at, finished_at: a.finished_at || null,
            study_ms: asNum(a.duration_ms, 0), correct_count: asNum(a.correct, 0), wrong_count: asNum(a.wrong, 0),
          };
        });
        return { access: computeAccess(ss, tU), history: uHist };
      }
      if (method === 'GET' && uSub === 'stats') return computeStats(ss, tU.id);
      if (method === 'POST' && uSub === 'premium') {
        var days = Math.max(1, asNum(body.days, 30));
        var baseTime = (tU.premium_until && new Date(tU.premium_until).getTime() > Date.now()) ? new Date(tU.premium_until).getTime() : Date.now();
        tU.plan = 'premium';
        tU.premium_until = new Date(baseTime + days * 86400000).toISOString();
        updateRow(ss, TABS.PENGGUNA, tU._row, tU);
        addAudit(ss, me, 'pengguna.premium', { email: tU.email, hari: days });
        return { ok: true };
      }
      if (method === 'POST' && uSub === 'free') {
        tU.plan = 'free'; tU.premium_until = '';
        updateRow(ss, TABS.PENGGUNA, tU._row, tU);
        addAudit(ss, me, 'pengguna.free', { email: tU.email });
        return { ok: true };
      }
      if (method === 'POST' && uSub === 'reset-limits') {
        tU.reset_at = nowIso();
        updateRow(ss, TABS.PENGGUNA, tU._row, tU);
        addAudit(ss, me, 'pengguna.reset_batas', { email: tU.email });
        return { ok: true };
      }
    }

    // Hasil ujian admin
    if (method === 'GET' && path === '/admin/results') {
      var rq = String(query.q || '').toLowerCase();
      var rPg = Math.max(1, asNum(query.page, 1));
      var uById = {};
      for (var ui3 = 0; ui3 < users.length; ui3++) uById[users[ui3].id] = users[ui3];
      var resAll = readAll(ss, TABS.PENGERJAAN).filter(function (a) { return a.status === 'selesai'; }).reverse().map(function (a) {
        var ow = uById[a.user_id] || { name: 'Peserta', email: '-' };
        var p = safeJson(a.payload_json, {});
        var secsR = p.sections || [];
        var ringkasR = secsR.length ? secsR.map(function (s) { return s.code + ' ' + s.score; }).join(', ') : '-';
        return {
          id: a.id, name: ow.name, email: ow.email, title: a.title,
          total_score: asNum(a.total_score, 0), max_score: asNum(a.max_score, 0),
          passed: a.passed === '' ? null : asBool(a.passed),
          sections: secsR, ringkas: ringkasR, duration_ms: asNum(a.duration_ms, 0), finished_at: a.finished_at,
        };
      }).filter(function (x) {
        return !rq || (String(x.name) + ' ' + String(x.email) + ' ' + String(x.title)).toLowerCase().indexOf(rq) !== -1;
      });
      return { items: resAll.slice((rPg - 1) * 20, rPg * 20), total: resAll.length, page: rPg, pages: Math.max(1, Math.ceil(resAll.length / 20)), limit: 20 };
    }
    var mResId = path.match(/^\/admin\/results\/([^/]+)$/);
    if (method === 'GET' && mResId) {
      var attA = readAll(ss, TABS.PENGERJAAN).filter(function (a) { return a.id === mResId[1]; })[0];
      if (!attA) throw apiError(404, 'Hasil tidak ditemukan.');
      var pA = safeJson(attA.payload_json, {});
      var owA = users.filter(function (u) { return u.id === attA.user_id; })[0] || { name: 'Peserta', email: '-' };
      return {
        id: attA.id, user: { name: owA.name, email: owA.email }, title: attA.title, mode: attA.mode, examId: attA.exam_id || null,
        finishedAt: attA.finished_at, finishReason: attA.finish_reason || 'selesai',
        totalScore: asNum(attA.total_score, 0), maxScore: asNum(attA.max_score, 0),
        passed: attA.passed === '' ? null : asBool(attA.passed),
        correct: asNum(attA.correct, 0), wrong: asNum(attA.wrong, 0), empty: asNum(attA.empty, 0),
        answered: asNum(pA.answered, asNum(attA.total_questions, 0) - asNum(attA.empty, 0)),
        totalQuestions: asNum(attA.total_questions, 0), durationMs: asNum(attA.duration_ms, 0),
        durationMinutes: asNum(attA.duration_minutes, 0) || null, avgTimeMs: asNum(pA.avgTimeMs, 0),
        fastest: pA.fastest || null, slowest: pA.slowest || null,
        sections: pA.sections || [], peta: pA.peta || [], review: { open: true }, recommendations: [],
      };
    }

    // Learning Configuration
    if (method === 'GET' && path === '/admin/learning-config') {
      return getLearningConfig(ss);
    }
    if (method === 'PUT' && path === '/admin/learning-config') {
      var savedCfg = normalizeLearningConfig(body);
      setSetting(ss, 'learning_config', savedCfg);
      addAudit(ss, me, 'konfigurasi.belajar', {});
      return savedCfg;
    }

    // Permintaan langganan
    if (method === 'GET' && path === '/admin/subscription-requests') {
      var stF = query.status || 'menunggu';
      var listReq = readAll(ss, TABS.PERMINTAAN).reverse().filter(function (r) { return stF === 'semua' || r.status === stF; }).map(function (r) {
        return Object.assign({}, r, { has_proof: !!r.proof_id });
      });
      return { items: listReq, total: listReq.length, page: 1, pages: 1, limit: 50 };
    }
    var mReqSub = path.match(/^\/admin\/subscription-requests\/([^/]+)\/(proof|approve|reject)$/);
    if (mReqSub) {
      var rqRow = readAll(ss, TABS.PERMINTAAN).filter(function (r) { return r.id === mReqSub[1]; })[0];
      if (!rqRow) throw apiError(404, 'Permintaan tidak ditemukan.');
      if (method === 'GET' && mReqSub[2] === 'proof') {
        if (!rqRow.proof_id) throw apiError(404, 'Bukti transfer tidak tersedia.');
        var pfFile = DriveApp.getFileById(rqRow.proof_id).getBlob();
        return { mime: pfFile.getContentType(), data: Utilities.base64Encode(pfFile.getBytes()) };
      }
      if (method === 'POST' && mReqSub[2] === 'approve') {
        rqRow.status = 'disetujui'; rqRow.note = String(body.note || ''); rqRow.reviewed_at = nowIso();
        updateRow(ss, TABS.PERMINTAAN, rqRow._row, rqRow);
        var uRec = users.filter(function (u) { return u.id === rqRow.user_id; })[0];
        if (uRec) {
          var bt = (uRec.premium_until && new Date(uRec.premium_until).getTime() > Date.now()) ? new Date(uRec.premium_until).getTime() : Date.now();
          uRec.plan = 'premium';
          uRec.premium_until = new Date(bt + asNum(rqRow.days, 30) * 86400000).toISOString();
          updateRow(ss, TABS.PENGGUNA, uRec._row, uRec);
        }
        addAudit(ss, me, 'langganan.setujui', { email: rqRow.email, hari: asNum(rqRow.days, 30) });
        return { ok: true };
      }
      if (method === 'POST' && mReqSub[2] === 'reject') {
        rqRow.status = 'ditolak'; rqRow.note = String(body.note || ''); rqRow.reviewed_at = nowIso();
        updateRow(ss, TABS.PERMINTAAN, rqRow._row, rqRow);
        addAudit(ss, me, 'langganan.tolak', { email: rqRow.email });
        return { ok: true };
      }
    }

    // Penyimpanan & Backup
    if (method === 'GET' && path === '/admin/storage') {
      var rootF = getRootFolder();
      var ssFile = DriveApp.getFileById(ss.getId());
      var sheetPublic = false, folderPublic = false;
      try {
        var sa = ssFile.getSharingAccess();
        sheetPublic = sa === DriveApp.Access.ANYONE || sa === DriveApp.Access.ANYONE_WITH_LINK;
      } catch (e1) {}
      try {
        var fa = rootF.getSharingAccess();
        folderPublic = fa === DriveApp.Access.ANYONE || fa === DriveApp.Access.ANYONE_WITH_LINK;
      } catch (e2) {}
      var backups = [];
      try {
        var bf = ensureSubfolder(ensureSubfolder(rootF, 'Jlallah'), 'Backup');
        var it = bf.getFiles();
        while (it.hasNext()) {
          var bfile = it.next();
          backups.push({ name: bfile.getName(), url: bfile.getUrl(), at: bfile.getDateCreated().toISOString() });
        }
        backups.sort(function (a, b) { return b.at.localeCompare(a.at); });
      } catch (e3) {}
      var tabNames = [TABS.PENGGUNA, TABS.KATEGORI, TABS.SUBKATEGORI, TABS.SOAL, TABS.UJIAN, TABS.PENGERJAAN, TABS.PERMINTAAN, TABS.AKTIVITAS];
      return {
        sheetName: ss.getName(), sheetUrl: ss.getUrl(),
        folderName: rootF.getName(), folderUrl: rootF.getUrl(),
        sheetPublic: sheetPublic, folderPublic: folderPublic,
        backups: backups.slice(0, 14),
        rows: tabNames.map(function (tn) { return { name: tn, rows: readAll(ss, tn).length }; }),
      };
    }
    if (method === 'POST' && path === '/admin/storage/backup') {
      var bfDir = ensureSubfolder(ensureSubfolder(getRootFolder(), 'Jlallah'), 'Backup');
      var copyName = ss.getName() + '_Backup_' + nowIso().slice(0, 16).replace(/[:T]/g, '-');
      DriveApp.getFileById(ss.getId()).makeCopy(copyName, bfDir);
      addAudit(ss, me, 'backup.drive', { berkas: copyName });
      return { ok: true };
    }
    if (method === 'POST' && path === '/admin/storage/reload') {
      var qsRel = readAll(ss, TABS.SOAL);
      var masalah = [];
      for (var ri = 0; ri < qsRel.length; ri++) {
        var r = qsRel[ri];
        var changed = false;
        if (!r.id) { r.id = uid('q'); changed = true; }
        if (!r.sidik && r.body) { r.sidik = sha256(String(r.category_id) + '|' + String(r.body).toLowerCase().trim()); changed = true; }
        if (changed) updateRow(ss, TABS.SOAL, r._row, r);
      }
      addAudit(ss, me, 'data.muat_ulang', { jumlah: qsRel.length });
      return { masalah: masalah };
    }

    // Aktivitas & Pengaturan
    if (method === 'GET' && path === '/admin/audit') {
      var aPg = Math.max(1, asNum(query.page, 1));
      var aAll = readAll(ss, TABS.AKTIVITAS).reverse().map(function (a) {
        return { id: a.id, name: a.name, action: a.action, detail: safeJson(a.detail_json, {}), created_at: a.created_at };
      });
      return { items: aAll.slice((aPg - 1) * 30, aPg * 30), total: aAll.length, page: aPg, pages: Math.max(1, Math.ceil(aAll.length / 30)), limit: 30 };
    }
    if (method === 'GET' && path === '/admin/settings') {
      return { registration_open: !!getSetting(ss, 'registration_open', true) };
    }
    if (method === 'PUT' && path === '/admin/settings') {
      setSetting(ss, 'registration_open', !!body.registration_open);
      addAudit(ss, me, 'pengaturan.ubah', {});
      return { registration_open: !!body.registration_open };
    }
  }

  throw apiError(404, 'Endpoint tidak ditemukan: ' + method + ' ' + path);
}
