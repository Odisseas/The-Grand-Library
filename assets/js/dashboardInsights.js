console.info("[Grand Library] dashboardInsights.js loaded");

import { escapeHtml } from "./utils.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function historicalYear(record) {
  const year = Number(String(record.completed_on || "").slice(0, 4));
  return Number.isInteger(year) ? year : null;
}

export function renderDashboardInsights(books, sessions, historicalRecords, selectedYear) {
  const currentYear = new Date().getFullYear();
  const completedSessions = sessions.filter(session =>
    session.outcome === "completed" &&
    session.completed_at &&
    Number.isFinite(Date.parse(session.completed_at))
  );
  const validHistoricalReads = historicalRecords.filter(record =>
    historicalYear(record) && ["year", "month", "day"].includes(record.date_precision)
  );

  const availableYears = [...new Set([
    currentYear,
    ...completedSessions.map(session => new Date(session.completed_at).getFullYear()),
    ...validHistoricalReads.map(historicalYear)
  ])].sort((a, b) => b - a);

  const year = availableYears.includes(Number(selectedYear))
    ? Number(selectedYear)
    : currentYear;

  const yearSessions = completedSessions.filter(session =>
    new Date(session.completed_at).getFullYear() === year
  );
  const yearHistoricalReads = validHistoricalReads.filter(record => historicalYear(record) === year);
  const yearReads = [...yearSessions, ...yearHistoricalReads];

  const monthlyCounts = Array(12).fill(0);
  yearSessions.forEach(session => {
    monthlyCounts[new Date(session.completed_at).getMonth()] += 1;
  });
  yearHistoricalReads.forEach(record => {
    // A year-only date has no known month. Never interpret its storage placeholder (January 1) as a real month.
    if (record.date_precision === "year") return;
    const month = Number(String(record.completed_on).slice(5, 7));
    if (month >= 1 && month <= 12) monthlyCounts[month - 1] += 1;
  });

  const yearOnlyCount = yearHistoricalReads.filter(record => record.date_precision === "year").length;
  const monthKnownCount = monthlyCounts.reduce((total, count) => total + count, 0);
  const peakCount = Math.max(0, ...monthlyCounts);
  const peakMonthIndex = monthlyCounts.findIndex(count => count === peakCount && count > 0);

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
    visibleGenres.push([
      "Other",
      remainingGenres.reduce((total, entry) => total + entry[1], 0)
    ]);
  }

  const distinctBookCount = new Set(yearReads.map(read => read.book_id).filter(Boolean)).size;
  const rereadCount = Math.max(0, yearReads.length - distinctBookCount);
  const maxGenreCount = Math.max(1, ...visibleGenres.map(([, count]) => count));

  const monthlyMarkup = monthlyCounts.map((count, index) => {
    const height = peakCount ? Math.max(count ? 8 : 0, count / peakCount * 100) : 0;
    return `
      <div class="dashboard-month" title="${MONTHS[index]}: ${count} completed ${count === 1 ? "read" : "reads"}">
        <div class="dashboard-month__track">
          <span class="dashboard-month__bar" style="height:${height}%"></span>
        </div>
        <span class="dashboard-month__label">${MONTHS[index]}</span>
        <strong class="dashboard-month__count">${count || ""}</strong>
      </div>
    `;
  }).join("");

  const genreMarkup = visibleGenres.length
    ? visibleGenres.map(([genre, count]) => `
        <div class="dashboard-genre">
          <div class="dashboard-genre__meta">
            <span title="${escapeHtml(genre)}">${escapeHtml(genre)}</span>
            <strong>${count}</strong>
          </div>
          <div class="dashboard-genre__track">
            <span style="width:${count / maxGenreCount * 100}%"></span>
          </div>
        </div>
      `).join("")
    : '<p class="dashboard-analytics__empty">No completed reads to classify for this year yet.</p>';

  return `
    <section class="dashboard-analytics" aria-labelledby="dashboardAnalyticsTitle">
      <div class="dashboard-analytics__heading">
        <div>
          <p class="eyebrow">PATTERNS & PREFERENCES</p>
          <h2 id="dashboardAnalyticsTitle">Your reading insights</h2>
          <p>Explore when you read and which genres made it onto your finished shelf.</p>
        </div>
        <label class="dashboard-year-picker">
          <span>YEAR</span>
          <select id="dashboardYearFilter" aria-label="Choose year for reading insights">
            ${availableYears.map(optionYear => `
              <option value="${optionYear}" ${optionYear === year ? "selected" : ""}>${optionYear}</option>
            `).join("")}
          </select>
        </label>
      </div>

      <div class="dashboard-analytics__summary">
        <article class="dashboard-analytics-stat">
          <span>Total reads</span>
          <strong>${yearReads.length.toLocaleString()}</strong>
          <small>Tracked and historical completions</small>
        </article>
        <article class="dashboard-analytics-stat">
          <span>Distinct books</span>
          <strong>${distinctBookCount.toLocaleString()}</strong>
          <small>Unique titles completed</small>
        </article>
        <article class="dashboard-analytics-stat">
          <span>Rereads</span>
          <strong>${rereadCount.toLocaleString()}</strong>
          <small>Additional reads beyond the first</small>
        </article>
        <article class="dashboard-analytics-stat">
          <span>Most active month</span>
          <strong>${peakMonthIndex >= 0 ? MONTHS[peakMonthIndex] : "—"}</strong>
          <small>${peakMonthIndex >= 0 ? `${peakCount} completed ${peakCount === 1 ? "read" : "reads"} with a known month` : "No month-level dates available"}</small>
        </article>
      </div>

      <div class="dashboard-chart-grid">
        <article class="dashboard-chart-card">
          <header class="dashboard-chart-card__heading">
            <div><h3>Monthly completions</h3><p>Completed reads with a known month in ${year}</p></div>
            <span class="dashboard-chart-card__total">${monthKnownCount}</span>
          </header>
          ${monthKnownCount
            ? `<div class="dashboard-monthly-chart" role="img" aria-label="Monthly completed reads for ${year}: ${monthlyCounts.map((count, index) => `${MONTHS[index]} ${count}`).join(", ")}">${monthlyMarkup}</div>`
            : '<p class="dashboard-analytics__empty">No completed reads have a known month for this year.</p>'}
          ${yearOnlyCount ? `<p class="dashboard-analytics__empty">${yearOnlyCount} historical ${yearOnlyCount === 1 ? "read has" : "reads have"} a year-only date. ${yearOnlyCount === 1 ? "It is" : "They are"} included in the annual total, but not assigned to a month.</p>` : ""}
        </article>

        <article class="dashboard-chart-card">
          <header class="dashboard-chart-card__heading">
            <div><h3>Genre mix</h3><p>Completed reads by primary genre</p></div>
            <span class="dashboard-chart-card__total">${rankedGenres.length}</span>
          </header>
          <div class="dashboard-genre-list">${genreMarkup}</div>
        </article>
      </div>

      <p class="dashboard-analytics__footnote">Annual totals and genre mix include tracked sessions and historical reads. A reread counts as another read. Year-only historical dates are included in annual totals but excluded from the monthly chart because their month is unknown. Genre is taken from each book's primary genre.</p>
    </section>
  `;
}
