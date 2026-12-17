console.info("[Grand Library] bookshelfView.js loaded");

import {
  colorToHue,
  renderChip,
  escapeHtml
} from "./utils.js";
import { getEffectiveReadingStatus } from "./reading.js";
import { isWishlistBook } from "./library.js";

export function createBookshelfView({ $, coverManager, statusHues }) {
  const container = $("bookshelfView");

  function createBookCard(book, settings, completedBookIds = new Set()) {
    const genre = (settings.genres || []).find(item => item.name === book.genre);
    const genreHue = colorToHue(genre?.color, 215);
    const effectiveStatus = getEffectiveReadingStatus(book);
    const statusHue = effectiveStatus === "Dormant"
      ? 215
      : statusHues[effectiveStatus] ?? 215;

    const genreChip = book.genre
      ? renderChip(book.genre, genreHue)
      : "";

    const coverBadges = [
      effectiveStatus === "Currently Reading"
        ? renderChip("Currently Reading", statusHue, "soft", "chip--reading")
        : "",
      completedBookIds.has(book.id) && effectiveStatus !== "Completed"
        ? renderChip("Previously read", 145, "soft", "chip--previously-read")
        : "",
      isWishlistBook(book)
        ? renderChip("Wishlist", 42, "soft", "chip--wishlist")
        : ""
    ].filter(Boolean).join("");

    return `<article class="bookshelf-card" data-row-id="${escapeHtml(book.id)}" tabindex="0" aria-label="View details for ${escapeHtml(book.title)}">
      <div class="bookshelf-card__cover-frame">
        <div class="bookshelf-card__cover book-cover-slot" data-cover-slot data-cover-id="${escapeHtml(book.id)}">
          <span class="book-cover-placeholder" aria-hidden="true">✧</span>
        </div>
        ${coverBadges ? `<div class="bookshelf-card__cover-badges">${coverBadges}</div>` : ""}
      </div>
      <div class="bookshelf-card__body">
        <h3 class="bookshelf-card__title">${escapeHtml(book.title || "Untitled")}</h3>
        <p class="bookshelf-card__author">${escapeHtml(book.author || "Author not entered")}</p>
        <div class="bookshelf-card__chips">${genreChip}</div>
        <div class="bookshelf-card__actions">
          <button class="small-action" data-edit="${escapeHtml(book.id)}" type="button">Edit</button>
          <button class="small-action" data-delete="${escapeHtml(book.id)}" type="button">Delete</button>
        </div>
      </div>
    </article>`;
  }

  function render(books, settings, isLibraryEmpty = false, completedBookIds = new Set()) {
    if (isLibraryEmpty) {
      container.innerHTML = "";
    } else if (!books.length) {
      container.innerHTML = `<div class="bookshelf-empty">
        <div class="bookshelf-empty__icon" aria-hidden="true">✧</div>
        <h3>No books match your search or filters</h3>
        <p>Try adjusting the selected filters or search terms.</p>
      </div>`;
    } else {
      container.innerHTML = `<div class="bookshelf-grid">${books.map(book => createBookCard(book, settings, completedBookIds)).join("")}</div>`;
    }

    coverManager.observe(container);
  }

  return { render };
}
