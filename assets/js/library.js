console.info("[Grand Library] library.js loaded");

import { getEffectiveReadingStatus } from "./reading.js";

const WISHLIST_THRESHOLD = 3;

const PRIORITY_SCORES = {
  Low: 1,
  Medium: 3,
  High: 5
};

export function isWishlistBook(book) {
  // An explicit manual override takes precedence over ownership and priority.
  if (book.wishlist_override === true) return true;

  if (book.ownershipStatus !== "Not Owned") return false;

  const priorityScore = PRIORITY_SCORES[book.purchasePriority] ?? 0;
  return priorityScore >= WISHLIST_THRESHOLD;
}

export function filterBooks(books, {
  status = "",
  genre = "",
  selectedSubgenres = [],
  selectedThemes = [],
  quickFilter = ""
} = {}) {
  const matchesAny = (bookValues, selectedValues) =>
    !selectedValues.length ||
    selectedValues.some(value => (bookValues || []).includes(value));

  return books.filter(book => {
    return (
      (!status || getEffectiveReadingStatus(book) === status) &&
      (!quickFilter || (
        quickFilter === "completed"
          ? getEffectiveReadingStatus(book) === "Completed"
          : quickFilter === "reading"
            ? getEffectiveReadingStatus(book) === "Currently Reading"
            : quickFilter === "wishlist"
              ? isWishlistBook(book)
              : true
      )) &&
      (!genre || book.genre === genre) &&
      matchesAny(book.subgenres, selectedSubgenres) &&
      matchesAny(book.themes, selectedThemes)
    );
  });
}
