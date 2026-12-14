let supabaseClient;
let books = [];
let settings = {};
let visibleBooks = [];
let activeDetailBookId = null;
let readingHistoryRequest = 0;
const $ = id => document.getElementById(id);
const fields = [
  "title", "author", "series", "bookNumber", "genre",
  "publicationYear", "pages", "pages_read",
  "readingStatus", "ownershipStatus", "purchasePriority",
  "rating", "notes"
];
const statusHues = {
  "Not Started": 105,
  "Currently Reading": 115,
  "Completed": 145,
  "On Hold": 42,
  "DNF": 345,
  "Re-reading": 278,
  "Unknown / Verify": 285
};

// Convert configured hex colours to hue angles; the chip system controls
// lightness, chroma, text, dot and tint centrally in CSS.
function colorToHue(color, fallback=215) {
  const value=String(color||"").trim().replace(/^#/,"");
  const hex=value.length===3?value.split("").map(x=>x+x).join(""):value;
  if(!/^[0-9a-f]{6}$/i.test(hex)) return fallback;
  const r=parseInt(hex.slice(0,2),16)/255,g=parseInt(hex.slice(2,4),16)/255,b=parseInt(hex.slice(4,6),16)/255;
  const max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;
  if(!delta) return fallback;
  let hue=max===r?((g-b)/delta)%6:max===g?(b-r)/delta+2:(r-g)/delta+4;
  return Math.round((hue*60+360)%360);
}

function renderChip(label,hue=215,variant="soft",extraClass="") {
  if(!label) return "";
  return `<span class="chip chip--${variant} ${extraClass}" style="--chip-hue:${Number(hue)||0}"><span class="chip__dot" aria-hidden="true"></span>${escapeHtml(label)}</span>`;
}

function ownershipHue(value) {
  const v=String(value||"").toLowerCase();
  return /not owned|wishlist|want/.test(v)?345:/borrow|loan/.test(v)?210:/unknown|verify/.test(v)?215:145;
}

function priorityHue(value) {
  const v=String(value||"").toLowerCase();
  return /high|urgent|first/.test(v)?8:/medium|normal/.test(v)?42:/low|later/.test(v)?145:215;
}

const WISHLIST_THRESHOLD = 3;

const PRIORITY_SCORES = {
  Low: 1,
  Medium: 3,
  High: 5
};

function isWishlistBook(book) {
  if (book.ownershipStatus !== "Not Owned") return false;

  const priorityScore = PRIORITY_SCORES[book.purchasePriority] ?? 0;
  const manualScore = book.wishlist_override ? 5 : 0;

  return Math.max(priorityScore, manualScore) >= WISHLIST_THRESHOLD;
}

function semanticChipHue(label, type) {
  const value = String(label || "").toLowerCase();

  const rules = {
    subgenre: [
      [280, /fantasy|magic|mythic|fairy|sorcery|sword & sorcery|portal|gaslamp|flintlock|romantasy|gothic/],
      [210, /science fiction|sci-fi|cyberpunk|biopunk|steampunk|dieselpunk|solarpunk|space opera|post-apocalyptic|time travel|first contact/],
      [38, /historical|medieval|renaissance|victorian|regency|ancient world|western/],
      [8, /crime|thriller|noir|detective|mystery|espionage|spy|procedural|whodunit/],
      [340, /romance|romantic/],
      [250, /horror|occult|supernatural|cosmic|folk horror|body horror|slasher/],
      [145, /adventure|survival|exploration|travel|maritime|swashbuckler/],
      [195, /literary|realism|psychological|social realism|bildungsroman|epistolary|experimental/]
    ],

    theme: [
      [75, /politic|royalty|dynast|court intrigue|power|corruption|empire|conquest|leadership|ambition/],
      [280, /magic|dragon|prophecy|mytholog|religion|faith|god|deit|monster|immortal/],
      [210, /science|technology|artificial intelligence|humanity|progress/],
      [340, /romance|love|friendship|loyalty|family|parenthood|belonging|jealousy|forgiveness|betrayal|grief|loss/],
      [8, /revenge|war|violence|oppression|rebellion|revolution|conflict|justice|discrimination|prejudice/],
      [38, /social class|class conflict|colonialism|ancient civilisation|lost knowledge|forbidden knowledge/],
      [145, /nature|environment|survival|resistance|courage|honour|duty|sacrifice|exploration|adventure/],
      [195, /identity|coming of age|self-discovery|morality|good vs evil|redemption|fate|free will|transformation/],
      [250, /death|afterlife|isolation|dream|reality|apocalypse|parallel world|time|memory|obsession/]
    ]
  };

  const matchingRule = (rules[type] || [])
    .find(([, pattern]) => pattern.test(value));

  return matchingRule ? matchingRule[0] : 38;
}

const metadataCachePrefix = "grandLibrary.metadata.v3.";
const metadataRequests = new Map();

let rowCoverObserver = null;
const rowCoverQueue = [];
const rowCoverQueued = new Set();
let activeRowCoverLookups = 0;
const MAX_ROW_COVER_LOOKUPS = 2;

function writeMetadataCache(book,data) { try { localStorage.setItem(metadataKey(book),JSON.stringify({savedAt:Date.now(),data})); } catch {} }
function updateBookRowCover(book, coverUrl) {
  if (!coverUrl) return;

  let url;
  try {
    url = new URL(coverUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") return;
  } catch {
    return;
  }

  const slot = [...$("bookRows").querySelectorAll(".book-cover-slot")]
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

function observeBookRowCovers() {
  if (rowCoverObserver) rowCoverObserver.disconnect();

  const slots = $("bookRows").querySelectorAll(".book-cover-slot");

  if (!("IntersectionObserver" in window)) {
    slots.forEach(queueBookCoverLookup);
    return;
  }

  rowCoverObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      rowCoverObserver.unobserve(entry.target);
      queueBookCoverLookup(entry.target);
    });
  }, { root: null, rootMargin: "120px 0px", threshold: 0 });

  slots.forEach(slot => {
    const book = books.find(item => item.id === slot.dataset.coverId);
    if (!book) return;

    const cached = readMetadataCache(book);

    if (cached) {
      updateBookRowCover(book, cached.cover);
    } else {
      rowCoverObserver.observe(slot);
    }
  });
}

function queueBookCoverLookup(slot) {
  const book = books.find(item => item.id === slot.dataset.coverId);
  if (!book) return;

  const key = metadataKey(book);
  const cached = readMetadataCache(book);

  if (cached) {
    updateBookRowCover(book, cached.cover);
    return;
  }

  if (rowCoverQueued.has(key)) return;

  rowCoverQueued.add(key);
  rowCoverQueue.push(book);
  processRowCoverQueue();
}

function processRowCoverQueue() {
  while (activeRowCoverLookups < MAX_ROW_COVER_LOOKUPS && rowCoverQueue.length) {
    const book = rowCoverQueue.shift();
    const key = metadataKey(book);

    if (!visibleBooks.some(item => item.id === book.id)) {
      rowCoverQueued.delete(key);
      continue;
    }

    activeRowCoverLookups++;

    lookupBookMetadata(book, false, metadata => {
      updateBookRowCover(book, metadata?.cover);
    })
      .then(metadata => updateBookRowCover(book, metadata?.cover))
      .catch(error => console.warn("Row cover lookup failed:", error))
      .finally(() => {
        activeRowCoverLookups--;
        processRowCoverQueue();
      });
  }
}

function escapeHtml(value="") { return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c])); }
function optionsFrom(items) { return (items || []).map(item => typeof item === "string" ? item : item.name); }
function fillSelect(id, items, placeholder="— Select —") { const el=$(id), values=optionsFrom(items); el.innerHTML=`<option value="">${escapeHtml(placeholder)}</option>`+values.map(v=>`<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join(""); }
function fillMulti(id, items) { $(id).innerHTML=optionsFrom(items).map(v=>`<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join(""); }
function selectedValues(id) { return [...$(id).selectedOptions].map(o=>o.value); }
function setSelected(id, values=[]) { const chosen=new Set(values||[]); [...$(id).options].forEach(o=>o.selected=chosen.has(o.value)); }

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

function selectedFilterValues(id) {
  return [...$(id).querySelectorAll('input:checked')]
    .map(input => input.value);
}

function updateFilterSummary(id, label, count) {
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

  render();
}

function toast(message) { const el=$("toast"); el.textContent=message; el.classList.add("show"); clearTimeout(toast.timer); toast.timer=setTimeout(()=>el.classList.remove("show"),2600); }
function showAuth(message="") { $("authPanel").hidden=false; $("libraryApp").hidden=true; $("topActions").hidden=true; $("authMessage").textContent=message; }
function showLibrary(email) { $("authPanel").hidden=true; $("libraryApp").hidden=false; $("topActions").hidden=false; $("signedInAs").textContent=email||"Signed in"; }
async function initialise() {
  const cfg=window.GRAND_LIBRARY_CONFIG||{};
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || cfg.supabaseUrl.includes("YOUR-PROJECT") || cfg.supabaseAnonKey.includes("YOUR_SUPABASE")) { showAuth("Setup is not complete yet. Add your Supabase URL and publishable key to assets/js/config.js."); return; }
  if (!window.supabase) { showAuth("Supabase could not be loaded. Check your internet connection and reload."); return; }
  supabaseClient=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey);
  const {data:{session},error}=await supabaseClient.auth.getSession();
  if (error) { showAuth(error.message); return; }
  if (!session) { showAuth(); return; }
  await enterLibrary(session.user);
  let activeUserId = session.user.id;
  
  supabaseClient.auth.onAuthStateChange((event, newSession) => {
    console.log("[AUTH EVENT]", event);
  
    if (!newSession) {
      activeUserId = null;
      showAuth();
      return;
    }
  
    if (event === "SIGNED_IN" && newSession.user.id !== activeUserId) {
      activeUserId = newSession.user.id;
      enterLibrary(newSession.user);
    }
  });
}
async function enterLibrary(user) { showLibrary(user.email); try { await loadLibrary(); } catch(e) { toast(e.message||"Could not load the library."); } }
async function loadLibrary() {
  const [bookResult,settingsResult]=await Promise.all([
    supabaseClient.from("books").select("*").order("title"),
    supabaseClient.from("library_settings").select("settings").eq("id",1).single()
  ]);
  if(bookResult.error) throw bookResult.error;
  if(settingsResult.error) throw settingsResult.error;
  books=bookResult.data||[]; settings=settingsResult.data.settings||{};
  populateFormOptions(); render();
}

const DORMANT_AFTER_MS = 60 * 24 * 60 * 60 * 1000;

function getEffectiveReadingStatus(book, now = Date.now()) {
  const status = book.readingStatus || "";

  // Only actively reading books can become Dormant.
  if (status !== "Currently Reading") return status;

  // Legacy books without timestamps retain their existing status.
  const lastActivity = book.progress_updated_at || book.reading_started_at;
  if (!lastActivity) return status;

  const timestamp = Date.parse(lastActivity);
  if (!Number.isFinite(timestamp)) return status;

  return now - timestamp >= DORMANT_AFTER_MS
    ? "Dormant"
    : status;
}

function populateFormOptions() {
  fillSelect("genre", settings.genres);
  fillMulti("subgenres", settings.subgenres);
  fillMulti("themes", settings.themes);

  fillSelect("readingStatus", settings.readingStatuses);
  fillSelect("ownershipStatus", settings.ownershipStatuses);
  fillSelect("purchasePriority", settings.priorities);

  fillSelect("statusFilter",[...optionsFrom(settings.readingStatuses), "Dormant"],"All reading statuses");
  fillSelect("genreFilter", settings.genres, "All genres");

  populateFilterOptions("subgenreFilterOptions", settings.subgenres);
  populateFilterOptions("themeFilterOptions", settings.themes);
}
function render() {
  const query = $("searchInput").value.trim().toLowerCase();
  const status = $("statusFilter").value;
  const genre = $("genreFilter").value;

  const selectedSubgenres = selectedFilterValues("subgenreFilterOptions");
  const selectedThemes = selectedFilterValues("themeFilterOptions");

  updateFilterSummary("subgenreFilter", "Subgenres", selectedSubgenres.length);
  updateFilterSummary("themeFilter", "Themes", selectedThemes.length);

  const matchesAny = (bookValues, selectedValues) =>
    !selectedValues.length ||
    selectedValues.some(value => (bookValues || []).includes(value));

  const filtered = books.filter(b => {
    const hay = [
      b.title,
      b.author,
      b.series,
      ...(b.themes || []),
      ...(b.subgenres || [])
    ].join(" ").toLowerCase();

    return (
      (!query || hay.includes(query)) &&
      (!status || getEffectiveReadingStatus(b) === status) &&
      (!genre || b.genre === genre) &&
      matchesAny(b.subgenres, selectedSubgenres) &&
      matchesAny(b.themes, selectedThemes)
    );
  }).sort((a, b) => a.title.localeCompare(b.title));
  $("statTotal").textContent=books.length; $("statCompleted").textContent=books.filter(b=>b.readingStatus==="Completed").length;
  $("statReading").textContent=books.filter(b=>b.readingStatus==="Currently Reading").length;
  $("statWishlist").textContent = books.filter(isWishlistBook).length;
  $("resultCount").textContent=`${filtered.length} ${filtered.length===1?"book":"books"}`;
  $("emptyState").hidden=filtered.length!==0||books.length!==0;
  // After filtering and sorting:
  visibleBooks = filtered;
  if(!filtered.length){
    if(rowCoverObserver) rowCoverObserver.disconnect();
    $("bookRows").innerHTML=books.length?'<tr><td colspan="6" class="empty">No books match those filters.</td></tr>':"";
    return;
  }
  $("bookRows").innerHTML=filtered.map(b=>{
    const genre=(settings.genres||[]).find(x=>x.name===b.genre);
    const genreHue=colorToHue(genre?.color,215);
    const effectiveStatus = getEffectiveReadingStatus(b);
    const statusHue = effectiveStatus === "Dormant"
      ? 215
      : statusHues[effectiveStatus] ?? 215;
    return `<tr data-row-id="${escapeHtml(b.id)}" class="book-row" tabindex="0" aria-label="View details for ${escapeHtml(b.title)}">
      <td>
        <div class="book-cell">
          <div class="book-cover-slot" data-cover-id="${escapeHtml(b.id)}">
            <span class="book-row-cover-placeholder" aria-hidden="true">✧</span>
          </div>
      
          <div class="book-info">
            <div class="book-title">${escapeHtml(b.title)}</div>
            <div class="book-author">${escapeHtml(b.author||"Author not entered")}${b.series?" · "+escapeHtml(b.series):""}</div>
          </div>
        </div>
      </td>
      <td>${b.genre?renderChip(b.genre,genreHue):"—"}</td>
      <td>${effectiveStatus
        ? renderChip(
            effectiveStatus,
            statusHue,
            "soft",
            effectiveStatus === "Currently Reading" ? "chip--reading" : ""
          )
        : "—"}
      </td>
      <td>${b.ownershipStatus?renderChip(b.ownershipStatus,ownershipHue(b.ownershipStatus)):"—"}</td>
      <td>${b.purchasePriority?renderChip(b.purchasePriority,priorityHue(b.purchasePriority)):"—"}</td>
      <td><div class="row-actions"><button class="small-action" data-edit="${escapeHtml(b.id)}" type="button">Edit</button><button class="small-action" data-delete="${escapeHtml(b.id)}" type="button">Delete</button></div></td>
    </tr>`;
  }).join("");

  observeBookRowCovers();
}
function openDialog(book=null) { $("bookForm").reset(); $("bookId").value=book?.id||""; $("dialogTitle").textContent=book?"Edit book":"Add a book"; fields.forEach(id=>$(id).value=book?.[id]??""); $("wishlistOverride").checked = Boolean(book?.wishlist_override); setSelected("subgenres",book?.subgenres||[]);setSelected("themes",book?.themes||[]);$("bookDialog").showModal();$("title").focus(); }
function closeDialog(){ if($("bookDialog").open) $("bookDialog").close(); }
function metadataKey(book) { return metadataCachePrefix+`${book.title||""}|${book.author||""}`.toLowerCase().replace(/\s+/g," ").trim(); }
function readMetadataCache(book) { try { const raw=localStorage.getItem(metadataKey(book)); if(!raw)return null; const item=JSON.parse(raw); return Date.now()-item.savedAt<30*24*60*60*1000?item.data:null; } catch { return null; } }
function writeMetadataCache(book,data) { try { localStorage.setItem(metadataKey(book),JSON.stringify({savedAt:Date.now(),data})); } catch {} }
function normaliseTitle(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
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

  let score = found === wanted ? 10 : (found.includes(wanted) || wanted.includes(found) ? 5 : 0);

  const author = normaliseTitle(book.author);
  if (author && authors.some(a => {
    const candidate = normaliseTitle(a);
    return candidate && (candidate.includes(author) || author.includes(candidate));
  })) {
    score += 3;
  }

  return score;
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

async function fetchGoogleBooks(book) {
  const params = new URLSearchParams({
    q: `intitle:${book.title}${book.author ? ` inauthor:${book.author}` : ""}`,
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

  if (!items.length) return null;

  // Prefer the strongest title/author match. Among equally good matches,
  // prefer an edition that actually includes a description.
  items.sort((a, b) =>
    b.score - a.score ||
    Number(Boolean(cleanDescription(b.info.description))) - Number(Boolean(cleanDescription(a.info.description)))
  );

  const info = items[0].info;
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
  const params = new URLSearchParams({
    title: book.title,
    limit: "20"
  });

  if (book.author) params.set("author", book.author);

  const data = await fetchJsonWithTimeout(`https://openlibrary.org/search.json?${params}`, 9000);
  const docs = (data.docs || [])
    .map(doc => ({
      doc,
      score: scoreMatch(book, doc.title, doc.author_name || [])
    }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  if (!docs.length) return null;

  const doc = docs[0].doc;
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

  if (!merged.categories?.length && second.categories?.length) {
    merged.categories = second.categories;
  }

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
  if (forceRefresh) {
    try { localStorage.removeItem(metadataKey(book)); } catch {}
  } else {
    const cached = readMetadataCache(book);
    if (cached) {
      if (onUpdate) onUpdate(cached, true);
      return cached;
    }
  }

  let result = null;
  let completed = 0;

  // Each catalogue reports its result as soon as it finishes. A failure or
  // timeout in one source cannot hold back a successful result from the other.
  const updateFromSource = (sourceName, promise) => promise
    .then(metadata => {
      if (metadata) {
        result = mergeMetadata(result, metadata);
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
function lookupBookMetadata(book, forceRefresh = false, onUpdate = null) {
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

function detailMeta(label,value) { return value?`<div class="detail-meta-item"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`:""; }
function setDetailCover(url,title) { const image=$("detailCoverImage"),placeholder=$("detailCoverPlaceholder"); if(url){image.src=url;image.alt=`Cover of ${title}`;image.hidden=false;placeholder.hidden=true;image.onerror=()=>{image.hidden=true;placeholder.hidden=false;};}else{image.removeAttribute("src");image.hidden=true;placeholder.hidden=false;} }

function renderPersonalDetails(book) {
  const chipGroup = (label, chips) => {
    if (!chips) return "";

    return `
      <div class="detail-chip-group">
        <span class="detail-chip-group__label">${escapeHtml(label)}</span>
        <div class="detail-chip-group__chips">${chips}</div>
      </div>
    `;
  };

  const genreChip = book.genre
    ? renderChip(book.genre, colorToHue((settings.genres || []).find(x => x.name === book.genre)?.color, 215))
    : "";

  const effectiveStatus = getEffectiveReadingStatus(book);
  
  const statusChip = effectiveStatus
    ? renderChip(
        effectiveStatus,
        effectiveStatus === "Dormant"
          ? 215
          : statusHues[effectiveStatus] ?? 215,
        "soft",
        effectiveStatus === "Currently Reading" ? "chip--reading" : ""
      )
    : "";

  const ownershipChip = book.ownershipStatus
    ? renderChip(book.ownershipStatus, ownershipHue(book.ownershipStatus))
    : "";

  const priorityChip = book.purchasePriority
    ? renderChip(book.purchasePriority, priorityHue(book.purchasePriority))
    : "";

  const subgenreChips = (book.subgenres || [])
    .map(x => renderChip(x, semanticChipHue(x, "subgenre"), "soft", "chip--subgenre"))
    .join("");

  const themeChips = (book.themes || [])
    .map(x => renderChip(x, semanticChipHue(x, "theme"), "soft", "chip--theme"))
    .join("");

  const recordGroups = [
    chipGroup("Genre", genreChip),
    chipGroup("Reading status", statusChip),
    chipGroup("Ownership", ownershipChip),
    chipGroup("Purchase priority", priorityChip),
    chipGroup("Subgenres", subgenreChips),
    chipGroup("Themes", themeChips)
  ].join("");

    const pagesRead = Number(book.pages_read) || 0;
  const totalPages = Number(book.pages);
  const hasTotalPages = Number.isSafeInteger(totalPages) && totalPages > 0;

  const progress = hasTotalPages
    ? Math.min(100, Math.round((pagesRead / totalPages) * 100))
    : 0;

  const isComplete = book.readingStatus === "Completed";
  const isCurrentlyReading = effectiveStatus === "Currently Reading";
  const canComplete = ["Currently Reading", "Dormant", "On Hold"].includes(effectiveStatus);
  const canResume = effectiveStatus === "On Hold" || effectiveStatus === "Dormant";

  $("detailPersonal").innerHTML = `
    <h3>Our library record</h3>

    <div class="detail-chip-groups">
      ${recordGroups}
    </div>

    <div class="detail-meta-grid">
      ${detailMeta("Our rating", book.rating ? `${book.rating} / 5` : "")}
      ${detailMeta("Our edition", hasTotalPages ? `${totalPages} pages` : "")}
    </div>

    <div class="reading-progress ${isComplete ? "is-complete" : ""}">
      <div class="reading-progress__heading">
        <div>
          <span class="detail-chip-group__label">READING PROGRESS</span>
          <strong>${isComplete ? "✓ Completed" : hasTotalPages ? `${progress}%` : "Not calculated"}</strong>
        </div>

        <span class="reading-progress__count">
          ${pagesRead.toLocaleString()}${hasTotalPages ? ` / ${totalPages.toLocaleString()} pages` : " pages read"}
        </span>
      </div>

      <div
        class="reading-progress__track"
        role="progressbar"
        aria-label="Reading progress"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow="${progress}"
      >
        <div class="reading-progress__fill" style="width: ${progress}%"></div>
      </div>

      ${isComplete ? `
        <div class="reading-progress__update">
          <button
            class="button button-complete"
            id="rereadBookBtn"
            type="button"
          >
            Re-read
          </button>
        </div>
      ` : `
        <div class="reading-progress__update">
          <label for="detailPagesRead">Pages read</label>
          <input
            id="detailPagesRead"
            type="number"
            min="0"
            ${hasTotalPages ? `max="${totalPages}"` : ""}
            step="1"
            value="${pagesRead}"
          >
          <button class="button button-primary" id="saveProgressBtn" type="button">
            Update
          </button>
           ${isCurrentlyReading ? `
            <button class="button button-hold" id="holdReadingBtn" type="button">
              <span aria-hidden="true">Ⅱ</span> Put on hold
            </button>
          ` : ""}
          ${canComplete ? `
            <button
              class="button button-complete"
              id="completeReadingBtn"
              type="button"
            >
              <span aria-hidden="true">✓</span>
              Complete
            </button>
          ` : ""}
        </div>
        
        ${canResume ? `
          <div class="reading-progress__update reading-progress__state-action">
            <button class="button button-primary" id="resumeReadingBtn" type="button">
              Resume reading
            </button>
          </div>
        ` : ""}

        ${!hasTotalPages ? `
          <p class="reading-progress__hint">
            Add the page count of your edition to calculate reading progress.
          </p>
        ` : ""}
      `}
    </div>

    <section class="reading-history" id="readingHistory">
      <details class="reading-history__collapse">
        <summary class="reading-history__summary">
          <span class="reading-history__title">Reading history</span>
          <span class="reading-history__count">Loading…</span>
          <span class="reading-history__chevron">⌄</span>
        </summary>
        <div class="reading-history__content">
          <p class="reading-history__empty">Loading reading sessions…</p>
        </div>
      </details>
    </section>

    ${book.notes ? `
      <div class="detail-notes">
        <span>Our notes</span>
        <p>${escapeHtml(book.notes).replace(/\n/g, "<br>")}</p>
      </div>
    ` : ""}
  `;
}

function formatReadingDate(value) {
  if (!value) return "Unknown date";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Unknown date";

  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(date);
}

async function loadReadingHistory(bookId) {
  if (!$("readingHistory")) return;

  // Every new request invalidates any older history request.
  const requestId = ++readingHistoryRequest;

  const { data, error } = await supabaseClient
    .from("reading_sessions")
    .select("id, started_at, completed_at")
    .eq("book_id", bookId)
    .order("started_at", { ascending: true });

  if (
    requestId !== readingHistoryRequest ||
    activeDetailBookId !== bookId ||
    !$("detailsDialog").open
  ) {
    return;
  }

  const container = $("readingHistory");
  if (!container) return;

  const wasOpen = container.querySelector("details")?.open || false;

  if (error) {
    console.error("[READING HISTORY ERROR]", error);

    container.innerHTML = `
      <details class="reading-history__collapse" ${wasOpen ? "open" : ""}>
        <summary class="reading-history__summary">
          <span class="reading-history__title">Reading history</span>
          <span class="reading-history__count">Unavailable</span>
          <span class="reading-history__chevron">⌄</span>
        </summary>
        <div class="reading-history__content">
          <p class="reading-history__empty">
            Reading history couldn't be loaded.
          </p>
        </div>
      </details>
    `;
    return;
  }

  const sessions = data || [];
  const completedCount = sessions.filter(
    session => session.completed_at
  ).length;

  const book = books.find(b => b.id === bookId);
  const totalPages = Number.parseInt(book?.pages, 10);
  const pagesRead = Number.parseInt(book?.pages_read, 10) || 0;
  
  const progressPercent = totalPages > 0
    ? Math.min(100, Math.round((pagesRead / totalPages) * 100))
    : null;

  const sessionEntries = [...sessions].reverse().map((session, index) => {
    const originalIndex = sessions.length - 1 - index;
    const isFirstRead = originalIndex === 0;
    const isActive = !session.completed_at;
  
    const label = isFirstRead
      ? "First read"
      : `Re-read #${originalIndex + 1}`;
  
    const progressLabel = progressPercent !== null
      ? `In progress (${progressPercent}%)`
      : "In progress";
  
    return `
      <article class="reading-history__item ${isActive ? "is-active" : "is-complete"}">
        <strong class="reading-history__label">${label}</strong>
  
        <span class="reading-history__date">
          ${formatReadingDate(session.started_at)}
        </span>
  
        <span class="reading-history__separator">→</span>
  
        <span class="reading-history__date ${isActive ? "is-current" : ""}">
          ${isActive ? progressLabel : formatReadingDate(session.completed_at)}
        </span>
      </article>
    `;
  }).join("");

  container.innerHTML = `
    <details class="reading-history__collapse" ${wasOpen ? "open" : ""}>
      <summary class="reading-history__summary">
        <span class="reading-history__title">Reading history</span>

        <span class="reading-history__count">
          ${completedCount} ${completedCount === 1 ? "completed read" : "completed reads"}
        </span>

        <span class="reading-history__toggle">
          <span class="reading-history__expand">Expand</span>
          <span class="reading-history__hide">Hide</span>
        </span>
      </summary>

      <div class="reading-history__content">
        ${sessions.length
          ? `<div class="reading-history__list">${sessionEntries}</div>`
          : `<p class="reading-history__empty">No reading sessions recorded yet.</p>`
        }
      </div>
    </details>
  `;
}

async function saveOnlinePageCount(pageCount) {
  const book = books.find(b => b.id === activeDetailBookId);
  if (!book) return;

  if (!Number.isSafeInteger(pageCount) || pageCount < 1) {
    toast("Invalid page count.");
    return;
  }

  const pagesRead = Number(book.pages_read) || 0;

  if (pagesRead > pageCount) {
    toast("This page count is lower than your existing reading progress. Update your progress first.");
    return;
  }

  const button = $("useOnlinePageCountBtn");
  if (button) {
    button.disabled = true;
    button.textContent = "Saving…";
  }

  const { data, error } = await supabaseClient
    .from("books")
    .update({ pages: String(pageCount) })
    .eq("id", book.id)
    .select()
    .single();

  if (error) {
    toast(error.message);

    if (button) {
      button.disabled = false;
      button.textContent = "Use this page count";
    }
    return;
  }

  const index = books.findIndex(b => b.id === data.id);
  if (index >= 0) {
    books[index] = data;
  }

  if (activeDetailBookId === data.id && $("detailsDialog").open) {
    renderPersonalDetails(data);
  }

  if (button) {
    button.textContent = "Page count saved";
  }

  toast("Edition page count updated.");
}

async function completeReading() {
  const book = books.find(b => b.id === activeDetailBookId);
  if (!book) return;

  if (!confirm(`Mark "${book.title}" as completed?`)) return;

  const button = $("completeReadingBtn");
  button.disabled = true;
  button.textContent = "Completing…";

  const { data, error } = await supabaseClient.rpc("complete_reading", {
    p_book_id: book.id
  });

  if (error) {
    toast(error.message);

    if (button.isConnected) {
      button.disabled = false;
      button.innerHTML = '<span aria-hidden="true">✓</span> Complete';
    }
    return;
  }

  const index = books.findIndex(b => b.id === data.id);
  if (index >= 0) books[index] = data;

  if (activeDetailBookId === data.id && $("detailsDialog").open) {
    renderPersonalDetails(data);
    loadReadingHistory(data.id);
  }

  render();
  toast("Book completed! Reading session saved.");
}

async function saveReadingProgress() {
  const book = books.find(b => b.id === activeDetailBookId);
  if (!book) return;

  const input = $("detailPagesRead");
  const button = $("saveProgressBtn");
  const enteredPagesRead = Number(input.value);
  const totalPages = Number(book.pages);

  if (!Number.isSafeInteger(enteredPagesRead) || enteredPagesRead < 0) {
    toast("Enter a valid non-negative page number.");
    return;
  }

  const hasTotalPages = Number.isSafeInteger(totalPages) && totalPages > 0;
  const pagesRead = hasTotalPages
    ? Math.min(enteredPagesRead, totalPages)
    : enteredPagesRead;

  button.disabled = true;
  button.textContent = "Saving…";

  const { data, error } = await supabaseClient.rpc("transition_reading", {
    p_book_id: book.id,
    p_action: "progress",
    p_pages_read: pagesRead
  });

  if (error) {    
    console.error("[READING RPC ERROR]", error);
    toast(error.message);

    if (button.isConnected) {
      button.disabled = false;
      button.textContent = "Update";
    }

    return;
  }

  const index = books.findIndex(b => b.id === data.id);
  if (index >= 0) {
    books[index] = data;
  }

  // Refresh both the detail view and the library row/status filters.
  if (activeDetailBookId === data.id && $("detailsDialog").open) {
    renderPersonalDetails(data);
    loadReadingHistory(data.id);
  }

  render();

  toast(data.readingStatus === "Completed"
    ? "Book completed! Reading session saved."
    : "Reading progress updated.");
}

async function changeReadingState(action) {
  const book = books.find(b => b.id === activeDetailBookId);
  if (!book) return;

  const buttonId = action === "hold"
    ? "holdReadingBtn"
    : "resumeReadingBtn";

  const button = $(buttonId);
  if (!button) return;

  const originalText = button.textContent;

  button.disabled = true;
  button.textContent = action === "hold"
    ? "Pausing…"
    : "Resuming…";

  const { data, error } = await supabaseClient.rpc("transition_reading", {
    p_book_id: book.id,
    p_action: action,
    p_pages_read: null
  });

  if (error) {
    console.error("[READING STATE ERROR]", error);
    toast(error.message);

    if (button.isConnected) {
      button.disabled = false;
      button.textContent = originalText;
    }

    return;
  }

  const index = books.findIndex(b => b.id === data.id);
  if (index >= 0) books[index] = data;

  if (activeDetailBookId === data.id && $("detailsDialog").open) {
    renderPersonalDetails(data);
    await loadReadingHistory(data.id);
  }

  render();

  toast(action === "hold"
    ? "Book put on hold."
    : "Reading resumed.");
}

async function rereadBook() {
  const book = books.find(b => b.id === activeDetailBookId);
  if (!book) return;

  const button = $("rereadBookBtn");
  if (!button) return;

  button.disabled = true;
  button.textContent = "Starting…";

  const { data, error } = await supabaseClient.rpc("transition_reading", {
    p_book_id: book.id,
    p_action: "reread",
    p_pages_read: null
  });

  if (error) {
    console.error("[REREAD RPC ERROR]", error);
    toast(error.message);

    if (button.isConnected) {
      button.disabled = false;
      button.textContent = "Re-read";
    }

    return;
  }

  const index = books.findIndex(b => b.id === data.id);
  if (index >= 0) books[index] = data;
  
  if (activeDetailBookId === data.id && $("detailsDialog").open) {
    renderPersonalDetails(data);
    await loadReadingHistory(data.id);
  }
  
  render();
  toast("Re-reading started!");
}

function renderOnlineDetails(book, metadata) {
  if (!metadata) {
    $("detailDescription").textContent="We couldn't find a matching online catalogue entry. Your library record is still available below.";
    $("detailSource").textContent="No online match found";
    setDetailCover("", book.title);
    $("detailMetadata").innerHTML="";
    $("detailCategories").innerHTML="";
    $("detailExternalLink").hidden=true;
    return;
  }
  setDetailCover(metadata.cover,book.title);
  $("detailDescription").textContent=metadata.description||"No synopsis is available from this catalogue.";
  $("detailSource").textContent=`Online information from ${metadata.source}`;
  const onlinePageCount = Number(metadata.pageCount);
  const hasOnlinePageCount =
    Number.isSafeInteger(onlinePageCount) && onlinePageCount > 0;
  
  const pagesMeta = hasOnlinePageCount
    ? `<div class="detail-meta-item">
         <span>Pages</span>
         <div class="detail-meta-value">
           <strong>${escapeHtml(metadata.pageCount)}</strong>
           <button
             type="button"
             id="useOnlinePageCountBtn"
             class="detail-meta-action"
             data-page-count="${onlinePageCount}">
             Use this
           </button>
         </div>
       </div>`
    : detailMeta("Pages", metadata.pageCount);
  
  $("detailMetadata").innerHTML = [
    detailMeta("Publisher", metadata.publisher),
    detailMeta("Publication", metadata.publishedDate),
    pagesMeta,
    detailMeta("Language", metadata.language),
    detailMeta("ISBN", (metadata.identifiers || []).join(" · "))
  ].join("");
    const catalogueChips = (metadata.categories || [])
    .slice(0, 8)
    .map(x => renderChip(x, 38, "soft", "chip--catalogue"))
    .join("");
  
  $("detailCategories").innerHTML = catalogueChips
    ? `<div class="detail-chip-group">
         <span class="detail-chip-group__label">Catalogue categories</span>
         <div class="detail-chip-group__chips">${catalogueChips}</div>
       </div>`
    : "";
  if(metadata.infoLink){$("detailExternalLink").href=metadata.infoLink;$("detailExternalLink").hidden=false;}else{$("detailExternalLink").hidden=true;}
}

async function openBookDetails(book) {
  if(!book)return;
  activeDetailBookId=book.id;
  $("detailTitle").textContent=book.title; $("detailSubtitle").textContent=[book.author,book.series,book.bookNumber?`Book ${book.bookNumber}`:""].filter(Boolean).join(" · ");
  $("detailDescription").textContent="Looking up book information…"; $("detailSource").textContent="Searching book catalogues";
  $("detailMetadata").innerHTML=""; $("detailCategories").innerHTML=""; $("detailExternalLink").hidden=true; $("detailExternalLink").removeAttribute("href");
  setDetailCover("",book.title); renderPersonalDetails(book); $("detailEditBtn").disabled=false;
  const currentIndex=visibleBooks.findIndex(b=>b.id===book.id);
  $("detailPrevBtn").disabled=currentIndex<=0; $("detailNextBtn").disabled=currentIndex<0||currentIndex>=visibleBooks.length-1;
  $("detailRefreshBtn").disabled=false; $("detailRefreshBtn").textContent="↻ Refresh info";
  $("detailsDialog").showModal();

  loadReadingHistory(book.id);

  const isCurrent = () => $("detailsDialog").open && activeDetailBookId===book.id;
  try {
    const metadata = await lookupBookMetadata(book, false, (updated, fromCache) => {
      updateBookRowCover(book, updated?.cover);
      if (!isCurrent()) return;
      renderOnlineDetails(book, updated);
      if (!fromCache) {
        $("detailSource").textContent = `${updated.source} · checking other catalogue…`;
      }
    });

    if (isCurrent()) {
      renderOnlineDetails(book, metadata);
      if (!metadata) {
        $("detailSource").textContent="No online match found";
      }
    }
  } catch(error) {
    if (isCurrent()) {
      $("detailSource").textContent="Catalogue lookup failed";
      $("detailDescription").textContent="We couldn't retrieve online information. Your personal library record is still available below.";
    }
    console.warn("Book metadata lookup failed:",error);
  }
}

async function refreshBookDetails() {
  const book=books.find(b=>b.id===activeDetailBookId);
  if(!book)return;
  const button=$("detailRefreshBtn");
  const isCurrent = () => $("detailsDialog").open && activeDetailBookId===book.id;
  button.disabled=true; button.textContent="Refreshing…";
  $("detailSource").textContent="Fetching fresh information from book catalogues";
  $("detailDescription").textContent="Refreshing book information…";

  try {
    const metadata=await lookupBookMetadata(book,true,(updated)=>{
      updateBookRowCover(book, updated?.cover);
      if(isCurrent()) {
        renderOnlineDetails(book,updated);
        $("detailSource").textContent=`${updated.source} · checking other catalogue…`;
      }
    });

    if(isCurrent()) {
      renderOnlineDetails(book,metadata);
      if(metadata) toast("Book information refreshed.");
      else {
        $("detailSource").textContent="No online match found";
        $("detailDescription").textContent="Neither catalogue returned a matching book. Your personal library record is still available below.";
        toast("No online book information was found.");
      }
    }
  } catch(error) {
    if(isCurrent()) {
      $("detailSource").textContent="Refresh failed";
      $("detailDescription").textContent="We couldn't refresh the online information. Your personal library record is still available below.";
    }
    console.warn("Book metadata refresh failed:",error);
    toast("Could not refresh book information.");
  } finally {
    if(isCurrent()) {
      button.disabled=false;
      button.textContent="↻ Refresh info";
    }
  }
}

function closeDetails(){ if($("detailsDialog").open)$("detailsDialog").close(); activeDetailBookId=null; }
function moveDetail(direction) { const index=visibleBooks.findIndex(b=>b.id===activeDetailBookId), next=visibleBooks[index+direction]; if(next)openBookDetails(next); }
async function saveBook(event) {
  event.preventDefault();

  const book = {};

  fields.forEach(id => {
    const value = $(id).value.trim();

    book[id] = id === "pages_read"
      ? (value === "" ? 0 : Number(value))
      : value;
  });

  book.id = $("bookId").value || undefined;
  book.subgenres = selectedValues("subgenres");
  book.themes = selectedValues("themes");
  book.wishlist_override = $("wishlistOverride").checked;

  const totalPages = Number(book.pages);

  if (!Number.isSafeInteger(book.pages_read) || book.pages_read < 0) {
    toast("Pages read must be a non-negative whole number.");
    return;
  }

  if (book.pages && (!Number.isSafeInteger(totalPages) || totalPages < 1)) {
    toast("Total pages must be a positive whole number.");
    return;
  }

  if (book.pages && book.pages_read > totalPages) {
    toast("Pages read cannot exceed the total page count.");
    return;
  }

  const { data, error } = await supabaseClient
    .from("books")
    .upsert(book)
    .select()
    .single();

  if (error) {
    toast(error.message);
    return;
  }

  const i = books.findIndex(x => x.id === data.id);

  if (i >= 0) books[i] = data;
  else books.push(data);

  closeDialog();
  render();
  toast("Book saved to the shared library.");
}
async function deleteBook(id) { const b=books.find(x=>x.id===id);if(!b||!confirm(`Remove “${b.title}” from the library?`))return;const {error}=await supabaseClient.from("books").delete().eq("id",id);if(error){toast(error.message);return;}books=books.filter(x=>x.id!==id);render();toast("Book removed."); }
function exportJson(){const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),books,settings},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="grand-library-backup.json";a.click();URL.revokeObjectURL(url);toast("Library backup exported.");}

$("loginForm").addEventListener("submit",async e=>{e.preventDefault();if(!supabaseClient){$("authMessage").textContent="Supabase setup is not configured yet.";return;}$("authMessage").textContent="Signing in…";const {data,error}=await supabaseClient.auth.signInWithPassword({email:$("loginEmail").value.trim(),password:$("loginPassword").value});if(error){$("authMessage").textContent=error.message;return;}await enterLibrary(data.user);});
$("signOutBtn").addEventListener("click",async()=>{const {error}=await supabaseClient.auth.signOut();if(error)toast(error.message);else showAuth("You have signed out.");});
$("addBookBtn").addEventListener("click",()=>openDialog());$("emptyAddBtn").addEventListener("click",()=>openDialog());$("closeDialog").addEventListener("click",closeDialog);$("cancelDialog").addEventListener("click",closeDialog);
$("bookForm").addEventListener("submit",saveBook);$("searchInput").addEventListener("input",render);$("statusFilter").addEventListener("change",render);$("genreFilter").addEventListener("change",render);$("exportBtn").addEventListener("click",exportJson);
$("bookRows").addEventListener("click",e=>{const edit=e.target.closest("[data-edit]")?.dataset.edit,del=e.target.closest("[data-delete]")?.dataset.delete;if(edit){e.stopPropagation();openDialog(books.find(b=>b.id===edit));}else if(del){e.stopPropagation();deleteBook(del);}else{const row=e.target.closest("[data-row-id]");if(row){const book=books.find(b=>b.id===row.dataset.rowId);if(book)openBookDetails(book);}}});
$("bookRows").addEventListener("keydown",e=>{if((e.key==="Enter"||e.key===" ")&&e.target.matches("[data-row-id]")){e.preventDefault();const book=books.find(b=>b.id===e.target.dataset.rowId);if(book)openBookDetails(book);}});
$("detailCloseBtn").addEventListener("click",closeDetails);$("detailEditBtn").addEventListener("click",()=>{const book=books.find(b=>b.id===activeDetailBookId);closeDetails();if(book)openDialog(book);});
$("detailPrevBtn").addEventListener("click",()=>moveDetail(-1));$("detailNextBtn").addEventListener("click",()=>moveDetail(1));$("detailRefreshBtn").addEventListener("click",refreshBookDetails);
$("detailsDialog").addEventListener("click",e=>{if(e.target===$("detailsDialog"))closeDetails();});
$("subgenreFilter").addEventListener("change", render);
$("themeFilter").addEventListener("change", render);
$("toolbar").addEventListener("click", clearMultiFilter);
$("detailPersonal").addEventListener("click", e => {
  if (e.target.closest("#saveProgressBtn")) {
    saveReadingProgress();
    return;
  }

  if (e.target.closest("#rereadBookBtn")) {
    rereadBook();
    return;
  }

  if (e.target.closest("#holdReadingBtn")) {
    changeReadingState("hold");
    return;
  }

  if (e.target.closest("#resumeReadingBtn")) {
    changeReadingState("resume");
  }
  if (e.target.closest("#completeReadingBtn")) {
    completeReading();
    return;
  }
});
$("detailMetadata").addEventListener("click", e => {
  const button = e.target.closest("#useOnlinePageCountBtn");
  if (button) {
    saveOnlinePageCount(Number(button.dataset.pageCount));
  }
});
initialise();
