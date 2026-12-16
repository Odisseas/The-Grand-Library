console.info("[Grand Library] readingController.js loaded");

import { renderReadingHistoryMarkup } from "./reading.js";
import { createBookProgressChart, destroyReadingChart } from "./readingCharts.js";
import {
  fetchReadingSessions,
  fetchBookReadingProgressLogs,
  updateBookPageCount,
  completeReadingRecord,
  transitionReading
} from "./data.js";

export function createReadingController({
  $,
  getSupabaseClient,
  getBooks,
  getActiveDetailBookId,
  isDetailsOpen,
  updateBook,
  renderPersonalDetails,
  renderLibrary,
  refreshDashboard,
  toast
}) {
  let readingHistoryRequest = 0;
  let bookProgressChart = null;

  async function loadReadingHistory(bookId) {
    if (!$("readingHistory")) return;
  
    // Every new request invalidates any older history request.
    const requestId = ++readingHistoryRequest;
  
    const [sessionsResult, progressResult] = await Promise.all([
      fetchReadingSessions(getSupabaseClient(), bookId),
      fetchBookReadingProgressLogs(getSupabaseClient(), bookId)
    ]);
  
    if (
      requestId !== readingHistoryRequest ||
      getActiveDetailBookId() !== bookId ||
      !isDetailsOpen()
    ) {
      return;
    }
  
    const container = $("readingHistory");
    if (!container) return;
  
    const wasOpen = container.querySelector("details")?.open || false;
  
    if (sessionsResult.error) {
      console.error("[READING HISTORY ERROR]", sessionsResult.error);
      container.innerHTML = '<p class="reading-history__empty">Reading history could not be loaded.</p>';
    } else {
      const sessions = sessionsResult.data || [];
      const book = getBooks().find(b => b.id === bookId);
      container.innerHTML = renderReadingHistoryMarkup(sessions, book, wasOpen);
    }

    destroyReadingChart(bookProgressChart);
    bookProgressChart = null;
    const chartHost = $("bookProgressHistory");
    const timelineMeta = $("bookProgressHistoryMeta");
    const timelineCollapse = $("bookProgressTimeline");
    if (!chartHost) return;

    if (progressResult.error) {
      console.error("[BOOK PROGRESS HISTORY ERROR]", progressResult.error);
      if (timelineMeta) timelineMeta.textContent = "Unavailable";
      chartHost.innerHTML = '<p class="book-progress-history__empty">Page progress history could not be loaded.</p>';
      return;
    }

    const progressLogs = progressResult.data || [];
    if (!progressLogs.length) {
      if (timelineMeta) timelineMeta.textContent = "No updates yet";
      chartHost.innerHTML = '<p class="book-progress-history__empty">Your progress timeline will appear after the next page update.</p>';
      return;
    }

    const latestUpdate = new Date(progressLogs[progressLogs.length - 1].created_at);
    const latestLabel = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(latestUpdate);
    if (timelineMeta) timelineMeta.textContent = `${progressLogs.length} updates · latest ${latestLabel}`;

    chartHost.innerHTML = '<div class="book-progress-history__chart"><canvas id="bookProgressChart" role="img" aria-label="Page progress over reading sessions"></canvas></div>';
    bookProgressChart = createBookProgressChart($("bookProgressChart"), progressLogs);
    if (!bookProgressChart) {
      chartHost.innerHTML = '<p class="book-progress-history__empty">The chart could not be loaded. Check your connection and refresh.</p>';
    } else if (timelineCollapse) {
      // Chart.js initially measures a collapsed panel at zero width; resize when it opens.
      timelineCollapse.addEventListener("toggle", () => {
        if (timelineCollapse.open && bookProgressChart) {
          requestAnimationFrame(() => bookProgressChart?.resize());
        }
      });
    }
  }
  
  async function saveOnlinePageCount(pageCount, { bookId = getActiveDetailBookId(), onlyIfMissing = false, silent = false } = {}) {
    const book = getBooks().find(b => b.id === bookId);
    if (!book) return;
    if (onlyIfMissing && Number(book.pages) > 0) return;
  
    if (!Number.isSafeInteger(pageCount) || pageCount < 1) {
      if (silent) console.warn("[READING PAGE COUNT] Ignoring invalid catalogue page count:", pageCount);
      else toast("Invalid page count.");
      return;
    }
  
    const pagesRead = Number(book.pages_read) || 0;
  
    if (pagesRead > pageCount) {
      if (silent) console.warn("[READING PAGE COUNT] Catalogue page count is lower than saved reading progress; leaving the edition unchanged.");
      else toast("This page count is lower than your existing reading progress. Update your progress first.");
      return;
    }
  
    const button = $("useOnlinePageCountBtn");
    if (button) {
      button.disabled = true;
      button.textContent = "Saving…";
    }
  
    const { data, error } = await updateBookPageCount(getSupabaseClient(), book.id, pageCount);
  
    if (error) {
      if (silent) console.warn("[READING PAGE COUNT] Could not save catalogue page count:", error);
      else toast(error.message);
  
      if (button) {
        button.disabled = false;
        button.textContent = "Use this page count";
      }
      return;
    }
  
    const index = getBooks().findIndex(b => b.id === data.id);
    if (index >= 0) {
      updateBook(data);
    }
  
    if (getActiveDetailBookId() === data.id && isDetailsOpen()) {
      renderPersonalDetails(data);
    }
  
    if (button) {
      button.textContent = "Page count saved";
    }
  
    if (!silent) toast("Edition page count updated.");
  }
  
  async function completeReading() {
    const book = getBooks().find(b => b.id === getActiveDetailBookId());
    if (!book) return;
  
    if (!confirm(`Mark "${book.title}" as completed?`)) return;
  
    const button = $("completeReadingBtn");
    button.disabled = true;
    button.textContent = "Completing…";
  
    const { data, error } = await completeReadingRecord(getSupabaseClient(), book.id);
  
    if (error) {
      toast(error.message);
  
      if (button.isConnected) {
        button.disabled = false;
        button.innerHTML = '<span aria-hidden="true">✓</span> Complete';
      }
      return;
    }
  
    const index = getBooks().findIndex(b => b.id === data.id);
    if (index >= 0) updateBook(data);
  
    if (getActiveDetailBookId() === data.id && isDetailsOpen()) {
      renderPersonalDetails(data);
      loadReadingHistory(data.id);
    }
  
    renderLibrary();
    if (document.body.dataset.activePage === "dashboard") refreshDashboard();
    toast("Book completed! Reading session saved.");
  }
  
  async function saveReadingProgress() {
    const book = getBooks().find(b => b.id === getActiveDetailBookId());
    if (!book) return;
  
    const input = $("detailPagesRead");
    const button = $("saveProgressBtn");
    const enteredPagesRead = Number(input.value);
    const totalPages = Number(book.pages);
  
    if (!Number.isSafeInteger(enteredPagesRead) || enteredPagesRead < 0) {
      toast("Enter a valid non-negative page number.");
      return;
    }
  
    const hasTotalPages = Number.isSafeInteger(totalPages) && totalPages > 0;
    const pagesRead = hasTotalPages
      ? Math.min(enteredPagesRead, totalPages)
      : enteredPagesRead;
  
    button.disabled = true;
    button.textContent = "Saving…";
  
    const { data, error } = await transitionReading(getSupabaseClient(), book.id, "progress", pagesRead);
  
    if (error) {    
      console.error("[READING RPC ERROR]", error);
      toast(error.message);
  
      if (button.isConnected) {
        button.disabled = false;
        button.textContent = "Update";
      }
  
      return;
    }
  
    const index = getBooks().findIndex(b => b.id === data.id);
    if (index >= 0) {
      updateBook(data);
    }
  
    // Refresh both the detail view and the library row/status filters.
    if (getActiveDetailBookId() === data.id && isDetailsOpen()) {
      renderPersonalDetails(data);
      loadReadingHistory(data.id);
    }
  
    renderLibrary();
    if (document.body.dataset.activePage === "dashboard") refreshDashboard();
  
    toast(data.readingStatus === "Completed"
      ? "Book completed! Reading session saved."
      : "Reading progress updated.");
  }
  
  async function changeReadingState(action) {
    const book = getBooks().find(b => b.id === getActiveDetailBookId());
    if (!book) return;
  
    const buttonId = action === "hold"
      ? "holdReadingBtn"
      : "resumeReadingBtn";
  
    const button = $(buttonId);
    if (!button) return;
  
    const originalText = button.textContent;
  
    button.disabled = true;
    button.textContent = action === "hold"
      ? "Pausing…"
      : "Resuming…";
  
    const { data, error } = await transitionReading(getSupabaseClient(), book.id, action, null);
  
    if (error) {
      console.error("[READING STATE ERROR]", error);
      toast(error.message);
  
      if (button.isConnected) {
        button.disabled = false;
        button.textContent = originalText;
      }
  
      return;
    }
  
    const index = getBooks().findIndex(b => b.id === data.id);
    if (index >= 0) updateBook(data);
  
    if (getActiveDetailBookId() === data.id && isDetailsOpen()) {
      renderPersonalDetails(data);
      await loadReadingHistory(data.id);
    }
  
    renderLibrary();
  
    toast(action === "hold"
      ? "Book put on hold."
      : "Reading resumed.");
  }
  
  async function rereadBook() {
    const book = getBooks().find(b => b.id === getActiveDetailBookId());
    if (!book) return;
  
    const button = $("rereadBookBtn");
    if (!button) return;
  
    button.disabled = true;
    button.textContent = "Starting…";
  
    const { data, error } = await transitionReading(getSupabaseClient(), book.id, "reread", null);
  
    if (error) {
      console.error("[REREAD RPC ERROR]", error);
      toast(error.message);
  
      if (button.isConnected) {
        button.disabled = false;
        button.textContent = "Re-read";
      }
  
      return;
    }
  
    const index = getBooks().findIndex(b => b.id === data.id);
    if (index >= 0) updateBook(data);
    
    if (getActiveDetailBookId() === data.id && isDetailsOpen()) {
      renderPersonalDetails(data);
      await loadReadingHistory(data.id);
    }
    
    renderLibrary();
    toast("Re-reading started!");
  }

  return {
    loadReadingHistory,
    saveOnlinePageCount,
    completeReading,
    saveReadingProgress,
    changeReadingState,
    rereadBook
  };
}
