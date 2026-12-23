console.info("[Grand Library] readingController.js loaded");

import { renderReadingHistoryMarkup } from "./reading.js";
import { createBookProgressChart, destroyReadingChart } from "./readingCharts.js";
import {
  fetchReadingSessions,
  fetchHistoricalReadingRecords,
  createHistoricalReadingRecord,
  deleteHistoricalReadingRecord,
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
  confirmAction,
  isDetailsOpen,
  updateBook,
  renderPersonalDetails,
  renderLibrary,
  refreshDashboard,
  toast,
  getActiveUserId
}) {
  let readingHistoryRequest = 0;
  let bookProgressChart = null;

  async function loadReadingHistory(bookId) {
    if (!$("readingHistory")) return;
  
    // Every new request invalidates any older history request.
    const requestId = ++readingHistoryRequest;
  
    const [sessionsResult, progressResult, historicalResult] = await Promise.all([
      fetchReadingSessions(getSupabaseClient(), bookId),
      fetchBookReadingProgressLogs(getSupabaseClient(), bookId),
      fetchHistoricalReadingRecords(getSupabaseClient(), bookId)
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
  
    if (sessionsResult.error || historicalResult.error) {
      const historyError = sessionsResult.error || historicalResult.error;
      console.error("[READING HISTORY ERROR]", historyError);
      container.innerHTML = '<p class="reading-history__empty">Reading history could not be loaded.</p>';
    } else {
      const sessions = sessionsResult.data || [];
      const historicalRecords = historicalResult.data || [];
      const book = getBooks().find(b => b.id === bookId);
      container.innerHTML = renderReadingHistoryMarkup(sessions, book, historicalRecords, wasOpen);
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
  
  function openHistoricalReadDialog() {
    const book = getBooks().find(item => item.id === getActiveDetailBookId());
    if (!book) return;
    $("historicalReadBookTitle").textContent = book.title;
    const sourceCover = $("detailCoverImage");
    const cover = $("historicalReadBookCover");
    const placeholder = $("historicalReadBookCoverPlaceholder");
    cover.onerror = () => {
      cover.hidden = true;
      placeholder.hidden = false;
    };
    if (sourceCover && !sourceCover.hidden && sourceCover.currentSrc) {
      cover.src = sourceCover.currentSrc;
      cover.alt = `Cover of ${book.title}`;
      cover.hidden = false;
      placeholder.hidden = true;
    } else {
      cover.removeAttribute("src");
      cover.hidden = true;
      placeholder.hidden = false;
    }
    $("historicalReadForm").reset();
    $("historicalReadYear").max = String(new Date().getFullYear());
    $("historicalReadMonth").value = "";
    $("historicalReadDay").value = "";
    $("historicalReadDay").disabled = true;
    $("historicalReadDialog").showModal();
    $("historicalReadYear").focus();
  }

  async function saveHistoricalRead(event) {
    event.preventDefault();
    const book = getBooks().find(item => item.id === getActiveDetailBookId());
    if (!book) return;

    const year = Number($("historicalReadYear").value);
    const monthValue = $("historicalReadMonth").value;
    const dayValue = $("historicalReadDay").value;
    const month = monthValue ? Number(monthValue) : null;
    const day = dayValue ? Number(dayValue) : null;
    const currentYear = new Date().getFullYear();

    if (!Number.isInteger(year) || year < 1900 || year > currentYear) {
      toast(`Enter a year between 1900 and ${currentYear}.`);
      return;
    }
    if (day !== null && (!month || !Number.isInteger(day))) {
      toast("Choose a month before entering a day.");
      return;
    }

    const precision = day !== null ? "day" : month !== null ? "month" : "year";
    const date = new Date(Date.UTC(year, (month || 1) - 1, day || 1));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== (month || 1) - 1 ||
      date.getUTCDate() !== (day || 1)
    ) {
      toast("That calendar date is not valid.");
      return;
    }

    const completedOn = `${year}-${String(month || 1).padStart(2, "0")}-${String(day || 1).padStart(2, "0")}`;
    const button = $("saveHistoricalReadBtn");
    button.disabled = true;
    button.textContent = "Saving…";

    try {
      const { data, error } = await createHistoricalReadingRecord(
        getSupabaseClient(),
        book.id,
        completedOn,
        precision,
        getActiveUserId()
      );
      if (error) throw error;
      $("historicalReadDialog").close();
      await loadReadingHistory(book.id);
      if (document.body.dataset.activePage === "dashboard") refreshDashboard();
      toast("Past read added to the reading history.");
    } catch (error) {
      toast(error.message || "The historical reading record could not be saved.");
    } finally {
      button.disabled = false;
      button.textContent = "Add past read";
    }
  }

  async function removeHistoricalRead(recordId) {
    const confirmed = await confirmAction({
      title: "Remove this past read?",
      message: "This historical reading entry will be removed. The book itself will remain in the Library.",
      confirmLabel: "Remove record",
      danger: true
    });
    if (!confirmed) return;

    const bookId = getActiveDetailBookId();
    const { error } = await deleteHistoricalReadingRecord(getSupabaseClient(), recordId);
    if (error) {
      toast(error.message || "The historical reading record could not be removed.");
      return;
    }
    if (bookId) await loadReadingHistory(bookId);
    if (document.body.dataset.activePage === "dashboard") refreshDashboard();
    toast("Historical reading record removed.");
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
  
    const { data, error } = await updateBookPageCount(getSupabaseClient(), book.id, pageCount);
  
    if (error) {
      if (silent) console.warn("[READING PAGE COUNT] Could not save catalogue page count:", error);
      else toast(error.message);
  
      return;
    }
  
    const index = getBooks().findIndex(b => b.id === data.id);
    if (index >= 0) {
      updateBook(data);
    }
  
    if (getActiveDetailBookId() === data.id && isDetailsOpen()) {
      renderPersonalDetails(data);
    }
  
  
    if (!silent) toast("Edition page count updated.");
  }
  
  async function completeReading() {
    const book = getBooks().find(b => b.id === getActiveDetailBookId());
    if (!book) return;
  
    const confirmed = await confirmAction({
      title: "Mark this book as completed?",
      message: `This will record “${book.title}” as completed and save a reading session.`,
      confirmLabel: "Mark completed"
    });
    if (!confirmed) return;
  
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
  
    renderLibrary({ preservePage: true });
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
  
    renderLibrary({ preservePage: true });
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
  
    renderLibrary({ preservePage: true });
  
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
    
    renderLibrary({ preservePage: true });
    toast("Re-reading started!");
  }

  return {
    loadReadingHistory,
    openHistoricalReadDialog,
    saveHistoricalRead,
    removeHistoricalRead,
    saveOnlinePageCount,
    completeReading,
    saveReadingProgress,
    changeReadingState,
    rereadBook
  };
}
