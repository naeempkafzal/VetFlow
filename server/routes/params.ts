/**
 * Parses a numeric route parameter, returning null when it is not a valid
 * positive integer (so callers can respond with a clean 400 instead of a
 * database error).
 */
export function parseIdParam(raw: string | undefined): number | null {
  if (!raw || !/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}
