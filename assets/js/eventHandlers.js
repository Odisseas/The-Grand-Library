console.info("[Grand Library] eventHandlers.js loaded");

export function wireAppEventHandlers({
  $,
  getSupabaseClient,
  getBooks,
  getActiveDetailBookId,
  appController,
  libraryView,
  navigation,
  bookForm,
  bookDetails,
  readingController,
  interaction,
  account,
  render,
  openBookForm,
  openAddBookChooser,
  bookshelfImport,
  isbnScanner,
  openBookDetails,
  deleteBook,
  exportJson,
  toast,
  syncToastLayer
}) {
  ["bookDialog", "detailsDialog", "historicalReadDialog", "addBookChoiceDialog", "bookshelfImportDialog"].forEach(id => {
    $(id).addEventListener("close", syncToastLayer);
  });

  $("librarySearch").addEventListener("input", event => libraryView.setSearch(event.target.value));
  $("sortBy").addEventListener("change", event => libraryView.setSortBy(event.target.value));
  $("sortDirection").addEventListener("click", () => libraryView.toggleSortDirection());

  $("loginForm").addEventListener("submit", async event => {
    event.preventDefault();

    const client = getSupabaseClient();
    if (!client) {
      appController.showAuth("Supabase setup is not configured yet.");
      return;
    }

    $("authMessage").textContent = "Signing in…";
    const { data, error } = await client.auth.signInWithPassword({
      email: $("loginEmail").value.trim(),
      password: $("loginPassword").value
    });

    if (error) {
      $("authMessage").textContent = error.message;
      return;
    }

    await appController.enterLibrary(data.user);
  });

  $("profileForm").addEventListener("submit", event => account.saveProfile(event));
  $("avatarInput").addEventListener("change", event => account.uploadAvatar(event));
  $("removeAvatarBtn").addEventListener("click", () => account.removeAvatar());
  $("emailForm").addEventListener("submit", event => account.updateEmail(event));
  $("passwordForm").addEventListener("submit", event => account.updatePassword(event));
  $("interfaceSoundsToggle").addEventListener("change", event => account.updatePreference("interfaceSounds", event.target.checked));
  $("customCursorToggle").addEventListener("change", event => account.updatePreference("customCursor", event.target.checked));
  $("themePreferenceSelect").addEventListener("change", event => account.updatePreference("theme", event.target.value));
  $("typographyPreferenceSelect").addEventListener("change", event => account.updatePreference("typography", event.target.value));
  $("cursorStyleSelect").addEventListener("change", event => account.updatePreference("cursorStyle", event.target.value));
  $("showEmailFormBtn").addEventListener("click", () => account.showEmailForm());
  $("cancelEmailChangeBtn").addEventListener("click", () => account.hideEmailForm());

  const signOut = async () => {
    const { error } = await getSupabaseClient().auth.signOut();
    if (error) toast(error.message);
    else appController.showAuth("You have signed out.");
  };

  $("signOutMenuBtn").addEventListener("click", signOut);

  const closeUserMenu = () => {
    $("userMenuDropdown").hidden = true;
    $("userMenuToggle").setAttribute("aria-expanded", "false");
  };

  $("userMenuToggle").addEventListener("click", () => {
    const isOpening = $("userMenuDropdown").hidden;
    $("userMenuDropdown").hidden = !isOpening;
    $("userMenuToggle").setAttribute("aria-expanded", String(isOpening));
  });

  document.addEventListener("click", event => {
    if (!event.target.closest("#userMenu")) closeUserMenu();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeUserMenu();
  });

  $("addBookBtn").addEventListener("click", openAddBookChooser);
  $("emptyAddBtn").addEventListener("click", openAddBookChooser);
  $("closeAddBookChoice").addEventListener("click", () => $("addBookChoiceDialog").close());
  $("bookshelfImportBack").addEventListener("click", () => {
    bookshelfImport.close();
    openAddBookChooser();
  });
  $("chooseIsbnScanBtn").addEventListener("click", () => {
    $("addBookChoiceDialog").close();
    isbnScanner.open();
  });
  $("chooseManualBookBtn").addEventListener("click", () => {
    $("addBookChoiceDialog").close();
    openBookForm();
  });
  $("choosePhotoImportBtn").addEventListener("click", () => {
    $("addBookChoiceDialog").close();
    bookshelfImport.open();
  });
  $("addBookChoiceDialog").addEventListener("click", event => {
    if (event.target === $("addBookChoiceDialog")) $("addBookChoiceDialog").close();
  });
  $("closeDialog").addEventListener("click", () => bookForm.closeDialog());
  $("cancelDialog").addEventListener("click", () => bookForm.closeDialog());

  $("bookForm").addEventListener("submit", event => bookForm.saveBook(event));
  $("statusFilter").addEventListener("change", render);
  $("genreFilter").addEventListener("change", render);
  $("exportBtn").addEventListener("click", exportJson);

  $("libraryPage").addEventListener("click", event => {
    const clear = event.target.closest("[data-clear-quick-filter]");
    if (clear) {
      libraryView.clearQuickFilter();
      return;
    }

    const trigger = event.target.closest("[data-quick-filter]");
    if (trigger) {
      libraryView.toggleQuickFilter(trigger.dataset.quickFilter);
    }
  });

  document.querySelectorAll("[data-app-page-link]").forEach(link => {
    link.addEventListener("click", event => {
      event.preventDefault();
      navigation.setActivePage(link.dataset.appPageLink);
      closeUserMenu();
    });
  });

  document.querySelectorAll("[data-library-view]").forEach(trigger => {
    trigger.addEventListener("click", () => {
      const changed = libraryView.setView(trigger.dataset.libraryView);
      if (!changed) return;

      document.querySelectorAll("[data-library-view]").forEach(option => {
        const active = option.dataset.libraryView === libraryView.getActiveView();
        option.classList.toggle("is-active", active);
        option.setAttribute("aria-pressed", String(active));
      });
    });
  });

  document.querySelectorAll("[data-clear-quick-filter]").forEach(button => {
    button.addEventListener("click", () => libraryView.clearQuickFilter());
  });

  $("clearAllFilters").addEventListener("click", () => libraryView.clearAllFilters());

  $("libraryContent").addEventListener("click", event => {
    const edit = event.target.closest("[data-edit]")?.dataset.edit;
    const del = event.target.closest("[data-delete]")?.dataset.delete;

    if (edit) {
      event.stopPropagation();
      openBookForm(getBooks().find(book => book.id === edit));
    } else if (del) {
      event.stopPropagation();
      deleteBook(del);
    } else {
      const item = event.target.closest("[data-row-id]");
      if (item) {
        const book = getBooks().find(book => book.id === item.dataset.rowId);
        if (book) openBookDetails(book);
      }
    }
  });

  $("libraryContent").addEventListener("keydown", event => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches("[data-row-id]")) {
      event.preventDefault();
      const book = getBooks().find(item => item.id === event.target.dataset.rowId);
      if (book) openBookDetails(book);
    }
  });

  $("detailCloseBtn").addEventListener("click", bookDetails.closeDetails);
  $("detailEditBtn").addEventListener("click", () => {
    const book = getBooks().find(item => item.id === getActiveDetailBookId());
    interaction.suppressNextDialogClose();
    bookDetails.closeDetails();
    if (book) openBookForm(book);
  });

  $("detailPrevBtn").addEventListener("click", () => bookDetails.moveDetail(-1));
  $("detailNextBtn").addEventListener("click", () => bookDetails.moveDetail(1));
  $("detailRefreshBtn").addEventListener("click", bookDetails.refreshBookDetails);

  $("detailsDialog").addEventListener("click", event => {
    const tab = event.target.closest("[data-details-tab]");
    if (tab) {
      const selected = tab.dataset.detailsTab;
      $("detailsDialog").querySelectorAll("[data-details-tab]").forEach(button => {
        const active = button.dataset.detailsTab === selected;
        button.setAttribute("aria-selected", String(active));
        button.tabIndex = active ? 0 : -1;
      });
      $("detailsDialog").querySelectorAll(".details-tab-panel").forEach(panel => {
        panel.hidden = panel.id !== `detailsPanel${selected[0].toUpperCase()}${selected.slice(1)}`;
      });
      return;
    }

    if (event.target.closest("[data-apply-classification]")) {
      bookDetails.applyClassificationSuggestions();
      return;
    }

    const correction = event.target.closest("[data-correction-field]");
    if (correction) {
      bookDetails.applyMetadataCorrection(
        correction.dataset.correctionField,
        correction.dataset.correctionValue
      );
      return;
    }

    if (event.target === $("detailsDialog")) bookDetails.closeDetails();
  });
  $("detailsDialog").addEventListener("keydown", event => {
    const current = event.target.closest("[data-details-tab]");
    if (!current) return;
    const tabs = [...$("detailsDialog").querySelectorAll("[data-details-tab]")];
    const index = tabs.indexOf(current);
    let nextIndex = index;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    else return;
    event.preventDefault();
    tabs[nextIndex].click();
    tabs[nextIndex].focus();
  });


  $("historicalReadForm").addEventListener("submit", event => readingController.saveHistoricalRead(event));
  $("historicalReadMonth").addEventListener("change", event => {
    const day = $("historicalReadDay");
    day.disabled = !event.target.value;
    if (!event.target.value) day.value = "";
  });
  $("historicalReadCancelBtn").addEventListener("click", () => $("historicalReadDialog").close());
  $("historicalReadCloseBtn").addEventListener("click", () => $("historicalReadDialog").close());

  $("detailReading").addEventListener("click", event => {
    if (event.target.closest("#addHistoricalReadBtn")) {
      readingController.openHistoricalReadDialog();
      return;
    }
    const removeHistorical = event.target.closest("[data-delete-historical-read]");
    if (removeHistorical) {
      readingController.removeHistoricalRead(removeHistorical.dataset.deleteHistoricalRead);
      return;
    }
    if (event.target.closest("#saveProgressBtn")) {
      readingController.saveReadingProgress();
      return;
    }

    if (event.target.closest("#rereadBookBtn")) {
      readingController.rereadBook();
      return;
    }

    if (event.target.closest("#holdReadingBtn")) {
      readingController.changeReadingState("hold");
      return;
    }

    if (event.target.closest("#resumeReadingBtn")) {
      readingController.changeReadingState("resume");
    }

    if (event.target.closest("#completeReadingBtn")) {
      readingController.completeReading();
      return;
    }
  });

  $("detailMetadata").addEventListener("click", event => {
    const button = event.target.closest("#editOnlinePageCountBtn");
    if (!button) return;

    const book = getBooks().find(item => item.id === getActiveDetailBookId());
    if (!book) return;

    interaction.suppressNextDialogClose();
    bookDetails.closeDetails();
    openBookForm(book, "pages");
  });
}
