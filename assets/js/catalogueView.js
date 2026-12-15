console.info("[Grand Library] catalogueView.js loaded");

import {
  colorToHue,
  renderChip,
  ownershipHue,
  priorityHue,
  escapeHtml
} from "./utils.js";
import { getEffectiveReadingStatus } from "./reading.js";
import { isWishlistBook } from "./library.js";

export function createCatalogueView({ $, coverManager, statusHues, onDraw = () => {} }) {
  let dataTable = null;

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
          <div class="book-cover-slot" data-cover-slot data-cover-id="${escapeHtml(book.id)}">
            <span class="book-cover-placeholder" aria-hidden="true">✧</span>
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

  function initialise() {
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
        coverManager.observe($("bookRows"));
        onDraw();
      }
    });
  }

  function render(books, settings) {
    initialise();
    dataTable.clear();
    dataTable.rows.add(books.map(book => createBookRow(book, settings)));
    dataTable.draw();
  }

  function getSearch() {
    return dataTable ? dataTable.search() : "";
  }

  function setSearch(value) {
    if (!dataTable) return;
    dataTable.search(value || "").draw();
  }

  return { render, getSearch, setSearch };
}
