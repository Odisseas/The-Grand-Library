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

export function getReadingPatternStats(logs, now = new Date()) {
  if (logs === null) {
    return { unavailable: true, hasActivity: false, averagePages: null, weekdays: [] };
  }

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const todayKey = localDayKey(today);
  const days = new Map();

  (logs || []).forEach(log => {
    const pages = Number(log.pages_delta);
    const timestamp = Date.parse(log.created_at);
    if (!Number.isFinite(pages) || pages <= 0 || !Number.isFinite(timestamp)) return;

    const date = new Date(timestamp);
    const key = localDayKey(date);
    // Future-dated updates should not extend the observation window.
    if (key > todayKey) return;

    if (!days.has(key)) days.set(key, { pages: 0, weekday: date.getDay() });
    days.get(key).pages += pages;
  });

  const weekdays = WEEKDAYS.map(day => ({
    ...day,
    activeDays: 0,
    eligibleDays: 0,
    activityRate: 0,
    pages: 0
  }));
  let totalPages = 0;

  days.forEach(day => {
    const weekday = weekdays.find(item => item.index === day.weekday);
    weekday.activeDays += 1;
    weekday.pages += day.pages;
    totalPages += day.pages;
  });

  const activeDays = days.size;
  if (activeDays) {
    const firstDayKey = [...days.keys()].sort()[0];
    const [year, month, day] = firstDayKey.split("-").map(Number);
    const cursor = new Date(year, month - 1, day);

    // Count only dates from the first recorded update onward. We cannot
    // assume the feature was being used before the first recorded update.
    while (cursor <= today) {
      const weekday = weekdays.find(item => item.index === cursor.getDay());
      weekday.eligibleDays += 1;
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  weekdays.forEach(day => {
    day.activityRate = day.eligibleDays
      ? day.activeDays / day.eligibleDays * 100
      : 0;
  });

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

  const weekdayBars = stats.weekdays.map(day => {
    const rate = Math.round(day.activityRate);
    const eligibleLabel = day.eligibleDays === 1 ? "eligible day" : "eligible days";
    const activeLabel = day.activeDays === 1 ? "active day" : "active days";
    return `
      <div class="reading-streaks__weekday" title="${day.label}: ${day.activeDays} of ${day.eligibleDays} ${eligibleLabel} (${rate}%), ${day.pages.toLocaleString()} pages recorded">
        <div class="reading-streaks__bar-track"><span class="reading-streaks__bar" style="height:${rate}%"></span></div>
        <strong>${rate}%</strong>
        <span class="reading-streaks__day-label">${day.label}</span>
      </div>
    `;
  }).join("");

  return `
    <div class="reading-streaks__weekdays" role="img" aria-label="Share of eligible days with progress updates by weekday: ${stats.weekdays.map(day => `${day.label} ${day.activeDays} of ${day.eligibleDays}, ${Math.round(day.activityRate)} percent`).join(", ")}">
      ${weekdayBars}
    </div>
    <p class="reading-streaks__chart-note">Percentage of eligible weekdays with a progress update, from the first recorded update to today. Hover over a day for counts.</p>
  `;
}
