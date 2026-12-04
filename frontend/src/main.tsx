import { initializeSession } from "./mobile/session";
import { initializeDevice, hideNativeSplash } from "./mobile/device";
import { MobileConnectionStatus } from "./mobile/MobileShell";
import { isMobileApp } from "./mobile/platform";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import RecoveryBoundary, { reloadLatestApplication } from "./RecoveryBoundary";
import "./fonts.css";
import "./styles.css";
import "./app-overrides.css";
import "./mobile/mobile.css";

if (window.location.hostname === "busbd-intelligence-7o16.onrender.com") {
  window.location.replace(
    "https://busbd-intelligence.onrender.com" +
      window.location.pathname +
      window.location.search +
      window.location.hash,
  );
}

async function startApplication() {
  await initializeSession();
  await initializeDevice().catch(() => undefined);
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode><RecoveryBoundary><MobileConnectionStatus /><App /></RecoveryBoundary></React.StrictMode>,
  );
  hideNativeSplash();
}
void startApplication();

const localHostnames = new Set(["localhost", "127.0.0.1", "::1"]);
if (
  !isMobileApp && "serviceWorker" in navigator &&
  !localHostnames.has(window.location.hostname)
) {
  window.addEventListener("load", () => {
    const wasControlled = !!navigator.serviceWorker.controller;
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (wasControlled && !refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((reg) => reg.update())
      .catch(() => undefined);
  });
}

window.addEventListener("vite:preloadError", (event) => {
  try {
    const last = Number(sessionStorage.getItem("busbd_chunk_retry") || 0);
    if (Date.now() - last < 60000) return;
    sessionStorage.setItem("busbd_chunk_retry", Date.now().toString());
  } catch {
    return;
  }
  event.preventDefault();
  void reloadLatestApplication();
});
