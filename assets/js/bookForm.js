console.info("[Grand Library] bookForm.js loaded");

import { saveBookRecord } from "./data.js";
import { escapeHtml, optionsFrom } from "./utils.js";
import { createSearchableMultiSelect } from "./searchableMultiSelect.js";

export function createBookFormController({
  $,
  getSupabaseClient,
  getBooks,
  onSaved,
  renderLibrary,
  toast
}) {
  let subgenresPicker;
  let themesPicker;

  const fields = [
    "title", "author", "series", "bookNumber", "genre",
    "publicationYear", "pages", "pages_read",
    "readingStatus", "ownershipStatus", "purchasePriority",
    "rating", "notes"
  ];

  function fillSelect(id, items, placeholder="— Select —") {
    const values = optionsFrom(items);
    $(id).innerHTML = `<option value="">${escapeHtml(placeholder)}</option>` +
      values.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
  }

  function selectedValues(id) {
    return id === "subgenres"
      ? subgenresPicker?.getValues() || []
      : themesPicker?.getValues() || [];
  }

  function setSelected(id, values = []) {
    const picker = id === "subgenres" ? subgenresPicker : themesPicker;
    picker?.setValues(values);
  }

  function populateOptions(settings) {
    fillSelect("genre", settings.genres);
    fillSelect("readingStatus", settings.readingStatuses);
    fillSelect("ownershipStatus", settings.ownershipStatuses);
    fillSelect("purchasePriority", settings.priorities);

    if (!subgenresPicker) {
      subgenresPicker = createSearchableMultiSelect({
        host: $("subgenresPicker"),
        placeholder: "Search subgenres…",
        clearLabel: "Clear selection"
      });
      themesPicker = createSearchableMultiSelect({
        host: $("themesPicker"),
        placeholder: "Search themes…",
        clearLabel: "Clear selection"
      });
    }
    subgenresPicker.setOptions(optionsFrom(settings.subgenres));
    themesPicker.setOptions(optionsFrom(settings.themes));
  }

  function openDialog(book = null, focusField = null) {
    $("bookForm").reset();
    $("bookId").value = book?.id || "";
    $("dialogTitle").textContent = book ? "Edit book" : "Add a book";
    fields.forEach(id => { $(id).value = book?.[id] ?? ""; });
    $("wishlistOverride").checked = Boolean(book?.wishlist_override);
    setSelected("subgenres", book?.subgenres || []);
    setSelected("themes", book?.themes || []);

    $("bookDialog").showModal();

    const target = focusField && fields.includes(focusField) ? $(focusField) : $("title");
    const targetField = target.closest(".field");
    if (focusField && targetField) {
      targetField.classList.add("is-focus-target");
      target.addEventListener("blur", () => targetField.classList.remove("is-focus-target"), { once: true });
    }
    target.focus();
    if (target instanceof HTMLInputElement) target.select();
  }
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
  
    const { data, error } = await saveBookRecord(getSupabaseClient(), book);
  
    if (error) {
      toast(error.message);
      return;
    }
  
    const i = getBooks().findIndex(x => x.id === data.id);
  
    onSaved(data, i);
  
    closeDialog();
    renderLibrary();
    toast("Book saved to the shared library.");
  }

  return { populateOptions, openDialog, closeDialog, saveBook };
}
