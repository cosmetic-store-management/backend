import crypto from "crypto";

/**
 * Cryptographically secure OTP (6 digits: 100000 - 999999).
 */
export function generateSecureOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Cryptographically secure random password for auto-provisioned accounts.
 */
export function generateSecurePassword(prefix: string = "KH_"): string {
  return `${prefix}${crypto.randomBytes(6).toString("base64url")}`;
}

/**
 * Collision-resistant unique business code (e.g. TXIN, TXOUT, GR, STK, RMA).
 * Safe under 1,000+ concurrent requests/sec.
 */
export function generateUniqueCode(prefix: string): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}${ts}${rand}`;
}

/**
 * System actor fallback ID (configured via env for PostgreSQL FK safety).
 */
export const SYSTEM_ACTOR_ID =
  process.env.SYSTEM_ACTOR_ID || "00000000-0000-0000-0000-000000000000";
