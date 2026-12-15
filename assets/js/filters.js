console.info("[Grand Library] filters.js loaded");

import { optionsFrom } from "./utils.js";
import { createSearchableMultiSelect } from "./searchableMultiSelect.js";

export function createFilterController({ $, renderLibrary }) {
  const selectors = {};

  function populateOptions(settings) {
    const definitions = [
      ["subgenreFilterOptions", settings.subgenres, "Search subgenres…"],
      ["themeFilterOptions", settings.themes, "Search themes…"]
    ];

    definitions.forEach(([id, values, placeholder]) => {
      const options = optionsFrom(values);
      if (!selectors[id]) {
        selectors[id] = createSearchableMultiSelect({
          host: $(id),
          placeholder,
          onChange: renderLibrary
        });
      }
      selectors[id].setOptions(options);
    });
  }

  function selectedValues(id) {
    return selectors[id]?.getValues() || [];
  }

  function setSelectedValues(id, values) {
    selectors[id]?.setValues(values, { notify: false });
  }

  function clearAll() {
    Object.values(selectors).forEach(selector => selector.clear());
  }

  function closeAll() {
    Object.values(selectors).forEach(selector => selector.close());
  }

  return { populateOptions, selectedValues, setSelectedValues, clearAll, closeAll };
}
