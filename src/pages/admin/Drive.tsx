import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { dateTime, useLoad } from '../../lib/util';
import { Badge, Button, Empty, Load, Notice, PageHead, Panel, Stats, useAction, useUi } from '../../components/ui';

const T: Record<string, ['kuning' | 'hijau' | 'merah', string]> = { menunggu: ['kuning', 'Menunggu'], tersinkron: ['hijau', 'Tersinkron'], gagal: ['merah', 'Gagal'] };

export default function Drive() {
  const s = useLoad(() => api.get('/admin/drive'), []);
  const { busy, run } = useAction();
  const { ask, toast } = useUi();
  const [scriptUrl, setScriptUrl] = useState('');
  const [scriptToken, setScriptToken] = useState('');
  const [scriptCode, setScriptCode] = useState<string | null>(null);

  useEffect(() => {
    if (s.data?.status.appsScriptUrl && !scriptUrl) setScriptUrl(s.data.status.appsScriptUrl);
  }, [s.data, scriptUrl]);
  useEffect(() => { const f = () => void s.reload(); window.addEventListener('focus', f); return () => window.removeEventListener('focus', f); }, [s.reload]);
  useEffect(() => { if (!s.data?.counts.menunggu) return; const t = setTimeout(() => void s.reload(), 3000); return () => clearTimeout(t); }, [s.data, s.reload]);

  // Google menolak dibuka di dalam bingkai, jadi izin selalu dibuka di tab baru.
  const connect = () => {
    const w = window.open('about:blank', '_blank');
    void run(async () => {
      try {
        const { url } = await api.post('/admin/drive/connect');
        if (w) w.location.href = url;
        else toast('Izinkan pop-up di browser, lalu tekan lagi.', true);
      } catch (e) { w?.close(); throw e; }
    });
  };
  const connectScript = async (e: React.FormEvent) => {
    e.preventDefault();
    await run(() => api.post('/admin/drive/apps-script', { url: scriptUrl, token: scriptToken || undefined }), 'Google Drive & Spreadsheet terhubung');
    setScriptToken('');
    void s.reload();
  };
  const loadScript = async () => {
    if (scriptCode !== null) { setScriptCode(null); return; }
    await run(async () => {
      const res = await api.get<{ code: string }>('/admin/drive/script');
      if (res?.code) setScriptCode(res.code);
    });
  };
  const copyScript = async () => {
    if (!scriptCode) return;
    try {
      await navigator.clipboard.writeText(scriptCode);
      toast('Kode Code.gs disalin ke clipboard');
    } catch {
      toast('Tidak bisa menyalin otomatis. Pilih teks kode lalu salin manual.', true);
    }
  };
  const restore = async () => {
    const ok = await ask({
      title: 'Pulihkan database dari Google Drive?',
      body: 'Seluruh isi database saat ini akan diganti dengan backup .json.gz terbaru dari folder Jlallah/Backup/Database di Google Drive.',
      confirm: 'Pulihkan sekarang',
      danger: true,
    });
    if (!ok) return;
    await run(() => api.post('/admin/drive/restore'), 'Database berhasil dipulihkan dari Google Drive');
    void s.reload();
  };
  const act = async (p: string, m: string) => { await run(() => api.post(p), m); void s.reload(); };

  return (
    <>
      <PageHead title="Google Drive & Spreadsheet" desc="Simpan seluruh data aplikasi ke Google Spreadsheet dan semua gambar soal, jawaban bergambar, dokumen, serta backup ke Google Drive." />
      <Load state={s}>{(d) => <div className="space-y-6">
        <Panel title="Koneksi">
          {d.status.connected ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p>
                  <Badge tone="hijau">Terhubung</Badge>{' '}
                  <span className="ml-2">{d.status.mode === 'service_account' ? 'Service account' : d.status.account || 'Akun Google'}</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {d.status.mode === 'apps_script' && (
                    <Button variant="utama" busy={busy} onClick={() => act('/admin/drive/sync-sheets', 'Semua data disinkronkan ke Spreadsheet')}>Sinkronkan Spreadsheet</Button>
                  )}
                  <Button busy={busy} onClick={() => act('/admin/drive/sync', 'Sinkronisasi Drive & gambar dimulai')}>Sinkronkan Drive</Button>
                  <Button variant="garis" busy={busy} onClick={() => act('/admin/backup/drive', 'Backup masuk antrean')}>Backup sekarang</Button>
                  {d.status.mode === 'apps_script' && (
                    <Button variant="garis" busy={busy} onClick={restore}>Pulihkan dari Drive</Button>
                  )}
                  {(d.status.mode === 'oauth' || d.status.mode === 'apps_script') && (
                    <Button variant="bahaya" busy={busy} onClick={async () => {
                      if (await ask({ title: 'Putuskan Google Drive?', body: 'Berkas dan Spreadsheet yang sudah ada di Drive tidak dihapus. Unggahan dan sinkronisasi otomatis berhenti.', confirm: 'Putuskan', danger: true })) {
                        await act('/admin/drive/disconnect', 'Google Drive diputuskan');
                      }
                    }}>Putuskan</Button>
                  )}
                </div>
              </div>
              {d.status.mode === 'apps_script' && (
                <div className="rounded-md border border-line bg-mist/60 p-3 text-sm text-ink">
                  <p>
                    <b className="text-navy">Google Spreadsheet:</b>{' '}
                    {d.status.spreadsheetUrl ? (
                      <a href={d.status.spreadsheetUrl} target="_blank" rel="noreferrer" className="font-semibold text-biru hover:underline">
                        {d.status.spreadsheetName || 'Jlallah_Database'} (buka Spreadsheet)
                      </a>
                    ) : (
                      <span className="text-soft">Akan dibuat otomatis saat Sinkronkan Spreadsheet ditekan.</span>
                    )}
                  </p>
                  {d.status.lastSheetSync && (
                    <p className="mt-1 text-xs text-soft">
                      Sinkronisasi Spreadsheet terakhir: {dateTime(d.status.lastSheetSync.at)} ({d.status.lastSheetSync.sheetsUpdated} sheet, {d.status.lastSheetSync.totalRows} baris). Perubahan baru disinkronkan otomatis.
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              <form onSubmit={connectScript} className="space-y-3 rounded-lg border border-line bg-mist/60 p-4">
                <div>
                  <h3 className="text-base font-semibold text-navy">Hubungkan Google Spreadsheet & Drive via Apps Script</h3>
                  <p className="mt-1 text-sm text-soft">
                    Semua data (pengguna, bank soal, pilihan jawaban, ujian, nilai, langganan) disimpan otomatis ke Spreadsheet <b>Jlallah_Database</b>, sedangkan gambar soal, jawaban bergambar, dokumen, dan backup disimpan ke folder Google Drive Anda.
                  </p>
                </div>
                <ol className="list-decimal space-y-1 pl-5 text-xs text-soft">
                  <li>Klik <b>Lihat kode Code.gs</b> di bawah lalu salin seluruh isinya.</li>
                  <li>Tempel ke proyek Google Apps Script Anda, simpan, lalu klik <b>Deploy &gt; Web app</b> (Execute as: <b>Me</b>, Who has access: <b>Anyone</b>).</li>
                  <li>Pastikan URL Web App berakhiran <code>/exec</code> sudah benar di bawah, lalu tekan <b>Simpan &amp; Hubungkan</b>.</li>
                </ol>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-navy">URL Web App Apps Script</span>
                  <input className="input" type="url" required placeholder="https://script.google.com/macros/s/.../exec" value={scriptUrl} onChange={(e) => setScriptUrl(e.target.value)} />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-navy">Token keamanan (opsional, jika SCRIPT_TOKEN diisi di Apps Script)</span>
                  <input className="input" type="password" placeholder="Kosongkan jika tidak memakai SCRIPT_TOKEN" value={scriptToken} onChange={(e) => setScriptToken(e.target.value)} />
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" variant="utama" busy={busy}>Simpan & Hubungkan</Button>
                  <Button type="button" variant="garis" busy={busy} onClick={loadScript}>
                    {scriptCode !== null ? 'Tutup kode Code.gs' : 'Lihat kode Code.gs'}
                  </Button>
                </div>
                {scriptCode !== null && (
                  <div className="mt-3 space-y-2 rounded-md border border-line bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-soft">Tempel seluruh kode ini ke <code>Code.gs</code>, lalu Deploy sebagai Web App (Execute as: <b>Me</b>, Who has access: <b>Anyone</b>).</p>
                      <Button type="button" variant="garis" onClick={copyScript}>Salin kode</Button>
                    </div>
                    <pre className="max-h-72 overflow-auto rounded bg-mist p-3 text-xs text-ink">{scriptCode}</pre>
                  </div>
                )}
              </form>

              {d.status.oauthReady ? (
                <div className="space-y-3 border-t border-line pt-4">
                  <p className="text-sm text-soft">Atau masuk lewat Google OAuth (Jlallah hanya bisa mengakses berkas yang dibuatnya sendiri).</p>
                  <Button variant="garis" busy={busy} onClick={connect}>Hubungkan via OAuth</Button>
                  <p className="text-xs text-soft">Callback: <code className="break-all">{d.status.redirectUri}</code></p>
                </div>
              ) : (
                <Notice tone="kuning">
                  <p>Opsi OAuth belum dikonfigurasi (<b>{d.status.missing.join(', ')}</b>). Anda bisa langsung memakai Google Apps Script di atas.</p>
                </Notice>
              )}
            </div>
          )}
          {d.status.rootFolderId && (
            <p className="mt-3 text-sm text-soft">
              Folder Google Drive tujuan:{' '}
              <a href={`https://drive.google.com/drive/folders/${d.status.rootFolderId}`} target="_blank" rel="noreferrer" className="break-all font-medium text-navy hover:underline">
                {d.status.rootFolderId}
              </a>
            </p>
          )}
        </Panel>
        {d.status.connected && (
          <>
            <Stats items={[
              ['Tersinkron', d.counts.tersinkron],
              ['Menunggu', d.counts.menunggu],
              ['Gagal', d.counts.gagal],
              ['Backup terakhir', d.lastBackup ? dateTime(d.lastBackup) : 'Belum ada'],
            ]} />
            {d.counts.gagal > 0 && <Notice tone="merah">{d.counts.gagal} berkas gagal dikirim. Lihat penyebabnya di tabel, lalu tekan Sinkronkan Drive untuk mencoba lagi.</Notice>}
          </>
        )}
        <Panel title="Berkas & Gambar di Google Drive">
          {d.files.length === 0 ? (
            <Empty title="Belum ada berkas">Gambar soal, gambar jawaban, dokumen import, template, dan backup tercatat di sini setelah terhubung.</Empty>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="tabel min-w-[640px]">
                <thead><tr><th>Nama</th><th>Folder</th><th>Status</th><th>Waktu</th></tr></thead>
                <tbody>
                  {d.files.map((f: any) => (
                    <tr key={f.id}>
                      <td className="font-semibold text-navy">{f.web_link ? <a href={f.web_link} target="_blank" rel="noreferrer" className="hover:underline">{f.name}</a> : f.name}</td>
                      <td className="text-soft">{f.folder}</td>
                      <td><Badge tone={T[f.status][0]}>{T[f.status][1]}</Badge>{f.error && <span className="mt-1 block max-w-xs text-merah">{f.error}</span>}</td>
                      <td className="whitespace-nowrap text-soft">{dateTime(f.synced_at || f.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>}</Load>
    </>
  );
}
