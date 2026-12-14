console.info("[Grand Library] bookDetailsController.js loaded");

export function createBookDetailsController({
  $,
  getBooks,
  getVisibleBooks,
  getActiveDetailBookId,
  setActiveDetailBookId,
  rowCovers,
  detailUI,
  readingController,
  lookupBookMetadata,
  toast
}) {
  async function openBookDetails(book) {
    if (!book) return;
    setActiveDetailBookId(book.id);

    $("detailTitle").textContent = book.title;
    $("detailSubtitle").textContent = [
      book.author,
      book.series,
      book.bookNumber ? `Book ${book.bookNumber}` : ""
    ].filter(Boolean).join(" · ");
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
        rowCovers.update(book, updated?.cover);
        if (!isCurrent()) return;
        detailUI.renderOnlineDetails(book, updated);
        if (!fromCache) {
          $("detailSource").textContent =
            `${updated.source} · checking other catalogue…`;
        }
      });

      if (isCurrent()) {
        detailUI.renderOnlineDetails(book, metadata);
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
        rowCovers.update(book, updated?.cover);
        if (isCurrent()) {
          detailUI.renderOnlineDetails(book, updated);
          $("detailSource").textContent =
            `${updated.source} · checking other catalogue…`;
        }
      });

      if (isCurrent()) {
        detailUI.renderOnlineDetails(book, metadata);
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
    closeDetails,
    moveDetail
  };
}
