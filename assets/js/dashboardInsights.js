console.info("[Grand Library] dashboardInsights.js loaded");

import { escapeHtml } from "./utils.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function historicalYear(record) {
  const year = Number(String(record.completed_on || "").slice(0, 4));
  return Number.isInteger(year) ? year : null;
}

function formatHistoricalDate(record) {
  const [year, month = 1, day = 1] = String(record.completed_on || "").split("-").map(Number);
  if (!year) return "Date unavailable";
  if (record.date_precision === "year") return String(year);
  const date = new Date(Date.UTC(year, month - 1, day));
  const options = record.date_precision === "month"
    ? { month: "short", year: "numeric", timeZone: "UTC" }
    : { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" };
  return new Intl.DateTimeFormat(undefined, options).format(date);
}

function formatTrackedDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
    : "Date unavailable";
}

function validCompletionDate(value) {
  const timestamp = Date.parse(value || "");
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function renderDashboardInsights(books, sessions, historicalRecords, progressLogs, selectedYear) {
  const currentYear = new Date().getFullYear();
  const completedSessions = sessions.filter(session =>
    session.outcome === "completed" && validCompletionDate(session.completed_at) !== null
  );
  const validHistoricalReads = historicalRecords.filter(record =>
    historicalYear(record) && ["year", "month", "day"].includes(record.date_precision)
  );

  const availableYears = [...new Set([
    currentYear,
    ...completedSessions.map(session => new Date(session.completed_at).getFullYear()),
    ...validHistoricalReads.map(historicalYear)
  ])].sort((a, b) => b - a);

  const year = availableYears.includes(Number(selectedYear)) ? Number(selectedYear) : currentYear;
  const yearSessions = completedSessions.filter(session => new Date(session.completed_at).getFullYear() === year);
  const yearHistoricalReads = validHistoricalReads.filter(record => historicalYear(record) === year);
  const yearReads = [...yearSessions, ...yearHistoricalReads];

  const monthlyCounts = Array(12).fill(0);
  yearSessions.forEach(session => monthlyCounts[new Date(session.completed_at).getMonth()] += 1);
  yearHistoricalReads.forEach(record => {
    // Year-only storage uses a January placeholder; it must never be treated as a known month.
    if (record.date_precision === "year") return;
    const month = Number(String(record.completed_on).slice(5, 7));
    if (month >= 1 && month <= 12) monthlyCounts[month - 1] += 1;
  });

  const yearProgressLogs = progressLogs === null ? null : progressLogs.filter(log => {
    const timestamp = Date.parse(log.created_at || "");
    return Number.isFinite(timestamp) && new Date(timestamp).getFullYear() === year &&
      Number(log.pages_delta) > 0;
  });
  const pagesLogged = yearProgressLogs === null
    ? null
    : yearProgressLogs.reduce((total, log) => total + Number(log.pages_delta), 0);

  const booksById = new Map(books.map(book => [book.id, book]));
  const genreCounts = new Map();
  yearReads.forEach(read => {
    const book = booksById.get(read.book_id);
    const genre = book?.genre?.trim() || "Unclassified";
    genreCounts.set(genre, (genreCounts.get(genre) || 0) + 1);
  });

  const rankedGenres = [...genreCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const visibleGenres = rankedGenres.slice(0, 5);
  const remainingGenres = rankedGenres.slice(5);
  if (remainingGenres.length) {
    visibleGenres.push(["Other", remainingGenres.reduce((total, entry) => total + entry[1], 0)]);
  }

  const distinctBookIds = new Set(yearReads.map(read => read.book_id).filter(Boolean));
  const distinctBookCount = distinctBookIds.size;
  const rereadCount = Math.max(0, yearReads.length - distinctBookCount);
  const peakCount = Math.max(0, ...monthlyCounts);
  const peakMonthIndex = monthlyCounts.findIndex(count => count === peakCount && count > 0);
  const yearOnlyReads = yearHistoricalReads.filter(record => record.date_precision === "year");
  const monthKnownCount = monthlyCounts.reduce((total, count) => total + count, 0);

  const completedBooks = [...distinctBookIds]
    .map(id => booksById.get(id))
    .filter(Boolean);
  const longestBook = completedBooks
    .map(book => ({ book, pages: Number(book.pages) }))
    .filter(entry => Number.isFinite(entry.pages) && entry.pages > 0)
    .sort((a, b) => b.pages - a.pages)[0] || null;
  const topGenre = rankedGenres[0] || null;

  const monthlyMarkup = monthlyCounts.map((count, index) => {
    const height = peakCount ? Math.max(count ? 8 : 0, count / peakCount * 100) : 0;
    return `
      <div class="dashboard-month" title="${MONTHS[index]}: ${count} completed ${count === 1 ? "read" : "reads"}">
        <div class="dashboard-month__track"><span class="dashboard-month__bar" style="height:${height}%"></span></div>
        <span class="dashboard-month__label">${MONTHS[index]}</span>
        <strong class="dashboard-month__count">${count || ""}</strong>
      </div>
    `;
  }).join("");

  const maxGenreCount = Math.max(1, ...visibleGenres.map(([, count]) => count));
  const genreMarkup = visibleGenres.length
    ? visibleGenres.map(([genre, count]) => `
        <div class="dashboard-genre">
          <div class="dashboard-genre__meta"><span title="${escapeHtml(genre)}">${escapeHtml(genre)}</span><strong>${count}</strong></div>
          <div class="dashboard-genre__track"><span style="width:${count / maxGenreCount * 100}%"></span></div>
        </div>
      `).join("")
    : '<p class="dashboard-analytics__empty">No completed reads to classify for this year yet.</p>';

  const datedEntries = [
    ...yearSessions.map(session => ({
      book: booksById.get(session.book_id),
      date: session.completed_at,
      label: formatTrackedDate(session.completed_at),
      type: "Tracked read",
      sortDate: validCompletionDate(session.completed_at)
    })),
    ...yearHistoricalReads.filter(record => record.date_precision !== "year").map(record => ({
      book: booksById.get(record.book_id),
      date: record.completed_on,
      label: formatHistoricalDate(record),
      type: "Historical read",
      sortDate: Date.parse(`${record.completed_on}T12:00:00Z`)
    }))
  ].filter(entry => entry.book).sort((a, b) => b.sortDate - a.sortDate);

  const readingListMarkup = datedEntries.length
    ? datedEntries.map(entry => `
        <li class="yearly-recap-book">
          <div class="yearly-recap-book__main">
            <strong>${escapeHtml(entry.book.title || "Untitled book")}</strong>
            <span>${escapeHtml(entry.book.author || "Author unknown")}</span>
          </div>
          <span class="yearly-recap-book__date">${escapeHtml(entry.label)}</span>
          <span class="yearly-recap-book__type ${entry.type === "Historical read" ? "is-historical" : "is-tracked"}">${entry.type}</span>
        </li>
      `).join("")
    : '<li class="yearly-recap-list__empty">No reads with a known month or exact date are recorded for this year.</li>';

  const yearOnlyMarkup = yearOnlyReads.length
    ? `
      <div class="yearly-recap-year-only">
        <h4>Year known · month not recorded</h4>
        <ul>
          ${yearOnlyReads.map(record => {
            const book = booksById.get(record.book_id);
            return book ? `<li><span>${escapeHtml(book.title || "Untitled book")}</span><small>${escapeHtml(book.author || "Author unknown")}</small></li>` : "";
          }).join("")}
        </ul>
      </div>
    `
    : "";

  const hasReads = yearReads.length > 0;
  const progressNote = progressLogs === null
    ? "Page tracking is currently unavailable."
    : "Pages are summed from recorded progress updates only; earlier reading is not reconstructed.";

  return `
    <section class="dashboard-analytics yearly-recap" aria-labelledby="dashboardAnalyticsTitle">
      <div class="dashboard-analytics__heading">
        <div>
          <p class="eyebrow">A YEAR BETWEEN THE COVERS</p>
          <h2 id="dashboardAnalyticsTitle">The year in books</h2>
          <p>A look back at the books, rereads and reading moments that shaped ${year}.</p>
        </div>
        <label class="dashboard-year-picker">
          <span>YEAR</span>
          <select id="dashboardYearFilter" aria-label="Choose year for yearly reading recap">
            ${availableYears.map(optionYear => `<option value="${optionYear}" ${optionYear === year ? "selected" : ""}>${optionYear}</option>`).join("")}
          </select>
        </label>
      </div>

      <div class="dashboard-analytics__summary">
        <article class="dashboard-analytics-stat"><span>Total reads</span><strong>${yearReads.length.toLocaleString()}</strong><small>Including rereads</small></article>
        <article class="dashboard-analytics-stat"><span>Distinct books</span><strong>${distinctBookCount.toLocaleString()}</strong><small>Unique titles completed</small></article>
        <article class="dashboard-analytics-stat"><span>Rereads</span><strong>${rereadCount.toLocaleString()}</strong><small>Additional reads</small></article>
        <article class="dashboard-analytics-stat"><span>Pages logged</span><strong>${pagesLogged === null ? "—" : pagesLogged.toLocaleString()}</strong><small>Recorded progress updates</small></article>
      </div>

      ${hasReads ? `
        <div class="yearly-recap-highlights">
          <article class="yearly-recap-highlight">
            <span>Longest book completed</span>
            <strong>${longestBook ? escapeHtml(longestBook.book.title || "Untitled book") : "—"}</strong>
            <small>${longestBook ? `${longestBook.pages.toLocaleString()} pages · catalogue edition` : "No page counts available"}</small>
          </article>
          <article class="yearly-recap-highlight">
            <span>Most-read genre</span>
            <strong>${topGenre ? escapeHtml(topGenre[0]) : "—"}</strong>
            <small>${topGenre ? `${topGenre[1]} completed ${topGenre[1] === 1 ? "read" : "reads"}` : "No genre data available"}</small>
          </article>
          <article class="yearly-recap-highlight">
            <span>Busiest completion month</span>
            <strong>${peakMonthIndex >= 0 ? MONTHS[peakMonthIndex] : "—"}</strong>
            <small>${peakMonthIndex >= 0 ? `${peakCount} completed ${peakCount === 1 ? "read" : "reads"} with a known month` : "No month-level dates available"}</small>
          </article>
        </div>
      ` : '<p class="dashboard-analytics__empty">No completed reads are recorded for this year yet. When books are added to the reading archive, the year will take shape here.</p>'}

      <div class="dashboard-chart-grid">
        <article class="dashboard-chart-card">
          <header class="dashboard-chart-card__heading"><div><h3>Month by month</h3><p>Completed reads with a known month in ${year}</p></div><span class="dashboard-chart-card__total">${monthKnownCount}</span></header>
          ${monthKnownCount
            ? `<div class="dashboard-monthly-chart" role="img" aria-label="Monthly completed reads for ${year}: ${monthlyCounts.map((count, index) => `${MONTHS[index]} ${count}`).join(", ")}">${monthlyMarkup}</div>`
            : '<p class="dashboard-analytics__empty">No completed reads have a known month for this year.</p>'}
          ${yearOnlyReads.length ? `<p class="dashboard-analytics__empty">${yearOnlyReads.length} year-only historical ${yearOnlyReads.length === 1 ? "read is" : "reads are"} included in the annual totals, but not assigned to a month.</p>` : ""}
        </article>
        <article class="dashboard-chart-card">
          <header class="dashboard-chart-card__heading"><div><h3>Genre mix</h3><p>Completed reads by primary genre</p></div><span class="dashboard-chart-card__total">${rankedGenres.length}</span></header>
          <div class="dashboard-genre-list">${genreMarkup}</div>
        </article>
      </div>

      <section class="yearly-recap-reading-list" aria-labelledby="yearlyRecapReadingListTitle">
        <header><div><h3 id="yearlyRecapReadingListTitle">The reading list</h3><p>Every recorded completion in ${year}, including rereads.</p></div><span>${yearReads.length} ${yearReads.length === 1 ? "read" : "reads"}</span></header>
        <ul class="yearly-recap-list">${readingListMarkup}</ul>
        ${yearOnlyMarkup}
      </section>

      <p class="dashboard-analytics__footnote">${progressNote} Historical year-only dates count toward the annual totals, but are never assigned to a month. The longest book uses the page count of the catalogue edition, not an estimate of pages read.</p>
    </section>
  `;
}
