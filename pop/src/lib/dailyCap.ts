// Best-effort per-instance daily counter; resets on restart. Replace with a Convex counter before launch.
const usage = new Map<string, { day: string; count: number }>();

/** Returns true if the user is over the cap (and does not count the attempt); otherwise counts it and returns false. */
export function overDailyCap(bucket: string, userId: string, cap: number) {
  const key = `${bucket}:${userId}`;
  const day = new Date().toISOString().slice(0, 10);
  const u = usage.get(key);
  const cur = u && u.day === day ? u : { day, count: 0 };
  if (cur.count >= cap) return true;
  cur.count += 1;
  usage.set(key, cur);
  return false;
}
