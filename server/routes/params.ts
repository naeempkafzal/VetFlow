/**
 * Parses a numeric route parameter, returning null when it is not a valid
 * positive integer (so callers can respond with a clean 400 instead of a
 * database error).
 */
export function parseIdParam(raw: string | undefined): number | null {
  const id = Number.parseInt(raw ?? "", 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}
