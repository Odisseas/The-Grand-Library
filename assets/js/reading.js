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

/**
 * Builds the shared definition of a book that has ever been completed.
 * Current reading status remains separate; this index is for historical
 * completion decisions such as series progress and unread recommendations.
 */
export function createCompletedReadIndex(books = [], historicalRecords = [], sessions = []) {
  const completedBookIds = new Set();

  (books || []).forEach(book => {
    if (book.readingStatus === "Completed") completedBookIds.add(book.id);
  });
  (historicalRecords || []).forEach(record => {
    if (record.book_id) completedBookIds.add(record.book_id);
  });
  (sessions || []).forEach(session => {
    if (session.outcome === "completed" && session.book_id) completedBookIds.add(session.book_id);
  });

  return completedBookIds;
}

export function hasCompletedRead(book, completedBookIds = new Set()) {
  return Boolean(book?.id && completedBookIds.has(book.id));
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

  const entries = [
    ...historicalRecords.map(record => {
      const [year, month, day] = record.completed_on.split("-").map(Number);
      const start = new Date(Date.UTC(year, month - 1, day));
      const end = new Date(start);
      if (record.date_precision === "year") end.setUTCFullYear(year, 11, 31);
      else if (record.date_precision === "month") end.setUTCMonth(month, 0);
      return {
        type: "historical",
        record,
        start: start.getTime(),
        end: end.getTime(),
        sortDate: start.getTime()
      };
    }),
    ...sessions.map(session => {
      const timestamp = Date.parse(session.completed_at || session.started_at);
      return {
        type: "session",
        session,
        start: timestamp,
        end: timestamp,
        sortDate: timestamp
      };
    })
  ].filter(entry => Number.isFinite(entry.sortDate))
    .sort((a, b) => b.sortDate - a.sortDate || b.end - a.end);

  // Only call an entry the first read when its date range is definitely
  // earlier than every other entry. Imprecise year/month dates can overlap.
  const firstEntry = entries.find(entry =>
    entries.every(other => other === entry || entry.end < other.start)
  ) || (entries.length === 1 ? entries[0] : null);

  const historyEntries = entries.map((entry, index) => {
    const isFirstRead = entry === firstEntry;
    if (entry.type === "historical") {
      const record = entry.record;
      return `
        <article class="reading-history__item is-complete reading-history__item--historical">
          <div class="reading-history__entry-heading">
            <strong class="reading-history__label">${isFirstRead ? "First read" : "Historical read"}</strong>
            <span class="reading-history__badge">Before library tracking</span>
          </div>
          <span class="reading-history__date">${formatHistoricalReadingDate(record)}</span>
          <button class="reading-history__remove" type="button" data-delete-historical-read="${record.id}" aria-label="Remove this historical reading record">Remove</button>
        </article>
      `;
    }

    const session = entry.session;
    const isActive = !session.completed_at;
    const outcome = session.outcome || (isActive ? null : "unknown");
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
    const label = isFirstRead ? "First read" : `Read #${entries.length - index}`;

    return `
      <article class="reading-history__item ${itemClass} reading-history__item--tracked">
        <strong class="reading-history__label">${label}</strong>
        <span class="reading-history__date">${formatReadingDate(session.started_at)}</span>
        <span class="reading-history__separator">→</span>
        <span class="reading-history__date ${isActive ? "is-current" : ""}">${endLabel}</span>
      </article>
    `;
  }).join("");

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
        ${entries.length
          ? `<div class="reading-history__list">${historyEntries}</div>`
          : `<p class="reading-history__empty">No reading history recorded yet.</p>`
        }
      </div>
    </details>
  `;
}
