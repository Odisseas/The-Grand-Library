console.info("[Grand Library] filters.js loaded");

import { escapeHtml, optionsFrom } from "./utils.js";

export function createFilterController({ $, renderLibrary }) {
  function populateFilterOptions(id, items) {
    const values = optionsFrom(items);

    $(id).innerHTML = values.length
      ? values.map(value => `
          <label class="filter-option">
            <input type="checkbox" value="${escapeHtml(value)}">
            <span>${escapeHtml(value)}</span>
          </label>
        `).join("")
      : '<p class="filter-empty">No options configured.</p>';
  }

  function populateOptions(settings) {
    populateFilterOptions("subgenreFilterOptions", settings.subgenres);
    populateFilterOptions("themeFilterOptions", settings.themes);
  }

  function selectedValues(id) {
    return [...$(id).querySelectorAll('input:checked')]
      .map(input => input.value);
  }

  function updateSummary(id, label, count) {
    $(id).querySelector("summary").textContent =
      count ? `${label} (${count})` : `All ${label.toLowerCase()}`;
  }

  function clearMultiFilter(event) {
    const button = event.target.closest("[data-clear-filter]");
    if (!button) return;

    const listId = button.dataset.clearFilter === "subgenre"
      ? "subgenreFilterOptions"
      : "themeFilterOptions";

    $(listId).querySelectorAll("input").forEach(input => {
      input.checked = false;
    });

    renderLibrary();
  }

  return {
    populateOptions,
    selectedValues,
    updateSummary,
    clearMultiFilter
  };
}
