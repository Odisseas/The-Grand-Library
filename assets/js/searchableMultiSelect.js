console.info("[Grand Library] searchableMultiSelect.js loaded");

export function createSearchableMultiSelect({
  host,
  placeholder = "Search options…",
  clearLabel = "Clear",
  onChange = () => {}
}) {
  const root = document.createElement("div");
  root.className = "search-multi-select";
  root.innerHTML = `
    <div class="search-multi-select__control">
      <span class="search-multi-select__chips"></span>
      <span class="search-multi-select__placeholder"></span>
      <button class="search-multi-select__toggle" type="button"
        aria-haspopup="listbox" aria-expanded="false" aria-label="${placeholder}">
        <svg class="search-multi-select__icon" viewBox="0 0 20 20" aria-hidden="true">
          <path d="m5 7.5 5 5 5-5"></path>
        </svg>
      </button>
    </div>
    <div class="search-multi-select__menu" hidden>
      <div class="search-multi-select__search-wrap">
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"></circle><path d="m13 13 4 4"></path></svg>
        <input class="search-multi-select__search" type="search"
          autocomplete="off" placeholder="${placeholder}" aria-label="${placeholder}">
      </div>
      <div class="search-multi-select__menu-heading">
        <span class="search-multi-select__count"></span>
        <button type="button" class="search-multi-select__clear">${clearLabel}</button>
      </div>
      <div class="search-multi-select__options" role="listbox" aria-multiselectable="true"></div>
      <p class="search-multi-select__empty" hidden>No matching options.</p>
    </div>
  `;
  host.replaceChildren(root);

  const control = root.querySelector(".search-multi-select__control");
  const toggle = root.querySelector(".search-multi-select__toggle");
  const chips = root.querySelector(".search-multi-select__chips");
  const placeholderEl = root.querySelector(".search-multi-select__placeholder");
  const menu = root.querySelector(".search-multi-select__menu");
  const search = root.querySelector(".search-multi-select__search");
  const optionsEl = root.querySelector(".search-multi-select__options");
  const count = root.querySelector(".search-multi-select__count");
  const clearButton = root.querySelector(".search-multi-select__clear");
  const empty = root.querySelector(".search-multi-select__empty");

  let options = [];
  let selected = [];
  let isOpen = false;

  function renderSelected() {
    chips.replaceChildren();
    placeholderEl.textContent = selected.length ? "" : placeholder;

    selected.forEach(value => {
      const chip = document.createElement("span");
      chip.className = "search-multi-select__chip";
      chip.append(document.createTextNode(value));

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "search-multi-select__remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Remove ${value}`);
      remove.addEventListener("click", event => {
        event.stopPropagation();
        selected = selected.filter(item => item !== value);
        render();
        (isOpen ? search : toggle).focus();
        onChange([...selected]);
      });

      chip.append(remove);
      chips.append(chip);
    });

    count.textContent = selected.length
      ? `${selected.length} selected`
      : "Select any";
    clearButton.disabled = selected.length === 0;
    control.classList.toggle("has-selection", selected.length > 0);
  }

  function renderOptions() {
    const query = search.value.trim().toLocaleLowerCase();
    const matches = options.filter(value =>
      value.toLocaleLowerCase().includes(query)
    );

    optionsEl.replaceChildren();
    matches.forEach(value => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "search-multi-select__option";
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(selected.includes(value)));
      option.classList.toggle("is-selected", selected.includes(value));

      const label = document.createElement("span");
      label.textContent = value;
      const mark = document.createElement("span");
      mark.className = "search-multi-select__check";
      mark.textContent = selected.includes(value) ? "✓" : "+";
      option.append(label, mark);

      option.addEventListener("keydown", event => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        const items = [...optionsEl.querySelectorAll(".search-multi-select__option")];
        const index = items.indexOf(option);
        items[index + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
      });

      option.addEventListener("click", () => {
        selected = selected.includes(value)
          ? selected.filter(item => item !== value)
          : [...selected, value];
        renderSelected();
        renderOptions();
        onChange([...selected]);
        search.focus();
      });
      optionsEl.append(option);
    });

    empty.hidden = matches.length > 0;
  }

  function render() {
    renderSelected();
    renderOptions();
  }

  function open() {
    if (isOpen) return;
    isOpen = true;
    menu.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    root.classList.add("is-open");
    search.value = "";
    renderOptions();
    search.focus();
  }

  function close({ returnFocus = false } = {}) {
    if (!isOpen) return;
    isOpen = false;
    menu.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    root.classList.remove("is-open");
    search.value = "";
    if (returnFocus) toggle.focus();
  }

  control.addEventListener("click", event => {
    if (event.target.closest(".search-multi-select__remove")) return;
    isOpen ? close() : open();
  });
  toggle.addEventListener("click", event => {
    event.stopPropagation();
    isOpen ? close() : open();
  });
  toggle.addEventListener("keydown", event => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      open();
    }
  });
  search.addEventListener("input", renderOptions);
  search.addEventListener("keydown", event => {
    if (event.key === "ArrowDown") {
      const first = optionsEl.querySelector(".search-multi-select__option");
      if (first) {
        event.preventDefault();
        first.focus();
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      close({ returnFocus: true });
    } else if (event.key === "Enter") {
      const first = optionsEl.querySelector(".search-multi-select__option");
      if (first) {
        event.preventDefault();
        first.click();
      }
    }
  });

  clearButton.addEventListener("click", () => {
    if (!selected.length) return;
    selected = [];
    render();
    onChange([]);
    search.focus();
  });

  document.addEventListener("pointerdown", event => {
    if (isOpen && !root.contains(event.target)) close();
  });

  root.addEventListener("keydown", event => {
    if (event.key === "Escape" && isOpen && event.target !== search) {
      close({ returnFocus: true });
    }
  });

  function setOptions(values = []) {
    options = [...new Set((values || []).filter(value => typeof value === "string" && value.trim()))];
    selected = selected.filter(value => options.includes(value));
    render();
  }

  function setValues(values = [], { notify = false } = {}) {
    const valid = new Set(options);
    selected = [...new Set((values || []).filter(value => valid.has(value)))];
    render();
    if (notify) onChange([...selected]);
  }

  function getValues() {
    return [...selected];
  }

  function clear({ notify = false } = {}) {
    selected = [];
    render();
    if (notify) onChange([]);
  }

  render();
  return { setOptions, setValues, getValues, clear, close };
}
