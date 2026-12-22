import { type Sql } from '../db';

/** Menambah masa PREMIUM. Bila masih aktif, masa baru disambung setelah masa yang lama. */
export async function grantPremium(q: Sql, userId: string, days: number, adminId: string, requestId: string | null = null) {
  await q('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId]);
  const [s] = await q(
    `INSERT INTO subscriptions (user_id, request_id, starts_at, ends_at, granted_by)
     SELECT $1, $2, t.start, t.start + make_interval(days => $3::int), $4
     FROM (SELECT GREATEST(now(), COALESCE((SELECT max(ends_at) FROM subscriptions WHERE user_id=$1 AND stopped_at IS NULL), now())) AS start) t RETURNING ends_at`,
    [userId, requestId, days, adminId]);
  return s.ends_at as Date;
}
export async function stopPremium(q: Sql, userId: string) {
  const r = await q('UPDATE subscriptions SET stopped_at=now(), updated_at=now() WHERE user_id=$1 AND stopped_at IS NULL AND ends_at > now() RETURNING id', [userId]);
  return r.length;
}
