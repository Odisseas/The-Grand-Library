console.info("[Grand Library] bookForm.js loaded");

import { upsertBookRecord } from "./data.js";

export function createBookFormController({
  $,
  getSupabaseClient,
  getBooks,
  onSaved,
  renderLibrary,
  toast
}) {
  const fields = [
    "title", "author", "series", "bookNumber", "genre",
    "publicationYear", "pages", "pages_read",
    "readingStatus", "ownershipStatus", "purchasePriority",
    "rating", "notes"
  ];

  function fillSelect(id, items, placeholder="— Select —") {
    const values = [...new Set((items || []).map(item =>
      typeof item === "string" ? item : item?.name
    ).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    $(id).innerHTML = `<option value="">${escapeHtml(placeholder)}</option>` +
      values.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
  }

  function fillMulti(id, items) {
    const values = [...new Set((items || []).map(item =>
      typeof item === "string" ? item : item?.name
    ).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    $(id).innerHTML = values.map(value =>
      `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`
    ).join("");
  }

  function selectedValues(id) {
    return [...$(id).selectedOptions].map(option => option.value);
  }

  function setSelected(id, values=[]) {
    const chosen = new Set(values || []);
    [...$(id).options].forEach(option => option.selected = chosen.has(option.value));
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
    })[char]);
  }

  function populateOptions(settings) {
    fillSelect("genre", settings.genres);
    fillMulti("subgenres", settings.subgenres);
    fillMulti("themes", settings.themes);
    fillSelect("readingStatus", settings.readingStatuses);
    fillSelect("ownershipStatus", settings.ownershipStatuses);
    fillSelect("purchasePriority", settings.priorities);
  }

  function openDialog(book=null) { $("bookForm").reset(); $("bookId").value=book?.id||""; $("dialogTitle").textContent=book?"Edit book":"Add a book"; fields.forEach(id=>$(id).value=book?.[id]??""); $("wishlistOverride").checked = Boolean(book?.wishlist_override); setSelected("subgenres",book?.subgenres||[]);setSelected("themes",book?.themes||[]);$("bookDialog").showModal();$("title").focus(); }
  function closeDialog(){ if($("bookDialog").open) $("bookDialog").close(); }

  async function saveBook(event) {
    event.preventDefault();
  
    const book = {};
  
    fields.forEach(id => {
      const value = $(id).value.trim();
  
      book[id] = id === "pages_read"
        ? (value === "" ? 0 : Number(value))
        : value;
    });
  
    book.id = $("bookId").value || undefined;
    book.subgenres = selectedValues("subgenres");
    book.themes = selectedValues("themes");
    book.wishlist_override = $("wishlistOverride").checked;
  
    const totalPages = Number(book.pages);
  
    if (!Number.isSafeInteger(book.pages_read) || book.pages_read < 0) {
      toast("Pages read must be a non-negative whole number.");
      return;
    }
  
    if (book.pages && (!Number.isSafeInteger(totalPages) || totalPages < 1)) {
      toast("Total pages must be a positive whole number.");
      return;
    }
  
    if (book.pages && book.pages_read > totalPages) {
      toast("Pages read cannot exceed the total page count.");
      return;
    }
  
    const { data, error } = await upsertBookRecord(getSupabaseClient(), book);
  
    if (error) {
      toast(error.message);
      return;
    }
  
    const i = getBooks().findIndex(x => x.id === data.id);
  
    if (i >= 0) books[i] = data;
    else books.push(data);
  
    closeDialog();
    render();
    toast("Book saved to the shared library.");
  }

  return { populateOptions, openDialog, closeDialog, saveBook };
}
