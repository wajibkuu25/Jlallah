/** Memulihkan backup: npm run db:restore -- jlallah-backup-xxxx.json.gz --ya (menghapus isi database tujuan). */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { closeDb, dbKind, initDb, tx } from '../server/db';
import { BACKUP_TABLES } from '../server/lib/drive';

const [file, yes] = process.argv.slice(2);
if (!file || yes !== '--ya') {
  console.log('Pemakaian: npm run db:restore -- <berkas.json.gz> --ya\nSeluruh isi database tujuan akan diganti dengan isi backup.');
  process.exit(1);
}
const dump = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString());
if (dump.app !== 'jlallah') throw new Error('Berkas ini bukan backup Jlallah.');
await initDb();
await tx(async (q) => {
  await q(`TRUNCATE ${BACKUP_TABLES.join(', ')}, refresh_tokens CASCADE`);
  for (const t of BACKUP_TABLES) {
    const jsonCols = new Set((await q(`SELECT column_name AS c FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1 AND data_type='jsonb'`, [t])).map((r) => r.c));
    for (const row of dump.tables[t] || []) {
      const cols = Object.keys(row);
      const vals = cols.map((c) => (jsonCols.has(c) ? JSON.stringify(row[c]) : row[c]?.$b64 !== undefined ? Buffer.from(row[c].$b64, 'base64') : row[c]));
      await q(`INSERT INTO ${t} (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${cols.map((c, i) => `$${i + 1}${jsonCols.has(c) ? '::jsonb' : ''}`).join(',')})`, vals);
    }
    console.log(`${t}: ${(dump.tables[t] || []).length} baris`);
  }
});
console.log(`Selesai dipulihkan ke database ${dbKind}.`);
await closeDb();
