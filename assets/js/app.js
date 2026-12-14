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
  fetchLibraryData,
  deleteBookRecord
} from "./data.js";
import { createRowCoverManager } from "./covers.js";
import { createBookDetailsRenderer } from "./details.js";
import { createReadingController } from "./readingController.js";
import { createBookFormController } from "./bookForm.js";
import { createFilterController } from "./filters.js";
import { createBookDetailsController } from "./bookDetailsController.js";
import { createLibraryView } from "./libraryView.js";


let supabaseClient;
let books = [];
let settings = {};
let visibleBooks = [];
let activeDetailBookId = null;
const $ = id => document.getElementById(id);

const statusHues = {
  "Not Started": 105,
  "Currently Reading": 115,
  "Completed": 145,
  "On Hold": 42,
  "DNF": 345,
  "Re-reading": 278,
  "Unknown / Verify": 285
};


const rowCovers = createRowCoverManager({
  getBooks: () => books,
  getVisibleBooks: () => visibleBooks,
  getBookRows: () => $("bookRows"),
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
  rowCovers,
  statusHues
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
  rowCovers,
  detailUI,
  readingController,
  lookupBookMetadata,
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


function toast(message) { const el=$("toast"); el.textContent=message; el.classList.add("show"); clearTimeout(toast.timer); toast.timer=setTimeout(()=>el.classList.remove("show"),2600); }
function showAuth(message="") { $("authPanel").hidden=false; $("libraryApp").hidden=true; $("topActions").hidden=true; $("authMessage").textContent=message; }
function showLibrary(email) { $("authPanel").hidden=true; $("libraryApp").hidden=false; $("topActions").hidden=false; $("signedInAs").textContent=email||"Signed in"; }
async function initialise() {
  const cfg=window.GRAND_LIBRARY_CONFIG||{};
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || cfg.supabaseUrl.includes("YOUR-PROJECT") || cfg.supabaseAnonKey.includes("YOUR_SUPABASE")) { showAuth("Setup is not complete yet. Add your Supabase URL and publishable key to assets/js/config.js."); return; }
  if (!window.supabase) { showAuth("Supabase could not be loaded. Check your internet connection and reload."); return; }
  supabaseClient=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey);
  const {data:{session},error}=await supabaseClient.auth.getSession();
  if (error) { showAuth(error.message); return; }
  if (!session) { showAuth(); return; }
  await enterLibrary(session.user);
  let activeUserId = session.user.id;
  
  supabaseClient.auth.onAuthStateChange((event, newSession) => {
    console.log("[AUTH EVENT]", event);
  
    if (!newSession) {
      activeUserId = null;
      showAuth();
      return;
    }
  
    if (event === "SIGNED_IN" && newSession.user.id !== activeUserId) {
      activeUserId = newSession.user.id;
      enterLibrary(newSession.user);
    }
  });
}
async function enterLibrary(user) { showLibrary(user.email); try { await loadLibrary(); } catch(e) { toast(e.message||"Could not load the library."); } }
async function loadLibrary() {
  const [bookResult,settingsResult] = await fetchLibraryData(supabaseClient);
  if(bookResult.error) throw bookResult.error;
  if(settingsResult.error) throw settingsResult.error;
  books=bookResult.data||[]; settings=settingsResult.data.settings||{};
  populateFormOptions(); render();
}



function populateFormOptions() {
  bookForm.populateOptions(settings);

  fillSelect("statusFilter",[...optionsFrom(settings.readingStatuses), "Dormant"],"All reading statuses");
  fillSelect("genreFilter", settings.genres, "All genres");

  filters.populateOptions(settings);
}
function render() { libraryView.render(); }
async function deleteBook(id) { const b=books.find(x=>x.id===id);if(!b||!confirm(`Remove “${b.title}” from the library?`))return;const {error}=await deleteBookRecord(supabaseClient, id);if(error){toast(error.message);return;}books=books.filter(x=>x.id!==id);render();toast("Book removed."); }
function exportJson(){const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),books,settings},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="grand-library-backup.json";a.click();URL.revokeObjectURL(url);toast("Library backup exported.");}

$("loginForm").addEventListener("submit",async e=>{e.preventDefault();if(!supabaseClient){$("authMessage").textContent="Supabase setup is not configured yet.";return;}$("authMessage").textContent="Signing in…";const {data,error}=await supabaseClient.auth.signInWithPassword({email:$("loginEmail").value.trim(),password:$("loginPassword").value});if(error){$("authMessage").textContent=error.message;return;}await enterLibrary(data.user);});
$("signOutBtn").addEventListener("click",async()=>{const {error}=await supabaseClient.auth.signOut();if(error)toast(error.message);else showAuth("You have signed out.");});
$("addBookBtn").addEventListener("click",()=>bookForm.openDialog());$("emptyAddBtn").addEventListener("click",()=>bookForm.openDialog());$("closeDialog").addEventListener("click",()=>bookForm.closeDialog());$("cancelDialog").addEventListener("click",()=>bookForm.closeDialog());
$("bookForm").addEventListener("submit",event=>bookForm.saveBook(event));$("searchInput").addEventListener("input",render);$("statusFilter").addEventListener("change",render);$("genreFilter").addEventListener("change",render);$("exportBtn").addEventListener("click",exportJson);
$("bookRows").addEventListener("click",e=>{const edit=e.target.closest("[data-edit]")?.dataset.edit,del=e.target.closest("[data-delete]")?.dataset.delete;if(edit){e.stopPropagation();bookForm.openDialog(books.find(b=>b.id===edit));}else if(del){e.stopPropagation();deleteBook(del);}else{const row=e.target.closest("[data-row-id]");if(row){const book=books.find(b=>b.id===row.dataset.rowId);if(book)bookDetails.openBookDetails(book);}}});
$("bookRows").addEventListener("keydown",e=>{if((e.key==="Enter"||e.key===" ")&&e.target.matches("[data-row-id]")){e.preventDefault();const book=books.find(b=>b.id===e.target.dataset.rowId);if(book)bookDetails.openBookDetails(book);}});
$("detailCloseBtn").addEventListener("click",bookDetails.closeDetails);$("detailEditBtn").addEventListener("click",()=>{const book=books.find(b=>b.id===activeDetailBookId);bookDetails.closeDetails();if(book)bookForm.openDialog(book);});
$("detailPrevBtn").addEventListener("click",()=>bookDetails.moveDetail(-1));$("detailNextBtn").addEventListener("click",()=>bookDetails.moveDetail(1));$("detailRefreshBtn").addEventListener("click",bookDetails.refreshBookDetails);
$("detailsDialog").addEventListener("click",e=>{if(e.target===$("detailsDialog"))bookDetails.closeDetails();});
$("subgenreFilter").addEventListener("change", render);
$("themeFilter").addEventListener("change", render);
$("toolbar").addEventListener("click", event => filters.clearMultiFilter(event));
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
initialise();