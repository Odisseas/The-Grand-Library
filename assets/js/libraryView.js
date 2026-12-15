console.info("[Grand Library] libraryView.js loaded");

import { getEffectiveReadingStatus } from "./reading.js";
import { createCatalogueView } from "./catalogueView.js";
import { createViewCoordinator } from "./viewCoordinator.js";
import { filterBooks, isWishlistBook } from "./library.js";

export function createLibraryView({
  $,
  getBooks,
  getSettings,
  setVisibleBooks,
  filters,
  coverManager,
  statusHues
}) {
  let quickFilter = "";

  function hasActiveFilters() {
    return Boolean(
      quickFilter ||
      $("statusFilter").value ||
      $("genreFilter").value ||
      filters.selectedValues("subgenreFilterOptions").length ||
      filters.selectedValues("themeFilterOptions").length ||
      catalogueView.getSearch()
    );
  }

  function updateClearFiltersVisibility() {
    const button = $("clearAllFilters");
    if (button) button.hidden = !hasActiveFilters();
  }

  const catalogueView = createCatalogueView({
    $,
    coverManager,
    statusHues,
    onDraw: updateClearFiltersVisibility
  });

  const viewCoordinator = createViewCoordinator({
    views: { catalogue: catalogueView },
    initialView: "catalogue"
  });

  function render() {
    const books = getBooks();
    const settings = getSettings();

    const status = $("statusFilter").value;
    const genre = $("genreFilter").value;
    const selectedSubgenres = filters.selectedValues("subgenreFilterOptions");
    const selectedThemes = filters.selectedValues("themeFilterOptions");

    filters.updateSummary("subgenreFilter", "Subgenres", selectedSubgenres.length);
    filters.updateSummary("themeFilter", "Themes", selectedThemes.length);

    const filtered = filterBooks(books, {
      status,
      genre,
      selectedSubgenres,
      selectedThemes,
      quickFilter
    });

    $("statTotal").textContent = books.length;
    $("statCompleted").textContent =
      books.filter(book => getEffectiveReadingStatus(book) === "Completed").length;
    $("statReading").textContent =
      books.filter(book => getEffectiveReadingStatus(book) === "Currently Reading").length;
    $("statWishlist").textContent = books.filter(isWishlistBook).length;

    document.querySelectorAll("[data-quick-filter]").forEach(trigger => {
      const active = trigger.dataset.quickFilter === quickFilter;
      trigger.setAttribute("aria-pressed", String(active));
      trigger.closest("[data-filter-card]")?.classList.toggle("is-active", active);
    });

    document.querySelectorAll("[data-clear-quick-filter]").forEach(button => {
      button.hidden = button.dataset.clearQuickFilter !== quickFilter;
    });
    $("resultCount").textContent =
      `${filtered.length} ${filtered.length === 1 ? "book" : "books"}`;
    $("emptyState").hidden = filtered.length !== 0 || books.length !== 0;

    setVisibleBooks(filtered);
    viewCoordinator.render(filtered, settings);
    updateClearFiltersVisibility();
  }

  function toggleQuickFilter(filter) {
    quickFilter = quickFilter === filter ? "" : filter;
    render();
  }

  function clearQuickFilter() {
    if (!quickFilter) return;
    quickFilter = "";
    render();
  }

  function clearAllFilters() {
    $("statusFilter").value = "";
    $("genreFilter").value = "";
    ["subgenreFilterOptions", "themeFilterOptions"].forEach(id => {
      $(id).querySelectorAll("input").forEach(input => { input.checked = false; });
    });
    $("subgenreFilter").open = false;
    $("themeFilter").open = false;
    quickFilter = "";
    catalogueView.setSearch("");
    render();
  }

  function setView(view) {
    if (!viewCoordinator.setView(view)) return false;
    render();
    return true;
  }

  return {
    render,
    toggleQuickFilter,
    clearQuickFilter,
    clearAllFilters,
    setView,
    getActiveView: viewCoordinator.getActiveView
  };
}
