import { sql, type Row } from '../db';

export interface Insight { kind: 'info' | 'baik' | 'perhatian'; text: string }
const MIN_QUESTIONS = 10; // di bawah ini belum ada kesimpulan yang ditampilkan
const fmt = (ms: number) => { if (ms > 0 && ms < 9950) return `${(Math.max(100, ms) / 1000).toFixed(1).replace('.', ',')} detik`; const s = Math.round(ms / 1000); return s < 60 ? `${s} detik` : `${Math.floor(s / 60)} menit${s % 60 ? ` ${s % 60} detik` : ''}`; };
const pct = (x: number) => `${Math.round(x * 100)}%`;

export interface CatStat { id: string; code: string; name: string; scoringType: string; answered: number; total: number; score: number; max: number; ms: number; rate: number; avgMs: number }

/** Rekap per kategori dan subkategori dari ujian yang sudah selesai milik satu peserta. */
export async function userBreakdown(userId: string) {
  const rows = await sql(
    `SELECT c.id AS cid, c.code, c.name, c.scoring_type, s.id AS sid, s.name AS sub, count(*)::int AS total,
       count(a.option_id)::int AS answered, COALESCE(sum(a.score),0) AS score, COALESCE(sum(a.max_score),0) AS max, COALESCE(sum(a.time_spent_ms),0)::float8 AS ms
     FROM user_answers a JOIN exam_attempts t ON t.id=a.attempt_id JOIN questions q ON q.id=a.question_id
     JOIN categories c ON c.id=q.category_id LEFT JOIN subcategories s ON s.id=q.subcategory_id
     WHERE t.user_id=$1 AND t.status='selesai' GROUP BY 1,2,3,4,5,6,c.sort_order ORDER BY c.sort_order`, [userId]);
  const make = (g: Row[], id: string, name: string): CatStat => {
    const sum = (k: string) => g.reduce((s, r) => s + Number(r[k]), 0);
    const max = sum('max'), total = sum('total');
    return { id, code: g[0].code, name, scoringType: g[0].scoring_type, answered: sum('answered'), total, score: sum('score'), max, ms: sum('ms'), rate: max > 0 ? Math.max(0, sum('score') / max) : 0, avgMs: total ? sum('ms') / total : 0 };
  };
  const cats = [...new Set(rows.map((r) => r.cid))].map((id) => { const g = rows.filter((r) => r.cid === id); return make(g, id, g[0].name); });
  const subs = rows.filter((r) => r.sid).map((r) => ({ ...make([r], r.sid, r.sub), categoryId: r.cid as string }));
  return { cats, subs };
}

/** Kalimat analisis bersifat deskriptif dan hanya muncul bila datanya cukup. */
export function buildInsights(cats: Pick<CatStat, 'code' | 'total' | 'rate' | 'avgMs'>[], opts: { targetMs?: number | null; avgMs?: number; total: number }): Insight[] {
  if (opts.total < MIN_QUESTIONS) return [{ kind: 'info', text: `Data belum cukup untuk dianalisis. Kerjakan minimal ${MIN_QUESTIONS} soal agar pola kemampuan mulai terlihat.` }];
  const out: Insight[] = [];
  if (opts.targetMs && opts.avgMs) {
    if (opts.avgMs > opts.targetMs * 1.05) out.push({ kind: 'perhatian', text: `Rata-rata ${fmt(opts.avgMs)} per soal, lebih lama dari jatah ${fmt(opts.targetMs)}. Tandai soal yang sulit dan lanjutkan dulu ke soal berikutnya.` });
    else out.push({ kind: 'baik', text: `Rata-rata ${fmt(opts.avgMs)} per soal, masih di dalam jatah ${fmt(opts.targetMs)}.` });
  }
  const ok = cats.filter((c) => c.total >= 5);
  if (ok.length > 1) {
    const slow = [...ok].sort((a, b) => b.avgMs - a.avgMs)[0];
    if (slow.avgMs > 0) out.push({ kind: 'info', text: `${slow.code} paling banyak menyita waktu, rata-rata ${fmt(slow.avgMs)} per soal.` });
    const best = [...ok].sort((a, b) => b.rate - a.rate);
    out.push({ kind: 'baik', text: `Perolehan nilai tertinggi ada di ${best[0].code}: ${pct(best[0].rate)} dari nilai maksimal.` });
    const low = best.at(-1)!;
    if (low.rate < best[0].rate) out.push({ kind: 'perhatian', text: `${low.code} perlu ditingkatkan: baru ${pct(low.rate)} dari nilai maksimal.` });
  }
  return out;
}

export function recommend(subs: (Pick<CatStat, 'id' | 'name' | 'code' | 'total' | 'rate'> & { categoryId: string })[], min = 3) {
  return subs.filter((s) => s.total >= min && s.rate < 0.8).sort((a, b) => a.rate - b.rate).slice(0, 4)
    .map((s) => ({ categoryId: s.categoryId, subcategoryId: s.id, code: s.code, name: s.name, rate: s.rate, total: s.total }));
}
