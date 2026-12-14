console.info("[Grand Library] covers.js loaded");

export function createRowCoverManager({
  getBooks,
  getVisibleBooks,
  getBookRows,
  metadataKey,
  readMetadataCache,
  lookupBookMetadata
}) {
  let rowCoverObserver = null;
  const rowCoverQueue = [];
  const rowCoverQueued = new Set();
  let activeRowCoverLookups = 0;
  const MAX_ROW_COVER_LOOKUPS = 2;

  function update(book, coverUrl) {
    if (!coverUrl) return;

    let url;
    try {
      url = new URL(coverUrl);
      if (url.protocol !== "https:" && url.protocol !== "http:") return;
    } catch {
      return;
    }

    const slot = [...getBookRows().querySelectorAll(".book-cover-slot")]
      .find(element => element.dataset.coverId === String(book.id));

    if (!slot) return;

    const image = document.createElement("img");
    image.className = "book-row-cover";
    image.alt = `Cover of ${book.title}`;
    image.loading = "lazy";
    image.decoding = "async";

    image.onerror = () => {
      if (image.isConnected && slot.contains(image)) {
        const placeholder = document.createElement("span");
        placeholder.className = "book-row-cover-placeholder";
        placeholder.setAttribute("aria-hidden", "true");
        placeholder.textContent = "✧";
        slot.replaceChildren(placeholder);
      }
    };

    image.src = url.href;
    slot.replaceChildren(image);
  }

  function queueLookup(slot) {
    const book = getBooks().find(item => item.id === slot.dataset.coverId);
    if (!book) return;

    const key = metadataKey(book);
    const cached = readMetadataCache(book);

    if (cached) {
      update(book, cached.cover);
      return;
    }

    if (rowCoverQueued.has(key)) return;

    rowCoverQueued.add(key);
    rowCoverQueue.push(book);
    processQueue();
  }

  function processQueue() {
    while (activeRowCoverLookups < MAX_ROW_COVER_LOOKUPS && rowCoverQueue.length) {
      const book = rowCoverQueue.shift();
      const key = metadataKey(book);

      if (!getVisibleBooks().some(item => item.id === book.id)) {
        rowCoverQueued.delete(key);
        continue;
      }

      activeRowCoverLookups++;

      lookupBookMetadata(book, false, metadata => {
        update(book, metadata?.cover);
      })
        .then(metadata => update(book, metadata?.cover))
        .catch(error => console.warn("Row cover lookup failed:", error))
        .finally(() => {
          activeRowCoverLookups--;
          processQueue();
        });
    }
  }

  function observe() {
    if (rowCoverObserver) rowCoverObserver.disconnect();

    const slots = getBookRows().querySelectorAll(".book-cover-slot");

    if (!("IntersectionObserver" in window)) {
      slots.forEach(queueLookup);
      return;
    }

    rowCoverObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        rowCoverObserver.unobserve(entry.target);
        queueLookup(entry.target);
      });
    }, { root: null, rootMargin: "120px 0px", threshold: 0 });

    slots.forEach(slot => {
      const book = getBooks().find(item => item.id === slot.dataset.coverId);
      if (!book) return;

      const cached = readMetadataCache(book);

      if (cached) {
        update(book, cached.cover);
      } else {
        rowCoverObserver.observe(slot);
      }
    });
  }

  function disconnect() {
    if (rowCoverObserver) rowCoverObserver.disconnect();
  }

  return { observe, update, disconnect };
}
