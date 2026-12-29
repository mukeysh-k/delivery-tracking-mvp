"use client";

import { useEffect, useState } from "react";

/** Registers the service worker so AayaKya installs as a PWA. */
export function PwaRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

/**
 * "Install app" button, shown only when the browser offers installation
 * (Chrome/Android). Hidden when already installed / running standalone.
 * iPhone: Safari Share → Add to Home Screen (no prompt API there).
 */
export function InstallAppButton() {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as { standalone?: boolean }).standalone === true;
    if (standalone) return;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!promptEvent) return null;
  return (
    <button
      type="button"
      className="btn btn-secondary"
      style={{ marginTop: 12 }}
      onClick={async () => {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice.catch(() => null);
        if (choice?.outcome === "accepted") setPromptEvent(null);
      }}
    >
      📲 Install AayaKya app
    </button>
  );
}
