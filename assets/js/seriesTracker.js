console.info("[Grand Library] seriesTracker.js loaded");

import { hasCompletedRead } from "./reading.js";

function normaliseSeriesName(value) {
  return String(value || "").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

function compareVolumeOrder(a, b) {
  const aValue = String(a.bookNumber || "").trim();
  const bValue = String(b.bookNumber || "").trim();
  const numericPattern = /^\d+(?:\.\d+)?$/;
  const aNumeric = numericPattern.test(aValue);
  const bNumeric = numericPattern.test(bValue);

  if (aNumeric && bNumeric) {
    const difference = Number(aValue) - Number(bValue);
    if (difference) return difference;
  } else if (aNumeric !== bNumeric) {
    return aNumeric ? -1 : 1;
  } else {
    const naturalOrder = aValue.localeCompare(bValue, undefined, {
      numeric: true,
      sensitivity: "base"
    });
    if (naturalOrder) return naturalOrder;
  }

  return String(a.title || "").localeCompare(String(b.title || ""), undefined, {
    sensitivity: "base"
  });
}

export function groupBooksIntoSeries(books, getEffectiveReadingStatus, completedBookIds = new Set()) {
  const grouped = new Map();

  for (const book of books || []) {
    const name = String(book.series || "").trim().replace(/\s+/g, " ");
    const key = normaliseSeriesName(name);
    if (!key) continue;

    if (!grouped.has(key)) {
      grouped.set(key, { name, books: [] });
    }

    grouped.get(key).books.push({
      ...book,
      effectiveStatus: getEffectiveReadingStatus(book),
      hasBeenRead: hasCompletedRead(book, completedBookIds)
    });
  }

  const allGroups = [...grouped.values()].map(group => {
    const sortedBooks = [...group.books].sort(compareVolumeOrder);
    return {
      name: group.name,
      books: sortedBooks,
      completedCount: sortedBooks.filter(book => book.hasBeenRead).length
    };
  });

  const groups = allGroups
    .filter(group => group.books.length > 1)
    .sort((a, b) =>
      b.books.length - a.books.length ||
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
    );

  return {
    groups,
    singleVolumeSeriesCount: allGroups.filter(group => group.books.length === 1).length,
    cataloguedVolumeCount: groups.reduce((total, group) => total + group.books.length, 0)
  };
}
