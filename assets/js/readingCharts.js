console.info("[Grand Library] readingCharts.js loaded");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function validLogs(logs) {
  return (logs || []).filter(log =>
    Number(log.pages_delta) > 0 &&
    Number.isFinite(Date.parse(log.created_at))
  );
}

function localDayKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function localMonthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function cssToken(name, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function chartPalette() {
  return {
    line: cssToken("--chart-line", cssToken("--gold", "#c58b62")),
    secondary: cssToken("--chart-secondary", "#8eafd2"),
    grid: cssToken("--line", "rgba(130,140,155,.2)"),
    text: cssToken("--text-muted", "#999"),
    surface: cssToken("--card", "#fff")
  };
}

function chartBaseOptions() {
  const palette = chartPalette();
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { intersect: false, mode: "index" },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: palette.surface,
        titleColor: palette.text,
        bodyColor: palette.text,
        borderColor: palette.grid,
        borderWidth: 1,
        padding: 10,
        displayColors: false
      }
    },
    scales: {
      x: {
        grid: { display: false },
        border: { display: false },
        ticks: { color: palette.text, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 }
      },
      y: {
        beginAtZero: true,
        grid: { color: palette.grid },
        border: { display: false },
        ticks: { color: palette.text, precision: 0 }
      }
    }
  };
}

export function destroyReadingChart(chart) {
  if (chart && typeof chart.destroy === "function") chart.destroy();
}

export function getReadingActivitySummary(logs, range = "12m", now = new Date()) {
  const entries = validLogs(logs);
  const buckets = new Map();
  let start;
  let mode;

  if (range === "30d") {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
    mode = "day";
    for (let i = 0; i < 30; i++) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      buckets.set(localDayKey(date), { label: new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(date), total: 0 });
    }
  } else {
    mode = "month";
    if (range === "all" && entries.length) {
      const earliest = entries.reduce((min, log) => {
        const date = new Date(log.created_at);
        return date < min ? date : min;
      }, new Date(entries[0].created_at));
      start = new Date(earliest.getFullYear(), earliest.getMonth(), 1);
    } else {
      start = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    }
    const count = range === "all"
      ? Math.max(1, (now.getFullYear() - start.getFullYear()) * 12 + now.getMonth() - start.getMonth() + 1)
      : 12;
    for (let i = 0; i < count; i++) {
      const date = new Date(start.getFullYear(), start.getMonth() + i, 1);
      buckets.set(localMonthKey(date), { label: `${MONTHS[date.getMonth()]} ${String(date.getFullYear()).slice(-2)}`, total: 0 });
    }
  }

  entries.forEach(log => {
    const date = new Date(log.created_at);
    const key = mode === "day" ? localDayKey(date) : localMonthKey(date);
    if (buckets.has(key)) buckets.get(key).total += Number(log.pages_delta);
  });

  const values = [...buckets.values()];
  return {
    labels: values.map(item => item.label),
    data: values.map(item => item.total),
    total: values.reduce((sum, item) => sum + item.total, 0),
    hasActivity: values.some(item => item.total > 0)
  };
}

export function createReadingActivityChart(canvas, logs, range = "12m") {
  if (!canvas || !window.Chart) return null;
  const summary = getReadingActivitySummary(logs, range);
  const palette = chartPalette();
  return new window.Chart(canvas, {
    type: range === "30d" ? "bar" : "line",
    data: {
      labels: summary.labels,
      datasets: [{
        label: "Pages read",
        data: summary.data,
        borderColor: palette.line,
        backgroundColor: range === "30d" ? palette.secondary : palette.line + "24",
        borderWidth: 2,
        borderRadius: range === "30d" ? 4 : 0,
        fill: range !== "30d",
        tension: .35,
        pointRadius: range === "30d" ? 0 : 2,
        pointHoverRadius: 5
      }]
    },
    options: chartBaseOptions()
  });
}

export function createBookProgressChart(canvas, logs) {
  if (!canvas || !window.Chart) return null;
  const entries = validLogs(logs).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  if (!entries.length) return null;

  const labels = entries.map(log => new Intl.DateTimeFormat(undefined, {
    day: "numeric", month: "short", year: "2-digit"
  }).format(new Date(log.created_at)));
  const sessions = new Map();
  entries.forEach((log, index) => {
    const key = log.reading_session_id || "unassigned";
    if (!sessions.has(key)) sessions.set(key, { points: Array(entries.length).fill(null) });
    sessions.get(key).points[index] = Number(log.pages_after);
  });

  const palette = chartPalette();
  const colors = [palette.line, palette.secondary, "#a9a0c9", "#75a58a", "#d18b9b"];
  const datasets = [...sessions.values()].map((session, index) => ({
    label: sessions.size > 1 ? `Read #${index + 1}` : "Pages read",
    data: session.points,
    spanGaps: false,
    borderColor: colors[index % colors.length],
    backgroundColor: colors[index % colors.length] + "20",
    borderWidth: 2,
    tension: .3,
    pointRadius: 2,
    pointHoverRadius: 5,
    fill: false
  }));

  const options = chartBaseOptions();
  options.plugins.legend.display = sessions.size > 1;
  options.scales.y.title = { display: true, text: "Page reached", color: palette.text };
  return new window.Chart(canvas, { type: "line", data: { labels, datasets }, options });
}
