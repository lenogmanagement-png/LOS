import { blockNavigation, isTutorialActive } from "@/tutorial/mode";

// Top-level navigation to another system (never an iframe). Kept separate so browser tests can observe it.
// During a tutorial lesson the portal never leaves: the address is noted and the learner is told what would happen.
export function navigateTo(url: string) {
  if (isTutorialActive()) {
    blockNavigation(url);
    return;
  }
  window.location.assign(url);
}
