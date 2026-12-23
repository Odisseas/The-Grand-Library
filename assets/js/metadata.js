console.info("[Grand Library] metadata.js loaded");

const metadataCachePrefix = "grandLibrary.metadata.v3.";
const metadataRequests = new Map();
export function metadataKey(book) { return metadataCachePrefix+`${book.title||""}|${book.author||""}`.toLowerCase().replace(/\s+/g," ").trim(); }
export function readMetadataCache(book) { try { const raw=localStorage.getItem(metadataKey(book)); if(!raw)return null; const item=JSON.parse(raw); return Date.now()-item.savedAt<30*24*60*60*1000?item.data:null; } catch { return null; } }
export function writeMetadataCache(book,data) { try { localStorage.setItem(metadataKey(book),JSON.stringify({savedAt:Date.now(),data})); } catch {} }
function normaliseTitle(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function getMetadataIdentitySuggestions(book, metadata) {
  if (!book || !metadata) return {};

  const normaliseIdentity = value => String(value || "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

  const editDistance = (left, right) => {
    const previous = Array.from({ length: right.length + 1 }, (_, i) => i);

    for (let i = 1; i <= left.length; i++) {
      let diagonal = previous[0];
      previous[0] = i;

      for (let j = 1; j <= right.length; j++) {
        const above = previous[j];
        previous[j] = Math.min(
          previous[j] + 1,
          previous[j - 1] + 1,
          diagonal + (left[i - 1] === right[j - 1] ? 0 : 1)
        );
        diagonal = above;
      }
    }

    return previous[right.length];
  };

  // Damerau-Levenshtein variant: count one adjacent character swap
  // (for example, "hrebert" -> "herbert") as a single typo.
  const authorEditDistance = (left, right) => {
    const rows = left.length + 1;
    const columns = right.length + 1;
    const matrix = Array.from({ length: rows }, () =>
      Array(columns).fill(0)
    );

    for (let i = 0; i < rows; i++) matrix[i][0] = i;
    for (let j = 0; j < columns; j++) matrix[0][j] = j;

    for (let i = 1; i < rows; i++) {
      for (let j = 1; j < columns; j++) {
        const cost = left[i - 1] === right[j - 1] ? 0 : 1;

        matrix[i][j] = Math.min(
          matrix[i - 1][j] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j - 1] + cost
        );

        if (
          i > 1 &&
          j > 1 &&
          left[i - 1] === right[j - 2] &&
          left[i - 2] === right[j - 1]
        ) {
          matrix[i][j] = Math.min(
            matrix[i][j],
            matrix[i - 2][j - 2] + 1
          );
        }
      }
    }

    return matrix[left.length][right.length];
  };

  const titleWithoutArticle = value =>
    value.replace(/^(the|a|an)\s+/, "");

  const currentTitle = normaliseIdentity(book.title);
  const suggestedTitle = normaliseIdentity(metadata.title);
  const currentAuthor = normaliseIdentity(book.author);
  const metadataAuthors = (metadata.authors || [])
    .map(normaliseIdentity)
    .filter(Boolean);

  const authorMatches = Boolean(
    currentAuthor && metadataAuthors.includes(currentAuthor)
  );

  const suggestions = {};
  const displayTitle = String(metadata.title || "").trim();

  if (currentTitle && suggestedTitle && displayTitle && book.title !== displayTitle) {
    const currentComparable = titleWithoutArticle(currentTitle);
    const suggestedComparable = titleWithoutArticle(suggestedTitle);
    const distance = editDistance(currentComparable, suggestedComparable);
    const longestLength = Math.max(currentComparable.length, suggestedComparable.length);
    const similarity = longestLength
      ? 1 - distance / longestLength
      : 0;

    const exactFormattingMatch = currentTitle === suggestedTitle;
    const confidentSpellingMatch =
      authorMatches &&
      longestLength >= 6 &&
      distance <= 2 &&
      similarity >= 0.88;

    if (exactFormattingMatch || confidentSpellingMatch) {
      suggestions.title = displayTitle;
    }
  }

  const currentAuthorDisplay = String(book.author || "").trim();
  const currentAuthorNormalised = normaliseIdentity(currentAuthorDisplay);
  const matchingAuthor = (metadata.authors || [])
    .map(author => String(author || "").trim())
    .find(author => {
      if (!author || author === currentAuthorDisplay) return false;

      const candidate = normaliseIdentity(author);
      if (!candidate) return false;

      // Preserve exact identity matches, including punctuation/spacing differences.
      if (candidate === currentAuthorNormalised) return true;

      const enteredWords = currentAuthorNormalised.split(/\s+/).filter(Boolean);
      const candidateWords = candidate.split(/\s+/).filter(Boolean);

      // A single entered surname may be expanded to the full catalogue name.
      // Require an exact final-token match to avoid loose partial-name guesses.
      if (
        enteredWords.length === 1 &&
        candidateWords.length > 1 &&
        candidateWords[candidateWords.length - 1] === enteredWords[0]
      ) {
        return true;
      }

      // For a full name, allow small spelling mistakes anywhere in the name.
      // Keep the number of name components fixed so initials/extra names are
      // not guessed, and cap the total edit distance to avoid loose matches.
      if (
        enteredWords.length >= 2 &&
        enteredWords.length === candidateWords.length
      ) {
        let totalDistance = 0;

        for (let index = 0; index < enteredWords.length; index++) {
          const enteredWord = enteredWords[index];
          const candidateWord = candidateWords[index];

          if (enteredWord === candidateWord) continue;

          // Do not fuzzy-match initials or very short name components.
          if (enteredWord.length < 4 || candidateWord.length < 4) {
            return false;
          }

          const distance = authorEditDistance(enteredWord, candidateWord);
          if (distance > 1) return false;

          totalDistance += distance;
          if (totalDistance > 2) return false;
        }

        return totalDistance > 0;
      }

      return false;
    });

  if (matchingAuthor) suggestions.author = matchingAuthor;

  return suggestions;
}

function cleanDescription(value) {
  const raw = typeof value === "string"
    ? value
    : (value && typeof value.value === "string"
      ? value.value
      : Array.isArray(value) ? value.join("\n") : "");

  return raw
    // Convert common HTML paragraph breaks before removing any remaining tags.
    .replace(/<\/(p|div|li|h[1-6])\s*>/gi, "\n\n")
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    // Markdown images and links: retain their readable labels, not the URLs.
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s*/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*_]{3,}\s*$/gm, "")
    .replace(/^\s*[-+*]\s+/gm, "• ")
    .replace(/^\s*\d+[.)]\s+/gm, "• ")
    .replace(/```[\s\S]*?```/g, match => match.replace(/```/g, ""))
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*(.*?)\*\*/gs, "$1")
    .replace(/__(.*?)__/gs, "$1")
    .replace(/\*(.*?)\*/gs, "$1")
    .replace(/_(.*?)_/gs, "$1")
    .replace(/~~(.*?)~~/gs, "$1")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function scoreMatch(book, title, authors = []) {
  const wanted = normaliseTitle(book.title);
  const found = normaliseTitle(title);
  if (!wanted || !found) return 0;

  // Do not match recordings, soundtracks, study guides or other companion
  // products merely because their titles contain the name of the book.
  const nonBookProduct = /\b(recordings?|soundtracks?|audiobooks?|audio books?|study guides?|companions?|summaries|book summaries)\b/i;
  if (nonBookProduct.test(found)) return 0;

  const author = normaliseTitle(book.author);
  const authorMatches = !author || authors.some(name => {
    const candidate = normaliseTitle(name);
    return candidate && (candidate === author ||
      candidate.includes(author) || author.includes(candidate));
  });

  // When the scanned book has an author, require the catalogue record to
  // agree. A title-only fallback search is useful for discovery, but must
  // never make an unrelated author/product acceptable.
  if (!authorMatches) return 0;

  if (found === wanted) return author ? 13 : 10;

  // Permit a modest subtitle/edition suffix only when the author also agrees.
  // Reject broad substring matches where the catalogue title is substantially
  // longer or shorter than the title read from the physical book.
  const containsTitle = found.includes(wanted) || wanted.includes(found);
  const lengthRatio = Math.min(found.length, wanted.length) / Math.max(found.length, wanted.length);
  if (containsTitle && authorMatches && lengthRatio >= 0.72) {
    return author ? 8 : 5;
  }

  return 0;
}

async function fetchJsonWithTimeout(url, timeoutMs = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function normaliseIsbn(value) {
  return String(value || "").replace(/[^0-9X]/gi, "").toUpperCase();
}

function isValidIsbn13(value) {
  if (!/^97[89]\d{10}$/.test(value)) return false;
  const sum = value.slice(0, 12).split("").reduce((total, digit, index) =>
    total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === Number(value[12]);
}

function isValidIsbn10(value) {
  if (!/^\d{9}[\dX]$/.test(value)) return false;
  const sum = value.split("").reduce((total, digit, index) =>
    total + (digit === "X" ? 10 : Number(digit)) * (10 - index), 0);
  return sum % 11 === 0;
}

function canonicalIsbn(value) {
  if (value.length !== 10) return value;
  const base = `978${value.slice(0, 9)}`;
  const sum = base.split("").reduce((total, digit, index) =>
    total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return base + String((10 - (sum % 10)) % 10);
}

function isbnIdentifierMatches(value, isbn) {
  const candidate = normaliseIsbn(value);
  return candidate === isbn ||
    (isValidIsbn10(candidate) && canonicalIsbn(candidate) === isbn);
}

function googleIsbnMatches(info, isbn) {
  return (info.industryIdentifiers || []).some(item =>
    isbnIdentifierMatches(item.identifier, isbn)
  );
}

function openLibraryIsbnMatches(doc, isbn) {
  return (doc.isbn || []).some(value => isbnIdentifierMatches(value, isbn));
}

// ISBN lookups are edition-specific: accept only records that explicitly
// contain the requested identifier, never a title-similarity substitute.
export async function lookupBookByIsbn(value) {
  let isbn = normaliseIsbn(value);
  if (!isValidIsbn13(isbn) && !isValidIsbn10(isbn)) {
    throw new Error("Enter a valid ISBN-10 or ISBN-13.");
  }
  isbn = canonicalIsbn(isbn);

  const googleSearch = async () => {
    const params = new URLSearchParams({ q: `isbn:${isbn}`, maxResults: "10", printType: "books" });
    const cfg = window.GRAND_LIBRARY_CONFIG || {};
    if (cfg.googleBooksApiKey) params.set("key", cfg.googleBooksApiKey.trim());
    const data = await fetchJsonWithTimeout(`https://www.googleapis.com/books/v1/volumes?${params}`, 9000);
    const match = (data.items || []).map(item => item.volumeInfo || {})
      .find(info => googleIsbnMatches(info, isbn));
    return match ? {
      source: "Google Books",
      title: match.title || "",
      subtitle: match.subtitle || "",
      authors: match.authors || [],
      description: cleanDescription(match.description),
      publisher: match.publisher || "",
      publishedDate: match.publishedDate || "",
      pageCount: match.pageCount || "",
      categories: match.categories || [],
      language: match.language || "",
      identifiers: (match.industryIdentifiers || []).map(item => `${item.type}: ${item.identifier}`),
      cover: (match.imageLinks?.thumbnail || match.imageLinks?.smallThumbnail || "").replace(/^http:/, "https:"),
      infoLink: match.infoLink || "",
      isbn
    } : null;
  };

  const openLibrarySearch = async () => {
    const params = new URLSearchParams({ isbn, limit: "10" });
    const data = await fetchJsonWithTimeout(`https://openlibrary.org/search.json?${params}`, 9000);
    const doc = (data.docs || []).find(item => openLibraryIsbnMatches(item, isbn));
    if (!doc) return null;
    return {
      source: "Open Library",
      title: doc.title || "",
      authors: doc.author_name || [],
      description: cleanDescription(doc.first_sentence),
      publisher: (doc.publisher || []).slice(0, 3).join(", "),
      publishedDate: doc.first_publish_year ? String(doc.first_publish_year) : "",
      pageCount: doc.number_of_pages_median || "",
      categories: (doc.subject || []).slice(0, 8),
      language: (doc.language || []).slice(0, 3).join(", "),
      identifiers: (doc.isbn || []).slice(0, 3).map(item => `ISBN: ${item}`),
      cover: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : "",
      infoLink: doc.key ? `https://openlibrary.org${doc.key}` : "",
      isbn
    };
  };

  const providers = [
    { name: "Google Books", lookup: googleSearch },
    { name: "Open Library", lookup: openLibrarySearch }
  ];
  const results = await Promise.allSettled(
    providers.map(async provider => ({
      source: provider.name,
      metadata: await provider.lookup()
    }))
  );
  const matches = results
    .filter(result => result.status === "fulfilled" && result.value.metadata)
    .map(result => result.value);
  const failedProviders = results
    .map((result, index) => result.status === "rejected" ? providers[index].name : "")
    .filter(Boolean);

  if (!matches.length) {
    if (failedProviders.length) {
      throw new Error(`Catalogue lookup failed for: ${failedProviders.join(", ")}.`);
    }
    return null;
  }

  const google = matches.find(item => item.source === "Google Books")?.metadata;
  const openLibrary = matches.find(item => item.source === "Open Library")?.metadata;
  const metadata = google && openLibrary
    ? mergeMetadata(google, openLibrary)
    : (google || openLibrary);

  metadata.lookupProviders = matches.map(item => item.source);
  metadata.lookupWarnings = failedProviders;
  metadata.isbnVerified = true;
  return metadata;
}

async function fetchGoogleBooks(book) {
  async function search(includeAuthor) {
    const params = new URLSearchParams({
      q: `intitle:${book.title}${includeAuthor && book.author ? ` inauthor:${book.author}` : ""}`,
      maxResults: "20",
      printType: "books"
    });

    const cfg = window.GRAND_LIBRARY_CONFIG || {};
    if (cfg.googleBooksApiKey) {
      params.set("key", cfg.googleBooksApiKey.trim());
    }

    const data = await fetchJsonWithTimeout(`https://www.googleapis.com/books/v1/volumes?${params}`, 9000);
    const items = (data.items || [])
      .map(item => ({ item, info: item.volumeInfo || {} }))
      .map(entry => ({
        ...entry,
        score: scoreMatch(book, entry.info.title, entry.info.authors || [])
      }))
      .filter(entry => entry.score > 0);

    items.sort((a, b) =>
      b.score - a.score ||
      Number(Boolean(cleanDescription(b.info.description))) - Number(Boolean(cleanDescription(a.info.description)))
    );

    return items[0]?.info || null;
  }

  // The author is a useful ranking signal, but a typo must not block an
  // otherwise exact title match. Retry with title alone when needed.
  let info = await search(Boolean(book.author));
  if (!info && book.author) info = await search(false);
  if (!info) return null;

  const ids = (info.industryIdentifiers || []).map(x => `${x.type}: ${x.identifier}`);

  return {
    source: "Google Books",
    title: info.title || "",
    subtitle: info.subtitle || "",
    authors: info.authors || [],
    description: cleanDescription(info.description),
    publisher: info.publisher || "",
    publishedDate: info.publishedDate || "",
    pageCount: info.pageCount || "",
    categories: info.categories || [],
    language: info.language || "",
    identifiers: ids,
    cover: (info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || "").replace(/^http:/, "https:"),
    infoLink: info.infoLink || ""
  };
}

async function fetchOpenLibrary(book) {
  async function search(includeAuthor) {
    const params = new URLSearchParams({
      title: book.title,
      limit: "20"
    });

    if (includeAuthor && book.author) params.set("author", book.author);

    const data = await fetchJsonWithTimeout(`https://openlibrary.org/search.json?${params}`, 9000);
    const docs = (data.docs || [])
      .map(doc => ({
        doc,
        score: scoreMatch(book, doc.title, doc.author_name || [])
      }))
      .filter(entry => entry.score > 0)
      .sort((a, b) => b.score - a.score);

    return docs[0]?.doc || null;
  }

  // Retry without the author constraint if a misspelling excluded the record.
  let doc = await search(Boolean(book.author));
  if (!doc && book.author) doc = await search(false);
  if (!doc) return null;

  let description = "";

  // Search results are mainly bibliographic records. The actual synopsis
  // is usually attached to the book's Work record, referenced by doc.key.
  if (doc.key && doc.key.startsWith("/works/")) {
    try {
      const work = await fetchJsonWithTimeout(`https://openlibrary.org${doc.key}.json`, 5000);
      description = cleanDescription(work.description) ||
        cleanDescription(work.first_sentence);
    } catch {
      // Continue with any synopsis included in the search result.
    }
  }

  if (!description) {
    description = cleanDescription(doc.first_sentence);
  }

  return {
    source: "Open Library",
    title: doc.title || "",
    authors: doc.author_name || [],
    description,
    publisher: (doc.publisher || []).slice(0, 3).join(", "),
    publishedDate: doc.first_publish_year ? String(doc.first_publish_year) : "",
    pageCount: doc.number_of_pages_median || "",
    categories: (doc.subject || []).slice(0, 8),
    language: (doc.language || []).slice(0, 3).join(", "),
    identifiers: (doc.isbn || []).slice(0, 3).map(x => `ISBN: ${x}`),
    cover: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : "",
    infoLink: doc.key ? `https://openlibrary.org${doc.key}` : ""
  };
}


function suggestionScore(query, title, authors = []) {
  const wanted = normaliseTitle(query);
  const found = normaliseTitle(title);
  if (!wanted || !found) return 0;
  let score = found === wanted ? 100 : found.startsWith(wanted) ? 75 : found.includes(wanted) ? 55 : wanted.includes(found) ? 35 : 0;
  if (authors.length) score += 2;
  return score;
}

function googleSuggestion(info) {
  const identifiers = (info.industryIdentifiers || []).map(item => `${item.type}: ${item.identifier}`);
  return {
    source: "Google Books",
    title: info.title || "",
    subtitle: info.subtitle || "",
    authors: info.authors || [],
    description: cleanDescription(info.description),
    publisher: info.publisher || "",
    publishedDate: info.publishedDate || "",
    pageCount: info.pageCount || "",
    categories: info.categories || [],
    language: info.language || "",
    identifiers,
    cover: (info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || "").replace(/^http:/, "https:"),
    infoLink: info.infoLink || ""
  };
}

function openLibrarySuggestion(doc) {
  return {
    source: "Open Library",
    title: doc.title || "",
    authors: doc.author_name || [],
    description: cleanDescription(doc.first_sentence),
    publisher: (doc.publisher || []).slice(0, 3).join(", "),
    publishedDate: doc.first_publish_year ? String(doc.first_publish_year) : "",
    pageCount: doc.number_of_pages_median || "",
    categories: (doc.subject || []).slice(0, 8),
    language: (doc.language || []).slice(0, 3).join(", "),
    identifiers: (doc.isbn || []).slice(0, 3).map(value => `ISBN: ${value}`),
    cover: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : "",
    infoLink: doc.key ? `https://openlibrary.org${doc.key}` : ""
  };
}

// Search both catalogues independently. One provider failing must not suppress
// suggestions returned by the other.

function authorSuggestionScore(query, name, popularity = 0) {
  const wanted = normaliseTitle(query), found = normaliseTitle(name);
  if (!wanted || !found) return 0;
  const popularityBoost = Math.min(12, Math.log10(Math.max(1, popularity)) * 3);
  if (found === wanted) return 120 + popularityBoost;
  if (found.startsWith(wanted)) return 100 + popularityBoost;

  const nameParts = found.split(/\s+/);
  // Match a query against any name component, not only the full name.
  // This is the important case for "sanders" -> "Brandon Sanderson".
  if (nameParts.some(part => part.startsWith(wanted))) return 95 + popularityBoost;
  if (found.includes(wanted)) return 80 + popularityBoost;

  // Match a surname even when the query contains a small typo:
  // "sanders" can therefore find "Brandon Sanderson".
  const distance = (left, right) => {
    const row = Array.from({ length: right.length + 1 }, (_, index) => index);
    for (let i = 1; i <= left.length; i++) {
      let diagonal = row[0];
      row[0] = i;
      for (let j = 1; j <= right.length; j++) {
        const above = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1,
          diagonal + (left[i - 1] === right[j - 1] ? 0 : 1));
        diagonal = above;
      }
    }
    return row[right.length];
  };

  const words = found.split(/\s+/);
  const candidates = words.map(word => distance(wanted, word));
  if (words.length > 1) candidates.push(distance(wanted, found));
  const bestDistance = Math.min(...candidates);
  const maxDistance = wanted.length >= 7 ? 2 : wanted.length >= 5 ? 1 : 0;
  if (bestDistance > maxDistance) return 0;

  // Popularity is a modest tie-breaker, not a replacement for name relevance.
  return Math.max(25, 55 - bestDistance * 10) + popularityBoost;
}

export async function searchAuthorSuggestions(query) {
  const term = String(query || "").trim();
  if (term.length < 2) return [];

  const openLibrarySearch = async () => {
    // Search both the literal term and its prefix form. The latter helps
    // retrieve longer surnames such as "Sanderson" for the input "sanders".
    const queries = [term, `${term}*`];
    const responses = await Promise.allSettled(queries.map(async query => {
      const params = new URLSearchParams({ q: query, limit: "40" });
      return fetchJsonWithTimeout(`https://openlibrary.org/search/authors.json?${params}`, 7000);
    }));

    const authors = new Map();
    responses.forEach(response => {
      if (response.status !== "fulfilled") return;
      (response.value.docs || []).forEach(author => {
        if (!author.name) return;
        const key = normaliseTitle(author.name);
        const existing = authors.get(key);
        if (!existing || (Number(author.work_count) || 0) > (existing.work_count || 0)) {
          authors.set(key, author);
        }
      });
    });

    return [...authors.values()].map(author => ({
      name: author.name || "",
      detail: [
        author.birth_date ? `b. ${author.birth_date}` : "",
        Number.isFinite(author.work_count) ? `${author.work_count} works` : "",
        author.top_work ? `Known for ${author.top_work}` : ""
      ].filter(Boolean).join(" · "),
      popularity: Number(author.work_count) || 0,
      source: "Open Library"
    }));
  };

  const googleSearch = async () => {
    const params = new URLSearchParams({ q: `inauthor:${term}`, maxResults: "20", printType: "books", orderBy: "relevance" });
    const cfg = window.GRAND_LIBRARY_CONFIG || {};
    if (cfg.googleBooksApiKey) params.set("key", cfg.googleBooksApiKey.trim());
    const data = await fetchJsonWithTimeout(`https://www.googleapis.com/books/v1/volumes?${params}`, 7000);
    const authors = new Map();
    (data.items || []).forEach(item => {
      const info = item.volumeInfo || {};
      (info.authors || []).forEach(name => {
        if (!name) return;
        const key = normaliseTitle(name);
        const existing = authors.get(key) || { name, titles: new Set() };
        if (info.title) existing.titles.add(info.title);
        authors.set(key, existing);
      });
    });
    return [...authors.values()].map(author => ({
      name: author.name,
      detail: author.titles.size ? `Books include ${[...author.titles].slice(0, 2).join(", ")}` : "",
      popularity: author.titles.size,
      source: "Google Books"
    }));
  };

  const results = await Promise.allSettled([openLibrarySearch(), googleSearch()]);
  const unique = new Map();
  results.forEach(result => {
    if (result.status !== "fulfilled") return;
    result.value.forEach(item => {
      const score = authorSuggestionScore(term, item.name, item.popularity);
      if (!score) return;
      const key = normaliseTitle(item.name), existing = unique.get(key);
      if (!existing) unique.set(key, { ...item, score });
      else unique.set(key, {
        ...existing,
        detail: existing.detail || item.detail,
        source: existing.source === item.source ? existing.source : "Google Books + Open Library",
        popularity: Math.max(existing.popularity || 0, item.popularity || 0),
        score: Math.max(existing.score, score)
      });
    });
  });
  return [...unique.values()].sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name)).slice(0,8);
}

export async function searchBookSuggestions(query, author = "") {
  const term = String(query || "").trim();
  const authorTerm = String(author || "").trim();
  if (term.length < 3) return [];

  const googleSearch = async () => {
    const params = new URLSearchParams({
      q: `intitle:${term}${authorTerm ? ` inauthor:${authorTerm}` : ""}`,
      maxResults: "8",
      printType: "books"
    });
    const cfg = window.GRAND_LIBRARY_CONFIG || {};
    if (cfg.googleBooksApiKey) params.set("key", cfg.googleBooksApiKey.trim());

    const data = await fetchJsonWithTimeout(
      `https://www.googleapis.com/books/v1/volumes?${params}`,
      7000
    );

    return (data.items || []).map(item => googleSuggestion(item.volumeInfo || {}));
  };

  const openLibrarySearch = async () => {
    const params = new URLSearchParams({ title: term, limit: "8" });
    if (authorTerm) params.set("author", authorTerm);
    const data = await fetchJsonWithTimeout(
      `https://openlibrary.org/search.json?${params}`,
      7000
    );
    return (data.docs || []).map(openLibrarySuggestion);
  };

  const results = await Promise.allSettled([googleSearch(), openLibrarySearch()]);
  const candidates = results.flatMap(result =>
    result.status === "fulfilled" ? result.value : []
  ).filter(item => {
    if (!authorTerm) return true;
    const wantedAuthor = normaliseTitle(authorTerm);
    return (item.authors || []).some(name => {
      const foundAuthor = normaliseTitle(name);
      return foundAuthor && (
        foundAuthor === wantedAuthor ||
        foundAuthor.includes(wantedAuthor) ||
        wantedAuthor.includes(foundAuthor)
      );
    });
  });

  const unique = new Map();
  candidates.forEach(item => {
    if (!item.title) return;
    const key = `${normaliseTitle(item.title)}|${(item.authors || []).map(normaliseTitle).join(",")}`;
    const existing = unique.get(key);
    if (!existing) {
      unique.set(key, item);
      return;
    }

    // Prefer Google Books' richer edition metadata, while filling gaps from
    // Open Library where possible.
    const preferred = existing.source === "Google Books" ? existing : item;
    const secondary = preferred === existing ? item : existing;
    unique.set(key, mergeMetadata(preferred, secondary));
  });

  return [...unique.values()]
    .map(item => ({
      ...item,
      score: suggestionScore(term, item.title, item.authors)
    }))
    .filter(item => item.score > 0)
    .sort((a, b) =>
      b.score - a.score ||
      Number(Boolean(b.cover)) - Number(Boolean(a.cover)) ||
      Number(Boolean(b.pageCount)) - Number(Boolean(a.pageCount))
    )
    .slice(0, 8);
}

function mergeMetadata(first, second) {
  if (!first) return second;
  if (!second) return first;

  const merged = { ...first };
  const fieldsToFill = [
    "title", "subtitle", "publisher", "publishedDate", "pageCount",
    "language", "cover", "infoLink"
  ];

  fieldsToFill.forEach(field => {
    if (!merged[field] && second[field]) merged[field] = second[field];
  });

  if (!merged.description && second.description) {
    merged.description = second.description;
  }

  if (!merged.authors?.length && second.authors?.length) {
    merged.authors = second.authors;
  }

  merged.categories = [...new Set([
    ...(first.categories || []),
    ...(second.categories || [])
  ].filter(Boolean))];

  if (!merged.identifiers?.length && second.identifiers?.length) {
    merged.identifiers = second.identifiers;
  }

  const sources = [...new Set(
    `${first.source || ""} + ${second.source || ""}`
      .split(" + ")
      .filter(Boolean)
  )];
  merged.source = sources.join(" + ");

  return merged;
}

async function lookupBookMetadataOriginal(book, forceRefresh = false, onUpdate = null) {
  let cachedSuggestion = null;

  if (forceRefresh) {
    try { localStorage.removeItem(metadataKey(book)); } catch {}
  } else {
    const cached = readMetadataCache(book);
    if (cached && !cached.autocompleteOnly) {
      if (onUpdate) onUpdate(cached, true);
      return cached;
    }
    if (cached?.autocompleteOnly) {
      cachedSuggestion = cached;
      if (onUpdate) onUpdate(cached, true);
    }
  }

  let result = cachedSuggestion;
  let completed = 0;

  // Each catalogue reports its result as soon as it finishes. A failure or
  // timeout in one source cannot hold back a successful result from the other.
  const updateFromSource = (sourceName, promise) => promise
    .then(metadata => {
      if (metadata) {
        result = mergeMetadata(result, metadata);
        result.autocompleteOnly = false;
        writeMetadataCache(book, result);
        if (onUpdate) onUpdate(result, false);
      }
      return metadata;
    })
    .catch(error => {
      console.warn(`${sourceName} lookup failed:`, error);
      return null;
    })
    .finally(() => {
      completed += 1;
    });

  const googleTask = updateFromSource("Google Books", fetchGoogleBooks(book));
  const openLibraryTask = updateFromSource("Open Library", fetchOpenLibrary(book));

  await Promise.all([googleTask, openLibraryTask]);

  writeMetadataCache(book, result);
  return result;
}

// Share one metadata request between row covers and the details modal.
export function lookupBookMetadata(book, forceRefresh = false, onUpdate = null) {
  const key = metadataKey(book);
  const existing = metadataRequests.get(key);

  if (existing) {
    if (forceRefresh) {
      return existing.promise.then(() =>
        lookupBookMetadata(book, true, onUpdate)
      );
    }

    if (onUpdate) {
      existing.listeners.add(onUpdate);

      if (existing.latest) {
        try {
          onUpdate(existing.latest, false);
        } catch (error) {
          console.warn("Metadata callback failed:", error);
        }
      }
    }

    return existing.promise;
  }

  const request = {
    listeners: new Set(onUpdate ? [onUpdate] : []),
    latest: null,
    promise: null
  };

  const notify = (metadata, fromCache = false) => {
    request.latest = metadata;

    request.listeners.forEach(listener => {
      try {
        listener(metadata, fromCache);
      } catch (error) {
        console.warn("Metadata callback failed:", error);
      }
    });
  };

  request.promise = lookupBookMetadataOriginal(
    book,
    forceRefresh,
    notify
  );

  metadataRequests.set(key, request);

  const cleanup = () => {
    if (metadataRequests.get(key) === request) {
      metadataRequests.delete(key);
    }
  };

  request.promise.then(cleanup, cleanup);

  return request.promise;
}
