import { isIP } from "node:net";

type Bucket = { timestamps: number[]; expiresAt: number };
const buckets = new Map<string, Bucket>();
const maxBuckets = 10_000;
let nextSweep = 0;

function limit(key: string, maxRequests: number, windowMs: number) {
  const now = performance.now();
  if (now >= nextSweep) {
    for (const [id, bucket] of buckets) {
      if (bucket.expiresAt <= now) buckets.delete(id);
    }
    nextSweep = now + 1_000;
  }

  let bucket = buckets.get(key);
  if (!bucket) {
    // Keep active limits in place even when the process reaches its memory cap.
    if (buckets.size >= maxBuckets) return { remaining: 0, retryAfter: 1 };
    bucket = { timestamps: [], expiresAt: 0 };
    buckets.set(key, bucket);
  }

  bucket.timestamps = bucket.timestamps.filter(timestamp => timestamp > now - windowMs);
  if (bucket.timestamps.length >= maxRequests) {
    return { remaining: 0, retryAfter: Math.ceil((bucket.timestamps[0] + windowMs - now) / 1_000) };
  }

  bucket.timestamps.push(now);
  bucket.expiresAt = now + windowMs;
  return { remaining: maxRequests - bucket.timestamps.length, retryAfter: 0 };
}

export function rateLimitRequest(
  request: Request,
  route: string,
  maxRequests: number,
  userId?: string,
  windowMs = 60_000,
) {
  // The ingress must overwrite or append its observed peer address to this header.
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.slice(forwarded.lastIndexOf(",") + 1).trim();
  const identity = userId ? `user:${userId}` : `ip:${ip && isIP(ip) ? ip : "unknown"}`;
  const { remaining, retryAfter } = limit(`${route}:${identity}`, maxRequests, windowMs);
  if (!retryAfter) return null;

  return Response.json({ error: `Too many requests. Try again in ${retryAfter}s.` }, {
    status: 429,
    headers: {
      "Retry-After": String(retryAfter),
      "X-RateLimit-Remaining": String(remaining),
      "Cache-Control": "no-store",
    },
  });
}
