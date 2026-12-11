/**
 * The small, always-loaded part of the tutorial: whether a lesson is running
 * in this tab, the tutorial cookie, and what happens when a screen tries to
 * leave the portal during a lesson. Lessons, dummy data and the fake server
 * load only when a lesson starts (`engine.ts`), so the sign-in page and the
 * single sign-on hand-off stay small.
 */
import { toast } from "@/hooks/use-toast";

export const TUTORIAL_COOKIE = "lenog_tutorial";

let active = false;
const blocked: string[] = [];

export function isTutorialActive(): boolean {
  return active;
}

export function setTutorialActive(next: boolean): void {
  active = next;
  blocked.length = 0;
}

/** Addresses the portal would have opened during this lesson, newest last. Read by lesson checks. */
export function blockedNavigations(): readonly string[] {
  return blocked;
}

/**
 * During a lesson the portal never leaves for another system or downloads a
 * real file. The address is noted, so a step can check the learner clicked the
 * right thing ("Open System" on ODOS), and the learner is told what would
 * happen in real use.
 */
export function blockNavigation(href: string): void {
  const url = new URL(href, window.location.href);
  blocked.push(url.href);
  toast({
    title: "Tutorial mode",
    description: url.origin === window.location.origin
      ? "Downloads are switched off during a lesson."
      : `In real use this opens ${url.hostname.replace(/\.demo\.invalid$/, "").toUpperCase()} and signs you in automatically. During a lesson you stay here.`,
  });
}

export function setTutorialCookie(): void {
  document.cookie = `${TUTORIAL_COOKIE}=1; path=/; SameSite=Lax`;
}

export function clearTutorialCookie(): void {
  document.cookie = `${TUTORIAL_COOKIE}=; path=/; SameSite=Lax; max-age=0`;
}
