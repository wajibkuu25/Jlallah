import ExcelJS from 'exceljs';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import type { CategoryInfo } from './questions';

const HEAD = ['Kode Soal', 'Kategori', 'Subkategori', 'Jenis Soal', 'Pertanyaan', 'Pilihan A', 'Pilihan B', 'Pilihan C', 'Pilihan D', 'Pilihan E', 'Kunci Jawaban', 'Pembahasan', 'Gambar Soal', 'Gambar Pembahasan', 'Tingkat Kesulitan', 'Status Publikasi', 'Bobot A', 'Bobot B', 'Bobot C', 'Bobot D', 'Bobot E'];
const WIDTH = [14, 11, 20, 12, 50, 24, 24, 24, 24, 24, 15, 44, 20, 20, 17, 17, 9, 9, 9, 9, 9];

export const EXAMPLES = [
  { code: 'CONTOH-TIU-01', cat: 'TIU', sub: 'Aritmetika', body: 'Jika 5 + 5 = 10, berapakah hasil 10 × 5?', o: ['25', '40', '50', '60', '70'], key: 'C', ex: 'Hasil perkalian 10 × 5 adalah 50.', w: [] as number[] },
  { code: 'CONTOH-TIU-02', cat: 'TIU', sub: 'Numerik', body: 'Nilai dari $\\frac{3}{4} + \\frac{1}{8}$ adalah ...', o: ['$\\frac{4}{12}$', '$\\frac{5}{8}$', '$\\frac{7}{8}$', '$\\frac{3}{8}$', '1'], key: 'C', ex: 'Samakan penyebut: $\\frac{6}{8} + \\frac{1}{8} = \\frac{7}{8}$.', w: [] },
  { code: 'CONTOH-TKP-01', cat: 'TKP', sub: 'Pelayanan Publik', body: 'Seorang warga datang lima menit sebelum loket tutup dengan berkas yang belum lengkap. Sikap Anda ...', o: ['Meminta warga kembali besok tanpa penjelasan', 'Memeriksa berkas, menjelaskan kekurangannya, dan membantu semampunya sebelum tutup', 'Menerima berkas dan membiarkannya sampai besok', 'Menyerahkan urusan itu kepada rekan', 'Memberi daftar persyaratan lalu menutup loket'], key: '', ex: 'Pilihan terbaik tetap melayani sekaligus memberi kejelasan kepada warga.', w: [1, 5, 2, 3, 4] },
];

export async function excelTemplate(cats: CategoryInfo[]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Soal', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = HEAD.map((header, i) => ({ header, width: WIDTH[i] }));
  const hr = ws.getRow(1);
  hr.height = 26;
  hr.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF12284C' } }; c.alignment = { vertical: 'middle' }; });
  for (const e of EXAMPLES) ws.addRow([e.code, e.cat, e.sub, 'Teks', e.body, ...e.o, e.key, e.ex, '', '', 'Mudah', 'Draf', ...e.w]);
  ws.eachRow((r, n) => { if (n > 1) r.alignment = { wrapText: true, vertical: 'top' }; });
  const ref = wb.addWorksheet('Daftar Kategori');
  ref.columns = [{ header: 'Kategori', width: 12 }, { header: 'Subkategori', width: 30 }, { header: 'Penilaian', width: 34 }];
  ref.getRow(1).font = { bold: true };
  for (const c of cats) for (const s of c.subs.length ? c.subs : [{ name: '' }]) ref.addRow([c.code, s.name, c.scoring_type === 'bobot' ? 'Bobot per pilihan (isi Bobot A-E)' : 'Benar/salah (isi Kunci Jawaban)']);
  for (let r = 2; r <= 1001; r++) {
    ws.getCell(r, 2).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${cats.map((c) => c.code).join(',').slice(0, 250)}"`] };
    ws.getCell(r, 4).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Teks,Gambar"'] };
    ws.getCell(r, 15).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Mudah,Sedang,Sulit"'] };
    ws.getCell(r, 16).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Draf,Terbit"'] };
  }
  const p = wb.addWorksheet('Petunjuk');
  p.getColumn(1).width = 110;
  [
    'Cara mengisi template soal Jlallah',
    '1. Isi satu soal per baris di lembar "Soal". Hapus baris contoh sebelum mengunggah.',
    '2. Kategori dan Subkategori harus sama dengan lembar "Daftar Kategori".',
    '3. TWK dan TIU: isi Kunci Jawaban dengan huruf A sampai E.',
    '4. TKP: kosongkan Kunci Jawaban, lalu isi Bobot A sampai Bobot E (misalnya 1 sampai 5).',
    '5. Kode Soal boleh kosong. Sistem akan membuatkannya.',
    '6. Gambar: tempel langsung dengan sudut kiri atas gambar berada di sel Gambar Soal, Gambar Pembahasan, atau Pilihan A-E.',
    '   Bisa juga menulis nama berkas (contoh: pola1.png) di sel itu, lalu unggah gambarnya bersamaan dengan Excel.',
    '7. Rumus matematika: tulis LaTeX di antara tanda dolar, contoh $\\frac{1}{2}$ atau $x^2$.',
    '8. Status Publikasi: Draf atau Terbit. Soal selalu masuk preview dulu sebelum disimpan.',
  ].forEach((t, i) => { const c = p.getCell(i + 1, 1); c.value = t; c.alignment = { wrapText: true }; if (!i) c.font = { bold: true, size: 14 }; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function wordTemplate() {
  const line = (t: string, bold = false) => new Paragraph({ children: [new TextRun({ text: t, bold })], spacing: { after: 80 } });
  const kids: Paragraph[] = [
    new Paragraph({ text: 'Template Soal Jlallah', heading: HeadingLevel.TITLE }),
    line('Setiap soal diawali baris SOAL dan nomornya. Ganti contoh di bawah dengan soal Anda. Teks sebelum "SOAL" pertama diabaikan.'),
    line('Gambar soal: sisipkan di bawah teks pertanyaan. Gambar pembahasan: sisipkan di bawah teks pembahasan. Gambar pilihan: sisipkan di baris pilihannya.'),
    line('Rumus: tulis LaTeX di antara tanda dolar, contoh $\\frac{1}{2}$. TKP memakai baris "Bobot", bukan "Kunci Jawaban".'),
  ];
  EXAMPLES.forEach((e, i) => {
    kids.push(
      new Paragraph({ text: `SOAL ${String(i + 1).padStart(3, '0')}`, heading: HeadingLevel.HEADING_2, spacing: { before: 360, after: 120 } }),
      line(`Kode: ${e.code}`), line(`Kategori: ${e.cat}`), line(`Subkategori: ${e.sub}`), line('Tingkat Kesulitan: Mudah'),
      line('Pertanyaan:', true), line(e.body), ...e.o.map((o, k) => line(`${'ABCDE'[k]}. ${o}`)),
      line(e.key ? `Kunci Jawaban: ${e.key}` : `Bobot: ${e.w.map((w, k) => `${'ABCDE'[k]}=${w}`).join(', ')}`),
      line('Pembahasan:', true), line(e.ex));
  });
  return Packer.toBuffer(new Document({ sections: [{ children: kids }] }));
}
