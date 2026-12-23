console.info("[Grand Library] bookForm.js loaded");

import { saveBookRecord } from "./data.js";
import { searchBookSuggestions, searchAuthorSuggestions, writeMetadataCache } from "./metadata.js";
import { escapeHtml, optionsFrom } from "./utils.js";
import { createSearchableMultiSelect } from "./searchableMultiSelect.js";

function normaliseIsbn(value) {
  return String(value || "").replace(/[^0-9X]/gi, "").toUpperCase();
}

function isValidIsbn13(value) {
  if (!/^97[89]\d{10}$/.test(value)) return false;
  const sum = value.slice(0, 12).split("").reduce((total, digit, index) =>
    total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === Number(value[12]);
}

function isValidIsbn10(value) {
  if (!/^\d{9}[\dX]$/.test(value)) return false;
  const sum = value.split("").reduce((total, digit, index) =>
    total + (digit === "X" ? 10 : Number(digit)) * (10 - index), 0);
  return sum % 11 === 0;
}

function canonicalIsbn(value) {
  if (value.length !== 10) return value;
  const base = `978${value.slice(0, 9)}`;
  const sum = base.split("").reduce((total, digit, index) =>
    total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return base + String((10 - (sum % 10)) % 10);
}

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
  let suggestionTimer = null;
  let suggestionRequest = 0;
  let currentSuggestions = [];
  let activeSuggestionIndex = -1;
  let authorSuggestionTimer = null;
  let authorSuggestionRequest = 0;
  let currentAuthorSuggestions = [];
  let activeAuthorSuggestionIndex = -1;

  const fields = [
    "title", "author", "isbn", "series", "bookNumber", "genre",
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

  function hideSuggestions() {
    const host = $("bookSuggestions");
    if (host) {
      host.hidden = true;
      host.innerHTML = "";
    }
    currentSuggestions = [];
    activeSuggestionIndex = -1;
  }

  function renderSuggestions(items, message = "") {
    const host = $("bookSuggestions");
    if (!host) return;
    currentSuggestions = items;
    activeSuggestionIndex = -1;

    if (message) {
      host.innerHTML = `<div class="book-suggestions__status">${escapeHtml(message)}</div>`;
      host.hidden = false;
      return;
    }

    if (!items.length) {
      hideSuggestions();
      return;
    }

    host.innerHTML = items.map((item, index) => {
      const author = (item.authors || []).join(", ") || "Author unavailable";
      const year = String(item.publishedDate || "").slice(0, 4);
      const meta = [author, year, item.pageCount ? `${item.pageCount} pages` : ""].filter(Boolean).join(" · ");
      const cover = item.cover
        ? `<img class="book-suggestions__cover" src="${escapeHtml(item.cover)}" alt="" loading="lazy">`
        : `<span class="book-suggestions__cover book-suggestions__cover--empty" aria-hidden="true">✦</span>`;
      return `<button class="book-suggestion" type="button" role="option" aria-selected="false" data-suggestion-index="${index}">
        ${cover}<span class="book-suggestion__copy"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(meta)}</small></span><span class="book-suggestion__source">${escapeHtml(item.source || "Catalogue")}</span>
      </button>`;
    }).join("");
    host.hidden = false;
  }

  function selectSuggestion(index) {
    const item = currentSuggestions[index];
    if (!item) return;

    $("title").value = item.title || "";
    $("author").value = (item.authors || []).join(", ");
    $("publicationYear").value = String(item.publishedDate || "").slice(0, 4);
    $("pages").value = item.pageCount || "";
    const isbnIdentifier = (item.identifiers || []).find(value => /ISBN_13|ISBN-13|ISBN:/i.test(value)) ||
      (item.identifiers || []).find(value => /ISBN_10|ISBN-10/i.test(value));
    $("isbn").value = isbnIdentifier ? isbnIdentifier.split(":").pop().trim() : "";

    if (item.title) {
      writeMetadataCache(
        { title: item.title, author: (item.authors || []).join(", ") },
        { ...item, autocompleteOnly: true }
      );
    }

    hideSuggestions();
    $("author").focus();
  }

  function scheduleBookSuggestions() {
    const titleInput = $("title");
    const authorInput = $("author");
    const query = titleInput?.value.trim() || "";
    const author = authorInput?.value.trim() || "";
    clearTimeout(suggestionTimer);
    const requestId = ++suggestionRequest;

    if (query.length < 3 || $("bookId").value) {
      hideSuggestions();
      return;
    }

    renderSuggestions([], author
      ? `Searching ${author}'s books…`
      : "Searching Google Books and Open Library…");

    suggestionTimer = setTimeout(async () => {
      try {
        const items = await searchBookSuggestions(query, author);
        if (
          requestId !== suggestionRequest ||
          $("bookId").value ||
          titleInput.value.trim() !== query ||
          authorInput.value.trim() !== author
        ) return;
        renderSuggestions(items);
      } catch (error) {
        console.warn("Book autocomplete failed:", error);
        if (requestId === suggestionRequest) hideSuggestions();
      }
    }, 500);
  }

  function bindAutocomplete() {
    const titleInput = $("title");
    const authorInput = $("author");
    const host = $("bookSuggestions");
    if (!titleInput || !host || titleInput.dataset.autocompleteBound) return;
    titleInput.dataset.autocompleteBound = "true";

    titleInput.addEventListener("input", scheduleBookSuggestions);
    authorInput?.addEventListener("input", () => {
      if (titleInput.value.trim().length >= 3) scheduleBookSuggestions();
    });

    titleInput.addEventListener("keydown", event => {
      if (host.hidden) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (!currentSuggestions.length) return;
        const direction = event.key === "ArrowDown" ? 1 : -1;
        activeSuggestionIndex = (activeSuggestionIndex + direction + currentSuggestions.length) % currentSuggestions.length;
        host.querySelectorAll("[data-suggestion-index]").forEach((button, index) => {
          button.setAttribute("aria-selected", String(index === activeSuggestionIndex));
        });
      } else if (event.key === "Enter" && activeSuggestionIndex >= 0) {
        event.preventDefault();
        selectSuggestion(activeSuggestionIndex);
      } else if (event.key === "Escape") {
        hideSuggestions();
      }
    });

    host.addEventListener("click", event => {
      const button = event.target.closest("[data-suggestion-index]");
      if (button) selectSuggestion(Number(button.dataset.suggestionIndex));
    });

    document.addEventListener("click", event => {
      if (!event.target.closest(".book-title-autocomplete")) hideSuggestions();
    });
  }

  function hideAuthorSuggestions() {
    const host = $("authorSuggestions");
    if (host) { host.hidden = true; host.innerHTML = ""; }
    currentAuthorSuggestions = [];
    activeAuthorSuggestionIndex = -1;
  }

  function renderAuthorSuggestions(items, message = "") {
    const host = $("authorSuggestions");
    if (!host) return;
    currentAuthorSuggestions = items;
    activeAuthorSuggestionIndex = -1;
    if (message) {
      host.innerHTML = `<div class="book-suggestions__status">${escapeHtml(message)}</div>`;
      host.hidden = false;
      return;
    }
    if (!items.length) { hideAuthorSuggestions(); return; }
    host.innerHTML = items.map((item,index)=>`
      <button class="author-suggestion" type="button" role="option" aria-selected="false" data-author-suggestion-index="${index}">
        <span class="author-suggestion__icon" aria-hidden="true">✦</span>
        <span class="book-suggestion__copy"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.detail || "Author")}</small></span>
        <span class="book-suggestion__source">${escapeHtml(item.source)}</span>
      </button>`).join("");
    host.hidden = false;
  }

  function selectAuthorSuggestion(index) {
    const item = currentAuthorSuggestions[index];
    if (!item) return;
    $("author").value = item.name;
    hideAuthorSuggestions();
    if ($("title").value.trim().length >= 3) scheduleBookSuggestions();
    $("series").focus();
  }

  function bindAuthorAutocomplete() {
    const authorInput = $("author"), host = $("authorSuggestions");
    if (!authorInput || !host || authorInput.dataset.autocompleteBound) return;
    authorInput.dataset.autocompleteBound = "true";
    authorInput.addEventListener("input", () => {
      clearTimeout(authorSuggestionTimer);
      const query = authorInput.value.trim(), requestId = ++authorSuggestionRequest;
      if (query.length < 2) { hideAuthorSuggestions(); return; }
      renderAuthorSuggestions([], "Searching author catalogues…");
      authorSuggestionTimer = setTimeout(async () => {
        try {
          const items = await searchAuthorSuggestions(query);
          if (requestId !== authorSuggestionRequest || authorInput.value.trim() !== query) return;
          renderAuthorSuggestions(items);
        } catch (error) {
          console.warn("Author autocomplete failed:", error);
          if (requestId === authorSuggestionRequest) hideAuthorSuggestions();
        }
      }, 450);
    });
    authorInput.addEventListener("keydown", event => {
      if (host.hidden) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (!currentAuthorSuggestions.length) return;
        const direction = event.key === "ArrowDown" ? 1 : -1;
        activeAuthorSuggestionIndex = activeAuthorSuggestionIndex < 0
          ? (direction > 0 ? 0 : currentAuthorSuggestions.length - 1)
          : (activeAuthorSuggestionIndex + direction + currentAuthorSuggestions.length) % currentAuthorSuggestions.length;
        host.querySelectorAll("[data-author-suggestion-index]").forEach((button,index)=>button.setAttribute("aria-selected",String(index===activeAuthorSuggestionIndex)));
      } else if (event.key === "Enter" && activeAuthorSuggestionIndex >= 0) {
        event.preventDefault();
        selectAuthorSuggestion(activeAuthorSuggestionIndex);
      } else if (event.key === "Escape") hideAuthorSuggestions();
    });
    host.addEventListener("click", event => {
      const button = event.target.closest("[data-author-suggestion-index]");
      if (button) selectAuthorSuggestion(Number(button.dataset.authorSuggestionIndex));
    });

    document.addEventListener("click", event => {
      if (!event.target.closest(".author-autocomplete")) hideAuthorSuggestions();
    });
  }

  function openDialog(book = null, focusField = null) {
    $("bookForm").reset();
    clearTimeout(suggestionTimer);
    clearTimeout(authorSuggestionTimer);
    suggestionRequest += 1;
    authorSuggestionRequest += 1;
    hideSuggestions();
    hideAuthorSuggestions();
    bindAutocomplete();
    bindAuthorAutocomplete();
    $("bookId").value = book?.id || "";
    $("dialogTitle").textContent = book?.id ? "Edit book" : "Add a book";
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
  function closeDialog(){ clearTimeout(suggestionTimer); clearTimeout(authorSuggestionTimer); suggestionRequest += 1; authorSuggestionRequest += 1; hideSuggestions(); hideAuthorSuggestions(); if($("bookDialog").open) $("bookDialog").close(); }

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
  
    book.isbn = normaliseIsbn(book.isbn);
    if (book.isbn && !isValidIsbn13(book.isbn) && !isValidIsbn10(book.isbn)) {
      toast("Enter a valid ISBN-10 or ISBN-13.");
      return;
    }
    if (book.isbn) book.isbn = canonicalIsbn(book.isbn);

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
