console.info("[Grand Library] covers.js loaded");

export function createCoverManager({
  getBooks,
  getVisibleBooks,
  metadataKey,
  readMetadataCache,
  lookupBookMetadata
}) {
  let coverObserver = null;
  const coverQueue = [];
  const coverQueued = new Set();
  let activeLookups = 0;
  const MAX_CONCURRENT_LOOKUPS = 2;

  function update(book, coverUrl) {
    if (!coverUrl) return;

    let url;
    try {
      url = new URL(coverUrl);
      if (url.protocol !== "https:" && url.protocol !== "http:") return;
    } catch {
      return;
    }

    const slots = [...document.querySelectorAll(".book-cover-slot")]
      .filter(element => element.dataset.coverId === String(book.id));

    slots.forEach(slot => {
      const image = document.createElement("img");
      image.className = "book-cover-image";
      image.alt = `Cover of ${book.title}`;
      image.loading = "lazy";
      image.decoding = "async";

      image.onerror = () => {
        if (image.isConnected && slot.contains(image)) {
          const placeholder = document.createElement("span");
          placeholder.className = "book-cover-placeholder";
          placeholder.setAttribute("aria-hidden", "true");
          placeholder.textContent = "✧";
          slot.replaceChildren(placeholder);
        }
      };

      image.src = url.href;
      slot.replaceChildren(image);
    });
  }

  function queueLookup(slot) {
    const book = getBooks().find(item => String(item.id) === slot.dataset.coverId);
    if (!book) return;

    const key = metadataKey(book);
    const cached = readMetadataCache(book);

    if (cached) {
      update(book, cached.cover);
      return;
    }

    if (coverQueued.has(key)) return;

    coverQueued.add(key);
    coverQueue.push(book);
    processQueue();
  }

  function processQueue() {
    while (activeLookups < MAX_CONCURRENT_LOOKUPS && coverQueue.length) {
      const book = coverQueue.shift();
      const key = metadataKey(book);

      if (!getVisibleBooks().some(item => item.id === book.id)) {
        coverQueued.delete(key);
        continue;
      }

      activeLookups++;

      lookupBookMetadata(book, false, metadata => {
        update(book, metadata?.cover);
      })
        .then(metadata => update(book, metadata?.cover))
        .catch(error => console.warn("Book cover lookup failed:", error))
        .finally(() => {
          activeLookups--;
          coverQueued.delete(key);
          processQueue();
        });
    }
  }

  function observe(container = document) {
    if (coverObserver) {
      coverObserver.disconnect();
      coverObserver = null;
    }

    const slots = container.querySelectorAll(".book-cover-slot");

    if (!("IntersectionObserver" in window)) {
      slots.forEach(queueLookup);
      return;
    }

    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        queueLookup(entry.target);
      });
    }, { root: null, rootMargin: "120px 0px", threshold: 0 });

    coverObserver = observer;

    slots.forEach(slot => {
      const book = getBooks().find(item => String(item.id) === slot.dataset.coverId);
      if (!book) return;

      const cached = readMetadataCache(book);

      if (cached) {
        update(book, cached.cover);
      } else {
        coverObserver.observe(slot);
      }
    });
  }

  function disconnect() {
    if (coverObserver) {
      coverObserver.disconnect();
      coverObserver = null;
    }
  }

  return { observe, update, disconnect };
}
