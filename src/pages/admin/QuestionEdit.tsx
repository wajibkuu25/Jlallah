import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { useLoad } from '../../lib/util';
import { Button, LinkButton, Load, Notice, PageHead, Panel, useUi } from '../../components/ui';
import { DraftForm, emptyDraft, type Draft } from '../../components/DraftForm';

export default function QuestionEdit() {
  const { id } = useParams();
  const isNew = id === 'baru';
  const go = useNavigate();
  const { toast, ask } = useUi();
  const cats = useLoad(() => api.get('/categories'), []);
  const [d, setD] = useState<Draft | null>(null);
  const [err, setErr] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setErr([]); if (isNew) setD(emptyDraft()); else { setD(null); api.get(`/admin/questions/${id}`).then((r) => setD(r.draft)).catch((e) => setErr([e.message])); } }, [id, isNew]);
  const save = async (another: boolean, allowDuplicate = false): Promise<void> => {
    setBusy(true); setErr([]);
    try {
      const r = isNew ? await api.post('/admin/questions', { draft: d, allowDuplicate }) : await api.put(`/admin/questions/${id}`, { draft: d, allowDuplicate });
      toast(`Soal ${r.code} disimpan`);
      if (another) { setD({ ...emptyDraft(), category: d!.category, subcategory: d!.subcategory, status: d!.status, difficulty: d!.difficulty }); window.scrollTo(0, 0); } else go('/admin/soal');
    } catch (e: any) {
      if (e.code === 'duplicate_question') { if (await ask({ title: 'Soal ini sudah ada', body: e.message, confirm: 'Tetap simpan' })) return save(another, true); }
      else { setErr(Array.isArray(e.details) && typeof e.details[0] === 'string' ? e.details : [e.message]); window.scrollTo(0, 0); }
    } finally { setBusy(false); }
  };
  return (
    <>
      <PageHead title={isNew ? 'Tambah soal' : `Ubah soal ${d?.code || ''}`} actions={<LinkButton variant="garis" to="/admin/soal">Kembali</LinkButton>} />
      {err.length > 0 && <div className="mb-5"><Notice tone="merah"><ul className="list-disc pl-5">{err.map((x) => <li key={x}>{x}</li>)}</ul></Notice></div>}
      {d && <Load state={cats}>{(c) => <Panel><DraftForm d={d} set={setD} cats={c.items} /><div className="mt-7 flex flex-wrap gap-2 border-t border-line pt-5"><Button variant="utama" busy={busy} onClick={() => save(false)}>Simpan soal</Button>{isNew && <Button variant="garis" busy={busy} onClick={() => save(true)}>Simpan dan tambah lagi</Button>}</div></Panel>}</Load>}
    </>
  );
}
