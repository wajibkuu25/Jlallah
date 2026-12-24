import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useLoad } from '../lib/util';
import { Button, Field, Logo, Notice } from '../components/ui';

export function Password({ value, onChange, autoComplete }: { value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return <span className="relative block"><input className="input pr-12" type={show ? 'text' : 'password'} required value={value} autoComplete={autoComplete} onChange={(e) => onChange(e.target.value)} /><button type="button" aria-label={show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'} onClick={() => setShow(!show)} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-soft hover:text-navy">{show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}</button></span>;
}
function Frame({ title, desc, children }: { title: string; desc?: ReactNode; children: ReactNode }) {
  useEffect(() => { document.title = `${title} - Jlallah`; }, [title]);
  return <div className="grid min-h-dvh grid-rows-[auto_1fr] bg-mist"><header className="bg-navy px-4 py-4 md:px-8"><div className="mx-auto flex max-w-6xl items-center justify-between"><Link to="/" aria-label="Kembali ke beranda"><Logo light /></Link><Link to="/" className="text-sm font-semibold text-white/85 hover:text-white">Beranda</Link></div></header><main className="mx-auto w-full max-w-md px-4 py-10 md:py-16"><h1 className="text-3xl">{title}</h1>{desc && <p className="mt-2 leading-relaxed text-soft">{desc}</p>}<div className="mt-7">{children}</div></main></div>;
}
function useSubmit(path: string, body: () => any, done: () => void) {
  const { signIn } = useAuth();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { signIn(await api.post(path, body())); done(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return { busy, err, submit };
}
const homeOf = (r?: string) => (r === 'super_admin' ? '/admin' : '/belajar');

interface DemoAccount { label: string; badge: string; desc: string; role: string; email: string; password: string }

export function Login() {
  const { user, signIn } = useAuth();
  const from = (useLocation().state as any)?.from as string | undefined;
  const st = useLoad(() => api.get<{ demoMode?: boolean; demoAccounts?: DemoAccount[] }>('/auth/status'), []);
  const [f, set] = useState({ email: '', password: '' });
  const [demoBusy, setDemoBusy] = useState<string | null>(null);
  const [demoErr, setDemoErr] = useState('');
  const { busy, err, submit } = useSubmit('/auth/login', () => f, () => {});
  if (user) return <Navigate to={from && (user.role === 'super_admin' || !from.startsWith('/admin')) ? from : homeOf(user.role)} replace />;
  const instantLogin = async (acc: DemoAccount) => {
    set({ email: acc.email, password: acc.password });
    setDemoBusy(acc.email);
    setDemoErr('');
    try {
      signIn(await api.post('/auth/login', { email: acc.email, password: acc.password }));
    } catch (x: any) {
      setDemoErr(x.message);
    } finally {
      setDemoBusy(null);
    }
  };
  const demos = st.data?.demoMode ? (st.data.demoAccounts || []) : [];
  return (
    <Frame title="Masuk">
      {demos.length > 0 && (
        <div className="mb-7 space-y-3 rounded-lg border border-line bg-white p-4">
          <div>
            <p className="text-sm font-bold text-navy">Login instan uji coba</p>
            <p className="mt-0.5 text-xs text-soft">Klik tombol masuk untuk langsung mencoba, atau gunakan email dan kata sandi berikut.</p>
          </div>
          {demoErr && <Notice tone="merah">{demoErr}</Notice>}
          <div className="space-y-2.5">
            {demos.map((acc) => (
              <div key={acc.email} className="rounded-md border border-line bg-mist/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-navy">{acc.label}</p>
                    <p className="text-xs text-soft">{acc.desc}</p>
                  </div>
                  <Button
                    type="button"
                    small
                    variant={acc.role === 'super_admin' ? 'utama' : 'garis'}
                    busy={demoBusy === acc.email}
                    disabled={busy || demoBusy !== null}
                    onClick={() => void instantLogin(acc)}
                  >
                    Masuk instan
                  </Button>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-line/70 pt-2 text-xs text-ink">
                  <span>Email: <code className="font-semibold text-navy">{acc.email}</code></span>
                  <span>Sandi: <code className="font-semibold text-navy">{acc.password}</code></span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <form onSubmit={submit} className="space-y-5">{err && <Notice tone="merah">{err}</Notice>}
        <Field label="Email"><input className="input" type="email" required autoComplete="email" autoFocus value={f.email} onChange={(e) => set({ ...f, email: e.target.value })} /></Field>
        <Field label="Kata sandi"><Password value={f.password} autoComplete="current-password" onChange={(password) => set({ ...f, password })} /></Field>
        <Button type="submit" busy={busy} className="w-full">Masuk</Button>
      </form>
      <p className="mt-6 text-soft">Belum punya akun? <Link to="/daftar" className="font-semibold text-navy underline underline-offset-2">Daftar</Link></p>
      <p className="mt-2 text-sm text-soft">Lupa kata sandi? Minta Super Admin mengaturnya ulang.</p>
    </Frame>
  );
}
export function Register() {
  const { user } = useAuth();
  const st = useLoad(() => api.get('/auth/status'), []);
  const [f, set] = useState({ name: '', email: '', password: '' });
  const { busy, err, submit } = useSubmit('/auth/register', () => f, () => {});
  if (user) return <Navigate to={homeOf(user.role)} replace />;
  return (
    <Frame title="Buat akun" desc="Riwayat dan nilai Anda tersimpan di akun ini.">
      {st.data?.registrationOpen === false ? <Notice tone="kuning">Pendaftaran sedang ditutup oleh admin.</Notice> : (
        <form onSubmit={submit} className="space-y-5">{err && <Notice tone="merah">{err}</Notice>}
          <Field label="Nama"><input className="input" required autoComplete="name" value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} /></Field>
          <Field label="Email"><input className="input" type="email" required autoComplete="email" value={f.email} onChange={(e) => set({ ...f, email: e.target.value })} /></Field>
          <Field label="Kata sandi" hint="Minimal 8 karakter, ada huruf dan angka."><Password value={f.password} autoComplete="new-password" onChange={(password) => set({ ...f, password })} /></Field>
          <Button type="submit" busy={busy} className="w-full">Buat akun</Button>
        </form>)}
      <p className="mt-6 text-soft">Sudah punya akun? <Link to="/masuk" className="font-semibold text-navy underline underline-offset-2">Masuk</Link></p>
    </Frame>
  );
}
export function Setup() {
  const go = useNavigate();
  const st = useLoad(() => api.get('/auth/status'), []);
  const [f, set] = useState({ name: '', email: '', password: '', setupKey: '' });
  const { busy, err, submit } = useSubmit('/auth/setup', () => f, () => go('/admin'));
  if (st.data && !st.data.needsSetup && !busy) return <Navigate to="/masuk" replace />;
  return (
    <Frame title="Buat Super Admin" desc="Akun pertama ini mengelola soal, ujian, dan pengguna. Halaman ini tertutup otomatis setelah akun dibuat.">
      <form onSubmit={submit} className="space-y-5">{err && <Notice tone="merah">{err}</Notice>}
        <Field label="Nama"><input className="input" required value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} /></Field>
        <Field label="Email"><input className="input" type="email" required autoComplete="email" value={f.email} onChange={(e) => set({ ...f, email: e.target.value })} /></Field>
        <Field label="Kata sandi" hint="Minimal 8 karakter, ada huruf dan angka."><Password value={f.password} autoComplete="new-password" onChange={(password) => set({ ...f, password })} /></Field>
        {st.data?.setupKeyRequired && <Field label="Kunci setup" hint="Isi dengan nilai SETUP_KEY di pengaturan server."><Password value={f.setupKey} autoComplete="off" onChange={(setupKey) => set({ ...f, setupKey })} /></Field>}
        <Button type="submit" busy={busy} className="w-full">Buat Super Admin</Button>
      </form>
    </Frame>
  );
}
