console.info("[Grand Library] viewCoordinator.js loaded");

export function createViewCoordinator({ views, initialView }) {
  const renderers = new Map(Object.entries(views));
  let activeView = initialView;

  if (!renderers.has(activeView)) {
    throw new Error(`Unknown initial library view: ${activeView}`);
  }

  function render(...args) {
    return renderers.get(activeView).render(...args);
  }

  function setView(view) {
    if (!renderers.has(view) || view === activeView) return false;
    activeView = view;
    return true;
  }

  function getActiveView() {
    return activeView;
  }

  function hasView(view) {
    return renderers.has(view);
  }

  return { render, setView, getActiveView, hasView };
}
