console.info("[Grand Library] reading.js loaded");

const DORMANT_AFTER_MS = 60 * 24 * 60 * 60 * 1000;

export function getEffectiveReadingStatus(book, now = Date.now()) {
  const status = book.readingStatus || "";

  // Only actively reading books can become Dormant.
  if (status !== "Currently Reading") return status;

  // Legacy books without timestamps retain their existing status.
  const lastActivity = book.progress_updated_at || book.reading_started_at;
  if (!lastActivity) return status;

  const timestamp = Date.parse(lastActivity);
  if (!Number.isFinite(timestamp)) return status;

  return now - timestamp >= DORMANT_AFTER_MS
    ? "Dormant"
    : status;
}

export function formatReadingDate(value) {
  if (!value) return "Unknown date";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Unknown date";

  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(date);
}
