console.info("[Grand Library] bookDetailsController.js loaded");

import {
  updateBookIdentity,
  updateBookCatalogueCategories,
  updateBookCataloguePublication,
  updateBookClassification
} from "./data.js";
import { getMetadataIdentitySuggestions, writeMetadataCache } from "./metadata.js";

export function createBookDetailsController({
  $,
  getBooks,
  getVisibleBooks,
  getActiveDetailBookId,
  setActiveDetailBookId,
  coverManager,
  detailUI,
  readingController,
  lookupBookMetadata,
  getSupabaseClient,
  updateBook,
  renderLibrary,
  toast
}) {
  let activeMetadata = null;

  async function persistCatalogueCategories(book, metadata) {
    const categories = [...new Set(
      (metadata?.categories || [])
        .map(category => String(category || "").trim())
        .filter(Boolean)
    )];

    // An empty API result must never erase categories already saved in the library.
    if (!categories.length) return;

    const current = book.catalogue_categories || [];
    if (
      current.length === categories.length &&
      current.every((category, index) => category === categories[index])
    ) {
      return;
    }

    try {
      const { data, error } = await updateBookCatalogueCategories(
        getSupabaseClient(),
        book.id,
        categories
      );
      if (error) throw error;
      if (!data) throw new Error("Catalogue categories were not saved.");

      updateBook(data);
    } catch (error) {
      console.warn("Could not save catalogue categories:", error);
    }
  }


  async function persistCataloguePublication(book, metadata) {
    const publishedDate = String(metadata?.publishedDate || "").trim();
    if (!publishedDate) return;

    const latestBook = getBooks().find(item => item.id === book.id) || book;
    if (latestBook.catalogue_published_date === publishedDate) return;

    try {
      const { data, error } = await updateBookCataloguePublication(
        getSupabaseClient(),
        book.id,
        publishedDate
      );
      if (error) throw error;
      if (!data) throw new Error("Catalogue publication date was not saved.");

      updateBook(data);
      renderLibrary({ preservePage: true });
    } catch (error) {
      console.warn("Could not save catalogue publication date:", error);
    }
  }

  function renderBookIdentity(book) {
    $("detailTitle").textContent = book.title;
    $("detailSubtitle").textContent = [
      book.author,
      book.series,
      book.bookNumber ? `Book ${book.bookNumber}` : ""
    ].filter(Boolean).join(" · ");
    detailUI.renderIdentitySuggestions(book, activeMetadata);
  }

  async function applyMetadataCorrection(field, value) {
    if (!["title", "author"].includes(field)) return;

    const book = getBooks().find(item => item.id === getActiveDetailBookId());
    if (!book || !activeMetadata) return;

    const suggestions = getMetadataIdentitySuggestions(book, activeMetadata);
    if (suggestions[field] !== value) return;

    const button = $(`detailsDialog`).querySelector(
      `[data-correction-field="${field}"]`
    );
    if (button) button.disabled = true;

    try {
      const { data, error } = await updateBookIdentity(
        getSupabaseClient(),
        book.id,
        field,
        value
      );
      if (error) throw error;
      if (!data) throw new Error("The book correction was not saved.");

      updateBook(data);
      writeMetadataCache(data, activeMetadata);
      if (getActiveDetailBookId() === book.id && $("detailsDialog").open) {
        renderBookIdentity(data);
      }
      renderLibrary({ preservePage: true });
      toast(`${field === "title" ? "Title" : "Author"} corrected and saved.`);
    } catch (error) {
      console.warn("Book identity correction failed:", error);
      toast(error.message || "Could not save the correction.");
      if (button) button.disabled = false;
    }
  }

  async function openBookDetails(book) {
    if (!book) return;
    setActiveDetailBookId(book.id);
    activeMetadata = null;
    renderBookIdentity(book);
    $("detailDescription").textContent = "Looking up book information…";
    $("detailSource").textContent = "Searching book catalogues";
    $("detailMetadata").innerHTML = "";
    $("detailCategories").innerHTML = "";
    $("detailExternalLink").hidden = true;
    $("detailExternalLink").removeAttribute("href");

    detailUI.setDetailCover("", book.title);
    detailUI.renderPersonalDetails(book);
    $("detailEditBtn").disabled = false;

    const currentIndex = getVisibleBooks().findIndex(item => item.id === book.id);
    $("detailPrevBtn").disabled = currentIndex <= 0;
    $("detailNextBtn").disabled =
      currentIndex < 0 || currentIndex >= getVisibleBooks().length - 1;
    $("detailRefreshBtn").disabled = false;
    $("detailRefreshBtn").textContent = "↻ Refresh info";
    $("detailsDialog").showModal();

    readingController.loadReadingHistory(book.id);

    const isCurrent = () =>
      $("detailsDialog").open && getActiveDetailBookId() === book.id;

    try {
      const metadata = await lookupBookMetadata(book, false, (updated, fromCache) => {
        coverManager.update(book, updated?.cover);
        if (!isCurrent()) return;
        activeMetadata = updated;
        detailUI.renderOnlineDetails(book, updated);
        detailUI.renderIdentitySuggestions(book, updated);
        if (!fromCache) {
          $("detailSource").textContent =
            `${updated.source} · checking other catalogue…`;
        }
      });

      if (metadata) {
        await persistCatalogueCategories(book, metadata);
        await persistCataloguePublication(book, metadata);
        const suggestedPageCount = Number(metadata.pageCount);
        if (Number.isSafeInteger(suggestedPageCount) && suggestedPageCount > 0) {
          await readingController.saveOnlinePageCount(suggestedPageCount, {
            bookId: book.id,
            onlyIfMissing: true,
            silent: true
          });
        }
      }

      if (isCurrent()) {
        const latestBook = getBooks().find(item => item.id === book.id) || book;
        activeMetadata = metadata;
        detailUI.renderOnlineDetails(latestBook, metadata);
        detailUI.renderIdentitySuggestions(latestBook, metadata);
        if (!metadata) $("detailSource").textContent = "No online match found";
      }
    } catch (error) {
      if (isCurrent()) {
        $("detailSource").textContent = "Catalogue lookup failed";
        $("detailDescription").textContent =
          "We couldn't retrieve online information. Your personal library record is still available below.";
      }
      console.warn("Book metadata lookup failed:", error);
    }
  }

  async function refreshBookDetails() {
    const book = getBooks().find(item => item.id === getActiveDetailBookId());
    if (!book) return;

    const button = $("detailRefreshBtn");
    const isCurrent = () =>
      $("detailsDialog").open && getActiveDetailBookId() === book.id;

    button.disabled = true;
    button.textContent = "Refreshing…";
    $("detailSource").textContent =
      "Fetching fresh information from book catalogues";
    $("detailDescription").textContent = "Refreshing book information…";

    try {
      const metadata = await lookupBookMetadata(book, true, updated => {
        coverManager.update(book, updated?.cover);
        if (isCurrent()) {
          activeMetadata = updated;
          detailUI.renderOnlineDetails(book, updated);
          detailUI.renderIdentitySuggestions(book, updated);
          $("detailSource").textContent =
            `${updated.source} · checking other catalogue…`;
        }
      });

      if (metadata) {
        await persistCatalogueCategories(book, metadata);
        await persistCataloguePublication(book, metadata);
        const suggestedPageCount = Number(metadata.pageCount);
        if (Number.isSafeInteger(suggestedPageCount) && suggestedPageCount > 0) {
          await readingController.saveOnlinePageCount(suggestedPageCount, {
            bookId: book.id,
            onlyIfMissing: true,
            silent: true
          });
        }
      }

      if (isCurrent()) {
        const latestBook = getBooks().find(item => item.id === book.id) || book;
        activeMetadata = metadata;
        detailUI.renderOnlineDetails(latestBook, metadata);
        detailUI.renderIdentitySuggestions(latestBook, metadata);
        if (metadata) toast("Book information refreshed.");
        else {
          $("detailSource").textContent = "No online match found";
          $("detailDescription").textContent =
            "Neither catalogue returned a matching book. Your personal library record is still available below.";
          toast("No online book information was found.");
        }
      }
    } catch (error) {
      if (isCurrent()) {
        $("detailSource").textContent = "Refresh failed";
        $("detailDescription").textContent =
          "We couldn't refresh the online information. Your personal library record is still available below.";
      }
      console.warn("Book metadata refresh failed:", error);
      toast("Could not refresh book information.");
    } finally {
      if (isCurrent()) {
        button.disabled = false;
        button.textContent = "↻ Refresh info";
      }
    }
  }

  async function applyClassificationSuggestions() {
    const book = getBooks().find(item => item.id === getActiveDetailBookId());
    if (!book || !activeMetadata) return;

    const selected = detailUI.getSelectedClassificationSuggestions();
    if (!selected.genre && !selected.subgenres.length && !selected.themes.length) {
      toast("Select at least one classification suggestion first.");
      return;
    }

    const classification = {
      genre: selected.genre || book.genre || "",
      subgenres: [...new Set([...(book.subgenres || []), ...selected.subgenres])],
      themes: [...new Set([...(book.themes || []), ...selected.themes])]
    };

    const button = $("detailClassification").querySelector("[data-apply-classification]");
    if (button) button.disabled = true;

    try {
      const { data, error } = await updateBookClassification(
        getSupabaseClient(),
        book.id,
        classification
      );
      if (error) throw error;
      if (!data) throw new Error("The classification was not saved.");

      updateBook(data);
      detailUI.renderPersonalDetails(data);
      detailUI.renderClassificationSuggestions(data, activeMetadata);
      readingController.loadReadingHistory(book.id);
      renderLibrary({ preservePage: true });
      toast("Classification saved to the shared library.");
    } catch (error) {
      console.warn("Book classification update failed:", error);
      toast(error.message || "Could not save the classification.");
      if (button) button.disabled = false;
    }
  }

  function closeDetails() {
    if ($("detailsDialog").open) $("detailsDialog").close();
    setActiveDetailBookId(null);
  }

  function moveDetail(direction) {
    const visibleBooks = getVisibleBooks();
    const index = visibleBooks.findIndex(
      book => book.id === getActiveDetailBookId()
    );
    const next = visibleBooks[index + direction];
    if (next) openBookDetails(next);
  }

  return {
    openBookDetails,
    refreshBookDetails,
    applyMetadataCorrection,
    applyClassificationSuggestions,
    closeDetails,
    moveDetail
  };
}
