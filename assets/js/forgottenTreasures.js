console.info("[Grand Library] forgottenTreasures.js loaded");

import { isWishlistBook } from "./library.js";
import { hasCompletedRead } from "./reading.js";

export function getForgottenTreasures(books, getEffectiveReadingStatus, completedBookIds = new Set(), limit = 3) {
  const candidates = (books || [])
    .filter(book =>
      getEffectiveReadingStatus(book) === "Not Started" &&
      !hasCompletedRead(book, completedBookIds) &&
      book.ownershipStatus !== "Not Owned" &&
      !isWishlistBook(book)
    )
    .map(book => ({
      ...book,
      addedTimestamp: book.created_at ? Date.parse(book.created_at) : Number.NaN
    }))
    .sort((a, b) => {
      const aValid = Number.isFinite(a.addedTimestamp);
      const bValid = Number.isFinite(b.addedTimestamp);
      if (aValid !== bValid) return aValid ? -1 : 1;
      if (aValid && a.addedTimestamp !== b.addedTimestamp) {
        return a.addedTimestamp - b.addedTimestamp;
      }
      return String(a.title || "").localeCompare(String(b.title || ""), undefined, {
        sensitivity: "base"
      });
    });

  return {
    books: candidates.slice(0, limit),
    total: candidates.length
  };
}
