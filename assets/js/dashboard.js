console.info("[Grand Library] dashboard.js loaded");

import { escapeHtml } from "./utils.js";
import { getEffectiveReadingStatus, formatReadingDate } from "./reading.js";
import { isWishlistBook } from "./library.js";

export function createDashboardRenderer({ $, getBooks, getSessions, getQuickFilter, onOpenBook }) {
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

    const completedBooks = books.filter(book => getEffectiveReadingStatus(book) === "Completed").length;
    const currentlyReadingCount = books.filter(book => getEffectiveReadingStatus(book) === "Currently Reading").length;
    const completedSessions = sessions.filter(session => session.outcome === "completed");
    const completedThisYear = completedSessions.filter(session =>
      session.completed_at && new Date(session.completed_at).getFullYear() === currentYear
    );
    const abandonedSessions = sessions.filter(session => session.outcome === "abandoned");
    const wishlistCount = books.filter(isWishlistBook).length;
    const quickFilter = getQuickFilter();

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
      <section class="welcome"><div><p class="eyebrow">A PRIVATE COLLECTION</p><h1><b>Valia's</b> library, <em>beautifully</em> catalogued.</h1><p class="intro">A home for stories, worlds and the books still waiting to be discovered.</p></div><div class="welcome-emblem" aria-hidden="true">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="#D69A83" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <circle class="seal-orbit" cx="50" cy="50" r="46" fill="none" stroke="#D69A83" stroke-width="2" stroke-dasharray="2 12" opacity=".6"></circle>
          <circle cx="50" cy="50" r="39" fill="#B7A1E8"></circle>
          <circle cx="50" cy="50" r="33"></circle>
          <path d="M50 18L57 40L80 50L57 57L50 82L43 57L20 50L43 40Z"></path>
          <path d="M50 29L55 45L71 50L55 55L50 71L45 55L29 50L45 45Z"></path>
          <circle cx="50" cy="50" r="5" fill="#B7A1E8"></circle>
          <path d="M50 4V11M50 89V96M4 50H11M89 50H96"></path>
          <path d="M17 17L22 22M78 78L83 83M83 17L78 22M22 78L17 83"></path>
          <circle cx="50" cy="4" r="2"></circle>
          <circle cx="96" cy="50" r="2"></circle>
          <circle cx="50" cy="96" r="2"></circle>
          <circle cx="4" cy="50" r="2"></circle>
        </svg>
      </div></section>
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
      <section class="stats" aria-label="Library overview">
        <article class="stat-card"><span>Total books</span><strong id="statTotal">${books.length}</strong></article>
        <article class="stat-card stat-card--interactive ${quickFilter === "completed" ? "is-active" : ""}" data-filter-card="completed">
          <button class="stat-card__trigger" type="button" data-quick-filter="completed" aria-pressed="${quickFilter === "completed"}"><span>Completed</span><strong id="statCompleted">${completedBooks}</strong></button>
          <button class="stat-card__clear" type="button" data-clear-quick-filter="completed" aria-label="Clear Completed filter" ${quickFilter !== "completed" ? "hidden" : ""}>× Clear</button>
        </article>
        <article class="stat-card stat-card--interactive ${quickFilter === "reading" ? "is-active" : ""}" data-filter-card="reading">
          <button class="stat-card__trigger" type="button" data-quick-filter="reading" aria-pressed="${quickFilter === "reading"}"><span>Currently reading</span><strong id="statReading">${currentlyReadingCount}</strong></button>
          <button class="stat-card__clear" type="button" data-clear-quick-filter="reading" aria-label="Clear Currently reading filter" ${quickFilter !== "reading" ? "hidden" : ""}>× Clear</button>
        </article>
        <article class="stat-card stat-card--interactive ${quickFilter === "wishlist" ? "is-active" : ""}" data-filter-card="wishlist">
          <button class="stat-card__trigger" type="button" data-quick-filter="wishlist" aria-pressed="${quickFilter === "wishlist"}"><span>Wishlist</span><strong id="statWishlist">${wishlistCount}</strong></button>
          <button class="stat-card__clear" type="button" data-clear-quick-filter="wishlist" aria-label="Clear Wishlist filter" ${quickFilter !== "wishlist" ? "hidden" : ""}>× Clear</button>
        </article>
      </section>
      <section class="dashboard-year-summary">
        <div><span>${currentYear} reading so far</span><div><strong>${completedThisYear.length}</strong> completed reads</div></div>
        <div><span>Abandoned sessions</span><div><strong>${abandonedSessions.length}</strong> recorded</div></div>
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
