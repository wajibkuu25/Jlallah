/**
 * Google Apps Script Web App untuk jembatan penyimpanan Jlallah:
 * - Semua data terstruktur disimpan ke Google Spreadsheet ("Jlallah_Database")
 *   di dalam folder Google Drive Anda.
 * - Semua gambar soal, gambar pilihan jawaban, gambar pembahasan, dokumen import,
 *   template, dan backup .json.gz disimpan ke subfolder Google Drive Anda.
 *
 * Cara pasang:
 * 1. Buka proyek Apps Script Anda:
 *    https://script.google.com/d/1XTSaM04xlbfnWWc4OgIKfBjKTSgvQNmCi1-DB85zfNOkpd8eEzGPZEQW/edit
 * 2. Ganti seluruh isi Code.gs dengan kode ini, lalu Simpan.
 * 3. (Opsional, disarankan) Buka Project Settings > Script Properties,
 *    tambahkan key SCRIPT_TOKEN dengan kode rahasia acak yang sama
 *    dengan kolom Token di Admin > Google Drive & Spreadsheet.
 * 4. Klik Deploy > Manage deployments (atau New deployment > Web app):
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Salin Web app URL (.../exec) lalu klik "Simpan & Hubungkan" di Jlallah.
 */

var DEFAULT_ROOT_FOLDER_ID = '1SEvv78wTlWxXRBkOXR9Ed3Y9wD4nZcDW';
var DEFAULT_SPREADSHEET_NAME = 'Jlallah_Database';

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getRootFolder(folderId) {
  var id = String(folderId || DEFAULT_ROOT_FOLDER_ID).trim();
  return DriveApp.getFolderById(id);
}

function checkToken(bodyToken) {
  var expected = PropertiesService.getScriptProperties().getProperty('SCRIPT_TOKEN');
  if (!expected) return true;
  return String(bodyToken || '') === expected;
}

function ensureFolderPath(rootFolderId, pathStr) {
  var folder = getRootFolder(rootFolderId);
  var parts = String(pathStr || '').split('/').filter(function (p) { return p && p.trim(); });
  for (var i = 0; i < parts.length; i++) {
    var name = parts[i].trim();
    var iter = folder.getFoldersByName(name);
    folder = iter.hasNext() ? iter.next() : folder.createFolder(name);
  }
  return folder;
}

function findFolderPath(rootFolderId, pathStr) {
  var folder = getRootFolder(rootFolderId);
  var parts = String(pathStr || '').split('/').filter(function (p) { return p && p.trim(); });
  for (var i = 0; i < parts.length; i++) {
    var name = parts[i].trim();
    var iter = folder.getFoldersByName(name);
    if (!iter.hasNext()) return null;
    folder = iter.next();
  }
  return folder;
}

/** Mengambil atau membuat Google Spreadsheet "Jlallah_Database" di dalam folder Drive tujuan. */
function ensureSpreadsheet(rootFolderId, preferredName, preferredId) {
  if (preferredId && String(preferredId).trim()) {
    try {
      return SpreadsheetApp.openById(String(preferredId).trim());
    } catch (e) {
      // Lanjut cari/buat di folder tujuan bila ID tidak dapat dibuka
    }
  }
  var folder = getRootFolder(rootFolderId);
  var sheetName = String(preferredName || DEFAULT_SPREADSHEET_NAME).trim();
  var iter = folder.getFilesByName(sheetName);
  while (iter.hasNext()) {
    var f = iter.next();
    if (f.getMimeType() === MimeType.GOOGLE_SHEETS && !f.isTrashed()) {
      return SpreadsheetApp.openById(f.getId());
    }
  }
  var ss = SpreadsheetApp.create(sheetName);
  var file = DriveApp.getFileById(ss.getId());
  file.moveTo(folder);
  return ss;
}

function stringifyCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    var s = JSON.stringify(v);
    return s.length > 45000 ? s.slice(0, 45000) + '...' : s;
  }
  var str = String(v);
  // Cegah formula injection di sel Spreadsheet
  if (/^[=+\-@]/.test(str)) str = "'" + str;
  return str.length > 45000 ? str.slice(0, 45000) + '...' : str;
}

function writeSheetTable(ss, tabName, headers, rows) {
  var safeName = String(tabName || 'data').slice(0, 95);
  var sheet = ss.getSheetByName(safeName);
  if (!sheet) {
    sheet = ss.insertSheet(safeName);
  }
  sheet.clearContents();

  var cols = Array.isArray(headers) ? headers : [];
  if (!cols.length && Array.isArray(rows) && rows.length && typeof rows[0] === 'object') {
    cols = Object.keys(rows[0]);
  }
  if (!cols.length) {
    sheet.getRange(1, 1, 1, 1).setValues([['kosong']]);
    return 0;
  }

  var matrix = [cols];
  var list = Array.isArray(rows) ? rows : [];
  for (var i = 0; i < list.length; i++) {
    var row = list[i];
    var line = [];
    for (var c = 0; c < cols.length; c++) {
      line.push(stringifyCell(row ? row[cols[c]] : ''));
    }
    matrix.push(line);
  }
  sheet.getRange(1, 1, matrix.length, cols.length).setValues(matrix);
  sheet.setFrozenRows(1);
  return list.length;
}

function doGet() {
  try {
    var root = getRootFolder(DEFAULT_ROOT_FOLDER_ID);
    var ss = ensureSpreadsheet(DEFAULT_ROOT_FOLDER_ID, DEFAULT_SPREADSHEET_NAME);
    return jsonOut({
      ok: true,
      service: 'jlallah-drive-sheets',
      folderId: root.getId(),
      folderName: root.getName(),
      folderUrl: root.getUrl(),
      spreadsheetId: ss.getId(),
      spreadsheetName: ss.getName(),
      spreadsheetUrl: ss.getUrl(),
    });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOut({ ok: false, error: 'Payload kosong.' });
    }
    var req = JSON.parse(e.postData.contents);
    if (!checkToken(req.token)) {
      return jsonOut({ ok: false, error: 'Token Apps Script tidak sesuai.' });
    }

    var action = String(req.action || '');
    var rootId = req.folderId || DEFAULT_ROOT_FOLDER_ID;

    if (action === 'ping') {
      var root = getRootFolder(rootId);
      var ss = ensureSpreadsheet(rootId, req.spreadsheetName || DEFAULT_SPREADSHEET_NAME, req.spreadsheetId);
      return jsonOut({
        ok: true,
        folderId: root.getId(),
        folderName: root.getName(),
        folderUrl: root.getUrl(),
        spreadsheetId: ss.getId(),
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
      });
    }

    if (action === 'ensure_folder') {
      var ensured = ensureFolderPath(rootId, req.folder);
      return jsonOut({
        ok: true,
        id: ensured.getId(),
        name: ensured.getName(),
        webViewLink: ensured.getUrl(),
      });
    }

    if (action === 'upload') {
      var name = String(req.name || '').trim();
      var mimeType = String(req.mimeType || 'application/octet-stream');
      var dataBase64 = String(req.dataBase64 || '');
      if (!name || !dataBase64) {
        return jsonOut({ ok: false, error: 'Nama berkas dan dataBase64 wajib diisi.' });
      }
      var target = ensureFolderPath(rootId, req.folder || 'Jlallah');
      var bytes = Utilities.base64Decode(dataBase64);
      var blob = Utilities.newBlob(bytes, mimeType, name);
      var created = target.createFile(blob);

      if (req.saveAsLatest) {
        var existing = target.getFilesByName(req.saveAsLatest);
        while (existing.hasNext()) {
          existing.next().setTrashed(true);
        }
        target.createFile(Utilities.newBlob(bytes, mimeType, req.saveAsLatest));
      }

      return jsonOut({
        ok: true,
        id: created.getId(),
        name: created.getName(),
        webViewLink: created.getUrl(),
        directUrl: 'https://drive.google.com/uc?export=view&id=' + created.getId(),
      });
    }

    if (action === 'get_file') {
      var fileId = String(req.fileId || '').trim();
      if (!fileId) return jsonOut({ ok: false, error: 'fileId wajib diisi.' });
      var f = DriveApp.getFileById(fileId);
      var fBlob = f.getBlob();
      return jsonOut({
        ok: true,
        id: f.getId(),
        name: f.getName(),
        mimeType: fBlob.getContentType(),
        dataBase64: Utilities.base64Encode(fBlob.getBytes()),
      });
    }

    if (action === 'sync_sheets') {
      var dbSheet = ensureSpreadsheet(rootId, req.spreadsheetName || DEFAULT_SPREADSHEET_NAME, req.spreadsheetId);
      var sheets = Array.isArray(req.sheets) ? req.sheets : [];
      var totalRows = 0;
      var updated = [];

      for (var i = 0; i < sheets.length; i++) {
        var item = sheets[i];
        if (!item || !item.name) continue;
        var count = writeSheetTable(dbSheet, item.name, item.headers || [], item.rows || []);
        totalRows += count;
        updated.push({ name: item.name, rows: count });
      }

      // Hapus tab bawaan "Sheet1" bila tab Jlallah sudah dibuat
      var defaultTab = dbSheet.getSheetByName('Sheet1');
      if (defaultTab && dbSheet.getSheets().length > 1) {
        dbSheet.deleteSheet(defaultTab);
      }

      return jsonOut({
        ok: true,
        spreadsheetId: dbSheet.getId(),
        spreadsheetName: dbSheet.getName(),
        spreadsheetUrl: dbSheet.getUrl(),
        sheetsUpdated: updated.length,
        totalRows: totalRows,
        syncedAt: new Date().toISOString(),
      });
    }

    if (action === 'latest_backup') {
      var backupFolder = findFolderPath(rootId, req.folder || 'Jlallah/Backup/Database');
      if (!backupFolder) {
        return jsonOut({ ok: false, error: 'Folder backup belum ada di Google Drive.' });
      }
      var files = backupFolder.getFiles();
      var latest = null;
      while (files.hasNext()) {
        var bf = files.next();
        var fname = bf.getName();
        if (!/\.json\.gz$/i.test(fname)) continue;
        if (!latest || bf.getLastUpdated().getTime() > latest.getLastUpdated().getTime()) {
          latest = bf;
        }
      }
      if (!latest) {
        return jsonOut({ ok: false, error: 'Belum ada berkas backup .json.gz di Google Drive.' });
      }
      return jsonOut({
        ok: true,
        id: latest.getId(),
        name: latest.getName(),
        updatedAt: latest.getLastUpdated().toISOString(),
        dataBase64: Utilities.base64Encode(latest.getBlob().getBytes()),
      });
    }

    return jsonOut({ ok: false, error: 'Aksi tidak dikenal: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
