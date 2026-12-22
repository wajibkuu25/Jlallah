import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import { LABELS, type QuestionDraft } from './questions';
import { bad } from './http';

export interface ParsedImage { name: string; data: Buffer }
/** Draft hasil baca berkas; gambar masih berupa buffer, belum disimpan. */
export interface ParsedQuestion {
  source: string; // "Baris 5" atau "SOAL 001"
  draft: QuestionDraft;
  images: { question: ParsedImage[]; explanation: ParsedImage[]; options: Record<string, ParsedImage> };
  notes: string[];
}
export interface ParseResult { items: ParsedQuestion[]; warnings: string[] }
const MAX_QUESTIONS = 2000;

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
export const emptyDraft = (): QuestionDraft => ({
  code: '', category: '', subcategory: '', type: 'teks', body: '',
  options: LABELS.map((label) => ({ label, body: '', mediaId: null, weight: null })),
  answer: '', explanation: '', questionMedia: [], explanationMedia: [], difficulty: 'sedang', status: 'draf',
});
const difficulty = (v: string): QuestionDraft['difficulty'] => (/mudah|easy/i.test(v) ? 'mudah' : /sulit|sukar|hard/i.test(v) ? 'sulit' : 'sedang');
const status = (v: string): QuestionDraft['status'] => (/^(terbit|publish(ed)?|aktif|ya|yes)$/i.test(v.trim()) ? 'terbit' : 'draf');

/** Menerima "C", "C.", "Jawaban C", atau bobot "A=5, B=4, C=3". */
export function applyAnswer(d: QuestionDraft, raw: string) {
  const pairs = [...raw.matchAll(/\b([A-Ea-e])\s*[=:]\s*(-?\d+(?:[.,]\d+)?)/g)];
  if (pairs.length >= 2) {
    for (const p of pairs) d.options[LABELS.indexOf(p[1].toUpperCase())].weight = Number(p[2].replace(',', '.'));
    return;
  }
  const m = raw.trim().match(/^(?:jawaban\s*)?\(?([A-Ea-e])\)?[.\s]*$/i);
  d.answer = m ? m[1].toUpperCase() : raw.trim().slice(0, 20).toUpperCase();
}

async function assertZip(buf: Buffer, inner: string, label: string) {
  if (buf.subarray(0, 2).toString() !== 'PK') throw bad(`Berkas ini bukan ${label}.`);
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(buf); } catch { throw bad(`Berkas ${label} rusak dan tidak bisa dibuka.`); }
  if (!zip.file(inner)) throw bad(`Berkas ini bukan ${label}.`);
  // Tolak berkas yang mengembang terlalu besar saat dibuka (zip bomb).
  let total = 0;
  zip.forEach((_, f) => { total += (f as any)._data?.uncompressedSize || 0; });
  if (total > 250 * 1024 * 1024) throw bad('Isi berkas terlalu besar. Pecah menjadi beberapa berkas.');
  return zip;
}

// ---------- EXCEL ----------
const COLS: Record<string, string> = {
  kodesoal: 'code', kode: 'code', kategori: 'category', subkategori: 'subcategory', jenissoal: 'type', pertanyaan: 'body', soal: 'body',
  pilihana: 'A', pilihanb: 'B', pilihanc: 'C', pilihand: 'D', pilihane: 'E', kuncijawaban: 'answer', kunci: 'answer', pembahasan: 'explanation',
  gambarsoal: 'qimg', gambarpembahasan: 'eimg', tingkatkesulitan: 'difficulty', statuspublikasi: 'status', status: 'status',
  bobota: 'wA', bobotb: 'wB', bobotc: 'wC', bobotd: 'wD', bobote: 'wE',
};
function cellText(c: ExcelJS.Cell): string {
  const v: any = c.value;
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((r: any) => (r.font?.vertAlign === 'superscript' ? sup(r.text) : r.text)).join('').trim();
    if ('result' in v || 'formula' in v) return String(v.result ?? '').trim();
    if (v.text !== undefined) return typeof v.text === 'object' ? (v.text.richText || []).map((r: any) => r.text).join('').trim() : String(v.text).trim();
    if (v.error) return '';
    if (v instanceof Date) return (c.text || '').trim();
  }
  // Angka berformat persen/desimal ditampilkan seperti yang terlihat di Excel.
  if (typeof v === 'number' && /%/.test(c.numFmt || '')) return `${+(v * 100).toFixed(4)}%`.replace('.', ',');
  return String(v).trim();
}

export async function parseExcel(buf: Buffer, extra: ParsedImage[]): Promise<ParseResult> {
  await assertZip(buf, 'xl/workbook.xml', 'Excel (.xlsx)');
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as any); } catch { throw bad('Berkas Excel tidak bisa dibaca. Simpan ulang sebagai .xlsx lalu coba lagi.'); }
  let ws: ExcelJS.Worksheet | undefined;
  let headerRow = 0;
  let map: Record<number, string> = {};
  for (const s of wb.worksheets) {
    for (let r = 1; r <= Math.min(10, s.rowCount); r++) {
      const m: Record<number, string> = {};
      s.getRow(r).eachCell((c, i) => { const k = COLS[key(cellText(c))]; if (k) m[i] = k; });
      if (Object.values(m).includes('body') && Object.values(m).includes('A')) { ws = s; headerRow = r; map = m; break; }
    }
    if (ws) break;
  }
  if (!ws) throw bad('Baris judul kolom tidak ditemukan. Gunakan Template Excel Jlallah.');
  const has = new Set(Object.values(map));
  const missing = [['category', 'Kategori'], ['B', 'Pilihan B'], ['answer', 'Kunci Jawaban']].filter(([k]) => !has.has(k)).map(([, n]) => n);
  if (missing.length) throw bad(`Kolom berikut tidak ada: ${missing.join(', ')}.`);

  const embedded: Record<string, ParsedImage[]> = {};
  for (const im of ws.getImages()) {
    const media: any = wb.model.media?.[Number(im.imageId)];
    const row = im.range.tl.nativeRow + 1;
    const col = im.range.tl.nativeCol + 1;
    if (media?.buffer) (embedded[`${row}:${map[col] || 'qimg'}`] ||= []).push({ name: `${media.name || 'gambar'}.${media.extension}`, data: Buffer.from(media.buffer) });
  }
  const byName = new Map(extra.map((x) => [x.name.toLowerCase(), x]));
  const items: ParsedQuestion[] = [];
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const f: Record<string, string> = {};
    for (const [i, k] of Object.entries(map)) f[k] = cellText(row.getCell(Number(i)));
    if (!Object.values(f).some(Boolean) && !embedded[`${r}:qimg`]) continue;
    if (items.length >= MAX_QUESTIONS) throw bad(`Maksimal ${MAX_QUESTIONS} soal per berkas.`);
    const d = emptyDraft();
    Object.assign(d, { code: f.code || '', category: f.category || '', subcategory: f.subcategory || '', body: f.body || '', explanation: f.explanation || '' });
    d.type = /gambar/i.test(f.type || '') ? 'gambar' : 'teks';
    d.difficulty = difficulty(f.difficulty || '');
    d.status = status(f.status || '');
    d.options.forEach((o) => {
      o.body = f[o.label] || '';
      const w = f['w' + o.label];
      if (w) o.weight = Number(w.replace(',', '.'));
    });
    applyAnswer(d, f.answer || '');
    const notes: string[] = [];
    const named = (v: string) => (v || '').split(/[;,\n]/).map((s) => s.trim()).filter(Boolean).flatMap((n) => {
      const x = byName.get(n.toLowerCase());
      if (!x) notes.push(`Gambar "${n}" tidak ikut diunggah.`);
      return x ? [x] : [];
    });
    const options: Record<string, ParsedImage> = {};
    for (const o of d.options) {
      const e = embedded[`${r}:${o.label}`]?.[0] || (/^[^\s]+\.(png|jpe?g|webp)$/i.test(o.body) ? byName.get(o.body.toLowerCase()) : undefined);
      if (e) { options[o.label] = e; if (/\.(png|jpe?g|webp)$/i.test(o.body)) o.body = ''; }
    }
    items.push({
      source: `Baris ${r}`, draft: d, notes,
      images: { question: [...(embedded[`${r}:qimg`] || []), ...named(f.qimg)], explanation: [...(embedded[`${r}:eimg`] || []), ...named(f.eimg)], options },
    });
  }
  if (!items.length) throw bad('Tidak ada soal di berkas ini. Isi soal di bawah baris judul kolom.');
  return { items, warnings: [] };
}

// ---------- WORD ----------
const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', '+': '⁺', n: 'ⁿ' };
const SUB: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉' };
const sup = (s: string) => ([...s].every((c) => SUP[c]) ? [...s].map((c) => SUP[c]).join('') : `^(${s})`);
const subs = (s: string) => ([...s].every((c) => SUB[c]) ? [...s].map((c) => SUB[c]).join('') : `_(${s})`);
const unescape = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

type Token = { text: string; images: number[]; li: boolean };
function tokenize(html: string): Token[] {
  const s = html
    .replace(/<sup>(.*?)<\/sup>/g, (_, t) => sup(t.replace(/<[^>]+>/g, '')))
    .replace(/<sub>(.*?)<\/sub>/g, (_, t) => subs(t.replace(/<[^>]+>/g, '')))
    .replace(/<img[^>]*src="media:(\d+)"[^>]*>/g, '\u0002$1\u0003')
    .replace(/<\/td>\s*<td[^>]*>/g, ' | ')
    .replace(/<td[^>]*>\s*<p>|<\/p>\s*<\/td>/g, '')
    .replace(/<li>/g, '\n\u0004')
    .replace(/<br\s*\/?>|<\/(p|li|tr|h[1-6]|table|ol|ul)>/g, '\n')
    .replace(/<[^>]+>/g, '');
  return s.split('\n').map((l) => {
    const images = [...l.matchAll(/\u0002(\d+)\u0003/g)].map((m) => Number(m[1]));
    return { text: unescape(l.replace(/\u0002\d+\u0003/g, '').replace(/\u0004/g, '')).replace(/[ \t\u00a0]+/g, ' ').trim(), images, li: l.includes('\u0004') };
  });
}

export async function parseWord(buf: Buffer): Promise<ParseResult> {
  const zip = await assertZip(buf, 'word/document.xml', 'Word (.docx)');
  const warnings: string[] = [];
  const xml = await zip.file('word/document.xml')!.async('string');
  if (xml.includes('<m:oMath')) warnings.push('Dokumen memuat rumus Equation bawaan Word yang tidak bisa dibaca otomatis. Tulis rumus sebagai LaTeX di antara tanda $ (contoh: $\\frac{1}{2}$) atau tempel sebagai gambar, lalu periksa soal terkait di preview.');
  const media: ParsedImage[] = [];
  let html = '';
  try {
    html = (await mammoth.convertToHtml({ buffer: buf }, {
      convertImage: mammoth.images.imgElement(async (img) => {
        const data = Buffer.from(await img.readAsBase64String(), 'base64');
        media.push({ name: `word-${media.length + 1}.${(img.contentType.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, data });
        return { src: `media:${media.length - 1}` };
      }),
    })).value;
  } catch { throw bad('Berkas Word tidak bisa dibaca. Simpan ulang sebagai .docx lalu coba lagi.'); }

  const items: ParsedQuestion[] = [];
  let cur: ParsedQuestion | null = null;
  let mode: 'meta' | 'body' | 'option' | 'explanation' | 'qimg' | 'eimg' | 'done' = 'meta';
  let opt = -1;
  const append = (o: any, k: string, t: string) => { if (t) o[k] = o[k] ? `${o[k]}\n${t}` : t; };

  for (const { text, images, li } of tokenize(html)) {
    const start = text.match(/^SOAL\s*(?:NO\.?|NOMOR)?\s*[:.#-]?\s*([A-Za-z]{0,8}-?\d{1,6})\s*[:.]?$/i);
    if (start) {
      if (items.length >= MAX_QUESTIONS) throw bad(`Maksimal ${MAX_QUESTIONS} soal per berkas.`);
      cur = { source: `SOAL ${start[1]}`, draft: emptyDraft(), images: { question: [], explanation: [], options: {} }, notes: [] };
      if (/[A-Za-z]/.test(start[1])) cur.draft.code = start[1].toUpperCase();
      items.push(cur);
      mode = 'meta'; opt = -1;
      continue;
    }
    if (!cur) continue;
    const d = cur.draft;
    let line = text;
    const label = text.match(/^(kode soal|kode|kategori|sub ?kategori|jenis soal|tingkat kesulitan|kesulitan|status publikasi|status|pertanyaan|kunci jawaban|kunci|jawaban|bobot|pembahasan|gambar pembahasan|gambar soal|gambar)\s*:\s*(.*)$/i);
    if (label) {
      const k = key(label[1]);
      line = '';
      const v = label[2].trim();
      if (k === 'kode' || k === 'kodesoal') d.code = v;
      else if (k === 'kategori') d.category = v;
      else if (k === 'subkategori') d.subcategory = v;
      else if (k === 'jenissoal') d.type = /gambar/i.test(v) ? 'gambar' : 'teks';
      else if (k.includes('kesulitan')) d.difficulty = difficulty(v);
      else if (k.startsWith('status')) d.status = status(v);
      else if (k === 'pertanyaan') { mode = 'body'; line = v; }
      else if (k.startsWith('kunci') || k === 'jawaban' || k === 'bobot') { applyAnswer(d, v); mode = 'done'; }
      else if (k === 'pembahasan') { mode = 'explanation'; line = v; }
      else if (k === 'gambarpembahasan') mode = 'eimg';
      else mode = 'qimg';
    } else if (mode === 'body' || mode === 'option' || mode === 'qimg') {
      const m = text.match(/^([A-Ea-e])\s*[.)]\s*(.*)$/);
      const next = opt + 1;
      if (m && LABELS.indexOf(m[1].toUpperCase()) === next) { mode = 'option'; opt = next; d.options[opt].body = m[2]; line = ''; }
      // Pilihan yang dibuat dengan penomoran otomatis Word tidak membawa huruf A-E.
      else if (li && next < 5 && (text || images.length) && (mode === 'option' || d.body || cur.images.question.length)) { mode = 'option'; opt = next; d.options[opt].body = text; line = ''; }
    }
    if (line) {
      if (mode === 'body') append(d, 'body', line);
      else if (mode === 'option') append(d.options[opt], 'body', line);
      else if (mode === 'explanation') append(d, 'explanation', line);
    }
    for (const i of images) {
      if (mode === 'option') cur.images.options[LABELS[opt]] = media[i];
      else if (mode === 'explanation' || mode === 'eimg') cur.images.explanation.push(media[i]);
      else cur.images.question.push(media[i]);
    }
  }
  if (!items.length) throw bad('Tidak ada soal yang terbaca. Setiap soal harus diawali baris "SOAL 001". Gunakan Template Word Jlallah.');
  return { items, warnings };
}
