console.info("[Grand Library] appController.js loaded");

import { fetchLibraryData } from "./data.js";

export function createAppController({
  $,
  getSupabaseClient,
  setSupabaseClient,
  setBooks,
  setSettings,
  populateFormOptions,
  restoreViewState,
  render,
  toast,
  onAuthenticated = () => {},
  onUnauthenticated = () => {},
  onReady = () => {}
}) {
  function showAuth(message = "") {
    onUnauthenticated();
    $("authPanel").hidden = false;
    $("libraryApp").hidden = true;
    $("topActions").hidden = true;
    $("primaryNav").hidden = true;
    $("authMessage").textContent = message;
  }

  function showLibrary(email) {
    $("authPanel").hidden = true;
    $("libraryApp").hidden = false;
    $("topActions").hidden = false;
    $("primaryNav").hidden = false;

  }

  async function initialise() {
    try {
    const cfg = window.GRAND_LIBRARY_CONFIG || {};

    if (
      !cfg.supabaseUrl ||
      !cfg.supabaseAnonKey ||
      cfg.supabaseUrl.includes("YOUR-PROJECT") ||
      cfg.supabaseAnonKey.includes("YOUR_SUPABASE")
    ) {
      showAuth("Setup is not complete yet. Add your Supabase URL and publishable key to assets/js/config.js.");
      return;
    }

    if (!window.supabase) {
      showAuth("Supabase could not be loaded. Check your internet connection and reload.");
      return;
    }

    const client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    setSupabaseClient(client);

    const { data: { session }, error } = await client.auth.getSession();
    if (error) {
      showAuth(error.message);
      return;
    }

    if (!session) {
      showAuth();
      return;
    }

    await enterLibrary(session.user);
    let activeUserId = session.user.id;

    client.auth.onAuthStateChange((event, newSession) => {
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
    } finally {
      onReady();
    }
  }

  async function enterLibrary(user) {
    showLibrary(user.email);
    try {
      await onAuthenticated(user);
    } catch (error) {
      console.warn("[ACCOUNT PROFILE ERROR]", error);
      toast("Your account profile could not be loaded. The shared library will still open.");
    }

    try {
      await loadLibrary(user.id);
    } catch (error) {
      toast(error.message || "Could not load the library.");
    }
  }

  async function loadLibrary(userId) {
    const [bookResult, settingsResult] = await fetchLibraryData(getSupabaseClient());

    if (bookResult.error) throw bookResult.error;
    if (settingsResult.error) throw settingsResult.error;

    setBooks(bookResult.data || []);
    setSettings(settingsResult.data.settings || {});
    populateFormOptions();
    restoreViewState(userId);
    render();
  }

  return {
    initialise,
    enterLibrary,
    showAuth,
    getSupabaseClient
  };
}
