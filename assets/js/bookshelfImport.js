import { saveBookRecord } from "./data.js";
import { lookupBookMetadata } from "./metadata.js";
import { optionsFrom } from "./utils.js";
import { createSearchableMultiSelect } from "./searchableMultiSelect.js";

export function createBookshelfImportController({
  $,
  getSettings,
  getBooks,
  getSupabaseClient,
  getActiveUserId,
  onSaved,
  renderLibrary,
  toast,
  onOpen = () => {},
  onClose = () => {}
}) {
  const state = {
    photos: [],
    books: [],
    busy: false,
    unknown: [],
    imageNotes: ""
  };

  const acceptedTypes = new Set([
    "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"
  ]);
  const maxFileSize = 13 * 1024 * 1024;
  const maxTotalSize = 13 * 1024 * 1024;
  const maxPhotos = 6;
  const defaultModelId = "gemini-3.8-flash";
  const availableModels = [
    { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (recommended)" },
    { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (alternative)" }
  ];

  function modelStorageName() {
    const userId = getActiveUserId();
    return userId ? `grandLibrary.geminiModel.${userId}` : "";
  }

  function selectedModelId() {
    const selected = $("bookshelfGeminiModel").value;
    return availableModels.some(model => model.id === selected) ? selected : defaultModelId;
  }

  function keyStorageName() {
    const userId = getActiveUserId();
    return userId ? `grandLibrary.geminiApiKey.${userId}` : "";
  }

  function showStage(stage) {
    $("bookshelfImportInputStage").hidden = stage !== "input";
    $("bookshelfImportResults").hidden = stage !== "review";
    $("bookshelfImportSuccess").hidden = stage !== "success";
    $("bookshelfImportBody").scrollTop = 0;
    state.stage = stage;
  }

  function setStatus(message, kind = "") {
    const status = $("bookshelfImportStatus");
    status.textContent = message;
    status.className = "bookshelf-import__status" + (kind ? " is-" + kind : "");
  }

  function setBusy(value) {
    state.busy = value;
    $("bookshelfImportClose").disabled = value;
    $("bookshelfImportBack").disabled = value;
    $("bookshelfImportBackToPhotos").disabled = value;
    $("bookshelfImportAnother").disabled = value;
    $("bookshelfImportDone").disabled = value;
    $("bookshelfImportCameraInput").disabled = value;
    $("bookshelfImportFilesInput").disabled = value;
    $("bookshelfGeminiModel").disabled = value;
    $("bookshelfImportAnalyse").disabled = value || !state.photos.length;
    $("bookshelfImportEnrich").disabled = value || !state.books.length;
    $("bookshelfImportSave").disabled = value || !state.books.some(book => book._selected);
    $("bookshelfImportDialog").classList.toggle("is-busy", value);
  }

  function getImageMimeType(file) {
    const extension = (file.name.split(".").pop() || "").toLowerCase();
    const byExtension = {
      jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
      webp: "image/webp", heic: "image/heic", heif: "image/heif"
    };
    return acceptedTypes.has(file.type) ? file.type : (byExtension[extension] || null);
  }

  function addFiles(fileList) {
    const incoming = [...(fileList || [])];
    if (!incoming.length) return;
    let rejected = 0;

    incoming.forEach(file => {
      const mimeType = getImageMimeType(file);
      if (!mimeType || file.size > maxFileSize || state.photos.length >= maxPhotos) {
        rejected += 1;
        return;
      }
      const duplicateFile = state.photos.some(item =>
        item.file.name === file.name &&
        item.file.size === file.size &&
        item.file.lastModified === file.lastModified
      );
      if (duplicateFile) return;

      const totalSize = state.photos.reduce((sum, item) => sum + item.file.size, 0);
      if (totalSize + file.size > maxTotalSize) {
        rejected += 1;
        return;
      }

      const canPreview = ["image/jpeg", "image/png", "image/webp"].includes(mimeType);
      state.photos.push({
        file,
        mimeType,
        url: canPreview ? URL.createObjectURL(file) : null
      });
    });

    renderPhotos();
    if (rejected) {
      setStatus(`${rejected} photo(s) were skipped. Each photo must be under 13 MB; the combined batch limit is 13 MB and six photos.`, "warning");
    } else if (state.photos.length) {
      setStatus(`${state.photos.length} photo(s) ready for analysis.`, "success");
    }
    $("bookshelfImportAnalyse").disabled = !state.photos.length || state.busy;
  }

  function removePhoto(index) {
    const item = state.photos[index];
    if (item?.url) URL.revokeObjectURL(item.url);
    state.photos.splice(index, 1);
    renderPhotos();
    $("bookshelfImportAnalyse").disabled = !state.photos.length || state.busy;
  }

  function renderPhotos() {
    const host = $("bookshelfImportPhotos");
    host.replaceChildren();

    state.photos.forEach((item, index) => {
      const card = document.createElement("article");
      card.className = "bookshelf-import__photo";

      if (item.url) {
        const image = document.createElement("img");
        image.src = item.url;
        image.alt = "Selected bookshelf photo " + (index + 1);
        card.appendChild(image);
      } else {
        const placeholder = document.createElement("div");
        placeholder.className = "bookshelf-import__photo-placeholder";
        placeholder.textContent = item.mimeType.includes("heic") ? "HEIC" : "HEIF";
        card.appendChild(placeholder);
      }

      const copy = document.createElement("div");
      copy.className = "bookshelf-import__photo-copy";
      const name = document.createElement("strong");
      name.textContent = item.file.name;
      const meta = document.createElement("small");
      meta.textContent = (item.file.size / 1024 / 1024).toFixed(1) + " MB";
      copy.append(name, meta);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "bookshelf-import__remove-photo";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", "Remove " + item.file.name);
      remove.addEventListener("click", () => removePhoto(index));
      card.append(copy, remove);
      host.appendChild(card);
    });

    $("bookshelfImportPhotoCount").textContent =
      state.photos.length + " of " + maxPhotos + " photos";
  }

  function normalise(value) {
    return String(value || "")
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  }

  function findDuplicate(book) {
    const title = normalise(book.title);
    const author = normalise(book.author);
    if (!title) return false;

    return getBooks().some(existing => {
      if (normalise(existing.title) !== title) return false;
      const existingAuthor = normalise(existing.author);
      return !author || !existingAuthor || author === existingAuthor;
    });
  }

  function taxonomyLists() {
    const settings = getSettings() || {};
    return {
      genres: optionsFrom(settings.genres),
      subgenres: optionsFrom(settings.subgenres),
      themes: optionsFrom(settings.themes)
    };
  }

  function taxonomyMatch(value, options) {
    const wanted = normalise(value);
    return options.find(option => normalise(option) === wanted) || "";
  }

  function buildPrompt() {
    const taxonomy = taxonomyLists();
    return [
      "Analyse all attached bookshelf photographs and identify individual physical books.",
      "The photos may show overlapping parts of the same shelf. Work left to right in each photo, and do not list the same physical book twice if it appears in more than one photo.",
      "For each identifiable book return its title, author, series, volume, genre, subgenres, themes, confidence and brief visual evidence.",
      "CRITICAL TITLE RULE: reproduce each book's title exactly as printed on the physical book, preserving its original language, alphabet, spelling and diacritics. Do NOT translate, transliterate, romanise, anglicise or replace the printed title with a better-known international title, even when you recognise the work.",
      "If a title is partly obscured or difficult to read, transcribe only what is visibly supported and lower confidence. Never guess a translated title to fill gaps. Keep the title in the script shown on the book cover or spine.",
      "Classify using ONLY the exact existing values supplied below. Do not invent, paraphrase or create new taxonomy labels. If no existing value fits, use null for genre and an empty array for subgenres or themes.",
      "Genre must be one existing genre. Select up to three existing subgenres and up to five existing themes. Themes should be meaningful subject or narrative themes, not plot summaries.",
      "Do not provide summaries, descriptions of the plot, character lists, ISBNs, page counts, publishers or publication dates. Those will be looked up separately from book catalogues.",
      "Do not invent titles or authors. Do not assume adjacent books belong to the same series. If the identity is uncertain, lower confidence and explain what is visible.",
      "Confidence must be high, medium or low and reflect the visible evidence, not a guess. Keep evidence concise.",
      "For each book, position should identify the photo number and approximate left-to-right location.",
      "Return unidentified_books for visible books that cannot be identified, with photo number and approximate location. Do not include decorative objects.",
      "Existing genres: " + JSON.stringify(taxonomy.genres),
      "Existing subgenres: " + JSON.stringify(taxonomy.subgenres),
      "Existing themes: " + JSON.stringify(taxonomy.themes),
      "Return only the requested structured JSON. Accuracy matters more than quantity."
    ].join("\n\n");
  }

  const responseSchema = {
    type: "OBJECT",
    properties: {
      books: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            position: { type: "STRING" },
            title: { type: "STRING" },
            author: { type: "STRING", nullable: true },
            series: { type: "STRING", nullable: true },
            volume: { type: "STRING", nullable: true },
            genre: { type: "STRING", nullable: true },
            subgenres: { type: "ARRAY", items: { type: "STRING" } },
            themes: { type: "ARRAY", items: { type: "STRING" } },
            confidence: { type: "STRING", enum: ["high", "medium", "low"] },
            evidence: { type: "STRING" }
          },
          required: ["position", "title", "author", "series", "volume", "genre", "subgenres", "themes", "confidence", "evidence"]
        }
      },
      unidentified_books: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            location: { type: "STRING" },
            description: { type: "STRING" }
          },
          required: ["location", "description"]
        }
      },
      image_notes: { type: "STRING" }
    },
    required: ["books", "unidentified_books", "image_notes"]
  };

  function fileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("A selected photo could not be read."));
      reader.onload = () => {
        const value = String(reader.result);
        resolve(value.slice(value.indexOf(",") + 1));
      };
      reader.readAsDataURL(file);
    });
  }

  function extractResponseText(data) {
    const candidate = data?.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    const result = parts.map(part => part.text || "").join("").trim();
    if (!result) {
      throw new Error("Gemini returned no usable result. Check model access and the free-tier quota.");
    }
    return result;
  }

  async function fetchGeminiResponse(modelId, key, requestBody) {
    const maxAttempts = 3;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(modelId) + ":generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key
          },
          body: JSON.stringify(requestBody)
        }
      );

      if (response.status !== 503 || attempt === maxAttempts - 1) {
        return response;
      }

      const delay = 1000 * (2 ** attempt);
      setStatus("Google is temporarily overloaded. Retrying in " + Math.round(delay / 1000) + " second(s)…", "warning");
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  function deduplicateBooks(items) {
    const unique = new Map();
    items.forEach(item => {
      const key = normalise(item.title) + "|" + normalise(item.author);
      if (!normalise(item.title)) return;
      if (!unique.has(key)) unique.set(key, item);
      else {
        const existing = unique.get(key);
        if (existing.confidence !== "high" && item.confidence === "high") {
          unique.set(key, { ...existing, ...item });
        }
      }
    });
    return [...unique.values()];
  }

  async function analysePhotos() {
    if (state.busy || !state.photos.length) return;

    const key = $("bookshelfGeminiKey").value.trim();
    const remember = $("bookshelfRememberKey").checked;
    const freeConfirmed = $("bookshelfFreeConfirm").checked;
    if (!key) {
      setStatus("Enter your Gemini API key to continue.", "error");
      $("bookshelfGeminiKey").focus();
      return;
    }
    if (!freeConfirmed) {
      setStatus("Confirm that billing is disabled and the project is using free-tier access.", "error");
      return;
    }

    const storageName = keyStorageName();
    if (remember && storageName) {
      try { localStorage.setItem(storageName, key); }
      catch { setStatus("The browser could not save the key on this device. You can still continue without saving it.", "warning"); }
    } else if (storageName) {
      try { localStorage.removeItem(storageName); } catch {}
    }

    setBusy(true);
    $("bookshelfImportProgress").hidden = false;
    $("bookshelfImportResults").hidden = true;
    setStatus("Preparing " + state.photos.length + " photo(s)…");

    try {
      const parts = [{ text: buildPrompt() }];
      for (let index = 0; index < state.photos.length; index++) {
        const item = state.photos[index];
        setStatus("Preparing photo " + (index + 1) + " of " + state.photos.length + "…");
        parts.push({ text: "Photo " + (index + 1) + ":" });
        parts.push({
          inlineData: {
            mimeType: item.mimeType,
            data: await fileAsBase64(item.file)
          }
        });
      }

      const modelId = selectedModelId();
      setStatus("Gemini is identifying the books using " + modelId + "…");
      const response = await fetchGeminiResponse(modelId, key, {
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: 0.15,
          maxOutputTokens: 8192,
          responseMimeType: "application/json",
          responseSchema
        }
      });

      const raw = await response.text();
      let data;
      try { data = JSON.parse(raw); }
      catch { throw new Error("Gemini returned a non-JSON response (HTTP " + response.status + ")."); }

      if (!response.ok) {
        if (response.status === 503) {
          throw new Error("Google is still overloaded after three attempts. Your photos are still loaded. Select the alternative model above and try again. Do not enable billing.");
        }
        if (response.status === 429) {
          throw new Error("This model has reached a rate limit or quota. Your photos are still loaded. Check the free-tier limits or try the alternative model. Do not enable billing.");
        }
        const detail = data?.error?.message || ("HTTP " + response.status);
        throw new Error(detail + ". Check model access and key permissions. Do not enable billing to resolve this.");
      }

      let parsed;
      try {
        parsed = JSON.parse(extractResponseText(data));
      } catch {
        throw new Error("Gemini's response was incomplete or invalid. Try fewer photos in one batch.");
      }
      if (!Array.isArray(parsed.books) || !Array.isArray(parsed.unidentified_books)) {
        throw new Error("The response did not contain the expected book list.");
      }

      const taxonomy = taxonomyLists();
      const normalised = parsed.books.map(book => ({
        position: String(book.position || ""),
        title: String(book.title || "").trim(),
        author: String(book.author || "").trim(),
        series: String(book.series || "").trim(),
        volume: String(book.volume || "").trim(),
        genre: taxonomyMatch(book.genre, taxonomy.genres),
        subgenres: [...new Set((book.subgenres || []).map(value => taxonomyMatch(value, taxonomy.subgenres)).filter(Boolean))].slice(0, 3),
        themes: [...new Set((book.themes || []).map(value => taxonomyMatch(value, taxonomy.themes)).filter(Boolean))].slice(0, 5),
        confidence: ["high", "medium", "low"].includes(book.confidence) ? book.confidence : "low",
        evidence: String(book.evidence || ""),
        publicationYear: "",
        pages: "",
        _selected: false,
        _duplicate: false,
        _metadataState: "not-checked"
      }));

      state.books = deduplicateBooks(normalised);
      state.books.forEach(book => {
        book._duplicate = findDuplicate(book);
        book._selected = !book._duplicate && book.confidence !== "low";
      });
      state.unknown = parsed.unidentified_books || [];
      state.imageNotes = String(parsed.image_notes || "");
      renderResults();
      showStage("review");
      setStatus(
        state.books.length + " book(s) identified. Review the titles and classifications before importing.",
        "success"
      );
    } catch (error) {
      console.error("[BOOKSHELF IMPORT ERROR]", error);
      setStatus(error?.message || "The bookshelf photos could not be analysed.", "error");
    } finally {
      $("bookshelfImportProgress").hidden = true;
      setBusy(false);
    }
  }

  function makeField(labelText, value, type, onChange, options = null) {
    const label = document.createElement("label");
    label.className = "bookshelf-import__field";
    const caption = document.createElement("span");
    caption.textContent = labelText;
    label.appendChild(caption);

    let input;
    if (options) {
      input = document.createElement("select");
      const empty = document.createElement("option");
      empty.value = "";
      empty.textContent = "— Select —";
      input.appendChild(empty);
      options.forEach(option => {
        const item = document.createElement("option");
        item.value = option;
        item.textContent = option;
        input.appendChild(item);
      });
      input.value = value || "";
    } else {
      input = document.createElement("input");
      input.type = type || "text";
      input.value = value == null ? "" : String(value);
      if (type === "number") {
        input.inputMode = "numeric";
        input.min = "1";
        input.step = "1";
      }
    }
    input.addEventListener("input", () => onChange(input.value));
    label.appendChild(input);
    return { label, input };
  }

  function destroyBookPickers(book) {
    book._subgenrePicker?.destroy();
    book._themePicker?.destroy();
    book._subgenrePicker = null;
    book._themePicker = null;
  }

  function renderResults() {
    const host = $("bookshelfImportBookList");
    state.books.forEach(destroyBookPickers);
    host.replaceChildren();
    const taxonomy = taxonomyLists();

    state.books.forEach((book, index) => {
      const card = document.createElement("article");
      card.className = "bookshelf-import__book";
      if (book._duplicate) card.classList.add("is-duplicate");

      const top = document.createElement("div");
      top.className = "bookshelf-import__book-top";

      const selectionLabel = document.createElement("label");
      selectionLabel.className = "bookshelf-import__select";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = Boolean(book._selected);
      checkbox.addEventListener("change", () => {
        book._selected = checkbox.checked;
        updateSaveState();
      });
      const selectionText = document.createElement("span");
      selectionText.textContent = book._duplicate ? "Possible duplicate — import anyway" : "Include in import";
      selectionLabel.append(checkbox, selectionText);

      const confidence = document.createElement("span");
      confidence.className = "bookshelf-import__confidence is-" + book.confidence;
      confidence.textContent = book.confidence + " confidence";
      top.append(selectionLabel, confidence);

      const fields = document.createElement("div");
      fields.className = "bookshelf-import__fields";
      const title = makeField("Title", book.title, "text", value => { book.title = value; });
      title.label.classList.add("is-wide");
      const author = makeField("Author", book.author, "text", value => { book.author = value; });
      const series = makeField("Series", book.series, "text", value => { book.series = value; });
      const volume = makeField("Volume", book.volume, "text", value => { book.volume = value; });
      const genre = makeField("Genre", book.genre, "text", value => { book.genre = value; }, taxonomy.genres);
      const year = makeField("Publication year", book.publicationYear, "text", value => { book.publicationYear = value; });
      const pages = makeField("Edition pages", book.pages, "number", value => { book.pages = value; });
      fields.append(title.label, author.label, series.label, volume.label, genre.label, year.label, pages.label);

      const classification = document.createElement("div");
      classification.className = "bookshelf-import__classification";
      const subgenreHost = document.createElement("div");
      const themeHost = document.createElement("div");
      const subgenreLabel = document.createElement("label");
      subgenreLabel.className = "bookshelf-import__field";
      const subgenreCaption = document.createElement("span");
      subgenreCaption.textContent = "Subgenres";
      subgenreLabel.append(subgenreCaption, subgenreHost);
      const themeLabel = document.createElement("label");
      themeLabel.className = "bookshelf-import__field";
      const themeCaption = document.createElement("span");
      themeCaption.textContent = "Themes";
      themeLabel.append(themeCaption, themeHost);

      book._subgenrePicker = createSearchableMultiSelect({
        host: subgenreHost,
        placeholder: "Search subgenres…",
        clearLabel: "Clear selection",
        onChange: values => { book.subgenres = values; }
      });
      book._subgenrePicker.setOptions(taxonomy.subgenres);
      book._subgenrePicker.setValues(book.subgenres);
      book._themePicker = createSearchableMultiSelect({
        host: themeHost,
        placeholder: "Search themes…",
        clearLabel: "Clear selection",
        onChange: values => { book.themes = values; }
      });
      book._themePicker.setOptions(taxonomy.themes);
      book._themePicker.setValues(book.themes);
      classification.append(subgenreLabel, themeLabel);

      const metaStatus = document.createElement("p");
      metaStatus.className = "bookshelf-import__metadata-status";
      metaStatus.textContent = book._metadataState === "found"
        ? "Catalogue details found"
        : book._metadataState === "missing" ? "No catalogue match found" : "Catalogue details not checked";

      const evidence = document.createElement("details");
      evidence.className = "bookshelf-import__evidence";
      const summary = document.createElement("summary");
      summary.textContent = "Identification evidence";
      const evidenceText = document.createElement("p");
      evidenceText.textContent = book.evidence || "No visual evidence supplied.";
      evidence.append(summary, evidenceText);

      if (book._duplicate) {
        const warning = document.createElement("p");
        warning.className = "bookshelf-import__duplicate-warning";
        warning.textContent = "A book with a matching title and author is already in the library. It is excluded by default; select “Import anyway” only if this is a separate edition or record.";
        card.appendChild(warning);
      }

      const footer = document.createElement("div");
      footer.className = "bookshelf-import__book-footer";
      const position = document.createElement("span");
      position.textContent = book.position ? "Photo position: " + book.position : "Position not supplied";
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "bookshelf-import__text-button";
      remove.textContent = "Remove";
      remove.addEventListener("click", () => {
        destroyBookPickers(book);
        const currentIndex = state.books.indexOf(book);
        if (currentIndex >= 0) state.books.splice(currentIndex, 1);
        renderResults();
      });
      footer.append(position, remove);

      card.append(top, fields, classification, metaStatus, evidence, footer);
      host.appendChild(card);
    });

    $("bookshelfImportCount").textContent =
      state.books.length + " identified · " +
      state.books.filter(book => book._duplicate).length + " possible duplicates";
    $("bookshelfImportUnknown").replaceChildren();

    if (state.unknown.length) {
      const heading = document.createElement("h3");
      heading.textContent = "Books that need another look";
      $("bookshelfImportUnknown").appendChild(heading);
      state.unknown.forEach(item => {
        const line = document.createElement("p");
        line.textContent = [item.location, item.description].filter(Boolean).join(" — ");
        $("bookshelfImportUnknown").appendChild(line);
      });
    }

    $("bookshelfImportImageNotes").textContent = state.imageNotes;
    $("bookshelfImportEnrich").disabled = !state.books.length || state.busy;
    updateSaveState();
  }

  function updateSaveState() {
    const selected = state.books.filter(book => book._selected).length;
    $("bookshelfImportSave").disabled = state.busy || selected === 0;
    $("bookshelfImportSave").textContent = selected
      ? "Add " + selected + " selected book(s)"
      : "Select books to add";
  }

  async function enrichCatalogueDetails() {
    if (state.busy || !state.books.length) return;
    setBusy(true);
    const books = state.books;
    let completed = 0;
    setStatus("Looking up catalogue details…");

    const worker = async queue => {
      while (queue.length) {
        const book = queue.shift();
        book._metadataState = "checking";
        try {
          const metadata = await lookupBookMetadata({
            title: book.title,
            author: book.author
          });
          if (metadata) {
            if (!book.publicationYear && metadata.publishedDate) {
              book.publicationYear = String(metadata.publishedDate).slice(0, 4);
            }
            if (!book.pages && metadata.pageCount) {
              book.pages = String(metadata.pageCount);
            }
            book._metadataState = "found";
          } else {
            book._metadataState = "missing";
          }
        } catch (error) {
          book._metadataState = "missing";
        }
        completed += 1;
        setStatus("Catalogue lookup " + completed + " of " + books.length + "…");
      }
    };

    try {
      const queue = [...books];
      await Promise.all([worker(queue), worker(queue), worker(queue)]);
      renderResults();
      setStatus("Catalogue lookup complete. Review any missing edition details before importing.", "success");
    } finally {
      setBusy(false);
    }
  }

  function chooseOption(options, preferred, fallback) {
    return options.includes(preferred) ? preferred : (options.includes(fallback) ? fallback : (options[0] || ""));
  }

  async function saveSelectedBooks() {
    if (state.busy) return;
    const selected = state.books.filter(book => book._selected);
    if (!selected.length) return;

    setBusy(true);
    let saved = 0;
    const failed = [];
    const settings = getSettings() || {};
    const readingStatuses = optionsFrom(settings.readingStatuses);
    const ownershipStatuses = optionsFrom(settings.ownershipStatuses);
    const priorities = optionsFrom(settings.priorities);

    for (let index = 0; index < selected.length; index++) {
      const item = selected[index];
      const record = {
        title: item.title.trim(),
        author: item.author.trim(),
        series: item.series.trim(),
        bookNumber: item.volume.trim(),
        genre: item.genre,
        subgenres: item._subgenrePicker?.getValues() || item.subgenres,
        themes: item._themePicker?.getValues() || item.themes,
        publicationYear: item.publicationYear.trim(),
        pages: item.pages.trim(),
        pages_read: 0,
        readingStatus: chooseOption(readingStatuses, "Not Started", "Not Started"),
        ownershipStatus: chooseOption(ownershipStatuses, "Owned", "Unknown / Verify"),
        purchasePriority: chooseOption(priorities, "Low", "Medium"),
        rating: "",
        notes: "",
        wishlist_override: false
      };

      if (!record.title) {
        failed.push({ title: "Untitled entry", message: "A title is required." });
        continue;
      }
      if (record.pages && (!/^\d+$/.test(record.pages) || !Number.isSafeInteger(Number(record.pages)) || Number(record.pages) < 1 || Number(record.pages) > 2147483647)) {
        failed.push({ title: record.title, message: "Page count must be a positive whole number within the supported range." });
        continue;
      }

      setStatus("Adding " + (index + 1) + " of " + selected.length + ": " + record.title);
      let result;
      try {
        result = await saveBookRecord(getSupabaseClient(), record);
      } catch (error) {
        failed.push({ title: record.title, message: error?.message || "The save request failed." });
        continue;
      }
      const { data, error } = result || {};
      if (error || !data) {
        failed.push({ title: record.title, message: error?.message || "The book could not be saved." });
        continue;
      }

      const existingIndex = getBooks().findIndex(book => book.id === data.id);
      onSaved(data, existingIndex);
      saved += 1;
      const original = state.books.find(book => book === item);
      if (original) original._saved = true;
    }

    state.books.filter(book => book._saved).forEach(destroyBookPickers);
    state.books = state.books.filter(book => !book._saved);
    renderResults();
    renderLibrary();
    setBusy(false);

    if (failed.length) {
      setStatus(
        saved + " book(s) added. " + failed.length + " could not be saved; they remain in the review list.",
        "warning"
      );
      console.warn("[BOOKSHELF IMPORT SAVE ERRORS]", failed);
    } else {
      clearPhotos();
      state.unknown = [];
      state.imageNotes = "";
      $("bookshelfImportUnknown").replaceChildren();
      $("bookshelfImportImageNotes").textContent = "";
      $("bookshelfImportSuccessCount").textContent = saved;
      showStage("success");
      toast(saved + " book(s) added to the library.");
    }
  }

  function startAnotherBatch() {
    state.books.forEach(destroyBookPickers);
    state.books = [];
    state.unknown = [];
    state.imageNotes = "";
    clearPhotos();
    $("bookshelfImportBookList").replaceChildren();
    $("bookshelfImportUnknown").replaceChildren();
    $("bookshelfImportImageNotes").textContent = "";
    $("bookshelfImportProgress").hidden = true;
    showStage("input");
    setStatus("Choose another set of bookshelf photos whenever you're ready.", "success");
  }

  function backToPhotos() {
    if (state.busy) return;
    showStage("input");
  }

  function clearPhotos() {
    state.photos.forEach(item => { if (item.url) URL.revokeObjectURL(item.url); });
    state.photos = [];
    $("bookshelfImportCameraInput").value = "";
    $("bookshelfImportFilesInput").value = "";
    renderPhotos();
  }

  function open() {
    clearPhotos();
    state.books.forEach(destroyBookPickers);
    state.books = [];
    state.unknown = [];
    state.imageNotes = "";
    $("bookshelfImportResults").hidden = true;
    $("bookshelfImportSuccess").hidden = true;
    $("bookshelfImportBookList").replaceChildren();
    $("bookshelfImportUnknown").replaceChildren();
    $("bookshelfImportImageNotes").textContent = "";
    $("bookshelfImportProgress").hidden = true;
    $("bookshelfFreeConfirm").checked = false;

    const storageName = keyStorageName();
    let savedKey = "";
    if (storageName) {
      try { savedKey = localStorage.getItem(storageName) || ""; } catch {}
    }
    $("bookshelfGeminiKey").value = savedKey;
    $("bookshelfRememberKey").checked = Boolean(savedKey);

    const savedModelName = modelStorageName();
    let savedModel = defaultModelId;
    if (savedModelName) {
      try { savedModel = localStorage.getItem(savedModelName) || defaultModelId; } catch {}
    }
    $("bookshelfGeminiModel").value = availableModels.some(model => model.id === savedModel)
      ? savedModel
      : defaultModelId;
    setStatus(savedKey
      ? "Your key is available on this device. Confirm free-tier status and choose photos."
      : "Enter your Gemini API key, then choose one or more photos.");
    showStage("input");
    $("bookshelfImportDialog").showModal();
    onOpen();
  }

  function close() {
    if (state.busy) return;
    clearPhotos();
    state.books.forEach(destroyBookPickers);
    state.books = [];
    state.unknown = [];
    state.imageNotes = "";
    showStage("input");
    $("bookshelfGeminiKey").value = "";
    if ($("bookshelfImportDialog").open) $("bookshelfImportDialog").close();
    onClose();
  }

  $("bookshelfImportClose").addEventListener("click", close);
  $("bookshelfImportDialog").addEventListener("cancel", event => {
    event.preventDefault();
    if (!state.busy) close();
  });
  $("bookshelfImportDialog").addEventListener("click", event => {
    if (event.target === $("bookshelfImportDialog") && !state.busy) close();
  });

  $("bookshelfImportCameraInput").addEventListener("change", event => {
    addFiles(event.target.files);
    event.target.value = "";
  });
  $("bookshelfImportFilesInput").addEventListener("change", event => {
    addFiles(event.target.files);
    event.target.value = "";
  });
  const dropzone = $("bookshelfImportDropzone");
  ["dragenter", "dragover"].forEach(type => dropzone.addEventListener(type, event => {
    event.preventDefault();
    dropzone.classList.add("is-dragging");
  }));
  ["dragleave", "drop"].forEach(type => dropzone.addEventListener(type, event => {
    event.preventDefault();
    dropzone.classList.remove("is-dragging");
  }));
  dropzone.addEventListener("drop", event => addFiles(event.dataTransfer.files));
  $("bookshelfGeminiModel").addEventListener("change", () => {
    const storageName = modelStorageName();
    if (!storageName) return;
    try { localStorage.setItem(storageName, selectedModelId()); } catch {}
  });
  $("bookshelfImportAnalyse").addEventListener("click", analysePhotos);
  $("bookshelfImportBackToPhotos").addEventListener("click", backToPhotos);
  $("bookshelfImportAnother").addEventListener("click", startAnotherBatch);
  $("bookshelfImportDone").addEventListener("click", close);
  $("bookshelfImportEnrich").addEventListener("click", enrichCatalogueDetails);
  $("bookshelfImportSave").addEventListener("click", saveSelectedBooks);
  $("bookshelfRememberKey").addEventListener("change", () => {
    if ($("bookshelfRememberKey").checked) return;
    const storageName = keyStorageName();
    if (storageName) {
      try { localStorage.removeItem(storageName); } catch {}
    }
  });

  return { open, close };
}
