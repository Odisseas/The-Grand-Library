import { escapeHtml, optionsFrom } from "./utils.js";
import {
  metadataKey,
  readMetadataCache,
  lookupBookMetadata,
  lookupBookByIsbn,
  writeMetadataCache
} from "./metadata.js";
import {
  getEffectiveReadingStatus,
  createCompletedReadIndex
} from "./reading.js";
import { deleteBookRecord, createAnnualReadingGoal, updateAnnualReadingGoal, deleteAnnualReadingGoal, saveLibraryDashboardPreferences, fetchLibraryBackupData } from "./data.js";
import { createCoverManager } from "./covers.js";
import { createBookDetailsRenderer } from "./details.js";
import { createReadingController } from "./readingController.js";
import { createBookFormController } from "./bookForm.js";
import { createBookshelfImportController } from "./bookshelfImport.js";
import { createIsbnScannerController } from "./isbnScanner.js";
import { createFilterController } from "./filters.js";
import { createBookDetailsController } from "./bookDetailsController.js";
import { createLibraryView } from "./libraryView.js";
import { createBookshelfView } from "./bookshelfView.js";
import { createAppController } from "./appController.js";
import { createDashboardRenderer } from "./dashboard.js";
import { createAccountController } from "./accountController.js";
import { createInteractionManager } from "./interaction.js";
import { createNavigationController } from "./navigation.js";
import { wireAppEventHandlers } from "./eventHandlers.js";
import { createConfirmationDialog } from "./confirmationDialog.js";


let supabaseClient;
let books = [];
let settings = {};
let visibleBooks = [];
let activeDetailBookId = null;
let readingSessions = [];
let readingProgressLogs = null;
let historicalReadingRecords = [];
let readingMembers = [];
let annualReadingGoals = [];
let dashboardPreferences = {};
let activeUserId = null;
const $ = id => document.getElementById(id);
const interaction = createInteractionManager({ getSupabaseClient: () => supabaseClient });
const confirmationDialog = createConfirmationDialog({
  $,
  onOpen: () => { interaction.syncCursorLayer(); syncToastLayer(); },
  onClose: () => { interaction.syncCursorLayer(); syncToastLayer(); }
});
const confirmAction = options => confirmationDialog.confirm(options);

const statusHues = {
  "Not Started": 105,
  "Currently Reading": 115,
  "Completed": 145,
  "On Hold": 42,
  "DNF": 345,
  "Re-reading": 278,
  "Unknown / Verify": 285
};


const account = createAccountController({
  $,
  getSupabaseClient: () => supabaseClient,
  getInteraction: () => interaction,
  confirmAction,
  toast
});

const coverManager = createCoverManager({
  getBooks: () => books,
  getVisibleBooks: () => visibleBooks,
  metadataKey,
  readMetadataCache,
  lookupBookMetadata
});

const detailUI = createBookDetailsRenderer({
  $,
  getSettings: () => settings,
  statusHues
});

const filters = createFilterController({
  $,
  renderLibrary: render
});
const libraryView = createLibraryView({
  $,
  getBooks: () => books,
  getSettings: () => settings,
  setVisibleBooks: filtered => { visibleBooks = filtered; },
  filters,
  coverManager,
  statusHues,
  getCompletedBookIds: () => createCompletedReadIndex(books, historicalReadingRecords, readingSessions)
});

const dashboard = createDashboardRenderer({
  $,
  getBooks: () => books,
  getSessions: () => readingSessions,
  getProgressLogs: () => readingProgressLogs,
  getHistoricalReadingRecords: () => historicalReadingRecords,
  getDashboardPreferences: () => dashboardPreferences,
  saveDashboardPreferences: async preferences => {
    const result = await saveLibraryDashboardPreferences(supabaseClient, preferences);
    if (!result.error) dashboardPreferences = result.data?.preferences || preferences;
    return result;
  },
  getReaders: () => readingMembers,
  getActiveUserId: () => activeUserId,
  getAnnualReadingGoals: () => annualReadingGoals,
  confirmAction,
  createAnnualReadingGoal: async (year, goal) => {
    const result = await createAnnualReadingGoal(supabaseClient, year, goal, activeUserId);
    if (!result.error) annualReadingGoals = [...annualReadingGoals, result.data];
    return result;
  },
  updateAnnualReadingGoal: async (goalId, goal) => {
    const result = await updateAnnualReadingGoal(supabaseClient, goalId, goal, activeUserId);
    if (!result.error) annualReadingGoals = annualReadingGoals.map(item => item.id === goalId ? result.data : item);
    return result;
  },
  deleteAnnualReadingGoal: async goalId => {
    const result = await deleteAnnualReadingGoal(supabaseClient, goalId);
    if (!result.error) annualReadingGoals = annualReadingGoals.filter(goal => goal.id !== goalId);
    return result;
  },
  onOpenBook: openBookDetails
});

const navigation = createNavigationController({
  getSupabaseClient: () => supabaseClient,
  getActiveUserId: () => activeUserId,
  setReadingSessions: value => { readingSessions = value; },
  setReadingProgressLogs: value => { readingProgressLogs = value; },
  setHistoricalReadingRecords: value => { historicalReadingRecords = value; },
  setReadingMembers: value => { readingMembers = value; },
  setAnnualReadingGoal: value => { annualReadingGoals = value; },
  setDashboardPreferences: value => { dashboardPreferences = value || {}; },
  dashboard,
  render,
  toast,
  interaction
});

const readingController = createReadingController({
  $,
  getSupabaseClient: () => supabaseClient,
  getBooks: () => books,
  getActiveDetailBookId: () => activeDetailBookId,
  confirmAction,
  isDetailsOpen: () => $("detailsDialog").open,
  updateBook: updated => {
    const index = books.findIndex(book => book.id === updated.id);
    if (index >= 0) books[index] = updated;
  },
  renderPersonalDetails: book => detailUI.renderPersonalDetails(book),
  renderLibrary: render,
  refreshDashboard: () => navigation.loadDashboard(),
  toast,
  getActiveUserId: () => activeUserId
});
const bookDetails = createBookDetailsController({
  $,
  getBooks: () => books,
  getVisibleBooks: () => visibleBooks,
  getActiveDetailBookId: () => activeDetailBookId,
  setActiveDetailBookId: id => { activeDetailBookId = id; },
  coverManager,
  detailUI,
  readingController,
  lookupBookMetadata,
  getSupabaseClient: () => supabaseClient,
  updateBook: updated => {
    const index = books.findIndex(book => book.id === updated.id);
    if (index >= 0) books[index] = updated;
  },
  renderLibrary: render,
  toast
});

const bookForm = createBookFormController({
  $,
  getSupabaseClient: () => supabaseClient,
  getBooks: () => books,
  onSaved: (data, existingIndex) => {
    if (existingIndex >= 0) books[existingIndex] = data;
    else books.push(data);
  },
  renderLibrary: render,
  toast
});

const isbnScanner = createIsbnScannerController({
  $,
  toast,
  onOpen: () => { interaction.syncCursorLayer(); syncToastLayer(); },
  onClose: () => { interaction.syncCursorLayer(); syncToastLayer(); },
  onScan: async isbn => {
    const existing = books.find(book =>
      String(book.isbn || "").replace(/[^0-9X]/gi, "").toUpperCase() === isbn
    );
    if (existing) {
      toast(`Already in your library: ${existing.title}`);
      openBookForm(existing);
      return;
    }

    let metadata = null;
    let lookupError = null;
    try {
      metadata = await lookupBookByIsbn(isbn);
    } catch (error) {
      lookupError = error;
      console.warn("ISBN catalogue lookup failed:", error);
    }

    if (metadata?.title) {
      const author = (metadata.authors || []).join(", ");
      writeMetadataCache({ title: metadata.title, author }, metadata);
      openBookForm({
        title: metadata.title,
        author,
        isbn,
        publicationYear: String(metadata.publishedDate || "").slice(0, 4),
        pages: metadata.pageCount || ""
      });
      renderIsbnCataloguePreview(metadata, isbn);
      toast("Edition found. Catalogue details have been loaded for review.");
    } else {
      openBookForm({ isbn });
      renderIsbnCataloguePreview(null, isbn, lookupError);
      toast(lookupError
        ? "ISBN captured, but catalogue lookup was unsuccessful. You can still add the book manually."
        : "ISBN captured, but neither catalogue has an exact record. You can still add the book manually.");
    }
  }
});

const bookshelfImport = createBookshelfImportController({
  $,
  getSettings: () => settings,
  getBooks: () => books,
  getSupabaseClient: () => supabaseClient,
  getActiveUserId: () => activeUserId,
  onSaved: (data, existingIndex) => {
    if (existingIndex >= 0) books[existingIndex] = data;
    else books.push(data);
  },
  renderLibrary: render,
  toast,
  onOpen: () => { interaction.syncCursorLayer(); syncToastLayer(); },
  onClose: () => { interaction.syncCursorLayer(); syncToastLayer(); }
});


function fillSelect(id, items, placeholder="— Select —") { const el=$(id), values=optionsFrom(items); el.innerHTML=`<option value="">${escapeHtml(placeholder)}</option>`+values.map(v=>`<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join(""); }


function activeDialog() {
  return [$("detailsDialog"), $("bookDialog"), $("addBookChoiceDialog"), $("isbnScannerDialog"), $("bookshelfImportDialog"), $("historicalReadDialog"), $("confirmationDialog")].filter(dialog => dialog.open).pop() || null;
}

function syncToastLayer() {
  const el = $("toast");
  const host = activeDialog() || document.body;

  if (el.parentElement !== host) host.appendChild(el);
}

function toast(message) {
  const el = $("toast");
  syncToastLayer();
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 2600);
}

function renderIsbnCataloguePreview(metadata, isbn, lookupError = null) {
  const host = $("isbnCataloguePreview");
  if (!host) return;

  if (!metadata?.title) {
    host.innerHTML = `
      <div class="isbn-catalogue-preview__heading">
        <strong>ISBN captured: ${escapeHtml(isbn)}</strong>
        <span class="isbn-catalogue-preview__status">No exact catalogue record loaded</span>
      </div>
      <p>${lookupError
        ? "The catalogue services could not complete the lookup. The ISBN is saved in the form; you can fill in the remaining details manually."
        : "Neither catalogue returned an exact edition match. The ISBN is saved in the form; you can fill in the remaining details manually."}</p>
    `;
    host.hidden = false;
    return;
  }

  const cover = /^https:\/\//i.test(metadata.cover || "")
    ? `<img class="isbn-catalogue-preview__cover" src="${escapeHtml(metadata.cover)}" alt="Cover of ${escapeHtml(metadata.title)}">`
    : "";
  const metaItems = [
    ["Publisher", metadata.publisher],
    ["Published", metadata.publishedDate],
    ["Pages", metadata.pageCount],
    ["Language", metadata.language],
    ["ISBN", isbn]
  ].filter(([, value]) => value).map(([label, value]) =>
    `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></div>`
  ).join("");
  const categories = (metadata.categories || []).filter(Boolean);
  const sources = metadata.lookupProviders?.join(" + ") || metadata.source || "Book catalogue";
  const warnings = metadata.lookupWarnings?.length
    ? `<p class="isbn-catalogue-preview__warning">One catalogue was unavailable: ${escapeHtml(metadata.lookupWarnings.join(", "))}. Details shown are from the successful lookup.</p>`
    : "";
  const synopsis = metadata.description
    ? `<details class="isbn-catalogue-preview__synopsis"><summary>Read synopsis</summary><p>${escapeHtml(metadata.description)}</p></details>`
    : "";

  host.innerHTML = `
    <div class="isbn-catalogue-preview__heading">
      ${cover}
      <div><span class="eyebrow">EXACT ISBN MATCH</span><strong>${escapeHtml(metadata.title)}</strong><small>Found in ${escapeHtml(sources)}</small></div>
    </div>
    <div class="isbn-catalogue-preview__facts">${metaItems}</div>
    ${categories.length ? `<p class="isbn-catalogue-preview__categories"><span>Catalogue categories</span>${escapeHtml(categories.join(" · "))}</p>` : ""}
    ${synopsis}
    ${warnings}
    <p class="isbn-catalogue-preview__note">These are catalogue details for review. The title, author, publication year, page count and ISBN have been filled into the form; the remaining catalogue information will remain available in the book's details.</p>
  `;
  host.hidden = false;
}

function openAddBookChooser() {
  interaction.playSound("open");
  $("addBookChoiceDialog").showModal();
  interaction.syncCursorLayer();
  syncToastLayer();
}

function openBookForm(book, focusField = null) {
  interaction.playSound("open");
  const preview = $("isbnCataloguePreview");
  if (preview) {
    preview.hidden = true;
    preview.innerHTML = "";
  }
  bookForm.openDialog(book, focusField);
  interaction.syncCursorLayer();
  syncToastLayer();
}

function openBookDetails(book) {
  interaction.playSound("open");
  bookDetails.openBookDetails(book);
  interaction.syncCursorLayer();
  syncToastLayer();
}



function populateFormOptions() {
  bookForm.populateOptions(settings);

  fillSelect("statusFilter",[...optionsFrom(settings.readingStatuses), "Dormant"],"All reading statuses");
  fillSelect("genreFilter", settings.genres, "All genres");

  filters.populateOptions(settings);
}

const appController = createAppController({
  $,
  getSupabaseClient: () => supabaseClient,
  setSupabaseClient: client => { supabaseClient = client; },
  setBooks: value => { books = value; },
  setSettings: value => { settings = value; },
  populateFormOptions,
  restoreViewState: userId => {
    activeUserId = userId;
    libraryView.restoreState(userId);
    navigation.restoreActivePage(userId);
  },
  render,
  toast,
  onAuthenticated: async user => {
    interaction.setEnabled(true);
    void interaction.prepareSounds();
    await account.load(user);
  },
  onReady: () => {
    const splash = $("appSplash");
    if (splash) {
      splash.classList.add("is-hidden");
      splash.setAttribute("aria-hidden", "true");
    }
  },
  onUnauthenticated: () => {
    interaction.setEnabled(false);
    document.documentElement.dataset.theme = "archivist";
    delete document.documentElement.dataset.typography;
  }
});

function render(options = {}) {
  libraryView.render(options);
  if (!$("dashboardPage").hidden) dashboard.render();
}

async function deleteBook(id) {
  const book = books.find(item => item.id === id);
  if (!book) return;
  const confirmed = await confirmAction({
    title: "Remove this book?",
    message: `“${book.title}” will be removed from the library. This action cannot be undone.`,
    confirmLabel: "Remove book",
    danger: true
  });
  if (!confirmed) return;

  const { error } = await deleteBookRecord(supabaseClient, id);
  if (error) { toast(error.message); return; }
  books = books.filter(item => item.id !== id);
  render();
  toast("Book removed.");
}
async function exportJson() {
  const button = $("exportBtn");
  button.disabled = true;

  try {
    const { data, error } = await fetchLibraryBackupData(supabaseClient);
    if (error) throw error;

    const backup = {
      format: "grand-library-export",
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      ...data
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "grand-library-backup.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Complete library data export downloaded.");
  } catch (error) {
    console.error("[LIBRARY EXPORT ERROR]", error);
    toast(error.message || "The library export could not be created.");
  } finally {
    button.disabled = false;
  }
}

wireAppEventHandlers({
  $,
  getSupabaseClient: () => supabaseClient,
  getBooks: () => books,
  getActiveDetailBookId: () => activeDetailBookId,
  appController,
  libraryView,
  navigation,
  bookForm,
  bookDetails,
  readingController,
  interaction,
  account,
  render,
  openBookForm,
  openAddBookChooser,
  bookshelfImport,
  isbnScanner,
  openBookDetails,
  deleteBook,
  exportJson,
  toast,
  syncToastLayer
});

appController.initialise();