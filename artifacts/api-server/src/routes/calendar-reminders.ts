import { Router } from "express";
import { and, asc, eq, gte, lt, sql } from "drizzle-orm";
import { calendarReminders, db } from "@workspace/db";
import {
  CreateCalendarReminderBody, DeleteCalendarReminderParams, ListCalendarRemindersQueryParams,
  UpdateCalendarReminderParams,
} from "@workspace/api-zod";
import { audit } from "../lib/audit";
import { requireAccount, requireAnnouncementManager, writeGuard } from "../middlewares/auth";

const router = Router();

function isDate(value: string) {
  const parsed = new Date(value + "T00:00:00Z");
  return !value.startsWith("0000") && !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value;
}

function parseReminder(body: unknown) {
  const parsed = CreateCalendarReminderBody.safeParse(body);
  if (!parsed.success) return;
  const { title, details, startDate, endDate } = parsed.data;
  if (!title.trim() || !isDate(startDate) || !isDate(endDate) || endDate < startDate) return;
  return { title: title.trim(), details: details.trim(), startDate, endDate };
}

const invalidReminder = { error: "Enter a title and valid dates. The end date must be on or after the start date." };
const missingReminder = { error: "Calendar reminder not found." };

router.get("/calendar/reminders", requireAccount, async (req, res) => {
  const parsed = ListCalendarRemindersQueryParams.safeParse(req.query);
  if (!parsed.success || parsed.data.month.startsWith("0000")) {
    res.status(400).json({ error: "Enter a month in YYYY-MM format." });
    return;
  }
  const start = parsed.data.month + "-01";
  const rows = await db.select().from(calendarReminders)
    .where(and(
      gte(calendarReminders.endDate, start),
      lt(calendarReminders.startDate, sql`${start}::date + interval '1 month'`),
    ))
    .orderBy(asc(calendarReminders.startDate), asc(calendarReminders.id));
  res.set("Cache-Control", "no-store").json(rows);
});

router.post("/manage/calendar/reminders", writeGuard, requireAccount, requireAnnouncementManager, async (req, res) => {
  const values = parseReminder(req.body);
  if (!values) { res.status(400).json(invalidReminder); return; }
  const reminder = await db.transaction(async tx => {
    const [row] = await tx.insert(calendarReminders).values(values).returning();
    await audit(res, "calendar_reminder.created", { type: "calendar_reminder", id: row.id, label: row.title }, undefined, tx);
    return row;
  });
  res.status(201).json(reminder);
});

router.put("/manage/calendar/reminders/:id", writeGuard, requireAccount, requireAnnouncementManager, async (req, res) => {
  const params = UpdateCalendarReminderParams.safeParse(req.params);
  if (!params.success) { res.status(404).json(missingReminder); return; }
  const values = parseReminder(req.body);
  if (!values) { res.status(400).json(invalidReminder); return; }
  const reminder = await db.transaction(async tx => {
    const [row] = await tx.update(calendarReminders).set(values)
      .where(eq(calendarReminders.id, params.data.id)).returning();
    if (row) await audit(res, "calendar_reminder.updated", { type: "calendar_reminder", id: row.id, label: row.title }, undefined, tx);
    return row;
  });
  if (!reminder) { res.status(404).json(missingReminder); return; }
  res.json(reminder);
});

router.delete("/manage/calendar/reminders/:id", writeGuard, requireAccount, requireAnnouncementManager, async (req, res) => {
  const params = DeleteCalendarReminderParams.safeParse(req.params);
  if (!params.success) { res.status(404).json(missingReminder); return; }
  const reminder = await db.transaction(async tx => {
    const [row] = await tx.delete(calendarReminders)
      .where(eq(calendarReminders.id, params.data.id)).returning();
    if (row) await audit(res, "calendar_reminder.deleted", { type: "calendar_reminder", id: row.id, label: row.title }, undefined, tx);
    return row;
  });
  if (!reminder) { res.status(404).json(missingReminder); return; }
  res.sendStatus(204);
});

export default router;
