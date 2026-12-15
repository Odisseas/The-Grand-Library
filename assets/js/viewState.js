console.info("[Grand Library] viewState.js loaded");

const STORAGE_PREFIX = "grandLibrary:viewState:v1:";

export function loadLibraryViewState(userId) {
  if (!userId) return null;

  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    if (!raw) return null;

    const state = JSON.parse(raw);
    return state && typeof state === "object" && !Array.isArray(state)
      ? state
      : null;
  } catch (error) {
    console.warn("[Grand Library] Could not restore saved view state:", error);
    return null;
  }
}

export function saveLibraryViewState(userId, state) {
  if (!userId || !state) return false;

  try {
    localStorage.setItem(
      `${STORAGE_PREFIX}${userId}`,
      JSON.stringify(state)
    );
    return true;
  } catch (error) {
    console.warn("[Grand Library] Could not save view state:", error);
    return false;
  }
}
