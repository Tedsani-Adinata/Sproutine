"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let installedFlag = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getCanInstallSnapshot(): boolean {
  return deferredInstallPrompt !== null;
}

function getIsInstalledSnapshot(): boolean {
  if (installedFlag) return true;
  if (typeof window === "undefined") return false;
  return (
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function getServerSnapshot(): boolean {
  return false;
}

function collectLoadedStaticAssetUrls(): string[] {
  if (typeof document === "undefined") return [];
  const urls = new Set<string>();
  document.querySelectorAll("script[src]").forEach((el) => {
    const src = el.getAttribute("src");
    if (src) urls.add(src);
  });
  document.querySelectorAll('link[rel="stylesheet"][href]').forEach((el) => {
    const href = el.getAttribute("href");
    if (href) urls.add(href);
  });
  return [...urls];
}

export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      deferredInstallPrompt = event as BeforeInstallPromptEvent;
      notify();
    };

    const handleAppInstalled = () => {
      deferredInstallPrompt = null;
      installedFlag = true;
      notify();
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then(() => navigator.serviceWorker.ready)
        .then((registration) => {
          const urls = collectLoadedStaticAssetUrls();
          if (urls.length > 0) {
            const target = navigator.serviceWorker.controller ?? registration.active;
            target?.postMessage({ type: "CACHE_ASSETS", urls });
          }
        })
        .catch(() => {
          // Service worker registration is best-effort (e.g. unsupported/private contexts).
        });
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  return null;
}

export function usePwaInstall() {
  const canInstall = useSyncExternalStore(
    subscribe,
    getCanInstallSnapshot,
    getServerSnapshot,
  );
  const isInstalled = useSyncExternalStore(
    subscribe,
    getIsInstalledSnapshot,
    getServerSnapshot,
  );

  const promptInstall = useCallback(async (): Promise<
    "accepted" | "dismissed" | "unavailable"
  > => {
    if (!deferredInstallPrompt) return "unavailable";
    const promptEvent = deferredInstallPrompt;
    deferredInstallPrompt = null;
    notify();
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        installedFlag = true;
        notify();
      }
      return choice.outcome;
    } catch {
      return "unavailable";
    }
  }, []);

  return { canInstall, isInstalled, promptInstall };
}
