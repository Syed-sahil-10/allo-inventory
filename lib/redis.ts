import Redis from "ioredis";

const globalForRedis = globalThis as unknown as {
  redis: Redis | undefined;
};

function createRedis() {
  const url = process.env.REDIS_URL;
  if (!url) {
    // Return a no-op stub so the app still works without Redis
    // (locking falls back to DB-level serialization via Postgres advisory locks)
    return null;
  }
  return new Redis(url, { maxRetriesPerRequest: 3 });
}

export const redis = globalForRedis.redis ?? createRedis();

if (process.env.NODE_ENV !== "production" && redis) {
  globalForRedis.redis = redis;
}

/**
 * Acquire a Redis distributed lock.
 * Returns the lock token if acquired, null if not.
 */
export async function acquireLock(
  key: string,
  ttlMs: number = 10_000
): Promise<string | null> {
  if (!redis) return "no-redis"; // fallback: skip locking
  const token = crypto.randomUUID();
  const result = await redis.set(key, token, "PX", ttlMs, "NX");
  return result === "OK" ? token : null;
}

/**
 * Release a Redis lock only if we still own it (Lua script for atomicity).
 */
export async function releaseLock(
  key: string,
  token: string
): Promise<void> {
  if (!redis || token === "no-redis") return;
  const script = `
    if redis.call("get", KEYS[1]) == ARGV[1] then
      return redis.call("del", KEYS[1])
    else
      return 0
    end
  `;
  await redis.eval(script, 1, key, token);
}
