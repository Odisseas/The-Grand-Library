console.info("[Grand Library] nextRead.js loaded");

import { isWishlistBook } from "./library.js";
import { groupBooksIntoSeries } from "./seriesTracker.js";
import { hasCompletedRead } from "./reading.js";

function isEligibleUnread(book, getEffectiveReadingStatus, completedBookIds) {
  return getEffectiveReadingStatus(book) === "Not Started" &&
    !hasCompletedRead(book, completedBookIds) &&
    book.ownershipStatus !== "Not Owned" &&
    !isWishlistBook(book);
}

function addedTimestamp(book) {
  const value = Date.parse(book.created_at || "");
  return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
}

function sortByAddedDate(a, b) {
  return addedTimestamp(a.book) - addedTimestamp(b.book) ||
    String(a.book.title || "").localeCompare(String(b.book.title || ""), undefined, { sensitivity: "base" });
}

export function getNextReadRecommendations(books, getEffectiveReadingStatus, completedBookIds = new Set(), limit = 3) {
  const recommendations = [];
  const usedBookIds = new Set();
  const { groups } = groupBooksIntoSeries(books, getEffectiveReadingStatus, completedBookIds);

  for (const group of groups) {
    const ordered = group.books;
    for (let index = 0; index < ordered.length; index += 1) {
      const book = ordered[index];
      if (!isEligibleUnread(book, getEffectiveReadingStatus, completedBookIds)) continue;

      const previousVolumes = ordered.slice(0, index);
      const isContinuation = previousVolumes.length > 0 &&
        previousVolumes.every(volume => volume.hasBeenRead);
      const isSeriesBeginning = index === 0;

      if (!isContinuation && !isSeriesBeginning) continue;

      recommendations.push({
        book,
        kind: isContinuation ? "continue-series" : "start-series",
        label: isContinuation ? "CONTINUE A SERIES" : "BEGIN A SERIES",
        reason: isContinuation
          ? `The previous catalogued volumes of ${group.name} are complete. This is the next one waiting.`
          : `Start at the beginning of ${group.name} with its first catalogued volume.`,
        context: group.name
      });
      usedBookIds.add(book.id);
      break;
    }
  }

  const standaloneBooks = (books || [])
    .filter(book =>
      !String(book.series || "").trim() &&
      !usedBookIds.has(book.id) &&
      isEligibleUnread(book, getEffectiveReadingStatus, completedBookIds)
    )
    .map(book => ({ book }))
    .sort(sortByAddedDate);

  if (standaloneBooks.length) {
    const { book } = standaloneBooks[0];
    recommendations.push({
      book,
      kind: "standalone",
      label: "A NEW ADVENTURE",
      reason: "A standalone story from the collection — no series commitment required.",
      context: book.genre || book.author || "From your library"
    });
  }

  const priority = { "continue-series": 0, "start-series": 1, standalone: 2 };
  return recommendations
    .sort((a, b) => priority[a.kind] - priority[b.kind] || sortByAddedDate(a, b))
    .slice(0, limit);
}
