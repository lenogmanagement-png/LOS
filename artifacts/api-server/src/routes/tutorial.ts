import { Router } from "express";
import { eq, sql } from "drizzle-orm";
import { db, tutorialProgress } from "@workspace/db";
import { requireAccount, writeGuard } from "../middlewares/auth";

/**
 * The learner's own tutorial progress: the only thing the portal tutorial writes.
 * Every lesson runs on dummy data in the browser; this records that a person
 * finished one. Open to every signed-in account, scoped to that account only.
 */
const router = Router();

// Lesson ids come from the front end (`lenog/src/tutorial/lessons`). Kept to a plain slug
// rather than a fixed list, so adding a lesson needs no server change.
export const LESSON_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

router.get("/tutorial/progress", requireAccount, async (_req, res) => {
  const rows = await db.select({ lessonId: tutorialProgress.lessonId, completedAt: tutorialProgress.completedAt })
    .from(tutorialProgress)
    .where(eq(tutorialProgress.accountId, res.locals.account.id));
  res.set("Cache-Control", "no-store").json(rows);
});

router.post("/tutorial/progress", writeGuard, requireAccount, async (req, res) => {
  const lessonId = typeof req.body?.lessonId === "string" ? req.body.lessonId : "";
  if (!LESSON_ID.test(lessonId)) { res.status(400).json({ error: "A valid lessonId is required." }); return; }
  const [row] = await db.insert(tutorialProgress)
    .values({ accountId: res.locals.account.id, lessonId })
    .onConflictDoUpdate({ target: [tutorialProgress.accountId, tutorialProgress.lessonId], set: { completedAt: sql`now()` } })
    .returning({ lessonId: tutorialProgress.lessonId, completedAt: tutorialProgress.completedAt });
  res.json(row);
});

export default router;
