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
  let cursorStyle = "original";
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

  ["tl", "tr", "br", "bl"].forEach(position => {
    const corner = document.createElement("span");
    corner.className = `grand-cursor__corner grand-cursor__corner--${position}`;
    corner.setAttribute("aria-hidden", "true");
    cursorRing.append(corner);
  });

  function renderCursorStyle() {
    cursorRing.dataset.cursorStyle = cursorStyle;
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
    cursorStyle = ["original", "precision", "reticle"].includes(value) ? value : "original";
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
