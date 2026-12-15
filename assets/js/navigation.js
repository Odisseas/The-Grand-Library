console.info("[Grand Library] navigation.js loaded");

import { fetchAllReadingSessions } from "./data.js";

export function createNavigationController({
  getSupabaseClient,
  getActiveUserId,
  setReadingSessions,
  dashboard,
  render,
  toast,
  interaction
}) {
  let dashboardRequestId = 0;
  const APP_PAGE_STORAGE_PREFIX = "grandLibrary:activePage:v1:";

  function setActivePage(page, persist = true) {
    if (!["dashboard", "library", "account"].includes(page)) return;

    const currentPage = [...document.querySelectorAll("[data-app-page]")]
      .find(section => !section.hidden)?.dataset.appPage;

    if (persist && currentPage && currentPage !== page) {
      interaction.playSound(page === "library" ? "close" : "open");
    }

    document.body.dataset.activePage = page;

    document.querySelectorAll("[data-app-page]").forEach(section => {
      section.hidden = section.dataset.appPage !== page;
    });

    document.querySelectorAll("[data-app-page-link]").forEach(button => {
      const active = button.dataset.appPageLink === page;
      button.classList.toggle("is-active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });

    if (persist && getActiveUserId()) {
      try {
        localStorage.setItem(APP_PAGE_STORAGE_PREFIX + getActiveUserId(), page);
      } catch (error) {
        console.warn("[Grand Library] Could not persist active page.", error);
      }
    }

    if (page === "dashboard") loadDashboard();
    if (page === "library") render();
  }

  function restoreActivePage(userId) {
    let page = "library";

    try {
      const saved = localStorage.getItem(APP_PAGE_STORAGE_PREFIX + userId);
      if (["dashboard", "library", "account"].includes(saved)) page = saved;
    } catch (error) {
      console.warn("[Grand Library] Could not restore active page.", error);
    }

    setActivePage(page, false);
  }

  async function loadDashboard() {
    const requestId = ++dashboardRequestId;

    try {
      const { data, error } = await fetchAllReadingSessions(getSupabaseClient());

      if (requestId !== dashboardRequestId) return;

      if (error) {
        console.error("[DASHBOARD HISTORY ERROR]", error);
        setReadingSessions([]);
        toast("Reading history could not be loaded. Other dashboard information is still available.");
      } else {
        setReadingSessions(data || []);
      }

      dashboard.render();
    } catch (error) {
      if (requestId !== dashboardRequestId) return;
      console.error("[DASHBOARD HISTORY ERROR]", error);
      setReadingSessions([]);
      dashboard.render();
      toast("Reading history could not be loaded. Other dashboard information is still available.");
    }
  }

  return {
    setActivePage,
    restoreActivePage,
    loadDashboard
  };
}
