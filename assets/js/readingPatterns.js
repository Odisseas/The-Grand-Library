console.info("[Grand Library] readingPatterns.js loaded");

const WEEKDAYS = [
  { label: "Mon", index: 1 },
  { label: "Tue", index: 2 },
  { label: "Wed", index: 3 },
  { label: "Thu", index: 4 },
  { label: "Fri", index: 5 },
  { label: "Sat", index: 6 },
  { label: "Sun", index: 0 }
];

function localDayKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function getReadingPatternStats(logs) {
  if (logs === null) return { unavailable: true, hasActivity: false };

  const days = new Map();

  (logs || []).forEach(log => {
    const pages = Number(log.pages_delta);
    const timestamp = Date.parse(log.created_at);
    if (!Number.isFinite(pages) || pages <= 0 || !Number.isFinite(timestamp)) return;

    const date = new Date(timestamp);
    const key = localDayKey(date);
    if (!days.has(key)) {
      days.set(key, { pages: 0, weekday: date.getDay() });
    }
    days.get(key).pages += pages;
  });

  if (!days.size) {
    return {
      unavailable: false,
      hasActivity: false,
      totalPages: 0,
      activeDays: 0,
      averagePages: 0,
      weekdays: WEEKDAYS.map(day => ({ ...day, activeDays: 0, pages: 0 }))
    };
  }

  const weekdays = WEEKDAYS.map(day => ({ ...day, activeDays: 0, pages: 0 }));
  let totalPages = 0;

  days.forEach(day => {
    const weekday = weekdays.find(item => item.index === day.weekday);
    weekday.activeDays += 1;
    weekday.pages += day.pages;
    totalPages += day.pages;
  });

  const activeDays = days.size;
  const averagePages = Math.round(totalPages / activeDays);

  return {
    unavailable: false,
    hasActivity: true,
    totalPages,
    activeDays,
    averagePages,
    weekdays
  };
}

export function renderReadingPatterns(logs) {
  const stats = getReadingPatternStats(logs);

  if (stats.unavailable) {
    return `
      <section class="reading-patterns" aria-labelledby="readingPatternsTitle">
        <header class="reading-patterns__heading">
          <div>
            <p class="eyebrow">THE RHYTHM OF THE PAGES</p>
            <h2 id="readingPatternsTitle">Reading patterns</h2>
            <p>See how reading progress has been recorded across the week.</p>
          </div>
        </header>
        <p class="reading-patterns__empty">Reading patterns are unavailable until progress tracking is enabled.</p>
      </section>
    `;
  }

  if (!stats.hasActivity) {
    return `
      <section class="reading-patterns" aria-labelledby="readingPatternsTitle">
        <header class="reading-patterns__heading">
          <div>
            <p class="eyebrow">THE RHYTHM OF THE PAGES</p>
            <h2 id="readingPatternsTitle">Reading patterns</h2>
            <p>See how reading progress has been recorded across the week.</p>
          </div>
        </header>
        <p class="reading-patterns__empty">As page progress is recorded, a picture of the weekly reading rhythm will appear here.</p>
      </section>
    `;
  }

  const maxActiveDays = Math.max(1, ...stats.weekdays.map(day => day.activeDays));
  const weekdayBars = stats.weekdays.map(day => {
    const height = day.activeDays ? Math.max(5, day.activeDays / maxActiveDays * 100) : 0;
    return `
      <div class="reading-patterns__weekday" title="${day.label}: ${day.activeDays} active ${day.activeDays === 1 ? "day" : "days"}, ${day.pages.toLocaleString()} pages recorded">
        <div class="reading-patterns__bar-track">
          <span class="reading-patterns__bar" style="height:${height}%"></span>
        </div>
        <strong>${day.activeDays || ""}</strong>
        <span class="reading-patterns__day-label">${day.label}</span>
      </div>
    `;
  }).join("");

  return `
    <section class="reading-patterns" aria-labelledby="readingPatternsTitle">
      <header class="reading-patterns__heading">
        <div>
          <p class="eyebrow">THE RHYTHM OF THE PAGES</p>
          <h2 id="readingPatternsTitle">Reading patterns</h2>
          <p>A look at when progress is usually recorded and how much is logged on those days.</p>
        </div>
        <span class="reading-patterns__period">Since tracking began</span>
      </header>
      <div class="reading-patterns__metrics">
        <article>
          <span>Pages recorded</span>
          <strong>${stats.totalPages.toLocaleString()}</strong>
          <small>Across all logged progress</small>
        </article>
        <article>
          <span>Active days</span>
          <strong>${stats.activeDays.toLocaleString()}</strong>
          <small>Days with at least one update</small>
        </article>
        <article>
          <span>Average per active day</span>
          <strong>${stats.averagePages.toLocaleString()}</strong>
          <small>Pages recorded per update day</small>
        </article>
      </div>
      <div class="reading-patterns__chart">
        <div class="reading-patterns__chart-heading">
          <h3>Weekly rhythm</h3>
          <span>Active days by weekday</span>
        </div>
        <div class="reading-patterns__weekdays" role="img" aria-label="Active progress-recording days by weekday: ${stats.weekdays.map(day => `${day.label} ${day.activeDays}`).join(", ")}">
          ${weekdayBars}
        </div>
      </div>
      <p class="reading-patterns__footnote">A day counts when page progress is saved. The log records when an update was made, not necessarily the exact day the pages were read. Tracking begins with the progress-history feature; earlier activity is not reconstructed.</p>
    </section>
  `;
}
