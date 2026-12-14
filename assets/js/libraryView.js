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
  function render() {
    const books = getBooks();
    const settings = getSettings();

    const query = $("searchInput").value.trim().toLowerCase();
    const status = $("statusFilter").value;
    const genre = $("genreFilter").value;

    const selectedSubgenres = filters.selectedValues("subgenreFilterOptions");
    const selectedThemes = filters.selectedValues("themeFilterOptions");

    filters.updateSummary("subgenreFilter", "Subgenres", selectedSubgenres.length);
    filters.updateSummary("themeFilter", "Themes", selectedThemes.length);

    const filtered = filterBooks(books, {
      query,
      status,
      genre,
      selectedSubgenres,
      selectedThemes
    });

    $("statTotal").textContent = books.length;
    $("statCompleted").textContent =
      books.filter(book => book.readingStatus === "Completed").length;
    $("statReading").textContent =
      books.filter(book => book.readingStatus === "Currently Reading").length;
    $("statWishlist").textContent = books.filter(isWishlistBook).length;
    $("resultCount").textContent =
      `${filtered.length} ${filtered.length === 1 ? "book" : "books"}`;
    $("emptyState").hidden = filtered.length !== 0 || books.length !== 0;

    setVisibleBooks(filtered);

    if (!filtered.length) {
      rowCovers.disconnect();
      $("bookRows").innerHTML = books.length
        ? '<tr><td colspan="6" class="empty">No books match those filters.</td></tr>'
        : "";
      return;
    }

    $("bookRows").innerHTML = filtered.map(book => {
      const genre = (settings.genres || []).find(item => item.name === book.genre);
      const genreHue = colorToHue(genre?.color, 215);
      const effectiveStatus = getEffectiveReadingStatus(book);
      const statusHue = effectiveStatus === "Dormant"
        ? 215
        : statusHues[effectiveStatus] ?? 215;

      return `<tr data-row-id="${escapeHtml(book.id)}" class="book-row" tabindex="0" aria-label="View details for ${escapeHtml(book.title)}">
        <td>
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
        <td><div class="row-actions"><button class="small-action" data-edit="${escapeHtml(book.id)}" type="button">Edit</button><button class="small-action" data-delete="${escapeHtml(book.id)}" type="button">Delete</button></div></td>
      </tr>`;
    }).join("");

    rowCovers.observe();
  }

  return { render };
}
