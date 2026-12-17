console.info("[Grand Library] library.js loaded");

import { getEffectiveReadingStatus, hasCompletedRead } from "./reading.js";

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

export function getBookSearchText(book) {
  const catalogueYear = String(book.catalogue_published_date || "")
    .match(/\b(1[0-9]{3}|20[0-9]{2}|21[0-9]{2})\b/)?.[0] || "";
  const publicationYear = book.publicationYear || catalogueYear;
  const addedDate = book.created_at ? new Date(book.created_at) : null;
  const addedLabel = addedDate && !Number.isNaN(addedDate.getTime())
    ? addedDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
    : "";

  return [
    book.title,
    book.author,
    book.series,
    book.genre,
    getEffectiveReadingStatus(book),
    book.ownershipStatus,
    book.purchasePriority,
    publicationYear,
    addedLabel,
    isWishlistBook(book) ? "Wishlist" : "",
    ...(book.subgenres || []),
    ...(book.themes || [])
  ].filter(Boolean).join(" ");
}

function normaliseSearchText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase();
}

export function matchesBookSearch(book, query = "") {
  const terms = normaliseSearchText(query).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;

  const searchableText = normaliseSearchText(getBookSearchText(book));
  return terms.every(term => searchableText.includes(term));
}

export function filterBooks(books, {
  status = "",
  genre = "",
  selectedSubgenres = [],
  selectedThemes = [],
  quickFilter = "",
  query = "",
  completedBookIds = new Set()
} = {}) {
  const matchesAny = (bookValues, selectedValues) =>
    !selectedValues.length ||
    selectedValues.some(value => (bookValues || []).includes(value));

  return books.filter(book => {
    return (
      (!status || getEffectiveReadingStatus(book) === status) &&
      (!quickFilter || (
        quickFilter === "completed"
          ? hasCompletedRead(book, completedBookIds)
          : quickFilter === "reading"
            ? getEffectiveReadingStatus(book) === "Currently Reading"
            : quickFilter === "wishlist"
              ? isWishlistBook(book)
              : true
      )) &&
      (!genre || book.genre === genre) &&
      matchesBookSearch(book, query) &&
      matchesAny(book.subgenres, selectedSubgenres) &&
      matchesAny(book.themes, selectedThemes)
    );
  });
}
