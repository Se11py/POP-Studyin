import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "pop_ops";
const SESSION_MS = 8 * 3600_000;

export const adminConfigured = () => Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SLUG && process.env.ADMIN_API_KEY);

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const slugOk = (slug: string) => adminConfigured() && safeEqual(slug, process.env.ADMIN_SLUG!);
export const passwordOk = (pw: string) => adminConfigured() && safeEqual(pw, process.env.ADMIN_PASSWORD!);

const sign = (payload: string) => createHmac("sha256", process.env.ADMIN_SESSION_SECRET!).update(payload).digest("base64url");

export function makeSession() {
  const payload = String(Date.now() + SESSION_MS);
  return `${payload}.${sign(payload)}`;
}

export function sessionOk(token: string | undefined) {
  if (!token || !adminConfigured()) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig || !safeEqual(sig, sign(payload))) return false;
  return Number(payload) > Date.now();
}

/** Best-effort throttle per IP: 5 wrong passwords in 15 minutes locks that IP out for the rest of the window. */
const attempts = new Map<string, { n: number; first: number }>();
export function throttled(ip: string) {
  const a = attempts.get(ip);
  return !!a && Date.now() - a.first < 15 * 60_000 && a.n >= 5;
}
export function noteFailure(ip: string) {
  const a = attempts.get(ip);
  if (!a || Date.now() - a.first >= 15 * 60_000) attempts.set(ip, { n: 1, first: Date.now() });
  else a.n += 1;
}
export const clearFailures = (ip: string) => attempts.delete(ip);
