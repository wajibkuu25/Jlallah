import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { useDebounced, useLoad } from '../../lib/util';
import { Badge, Button, Empty, LinkButton, Load, PageHead, Pager, Panel, useAction, useUi } from '../../components/ui';

export default function Questions() {
  const [f, setF] = useState({ q: '', category: '', subcategory: '', status: '', page: 1 });
  const q = useDebounced(f.q);
  const cats = useLoad(() => api.get('/categories'), []);
  const s = useLoad(() => api.get(`/admin/questions?${new URLSearchParams({ q, category: f.category, subcategory: f.subcategory, status: f.status, page: String(f.page) })}`), [q, f.category, f.subcategory, f.status, f.page]);
  const [sel, setSel] = useState<string[]>([]);
  const { ask } = useUi();
  const { busy, run } = useAction();
  useEffect(() => setSel([]), [s.data]);
  const upd = (p: Partial<typeof f>) => setF({ ...f, page: 1, ...p });
  const bulk = async (action: string, msg: string) => {
    if (action === 'hapus' && !(await ask({ title: `Hapus ${sel.length} soal?`, body: 'Soal hilang dari bank soal dan ujian. Riwayat peserta yang pernah mengerjakannya tetap tersimpan.', confirm: 'Hapus soal', danger: true }))) return;
    if (await run(() => api.post('/admin/questions/bulk', { ids: sel, action }), `${sel.length} soal ${msg}`)) void s.reload();
  };
  const cat = cats.data?.items.find((c: any) => c.id === f.category);
  return (
    <>
      <PageHead title="Bank soal" actions={<><LinkButton variant="garis" to="/admin/import">Import soal</LinkButton><LinkButton variant="utama" to="/admin/soal/baru">Tambah soal</LinkButton></>} />
      <Panel>
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <input aria-label="Cari soal" className="input" type="search" placeholder="Cari teks atau kode soal" value={f.q} onChange={(e) => upd({ q: e.target.value })} />
          <select aria-label="Kategori" className="input" value={f.category} onChange={(e) => upd({ category: e.target.value, subcategory: '' })}><option value="">Semua kategori</option>{cats.data?.items.map((c: any) => <option key={c.id} value={c.id}>{c.code}</option>)}</select>
          <select aria-label="Subkategori" className="input" disabled={!cat} value={f.subcategory} onChange={(e) => upd({ subcategory: e.target.value })}><option value="">Semua subkategori</option>{cat?.subcategories.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select aria-label="Status" className="input" value={f.status} onChange={(e) => upd({ status: e.target.value })}><option value="">Semua status</option><option value="terbit">Terbit</option><option value="draf">Draf</option></select>
        </div>
        {sel.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md bg-mist px-3 py-2"><b className="mr-2 text-navy">{sel.length} dipilih</b><Button small variant="garis" busy={busy} onClick={() => bulk('terbit', 'diterbitkan')}>Terbitkan</Button><Button small variant="garis" busy={busy} onClick={() => bulk('draf', 'dijadikan draf')}>Jadikan draf</Button><Button small variant="bahaya" busy={busy} onClick={() => bulk('hapus', 'dihapus')}>Hapus</Button></div>}
        <Load state={s}>{(d) => d.total === 0 ? <Empty title="Tidak ada soal yang cocok">Ubah kata kunci atau filter, atau tambahkan soal baru.</Empty> : <>
          <div className="relative overflow-x-auto"><table className="tabel min-w-[680px]"><thead><tr><th><input type="checkbox" aria-label="Pilih semua di halaman ini" className="size-4 accent-navy" checked={sel.length === d.items.length} onChange={(e) => setSel(e.target.checked ? d.items.map((x: any) => x.id) : [])} /></th><th>Kode</th><th>Pertanyaan</th><th>Kategori</th><th>Kesulitan</th><th>Status</th></tr></thead>
            <tbody>{d.items.map((x: any) => <tr key={x.id} className="hover:bg-mist/60"><td><input type="checkbox" aria-label={`Pilih ${x.code}`} className="size-4 accent-navy" checked={sel.includes(x.id)} onChange={(e) => setSel(e.target.checked ? [...sel, x.id] : sel.filter((i) => i !== x.id))} /></td><td className="whitespace-nowrap font-semibold text-navy">{x.code}</td><td className="max-w-md"><Link to={`/admin/soal/${x.id}`} className="line-clamp-2 font-medium hover:underline">{x.body || '(soal gambar)'}</Link></td><td><b className="text-navy">{x.category}</b><span className="block text-soft">{x.subcategory}</span></td><td className="capitalize">{x.difficulty}</td><td><Badge tone={x.status === 'terbit' ? 'hijau' : 'abu'}>{x.status === 'terbit' ? 'Terbit' : 'Draf'}</Badge>{x.type === 'gambar' && <span className="mt-1 block text-xs text-soft">Soal bergambar</span>}{x.has_option_media && <span className="mt-0.5 block text-xs text-soft">Jawaban bergambar</span>}</td></tr>)}</tbody></table></div>
          <Pager {...d} onPage={(page) => setF({ ...f, page })} /></>}</Load>
      </Panel>
    </>
  );
}
