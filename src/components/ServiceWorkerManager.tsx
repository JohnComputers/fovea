"use client";

import { useEffect } from "react";
import { BASE_PATH } from "@/lib/env";
import { toast } from "./ui/Toast";

/** Registers the offline service worker (production builds only) and offers updates instead of forcing them. */
export function ServiceWorkerManager() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let isUpdateRequested = false;

    const offerUpdate = (worker: ServiceWorker) => {
      toast("A new version of Fovea is ready.", {
        durationMs: 0,
        action: {
          label: "Update",
          onClick: () => {
            isUpdateRequested = true;
            worker.postMessage({ type: "SKIP_WAITING" });
          },
        },
      });
    };

    // Only reload when the user asked for the update, never in the middle of reading.
    const handleControllerChange = () => {
      if (isUpdateRequested) window.location.reload();
    };

    navigator.serviceWorker
      .register(`${BASE_PATH}/sw.js`, { scope: `${BASE_PATH}/` })
      .then((registration) => {
        if (registration.waiting && navigator.serviceWorker.controller) offerUpdate(registration.waiting);
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          worker?.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) offerUpdate(worker);
          });
        });
      })
      .catch(() => {
        // Offline support is an enhancement; the app keeps working online without it.
      });

    navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
  }, []);

  return null;
}
