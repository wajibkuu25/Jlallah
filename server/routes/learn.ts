import { Router } from 'express';
import { z } from 'zod';
import { sql } from '../db';
import { audit, bad, h, idParam, paging, parse } from '../lib/http';
import { requireAuth } from '../lib/auth';
import { attemptPayload, examSections, examShortage, finishAttempt, loadAttempt, reviewAccess, saveProgress, startExam, startPractice } from '../lib/engine';
import { scheduleSpreadsheetSync } from '../lib/drive';
import { fullQuestions } from '../lib/questions';
import { buildInsights, recommend, userBreakdown } from '../lib/analytics';
import type { Row } from '../db';
import { getAccess } from '../lib/access';

export const learnRouter = Router();

learnRouter.get('/categories', h(async () => {
  const cats = await sql(`SELECT c.id, c.code, c.name, c.description, c.scoring_type,
      (SELECT count(*)::int FROM questions q WHERE q.category_id=c.id AND q.deleted_at IS NULL AND q.status='terbit') AS question_count
    FROM categories c ORDER BY c.sort_order, c.name`);
  const subs = await sql(`SELECT s.id, s.category_id, s.name,
      (SELECT count(*)::int FROM questions q WHERE q.subcategory_id=s.id AND q.deleted_at IS NULL AND q.status='terbit') AS question_count
    FROM subcategories s ORDER BY s.sort_order, s.name`);
  return { items: cats.map((c) => ({ ...c, subcategories: subs.filter((s) => s.category_id === c.id) })) };
}));

learnRouter.use(requireAuth);

/** Status paket, sisa jatah, dan kunci akses. Dihitung server dari database setiap kali diminta. */
learnRouter.get('/me/access', h(async (req) => getAccess(req.user!.id)));

learnRouter.get('/exams', h(async (req) => {
  const exams = await sql(
    `SELECT e.id, e.title, e.description, e.duration_minutes, e.max_attempts, e.opens_at, e.closes_at, e.allow_resume, e.review_mode, e.pick_mode,
       (SELECT count(*)::int FROM exam_attempts a WHERE a.exam_id=e.id AND a.user_id=$1) AS my_attempts,
       (SELECT id FROM exam_attempts a WHERE a.exam_id=e.id AND a.user_id=$1 AND a.status='berlangsung' LIMIT 1) AS running_attempt_id,
       (SELECT count(*)::int FROM exam_questions x JOIN questions q ON q.id=x.question_id AND q.deleted_at IS NULL AND q.status='terbit' WHERE x.exam_id=e.id) AS manual_count
     FROM exams e WHERE e.status='terbit' AND e.deleted_at IS NULL ORDER BY e.created_at`, [req.user!.id]);
  const items = [];
  for (const e of exams) {
    const sections = await examSections(e.id);
    items.push({
      ...e, shortage: await examShortage(e.id, e.pick_mode),
      question_count: e.pick_mode === 'manual' ? e.manual_count : sections.reduce((s, x) => s + x.count, 0),
      sections: sections.map((s) => ({ code: s.code, name: s.name, count: s.count, passing: s.passing })),
    });
  }
  return { items };
}));

learnRouter.post('/exams/:id/start', h(async (req) => {
  const attemptId = await startExam(req.user!.id, idParam(req));
  await audit(req, 'ujian.mulai', { attemptId });
  return { attemptId };
}));

learnRouter.post('/practice', h(async (req) => {
  const b = parse(z.object({ categoryId: z.uuid('Pilih kategori.'), subcategoryId: z.uuid().nullish(), count: z.number().int().min(1).max(100), timed: z.boolean() }), req.body);
  return { attemptId: await startPractice(req.user!.id, b) };
}));

const saveSchema = z.object({
  position: z.number().int().min(1).max(1000).optional(),
  answers: z.array(z.object({ questionId: z.uuid(), optionId: z.uuid().nullable(), flagged: z.boolean() })).max(500).default([]),
  visits: z.array(z.object({ id: z.uuid(), questionId: z.uuid(), durationMs: z.number().int().min(0).max(36_000_000) })).max(1000).default([]),
});

learnRouter.get('/attempts', h(async (req) => {
  const { page, limit, offset } = paging(req);
  const [c] = await sql('SELECT count(*)::int AS n FROM exam_attempts WHERE user_id=$1', [req.user!.id]);
  const items = await sql(
    `SELECT a.id, a.title, a.mode, a.status, a.started_at, a.finished_at, a.finish_reason, r.total_score, r.max_score, r.correct_count, r.answered_count, r.total_questions, r.duration_ms, r.passed
     FROM exam_attempts a LEFT JOIN exam_results r ON r.attempt_id=a.id WHERE a.user_id=$1 ORDER BY a.started_at DESC LIMIT $2 OFFSET $3`, [req.user!.id, limit, offset]);
  return { items, total: c.n, page, limit };
}));

learnRouter.get('/attempts/:id', h(async (req) => {
  const a = await loadAttempt(idParam(req), req.user!.id, true);
  if (a.status === 'selesai') return { id: a.id, status: a.status, title: a.title };
  await sql('UPDATE exam_attempts SET last_seen_at=now() WHERE id=$1', [a.id]);
  return attemptPayload(a);
}));

learnRouter.put('/attempts/:id/progress', h(async (req) => {
  const b = parse(saveSchema, req.body);
  return saveProgress(await loadAttempt(idParam(req), req.user!.id), b);
}));

learnRouter.post('/attempts/:id/finish', h(async (req) => {
  const b = parse(saveSchema, req.body ?? {});
  const a = await loadAttempt(idParam(req), req.user!.id);
  if (a.status === 'selesai') return { id: a.id, status: 'selesai' };
  if (b.answers.length || b.visits.length) {
    const r = await saveProgress(a, b);
    if ('finished' in r) return { id: a.id, status: 'selesai' };
  }
  await finishAttempt(a.id, a.expires_at && Date.now() >= +new Date(a.expires_at) - 1000 ? 'waktu_habis' : 'manual');
  scheduleSpreadsheetSync();
  return { id: a.id, status: 'selesai' };
}));

/** Memakai aturan pembahasan terbaru dari ujian, supaya admin bisa membuka atau menundanya belakangan. */
async function access(a: Row) {
  const plan = await getAccess(a.user_id);
  if (a.status === 'selesai' && !plan.features.review) return { open: false, reason: `Pembahasan tidak termasuk paket ${plan.planName}.`, at: null };
  if (a.exam_id) {
    const [e] = await sql('SELECT review_mode, review_at FROM exams WHERE id=$1', [a.exam_id]);
    if (e) a = { ...a, settings: { ...a.settings, reviewMode: e.review_mode, reviewAt: e.review_at } };
  }
  return reviewAccess(a);
}

export async function resultPayload(a: Row) {
  if (a.status !== 'selesai') throw bad('Ujian ini belum selesai.');
  const [r] = await sql('SELECT * FROM exam_results WHERE attempt_id=$1', [a.id]);
  const pos = async (qid: string | null) => {
    if (!qid) return null;
    const [x] = await sql('SELECT position, time_spent_ms FROM user_answers WHERE attempt_id=$1 AND question_id=$2', [a.id, qid]);
    return x ? { position: x.position, ms: x.time_spent_ms } : null;
  };
  const minutes = a.settings.durationMinutes as number | null;
  const cats = r.sections.map((s: any) => ({ code: s.code, total: s.total, rate: s.max > 0 ? Math.max(0, s.score / s.max) : 0, avgMs: s.total ? s.ms / s.total : 0 }));
  const subs = r.sections.flatMap((s: any) => s.subs.filter((x: any) => x.id).map((x: any) => ({ id: x.id, name: x.name, code: s.code, categoryId: s.categoryId, total: x.total, rate: x.max > 0 ? Math.max(0, x.score / x.max) : 0 })));
  return {
    id: a.id, title: a.title, mode: a.mode, examId: a.exam_id, startedAt: a.started_at, finishedAt: a.finished_at, finishReason: a.finish_reason, durationMinutes: minutes,
    totalScore: r.total_score, maxScore: r.max_score, correct: r.correct_count, wrong: r.wrong_count, empty: r.empty_count, answered: r.answered_count, totalQuestions: r.total_questions,
    durationMs: r.duration_ms, avgTimeMs: r.avg_time_ms, fastest: await pos(r.fastest_question_id), slowest: await pos(r.slowest_question_id),
    passed: r.passed, sections: r.sections,
    insights: buildInsights(cats, { targetMs: minutes ? (minutes * 60000) / r.total_questions : null, avgMs: r.avg_time_ms, total: r.answered_count }),
    recommendations: recommend(subs, 1), review: await access(a),
  };
}

learnRouter.get('/attempts/:id/result', h(async (req) => resultPayload(await loadAttempt(idParam(req), req.user!.id))));

learnRouter.get('/attempts/:id/review', h(async (req) => {
  const a = await loadAttempt(idParam(req), req.user!.id);
  const acc = await access(a);
  if (!acc.open) return { open: false, reason: acc.reason, at: acc.at, title: a.title, items: [] };
  const ans = await sql('SELECT * FROM user_answers WHERE attempt_id=$1 ORDER BY position', [a.id]);
  const qs = await fullQuestions(ans.map((x) => x.question_id));
  return {
    open: true, title: a.title,
    items: ans.map((x) => {
      const q = qs.get(x.question_id)!;
      const order = x.option_order as string[];
      const opts = [...q.options].sort((m: any, n: any) => order.indexOf(m.id) - order.indexOf(n.id));
      return {
        position: x.position, category: q.category, subcategory: q.subcategory, scoringType: q.scoring_type, body: q.body, media: q.questionMedia,
        options: opts.map((o: any, i: number) => ({ id: o.id, label: 'ABCDE'[i], body: o.body, mediaId: o.mediaId, isCorrect: o.isCorrect, weight: o.weight })),
        optionId: x.option_id, status: !x.option_id ? 'kosong' : x.is_correct ? 'benar' : 'salah', score: x.score, maxScore: x.max_score, timeMs: x.time_spent_ms,
        explanation: q.explanation, explanationMedia: q.explanationMedia,
      };
    }),
  };
}));

export async function userStats(userId: string) {
  const { cats, subs } = await userBreakdown(userId);
  const [t] = await sql(
    `SELECT count(*)::int AS attempts, count(*) FILTER (WHERE a.mode='ujian')::int AS exams, COALESCE(sum(r.answered_count),0)::int AS answered, COALESCE(sum(r.correct_count),0)::int AS correct, COALESCE(sum(r.wrong_count),0)::int AS wrong,
       COALESCE(sum(r.duration_ms),0)::float8 AS duration_ms, COALESCE(sum(r.total_questions),0)::int AS questions,
       COALESCE(max(r.total_score) FILTER (WHERE a.mode='ujian'),0) AS best
     FROM exam_results r JOIN exam_attempts a ON a.id=r.attempt_id WHERE r.user_id=$1`, [userId]);
  const trend = await sql(
    `SELECT a.id, a.title, a.mode, r.created_at, r.total_score, r.max_score FROM exam_results r JOIN exam_attempts a ON a.id=r.attempt_id
     WHERE r.user_id=$1 ORDER BY r.created_at DESC LIMIT 20`, [userId]);
  const avgMs = cats.reduce((s, c) => s + c.ms, 0) / Math.max(1, cats.reduce((s, c) => s + c.total, 0));
  return { totals: { ...t, avg_time_ms: Math.round(avgMs) }, categories: cats, subcategories: subs, trend: trend.reverse(), insights: buildInsights(cats, { total: t.answered }), recommendations: recommend(subs) };
}
learnRouter.get('/me/stats', h(async (req) => userStats(req.user!.id)));
