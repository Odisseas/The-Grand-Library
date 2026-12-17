console.info("[Grand Library] navigation.js loaded");

import { fetchAllReadingSessions, fetchAllReadingProgressLogs, fetchAllHistoricalReadingRecords, fetchAnnualReadingGoals, fetchLibraryDashboardPreferences } from "./data.js";

export function createNavigationController({
  getSupabaseClient,
  getActiveUserId,
  setReadingSessions,
  setReadingProgressLogs,
  setHistoricalReadingRecords,
  setReadingMembers,
  setAnnualReadingGoal,
  setDashboardPreferences,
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
    if (page !== "dashboard") loadDashboard();
  }

  async function loadDashboard() {
    const requestId = ++dashboardRequestId;

    try {
      const currentYear = new Date().getFullYear();
      const [sessionsResult, progressResult, historicalResult, readersResult, goalResult, dashboardPreferencesResult] = await Promise.all([
        fetchAllReadingSessions(getSupabaseClient()),
        fetchAllReadingProgressLogs(getSupabaseClient()),
        fetchAllHistoricalReadingRecords(getSupabaseClient()),
        getSupabaseClient().from("profiles").select("user_id, display_name"),
        fetchAnnualReadingGoals(getSupabaseClient(), currentYear),
        fetchLibraryDashboardPreferences(getSupabaseClient())
      ]);

      if (requestId !== dashboardRequestId) return;

      if (sessionsResult.error) {
        console.error("[DASHBOARD HISTORY ERROR]", sessionsResult.error);
        setReadingSessions([]);
      } else {
        setReadingSessions(sessionsResult.data || []);
      }

      if (progressResult.error) {
        console.error("[DASHBOARD PROGRESS ERROR]", progressResult.error);
        setReadingProgressLogs(null);
      } else {
        setReadingProgressLogs(progressResult.data || []);
      }

      if (historicalResult.error) {
        console.error("[DASHBOARD HISTORICAL READING ERROR]", historicalResult.error);
        setHistoricalReadingRecords([]);
      } else {
        setHistoricalReadingRecords(historicalResult.data || []);
      }

      if (readersResult.error) {
        console.warn("[DASHBOARD READERS] Profile names could not be loaded.", readersResult.error);
        setReadingMembers([]);
      } else {
        setReadingMembers(readersResult.data || []);
      }

      if (goalResult.error) {
        console.warn("[DASHBOARD GOAL] Annual reading goal could not be loaded. Apply the annual-goal migration if this is a new feature.", goalResult.error);
        setAnnualReadingGoal([]);
      } else {
        setAnnualReadingGoal(goalResult.data || []);
      }

      if (dashboardPreferencesResult.error) {
        console.warn("[DASHBOARD PREFERENCES] Shared dashboard preferences could not be loaded. Apply the dashboard-preferences migration.", dashboardPreferencesResult.error);
        setDashboardPreferences({});
      } else {
        setDashboardPreferences(dashboardPreferencesResult.data?.preferences || {});
      }

      if (sessionsResult.error || progressResult.error) {
        toast("Some dashboard history could not be loaded. Check the Supabase reading-progress migration.");
      }
      if (historicalResult.error) {
        toast("Historical reads could not be loaded. Check the historical-reading migration.");
      }

      render();
    } catch (error) {
      if (requestId !== dashboardRequestId) return;
      console.error("[DASHBOARD HISTORY ERROR]", error);
      setReadingSessions([]);
      setReadingProgressLogs(null);
      setHistoricalReadingRecords([]);
      setReadingMembers([]);
      setAnnualReadingGoal([]);
      setDashboardPreferences({});
      render();
      toast("Reading history could not be loaded. Other dashboard information is still available.");
    }
  }

  return {
    setActivePage,
    restoreActivePage,
    loadDashboard
  };
}
