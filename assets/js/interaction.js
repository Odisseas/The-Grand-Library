console.info("[Grand Library] interaction.js loaded");

const AUDIO_BUCKET = "grand-library-audio";
const REMOTE_SOUND_FILES = {
  open: "sounds/game-user-interface-tone.wav",
  close: "sounds/negative-tone-interface-tap.wav"
};

export function createInteractionManager({ getSupabaseClient }) {
  const audio = new Map();
  let enabled = false;
  let soundsEnabled = true;
  let customCursorEnabled = true;
  let cursorStyle = "magnifier";
  let suppressedDialogClose = 0;

  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const cursorDot = document.createElement("span");
  cursorDot.className = "grand-cursor grand-cursor--dot";
  cursorDot.setAttribute("aria-hidden", "true");

  const cursorRing = document.createElement("span");
  cursorRing.className = "grand-cursor grand-cursor--ring";
  cursorRing.setAttribute("aria-hidden", "true");

  const cursorOrbit = document.createElement("span");
  cursorOrbit.className = "grand-cursor--orbit";
  cursorOrbit.setAttribute("aria-hidden", "true");
  cursorRing.append(cursorOrbit);

  const cursorGlyph = document.createElement("span");
  cursorGlyph.className = "grand-cursor__glyph";
  cursorGlyph.setAttribute("aria-hidden", "true");
  cursorRing.append(cursorGlyph);

  const CURSOR_GLYPHS = {
    quill: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M37 7C22 8 11 17 10 31c8 2 17-3 22-12 3-5 4-9 5-12Z"/><path d="M8 40 27 19M16 32l-1-9m8 2 1-8m2 17 8-2"/></svg>',
    magnifier: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="20" cy="20" r="11"/><path d="m28 28 11 11M15 20h10M20 15v10"/></svg>',
    compass: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="17"/><path d="m29 15-3 11-11 7 3-11 11-7Z"/><path d="M24 4v5m0 30v5M4 24h5m30 0h5"/></svg>'
  };

  function renderCursorStyle() {
    cursorRing.dataset.cursorStyle = cursorStyle;
    cursorGlyph.innerHTML = CURSOR_GLYPHS[cursorStyle] || CURSOR_GLYPHS.magnifier;
    document.body.dataset.cursorStyle = cursorStyle;
  }

  renderCursorStyle();
  document.body.append(cursorDot, cursorRing);

  function syncCursorLayer() {
    // Native modal dialogs live in the browser's top layer. The custom cursor
    // must join the topmost open dialog or it will remain underneath the modal.
    const openDialogs = document.querySelectorAll("dialog[open]");
    const host = openDialogs.length ? openDialogs[openDialogs.length - 1] : document.body;
    if (cursorDot.parentElement !== host) host.append(cursorDot, cursorRing);
  }

  function updateCursorAvailability() {
    const active = enabled && customCursorEnabled && finePointer.matches && !reducedMotion.matches;
    document.body.classList.toggle("has-custom-cursor", active);

    if (!active) {
      document.body.classList.remove("cursor-visible", "cursor-hover", "cursor-pressed", "cursor-over-text");
    }
  }

  function setEnabled(value) {
    enabled = Boolean(value);

    if (!enabled) {
      audio.forEach(element => {
        element.pause();
        element.currentTime = 0;
      });
      audio.clear();
      document.body.append(cursorDot, cursorRing);
    }

    updateCursorAvailability();
    syncCursorLayer();
  }

  async function prepareSounds() {
    const client = getSupabaseClient();
    if (!client) return;

    await Promise.all(Object.entries(REMOTE_SOUND_FILES).map(async ([name, path]) => {
      if (audio.has(name)) return;

      try {
        const { data, error } = await client.storage
          .from(AUDIO_BUCKET)
          .createSignedUrl(path, 3600);

        if (error || !data?.signedUrl) {
          console.info("[Grand Library] Optional UI sound is not available yet:", name);
          return;
        }

        const element = new Audio(data.signedUrl);
        element.preload = "auto";
        element.volume = name === "open" ? 0.38 : 0.34;
        element.load();
        audio.set(name, element);
      } catch (error) {
        console.info("[Grand Library] Could not prepare optional UI sound:", name, error);
      }
    }));
  }

  function getAudio(name) {
    if (audio.has(name)) return audio.get(name);

    if (name === "click") {
      const element = new Audio(new URL("../audio/bong_001.wav", import.meta.url).href);
      element.preload = "auto";
      element.volume = 0.28;
      audio.set(name, element);
      return element;
    }

    return null;
  }

  function playSound(name) {
    if (!enabled || !soundsEnabled) return;

    const element = getAudio(name);
    if (!element) return;

    try {
      element.currentTime = 0;
      const playback = element.play();
      if (playback?.catch) playback.catch(() => {});
    } catch (error) {
      // Audio is decorative only; playback failures must never affect an action.
    }
  }

  function setSoundsEnabled(value) {
    soundsEnabled = Boolean(value);
    if (!soundsEnabled) {
      audio.forEach(element => {
        element.pause();
        element.currentTime = 0;
      });
    }
  }

  function setCustomCursorEnabled(value) {
    customCursorEnabled = Boolean(value);
    updateCursorAvailability();
  }

  function setCursorStyle(value) {
    cursorStyle = ["quill", "magnifier", "compass"].includes(value) ? value : "magnifier";
    renderCursorStyle();
  }

  function suppressNextDialogClose() {
    suppressedDialogClose += 1;
  }

  function handleDocumentClick(event) {
    const origin = event.target instanceof Element ? event.target : event.target?.parentElement;
    const target = origin?.closest("button, a, [role='button'], [data-row-id], .dashboard-book");
    if (!target || target.disabled) return;

    if (target.closest("[data-app-page-link]")) return;
    if (target.closest("#addBookBtn, #emptyAddBtn, #detailEditBtn, [data-edit], .dashboard-book")) return;
    if (target.closest("[data-row-id]") && !target.closest("[data-delete]")) return;
    if (target.closest("#detailCloseBtn, #closeDialog, #cancelDialog")) return;

    playSound("click");
  }

  function handleDialogClose(event) {
    if (event.target?.tagName !== "DIALOG") return;

    syncCursorLayer();

    if (suppressedDialogClose > 0) {
      suppressedDialogClose -= 1;
      return;
    }

    playSound("close");
  }

  function handlePointerMove(event) {
    if (!enabled || !finePointer.matches || event.pointerType !== "mouse") return;

    // A dialog can open after the cursor manager's initial setup. Re-check
    // the top layer during movement so the cursor follows newly opened modals.
    syncCursorLayer();

    const transform = "translate3d(" + event.clientX + "px, " + event.clientY + "px, 0) translate(-50%, -50%)";
    cursorDot.style.transform = transform;
    cursorRing.style.transform = transform;
    document.body.classList.add("cursor-visible");
  }

  function handlePointerOver(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;

    document.body.classList.toggle(
      "cursor-hover",
      Boolean(target.closest("button, a, select, [role='button'], [role='combobox'], [data-row-id], .dashboard-book, .search-multi-select__control, .search-multi-select__toggle, .search-multi-select__option, .search-multi-select__remove, .search-multi-select__clear"))
    );

    document.body.classList.toggle(
      "cursor-over-text",
      Boolean(target.closest("input:not([type='button']):not([type='submit']):not([type='checkbox']):not([type='radio']), textarea, [contenteditable='true']"))
    );
  }

  function handlePointerLeave() {
    document.body.classList.remove("cursor-visible", "cursor-hover", "cursor-pressed", "cursor-over-text");
  }

  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("close", handleDialogClose, true);
  document.addEventListener("pointermove", handlePointerMove);
  document.addEventListener("pointerover", handlePointerOver);
  document.addEventListener("pointerdown", () => document.body.classList.add("cursor-pressed"));
  document.addEventListener("pointerup", () => document.body.classList.remove("cursor-pressed"));
  document.documentElement.addEventListener("pointerleave", handlePointerLeave);

  finePointer.addEventListener?.("change", updateCursorAvailability);
  reducedMotion.addEventListener?.("change", updateCursorAvailability);

  return {
    setEnabled,
    prepareSounds,
    setSoundsEnabled,
    setCustomCursorEnabled,
    setCursorStyle,
    playSound,
    syncCursorLayer,
    suppressNextDialogClose
  };
}
