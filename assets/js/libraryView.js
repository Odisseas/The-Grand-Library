console.info("[Grand Library] libraryView.js loaded");

import {
  colorToHue,
  renderChip,
  ownershipHue,
  priorityHue,
  escapeHtml
} from "./utils.js";
import { getEffectiveReadingStatus } from "./reading.js";
import { filterBooks, isWishlistBook } from "./library.js";

export function createLibraryView({
  $,
  getBooks,
  getSettings,
  setVisibleBooks,
  filters,
  rowCovers,
  statusHues
}) {
  let dataTable = null;
  let quickFilter = "";

  function hasActiveFilters() {
    return Boolean(
      quickFilter ||
      $("statusFilter").value ||
      $("genreFilter").value ||
      filters.selectedValues("subgenreFilterOptions").length ||
      filters.selectedValues("themeFilterOptions").length ||
      (dataTable && dataTable.search())
    );
  }

  function updateClearFiltersVisibility() {
    const button = $("clearAllFilters");
    if (button) button.hidden = !hasActiveFilters();
  }

  function createBookRow(book, settings) {
    const genre = (settings.genres || []).find(item => item.name === book.genre);
    const genreHue = colorToHue(genre?.color, 215);
    const effectiveStatus = getEffectiveReadingStatus(book);
    const statusHue = effectiveStatus === "Dormant"
      ? 215
      : statusHues[effectiveStatus] ?? 215;

    const catalogueYear = String(book.catalogue_published_date || "").match(/\b(1[0-9]{3}|20[0-9]{2}|21[0-9]{2})\b/)?.[0] || "";
    const publicationYear = book.publicationYear || catalogueYear;
    const addedDate = book.created_at ? new Date(book.created_at) : null;
    const addedTimestamp = addedDate && !Number.isNaN(addedDate.getTime())
      ? addedDate.getTime()
      : 0;
    const addedLabel = addedTimestamp
      ? addedDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
      : "";
    const onWishlist = isWishlistBook(book);

    const searchText = [
      book.title,
      book.author,
      book.series,
      book.genre,
      effectiveStatus,
      book.ownershipStatus,
      book.purchasePriority,
      publicationYear,
      addedLabel,
      onWishlist ? "Wishlist" : "",
      ...(book.subgenres || []),
      ...(book.themes || [])
    ].filter(Boolean).join(" ");

    const row = document.createElement("tr");
    row.dataset.rowId = String(book.id);
    row.className = "book-row";
    row.tabIndex = 0;
    row.setAttribute("aria-label", `View details for ${book.title}`);

    row.innerHTML = `<td data-order="${escapeHtml(book.title || "")}" data-search="${escapeHtml(searchText)}">
        <div class="book-cell">
          <div class="book-cover-slot" data-cover-id="${escapeHtml(book.id)}">
            <span class="book-row-cover-placeholder" aria-hidden="true">✧</span>
          </div>
          <div class="book-info">
            <div class="book-title">${escapeHtml(book.title)}</div>
            <div class="book-author">${escapeHtml(book.author || "Author not entered")}${book.series ? " · " + escapeHtml(book.series) : ""}</div>
          </div>
        </div>
      </td>
      <td>${book.genre ? renderChip(book.genre, genreHue) : "—"}</td>
      <td>${effectiveStatus
        ? renderChip(
            effectiveStatus,
            statusHue,
            "soft",
            effectiveStatus === "Currently Reading" ? "chip--reading" : ""
          )
        : "—"}
      </td>
      <td>${book.ownershipStatus
        ? renderChip(book.ownershipStatus, ownershipHue(book.ownershipStatus))
        : "—"}</td>
      <td>${book.purchasePriority
        ? renderChip(book.purchasePriority, priorityHue(book.purchasePriority))
        : "—"}</td>
      <td data-order="${escapeHtml(publicationYear)}">${escapeHtml(publicationYear || "—")}</td>
      <td data-order="${addedTimestamp}">${escapeHtml(addedLabel || "—")}</td>
      <td>${onWishlist ? renderChip("Wishlist", 42, "soft", "chip--wishlist") : "—"}</td>
      <td><div class="row-actions"><button class="small-action" data-edit="${escapeHtml(book.id)}" type="button">Edit</button><button class="small-action" data-delete="${escapeHtml(book.id)}" type="button">Delete</button></div></td>`;

    return row;
  }

  function initialiseTable() {
    if (dataTable) return;

    if (typeof DataTable === "undefined") {
      throw new Error("DataTables did not load. Check the DataTables CDN connection.");
    }

    dataTable = new DataTable($("libraryTable"), {
      pageLength: 10,
      lengthMenu: [10, 25, 50, 100],
      order: [[0, "asc"]],
      autoWidth: false,
      columnDefs: [
        { targets: 8, orderable: false, searchable: false }
      ],
      language: {
        emptyTable: "Your shelves are waiting for their first books.",
        zeroRecords: "No books match your search or selected filters."
      },
      drawCallback: () => {
        rowCovers.observe();
        updateClearFiltersVisibility();
      }
    });
  }

  function render() {
    const books = getBooks();
    const settings = getSettings();

    const status = $("statusFilter").value;
    const genre = $("genreFilter").value;
    const selectedSubgenres = filters.selectedValues("subgenreFilterOptions");
    const selectedThemes = filters.selectedValues("themeFilterOptions");

    filters.updateSummary("subgenreFilter", "Subgenres", selectedSubgenres.length);
    filters.updateSummary("themeFilter", "Themes", selectedThemes.length);

    const filtered = filterBooks(books, {
      status,
      genre,
      selectedSubgenres,
      selectedThemes,
      quickFilter
    });

    $("statTotal").textContent = books.length;
    $("statCompleted").textContent =
      books.filter(book => getEffectiveReadingStatus(book) === "Completed").length;
    $("statReading").textContent =
      books.filter(book => getEffectiveReadingStatus(book) === "Currently Reading").length;
    $("statWishlist").textContent = books.filter(isWishlistBook).length;

    document.querySelectorAll("[data-quick-filter]").forEach(trigger => {
      const active = trigger.dataset.quickFilter === quickFilter;
      trigger.setAttribute("aria-pressed", String(active));
      trigger.closest("[data-filter-card]")?.classList.toggle("is-active", active);
    });

    document.querySelectorAll("[data-clear-quick-filter]").forEach(button => {
      button.hidden = button.dataset.clearQuickFilter !== quickFilter;
    });
    $("resultCount").textContent =
      `${filtered.length} ${filtered.length === 1 ? "book" : "books"}`;
    $("emptyState").hidden = filtered.length !== 0 || books.length !== 0;

    setVisibleBooks(filtered);
    initialiseTable();

    dataTable.clear();
    dataTable.rows.add(filtered.map(book => createBookRow(book, settings)));
    dataTable.draw();
  }

  function toggleQuickFilter(filter) {
    quickFilter = quickFilter === filter ? "" : filter;
    render();
  }

  function clearQuickFilter() {
    if (!quickFilter) return;
    quickFilter = "";
    render();
  }

  function clearAllFilters() {
    $("statusFilter").value = "";
    $("genreFilter").value = "";
    ["subgenreFilterOptions", "themeFilterOptions"].forEach(id => {
      $(id).querySelectorAll("input").forEach(input => { input.checked = false; });
    });
    $("subgenreFilter").open = false;
    $("themeFilter").open = false;
    quickFilter = "";
    if (dataTable) dataTable.search("");
    render();
  }

  return { render, toggleQuickFilter, clearQuickFilter, clearAllFilters };
}
