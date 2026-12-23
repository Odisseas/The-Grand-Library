console.info("[Grand Library] details.js loaded");

import {
  colorToHue,
  renderChip,
  ownershipHue,
  priorityHue,
  semanticChipHue,
  escapeHtml
} from "./utils.js";
import { getEffectiveReadingStatus } from "./reading.js";
import { getMetadataIdentitySuggestions } from "./metadata.js";
import { suggestBookClassification } from "./classification.js";

export function createBookDetailsRenderer({ $, getSettings, statusHues }) {
  function detailMeta(label,value) { return value?`<div class="detail-meta-item"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`:""; }
  function setDetailCover(url,title) { const image=$("detailCoverImage"),placeholder=$("detailCoverPlaceholder"); if(url){image.src=url;image.alt=`Cover of ${title}`;image.hidden=false;placeholder.hidden=true;image.onerror=()=>{image.hidden=true;placeholder.hidden=false;};}else{image.removeAttribute("src");image.hidden=true;placeholder.hidden=false;} }
  

  function renderIdentitySuggestions(book, metadata) {
    const suggestions = getMetadataIdentitySuggestions(book, metadata);
    const renderSuggestion = (field, value) => value
      ? `<span class="metadata-correction">Did you mean <button type="button" data-correction-field="${field}" data-correction-value="${escapeHtml(value)}">${escapeHtml(value)}</button>?</span>`
      : "";

    $("detailTitleCorrection").innerHTML = renderSuggestion("title", suggestions.title);
    $("detailAuthorCorrection").innerHTML = renderSuggestion("author", suggestions.author);
  }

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
      ? renderChip(book.genre, colorToHue((getSettings().genres || []).find(x => x.name === book.genre)?.color, 215))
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
    const canComplete = !isComplete;
    const canResume = effectiveStatus === "On Hold" || effectiveStatus === "Dormant";
  
    $("detailPersonal").innerHTML = `
      <h3>Our library record</h3>
  
      <div class="detail-chip-groups">
        ${recordGroups}
      </div>

      <div id="detailClassification" class="detail-classification"></div>
  
      <div class="detail-meta-grid">
        ${detailMeta("Our rating", book.rating ? `${book.rating} / 5` : "")}
        ${detailMeta("Our edition", hasTotalPages ? `${totalPages} pages` : "")}
        ${detailMeta("ISBN", book.isbn || "")}
      </div>
  
      ${book.notes ? `
        <div class="detail-notes">
          <span>Our notes</span>
          <p>${escapeHtml(book.notes).replace(/\n/g, "<br>")}</p>
        </div>
      ` : ""}
`;

    $("detailReading").innerHTML = `
      <h3>Reading journey</h3>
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
        <div class="reading-progress__history">
          <div class="reading-history-actions">
            <div><strong>Earlier reading</strong><small>Record books completed before the Library existed.</small></div>
            <button class="button button-quiet" id="addHistoricalReadBtn" type="button">＋ Add a past read</button>
          </div>
          <details class="reading-history__collapse book-progress-timeline" id="bookProgressTimeline">
            <summary class="reading-history__summary">
              <span class="reading-history__title" id="bookProgressHistoryTitle">Progress timeline</span>
              <span class="reading-history__count" id="bookProgressHistoryMeta">Loading…</span>
              <svg class="collapse-toggle-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <path class="collapse-toggle-icon__line" d="M4 10h12"/>
                <path class="collapse-toggle-icon__vertical" d="M10 4v12"/>
              </svg>
            </summary>
            <div class="reading-history__content" id="bookProgressHistory">
              <p class="book-progress-history__empty">Loading page history…</p>
            </div>
          </details>

          <div id="readingHistory" class="reading-progress__history-entry">
            <details class="reading-history__collapse">
              <summary class="reading-history__summary">
                <span class="reading-history__title">Reading history</span>
                <span class="reading-history__count">Loading…</span>
                <svg class="collapse-toggle-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                  <path class="collapse-toggle-icon__line" d="M4 10h12"/>
                  <path class="collapse-toggle-icon__vertical" d="M10 4v12"/>
                </svg>
              </summary>
              <div class="reading-history__content">
                <p class="reading-history__empty">Loading reading sessions…</p>
              </div>
            </details>
          </div>
        </div>
      </div>
  
`;
  }
  
  
  
  
  function renderCatalogueCategories(book, metadata) {
    const savedCategories = Array.isArray(book?.catalogue_categories)
      ? book.catalogue_categories
      : [];
    const categories = savedCategories.length
      ? savedCategories
      : (metadata?.categories || []);

    const catalogueChips = [...new Set(categories)]
      .filter(Boolean)
      .slice(0, 8)
      .map(x => renderChip(x, 215, "soft", "chip--catalogue"))
      .join("");

    $("detailCategories").innerHTML = catalogueChips
      ? `<div class="detail-chip-group">
           <span class="detail-chip-group__label">Catalogue categories</span>
           <div class="detail-chip-group__chips">${catalogueChips}</div>
         </div>`
      : "";
  }

  function renderClassificationSuggestions(book, metadata) {
    const suggestions = suggestBookClassification(metadata, getSettings());
    const existingGenre = (book?.genre || "").trim().toLocaleLowerCase();
    const normalise = value => String(value || "").trim().toLocaleLowerCase();
    const existingSubgenres = new Set((book?.subgenres || []).map(normalise));
    const existingThemes = new Set((book?.themes || []).map(normalise));
    // Never propose replacing an existing genre; genre changes belong in an explicit edit flow.
    const genres = existingGenre ? [] : suggestions.genres;
    const subgenres = suggestions.subgenres.filter(item => !existingSubgenres.has(normalise(item.name)));
    const themes = suggestions.themes.filter(item => !existingThemes.has(normalise(item.name)));

    const slot = $("detailClassification");
    if (!metadata) {
      slot.innerHTML = "";
      return;
    }

    const confidenceLabel = value => value === "high" ? "Strong match" : value === "medium" ? "Possible match" : "Weak match";
    const renderOption = (item, type, inputType) => `
      <label class="classification-option">
        <input type="${inputType}" name="suggested-${type}" value="${escapeHtml(item.name)}">
        <span class="classification-option__name">${escapeHtml(item.name)}</span>
        <span class="classification-option__confidence">${confidenceLabel(item.confidence)}</span>
      </label>`;

    const hasSuggestions = genres.length || subgenres.length || themes.length;
    const suggestionContent = hasSuggestions ? `
      <p class="classification-suggestions__intro">Based on the catalogue information. Select only what you want to add; existing classifications will be preserved.</p>
      ${genres.length ? `<div class="classification-group">
        <span class="detail-chip-group__label">Genre · choose one</span>
        <div class="classification-options">${genres.map(item => renderOption(item, "genre", "radio")).join("")}</div>
      </div>` : ""}
      ${subgenres.length ? `<div class="classification-group">
        <span class="detail-chip-group__label">Subgenres · add any</span>
        <div class="classification-options">${subgenres.map(item => renderOption(item, "subgenre", "checkbox")).join("")}</div>
      </div>` : ""}
      ${themes.length ? `<div class="classification-group">
        <span class="detail-chip-group__label">Themes · add any</span>
        <div class="classification-options">${themes.map(item => renderOption(item, "theme", "checkbox")).join("")}</div>
      </div>` : ""}
      <button class="button button-primary classification-apply" type="button" data-apply-classification>Apply selected suggestions</button>
    ` : `<p class="classification-empty">No additional useful suggestions could be derived from the available catalogue information.</p>`;

    slot.innerHTML = `
      <details class="classification-suggestions">
        <summary class="classification-suggestions__summary">
          <span class="classification-suggestions__title">✦ Suggest classifications</span>
          <span class="classification-suggestions__hint">Optional</span>
          <svg class="collapse-toggle-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <path class="collapse-toggle-icon__line" d="M4 10h12"/>
            <path class="collapse-toggle-icon__vertical" d="M10 4v12"/>
          </svg>
        </summary>
        <div class="classification-suggestions__content">
          ${suggestionContent}
        </div>
      </details>`;
  }

  function getSelectedClassificationSuggestions() {
    const slot = $("detailClassification");
    return {
      genre: slot.querySelector('input[name="suggested-genre"]:checked')?.value || "",
      subgenres: [...slot.querySelectorAll('input[name="suggested-subgenre"]:checked')].map(input => input.value),
      themes: [...slot.querySelectorAll('input[name="suggested-theme"]:checked')].map(input => input.value)
    };
  }

  function renderOnlineDetails(book, metadata) {
    if (!metadata) {
      $("detailDescription").textContent="We couldn't find a matching online catalogue entry. Your library record is still available below.";
      $("detailSource").textContent="No online match found";
      setDetailCover("", book.title);
      $("detailMetadata").innerHTML="";
      renderCatalogueCategories(book, null);
      renderClassificationSuggestions(book, null);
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
               id="editOnlinePageCountBtn"
               class="detail-meta-action"
               title="Edit your edition page count">
               Edit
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
    renderCatalogueCategories(book, metadata);
    renderClassificationSuggestions(book, metadata);
    if(metadata.infoLink){$("detailExternalLink").href=metadata.infoLink;$("detailExternalLink").hidden=false;}else{$("detailExternalLink").hidden=true;}
  }
  
  
  return {
    setDetailCover,
    renderPersonalDetails,
    renderOnlineDetails,
    renderIdentitySuggestions,
    renderClassificationSuggestions,
    getSelectedClassificationSuggestions
  };
}
