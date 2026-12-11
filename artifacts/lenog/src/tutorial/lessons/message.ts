import type { Lesson } from "../types";
import { CHAT_QUESTION_BY, DEMO_PEOPLE } from "../fixtures";
import { askStep, goStep, navTarget, norm, rules, t } from "./helpers";

/** The shared chat on the Message page. */
export const messageLesson: Lesson = {
  id: "message",
  group: "sharing",
  title: t("Message: the shared chat", "Message: sembang bersama"),
  summary: t(
    "Read the shared chat, send a message, and see which system a colleague opened last.",
    "Baca sembang bersama, hantar mesej, dan lihat sistem yang terakhir dibuka oleh rakan sekerja.",
  ),
  minutes: 3,
  startPath: "/app",
  steps: [
    goStep(
      "open-message",
      t("One chat for everyone", "Satu sembang untuk semua"),
      t(
        "Message is a single chat room for everyone signed in to the portal. Anyone can read what you write, so keep it to work. Click Message in the sidebar.",
        "Message ialah satu bilik sembang untuk semua yang log masuk ke portal. Sesiapa sahaja boleh membaca apa yang anda tulis, jadi gunakan untuk urusan kerja sahaja. Klik Message di bar sisi.",
      ),
      /^\/message\/?$/,
      { target: navTarget("/message") },
    ),
    askStep(
      "read-chat",
      t("Read the chat", "Baca sembang"),
      t(
        "Newest messages are at the bottom. Who asked where the toolbox talk slides are?",
        "Mesej terbaru berada di bawah. Siapa yang bertanya di mana slaid toolbox talk?",
      ),
      [t(DEMO_PEOPLE.kumar, DEMO_PEOPLE.kumar), t(CHAT_QUESTION_BY, CHAT_QUESTION_BY), t(DEMO_PEOPLE.aina, DEMO_PEOPLE.aina)],
      1,
      {
        page: "/message",
        why: t("Kumar answered the question. Look at the message just above his.", "Kumar yang menjawab soalan itu. Lihat mesej tepat di atas mesejnya."),
      },
    ),
    {
      id: "send",
      title: t("Send a message", "Hantar mesej"),
      body: t(
        "Type a greeting that starts with \"Hello\", for example \"Hello everyone, I am new here.\", and press Send.",
        "Taip ucapan yang bermula dengan \"Hello\", contohnya \"Hello everyone, I am new here.\", dan tekan Send.",
      ),
      target: "#chat-message",
      page: "/message",
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/messages$/,
        validate: req => rules([norm(req.body?.body).startsWith("hello"), t("Start your message with Hello.", "Mulakan mesej anda dengan Hello.")]),
      },
      answer: t("Type \"Hello everyone, I am new here.\" and press Send.", "Taip \"Hello everyone, I am new here.\" dan tekan Send."),
    },
    askStep(
      "last-system",
      t("Who is where", "Siapa di mana"),
      t(
        `The panel on the right shows who is online and the system each person last opened from the portal. Which system did ${DEMO_PEOPLE.faizal} last open?`,
        `Panel di sebelah kanan menunjukkan siapa dalam talian dan sistem yang terakhir dibuka oleh setiap orang dari portal. Sistem manakah yang terakhir dibuka oleh ${DEMO_PEOPLE.faizal}?`,
      ),
      [t("Task Management System", "Task Management System"), t("ODOS", "ODOS"), t("HR Management System", "HR Management System")],
      1,
      { target: 'section[aria-labelledby="online-heading"]', page: "/message" },
    ),
    {
      id: "wrap-up",
      title: t("Keep it professional", "Kekalkan profesionalisme"),
      body: t(
        "Messages stay in the chat for everyone. System Admins can remove a message that should not be there. For private matters, use email or the system the work belongs to.",
        "Mesej kekal dalam sembang untuk semua. Pentadbir Sistem boleh membuang mesej yang tidak sepatutnya ada. Untuk perkara peribadi, gunakan e-mel atau sistem yang berkaitan dengan kerja itu.",
      ),
      check: { kind: "next" },
    },
  ],
};
