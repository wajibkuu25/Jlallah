import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, session } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Button, Field, PageHead, Panel, useAction } from '../components/ui';
import { Password } from './Account';

export default function Profile() {
  const { user, setUser, signOut } = useAuth();
  const go = useNavigate();
  const a = useAction(), b = useAction();
  const [f, set] = useState({ name: user!.name, email: user!.email, currentPassword: '' });
  const [p, setP] = useState({ currentPassword: '', newPassword: '' });
  return (
    <>
      <PageHead title="Profil" actions={<Button variant="garis" onClick={async () => { await signOut(); go('/'); }}>Keluar</Button>} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel title="Data akun"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void a.run(async () => { const r = await api.patch('/auth/me', { ...f, currentPassword: f.currentPassword || undefined }); setUser(r.user); set({ ...f, currentPassword: '' }); }, 'Profil disimpan'); }}>
          <Field label="Nama"><input className="input" value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} /></Field>
          <Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => set({ ...f, email: e.target.value })} /></Field>
          {f.email.trim().toLowerCase() !== user!.email && <Field label="Kata sandi saat ini" hint="Diperlukan untuk mengganti email."><Password value={f.currentPassword} autoComplete="current-password" onChange={(v) => set({ ...f, currentPassword: v })} /></Field>}
          <Button type="submit" busy={a.busy}>Simpan profil</Button></form></Panel>
        <Panel title="Ganti kata sandi"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void b.run(async () => { session.set(await api.post('/auth/change-password', p)); setP({ currentPassword: '', newPassword: '' }); }, 'Kata sandi diganti. Perangkat lain sudah dikeluarkan.'); }}>
          <Field label="Kata sandi saat ini"><Password value={p.currentPassword} autoComplete="current-password" onChange={(v) => setP({ ...p, currentPassword: v })} /></Field>
          <Field label="Kata sandi baru" hint="Minimal 8 karakter, ada huruf dan angka."><Password value={p.newPassword} autoComplete="new-password" onChange={(v) => setP({ ...p, newPassword: v })} /></Field>
          <Button type="submit" busy={b.busy}>Ganti kata sandi</Button></form></Panel>
      </div>
    </>
  );
}
