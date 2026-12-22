import { useEffect } from 'react';
import { api } from '../../lib/api';
import { dateTime, useLoad } from '../../lib/util';
import { Badge, Button, Empty, Load, Notice, PageHead, Panel, Stats, useAction, useUi } from '../../components/ui';

const T: Record<string, ['kuning' | 'hijau' | 'merah', string]> = { menunggu: ['kuning', 'Menunggu'], tersinkron: ['hijau', 'Tersinkron'], gagal: ['merah', 'Gagal'] };
export default function Drive() {
  const s = useLoad(() => api.get('/admin/drive'), []);
  const { busy, run } = useAction();
  const { ask, toast } = useUi();
  useEffect(() => { const f = () => void s.reload(); window.addEventListener('focus', f); return () => window.removeEventListener('focus', f); }, [s.reload]);
  useEffect(() => { if (!s.data?.counts.menunggu) return; const t = setTimeout(() => void s.reload(), 3000); return () => clearTimeout(t); }, [s.data, s.reload]);
  // Google menolak dibuka di dalam bingkai, jadi izin selalu dibuka di tab baru.
  const connect = () => { const w = window.open('about:blank', '_blank'); void run(async () => { try { const { url } = await api.post('/admin/drive/connect'); if (w) w.location.href = url; else toast('Izinkan pop-up di browser, lalu tekan lagi.', true); } catch (e) { w?.close(); throw e; } }); };
  const act = async (p: string, m: string) => { await run(() => api.post(p), m); void s.reload(); };
  return (
    <>
      <PageHead title="Google Drive" desc="Salinan dokumen soal, gambar, dan backup. Data utama tetap di database." />
      <Load state={s}>{(d) => <div className="space-y-6">
        <Panel title="Koneksi">{d.status.connected ? <div className="flex flex-wrap items-center justify-between gap-4"><p><Badge tone="hijau">Terhubung</Badge> <span className="ml-2">{d.status.mode === 'service_account' ? 'Service account' : d.status.account || 'Akun Google'}</span></p><div className="flex flex-wrap gap-2"><Button busy={busy} onClick={() => act('/admin/drive/sync', 'Sinkronisasi dimulai')}>Sinkronkan</Button><Button variant="garis" busy={busy} onClick={() => act('/admin/backup/drive', 'Backup masuk antrean')}>Backup sekarang</Button>{d.status.mode === 'oauth' && <Button variant="bahaya" busy={busy} onClick={async () => { if (await ask({ title: 'Putuskan Google Drive?', body: 'Berkas yang sudah ada di Drive tidak dihapus. Unggahan dan backup berikutnya berhenti.', confirm: 'Putuskan', danger: true })) await act('/admin/drive/disconnect', 'Google Drive diputuskan'); }}>Putuskan</Button>}</div></div>
          : d.status.oauthReady ? <div className="space-y-4"><p>Masuk dengan akun Google yang akan menyimpan berkas. Jlallah hanya bisa mengakses berkas yang dibuatnya sendiri.</p><Button variant="utama" busy={busy} onClick={connect}>Hubungkan Google Drive</Button><p className="text-sm text-soft">Alamat callback yang harus terdaftar di Google Cloud: <code className="break-all">{d.status.redirectUri}</code></p></div>
          : <Notice tone="kuning"><p>Google Drive belum dikonfigurasi. Aplikasi tetap berjalan normal tanpa Drive.</p><p className="mt-2">Isi di environment server: <b>{d.status.missing.join(', ')}</b>. Langkah lengkap ada di docs/GOOGLE_DRIVE.md. Alamat callback: <code className="break-all">{d.status.redirectUri}</code></p></Notice>}{d.status.rootFolderId && <p className="mt-3 text-sm text-soft">Folder tujuan: <a href={`https://drive.google.com/drive/folders/${d.status.rootFolderId}`} target="_blank" rel="noreferrer" className="break-all font-medium text-navy hover:underline">{d.status.rootFolderId}</a></p>}</Panel>
        {d.status.connected && <><Stats items={[['Tersinkron', d.counts.tersinkron], ['Menunggu', d.counts.menunggu], ['Gagal', d.counts.gagal], ['Backup terakhir', d.lastBackup ? dateTime(d.lastBackup) : 'Belum ada']]} />{d.counts.gagal > 0 && <Notice tone="merah">{d.counts.gagal} berkas gagal dikirim. Lihat penyebabnya di tabel, lalu tekan Sinkronkan untuk mencoba lagi.</Notice>}</>}
        <Panel title="Berkas">{d.files.length === 0 ? <Empty title="Belum ada berkas">Dokumen import, gambar, dan backup tercatat di sini setelah Drive terhubung.</Empty> : <div className="relative overflow-x-auto"><table className="tabel min-w-[640px]"><thead><tr><th>Nama</th><th>Folder</th><th>Status</th><th>Waktu</th></tr></thead><tbody>{d.files.map((f: any) => <tr key={f.id}><td className="font-semibold text-navy">{f.web_link ? <a href={f.web_link} target="_blank" rel="noreferrer" className="hover:underline">{f.name}</a> : f.name}</td><td className="text-soft">{f.folder}</td><td><Badge tone={T[f.status][0]}>{T[f.status][1]}</Badge>{f.error && <span className="mt-1 block max-w-xs text-merah">{f.error}</span>}</td><td className="whitespace-nowrap text-soft">{dateTime(f.synced_at || f.created_at)}</td></tr>)}</tbody></table></div>}</Panel>
      </div>}</Load>
    </>
  );
}
