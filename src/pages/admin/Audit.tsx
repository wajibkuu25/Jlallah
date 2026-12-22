import { useState } from 'react';
import { api } from '../../lib/api';
import { dateTime, useLoad } from '../../lib/util';
import { Load, PageHead, Pager, Panel } from '../../components/ui';

const L: Record<string, string> = {
  'konfigurasi.belajar': 'mengubah Learning Configuration', 'langganan.minta': 'meminta PREMIUM', 'langganan.setujui': 'menyetujui PREMIUM', 'langganan.tolak': 'menolak PREMIUM', 'pengguna.premium': 'memberi PREMIUM', 'pengguna.free': 'menghentikan PREMIUM', 'pengguna.reset_batas': 'mengatur ulang batas belajar',
  'auth.login': 'masuk', 'auth.register': 'mendaftar', 'auth.change_password': 'mengganti kata sandi', 'setup.super_admin': 'membuat Super Admin pertama', 'ujian.mulai': 'memulai simulasi', 'kategori.tambah': 'menambah kategori', 'kategori.ubah': 'mengubah kategori', 'kategori.hapus': 'menghapus kategori',
  'subkategori.tambah': 'menambah subkategori', 'subkategori.hapus': 'menghapus subkategori', 'soal.tambah': 'menambah soal', 'soal.ubah': 'mengubah soal', 'soal.massal.terbit': 'menerbitkan soal', 'soal.massal.draf': 'menjadikan draf soal', 'soal.massal.hapus': 'menghapus soal', 'import.unggah': 'mengunggah', 'import.konfirmasi': 'mengimpor',
  'ujian.tambah': 'membuat ujian', 'ujian.ubah': 'mengubah ujian', 'ujian.hapus': 'menghapus ujian', 'pengguna.tambah': 'menambah pengguna', 'pengguna.ubah': 'mengubah pengguna', 'pengaturan.ubah': 'mengubah pengaturan', 'drive.hubungkan': 'menghubungkan Google Drive', 'drive.putuskan': 'memutuskan Google Drive', 'drive.sinkron': 'menyinkronkan Google Drive', 'backup.drive': 'membuat backup', 'backup.unduh': 'mengunduh backup',
};
const show = (v: unknown) => (typeof v === 'boolean' ? (v ? 'aktif' : 'nonaktif') : Array.isArray(v) ? `[${v.join(', ')}]` : v === '' ? '(kosong)' : String(v));
export function actionLabel(l: { action: string; detail: any }) {
  const d = l.detail || {};
  const extra = [d.code, d.judul, d.berkas, d.name, /^(pengguna|langganan)/.test(l.action) && d.email, d.hari && `${d.hari} hari`, d.perubahan && Object.entries<any>(d.perubahan).map(([k, v]) => `${k} dari ${show(v.dari)} menjadi ${show(v.menjadi)}`).join('; '), d.jumlah !== undefined && `${d.jumlah} soal`].filter(Boolean).join(', ');
  return `${L[l.action] || l.action}${extra ? `: ${extra}` : ''}`;
}
export default function Audit() {
  const [page, setPage] = useState(1);
  const s = useLoad(() => api.get(`/admin/audit?page=${page}`), [page]);
  return <><PageHead title="Aktivitas" desc="Catatan tindakan penting oleh admin dan peserta." /><Load state={s}>{(d) => <Panel><div className="relative overflow-x-auto"><table className="tabel"><thead><tr><th>Waktu</th><th>Pengguna</th><th>Tindakan</th><th>Alamat IP</th></tr></thead><tbody>{d.items.map((l: any) => <tr key={l.id}><td className="whitespace-nowrap text-soft">{dateTime(l.created_at)}</td><td><span className="font-semibold text-navy">{l.name || 'Sistem'}</span><span className="block text-soft">{l.email}</span></td><td>{actionLabel(l)}</td><td className="text-soft">{l.ip || '-'}</td></tr>)}</tbody></table></div><Pager {...d} onPage={setPage} /></Panel>}</Load></>;
}
