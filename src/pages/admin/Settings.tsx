import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useLoad } from '../../lib/util';
import { Button, Check, Field, Load, Notice, PageHead, Panel, useAction } from '../../components/ui';

export default function Settings() {
  const s = useLoad(() => api.get('/admin/settings'), []);
  const [f, setF] = useState<any>(null);
  const { busy, run } = useAction();
  useEffect(() => { if (s.data) setF({ registration_open: s.data.registration_open, backup_interval_hours: s.data.backup_interval_hours }); }, [s.data]);
  return (
    <><PageHead title="Pengaturan" /><Load state={s}>{(d) => f && <div className="grid items-start gap-6 lg:grid-cols-2">
      <Panel title="Umum"><div className="space-y-5"><Check label="Pendaftaran dibuka" hint="Bila dimatikan, akun baru hanya bisa dibuat oleh Super Admin." checked={f.registration_open} onChange={(v) => setF({ ...f, registration_open: v })} />
        <Field label="Backup otomatis ke Google Drive"><select className="input" value={f.backup_interval_hours} onChange={(e) => setF({ ...f, backup_interval_hours: +e.target.value })}>{[...new Set([0, 6, 12, 24, 72, 168, f.backup_interval_hours])].sort((a, b) => a - b).map((h) => <option key={h} value={h}>{h === 0 ? 'Tidak otomatis' : h < 24 ? `Setiap ${h} jam` : `Setiap ${h / 24} hari`}</option>)}</select></Field>
        <Button busy={busy} onClick={() => run(() => api.put('/admin/settings', f), 'Pengaturan disimpan')}>Simpan pengaturan</Button></div></Panel>
      <Panel title="Data"><div className="space-y-4">{d.database === 'lokal' ? <Notice tone="kuning">Memakai database sementara. Unduh backup sebelum aplikasi dipasang ulang.</Notice> : <Notice tone="hijau">Terhubung ke PostgreSQL.</Notice>}<p className="text-soft">Backup berisi seluruh soal, akun, dan nilai. Simpan di tempat aman karena memuat data pribadi peserta.</p><Button variant="garis" busy={busy} onClick={() => run(() => api.download('/admin/backup/download', 'jlallah-backup.json.gz'), 'Backup diunduh')}>Unduh backup</Button><p><a href="/api/v1/docs/" target="_blank" rel="noreferrer" className="font-semibold text-navy underline underline-offset-2">Buka dokumentasi API</a></p></div></Panel>
    </div>}</Load></>
  );
}
