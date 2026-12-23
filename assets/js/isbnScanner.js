console.info("[Grand Library] isbnScanner.js loaded");

function normaliseIsbn(value) {
  return String(value || "").replace(/[^0-9X]/gi, "").toUpperCase();
}

function isValidIsbn13(value) {
  if (!/^97[89]\d{10}$/.test(value)) return false;
  const sum = value.slice(0, 12).split("").reduce((total, digit, index) =>
    total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === Number(value[12]);
}

function isValidIsbn10(value) {
  if (!/^\d{9}[\dX]$/.test(value)) return false;
  const sum = value.split("").reduce((total, digit, index) =>
    total + (digit === "X" ? 10 : Number(digit)) * (10 - index), 0);
  return sum % 11 === 0;
}

export function createIsbnScannerController({ $, onScan, toast, onOpen, onClose }) {
  const dialog = $("isbnScannerDialog");
  const video = $("isbnScannerVideo");
  const status = $("isbnScannerStatus");
  let stream = null;
  let detector = null;
  let animationFrame = 0;
  let detecting = false;
  let handlingResult = false;

  function setStatus(message) {
    status.textContent = message;
  }

  function stopCamera() {
    if (animationFrame) cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    if (stream) stream.getTracks().forEach(track => track.stop());
    stream = null;
    video.pause();
    video.srcObject = null;
    detector = null;
    detecting = false;
  }

  async function scanFrame() {
    if (!dialog.open || !detector || !video.videoWidth) {
      if (dialog.open) animationFrame = requestAnimationFrame(scanFrame);
      return;
    }

    if (!detecting) {
      detecting = true;
      try {
        const barcodes = await detector.detect(video);
        const isbn = barcodes.map(item => normaliseIsbn(item.rawValue)).find(isValidIsbn13);
        if (isbn && !handlingResult) {
          handlingResult = true;
          stopCamera();
          dialog.close();
          await onScan(isbn);
          return;
        }
      } catch (error) {
        console.warn("ISBN barcode detection failed:", error);
        setStatus("The camera is active, but barcode detection failed. Try adjusting the distance or enter the ISBN manually.");
      } finally {
        detecting = false;
      }
    }

    if (dialog.open) animationFrame = requestAnimationFrame(scanFrame);
  }

  async function startCamera() {
    stopCamera();
    handlingResult = false;

    if (!("BarcodeDetector" in window)) {
      setStatus("Barcode scanning is not available in this browser. You can still enter the ISBN below.");
      return;
    }

    try {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (!dialog.open) return;
      if (!formats.includes("ean_13")) {
        setStatus("This browser does not support EAN-13 scanning. Enter the ISBN manually below.");
        return;
      }

      detector = new window.BarcodeDetector({ formats: ["ean_13"] });
      const cameraStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } }
      });
      if (!dialog.open) {
        cameraStream.getTracks().forEach(track => track.stop());
        return;
      }
      stream = cameraStream;
      video.srcObject = stream;
      await video.play();
      setStatus("Camera ready. Hold the book barcode inside the frame.");
      animationFrame = requestAnimationFrame(scanFrame);
    } catch (error) {
      console.warn("Could not start ISBN scanner:", error);
      stopCamera();
      setStatus(error.name === "NotAllowedError"
        ? "Camera permission was denied. Allow camera access or enter the ISBN manually."
        : "Could not access the camera. Enter the ISBN manually instead.");
    }
  }

  async function lookupManualIsbn() {
    const isbn = normaliseIsbn($("isbnManualInput").value);
    if (!isValidIsbn13(isbn) && !isValidIsbn10(isbn)) {
      toast("Enter a valid ISBN-10 or ISBN-13.");
      return;
    }
    handlingResult = true;
    stopCamera();
    if (dialog.open) dialog.close();
    await onScan(isbn);
  }

  function open() {
    if (dialog.open) return;
    $("isbnManualInput").value = "";
    setStatus("Starting camera…");
    handlingResult = false;
    dialog.showModal();
    onOpen?.();
    void startCamera();
  }

  function close() {
    if (dialog.open) dialog.close();
    else stopCamera();
  }

  $("isbnScannerClose").addEventListener("click", close);
  $("isbnManualLookup").addEventListener("click", lookupManualIsbn);
  $("isbnManualInput").addEventListener("keydown", event => {
    if (event.key === "Enter") {
      event.preventDefault();
      lookupManualIsbn();
    }
  });
  dialog.addEventListener("close", () => {
    stopCamera();
    handlingResult = false;
    onClose?.();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && dialog.open) {
      stopCamera();
      setStatus("Camera paused while the page is in the background.");
    } else if (!document.hidden && dialog.open && !stream) {
      void startCamera();
    }
  });
  window.addEventListener("pagehide", stopCamera);

  return { open, close };
}
