import { blockedNavigations } from "../mode";
import type { LessonStep, StepCheck, Text } from "../types";

export const t = (en: string, ms: string): Text => ({ en, ms });

/** Trimmed, single-spaced, lower-cased text, for comparing what a learner typed. */
export const norm = (v: unknown) => String(v ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** A step the learner reads and moves on from with Next. */
export function readStep(id: string, title: Text, body: Text, extra: Partial<LessonStep> = {}): LessonStep {
  return { id, title, body, check: { kind: "next" }, ...extra };
}

/** A step that passes once the learner is on a page matching `path`. */
export function goStep(id: string, title: Text, body: Text, path: RegExp, extra: Partial<LessonStep> = {}): LessonStep {
  return { id, title, body, check: { kind: "route", path }, ...extra };
}

/** A question about what is on screen. `correct` is the index of the right option. */
export function askStep(id: string, title: Text, body: Text, options: Text[], correct: number, extra: Partial<LessonStep> & { why?: Text } = {}): LessonStep {
  const { why, ...rest } = extra;
  const check: StepCheck = { kind: "choice", options, correct, ...(why ? { why } : {}) };
  return { id, title, body, check, answer: options[correct], ...rest };
}

/** Builds the error list a request check returns: one entry per failed rule. */
export function rules(...checks: [boolean, Text][]): Text[] {
  return checks.filter(([okay]) => !okay).map(([, message]) => message);
}

/** True when an element matching `selector` is on screen, optionally containing `text`. */
export function onScreen(selector: string, text?: string): boolean {
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).some(el => {
    if (el.closest("[data-tutorial-ui]")) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    return !text || (el.innerText ?? el.textContent ?? "").toLowerCase().includes(text.toLowerCase());
  });
}

/** Text of the open dialogs (not the tutorial's own card), or "" when none is open. */
export function dialogText(): string {
  return Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]'))
    .filter(el => !el.closest("[data-tutorial-ui]") && el.dataset.testid !== "tutorial-welcome")
    .filter(el => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    })
    .map(el => el.innerText ?? "")
    .join("\n");
}

/** True once the portal tried to open an address on this host during the lesson. */
export function triedToOpen(host: string): boolean {
  return blockedNavigations().some(href => new URL(href).hostname === host);
}

/** The sidebar link to a page. On a phone: its tab in the bottom bar, or More, which lists every page. */
export const navTarget = (href: string) => [`[data-tour="nav:${href}"]`, `[data-tour="tab:${href}"]`, '[aria-label="More portal pages"]', '[aria-label="Show sidebar"]'];

/** The account menu: My space in the sidebar, or the picture at the top right on a phone. */
export const accountMenuTarget = '[data-tour="account-menu"]';
