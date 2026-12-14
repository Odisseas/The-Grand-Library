console.info("[Grand Library] library.js loaded");

import { getEffectiveReadingStatus } from "./reading.js";

const WISHLIST_THRESHOLD = 3;

const PRIORITY_SCORES = {
  Low: 1,
  Medium: 3,
  High: 5
};

export function isWishlistBook(book) {
  if (book.ownershipStatus !== "Not Owned") return false;

  const priorityScore = PRIORITY_SCORES[book.purchasePriority] ?? 0;
  const manualScore = book.wishlist_override ? 5 : 0;

  return Math.max(priorityScore, manualScore) >= WISHLIST_THRESHOLD;
}

export function filterBooks(books, {
  query = "",
  status = "",
  genre = "",
  selectedSubgenres = [],
  selectedThemes = []
} = {}) {
  const matchesAny = (bookValues, selectedValues) =>
    !selectedValues.length ||
    selectedValues.some(value => (bookValues || []).includes(value));

  return books.filter(book => {
    const hay = [
      book.title,
      book.author,
      book.series,
      ...(book.themes || []),
      ...(book.subgenres || [])
    ].join(" ").toLowerCase();

    return (
      (!query || hay.includes(query)) &&
      (!status || getEffectiveReadingStatus(book) === status) &&
      (!genre || book.genre === genre) &&
      matchesAny(book.subgenres, selectedSubgenres) &&
      matchesAny(book.themes, selectedThemes)
    );
  }).sort((a, b) => a.title.localeCompare(b.title));
}
