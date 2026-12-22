import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { LinkButton, Spinner, UiProvider } from './components/ui';
import { AdminShell, UserShell } from './components/shells';
import Landing from './pages/Landing';
import { Login, Register, Setup } from './pages/Account';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Practice = lazy(() => import('./pages/Practice'));
const Exams = lazy(() => import('./pages/Exams'));
const History = lazy(() => import('./pages/History'));
const Profile = lazy(() => import('./pages/Profile'));
const Premium = lazy(() => import('./pages/Premium'));
const ExamRoom = lazy(() => import('./pages/ExamRoom'));
const Result = lazy(() => import('./pages/Result'));
const Review = lazy(() => import('./pages/Review'));

const A = {
  Home: lazy(() => import('./pages/admin/Home')),
  Questions: lazy(() => import('./pages/admin/Questions')),
  QuestionEdit: lazy(() => import('./pages/admin/QuestionEdit')),
  Import: lazy(() => import('./pages/admin/Import')),
  Categories: lazy(() => import('./pages/admin/Categories')),
  Exams: lazy(() => import('./pages/admin/Exams')),
  ExamEdit: lazy(() => import('./pages/admin/ExamEdit')),
  Users: lazy(() => import('./pages/admin/Users')),
  Results: lazy(() => import('./pages/admin/Results')),
  Drive: lazy(() => import('./pages/admin/Drive')),
  Audit: lazy(() => import('./pages/admin/Audit')),
  LearningConfig: lazy(() => import('./pages/admin/LearningConfig')),
  Subscriptions: lazy(() => import('./pages/admin/Subscriptions')),
  Settings: lazy(() => import('./pages/admin/Settings')),
};

function Guard({ admin, children }: { admin?: boolean; children: ReactNode }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <div className="grid min-h-dvh place-items-center"><Spinner /></div>;
  if (!user) return <Navigate to="/masuk" state={{ from: loc.pathname }} replace />;
  if (admin && user.role !== 'super_admin') return <Navigate to="/belajar" replace />;
  return <>{children}</>;
}

function ScrollTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

const NotFound = () => (
  <div className="grid min-h-dvh place-items-center p-6 text-center">
    <div>
      <h1 className="text-3xl">Halaman tidak ditemukan</h1>
      <p className="mb-6 mt-2 text-soft">Alamatnya mungkin salah ketik atau sudah dipindah.</p>
      <LinkButton to="/">Ke beranda</LinkButton>
    </div>
  </div>
);

export default function App() {
  return (
    <BrowserRouter>
      <UiProvider>
        <AuthProvider>
          <ScrollTop />
          <Suspense fallback={<div className="grid min-h-dvh place-items-center"><Spinner /></div>}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/masuk" element={<Login />} />
              <Route path="/daftar" element={<Register />} />
              <Route path="/setup" element={<Setup />} />
              <Route path="/ujian/:id" element={<Guard><ExamRoom /></Guard>} />
              <Route path="/belajar" element={<Guard><UserShell /></Guard>}>
                <Route index element={<Dashboard />} />
                <Route path="latihan" element={<Practice />} />
                <Route path="simulasi" element={<Exams />} />
                <Route path="riwayat" element={<History />} />
                <Route path="hasil/:id" element={<Result />} />
                <Route path="pembahasan/:id" element={<Review />} />
                <Route path="premium" element={<Premium />} />
                <Route path="profil" element={<Profile />} />
              </Route>
              <Route path="/admin" element={<Guard admin><AdminShell /></Guard>}>
                <Route index element={<A.Home />} />
                <Route path="soal" element={<A.Questions />} />
                <Route path="soal/:id" element={<A.QuestionEdit />} />
                <Route path="import" element={<A.Import />} />
                <Route path="import/:id" element={<A.Import />} />
                <Route path="kategori" element={<A.Categories />} />
                <Route path="ujian" element={<A.Exams />} />
                <Route path="ujian/:id" element={<A.ExamEdit />} />
                <Route path="pengguna" element={<A.Users />} />
                <Route path="hasil" element={<A.Results />} />
                <Route path="hasil/:id" element={<Result admin />} />
                <Route path="konfigurasi" element={<A.LearningConfig />} />
                <Route path="langganan" element={<A.Subscriptions />} />
                <Route path="drive" element={<A.Drive />} />
                <Route path="audit" element={<A.Audit />} />
                <Route path="pengaturan" element={<A.Settings />} />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </AuthProvider>
      </UiProvider>
    </BrowserRouter>
  );
}
