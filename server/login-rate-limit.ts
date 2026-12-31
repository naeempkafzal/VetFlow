import { createHash } from "node:crypto";
import { pool } from "./db";

const WINDOW_MS = 15 * 60 * 1000;
const PAIR_LIMIT = 10;
const IP_LIMIT = 50;
const memoryBuckets = new Map<string, { startedAt: number; count: number }>();
let requestsSinceCleanup = 0;

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function retryAfterSeconds(startedAt: Date | number): number {
  return Math.max(1, Math.ceil((new Date(startedAt).getTime() + WINDOW_MS - Date.now()) / 1000));
}

function reserveInMemory(keys: string[]): { limited: boolean; retryAfter: number } {
  const now = Date.now();
  if (++requestsSinceCleanup % 100 === 0 || memoryBuckets.size > 20_000) {
    for (const [key, bucket] of memoryBuckets) {
      if (now - bucket.startedAt >= WINDOW_MS) memoryBuckets.delete(key);
    }
  }
  if (memoryBuckets.size > 20_000) return { limited: true, retryAfter: 900 };

  let limited = false;
  let retryAfter = 1;
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index];
    const limit = index === 0 ? IP_LIMIT : PAIR_LIMIT;
    let bucket = memoryBuckets.get(key);
    if (!bucket || now - bucket.startedAt >= WINDOW_MS) {
      bucket = { startedAt: now, count: 0 };
      memoryBuckets.set(key, bucket);
    }
    bucket.count++;
    if (bucket.count > limit) {
      limited = true;
      retryAfter = Math.max(retryAfter, retryAfterSeconds(bucket.startedAt));
    }
  }
  return { limited, retryAfter };
}

export async function reserveLoginAttempt(ipAddress: string, identifier: string): Promise<{ limited: boolean; retryAfter: number }> {
  const ip = digest(`ip:${ipAddress || "unknown"}`);
  const pair = digest(`pair:${ip}:${identifier.trim().toLowerCase()}`);
  const keys = [ip, pair];
  if (!pool) return reserveInMemory(keys);

  const results = await Promise.all(keys.map((key) => pool.query(
    `INSERT INTO auth_login_limits (throttle_key, window_started_at, attempts, last_attempt_at)
     VALUES ($1, NOW(), 1, NOW())
     ON CONFLICT (throttle_key) DO UPDATE SET
       attempts = CASE
         WHEN auth_login_limits.window_started_at <= NOW() - INTERVAL '15 minutes' THEN 1
         ELSE auth_login_limits.attempts + 1
       END,
       window_started_at = CASE
         WHEN auth_login_limits.window_started_at <= NOW() - INTERVAL '15 minutes' THEN NOW()
         ELSE auth_login_limits.window_started_at
       END,
       last_attempt_at = NOW()
     RETURNING attempts, window_started_at`,
    [key],
  )));

  if (++requestsSinceCleanup % 100 === 0) {
    await pool.query("DELETE FROM auth_login_limits WHERE window_started_at < NOW() - INTERVAL '1 day'");
  }

  let limited = false;
  let retryAfter = 1;
  results.forEach((result, index) => {
    const row = result.rows[0];
    const limit = index === 0 ? IP_LIMIT : PAIR_LIMIT;
    if (row.attempts > limit) {
      limited = true;
      retryAfter = Math.max(retryAfter, retryAfterSeconds(row.window_started_at));
    }
  });
  return { limited, retryAfter };
}
