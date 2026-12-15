console.info("[Grand Library] dashboardInsights.js loaded");

import { escapeHtml } from "./utils.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function renderDashboardInsights(books, sessions, selectedYear) {
  const currentYear = new Date().getFullYear();
  const completed = sessions.filter(session =>
    session.outcome === "completed" &&
    session.completed_at &&
    Number.isFinite(Date.parse(session.completed_at))
  );

  const availableYears = [...new Set([
    currentYear,
    ...completed.map(session => new Date(session.completed_at).getFullYear())
  ])].sort((a, b) => b - a);

  const year = availableYears.includes(Number(selectedYear))
    ? Number(selectedYear)
    : currentYear;

  const yearSessions = completed.filter(session =>
    new Date(session.completed_at).getFullYear() === year
  );

  const monthlyCounts = Array(12).fill(0);
  yearSessions.forEach(session => {
    monthlyCounts[new Date(session.completed_at).getMonth()] += 1;
  });

  const peakCount = Math.max(0, ...monthlyCounts);
  const peakMonthIndex = monthlyCounts.findIndex(count => count === peakCount && count > 0);

  const booksById = new Map(books.map(book => [book.id, book]));
  const genreCounts = new Map();

  yearSessions.forEach(session => {
    const book = booksById.get(session.book_id);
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

  const topGenre = rankedGenres[0]?.[0] || "—";
  const maxGenreCount = Math.max(1, ...visibleGenres.map(([, count]) => count));

  const monthlyMarkup = monthlyCounts.map((count, index) => {
    const height = peakCount ? Math.max(count ? 8 : 0, count / peakCount * 100) : 0;
    return `
      <div class="dashboard-month" title="${MONTHS[index]}: ${count} completed ${count === 1 ? "session" : "sessions"}">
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
    : '<p class="dashboard-analytics__empty">No completed sessions to classify for this year yet.</p>';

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
          <span>Completed sessions</span>
          <strong>${yearSessions.length.toLocaleString()}</strong>
          <small>Including rereads</small>
        </article>
        <article class="dashboard-analytics-stat">
          <span>Most active month</span>
          <strong>${peakMonthIndex >= 0 ? MONTHS[peakMonthIndex] : "—"}</strong>
          <small>${peakMonthIndex >= 0 ? `${peakCount} completed ${peakCount === 1 ? "session" : "sessions"}` : "No completions yet"}</small>
        </article>
        <article class="dashboard-analytics-stat">
          <span>Top genre</span>
          <strong title="${escapeHtml(topGenre)}">${escapeHtml(topGenre)}</strong>
          <small>${rankedGenres[0] ? `${rankedGenres[0][1]} completed ${rankedGenres[0][1] === 1 ? "session" : "sessions"}` : "No genre data yet"}</small>
        </article>
      </div>

      <div class="dashboard-chart-grid">
        <article class="dashboard-chart-card">
          <header class="dashboard-chart-card__heading">
            <div><h3>Monthly completions</h3><p>Finished reading sessions in ${year}</p></div>
            <span class="dashboard-chart-card__total">${yearSessions.length}</span>
          </header>
          ${yearSessions.length
            ? `<div class="dashboard-monthly-chart" role="img" aria-label="Monthly completed reading sessions for ${year}: ${monthlyCounts.map((count, index) => `${MONTHS[index]} ${count}`).join(", ")}">${monthlyMarkup}</div>`
            : '<p class="dashboard-analytics__empty">No completed reading sessions recorded for this year yet.</p>'}
        </article>

        <article class="dashboard-chart-card">
          <header class="dashboard-chart-card__heading">
            <div><h3>Genre mix</h3><p>Completed sessions by primary genre</p></div>
            <span class="dashboard-chart-card__total">${rankedGenres.length}</span>
          </header>
          <div class="dashboard-genre-list">${genreMarkup}</div>
        </article>
      </div>

      <p class="dashboard-analytics__footnote">Insights use completed reading sessions, not unique book titles. A reread counts as another session. Genre is taken from each book's primary genre.</p>
    </section>
  `;
}
