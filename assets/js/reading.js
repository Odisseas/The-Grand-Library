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

export function formatHistoricalReadingDate(record) {
  if (!record?.completed_on) return "Unknown date";

  const [year, month, day] = record.completed_on.split("-").map(Number);
  if (!year || !month || !day) return "Unknown date";
  if (record.date_precision === "year") return String(year);

  const date = new Date(year, month - 1, day);
  if (record.date_precision === "month") {
    return new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric" }).format(date);
  }
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(date);
}

export function renderReadingHistoryMarkup(sessions, book, historicalRecords = [], wasOpen = false) {
  const completedCount = sessions.filter(session =>
    session.outcome === "completed"
  ).length + historicalRecords.length;

  const totalPages = Number.parseInt(book?.pages, 10);
  const pagesRead = Number.parseInt(book?.pages_read, 10) || 0;

  const progressPercent = totalPages > 0
    ? Math.min(100, Math.round((pagesRead / totalPages) * 100))
    : null;

  const historicalEntries = historicalRecords.map(record => `
    <article class="reading-history__item is-complete reading-history__item--historical">
      <strong class="reading-history__label">Historical read</strong>
      <span class="reading-history__date">${formatHistoricalReadingDate(record)}</span>
      <span class="reading-history__historical-note">Before library tracking</span>
      <button class="reading-history__remove" type="button" data-delete-historical-read="${record.id}" aria-label="Remove this historical reading record">Remove</button>
    </article>
  `).join("");

  const sessionEntries = [...sessions].reverse().map((session, index) => {
    const originalIndex = sessions.length - 1 - index;
    const isFirstRead = originalIndex === 0;
    const isActive = !session.completed_at;
    const outcome = session.outcome || (isActive ? null : "unknown");

    const label = isFirstRead
      ? "Tracked read"
      : `Read #${originalIndex + 1}`;

    const endLabel = isActive
      ? book?.readingStatus === "On Hold"
        ? "On hold"
        : (progressPercent !== null ? `In progress (${progressPercent}%)` : "In progress")
      : outcome === "completed"
        ? formatReadingDate(session.completed_at)
        : outcome === "abandoned"
          ? `Abandoned · ${formatReadingDate(session.completed_at)}`
          : `Outcome unknown · ${formatReadingDate(session.completed_at)}`;

    const itemClass = isActive ? "is-active" : outcome === "completed" ? "is-complete" : "is-abandoned";

    return `
      <article class="reading-history__item ${itemClass}">
        <strong class="reading-history__label">${label}</strong>
        <span class="reading-history__date">${formatReadingDate(session.started_at)}</span>
        <span class="reading-history__separator">→</span>
        <span class="reading-history__date ${isActive ? "is-current" : ""}">${endLabel}</span>
      </article>
    `;
  }).join("");

  const hasHistory = historicalRecords.length || sessions.length;

  return `
    <details class="reading-history__collapse" ${wasOpen ? "open" : ""}>
      <summary class="reading-history__summary">
        <span class="reading-history__title">Reading history</span>
        <span class="reading-history__count">
          ${completedCount} ${completedCount === 1 ? "completed read" : "completed reads"}
        </span>
        <svg class="collapse-toggle-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <path class="collapse-toggle-icon__line" d="M4 10h12"/>
          <path class="collapse-toggle-icon__vertical" d="M10 4v12"/>
        </svg>
      </summary>
      <div class="reading-history__content">
        ${hasHistory
          ? `<div class="reading-history__list">${historicalEntries}${sessionEntries}</div>`
          : `<p class="reading-history__empty">No reading history recorded yet.</p>`
        }
      </div>
    </details>
  `;
}
