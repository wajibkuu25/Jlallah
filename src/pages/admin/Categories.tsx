import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useLoad } from '../../lib/util';
import { Button, Field, Load, Modal, PageHead, Panel, useAction, useUi } from '../../components/ui';

type Edit = { kind: 'cat'; id?: string; code: string; name: string; description: string; scoring_type: string } | { kind: 'sub'; id?: string; parent: string; name: string };
export default function Categories() {
  const s = useLoad(() => api.get('/categories'), []);
  const [e, setE] = useState<Edit | null>(null);
  const { busy, run } = useAction();
  const { ask } = useUi();
  const save = async () => {
    if (!e) return;
    const ok = await run(() => e.kind === 'cat' ? (e.id ? api.put(`/admin/categories/${e.id}`, e) : api.post('/admin/categories', e)) : e.id ? api.put(`/admin/subcategories/${e.id}`, { name: e.name }) : api.post(`/admin/categories/${e.parent}/subcategories`, { name: e.name }), 'Tersimpan');
    if (ok) { setE(null); void s.reload(); }
  };
  const del = async (path: string, name: string, body: string) => { if (await ask({ title: `Hapus ${name}?`, body, confirm: 'Hapus', danger: true })) if (await run(() => api.del(path), `${name} dihapus`)) void s.reload(); };
  return (
    <>
      <PageHead title="Kategori" actions={<Button variant="utama" onClick={() => setE({ kind: 'cat', code: '', name: '', description: '', scoring_type: 'benar_salah' })}>Tambah kategori</Button>} />
      <Load state={s}>{(d) => <div className="space-y-5">{d.items.map((c: any) => (
        <Panel key={c.id}><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg">{c.code}, {c.name}</h2><p className="text-soft">{c.scoring_type === 'bobot' ? 'Bobot per pilihan' : 'Benar atau salah'}, {c.question_count} soal terbit</p></div><div className="flex gap-2"><Button small variant="garis" onClick={() => setE({ kind: 'cat', ...c })}>Ubah</Button><Button small variant="bahaya" onClick={() => del(`/admin/categories/${c.id}`, c.code, 'Kategori beserta subkategorinya dihapus. Kategori yang masih punya soal tidak bisa dihapus.')}>Hapus</Button></div></div>
          <ul className="mt-4 divide-y divide-line border-y border-line">{c.subcategories.map((x: any) => <li key={x.id} className="flex items-center justify-between gap-3 py-1.5"><span>{x.name} <span className="text-sm text-soft">{x.question_count} soal</span></span><span className="flex"><button aria-label={`Ubah ${x.name}`} className="grid size-10 place-items-center rounded-md text-soft hover:bg-mist hover:text-navy" onClick={() => setE({ kind: 'sub', id: x.id, parent: c.id, name: x.name })}><Pencil className="size-4" /></button><button aria-label={`Hapus ${x.name}`} className="grid size-10 place-items-center rounded-md text-soft hover:bg-merah/10 hover:text-merah" onClick={() => del(`/admin/subcategories/${x.id}`, x.name, 'Soal di dalamnya tetap ada, tetapi tidak lagi punya subkategori.')}><Trash2 className="size-4" /></button></span></li>)}</ul>
          <Button small variant="polos" className="mt-2" onClick={() => setE({ kind: 'sub', parent: c.id, name: '' })}><Plus className="size-4" />Tambah subkategori</Button></Panel>))}</div>}</Load>
      {e && <Modal title={`${e.id ? 'Ubah' : 'Tambah'} ${e.kind === 'cat' ? 'kategori' : 'subkategori'}`} onClose={() => setE(null)}><form className="space-y-4" onSubmit={(x) => { x.preventDefault(); void save(); }}>
        {e.kind === 'cat' && <Field label="Kode" hint="Singkat, misalnya TWK. Dipakai di template import."><input className="input" value={e.code} onChange={(x) => setE({ ...e, code: x.target.value })} /></Field>}
        <Field label="Nama"><input className="input" value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} /></Field>
        {e.kind === 'cat' && <><Field label="Cara penilaian"><select className="input" value={e.scoring_type} onChange={(x) => setE({ ...e, scoring_type: x.target.value })}><option value="benar_salah">Benar atau salah (seperti TWK dan TIU)</option><option value="bobot">Bobot per pilihan (seperti TKP)</option></select></Field><Field label="Deskripsi"><textarea className="input" value={e.description} onChange={(x) => setE({ ...e, description: x.target.value })} /></Field></>}
        <div className="flex justify-end gap-2"><Button variant="garis" onClick={() => setE(null)}>Batal</Button><Button type="submit" busy={busy}>Simpan</Button></div></form></Modal>}
    </>
  );
}
