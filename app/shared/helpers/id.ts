const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OBJECT_ID_RE = /^[0-9a-f]{24}$/i;

/**
 * Validates a PostgreSQL UUID (or legacy 24-hex id string) without Mongoose.
 */
export function isValidId(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0) return false;
  return UUID_RE.test(value) || OBJECT_ID_RE.test(value);
}

export type DbSession = any;
