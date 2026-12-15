console.info("[Grand Library] dashboard.js loaded");

import { escapeHtml } from "./utils.js";
import { getEffectiveReadingStatus, formatReadingDate } from "./reading.js";

export function createDashboardRenderer({ $, getBooks, getSessions, onOpenBook }) {
  const currentYear = new Date().getFullYear();

  function render() {
    const books = getBooks();
    const sessions = getSessions();
    const booksById = new Map(books.map(book => [book.id, book]));

    const currentlyReading = books.filter(book =>
      ["Currently Reading", "On Hold"].includes(book.readingStatus)
    ).sort((a, b) => {
      const aDate = Date.parse(a.progress_updated_at || a.reading_started_at || "") || 0;
      const bDate = Date.parse(b.progress_updated_at || b.reading_started_at || "") || 0;
      return bDate - aDate;
    });

    const completedSessions = sessions.filter(session => session.outcome === "completed");
    const completedThisYear = completedSessions.filter(session =>
      session.completed_at && new Date(session.completed_at).getFullYear() === currentYear
    );
    const abandonedSessions = sessions.filter(session => session.outcome === "abandoned");

    const readingMarkup = currentlyReading.length
      ? currentlyReading.map(book => {
          const total = Number.parseInt(book.pages, 10);
          const read = Number.parseInt(book.pages_read, 10) || 0;
          const percent = total > 0 ? Math.min(100, Math.round(read / total * 100)) : null;
          const status = book.readingStatus === "On Hold" ? "On hold" : getEffectiveReadingStatus(book);
          return `
            <article class="dashboard-book" data-dashboard-book="${escapeHtml(book.id)}" tabindex="0" role="button" aria-label="Open ${escapeHtml(book.title)}">
              <div class="dashboard-book__identity">
                <strong class="dashboard-book__title">${escapeHtml(book.title)}</strong>
                <span class="dashboard-book__author">${escapeHtml(book.author || "Unknown author")}</span>
              </div>
              <span class="dashboard-book__status">${escapeHtml(status)}</span>
              ${percent === null ? "" : `<div class="dashboard-progress" aria-label="${percent}% complete"><span style="width:${percent}%"></span></div>`}
              <div class="dashboard-book__meta">
                <span>${percent === null ? "Page count not set" : `${read.toLocaleString()} / ${total.toLocaleString()} pages · ${percent}%`}</span>
                <span>${book.reading_started_at ? `Started ${formatReadingDate(book.reading_started_at)}` : ""}</span>
              </div>
            </article>
          `;
        }).join("")
      : '<p class="dashboard-empty">Nothing in progress right now. Choose a book from your Library when you are ready for your next read.</p>';

    const recentSessions = [...sessions].sort((a, b) => {
      const aDate = Date.parse(a.completed_at || a.started_at || "") || 0;
      const bDate = Date.parse(b.completed_at || b.started_at || "") || 0;
      return bDate - aDate;
    }).slice(0, 7);

    const historyMarkup = recentSessions.length
      ? recentSessions.map(session => {
          const book = booksById.get(session.book_id);
          if (!book) return "";
          const active = !session.completed_at;
          const outcome = active ? (book.readingStatus === "On Hold" ? "On hold" : getEffectiveReadingStatus(book) === "Dormant" ? "Dormant" : "In progress")
            : session.outcome === "completed" ? "Completed"
            : session.outcome === "abandoned" ? "Abandoned"
            : "Outcome unknown";
          const outcomeClass = session.outcome === "abandoned" ? "is-abandoned"
            : session.outcome === "unknown" ? "is-unknown" : "";
          const date = session.completed_at || session.started_at;
          return `
            <article class="dashboard-history-item">
              <strong class="dashboard-history-item__title">${escapeHtml(book.title)}</strong>
              <span class="dashboard-history-item__date">${escapeHtml(formatReadingDate(date))}</span>
              <span class="dashboard-history-item__detail">Started ${escapeHtml(formatReadingDate(session.started_at))}</span>
              <span class="dashboard-history-item__outcome ${outcomeClass}">${outcome}</span>
            </article>
          `;
        }).join("")
      : '<p class="dashboard-empty">Reading history will appear here as you start and finish books.</p>';

    $("dashboardContent").innerHTML = `
      <section class="dashboard-intro">
        <div>
          <p class="eyebrow">THE READING ROOM</p>
          <h1>Your reading journey</h1>
          <p class="intro">A living overview of the stories in progress, the reads you've completed, and the history you're building.</p>
        </div>
        <div class="dashboard-intro__year" aria-label="Current year">
          <span>YEAR IN REVIEW</span>
          <strong>${currentYear}</strong>
        </div>
      </section>

      <div class="dashboard-lower-grid">
        <section class="dashboard-card">
          <div class="dashboard-card__heading"><h2>Currently reading</h2><span>${currentlyReading.length} ${currentlyReading.length === 1 ? "book" : "books"}</span></div>
          <div class="dashboard-reading-list">${readingMarkup}</div>
        </section>
        <section class="dashboard-card">
          <div class="dashboard-card__heading"><h2>Recent reading history</h2><span>${sessions.length} recorded sessions</span></div>
          <div class="dashboard-history-list">${historyMarkup}</div>
        </section>
      </div>

      <section class="dashboard-insights" aria-labelledby="dashboardInsightsTitle">
        <div class="dashboard-insights__heading">
          <div><p class="eyebrow">THE BIGGER PICTURE</p><h2 id="dashboardInsightsTitle">Reading at a glance</h2></div>
          <span>Based on recorded reading sessions</span>
        </div>
        <div class="dashboard-insights__grid">
          <article class="dashboard-metric">
            <span>Completed this year</span>
            <strong>${completedThisYear.length.toLocaleString()}</strong>
            <small>Finished reads in ${currentYear}</small>
          </article>
          <article class="dashboard-metric">
            <span>Completed overall</span>
            <strong>${completedSessions.length.toLocaleString()}</strong>
            <small>Completed reading sessions, including rereads</small>
          </article>
          <article class="dashboard-metric">
            <span>In progress</span>
            <strong>${currentlyReading.length.toLocaleString()}</strong>
            <small>Currently reading or on hold</small>
          </article>
          <article class="dashboard-metric">
            <span>Abandoned sessions</span>
            <strong>${abandonedSessions.length.toLocaleString()}</strong>
            <small>Recorded as abandoned</small>
          </article>
        </div>
      </section>
    `;

    $("dashboardContent").querySelectorAll("[data-dashboard-book]").forEach(item => {
      const open = () => {
        const book = booksById.get(item.dataset.dashboardBook);
        if (book) onOpenBook(book);
      };
      item.addEventListener("click", open);
      item.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open();
        }
      });
    });
  }

  return { render };
}
