console.info("[Grand Library] catalogueView.js loaded");

import {
  colorToHue,
  renderChip,
  ownershipHue,
  priorityHue,
  escapeHtml
} from "./utils.js";
import { getEffectiveReadingStatus } from "./reading.js";
import { getBookSearchText, isWishlistBook } from "./library.js";

export function createCatalogueView({ $, coverManager, statusHues, onDraw = () => {} }) {
  let dataTable = null;

  function createBookRow(book, settings, completedBookIds = new Set()) {
    const genre = (settings.genres || []).find(item => item.name === book.genre);
    const genreHue = colorToHue(genre?.color, 215);
    const effectiveStatus = getEffectiveReadingStatus(book);
    const statusHue = effectiveStatus === "Dormant"
      ? 215
      : statusHues[effectiveStatus] ?? 215;
    const previouslyReadChip = completedBookIds.has(book.id) && effectiveStatus !== "Completed"
      ? renderChip("Previously read", 145, "soft", "chip--previously-read")
      : "";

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

    const searchText = getBookSearchText(book);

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
        : "—"}${previouslyReadChip}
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
      ordering: false,
      autoWidth: false,
      searching: false,
      columnDefs: [
        { targets: 8, orderable: false, searchable: false }
      ],
      language: {
        emptyTable: "No books match your search or selected filters.",
        zeroRecords: "No books match your search or selected filters."
      },
      drawCallback: function () {
        const api = this.api();
        const pageInfo = api.page.info();

        console.debug("[LIBRARY PAGINATION DIAGNOSTIC] DataTables draw", {
          page: pageInfo.page + 1,
          start: pageInfo.start,
          end: pageInfo.end,
          pageLength: pageInfo.length,
          totalRows: pageInfo.recordsDisplay
        });

        coverManager.observe($("bookRows"));
        onDraw();
      }
    });
  }

  function render(books, settings, isLibraryEmpty = false, completedBookIds = new Set(), options = {}) {
    initialise();

    const before = dataTable.page.info();
    const currentPage = options.preservePage ? dataTable.page() : 0;
    const pageLength = dataTable.page.len();

    console.groupCollapsed("[LIBRARY PAGINATION DIAGNOSTIC] Catalogue render");
    console.log("Requested page preservation:", Boolean(options.preservePage));
    console.log("Before redraw:", {
      page: before.page + 1,
      start: before.start,
      end: before.end,
      pageLength: before.length,
      totalRows: before.recordsDisplay
    });
    console.log("Incoming rows:", books.length);
    console.log("Render call stack:", new Error().stack);
    console.groupEnd();

    dataTable.clear();
    dataTable.rows.add(books.map(book => createBookRow(book, settings, completedBookIds)));

    if (options.preservePage) {
      const lastPage = pageLength > 0
        ? Math.max(0, Math.ceil(books.length / pageLength) - 1)
        : 0;
      dataTable.page(Math.min(currentPage, lastPage)).draw(false);
    } else {
      dataTable.draw();
    }

    const after = dataTable.page.info();
    console.debug("[LIBRARY PAGINATION DIAGNOSTIC] Render completed", {
      preservePage: Boolean(options.preservePage),
      page: after.page + 1,
      start: after.start,
      end: after.end,
      pageLength: after.length,
      totalRows: after.recordsDisplay
    });
  }

  return { render };
}
