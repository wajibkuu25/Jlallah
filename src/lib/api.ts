export interface User { id: string; name: string; email: string; role: 'super_admin' | 'user'; created_at: string }
interface Tokens { accessToken: string; refreshToken: string }
const KEY = 'jlallah.session';
let mem: Tokens | null = null;
try { mem = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* penyimpanan browser diblokir: sesi hidup di memori */ }

export const session = {
  get: () => mem,
  set(t: Tokens | null) {
    mem = t ? { accessToken: t.accessToken, refreshToken: t.refreshToken } : null;
    try { if (mem) localStorage.setItem(KEY, JSON.stringify(mem)); else localStorage.removeItem(KEY); } catch { /* abaikan */ }
  },
  onExpired: () => {},
};
// Tab lain bisa saja sudah menyegarkan token lebih dulu.
window.addEventListener('storage', (e) => { if (e.key === KEY) try { mem = JSON.parse(e.newValue || 'null'); } catch { mem = null; } });

export class ApiError extends Error {
  constructor(public status: number, message: string, public code: string, public details?: any) { super(message); }
}
let refreshing: Promise<boolean> | null = null;
function refresh() {
  return (refreshing ||= (async () => {
    if (!mem) return false;
    const r = await fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: mem.refreshToken }) });
    if (!r.ok) return false;
    session.set(await r.json());
    return true;
  })().finally(() => { refreshing = null; }));
}
async function raw(method: string, path: string, body?: unknown, retry = true): Promise<Response> {
  let r: Response;
  try {
    r = await fetch('/api/v1' + path, {
      method, headers: { ...(mem ? { authorization: `Bearer ${mem.accessToken}` } : {}), ...(body && !(body instanceof FormData) ? { 'content-type': 'application/json' } : {}) },
      body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
    });
    if (r.status === 401 && mem && retry && !path.startsWith('/auth/login')) {
      if (await refresh()) return raw(method, path, body, false);
      session.set(null);
      session.onExpired();
    }
  } catch { throw new ApiError(0, 'Tidak bisa terhubung ke server. Periksa koneksi internet Anda.', 'network'); }
  if (!r.ok) {
    const j = await r.json().catch(() => null);
    throw new ApiError(r.status, j?.error?.message || 'Server sedang tidak bisa dihubungi. Coba lagi.', j?.error?.code || 'server', j?.error?.details);
  }
  return r;
}
const json = async <T = any>(m: string, p: string, b?: unknown): Promise<T> => (await raw(m, p, b)).json();
export const api = {
  get: <T = any>(p: string) => json<T>('GET', p), post: <T = any>(p: string, b?: unknown) => json<T>('POST', p, b ?? {}), put: <T = any>(p: string, b?: unknown) => json<T>('PUT', p, b),
  patch: <T = any>(p: string, b?: unknown) => json<T>('PATCH', p, b), del: <T = any>(p: string) => json<T>('DELETE', p),
  blob: async (p: string) => (await raw('GET', p)).blob(),
  async download(path: string, fallback: string) {
    const r = await raw('GET', path);
    const name = r.headers.get('content-disposition')?.match(/filename="(.+?)"/)?.[1] || fallback;
    const url = URL.createObjectURL(await r.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};
export const mediaUrl = (id: string) => `/api/v1/media/${id}`;
