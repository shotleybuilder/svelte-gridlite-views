/**
 * Timestamps (internal: not exported from the package).
 *
 * The tables' TIMESTAMP columns hold the UTC wall clock (PGLite's session
 * zone is UTC), but PGLite parses TIMESTAMP text with `new Date(text)`,
 * which JavaScript reads as local time: off by the browser's UTC offset.
 * So every query that feeds a mapper also selects each timestamp as UTC
 * ISO text (`<column>_utc`), and the mappers use that.
 */

const UTC_ISO = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;

/** `to_char(<column>, …) AS <column>_utc` for each column. */
export function utcColumns(...columns: string[]): string {
  return columns.map((c) => `to_char(${c}, ${UTC_ISO}) AS ${c}_utc`).join(", ");
}

/**
 * An ISO string for a timestamp: the `_utc` text when the query selected
 * it; otherwise the UTC wall clock recovered from PGLite's value (a Date
 * parsed as local time, or the raw text).
 */
export function toIso(utc: string | undefined, raw: unknown): string {
  if (utc) return utc;
  if (raw instanceof Date) {
    return new Date(
      Date.UTC(
        raw.getFullYear(),
        raw.getMonth(),
        raw.getDate(),
        raw.getHours(),
        raw.getMinutes(),
        raw.getSeconds(),
        raw.getMilliseconds(),
      ),
    ).toISOString();
  }
  if (typeof raw === "string") {
    const text = raw.includes("T") ? raw : raw.replace(" ", "T");
    return new Date(/[Z+]/.test(text) ? text : text + "Z").toISOString();
  }
  return new Date(0).toISOString();
}
