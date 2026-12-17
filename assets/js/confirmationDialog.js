console.info("[Grand Library] confirmationDialog.js loaded");

export function createConfirmationDialog({ $, onOpen = () => {}, onClose = () => {} }) {
  const dialog = $("confirmationDialog");
  const title = $("confirmationDialogTitle");
  const message = $("confirmationDialogMessage");
  const confirmButton = $("confirmationDialogConfirm");
  const cancelButton = $("confirmationDialogCancel");
  let settle = null;

  dialog.addEventListener("close", () => {
    const result = dialog.returnValue === "confirm";
    const resolve = settle;
    settle = null;
    onClose();
    resolve?.(result);
  });

  cancelButton.addEventListener("click", () => dialog.close("cancel"));
  confirmButton.addEventListener("click", () => dialog.close("confirm"));

  function confirm({
    title: heading = "Are you sure?",
    message: description = "Please confirm this action.",
    confirmLabel = "Continue",
    cancelLabel = "Cancel",
    danger = false
  } = {}) {
    if (dialog.open || settle) return Promise.resolve(false);

    title.textContent = heading;
    message.textContent = description;
    confirmButton.textContent = confirmLabel;
    cancelButton.textContent = cancelLabel;
    confirmButton.classList.toggle("is-danger", Boolean(danger));
    dialog.dataset.tone = danger ? "danger" : "default";

    return new Promise(resolve => {
      settle = resolve;
      dialog.returnValue = "";
      dialog.showModal();
      onOpen();
      cancelButton.focus();
    });
  }

  return { confirm };
}
