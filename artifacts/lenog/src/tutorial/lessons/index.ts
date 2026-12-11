import type { Lesson } from "../types";
import { accountLesson } from "./account";
import { announcementsLesson } from "./announcements";
import { basicsLesson } from "./basics";
import { calendarLesson } from "./calendar";
import { generalInfoLesson } from "./general-info";
import { messageLesson } from "./message";
import { requestAccessLesson } from "./request-access";
import { systemsLesson } from "./systems";

/**
 * Every lesson, in the order the picker suggests them. Superadmin Portal
 * screens are deliberately not taught. Every step of every lesson needs a line
 * in the automated test's play list (`scripts/test-tutorial-ui.mjs`).
 */
export const LESSONS: Lesson[] = [
  basicsLesson,
  systemsLesson,
  requestAccessLesson,
  calendarLesson,
  messageLesson,
  generalInfoLesson,
  accountLesson,
  announcementsLesson,
];

export function findLesson(id: string): Lesson | undefined {
  return LESSONS.find(l => l.id === id);
}
