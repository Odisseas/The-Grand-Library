import { escapeHtml, optionsFrom } from "./utils.js";
import {
  metadataKey,
  readMetadataCache,
  lookupBookMetadata
} from "./metadata.js";
import {
  getEffectiveReadingStatus
} from "./reading.js";
import {
  deleteBookRecord,
  fetchAllReadingSessions
} from "./data.js";
import { createCoverManager } from "./covers.js";
import { createBookDetailsRenderer } from "./details.js";
import { createReadingController } from "./readingController.js";
import { createBookFormController } from "./bookForm.js";
import { createFilterController } from "./filters.js";
import { createBookDetailsController } from "./bookDetailsController.js";
import { createLibraryView } from "./libraryView.js";
import { createBookshelfView } from "./bookshelfView.js";
import { createAppController } from "./appController.js";
import { createDashboardRenderer } from "./dashboard.js";
import { createInteractionManager } from "./interaction.js";


let supabaseClient;
let books = [];
let settings = {};
let visibleBooks = [];
let activeDetailBookId = null;
let readingSessions = [];
let activeUserId = null;
let dashboardRequestId = 0;
const $ = id => document.getElementById(id);
const interaction = createInteractionManager({ getSupabaseClient: () => supabaseClient });

const statusHues = {
  "Not Started": 105,
  "Currently Reading": 115,
  "Completed": 145,
  "On Hold": 42,
  "DNF": 345,
  "Re-reading": 278,
  "Unknown / Verify": 285
};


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
  statusHues
});

const dashboard = createDashboardRenderer({
  $,
  getBooks: () => books,
  getSessions: () => readingSessions,
  onOpenBook: openBookDetails
});

const readingController = createReadingController({
  $,
  getSupabaseClient: () => supabaseClient,
  getBooks: () => books,
  getActiveDetailBookId: () => activeDetailBookId,
  isDetailsOpen: () => $("detailsDialog").open,
  updateBook: updated => {
    const index = books.findIndex(book => book.id === updated.id);
    if (index >= 0) books[index] = updated;
  },
  renderPersonalDetails: book => detailUI.renderPersonalDetails(book),
  renderLibrary: render,
  toast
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


function fillSelect(id, items, placeholder="— Select —") { const el=$(id), values=optionsFrom(items); el.innerHTML=`<option value="">${escapeHtml(placeholder)}</option>`+values.map(v=>`<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join(""); }


function activeDialog() {
  return [$("detailsDialog"), $("bookDialog")].find(dialog => dialog.open) || null;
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

function openBookForm(book) {
  interaction.playSound("open");
  bookForm.openDialog(book);
  interaction.syncCursorLayer();
  syncToastLayer();
}

function openBookDetails(book) {
  interaction.playSound("open");
  bookDetails.openBookDetails(book);
  interaction.syncCursorLayer();
  syncToastLayer();
}

["bookDialog", "detailsDialog"].forEach(id => {
  $(id).addEventListener("close", syncToastLayer);
});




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
    restoreActivePage(userId);
  },
  render,
  toast,
  onAuthenticated: () => {
    interaction.setEnabled(true);
    void interaction.prepareSounds();
  },
  onUnauthenticated: () => interaction.setEnabled(false)
});

function render() {
  libraryView.render();
  if (!$("dashboardPage").hidden) dashboard.render();
}

const APP_PAGE_STORAGE_PREFIX = "grandLibrary:activePage:v1:";

function setActivePage(page, persist = true) {
  if (!["dashboard", "library"].includes(page)) return;
  const currentPage = [...document.querySelectorAll("[data-app-page]")].find(section => !section.hidden)?.dataset.appPage;
  if (persist && currentPage && currentPage !== page) {
    interaction.playSound(page === "library" ? "close" : "open");
  }
  document.querySelectorAll("[data-app-page]").forEach(section => {
    section.hidden = section.dataset.appPage !== page;
  });
  document.querySelectorAll("[data-app-page-link]").forEach(button => {
    const active = button.dataset.appPageLink === page;
    button.classList.toggle("is-active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });

  if (persist && activeUserId) {
    try {
      localStorage.setItem(APP_PAGE_STORAGE_PREFIX + activeUserId, page);
    } catch (error) {
      console.warn("[Grand Library] Could not persist active page.", error);
    }
  }

  if (page === "dashboard") loadDashboard();
  if (page === "library") render();
}

function restoreActivePage(userId) {
  let page = "library";
  try {
    const saved = localStorage.getItem(APP_PAGE_STORAGE_PREFIX + userId);
    if (["dashboard", "library"].includes(saved)) page = saved;
  } catch (error) {
    console.warn("[Grand Library] Could not restore active page.", error);
  }
  setActivePage(page, false);
}

async function loadDashboard() {
  const requestId = ++dashboardRequestId;

  try {
    const { data, error } = await fetchAllReadingSessions(supabaseClient);
    if (requestId !== dashboardRequestId) return;

    if (error) {
      console.error("[DASHBOARD HISTORY ERROR]", error);
      readingSessions = [];
      toast("Reading history could not be loaded. Other dashboard information is still available.");
    } else {
      readingSessions = data || [];
    }

    dashboard.render();
  } catch (error) {
    if (requestId !== dashboardRequestId) return;
    console.error("[DASHBOARD HISTORY ERROR]", error);
    readingSessions = [];
    dashboard.render();
    toast("Reading history could not be loaded. Other dashboard information is still available.");
  }
}
async function deleteBook(id) { const b=books.find(x=>x.id===id);if(!b||!confirm(`Remove “${b.title}” from the library?`))return;const {error}=await deleteBookRecord(supabaseClient, id);if(error){toast(error.message);return;}books=books.filter(x=>x.id!==id);render();toast("Book removed."); }
function exportJson(){const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),books,settings},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="grand-library-backup.json";a.click();URL.revokeObjectURL(url);toast("Library backup exported.");}

$("librarySearch").addEventListener("input", event => libraryView.setSearch(event.target.value));
$("sortBy").addEventListener("change", event => libraryView.setSortBy(event.target.value));
$("sortDirection").addEventListener("click", () => libraryView.toggleSortDirection());
$("loginForm").addEventListener("submit",async e=>{e.preventDefault();if(!supabaseClient){appController.showAuth("Supabase setup is not configured yet.");return;}$("authMessage").textContent="Signing in…";const {data,error}=await supabaseClient.auth.signInWithPassword({email:$("loginEmail").value.trim(),password:$("loginPassword").value});if(error){$("authMessage").textContent=error.message;return;}await appController.enterLibrary(data.user);});
$("signOutBtn").addEventListener("click",async()=>{const {error}=await supabaseClient.auth.signOut();if(error)toast(error.message);else appController.showAuth("You have signed out.");});
$("addBookBtn").addEventListener("click",()=>openBookForm());$("emptyAddBtn").addEventListener("click",()=>openBookForm());$("closeDialog").addEventListener("click",()=>bookForm.closeDialog());$("cancelDialog").addEventListener("click",()=>bookForm.closeDialog());
$("bookForm").addEventListener("submit",event=>bookForm.saveBook(event));$("statusFilter").addEventListener("change",render);$("genreFilter").addEventListener("change",render);$("exportBtn").addEventListener("click",exportJson);
$("libraryPage").addEventListener("click", event => {
  const clear = event.target.closest("[data-clear-quick-filter]");
  if (clear) {
    libraryView.clearQuickFilter();
    return;
  }

  const trigger = event.target.closest("[data-quick-filter]");
  if (trigger) {
    libraryView.toggleQuickFilter(trigger.dataset.quickFilter);
  }
});

document.querySelectorAll("[data-app-page-link]").forEach(link => {
  link.addEventListener("click", event => {
    event.preventDefault();
    setActivePage(link.dataset.appPageLink);
  });
});
document.querySelectorAll("[data-library-view]").forEach(trigger => {
  trigger.addEventListener("click", () => {
    const changed = libraryView.setView(trigger.dataset.libraryView);
    if (!changed) return;

    document.querySelectorAll("[data-library-view]").forEach(option => {
      const active = option.dataset.libraryView === libraryView.getActiveView();
      option.classList.toggle("is-active", active);
      option.setAttribute("aria-pressed", String(active));
    });
  });
});
document.querySelectorAll("[data-clear-quick-filter]").forEach(button => {
  button.addEventListener("click", () => libraryView.clearQuickFilter());
});
$("clearAllFilters").addEventListener("click", () => libraryView.clearAllFilters());
$("libraryContent").addEventListener("click",e=>{const edit=e.target.closest("[data-edit]")?.dataset.edit,del=e.target.closest("[data-delete]")?.dataset.delete;if(edit){e.stopPropagation();openBookForm(books.find(b=>b.id===edit));}else if(del){e.stopPropagation();deleteBook(del);}else{const item=e.target.closest("[data-row-id]");if(item){const book=books.find(b=>b.id===item.dataset.rowId);if(book)openBookDetails(book);}}});
$("libraryContent").addEventListener("keydown",e=>{if((e.key==="Enter"||e.key===" ")&&e.target.matches("[data-row-id]")){e.preventDefault();const book=books.find(b=>b.id===e.target.dataset.rowId);if(book)openBookDetails(book);}});
$("detailCloseBtn").addEventListener("click",bookDetails.closeDetails);$("detailEditBtn").addEventListener("click",()=>{const book=books.find(b=>b.id===activeDetailBookId);interaction.suppressNextDialogClose();bookDetails.closeDetails();if(book)openBookForm(book);});
$("detailPrevBtn").addEventListener("click",()=>bookDetails.moveDetail(-1));$("detailNextBtn").addEventListener("click",()=>bookDetails.moveDetail(1));$("detailRefreshBtn").addEventListener("click",bookDetails.refreshBookDetails);
$("detailsDialog").addEventListener("click", e => {
  if (e.target.closest("[data-apply-classification]")) {
    bookDetails.applyClassificationSuggestions();
    return;
  }

  const correction = e.target.closest("[data-correction-field]");
  if (correction) {
    bookDetails.applyMetadataCorrection(
      correction.dataset.correctionField,
      correction.dataset.correctionValue
    );
    return;
  }

  if (e.target === $("detailsDialog")) bookDetails.closeDetails();
});
$("detailPersonal").addEventListener("click", e => {
  if (e.target.closest("#saveProgressBtn")) {
    readingController.saveReadingProgress();
    return;
  }

  if (e.target.closest("#rereadBookBtn")) {
    readingController.rereadBook();
    return;
  }

  if (e.target.closest("#holdReadingBtn")) {
    readingController.changeReadingState("hold");
    return;
  }

  if (e.target.closest("#resumeReadingBtn")) {
    readingController.changeReadingState("resume");
  }
  if (e.target.closest("#completeReadingBtn")) {
    readingController.completeReading();
    return;
  }
});
$("detailMetadata").addEventListener("click", e => {
  const button = e.target.closest("#useOnlinePageCountBtn");
  if (button) {
    readingController.saveOnlinePageCount(Number(button.dataset.pageCount));
  }
});
appController.initialise();