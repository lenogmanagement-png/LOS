import type { RequestHandler } from "express";

/**
 * Server-side backstop for the portal tutorial.
 *
 * While a lesson runs, the browser answers every API call itself from dummy
 * data (`lenog/src/tutorial/sandbox.ts`) and sets this cookie. Cookies ride on
 * every request a browser makes, however a screen makes it, so if a request
 * ever slipped past the browser sandbox, this refuses it before a route can
 * save anything.
 *
 * Only writes are refused. Reads cannot change a record and are still limited
 * by the person's real account. Allowed writes keep the portal working as the
 * sign-in hub while a lesson is open in some tab: the learner's own tutorial
 * progress, the online heartbeat, signing in, and single sign-on to other
 * systems. Clerk's proxy is mounted before this guard and never reaches it.
 *
 * The cookie is shared by every tab, so real work saved from a second tab
 * during a lesson is refused too, with a message saying why.
 */
export const TUTORIAL_COOKIE = "lenog_tutorial";
export const TUTORIAL_REFUSAL =
  "The Lenog Portal tutorial is running in this browser, so nothing can be saved. Exit the tutorial (or close its tab) and try again.";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const ALLOWED_WRITES = [
  /^\/api\/tutorial\//,
  /^\/api\/presence\/heartbeat$/,
  /^\/api\/auth\//,
  /^\/api\/oidc\//,
];

export function hasTutorialCookie(header: string | undefined): boolean {
  if (!header) return false;
  return header.split(";").some(part => {
    const [name, ...value] = part.trim().split("=");
    return name === TUTORIAL_COOKIE && value.join("=") === "1";
  });
}

export const tutorialWriteGuard: RequestHandler = (req, res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  if (!hasTutorialCookie(req.headers.cookie)) return next();
  const path = req.originalUrl.split("?")[0];
  if (!path.startsWith("/api/")) return next();
  if (ALLOWED_WRITES.some(pattern => pattern.test(path))) return next();
  res.status(403).json({ error: TUTORIAL_REFUSAL, code: "tutorial_running" });
};
