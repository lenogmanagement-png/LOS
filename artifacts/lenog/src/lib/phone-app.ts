import { useSyncExternalStore } from "react";

// Lenog Portal as a phone app, installed from the browser ("Add to Home Screen").

// Chrome and Samsung Internet on Android offer their own install window through this event. iPhones have no such thing.
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

let installPrompt: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function setInstallPrompt(next: InstallPromptEvent | null) {
  installPrompt = next;
  listeners.forEach(listener => listener());
}

/** Called once at start: the browser may offer the install before any page is ready to show it. */
export function startPhoneApp() {
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    setInstallPrompt(event as InstallPromptEvent);
  });
  window.addEventListener("appinstalled", () => setInstallPrompt(null));

  // Only serves the "You are offline" page (public/sw.js). Left out in development, where it would get in the way.
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: "none" })
        .catch(error => console.error("Offline page is unavailable", error));
    });
  }
}

export type PhoneKind = "iphone" | "android" | "other";

export function phoneKind(): PhoneKind {
  const { userAgent, maxTouchPoints } = navigator;
  if (/android/i.test(userAgent)) return "android";
  // iPads say they are a Mac, but a Mac has no touch screen.
  if (/iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && maxTouchPoints > 1)) return "iphone";
  return "other";
}

/** True when the portal was opened from its own icon, not in a browser tab. */
export function isInstalledApp(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** The browser's own install window, or null when this browser has none to offer. */
export function useInstallPrompt(): (() => void) | null {
  const event = useSyncExternalStore(
    listener => { listeners.add(listener); return () => listeners.delete(listener); },
    () => installPrompt,
  );
  if (!event) return null;
  return () => {
    // Each offer can be used once. The browser sends a new one if the person says no.
    setInstallPrompt(null);
    void event.prompt();
  };
}
