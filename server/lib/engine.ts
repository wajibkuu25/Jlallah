import crypto from 'node:crypto';
import { sql, tx, type Row, type Sql } from '../db';
import { ApiError, bad, notFound } from './http';
import { fullQuestions } from './questions';
import { assertCanStart, getAccess, type Access } from './access';

export interface SectionRule {
  categoryId: string; code: string; name: string; scoringType: 'benar_salah' | 'bobot';
  count: number; correct: number; wrong: number; empty: number; passing: number | null;
}
export interface AttemptSettings {
  sections: SectionRule[]; shuffleQuestions: boolean; shuffleOptions: boolean; allowResume: boolean;
  reviewMode: 'langsung' | 'ditunda' | 'disembunyikan'; reviewAt: string | null; durationMinutes: number | null;
  /** 'belajar' bila batas waktu sesi berasal dari sisa waktu belajar paket. */
  limitedBy?: 'belajar' | null;
}
const GRACE_MS = 5000; // toleransi jaringan untuk simpan terakhir
const ABANDON_MS = 90_000; // batas "ditinggalkan" bila ujian tidak boleh dilanjutkan

export function shuffle<T>(a: T[]): T[] {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [x[i], x[j]] = [x[j], x[i]]; }
  return x;
}

export async function examSections(examId: string, q: Sql = sql): Promise<SectionRule[]> {
  return (await q(
    `SELECT s.*, c.code, c.name, c.scoring_type FROM exam_sections s JOIN categories c ON c.id = s.category_id WHERE s.exam_id = $1 ORDER BY s.sort_order`, [examId],
  )).map((s) => ({
    categoryId: s.category_id, code: s.code, name: s.name, scoringType: s.scoring_type, count: s.question_count,
    correct: s.score_correct, wrong: s.score_wrong, empty: s.score_empty, passing: s.passing_score,
  }));
}

/** Kekurangan soal terbit per kategori; kosong berarti ujian siap dipakai. */
export async function examShortage(examId: string, pickMode: string, q: Sql = sql) {
  const sections = await examSections(examId, q);
  const rows = pickMode === 'manual'
    ? await q(`SELECT q.category_id, count(*)::int AS n FROM exam_questions e JOIN questions q ON q.id = e.question_id WHERE e.exam_id = $1 AND q.deleted_at IS NULL AND q.status='terbit' GROUP BY 1`, [examId])
    : await q(`SELECT category_id, count(*)::int AS n FROM questions WHERE deleted_at IS NULL AND status='terbit' GROUP BY 1`);
  const have = new Map(rows.map((r) => [r.category_id, r.n as number]));
  if (!sections.length) return [{ code: '-', need: 1, have: 0 }];
  return sections.map((s) => ({ code: s.code, need: pickMode === 'manual' ? 1 : s.count, have: have.get(s.categoryId) || 0 })).filter((s) => s.have < s.need);
}

async function insertAttempt(q: Sql, a: { userId: string; examId: string | null; mode: 'ujian' | 'latihan'; title: string; settings: AttemptSettings; questionIds: string[]; planCode: string; expiresSec: number | null }) {
  const [at] = await q(
    `INSERT INTO exam_attempts (user_id, exam_id, mode, title, settings, expires_at, plan_code)
     VALUES ($1,$2,$3,$4,$5::jsonb, CASE WHEN $6::int IS NULL THEN NULL ELSE now() + make_interval(secs => $6::int) END, $7) RETURNING id`,
    [a.userId, a.examId, a.mode, a.title, JSON.stringify(a.settings), a.expiresSec, a.planCode]);
  const opts = await q('SELECT id, question_id FROM question_options WHERE question_id = ANY($1::uuid[]) ORDER BY label', [a.questionIds]);
  const byQ = new Map<string, string[]>();
  for (const o of opts) byQ.set(o.question_id, [...(byQ.get(o.question_id) || []), o.id]);
  const rows = a.questionIds.map((id, i) => ({ question_id: id, position: i + 1, option_order: a.settings.shuffleOptions ? shuffle(byQ.get(id) || []) : byQ.get(id) || [] }));
  await q(
    `INSERT INTO user_answers (attempt_id, question_id, position, option_order)
     SELECT $1, x.question_id, x.position, x.option_order FROM jsonb_to_recordset($2::jsonb) AS x(question_id uuid, position int, option_order jsonb)`,
    [at.id, JSON.stringify(rows)]);
  return at.id as string;
}

/** Paket dengan batas hanya boleh punya satu sesi berjalan, supaya batas tidak diakali dengan membuka banyak sesi. */
async function assertNoRunning(q: Sql, userId: string, a: Access) {
  if (!a.limited) return;
  const [run] = await q(`SELECT id, title FROM exam_attempts WHERE user_id=$1 AND status='berlangsung' AND (expires_at IS NULL OR expires_at > now()) LIMIT 1`, [userId]);
  if (run) throw new ApiError(409, `Selesaikan dulu sesi "${run.title}" yang masih berjalan.`, 'running', { attemptId: run.id });
}

export async function startExam(userId: string, examId: string): Promise<string> {
  return tx(async (q) => {
    await q('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]); // cegah klik ganda membuat dua sesi
    const [e] = await q(`SELECT * FROM exams WHERE id = $1 AND deleted_at IS NULL AND status = 'terbit'`, [examId]);
    if (!e) throw notFound('Ujian tidak ditemukan atau belum dibuka.');
    const [run] = await q(`SELECT id FROM exam_attempts WHERE user_id=$1 AND exam_id=$2 AND status='berlangsung'`, [userId, examId]);
    if (run) return run.id;
    const access = await getAccess(userId, q);
    assertCanStart(access, 'ujian');
    if (access.studyRemainingMs !== null && access.studyRemainingMs < e.duration_minutes * 60_000)
      throw new ApiError(403, `Sisa waktu belajar Anda ${Math.floor(access.studyRemainingMs / 60_000)} menit, belum cukup untuk simulasi ${e.duration_minutes} menit.`, 'study_time');
    await assertNoRunning(q, userId, access);
    const now = Date.now();
    if (e.opens_at && now < +new Date(e.opens_at)) throw new ApiError(403, 'Ujian ini belum dibuka.', 'not_open');
    if (e.closes_at && now > +new Date(e.closes_at)) throw new ApiError(403, 'Ujian ini sudah ditutup.', 'closed');
    if (e.max_attempts > 0) {
      const [c] = await q('SELECT count(*)::int AS n FROM exam_attempts WHERE user_id=$1 AND exam_id=$2', [userId, examId]);
      if (c.n >= e.max_attempts) throw new ApiError(403, `Kesempatan mengerjakan ujian ini sudah habis (${e.max_attempts} kali).`, 'max_attempts');
    }
    const short = await examShortage(examId, e.pick_mode, q);
    if (short.length) throw new ApiError(409, `Bank soal belum cukup: ${short.map((s) => `${s.code} ${s.have}/${s.need}`).join(', ')}.`, 'not_enough');
    const sections = await examSections(examId, q);
    const ids: string[] = [];
    for (const s of sections) {
      const list = e.pick_mode === 'manual'
        ? (await q(`SELECT q.id FROM exam_questions x JOIN questions q ON q.id = x.question_id WHERE x.exam_id=$1 AND q.category_id=$2 AND q.deleted_at IS NULL AND q.status='terbit' ORDER BY x.sort_order`, [examId, s.categoryId])).map((r) => r.id)
        : (await q(`SELECT id FROM questions WHERE category_id=$1 AND deleted_at IS NULL AND status='terbit' ORDER BY random() LIMIT $2`, [s.categoryId, s.count])).map((r) => r.id);
      s.count = list.length;
      ids.push(...(e.shuffle_questions ? shuffle(list) : list));
    }
    return insertAttempt(q, {
      userId, examId, mode: 'ujian', title: e.title, questionIds: ids, planCode: access.plan, expiresSec: e.duration_minutes * 60,
      settings: {
        sections, shuffleQuestions: e.shuffle_questions, shuffleOptions: e.shuffle_options, allowResume: e.allow_resume,
        reviewMode: e.review_mode, reviewAt: e.review_at ? new Date(e.review_at).toISOString() : null, durationMinutes: e.duration_minutes,
      },
    });
  });
}

export async function startPractice(userId: string, p: { categoryId: string; subcategoryId?: string | null; count: number; timed: boolean }) {
  return tx(async (q) => {
    await q('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const access = await getAccess(userId, q);
    assertCanStart(access, 'latihan');
    await assertNoRunning(q, userId, access);
    const count = Math.min(p.count, access.sessionQuestions); // angka dari browser tidak dipercaya
    const [c] = await q('SELECT id, code, name, scoring_type FROM categories WHERE id = $1', [p.categoryId]);
    if (!c) throw notFound('Kategori tidak ditemukan.');
    const sub = p.subcategoryId ? (await q('SELECT name FROM subcategories WHERE id=$1 AND category_id=$2', [p.subcategoryId, p.categoryId]))[0] : null;
    if (p.subcategoryId && !sub) throw notFound('Subkategori tidak ditemukan.');
    // Dahulukan soal yang belum pernah dikerjakan peserta ini.
    const ids = (await q(
      `SELECT q.id FROM questions q WHERE q.category_id=$1 AND ($2::uuid IS NULL OR q.subcategory_id=$2) AND q.deleted_at IS NULL AND q.status='terbit'
       ORDER BY EXISTS (SELECT 1 FROM user_answers a JOIN exam_attempts t ON t.id=a.attempt_id WHERE a.question_id=q.id AND t.user_id=$3), random() LIMIT $4`,
      [p.categoryId, p.subcategoryId ?? null, userId, count])).map((r) => r.id);
    if (!ids.length) throw new ApiError(409, 'Belum ada soal terbit di kategori ini.', 'not_enough');
    const section: SectionRule = { categoryId: c.id, code: c.code, name: c.name, scoringType: c.scoring_type, count: ids.length, correct: 5, wrong: 0, empty: 0, passing: null };
    const timedSec = p.timed ? Math.max(1, Math.ceil(ids.length * 55 / 60)) * 60 : null;
    const studySec = access.studyRemainingMs === null ? null : Math.floor(access.studyRemainingMs / 1000);
    const byStudy = studySec !== null && (timedSec === null || studySec < timedSec);
    return insertAttempt(q, {
      planCode: access.plan, expiresSec: byStudy ? studySec : timedSec,
      userId, examId: null, mode: 'latihan', title: `Latihan ${c.code}${sub ? `: ${sub.name}` : ''}`, questionIds: ids,
      settings: { sections: [section], shuffleQuestions: true, shuffleOptions: false, allowResume: true, reviewMode: 'langsung', reviewAt: null, durationMinutes: timedSec === null ? null : timedSec / 60, limitedBy: byStudy ? 'belajar' : null },
    });
  });
}

/** Menyelesaikan ujian dan menghitung nilai dalam satu transaksi. Aman dipanggil berulang. */
export async function finishAttempt(attemptId: string, reason: 'manual' | 'waktu_habis' | 'ditinggalkan' | 'batas_salah') {
  return tx(async (q) => {
    const [a] = await q('SELECT * FROM exam_attempts WHERE id = $1 FOR UPDATE', [attemptId]);
    if (!a) throw notFound();
    if (a.status === 'selesai') return;
    const settings = a.settings as AttemptSettings;
    const now = Date.now();
    const end = Math.min(now, a.expires_at ? +new Date(a.expires_at) : now, reason === 'ditinggalkan' ? +new Date(a.last_seen_at) : now);
    const duration = Math.max(0, end - +new Date(a.started_at));
    // Waktu belajar yang dipotong dari jatah. Sesi yang ditinggal sampai habis hanya dihitung sampai peserta terakhir terlihat.
    const seen = +new Date(a.last_seen_at);
    const studyMs = reason === 'waktu_habis' && seen < end - 20_000 ? Math.max(0, seen - +new Date(a.started_at)) : duration;
    const saved = reason === 'waktu_habis' && settings.limitedBy === 'belajar' ? 'waktu_belajar' : reason;
    const rows = await q(
      `SELECT ua.id, ua.question_id, ua.position, ua.option_id, qs.category_id, qs.subcategory_id, sc.name AS sub_name, o.is_correct, o.weight,
         (SELECT COALESCE(max(weight),0) FROM question_options WHERE question_id = ua.question_id) AS top,
         (SELECT COALESCE(sum(duration_ms),0)::int FROM question_time_logs l WHERE l.attempt_id = ua.attempt_id AND l.question_id = ua.question_id) AS ms
       FROM user_answers ua JOIN questions qs ON qs.id = ua.question_id LEFT JOIN subcategories sc ON sc.id = qs.subcategory_id
       LEFT JOIN question_options o ON o.id = ua.option_id WHERE ua.attempt_id = $1 ORDER BY ua.position`, [attemptId]);
    // Catatan waktu berasal dari browser, jadi tidak boleh melebihi durasi menurut server.
    const logged = rows.reduce((s, r) => s + r.ms, 0);
    const scale = logged > duration && logged > 0 ? duration / logged : 1;
    const scored = rows.map((r) => {
      const sec = settings.sections.find((s) => s.categoryId === r.category_id) || settings.sections[0];
      const answered = !!r.option_id;
      const weighted = sec.scoringType === 'bobot';
      return {
        id: r.id, question_id: r.question_id, sec, sub_id: r.subcategory_id, sub_name: r.sub_name, answered,
        ms: Math.round(r.ms * scale),
        is_correct: !answered ? null : !!r.is_correct,
        score: !answered ? sec.empty : weighted ? r.weight : r.is_correct ? sec.correct : sec.wrong,
        max: weighted ? r.top : sec.correct,
      };
    });
    await q(
      `UPDATE user_answers ua SET is_correct=x.is_correct, score=x.score, max_score=x.max, time_spent_ms=x.ms, updated_at=now()
       FROM jsonb_to_recordset($1::jsonb) AS x(id uuid, is_correct boolean, score double precision, max double precision, ms int) WHERE ua.id = x.id`,
      [JSON.stringify(scored.map(({ id, is_correct, score, max, ms }) => ({ id, is_correct, score, max, ms })))]);
    const sum = (l: typeof scored, f: (x: (typeof scored)[0]) => number) => l.reduce((s, x) => s + f(x), 0);
    const sections = settings.sections.map((s) => {
      const l = scored.filter((x) => x.sec === s);
      const score = sum(l, (x) => x.score);
      const subs = [...new Set(l.map((x) => x.sub_id))].map((sid) => {
        const g = l.filter((x) => x.sub_id === sid);
        return { id: sid, name: g[0].sub_name || 'Tanpa subkategori', total: g.length, score: sum(g, (x) => x.score), max: sum(g, (x) => x.max), ms: sum(g, (x) => x.ms) };
      });
      return {
        categoryId: s.categoryId, code: s.code, name: s.name, scoringType: s.scoringType, total: l.length, score, max: sum(l, (x) => x.max), passing: s.passing,
        passed: s.passing === null ? null : score >= s.passing,
        correct: s.scoringType === 'bobot' ? null : l.filter((x) => x.is_correct).length,
        wrong: s.scoringType === 'bobot' ? null : l.filter((x) => x.is_correct === false).length,
        empty: l.filter((x) => !x.answered).length, ms: sum(l, (x) => x.ms), subs,
      };
    });
    const answered = scored.filter((x) => x.answered);
    const timed = answered.filter((x) => x.ms > 0).sort((x, y) => x.ms - y.ms);
    const judged = scored.filter((x) => x.sec.scoringType === 'benar_salah');
    const gates = sections.filter((s) => s.passing !== null);
    await q(
      `INSERT INTO exam_results (attempt_id, user_id, total_score, max_score, correct_count, wrong_count, empty_count, answered_count, total_questions,
         duration_ms, avg_time_ms, fastest_question_id, slowest_question_id, passed, sections)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb)`,
      [attemptId, a.user_id, sum(scored, (x) => x.score), sum(scored, (x) => x.max), judged.filter((x) => x.is_correct).length, judged.filter((x) => x.is_correct === false).length,
        scored.length - answered.length, answered.length, scored.length, duration, Math.round(sum(scored, (x) => x.ms) / Math.max(1, scored.length)),
        timed[0]?.question_id ?? null, timed.at(-1)?.question_id ?? null, gates.length ? gates.every((g) => g.passed) : null, JSON.stringify(sections)]);
    await q(`UPDATE exam_attempts SET status='selesai', finish_reason=$2, finished_at=$3, study_ms=$4, updated_at=now() WHERE id=$1`, [attemptId, saved, new Date(end), studyMs]);
  });
}

/** Memuat sesi milik peserta; menutupnya dulu bila waktunya sudah habis. */
export async function loadAttempt(attemptId: string, userId: string | null, opening = false): Promise<Row> {
  const get = async () => (await sql('SELECT * FROM exam_attempts WHERE id=$1 AND ($2::uuid IS NULL OR user_id=$2)', [attemptId, userId]))[0];
  let a = await get();
  if (!a) throw notFound('Sesi pengerjaan tidak ditemukan.');
  if (a.status === 'berlangsung') {
    const now = Date.now();
    const s = a.settings as AttemptSettings;
    if (a.expires_at && now > +new Date(a.expires_at) + GRACE_MS) { await finishAttempt(a.id, 'waktu_habis'); a = await get(); }
    else if (opening && !s.allowResume && now > +new Date(a.last_seen_at) + ABANDON_MS) { await finishAttempt(a.id, 'ditinggalkan'); a = await get(); }
  }
  return a;
}

/** Menutup semua ujian yang waktunya habis walau browser peserta sudah tertutup. */
export async function sweepExpired() {
  const rows = await sql(`SELECT id FROM exam_attempts WHERE status='berlangsung' AND expires_at < now() - interval '10 seconds' LIMIT 200`);
  for (const r of rows) await finishAttempt(r.id, 'waktu_habis').catch((e) => console.error('[ujian] gagal menutup sesi', r.id, e.message));
  return rows.length;
}

/** Data ujian untuk peserta. TIDAK PERNAH memuat kunci, bobot, atau pembahasan. */
export async function attemptPayload(a: Row) {
  const s = a.settings as AttemptSettings;
  const ans = await sql('SELECT question_id, position, option_order, option_id, flagged, time_spent_ms FROM user_answers WHERE attempt_id=$1 ORDER BY position', [a.id]);
  const qs = await fullQuestions(ans.map((x) => x.question_id));
  return {
    id: a.id, title: a.title, mode: a.mode, status: a.status, currentPosition: a.current_position,
    startedAt: a.started_at, expiresAt: a.expires_at, serverTime: new Date(), allowResume: s.allowResume, limitedBy: s.limitedBy ?? null,
    sections: s.sections.map((x) => ({ code: x.code, name: x.name })),
    questions: ans.map((x) => {
      const q = qs.get(x.question_id)!;
      const order = x.option_order as string[];
      const opts = [...q.options].sort((m: any, n: any) => order.indexOf(m.id) - order.indexOf(n.id));
      return {
        id: q.id, position: x.position, category: q.category, body: q.body, media: q.questionMedia,
        options: opts.map((o: any, i: number) => ({ id: o.id, label: 'ABCDE'[i], body: o.body, mediaId: o.mediaId })),
        optionId: x.option_id, flagged: x.flagged,
      };
    }),
  };
}

/**
 * Latihan ditutup begitu jatah salah habis. Soal yang sedang dibuka belum dihitung karena jawabannya masih bisa diganti;
 * soal itu ikut dihitung saat peserta pindah soal atau mengakhiri sesi.
 */
async function wrongLimitReached(a: Row, position?: number) {
  if (a.mode !== 'latihan') return false;
  const access = await getAccess(a.user_id);
  if (access.wrongRemaining === null) return false;
  const [w] = await sql(
    `SELECT count(*)::int AS n FROM user_answers ua JOIN question_options o ON o.id=ua.option_id JOIN questions q ON q.id=ua.question_id JOIN categories c ON c.id=q.category_id
     WHERE ua.attempt_id=$1 AND NOT o.is_correct AND c.scoring_type='benar_salah' AND ua.position <> $2`, [a.id, position ?? a.current_position]);
  return w.n > 0 && w.n >= access.wrongRemaining;
}

export interface SaveInput { position?: number; answers: { questionId: string; optionId: string | null; flagged: boolean }[]; visits: { id: string; questionId: string; durationMs: number }[] }
export async function saveProgress(a: Row, b: SaveInput) {
  if (a.status !== 'berlangsung') throw new ApiError(409, 'Ujian sudah selesai.', 'finished');
  await tx(async (q) => {
    const [cur] = await q('SELECT status FROM exam_attempts WHERE id=$1 FOR UPDATE', [a.id]);
    if (cur.status !== 'berlangsung') throw new ApiError(409, 'Ujian sudah selesai.', 'finished');
    if (b.answers.length) {
      const done = await q(
        `UPDATE user_answers ua SET option_id = x.option_id, flagged = x.flagged, updated_at = now(),
           answered_at = CASE WHEN x.option_id IS NULL THEN NULL WHEN ua.option_id IS DISTINCT FROM x.option_id THEN now() ELSE ua.answered_at END
         FROM jsonb_to_recordset($2::jsonb) AS x(question_id uuid, option_id uuid, flagged boolean)
         WHERE ua.attempt_id=$1 AND ua.question_id = x.question_id
           AND (x.option_id IS NULL OR EXISTS (SELECT 1 FROM question_options o WHERE o.id = x.option_id AND o.question_id = x.question_id))
         RETURNING ua.id`,
        [a.id, JSON.stringify(b.answers.map((x) => ({ question_id: x.questionId, option_id: x.optionId, flagged: x.flagged })))]);
      if (done.length !== new Set(b.answers.map((x) => x.questionId)).size) throw bad('Jawaban tidak cocok dengan soal di sesi ini.');
    }
    if (b.visits.length) {
      await q(
        `INSERT INTO question_time_logs (id, attempt_id, question_id, duration_ms)
         SELECT x.id, $1, x.question_id, x.duration_ms FROM jsonb_to_recordset($2::jsonb) AS x(id uuid, question_id uuid, duration_ms int)
         WHERE EXISTS (SELECT 1 FROM user_answers ua WHERE ua.attempt_id=$1 AND ua.question_id=x.question_id) ON CONFLICT (id) DO NOTHING`,
        [a.id, JSON.stringify(b.visits.map((v) => ({ id: v.id, question_id: v.questionId, duration_ms: v.durationMs })))]);
    }
    await q('UPDATE exam_attempts SET last_seen_at=now(), current_position=COALESCE($2, current_position), updated_at=now() WHERE id=$1', [a.id, b.position ?? null]);
  });
  if (await wrongLimitReached(a, b.position)) {
    await finishAttempt(a.id, 'batas_salah');
    return { finished: true, savedAt: new Date(), serverTime: new Date(), expiresAt: a.expires_at };
  }
  return { savedAt: new Date(), serverTime: new Date(), expiresAt: a.expires_at };
}

export function reviewAccess(a: Row): { open: boolean; reason: string | null; at: string | null } {
  const s = a.settings as AttemptSettings;
  if (a.status !== 'selesai') return { open: false, reason: 'Pembahasan terbuka setelah ujian selesai.', at: null };
  if (s.reviewMode === 'disembunyikan') return { open: false, reason: 'Admin tidak membuka pembahasan untuk ujian ini.', at: null };
  if (s.reviewMode === 'ditunda' && (!s.reviewAt || Date.now() < +new Date(s.reviewAt))) return { open: false, reason: 'Pembahasan akan dibuka sesuai jadwal admin.', at: s.reviewAt };
  return { open: true, reason: null, at: null };
}
