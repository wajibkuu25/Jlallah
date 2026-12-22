import { getSetting, sql, type Sql } from '../db';
import { ApiError } from './http';

/** Hari dihitung menurut waktu Indonesia Barat. */
const TZ = 'Asia/Jakarta';
export type PlanCode = 'free' | 'premium';
export type Period = 'sesi' | 'hari' | 'akun';
export interface Package { id: string; name: string; days: number; price: number }
export interface LearningSettings { restriction_enabled: boolean; warn_minutes: number; payment_info: string; packages: Package[] }
export const LEARNING_KEY = 'learning';
export const learningDefaults: LearningSettings = { restriction_enabled: true, warn_minutes: 5, payment_info: '', packages: [] };

export interface Access {
  plan: PlanCode; planName: string; exempt: boolean; premiumUntil: string | null;
  /** Benar bila ada batas waktu atau batas salah yang sedang berlaku. */
  limited: boolean;
  sessionQuestions: number;
  wrongLimit: number | null; wrongUsed: number; wrongRemaining: number | null; wrongPeriod: Period;
  studyLimitMs: number | null; studyUsedMs: number; studyRemainingMs: number | null; studyPeriod: Period;
  warnMinutes: number;
  locked: boolean; reason: 'salah' | 'waktu' | 'paket_nonaktif' | null; message: string | null; resetsAt: string | null;
  features: { practice: boolean; exam: boolean; review: boolean };
}

export const learningSettings = async (q: Sql = sql): Promise<LearningSettings> => {
  if (q === sql) return { ...learningDefaults, ...(await getSetting(LEARNING_KEY, {})) };
  const [r] = await q('SELECT value FROM system_settings WHERE key=$1', [LEARNING_KEY]);
  return { ...learningDefaults, ...(r?.value || {}) };
};

const PERIOD_TEXT: Record<Period, string> = { sesi: 'di sesi ini', hari: 'hari ini', akun: 'untuk akun ini' };

/**
 * Satu-satunya sumber kebenaran untuk paket dan batas belajar. Tidak ada nilai dari browser yang dipakai.
 * Kunci akses tidak disimpan sebagai status, tetapi dihitung dari riwayat dan aturan terbaru,
 * sehingga perubahan Learning Configuration langsung berlaku.
 */
export async function getAccess(userId: string, q: Sql = sql): Promise<Access> {
  const [u] = await q(
    `SELECT r.code AS role, u.limits_reset_at,
       EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id=u.id AND s.stopped_at IS NULL AND s.starts_at <= now() AND s.ends_at > now()) AS premium,
       (SELECT max(s.ends_at) FROM subscriptions s WHERE s.user_id=u.id AND s.stopped_at IS NULL AND s.ends_at > now()) AS premium_until,
       (SELECT max(LEAST(s.ends_at, COALESCE(s.stopped_at, s.ends_at))) FROM subscriptions s WHERE s.user_id=u.id AND s.starts_at <= now() AND LEAST(s.ends_at, COALESCE(s.stopped_at, s.ends_at)) <= now()) AS last_premium_end
     FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=$1`, [userId]);
  if (!u) throw new ApiError(401, 'Akun tidak ditemukan.', 'unauthorized');
  const exempt = u.role === 'super_admin';
  const plan: PlanCode = u.premium || exempt ? 'premium' : 'free';
  const [p] = await q('SELECT * FROM plans WHERE code=$1', [plan]);
  const cfg = await learningSettings(q);
  const enforce = cfg.restriction_enabled && !exempt;
  const wrongPeriod = p.wrong_period as Period, studyPeriod = p.study_period as Period;

  // Setelah PREMIUM berakhir atau admin mengatur ulang, hitungan mulai lagi dari nol.
  const [use] = await q(
    `WITH base AS (
       SELECT GREATEST('-infinity'::timestamptz, $3::timestamptz, $4::timestamptz) AS since,
              date_trunc('day', now() AT TIME ZONE '${TZ}') AT TIME ZONE '${TZ}' AS today)
     SELECT
       (SELECT COALESCE(sum(r.wrong_count),0)::int FROM exam_attempts a JOIN exam_results r ON r.attempt_id=a.id
         WHERE a.user_id=$1 AND a.mode='latihan' AND a.plan_code=$2 AND a.finished_at > base.since AND ($5='akun' OR ($5='hari' AND a.finished_at >= base.today))) AS wrong,
       (SELECT COALESCE(sum(CASE WHEN a.status='selesai' THEN a.study_ms ELSE EXTRACT(EPOCH FROM (LEAST(now(), COALESCE(a.expires_at, now())) - a.started_at)) * 1000 END),0)::float8 FROM exam_attempts a
         WHERE a.user_id=$1 AND a.plan_code=$2 AND a.started_at > base.since AND ($6='akun' OR ($6='hari' AND a.started_at >= base.today))) AS ms,
       base.today + interval '1 day' AS tomorrow
     FROM base`, [userId, plan, u.limits_reset_at, plan === 'free' ? u.last_premium_end : null, wrongPeriod, studyPeriod]);

  const wrongLimit = enforce && p.wrong_limit > 0 ? (p.wrong_limit as number) : null;
  const studyLimitMs = enforce && p.study_minutes > 0 ? p.study_minutes * 60_000 : null;
  const wrongRemaining = wrongLimit === null ? null : Math.max(0, wrongLimit - use.wrong);
  const studyRemainingMs = studyLimitMs === null ? null : Math.max(0, studyLimitMs - use.ms);
  const upsell = plan === 'free' ? ' Berlangganan PREMIUM untuk melanjutkan belajar sekarang.' : '';
  let reason: Access['reason'] = null, message: string | null = null, resetsAt: string | null = null;
  const again = (x: Period) => (x === 'hari' ? ' Akses terbuka lagi besok pukul 00.00 WIB.' : '');
  if (!exempt && plan === 'free' && !p.is_active) { reason = 'paket_nonaktif'; message = 'Paket FREE sedang dinonaktifkan. Belajar hanya tersedia untuk PREMIUM.'; }
  else if (wrongRemaining === 0) { reason = 'salah'; message = `Batas ${wrongLimit} jawaban salah ${PERIOD_TEXT[wrongPeriod]} sudah tercapai, jadi akses belajar dikunci.${again(wrongPeriod)}${upsell}`; if (wrongPeriod === 'hari') resetsAt = use.tomorrow; }
  else if (studyRemainingMs !== null && studyRemainingMs < 5000) { reason = 'waktu'; message = `Waktu belajar ${PERIOD_TEXT[studyPeriod]} sudah habis.${again(studyPeriod)}${upsell}`; if (studyPeriod === 'hari') resetsAt = use.tomorrow; }
  return {
    plan, planName: p.name, exempt, premiumUntil: u.premium_until ?? null, limited: wrongLimit !== null || studyLimitMs !== null,
    sessionQuestions: exempt ? 100 : p.session_questions,
    wrongLimit, wrongUsed: use.wrong, wrongRemaining, wrongPeriod, studyLimitMs, studyUsedMs: Math.round(use.ms), studyRemainingMs, studyPeriod,
    warnMinutes: cfg.warn_minutes, locked: reason !== null, reason, message, resetsAt,
    features: exempt ? { practice: true, exam: true, review: true } : { practice: p.feature_practice, exam: p.feature_exam, review: p.feature_review },
  };
}

export function assertCanStart(a: Access, kind: 'latihan' | 'ujian') {
  if (a.locked) throw new ApiError(403, a.message!, 'locked', { reason: a.reason, resetsAt: a.resetsAt });
  if (!(kind === 'latihan' ? a.features.practice : a.features.exam))
    throw new ApiError(403, `${kind === 'latihan' ? 'Latihan' : 'Simulasi'} tidak termasuk paket ${a.planName}.${a.plan === 'free' ? ' Berlangganan PREMIUM untuk membukanya.' : ''}`, 'feature_off');
}
