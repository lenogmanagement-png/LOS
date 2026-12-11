import { format } from "date-fns";
import type { Lesson } from "../types";
import { DEMO_REMINDER, DEMO_REMINDER_DAY, thisMonthDay } from "../fixtures";
import { askStep, dialogText, goStep, navTarget, norm, onScreen, rules, t } from "./helpers";

const NEW_REMINDER_DAY = 25;
const dayHeading = (day: number) => {
  const now = new Date();
  return format(new Date(now.getFullYear(), now.getMonth(), day), "d MMMM yyyy");
};
const dayButton = (day: number) => ({ selector: "button[data-day]", text: String(day) });

/** The shared calendar and the notice board. Adding to them is taught to everyone, on dummy data. */
export const calendarLesson: Lesson = {
  id: "calendar",
  group: "sharing",
  title: t("Calendar and Notice Board", "Kalendar dan Papan Notis"),
  summary: t(
    "Read the shared calendar, then add a reminder and post a notice the way Announcers and System Admins do.",
    "Baca kalendar bersama, kemudian tambah peringatan dan siarkan notis seperti yang dilakukan oleh Pengumum dan Pentadbir Sistem.",
  ),
  minutes: 5,
  startPath: "/app",
  steps: [
    goStep(
      "open-calendar",
      t("The shared calendar", "Kalendar bersama"),
      t(
        "The shared calendar holds company dates for everyone: drills, meetings, cut off dates. A small version sits on the home page. Open the full one: click Calendar in the sidebar.",
        "Kalendar bersama menyimpan tarikh syarikat untuk semua: latihan kebakaran, mesyuarat, tarikh tutup. Versi kecil ada di halaman utama. Buka versi penuh: klik Calendar di bar sisi.",
      ),
      /^\/calendar\/?$/,
      { target: navTarget("/calendar") },
    ),
    {
      id: "pick-day",
      title: t("Look at one day", "Lihat satu hari"),
      body: t(
        `Days with reminders have a small dot. Click day ${DEMO_REMINDER_DAY.payroll} of this month to see only its reminders.`,
        `Hari yang ada peringatan mempunyai titik kecil. Klik hari ${DEMO_REMINDER_DAY.payroll} bulan ini untuk melihat peringatannya sahaja.`,
      ),
      target: dayButton(DEMO_REMINDER_DAY.payroll),
      page: "/calendar",
      check: { kind: "dom", test: () => onScreen("h3", dayHeading(DEMO_REMINDER_DAY.payroll)) },
      hint: t("If the calendar shows another month, use the arrows above it to come back to this month.", "Jika kalendar menunjukkan bulan lain, gunakan anak panah di atasnya untuk kembali ke bulan ini."),
    },
    askStep(
      "day-question",
      t("What is on that day?", "Apa ada pada hari itu?"),
      t(
        `What is on the calendar on day ${DEMO_REMINDER_DAY.payroll}?`,
        `Apakah yang ada dalam kalendar pada hari ${DEMO_REMINDER_DAY.payroll}?`,
      ),
      [t(DEMO_REMINDER.drill, DEMO_REMINDER.drill), t(DEMO_REMINDER.payroll, DEMO_REMINDER.payroll), t(DEMO_REMINDER.townHall, DEMO_REMINDER.townHall)],
      1,
      { page: "/calendar" },
    ),
    {
      id: "add-reminder",
      title: t("Add a reminder", "Tambah peringatan"),
      body: t(
        "Announcers and System Admins can add reminders. In the lesson you can too. Click Add reminder.",
        "Pengumum dan Pentadbir Sistem boleh menambah peringatan. Dalam pelajaran ini anda juga boleh. Klik Add reminder.",
      ),
      target: { selector: "button", text: "Add reminder" },
      page: "/calendar",
      check: { kind: "dom", test: () => onScreen("#calendar-title") },
    },
    {
      id: "save-reminder",
      title: t("Fill it in and save", "Isi dan simpan"),
      body: t(
        `Title: Toolbox talk. Start date: ${NEW_REMINDER_DAY} of this month. Leave End date empty for a one day reminder. Then press Save reminder.`,
        `Tajuk: Toolbox talk. Tarikh mula: ${NEW_REMINDER_DAY} bulan ini. Biarkan End date kosong untuk peringatan satu hari. Kemudian tekan Save reminder.`,
      ),
      target: "#calendar-title",
      page: "/calendar",
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/manage\/calendar\/reminders$/,
        validate: req => rules(
          [norm(req.body?.title) === "toolbox talk", t("The title must be Toolbox talk.", "Tajuk mestilah Toolbox talk.")],
          [req.body?.startDate === thisMonthDay(NEW_REMINDER_DAY), t(`The start date must be ${NEW_REMINDER_DAY} of this month.`, `Tarikh mula mestilah ${NEW_REMINDER_DAY} bulan ini.`)],
          [req.body?.endDate === req.body?.startDate, t("Leave End date empty: this reminder is for one day.", "Biarkan End date kosong: peringatan ini untuk satu hari.")],
        ),
      },
      answer: t(
        `Title "Toolbox talk", Start date ${thisMonthDay(NEW_REMINDER_DAY)}, End date empty, then Save reminder.`,
        `Tajuk "Toolbox talk", Start date ${thisMonthDay(NEW_REMINDER_DAY)}, End date kosong, kemudian Save reminder.`,
      ),
    },
    {
      id: "add-notice",
      title: t("The Notice Board", "Papan Notis"),
      body: t(
        "Next to the calendar is the Notice Board: short notices everyone sees. Click Add notice.",
        "Di sebelah kalendar ialah Papan Notis: notis ringkas yang dilihat oleh semua. Klik Add notice.",
      ),
      target: { selector: "button", text: "Add notice" },
      page: "/calendar",
      check: { kind: "dom", test: () => dialogText().includes("Add notice") },
    },
    {
      id: "post-notice",
      title: t("Post a notice", "Siarkan notis"),
      body: t(
        "Title: Water cut on Friday. Content: one sentence telling people what to expect. Then press Post notice.",
        "Tajuk: Water cut on Friday. Kandungan: satu ayat yang memberitahu apa yang akan berlaku. Kemudian tekan Post notice.",
      ),
      target: "#notice-title",
      page: "/calendar",
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/manage\/notices$/,
        validate: req => rules(
          [norm(req.body?.title) === "water cut on friday", t("The title must be Water cut on Friday.", "Tajuk mestilah Water cut on Friday.")],
          [norm(req.body?.content).length >= 15, t("Write a full sentence in Content.", "Tulis ayat penuh dalam Content.")],
        ),
      },
      answer: t(
        "Title \"Water cut on Friday\", Content \"The water supply is off from 9 am to 12 pm.\", then Post notice.",
        "Tajuk \"Water cut on Friday\", Content \"The water supply is off from 9 am to 12 pm.\", kemudian Post notice.",
      ),
    },
    {
      id: "wrap-up",
      title: t("Everyone sees them", "Semua orang melihatnya"),
      body: t(
        "Reminders and notices appear for everyone, here and on the home page. Edit and Remove sit next to each one for the people who manage them.",
        "Peringatan dan notis dipaparkan untuk semua, di sini dan di halaman utama. Butang Edit dan Remove ada di sebelah setiap satu untuk mereka yang menguruskannya.",
      ),
      check: { kind: "next" },
    },
  ],
};
