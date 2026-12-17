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
  if (logs === null) return { unavailable: true, hasActivity: false, averagePages: null, weekdays: [] };

  const days = new Map();
  (logs || []).forEach(log => {
    const pages = Number(log.pages_delta);
    const timestamp = Date.parse(log.created_at);
    if (!Number.isFinite(pages) || pages <= 0 || !Number.isFinite(timestamp)) return;
    const date = new Date(timestamp);
    const key = localDayKey(date);
    if (!days.has(key)) days.set(key, { pages: 0, weekday: date.getDay() });
    days.get(key).pages += pages;
  });

  const weekdays = WEEKDAYS.map(day => ({ ...day, activeDays: 0, pages: 0 }));
  let totalPages = 0;
  days.forEach(day => {
    const weekday = weekdays.find(item => item.index === day.weekday);
    weekday.activeDays += 1;
    weekday.pages += day.pages;
    totalPages += day.pages;
  });

  const activeDays = days.size;
  return {
    unavailable: false,
    hasActivity: activeDays > 0,
    averagePages: activeDays ? Math.round(totalPages / activeDays) : null,
    weekdays
  };
}

export function renderWeeklyRhythm(stats) {
  if (!stats || stats.unavailable) {
    return '<p class="reading-streaks__empty">The weekday breakdown is unavailable until progress tracking is enabled.</p>';
  }
  if (!stats.hasActivity) {
    return '<p class="reading-streaks__empty">The weekly rhythm will take shape as progress updates are recorded.</p>';
  }

  const maxActiveDays = Math.max(1, ...stats.weekdays.map(day => day.activeDays));
  const weekdayBars = stats.weekdays.map(day => {
    const height = day.activeDays ? Math.max(5, day.activeDays / maxActiveDays * 100) : 0;
    return `
      <div class="reading-streaks__weekday" title="${day.label}: ${day.activeDays} active ${day.activeDays === 1 ? "day" : "days"}, ${day.pages.toLocaleString()} pages recorded">
        <div class="reading-streaks__bar-track"><span class="reading-streaks__bar" style="height:${height}%"></span></div>
        <strong>${day.activeDays || ""}</strong>
        <span class="reading-streaks__day-label">${day.label}</span>
      </div>
    `;
  }).join("");

  return `
    <div class="reading-streaks__weekdays" role="img" aria-label="Active progress-recording days by weekday: ${stats.weekdays.map(day => `${day.label} ${day.activeDays}`).join(", ")}">
      ${weekdayBars}
    </div>
    <p class="reading-streaks__chart-note">Number of days with progress updates, since tracking began.</p>
  `;
}
