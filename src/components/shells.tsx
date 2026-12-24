import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BadgeCheck, BarChart3, BookOpen, ClipboardList, FileUp, FolderTree, HardDrive, History, Home, LogOut, Menu, ScrollText, Settings, SlidersHorizontal, SquarePen, Timer, User, Users, X, type LucideIcon } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { cx } from '../lib/util';
import { Logo, Spinner } from './ui';

type Item = [to: string, label: string, icon: LucideIcon];
const USER: Item[] = [['/belajar', 'Beranda', Home], ['/belajar/latihan', 'Latihan', SquarePen], ['/belajar/simulasi', 'Simulasi', Timer], ['/belajar/riwayat', 'Riwayat', History], ['/belajar/profil', 'Profil', User]];
const PREMIUM: Item = ['/belajar/premium', 'PREMIUM', BadgeCheck];
const ADMIN: Item[] = [['/admin', 'Ringkasan', Home], ['/admin/soal', 'Bank soal', BookOpen], ['/admin/import', 'Import soal', FileUp], ['/admin/kategori', 'Kategori', FolderTree], ['/admin/ujian', 'Ujian', ClipboardList], ['/admin/hasil', 'Hasil ujian', BarChart3], ['/admin/pengguna', 'Pengguna', Users], ['/admin/langganan', 'Langganan', BadgeCheck], ['/admin/konfigurasi', 'Learning Configuration', SlidersHorizontal], ['/admin/drive', 'Google Drive', HardDrive], ['/admin/audit', 'Aktivitas', ScrollText], ['/admin/pengaturan', 'Pengaturan', Settings]];

function Nav({ items }: { items: Item[] }) {
  return <nav className="space-y-0.5" aria-label="Menu utama">{items.map(([to, label, I], i) => <NavLink key={to} to={to} end={i === 0} className={({ isActive }) => cx('flex min-h-11 items-center gap-3 rounded-md px-3 text-[15px] font-semibold transition-colors', isActive ? 'bg-white text-navy' : 'text-white/80 hover:bg-white/10 hover:text-white')}><I className="size-[18px]" />{label}</NavLink>)}</nav>;
}
function Side({ items, admin }: { items: Item[]; admin?: boolean }) {
  const { user, signOut } = useAuth();
  const go = useNavigate();
  return (
    <div className="flex h-full flex-col bg-navy p-4 text-white">
      <Link to="/" className="mb-7 mt-1 px-2"><Logo light /></Link>
      <Nav items={items} />
      <div className="mt-auto space-y-1 border-t border-white/15 pt-4">
        <Link to="/" className="flex min-h-10 items-center rounded-md px-3 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white">Halaman beranda</Link>
        {user?.role === 'super_admin' && <Link to={admin ? '/belajar' : '/admin'} className="flex min-h-10 items-center rounded-md px-3 text-sm font-semibold text-white/80 hover:bg-white/10">{admin ? 'Lihat sebagai peserta' : 'Buka panel admin'}</Link>}
        <div className="flex items-center gap-2 px-3 py-1"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{user?.name}</p><p className="truncate text-sm text-white/65">{user?.email}</p></div>
          <button aria-label="Keluar" title="Keluar" onClick={async () => { await signOut(); go('/'); }} className="grid size-10 place-items-center rounded-md hover:bg-white/10"><LogOut className="size-[18px]" /></button></div>
      </div>
    </div>
  );
}
const Body = () => <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-8"><Suspense fallback={<Spinner />}><Outlet /></Suspense></main>;

export function UserShell() {
  return (
    <div className="min-h-dvh bg-mist md:pl-60">
      <aside className="fixed inset-y-0 left-0 hidden w-60 md:block"><Side items={[...USER, PREMIUM]} /></aside>
      <header className="flex items-center justify-between bg-navy px-4 py-3 md:hidden"><Link to="/belajar"><Logo light /></Link><Link to="/belajar/premium" className="flex min-h-9 items-center gap-1.5 rounded-md border border-white/40 px-3 text-sm font-semibold text-white"><BadgeCheck className="size-4" />PREMIUM</Link></header>
      <div className="pb-20 md:pb-0"><Body /></div>
      <nav aria-label="Menu utama" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden">{USER.map(([to, label, I], i) => <NavLink key={to} to={to} end={i === 0} className={({ isActive }) => cx('flex min-h-14 flex-col items-center justify-center gap-1 border-t-[3px] text-xs font-semibold', isActive ? 'border-oranye text-navy' : 'border-transparent text-soft')}><I className="size-5" />{label}</NavLink>)}</nav>
    </div>
  );
}
export function AdminShell() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <div className="min-h-dvh bg-mist lg:pl-60">
      <aside className="fixed inset-y-0 left-0 hidden w-60 overflow-y-auto lg:block"><Side items={ADMIN} admin /></aside>
      <header className="flex items-center justify-between bg-navy px-4 py-2.5 lg:hidden"><Link to="/" aria-label="Kembali ke beranda"><Logo light /></Link><button aria-label="Buka menu" onClick={() => setOpen(true)} className="grid size-11 place-items-center rounded-md text-white hover:bg-white/10"><Menu /></button></header>
      {open && <div className="fixed inset-0 z-40 lg:hidden"><button aria-label="Tutup menu" className="absolute inset-0 bg-navy-3/60" onClick={() => setOpen(false)} /><div className="absolute inset-y-0 left-0 w-72 max-w-[85%] overflow-y-auto"><Side items={ADMIN} admin /></div><button aria-label="Tutup menu" onClick={() => setOpen(false)} className="absolute right-3 top-3 grid size-11 place-items-center rounded-md bg-white text-navy"><X /></button></div>}
      <Body />
    </div>
  );
}
