console.info("[Grand Library] dashboard.js loaded");

import { escapeHtml } from "./utils.js";
import { getEffectiveReadingStatus, formatReadingDate, createCompletedReadIndex } from "./reading.js";
import { renderDashboardInsights } from "./dashboardInsights.js";
import { createReadingActivityChart, destroyReadingChart, getReadingActivitySummary } from "./readingCharts.js";
import { groupBooksIntoSeries } from "./seriesTracker.js";
import { getForgottenTreasures } from "./forgottenTreasures.js";
import { getNextReadRecommendations } from "./nextRead.js";
import { getReadingPatternStats, renderWeeklyRhythm } from "./readingPatterns.js";

function historicalRecordYear(record) {
  const year = Number(String(record.completed_on || "").slice(0, 4));
  return Number.isInteger(year) ? year : null;
}

function formatHistoricalReadDate(record) {
  const [year, month = 1, day = 1] = String(record.completed_on || "").split("-").map(Number);
  if (!year) return "Date unavailable";
  if (record.date_precision === "year") return String(year);
  const date = new Date(Date.UTC(year, month - 1, day));
  const options = record.date_precision === "month"
    ? { month: "long", year: "numeric", timeZone: "UTC" }
    : { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" };
  return new Intl.DateTimeFormat(undefined, options).format(date);
}

function localDayKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dayOrdinal(key) {
  const [year, month, day] = key.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
}

function calculateStreak(dayKeys, todayKey) {
  const ordered = [...dayKeys].sort();
  if (!ordered.length) return { current: 0, best: 0 };

  let best = 1;
  let run = 1;
  for (let index = 1; index < ordered.length; index += 1) {
    run = dayOrdinal(ordered[index]) - dayOrdinal(ordered[index - 1]) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }

  const active = new Set(ordered);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  let cursor = active.has(todayKey) ? new Date() : yesterday;
  let current = 0;
  while (active.has(localDayKey(cursor))) {
    current += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return { current, best };
}

function renderReadingStreaks(progressLogs, patternStats) {
  const patternMarkup = renderWeeklyRhythm(patternStats);
  if (progressLogs === null) {
    return `
      <section class="reading-streaks" aria-labelledby="readingStreaksTitle">
        <header class="reading-streaks__heading">
          <div>
            <p class="eyebrow">THE RHYTHM OF THE PAGES</p>
            <h2 id="readingStreaksTitle">Reading habits</h2>
            <p>Consistency and reading pace, brought together in one view.</p>
          </div>
        </header>
        <p class="reading-streaks__empty">Reading habits are unavailable until progress tracking is enabled.</p>
      </section>
    `;
  }

  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const todayKey = localDayKey(today);
  const readingDays = new Set();

  progressLogs.forEach(log => {
    if (!log.created_at || !Number.isFinite(Date.parse(log.created_at))) return;
    readingDays.add(localDayKey(new Date(log.created_at)));
  });

  const streak = calculateStreak(readingDays, todayKey);
  const activeDays30 = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(today);
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - (29 - index));
    return { date, key: localDayKey(date) };
  });
  const activeCount30 = activeDays30.filter(day => readingDays.has(day.key)).length;

  const pageTotalsByDay = new Map();
  let firstTrackedDate = null;
  (progressLogs || []).forEach(log => {
    const pages = Number(log.pages_delta);
    const timestamp = Date.parse(log.created_at);
    if (!Number.isFinite(pages) || pages <= 0 || !Number.isFinite(timestamp)) return;
    const date = new Date(timestamp);
    date.setHours(12, 0, 0, 0);
    if (date > today) return;
    const key = localDayKey(date);
    pageTotalsByDay.set(key, (pageTotalsByDay.get(key) || 0) + pages);
    if (!firstTrackedDate || date < firstTrackedDate) firstTrackedDate = date;
  });

  const heatmapStart = new Date(today);
  heatmapStart.setDate(heatmapStart.getDate() - 364);
  if (firstTrackedDate && firstTrackedDate > heatmapStart) {
    heatmapStart.setTime(firstTrackedDate.getTime());
  }
  heatmapStart.setHours(12, 0, 0, 0);
  heatmapStart.setDate(heatmapStart.getDate() - ((heatmapStart.getDay() + 6) % 7));

  const heatmapWeeks = [];
  const heatmapCursor = new Date(heatmapStart);
  while (heatmapCursor <= today) {
    const week = [];
    for (let weekday = 0; weekday < 7; weekday += 1) {
      const date = new Date(heatmapCursor);
      const key = localDayKey(date);
      const pages = pageTotalsByDay.get(key) || 0;
      const beforeTracking = !firstTrackedDate || date < firstTrackedDate;
      const level = pages >= 100 ? 4 : pages >= 50 ? 3 : pages >= 25 ? 2 : pages > 0 ? 1 : 0;
      const label = date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
      week.push({
        beforeTracking,
        level,
        month: date.getDate() === 1 ? date.toLocaleDateString(undefined, { month: "short" }) : "",
        markup: beforeTracking
          ? '<span class="reading-heatmap__cell is-before-tracking" aria-hidden="true"></span>'
          : `<span class="reading-heatmap__cell level-${level}" title="${label}: ${pages.toLocaleString()} pages recorded" aria-label="${label}: ${pages.toLocaleString()} pages recorded"></span>`
      });
      heatmapCursor.setDate(heatmapCursor.getDate() + 1);
    }
    heatmapWeeks.push(week);
  }

  const heatmapMonthLabels = heatmapWeeks.map(week => {
    const month = week.find(day => day.month)?.month || "";
    return `<span class="reading-heatmap__month">${month}</span>`;
  }).join("");
  const heatmapCells = heatmapWeeks.map(week =>
    `<div class="reading-heatmap__week">${week.map(day => day.markup).join("")}</div>`
  ).join("");
  const heatmapMarkup = firstTrackedDate
    ? `
      <div class="reading-heatmap__scroll">
        <div class="reading-heatmap" style="--heatmap-weeks:${heatmapWeeks.length}">
          <div class="reading-heatmap__months" aria-hidden="true">${heatmapMonthLabels}</div>
          <div class="reading-heatmap__body">
            <div class="reading-heatmap__weekdays" aria-hidden="true"><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span>Sun</span></div>
            <div class="reading-heatmap__grid" role="img" aria-label="Reading activity heatmap for the last year, showing pages recorded each day">${heatmapCells}</div>
          </div>
        </div>
      </div>
      <div class="reading-heatmap__legend"><span>Less</span><i class="level-0"></i><i class="level-1"></i><i class="level-2"></i><i class="level-3"></i><i class="level-4"></i><span>More</span></div>
    `
    : '<p class="reading-streaks__empty">Your reading heatmap will appear here once you record your first progress update.</p>';

  const averagePages = patternStats?.hasActivity ? patternStats.averagePages.toLocaleString() : "—";

  return `
    <section class="reading-streaks" aria-labelledby="readingStreaksTitle">
      <header class="reading-streaks__heading">
        <div>
          <p class="eyebrow">THE RHYTHM OF THE PAGES</p>
          <h2 id="readingStreaksTitle">Reading habits</h2>
          <p>Consistency and reading pace, brought together in one view. All figures are based on recorded progress updates.</p>
        </div>
      </header>
      <div class="reading-streaks__metrics">
        <article><span>Current streak</span><strong>${streak.current}</strong><small>consecutive days</small></article>
        <article><span>Longest streak</span><strong>${streak.best}</strong><small>consecutive days</small></article>
        <article><span>Active days</span><strong>${activeCount30}</strong><small>of the last 30 days</small></article>
        <article><span>Average pages</span><strong>${averagePages}</strong><small>per active update day · all time</small></article>
      </div>
      <div class="reading-streaks__detail">
        <div class="reading-streaks__calendar-wrap">
          <h3>Reading activity · last 12 months</h3>
          ${heatmapMarkup}
        </div>
        <div class="reading-streaks__weekly">
          <h3>Weekly rhythm</h3>
          ${patternMarkup}
        </div>
      </div>
      <p class="reading-streaks__footnote">A day counts when page progress is recorded. The timestamp shows when an update was saved, not necessarily when the pages were read. Tracking begins with the progress-history feature; earlier activity is not reconstructed. Days use your device's local time.</p>
    </section>
  `;
}
function renderAnnualReadingGoals(goals, books, sessions, historicalRecords, progressLogs, year) {
  const yearSessions = sessions.filter(session =>
    session.outcome === "completed" &&
    session.completed_at &&
    new Date(session.completed_at).getFullYear() === year
  );
  const completedBookIds = new Set([
    ...yearSessions.map(session => session.book_id),
    ...historicalRecords.filter(record => historicalRecordYear(record) === year).map(record => record.book_id)
  ]);
  const pagesRead = progressLogs === null ? null : progressLogs.reduce((total, log) => {
    const date = new Date(log.created_at);
    const delta = Number(log.pages_delta);
    return Number.isFinite(date.getTime()) && date.getFullYear() === year && delta > 0
      ? total + delta
      : total;
  }, 0);
  const booksById = new Map(books.map(book => [book.id, book]));

  const cards = goals.map(goal => {
    let title = "";
    let subtitle = "";
    let progress = 0;
    let target = Number(goal.target_value) || 1;
    let unit = "";
    let unavailable = false;

    if (goal.goal_type === "books") {
      title = "Books completed";
      subtitle = "Distinct books finished this year";
      progress = completedBookIds.size;
      unit = "books";
    } else if (goal.goal_type === "pages") {
      title = "Pages read";
      subtitle = "Pages recorded across the Library this year";
      progress = pagesRead;
      unit = "pages";
      unavailable = progress === null;
    } else if (goal.goal_type === "book" || goal.goal_type === "book_pages") {
      const book = booksById.get(goal.book_id);
      title = book?.title || "Book no longer in the Library";
      subtitle = goal.goal_type === "book"
        ? "Finish this book during the year"
        : "Pages read from this book this year";
      if (goal.goal_type === "book") {
        target = 1;
        progress = completedBookIds.has(goal.book_id) ? 1 : 0;
        unit = "finished";
      } else {
        progress = progressLogs === null ? null : progressLogs.reduce((total, log) => {
          const date = new Date(log.created_at);
          const delta = Number(log.pages_delta);
          return log.book_id === goal.book_id && Number.isFinite(date.getTime()) &&
            date.getFullYear() === year && delta > 0 ? total + delta : total;
        }, 0);
        unit = "pages";
        unavailable = progress === null;
      }
    }

    const percent = unavailable ? 0 : Math.min(100, Math.round(progress / target * 100));
    const progressLabel = unavailable
      ? "—"
      : goal.goal_type === "book"
        ? (progress ? "Completed" : "Not yet completed")
        : `${progress.toLocaleString()} / ${target.toLocaleString()} ${unit}`;

    return `
      <article class="annual-goal-item">
        <div class="annual-goal-item__top">
          <div class="annual-goal-item__identity">
            <span class="annual-goal-item__kind">${escapeHtml(title)}</span>
            <strong>${escapeHtml(subtitle)}</strong>
          </div>
          <div class="annual-goal-item__actions">
            <button type="button" class="annual-goal-item__edit" data-edit-annual-goal-id="${escapeHtml(goal.id)}" aria-label="Edit goal">Edit</button>
            <button type="button" class="annual-goal-item__remove" data-remove-annual-goal-id="${escapeHtml(goal.id)}" aria-label="Remove goal">×</button>
          </div>
        </div>
        <div class="annual-goal-item__progress-copy">
          <strong>${progressLabel}</strong>
          <span>${unavailable ? "Tracking unavailable" : `${percent}%`}</span>
        </div>
        <div class="annual-reading-goal__track" role="progressbar" aria-label="${escapeHtml(title)} progress" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${unavailable ? 0 : Math.min(progress, target)}">
          <span style="width:${percent}%"></span>
        </div>
      </article>
    `;
  }).join("");

  return {
    markup: `
      <section class="annual-reading-goal" aria-labelledby="annualReadingGoalTitle">
        <header class="annual-reading-goal__heading">
          <div class="annual-reading-goal__copy">
            <p class="eyebrow">THE YEAR'S AMBITION · ${year}</p>
            <h2 id="annualReadingGoalTitle">Annual reading goals</h2>
            <p>Set a few intentions for the year, from books to finish to pages still waiting to be turned.</p>
          </div>
          <button class="button button-primary" type="button" data-add-annual-goal>Add a goal</button>
        </header>
        <div class="annual-goal-list">
          ${cards || '<p class="annual-goal-list__empty">No goals set for this year yet. Choose a reading ambition to get started.</p>'}
        </div>
      </section>
    `
  };
}
export function createDashboardRenderer({ $, getBooks, getSessions, getProgressLogs, getHistoricalReadingRecords, getDashboardPreferences, saveDashboardPreferences, getAnnualReadingGoals, createAnnualReadingGoal, updateAnnualReadingGoal, deleteAnnualReadingGoal, confirmAction, onOpenBook, toast }) {
  const currentYear = new Date().getFullYear();
  const dashboardModules = [
    { id: "readingAtGlance", label: "Reading at a glance", group: "Overview" },
    { id: "annualGoals", label: "Annual reading goals", group: "Overview" },
    { id: "currentlyReading", label: "Currently reading", group: "Reading" },
    { id: "recentHistory", label: "Recent reading history", group: "Reading" },
    { id: "readingActivity", label: "Reading activity", group: "Reading" },
    { id: "nextRead", label: "The next read", group: "Discover" },
    { id: "seriesTracker", label: "Series tracker", group: "Discover" },
    { id: "forgottenTreasures", label: "Forgotten treasures", group: "Discover" },
    { id: "readingHabits", label: "Reading habits", group: "Insights" },
    { id: "annualInsights", label: "Yearly recap", group: "Insights" }
  ];
  let selectedInsightYear = String(currentYear);
  let selectedActivityRange = "12m";
  let selectedDashboardTab = "overview";
  let activityChart = null;

  function render() {
    const books = getBooks();
    const dashboardPreferences = getDashboardPreferences?.() || {};
    const moduleVisible = id => dashboardPreferences[id] !== false;
    const sessions = getSessions();
    const progressLogs = getProgressLogs();
    const historicalRecords = getHistoricalReadingRecords?.() || [];
    const completedBookIds = createCompletedReadIndex(books, historicalRecords, sessions);
    const activitySummary = getReadingActivitySummary(progressLogs || [], selectedActivityRange);
    const readingPatternStats = getReadingPatternStats(progressLogs);
    const streaksMarkup = renderReadingStreaks(progressLogs, readingPatternStats);
    const annualGoals = getAnnualReadingGoals?.() || [];
    const annualGoalView = renderAnnualReadingGoals(annualGoals, books, sessions, historicalRecords, progressLogs, currentYear);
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
    const historicalThisYear = historicalRecords.filter(record => historicalRecordYear(record) === currentYear);
    const completedThisYearReads = [
      ...completedThisYear.map(session => ({ ...session, recordType: "session" })),
      ...historicalThisYear.map(record => ({ ...record, recordType: "historical" }))
    ];
    const completedOverallReads = [
      ...completedSessions.map(session => ({ ...session, recordType: "session" })),
      ...historicalRecords.map(record => ({ ...record, recordType: "historical" }))
    ];
    const abandonedSessions = sessions.filter(session => session.outcome === "abandoned");
    const insightsMarkup = renderDashboardInsights(books, sessions, historicalRecords, progressLogs, selectedInsightYear);
    const activityMarkup = `
      <section class="reading-activity-card" aria-labelledby="readingActivityTitle">
        <header class="reading-activity-card__heading">
          <div>
            <p class="eyebrow">THE PAGES TURNED</p>
            <h2 id="readingActivityTitle">Reading activity</h2>
            <p>Pages recorded as read across the shared Library.</p>
          </div>
          <label class="reading-activity-range">
            <span>PERIOD</span>
            <select id="readingActivityRange" aria-label="Choose reading activity period">
              <option value="30d" ${selectedActivityRange === "30d" ? "selected" : ""}>Last 30 days</option>
              <option value="12m" ${selectedActivityRange === "12m" ? "selected" : ""}>Last 12 months</option>
              <option value="all" ${selectedActivityRange === "all" ? "selected" : ""}>All time</option>
            </select>
          </label>
        </header>
        <div class="reading-activity-card__summary">
          <strong>${progressLogs === null ? "—" : activitySummary.total.toLocaleString()}</strong>
          <span>pages read in this period</span>
        </div>
        ${progressLogs === null
          ? '<p class="reading-activity-card__empty">Reading activity is unavailable. Apply the Supabase progress-tracking migration to enable it.</p>'
          : activitySummary.hasActivity
            ? '<div class="reading-activity-card__chart"><canvas id="readingActivityChart" role="img" aria-label="Pages read over the selected period"></canvas></div>'
            : `<p class="reading-activity-card__empty">${progressLogs.length ? "No pages were recorded in this period." : "Your reading activity will appear here as you update page progress."}</p>`}
        <p class="reading-activity-card__footnote">Tracking starts with future progress updates. Initial page positions and earlier reading activity are not reconstructed.</p>
      </section>
    `;

    const forgottenTreasures = getForgottenTreasures(books, getEffectiveReadingStatus, completedBookIds);
    const forgottenTreasuresMarkup = `
      <section class="forgotten-treasures" aria-labelledby="forgottenTreasuresTitle">
        <header class="forgotten-treasures__heading">
          <div>
            <p class="eyebrow">THE SHELF OF POSSIBILITIES</p>
            <h2 id="forgottenTreasuresTitle">Forgotten treasures</h2>
            <p>Good stories have a way of waiting patiently. Here are some of the oldest unread books in your collection.</p>
          </div>
          <div class="forgotten-treasures__count">
            <strong>${forgottenTreasures.total.toLocaleString()}</strong>
            <span>waiting to be read</span>
          </div>
        </header>
        <div class="forgotten-treasures__grid">
          ${forgottenTreasures.books.length
            ? forgottenTreasures.books.map((book, index) => {
                const added = book.created_at ? formatReadingDate(book.created_at) : "Added date unavailable";
                const detail = [book.series, book.genre].filter(Boolean).join(" · ");
                return `
                  <button class="forgotten-treasures__book" type="button" data-treasure-book="${escapeHtml(book.id)}">
                    <span class="forgotten-treasures__book-top">
                      <span class="forgotten-treasures__number">0${index + 1}</span>
                      <span class="forgotten-treasures__added">In the library since ${escapeHtml(added)}</span>
                    </span>
                    <span class="forgotten-treasures__title">${escapeHtml(book.title)}</span>
                    <span class="forgotten-treasures__author">${escapeHtml(book.author || "Unknown author")}</span>
                    ${detail ? `<span class="forgotten-treasures__detail">${escapeHtml(detail)}</span>` : ""}
                    <span class="forgotten-treasures__action">Rediscover this book <span aria-hidden="true">↗</span></span>
                  </button>
                `;
              }).join("")
            : '<p class="forgotten-treasures__empty">No unread books are currently marked as Not Started. Update a book’s reading status to bring it onto this shelf.</p>'}
        </div>
      </section>
    `;


    const nextReadRecommendations = getNextReadRecommendations(books, getEffectiveReadingStatus, completedBookIds);
    const nextReadMarkup = `
      <section class="next-read" aria-labelledby="nextReadTitle">
        <header class="next-read__heading">
          <div>
            <p class="eyebrow">A LITTLE GUIDANCE FROM THE SHELVES</p>
            <h2 id="nextReadTitle">The next read</h2>
            <p>Thoughtful suggestions drawn from the books already in your collection.</p>
          </div>
          <span class="next-read__count">${nextReadRecommendations.length} ${nextReadRecommendations.length === 1 ? "suggestion" : "suggestions"}</span>
        </header>
        <div class="next-read__grid">
          ${nextReadRecommendations.length
            ? nextReadRecommendations.map((recommendation, index) => {
                const { book } = recommendation;
                const detail = [recommendation.context, book.author].filter(Boolean).join(" · ");
                return `
                  <button class="next-read__book next-read__book--${recommendation.kind}" type="button"
                    data-next-read-book="${escapeHtml(book.id)}">
                    <span class="next-read__topline">
                      <span class="next-read__number">0${index + 1}</span>
                      <span class="next-read__kind">${escapeHtml(recommendation.label)}</span>
                    </span>
                    <span class="next-read__title">${escapeHtml(book.title)}</span>
                    <span class="next-read__detail">${escapeHtml(detail)}</span>
                    <span class="next-read__reason">${escapeHtml(recommendation.reason)}</span>
                    <span class="next-read__action">Explore this book <span aria-hidden="true">↗</span></span>
                  </button>
                `;
              }).join("")
            : '<p class="next-read__empty">No recommendations just yet. As the reading shelf grows and books are completed, suggestions will appear here.</p>'}
        </div>
        <p class="next-read__footnote">Suggestions use reading status, reading history, series order and ownership already recorded in the Library. No books are added or changed automatically.</p>
      </section>
    `;

    const seriesData = groupBooksIntoSeries(books, getEffectiveReadingStatus, completedBookIds);
    const seriesMarkup = `
      <section class="dashboard-series" aria-labelledby="dashboardSeriesTitle">
        <header class="dashboard-series__heading">
          <div>
            <p class="eyebrow">THE COLLECTION</p>
            <h2 id="dashboardSeriesTitle">Series tracker</h2>
            <p>Follow the volumes you've catalogued and see how far through them you've read.</p>
          </div>
          <div class="dashboard-series__summary">
            <strong>${seriesData.groups.length.toLocaleString()}</strong>
            <span>series · ${seriesData.cataloguedVolumeCount.toLocaleString()} volumes</span>
          </div>
        </header>
        <div class="dashboard-series__list">
          ${seriesData.groups.length
            ? seriesData.groups.map(group => {
                const percent = Math.round(group.completedCount / group.books.length * 100);
                return `
                  <details class="dashboard-series__item">
                    <summary class="dashboard-series__summary-row">
                      <span class="dashboard-series__identity">
                        <strong>${escapeHtml(group.name)}</strong>
                        <small>${group.books.length} catalogued volumes</small>
                      </span>
                      <span class="dashboard-series__progress">
                        <span>${group.completedCount} of ${group.books.length} completed</span>
                        <span class="dashboard-series__track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-label="${percent}% of catalogued volumes completed">
                          <span style="width:${percent}%"></span>
                        </span>
                      </span>
                      <svg class="collapse-toggle-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                        <path class="collapse-toggle-icon__line" d="M4 10h12"/>
                        <path class="collapse-toggle-icon__vertical" d="M10 4v12"/>
                      </svg>
                    </summary>
                    <div class="dashboard-series__volumes">
                      ${group.books.map(book => {
                        const currentStatus = book.readingStatus === "On Hold" ? "On hold" : book.effectiveStatus || "Unknown";
                        const status = book.effectiveStatus === "Not Started" && book.hasBeenRead ? "Previously read" : currentStatus;
                        const statusClass = book.hasBeenRead && book.effectiveStatus === "Not Started" ? "is-completed"
                          : book.effectiveStatus === "Completed" ? "is-completed"
                          : ["Currently Reading", "Re-reading"].includes(book.effectiveStatus) ? "is-reading"
                          : book.readingStatus === "On Hold" ? "is-hold"
                          : book.effectiveStatus === "Dormant" ? "is-dormant"
                          : book.effectiveStatus === "DNF" ? "is-dnf"
                          : book.effectiveStatus === "Not Started" ? "is-unread" : "is-unknown";
                        const totalPages = Number.parseInt(book.pages, 10);
                        const pagesRead = Number.parseInt(book.pages_read, 10) || 0;
                        const progressPercent = totalPages > 0
                          ? Math.min(100, Math.round(pagesRead / totalPages * 100))
                          : null;
                        const showProgress = ["Currently Reading", "Re-reading"].includes(book.effectiveStatus) && progressPercent !== null;
                        const volume = book.bookNumber ? `No. ${escapeHtml(book.bookNumber)}` : "Unnumbered";
                        return `
                          <button class="dashboard-series__book ${statusClass}" type="button"
                            data-series-book="${escapeHtml(book.id)}"
                            aria-label="Open ${escapeHtml(book.title)}, ${volume}, ${escapeHtml(status)}${showProgress ? `, ${progressPercent}% complete` : ""}">
                            <span class="dashboard-series__volume-number">${volume}</span>
                            <span class="dashboard-series__book-info">
                              <strong>${escapeHtml(book.title)}</strong>
                              <span class="dashboard-series__book-meta">
                                <small>${escapeHtml(status)}</small>
                                ${showProgress ? `<small class="dashboard-series__percent">${progressPercent}%</small>` : ""}
                              </span>
                              ${showProgress ? `<span class="dashboard-series__book-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progressPercent}" aria-label="${progressPercent}% read"><span style="width:${progressPercent}%"></span></span>` : ""}
                            </span>
                          </button>
                        `;
                      }).join("")}
                    </div>
                  </details>
                `;
              }).join("")
            : '<p class="dashboard-series__empty">Series will appear here once at least two books from the same series are in the Library.</p>'}
        </div>
        ${seriesData.singleVolumeSeriesCount
          ? `<p class="dashboard-series__footnote">${seriesData.singleVolumeSeriesCount} other ${seriesData.singleVolumeSeriesCount === 1 ? "series has" : "series have"} one catalogued volume and will appear here when another is added.</p>`
          : ""}
      </section>
    `;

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

    const metricRows = {
      completedThisYear: {
        title: "Completed this year",
        description: `Tracked and historical reads completed in ${currentYear}. Each reread counts separately.`,
        sessions: completedThisYearReads
      },
      completedOverall: {
        title: "Completed overall",
        description: "All tracked and historical completed reads, including rereads.",
        sessions: completedOverallReads
      },
      inProgress: {
        title: "In progress",
        description: "Books currently marked as Currently Reading or On Hold.",
        books: currentlyReading
      },
      abandoned: {
        title: "Abandoned sessions",
        description: "Reading sessions explicitly recorded as abandoned.",
        sessions: abandonedSessions
      }
    };

    function renderMetricEntries(metric) {
      if (metric.books) {
        if (!metric.books.length) return '<p class="dashboard-dialog__empty">No books are currently in progress.</p>';
        return `<div class="dashboard-dialog__entries">${metric.books.map(book => {
          const total = Number.parseInt(book.pages, 10);
          const read = Number.parseInt(book.pages_read, 10) || 0;
          const percent = total > 0 ? Math.min(100, Math.round(read / total * 100)) : null;
          const status = book.readingStatus === "On Hold" ? "On hold" : getEffectiveReadingStatus(book);
          const progress = percent === null ? "Page count not set" : `${read.toLocaleString()} of ${total.toLocaleString()} pages · ${percent}%`;
          return `
            <button class="dashboard-dialog__entry" type="button" data-metric-book="${escapeHtml(book.id)}">
              <span class="dashboard-dialog__entry-main"><strong>${escapeHtml(book.title)}</strong><small>${escapeHtml(book.author || "Unknown author")}</small></span>
              <span class="dashboard-dialog__entry-meta"><strong>${escapeHtml(status)}</strong><small>${escapeHtml(progress)}</small></span>
            </button>
          `;
        }).join("")}</div>`;
      }

      const rows = [...(metric.sessions || [])].sort((a, b) =>
        (Date.parse(b.completed_at || b.completed_on || b.started_at || "") || 0) -
        (Date.parse(a.completed_at || a.completed_on || a.started_at || "") || 0)
      );
      if (!rows.length) return '<p class="dashboard-dialog__empty">No matching completed reads have been recorded.</p>';

      const availableRows = rows.filter(record => booksById.has(record.book_id));
      const missingCount = rows.length - availableRows.length;
      const entries = availableRows.map(record => {
        const book = booksById.get(record.book_id);
        const isHistorical = record.recordType === "historical";
        const finish = isHistorical
          ? formatHistoricalReadDate(record)
          : (record.completed_at ? formatReadingDate(record.completed_at) : "Not finished");
        const detail = isHistorical
          ? "Historical read · before library tracking"
          : `Started ${formatReadingDate(record.started_at)}`;
        return `
          <button class="dashboard-dialog__entry" type="button" data-metric-book="${escapeHtml(book.id)}">
            <span class="dashboard-dialog__entry-main"><strong>${escapeHtml(book.title)}</strong><small>${escapeHtml(book.author || "Unknown author")}</small></span>
            <span class="dashboard-dialog__entry-meta"><strong>${escapeHtml(finish)}</strong><small>${escapeHtml(detail)}</small></span>
          </button>
        `;
      }).join("");
      return `<div class="dashboard-dialog__entries">${entries}</div>${missingCount ? `<p class="dashboard-dialog__note">${missingCount} read ${missingCount === 1 ? "record refers" : "records refer"} to a book no longer in the Library.</p>` : ""}`;
    }

    $("dashboardContent").innerHTML = `
      <section class="dashboard-intro">
        <div>
          <p class="eyebrow">THE READING ROOM</p>
          <h1>Your reading journey</h1>
          <p class="intro">A living overview of the stories in progress, the reads you've completed, and the history you're building.</p>
        </div>
        <div class="dashboard-intro__actions">
          <button class="button button-quiet dashboard-customize-trigger" type="button" data-dashboard-customize>
            <span aria-hidden="true">☷</span> Customize dashboard
          </button>
          <div class="dashboard-intro__year" aria-label="Current year">
            <span>YEAR IN REVIEW</span>
            <strong>${currentYear}</strong>
          </div>
        </div>
      </section>

      <nav class="dashboard-tabs" role="tablist" aria-label="Dashboard sections">
        <button class="dashboard-tab" id="dashboardTabOverview" type="button" role="tab"
          aria-selected="${selectedDashboardTab === "overview"}" aria-controls="dashboardPanelOverview"
          tabindex="${selectedDashboardTab === "overview" ? "0" : "-1"}" data-dashboard-tab="overview">
          <span class="dashboard-tab__label">Overview</span><span class="dashboard-tab__meta">At a glance</span>
        </button>
        <button class="dashboard-tab" id="dashboardTabReading" type="button" role="tab"
          aria-selected="${selectedDashboardTab === "reading"}" aria-controls="dashboardPanelReading"
          tabindex="${selectedDashboardTab === "reading" ? "0" : "-1"}" data-dashboard-tab="reading">
          <span class="dashboard-tab__label">Reading</span><span class="dashboard-tab__meta">The journey</span>
        </button>
        <button class="dashboard-tab" id="dashboardTabDiscover" type="button" role="tab"
          aria-selected="${selectedDashboardTab === "discover"}" aria-controls="dashboardPanelDiscover"
          tabindex="${selectedDashboardTab === "discover" ? "0" : "-1"}" data-dashboard-tab="discover">
          <span class="dashboard-tab__label">Discover</span><span class="dashboard-tab__meta">The shelves</span>
        </button>
        <button class="dashboard-tab" id="dashboardTabInsights" type="button" role="tab"
          aria-selected="${selectedDashboardTab === "insights"}" aria-controls="dashboardPanelInsights"
          tabindex="${selectedDashboardTab === "insights" ? "0" : "-1"}" data-dashboard-tab="insights">
          <span class="dashboard-tab__label">Insights</span><span class="dashboard-tab__meta">The bigger picture</span>
        </button>
      </nav>

      <section class="dashboard-tab-panel" id="dashboardPanelOverview" role="tabpanel"
        aria-labelledby="dashboardTabOverview" tabindex="0" ${selectedDashboardTab !== "overview" ? "hidden" : ""}>
        <header class="dashboard-space-heading">
          <div><p class="eyebrow">THE READING ROOM</p><h2>A little of everything.</h2><p>Your library's latest milestones and the goals taking shape this year.</p></div>
        </header>
        <section class="dashboard-insights" aria-labelledby="dashboardInsightsTitle" ${moduleVisible("readingAtGlance") ? "" : "hidden"}>
          <div class="dashboard-insights__heading">
            <div><p class="eyebrow">THE BIGGER PICTURE</p><h2 id="dashboardInsightsTitle">Reading at a glance</h2></div>
            <span>Based on tracked and historical reads</span>
          </div>
          <div class="dashboard-insights__grid">
            <button class="dashboard-metric" type="button" data-dashboard-metric="completedThisYear" aria-label="View completed reads this year">
              <span>Completed this year</span>
              <strong>${completedThisYearReads.length.toLocaleString()}</strong>
              <small>Finished reads in ${currentYear}</small>
              <span class="dashboard-metric__hint">Explore reads <span aria-hidden="true">↗</span></span>
            </button>
            <button class="dashboard-metric" type="button" data-dashboard-metric="completedOverall" aria-label="View all completed reads">
              <span>Completed overall</span>
              <strong>${completedOverallReads.length.toLocaleString()}</strong>
              <small>Completed reads, including historical entries and rereads</small>
              <span class="dashboard-metric__hint">Explore reads <span aria-hidden="true">↗</span></span>
            </button>
            <button class="dashboard-metric" type="button" data-dashboard-metric="inProgress" aria-label="View books in progress">
              <span>In progress</span>
              <strong>${currentlyReading.length.toLocaleString()}</strong>
              <small>Currently reading or on hold</small>
              <span class="dashboard-metric__hint">Explore books <span aria-hidden="true">↗</span></span>
            </button>
            <button class="dashboard-metric" type="button" data-dashboard-metric="abandoned" aria-label="View abandoned reading sessions">
              <span>Abandoned sessions</span>
              <strong>${abandonedSessions.length.toLocaleString()}</strong>
              <small>Recorded as abandoned</small>
              <span class="dashboard-metric__hint">Explore sessions <span aria-hidden="true">↗</span></span>
            </button>
          </div>
        </section>
        ${moduleVisible("annualGoals") ? annualGoalView.markup : ""}
      </section>

      <section class="dashboard-tab-panel" id="dashboardPanelReading" role="tabpanel"
        aria-labelledby="dashboardTabReading" tabindex="0" ${selectedDashboardTab !== "reading" ? "hidden" : ""}>
        <header class="dashboard-space-heading">
          <div><p class="eyebrow">STORIES CURRENTLY UNFOLDING</p><h2>The reading journey.</h2><p>Keep track of books in progress, the sessions behind them and the pages turned along the way.</p></div>
        </header>
        <div class="dashboard-lower-grid" ${!moduleVisible("currentlyReading") && !moduleVisible("recentHistory") ? "hidden" : ""}>
          <section class="dashboard-card" ${moduleVisible("currentlyReading") ? "" : "hidden"}>
            <div class="dashboard-card__heading"><h2>Currently reading</h2><span>${currentlyReading.length} ${currentlyReading.length === 1 ? "book" : "books"}</span></div>
            <div class="dashboard-reading-list">${readingMarkup}</div>
          </section>
          <section class="dashboard-card" ${moduleVisible("recentHistory") ? "" : "hidden"}>
            <div class="dashboard-card__heading"><h2>Recent reading history</h2><span>${sessions.length} recorded sessions</span></div>
            <div class="dashboard-history-list">${historyMarkup}</div>
          </section>
        </div>
        ${moduleVisible("readingActivity") ? activityMarkup : ""}
      </section>

      <section class="dashboard-tab-panel" id="dashboardPanelDiscover" role="tabpanel"
        aria-labelledby="dashboardTabDiscover" tabindex="0" ${selectedDashboardTab !== "discover" ? "hidden" : ""}>
        <header class="dashboard-space-heading">
          <div><p class="eyebrow">WHERE THE NEXT ADVENTURE BEGINS</p><h2>The shelves of possibility.</h2><p>Follow the worlds already in the collection and rediscover the books still waiting.</p></div>
        </header>
        ${moduleVisible("nextRead") ? nextReadMarkup : ""}
        ${moduleVisible("seriesTracker") ? seriesMarkup : ""}
        ${moduleVisible("forgottenTreasures") ? forgottenTreasuresMarkup : ""}
      </section>

      <section class="dashboard-tab-panel" id="dashboardPanelInsights" role="tabpanel"
        aria-labelledby="dashboardTabInsights" tabindex="0" ${selectedDashboardTab !== "insights" ? "hidden" : ""}>
        <header class="dashboard-space-heading">
          <div><p class="eyebrow">PATTERNS BEHIND THE PAGES</p><h2>The bigger picture.</h2><p>Reading rhythms, habits and the longer story told by your library.</p></div>
        </header>
        ${moduleVisible("readingHabits") ? streaksMarkup : ""}
        ${moduleVisible("annualInsights") ? insightsMarkup : ""}
      </section>

      <dialog class="dashboard-dialog dashboard-customize-dialog" id="dashboardCustomizeDialog" aria-labelledby="dashboardCustomizeTitle">
        <form class="dashboard-dialog__shell" id="dashboardCustomizeForm">
          <header class="dashboard-dialog__header">
            <div><p class="eyebrow">MAKE THE READING ROOM YOURS</p><h2 id="dashboardCustomizeTitle">Customize dashboard</h2><p>Choose which sections appear. Hidden sections keep all their data and can be restored at any time.</p></div>
            <button class="icon-button" type="button" data-dashboard-customize-close aria-label="Close">×</button>
          </header>
          <div class="dashboard-customize-list">
            ${["Overview", "Reading", "Discover", "Insights"].map(group => `
              <fieldset class="dashboard-customize-group">
                <legend>${group}</legend>
                ${dashboardModules.filter(module => module.group === group).map(module => `
                  <label class="dashboard-customize-option">
                    <span>${module.label}</span>
                    <input type="checkbox" name="dashboardModule" value="${module.id}" data-dashboard-module="${module.id}" ${moduleVisible(module.id) ? "checked" : ""}>
                  </label>
                `).join("")}
              </fieldset>
            `).join("")}
          </div>
          <footer class="dashboard-customize-actions">
            <button class="button button-quiet" type="button" data-dashboard-reset>Show all sections</button>
            <div>
              <button class="button button-quiet" type="button" data-dashboard-customize-close>Cancel</button>
              <button class="button button-primary" type="submit" id="saveDashboardPreferencesBtn">Save changes</button>
            </div>
          </footer>
        </form>
      </dialog>

      <dialog class="dashboard-dialog annual-goal-dialog" id="annualGoalDialog" aria-labelledby="annualGoalDialogTitle">
        <div class="dashboard-dialog__shell">
          <header class="dashboard-dialog__header">
            <div><p class="eyebrow">THE YEAR'S AMBITION</p><h2 id="annualGoalDialogTitle">Add an annual goal</h2><p>Choose what she'd like to accomplish in ${currentYear}.</p></div>
            <button class="icon-button" type="button" data-annual-goal-close aria-label="Close">×</button>
          </header>
          <form class="annual-goal-form" id="annualGoalForm">
            <label for="annualGoalType">Goal type</label>
            <select id="annualGoalType" name="goalType">
              <option value="books">Books completed</option>
              <option value="pages">Pages read overall</option>
              <option value="book">Finish a specific book</option>
              <option value="book_pages">Read pages from a specific book</option>
            </select>
            <div id="annualGoalTargetWrap">
              <label for="annualGoalTarget" id="annualGoalTargetLabel">Number of books</label>
              <input id="annualGoalTarget" name="targetValue" type="number" min="1" max="1000000" step="1" inputmode="numeric" placeholder="e.g. 24" required>
            </div>
            <div id="annualGoalBookWrap" hidden>
              <label for="annualGoalBook">Choose a book</label>
              <select id="annualGoalBook" name="bookId"></select>
            </div>
            <small id="annualGoalHelp">Count distinct books completed during the calendar year.</small>
            <p class="annual-goal-form__message" id="annualGoalMessage" role="status" aria-live="polite"></p>
            <div class="annual-goal-form__actions">
              <button class="button button-quiet" type="button" data-annual-goal-close>Cancel</button>
              <button class="button button-primary" id="saveAnnualGoalBtn" type="submit">Add goal</button>
            </div>
          </form>
        </div>
      </dialog>

      <dialog class="dashboard-dialog" id="dashboardMetricDialog" aria-labelledby="dashboardDialogTitle">
        <div class="dashboard-dialog__shell">
          <header class="dashboard-dialog__header">
            <div><p class="eyebrow">THE READING ROOM · INSIGHT</p><h2 id="dashboardDialogTitle"></h2><p id="dashboardDialogDescription"></p></div>
            <button class="icon-button" type="button" data-dashboard-dialog-close aria-label="Close">×</button>
          </header>
          <div class="dashboard-dialog__body" id="dashboardDialogBody"></div>
          <footer class="dashboard-dialog__footer"><span>From the shared Library records</span><button class="button button-quiet" type="button" data-dashboard-dialog-close>Close</button></footer>
        </div>
      </dialog>
    `;

    const content = $("dashboardContent");
    const dialog = $("dashboardMetricDialog");
    const goalDialog = $("annualGoalDialog");
    const customizeDialog = $("dashboardCustomizeDialog");
    const customizeForm = $("dashboardCustomizeForm");

    content.querySelector("[data-dashboard-customize]")?.addEventListener("click", () => {
      customizeDialog.showModal();
    });
    content.querySelectorAll("[data-dashboard-customize-close]").forEach(button => {
      button.addEventListener("click", () => customizeDialog.close());
    });
    content.querySelector("[data-dashboard-reset]")?.addEventListener("click", () => {
      content.querySelectorAll("[data-dashboard-module]").forEach(input => { input.checked = true; });
    });
    customizeForm?.addEventListener("submit", async event => {
      event.preventDefault();
      const button = $("saveDashboardPreferencesBtn");
      const nextPreferences = Object.fromEntries(
        dashboardModules.map(module => [
          module.id,
          Boolean(customizeForm.querySelector(`[data-dashboard-module="${module.id}"]`)?.checked)
        ])
      );
      button.disabled = true;
      button.textContent = "Saving…";
      try {
        const result = await saveDashboardPreferences?.(nextPreferences);
        if (!result || result.error) {
          toast?.(result?.error?.message || "Dashboard preferences could not be saved.");
          return;
        }
        customizeDialog.close();
        toast?.("Dashboard preferences saved.");
        render();
      } catch (error) {
        toast?.(error.message || "Dashboard preferences could not be saved.");
      } finally {
        button.disabled = false;
        button.textContent = "Save changes";
      }
    });

    function activateDashboardTab(tab, moveFocus = false) {
      const validTabs = ["overview", "reading", "discover", "insights"];
      if (!validTabs.includes(tab)) return;
      selectedDashboardTab = tab;
      content.querySelectorAll("[data-dashboard-tab]").forEach(button => {
        const active = button.dataset.dashboardTab === tab;
        button.setAttribute("aria-selected", String(active));
        button.tabIndex = active ? 0 : -1;
      });
      content.querySelectorAll(".dashboard-tab-panel").forEach(panel => {
        panel.hidden = panel.id !== `dashboardPanel${tab[0].toUpperCase()}${tab.slice(1)}`;
      });
      if (moveFocus) content.querySelector(`[data-dashboard-tab="${tab}"]`)?.focus();
      if (tab === "reading") {
        requestAnimationFrame(mountActivityChart);
      } else {
        destroyReadingChart(activityChart);
        activityChart = null;
      }
    }

    function mountActivityChart() {
      destroyReadingChart(activityChart);
      activityChart = null;
      if (selectedDashboardTab !== "reading" || !moduleVisible("readingActivity") || progressLogs === null || !activitySummary.hasActivity) return;
      activityChart = createReadingActivityChart($("readingActivityChart"), progressLogs, selectedActivityRange);
      if (!activityChart) {
        const chartHost = $("readingActivityChart")?.parentElement;
        if (chartHost) chartHost.innerHTML = "<p class=\"reading-activity-card__empty\">The chart could not be loaded. Check your connection and refresh.</p>";
      }
    }
    mountActivityChart();

    function openMetric(key) {
      const metric = metricRows[key];
      if (!metric) return;
      $("dashboardDialogTitle").textContent = metric.title;
      $("dashboardDialogDescription").textContent = metric.description;
      $("dashboardDialogBody").innerHTML = renderMetricEntries(metric);
      dialog.showModal();
    }

    content.querySelectorAll("[data-dashboard-book]").forEach(item => {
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

    content.onsubmit = async event => {
      if (!event.target.matches("#annualGoalForm")) return;
      event.preventDefault();

      const goalType = $("annualGoalType").value;
      const targetInput = $("annualGoalTarget");
      const bookId = $("annualGoalBook").value;
      const targetValue = goalType === "book" ? null : Number(targetInput.value);
      const message = $("annualGoalMessage");
      const button = $("saveAnnualGoalBtn");
      if (goalType !== "book" && (!Number.isInteger(targetValue) || targetValue < 1 || targetValue > 1000000)) {
        message.textContent = "Enter a whole number between 1 and 1,000,000.";
        return;
      }
      if ((goalType === "book" || goalType === "book_pages") && !bookId) {
        message.textContent = "Choose a book for this goal.";
        return;
      }

      const goal = {
        goalType,
        targetValue,
        bookId: goalType === "book" || goalType === "book_pages" ? bookId : null
      };
      button.disabled = true;
      button.textContent = "Saving…";
      message.textContent = "";
      try {
        const result = editingAnnualGoalId
          ? await updateAnnualReadingGoal(editingAnnualGoalId, goal)
          : await createAnnualReadingGoal(currentYear, goal);
        if (result.error) {
          message.textContent = result.error.message || "The goal could not be saved.";
          return;
        }
        editingAnnualGoalId = null;
        goalDialog.close();
        render();
      } catch (error) {
        message.textContent = error.message || "The goal could not be saved.";
      } finally {
        button.disabled = false;
        button.textContent = editingAnnualGoalId ? "Save changes" : "Add goal";
      }
    };

    let editingAnnualGoalId = null;

    function populateAnnualGoalBookOptions(goalType, selectedBookId = "") {
      const eligibleBooks = books.filter(book =>
        book.ownershipStatus !== "Not Owned" &&
        !book.wishlist_override &&
        (goalType !== "book" || book.readingStatus !== "Completed")
      ).sort((a, b) => a.title.localeCompare(b.title));
      const options = eligibleBooks.map(book =>
        `<option value="${escapeHtml(book.id)}">${escapeHtml(book.title)} — ${escapeHtml(book.author || "Unknown author")}</option>`
      );
      if (selectedBookId && !eligibleBooks.some(book => book.id === selectedBookId)) {
        const selectedBook = booksById.get(selectedBookId);
        if (selectedBook) options.push(
          `<option value="${escapeHtml(selectedBook.id)}">${escapeHtml(selectedBook.title)} — ${escapeHtml(selectedBook.author || "Unknown author")}</option>`
        );
      }
      $("annualGoalBook").innerHTML = '<option value="">Select a book</option>' + options.join("");
      $("annualGoalBook").value = selectedBookId;
    }

    function updateAnnualGoalFields() {
      const type = $("annualGoalType").value;
      const targetWrap = $("annualGoalTargetWrap");
      const bookWrap = $("annualGoalBookWrap");
      const target = $("annualGoalTarget");
      const label = $("annualGoalTargetLabel");
      const help = $("annualGoalHelp");
      targetWrap.hidden = type === "book";
      bookWrap.hidden = type !== "book" && type !== "book_pages";
      target.required = type !== "book";
      if (type === "books") {
        label.textContent = "Number of books";
        target.placeholder = "e.g. 24";
        help.textContent = "Count distinct books completed during the calendar year.";
      } else if (type === "pages") {
        label.textContent = "Page target";
        target.placeholder = "e.g. 10000";
        help.textContent = "Count pages added through reading-progress updates during the year.";
      } else if (type === "book_pages") {
        label.textContent = "Pages to read from this book";
        target.placeholder = "e.g. 300";
        help.textContent = "Counts positive page-progress updates for the selected book.";
      } else {
        help.textContent = "This goal is complete when the selected book has a tracked completion or historical read this year.";
      }
    }

    content.onchange = event => {
      if (event.target.matches("#annualGoalType")) {
        populateAnnualGoalBookOptions(event.target.value, $("annualGoalBook").value);
        updateAnnualGoalFields();
        return;
      }
      const yearFilter = event.target.closest("#dashboardYearFilter");
      if (yearFilter) {
        selectedInsightYear = yearFilter.value;
        render();
        return;
      }
      const activityFilter = event.target.closest("#readingActivityRange");
      if (activityFilter) {
        selectedActivityRange = activityFilter.value;
        render();
      }
    };

    content.onclick = async event => {
      const tabTrigger = event.target.closest("[data-dashboard-tab]");
      if (tabTrigger) {
        activateDashboardTab(tabTrigger.dataset.dashboardTab);
        return;
      }

      if (event.target.closest("[data-add-annual-goal]")) {
        editingAnnualGoalId = null;
        $("annualGoalForm").reset();
        $("annualGoalDialogTitle").textContent = "Add an annual goal";
        $("saveAnnualGoalBtn").textContent = "Add goal";
        $("annualGoalMessage").textContent = "";
        populateAnnualGoalBookOptions($("annualGoalType").value);
        updateAnnualGoalFields();
        goalDialog.showModal();
        $("annualGoalType").focus();
        return;
      }

      const editGoalTrigger = event.target.closest("[data-edit-annual-goal-id]");
      if (editGoalTrigger) {
        const goal = annualGoals.find(item => item.id === editGoalTrigger.dataset.editAnnualGoalId);
        if (!goal) return;
        editingAnnualGoalId = goal.id;
        $("annualGoalForm").reset();
        $("annualGoalType").value = goal.goal_type;
        populateAnnualGoalBookOptions(goal.goal_type, goal.book_id || "");
        if (goal.target_value !== null) $("annualGoalTarget").value = goal.target_value;
        $("annualGoalDialogTitle").textContent = "Edit annual goal";
        $("saveAnnualGoalBtn").textContent = "Save changes";
        $("annualGoalMessage").textContent = "";
        updateAnnualGoalFields();
        goalDialog.showModal();
        $("annualGoalType").focus();
        return;
      }

      const removeGoalTrigger = event.target.closest("[data-remove-annual-goal-id]");
      if (removeGoalTrigger) {
        const goalId = removeGoalTrigger.dataset.removeAnnualGoalId;
        const confirmed = await confirmAction({
          title: "Remove this reading goal?",
          message: "This goal and its progress display will be removed. Your reading history will remain unchanged.",
          confirmLabel: "Remove goal",
          danger: true
        });
        if (!confirmed) return;
        const result = await deleteAnnualReadingGoal(goalId);
        if (result.error) {
          toast(result.error.message || "The goal could not be removed.");
          return;
        }
        render();
        return;
      }

      if (event.target.closest("[data-annual-goal-close]")) {
        goalDialog.close();
        return;
      }

      const nextReadBookTrigger = event.target.closest("[data-next-read-book]");
      if (nextReadBookTrigger) {
        const book = booksById.get(nextReadBookTrigger.dataset.nextReadBook);
        if (book) onOpenBook(book);
        return;
      }

      const treasureBookTrigger = event.target.closest("[data-treasure-book]");
      if (treasureBookTrigger) {
        const book = booksById.get(treasureBookTrigger.dataset.treasureBook);
        if (book) onOpenBook(book);
        return;
      }

      const seriesBookTrigger = event.target.closest("[data-series-book]");
      if (seriesBookTrigger) {
        const book = booksById.get(seriesBookTrigger.dataset.seriesBook);
        if (book) onOpenBook(book);
        return;
      }

      const metricTrigger = event.target.closest("[data-dashboard-metric]");
      if (metricTrigger) {
        openMetric(metricTrigger.dataset.dashboardMetric);
        return;
      }

      if (event.target.closest("[data-dashboard-dialog-close]")) {
        dialog.close();
        return;
      }

      const bookTrigger = event.target.closest("[data-metric-book]");
      if (bookTrigger) {
        const book = booksById.get(bookTrigger.dataset.metricBook);
        dialog.close();
        if (book) onOpenBook(book);
        return;
      }

      if (event.target === dialog) dialog.close();
      if (event.target === goalDialog) goalDialog.close();
    };

    content.onkeydown = event => {
      const tabTrigger = event.target.closest("[data-dashboard-tab]");
      if (tabTrigger && ["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) {
        event.preventDefault();
        const tabs = ["overview", "reading", "discover", "insights"];
        const currentIndex = tabs.indexOf(tabTrigger.dataset.dashboardTab);
        const nextIndex = event.key === "Home" ? 0
          : event.key === "End" ? tabs.length - 1
          : (currentIndex + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
        activateDashboardTab(tabs[nextIndex], true);
        return;
      }
      if (event.key !== "Enter" && event.key !== " ") return;
      const bookTrigger = event.target.closest("[data-metric-book]");
      if (!bookTrigger) return;
      event.preventDefault();
      const book = booksById.get(bookTrigger.dataset.metricBook);
      dialog.close();
      if (book) onOpenBook(book);
    };
  }

  return { render };
}
