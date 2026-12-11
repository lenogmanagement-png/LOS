import type { Lesson } from "../types";
import { DEMO_ANNOUNCEMENT } from "../fixtures";
import { askStep, dialogText, goStep, norm, rules, t } from "./helpers";

const NEW_TITLE = "Family day 2027";

/** Managing the home page announcements, as Announcers and System Admins do. */
export const announcementsLesson: Lesson = {
  id: "announcements",
  group: "managing",
  title: t("Managing announcements", "Mengurus pengumuman"),
  summary: t(
    "Post an announcement, read each one's status, and change the order of the slides.",
    "Siarkan pengumuman, baca status setiap satu, dan tukar susunan slaid.",
  ),
  minutes: 5,
  startPath: "/app",
  steps: [
    goStep(
      "open-manager",
      t("Who manages announcements", "Siapa mengurus pengumuman"),
      t(
        "Announcers, System Admins and superadmins manage the slides on everyone's home page. For this lesson you are an Announcer. Click Manage announcements beside \"What's new\".",
        "Pengumum, Pentadbir Sistem dan superadmin mengurus slaid di halaman utama semua orang. Untuk pelajaran ini anda ialah Pengumum. Klik Manage announcements di sebelah \"What's new\".",
      ),
      /^\/manage\/announcements\/?$/,
      { target: { selector: "a", text: "Manage announcements" } },
    ),
    {
      id: "new",
      title: t("Start a new one", "Mulakan pengumuman baharu"),
      body: t("Click New announcement.", "Klik New announcement."),
      target: { selector: "button", text: "New announcement" },
      page: "/manage/announcements",
      check: { kind: "dom", test: () => dialogText().includes("New announcement") },
    },
    {
      id: "post",
      title: t("Write and post it", "Tulis dan siarkan"),
      body: t(
        `Title: ${NEW_TITLE}. Summary: one line about it, such as the date and place. Keep \"Show on the home page\" on, then press Post announcement. A banner image is optional.`,
        `Tajuk: ${NEW_TITLE}. Ringkasan: satu baris mengenainya, seperti tarikh dan tempat. Biarkan \"Show on the home page\" hidup, kemudian tekan Post announcement. Imej sepanduk adalah pilihan.`,
      ),
      target: '[placeholder="e.g. Hari Raya office hours"]',
      page: "/manage/announcements",
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/manage\/announcements$/,
        validate: req => rules(
          [norm(req.body?.title) === norm(NEW_TITLE), t(`The title must be ${NEW_TITLE}.`, `Tajuk mestilah ${NEW_TITLE}.`)],
          [norm(req.body?.summary).length >= 10, t("Write a one line summary.", "Tulis ringkasan satu baris.")],
          [req.body?.visible === true, t("Keep \"Show on the home page\" on, or nobody will see it.", "Biarkan \"Show on the home page\" hidup, jika tidak tiada siapa akan melihatnya.")],
        ),
        onPass: (_req, response, memory) => {
          memory.newId = (response as { id?: number } | null)?.id;
        },
      },
      answer: t(
        `Title \"${NEW_TITLE}\", Summary \"Saturday 14 March at the city park.\", switch on, Post announcement.`,
        `Tajuk \"${NEW_TITLE}\", Summary \"Saturday 14 March at the city park.\", suis hidup, Post announcement.`,
      ),
    },
    askStep(
      "status",
      t("Read the status", "Baca status"),
      t(
        `Each announcement has a status: Live is on the home page now, Scheduled starts later, Hidden is a draft. What is the status of \"${DEMO_ANNOUNCEMENT.closed}\"?`,
        `Setiap pengumuman mempunyai status: Live dipaparkan sekarang, Scheduled bermula kemudian, Hidden ialah draf. Apakah status \"${DEMO_ANNOUNCEMENT.closed}\"?`,
      ),
      [t("Live", "Live"), t("Scheduled", "Scheduled"), t("Hidden", "Hidden")],
      1,
      { page: "/manage/announcements", why: t("Look at the coloured badge next to its title.", "Lihat lencana berwarna di sebelah tajuknya.") },
    ),
    {
      id: "reorder",
      title: t("Change the order", "Tukar susunan"),
      body: t(
        `New announcements go first. Move \"${NEW_TITLE}\" one place later with its down arrow, so the claims reminder shows first again.`,
        `Pengumuman baharu diletakkan di hadapan. Alihkan \"${NEW_TITLE}\" satu tempat ke belakang dengan anak panah bawahnya, supaya peringatan tuntutan dipaparkan dahulu semula.`,
      ),
      target: `[aria-label="Move ${NEW_TITLE} later"]`,
      page: "/manage/announcements",
      check: {
        kind: "request",
        method: "PUT",
        path: /^\/api\/manage\/announcements\/order$/,
        validate: (req, memory) => {
          const ids = Array.isArray(req.body?.ids) ? (req.body.ids as unknown[]).map(Number) : [];
          return rules([ids[1] === memory.newId, t(`Move ${NEW_TITLE} from first place to second.`, `Alihkan ${NEW_TITLE} dari tempat pertama ke tempat kedua.`)]);
        },
      },
    },
    goStep(
      "check-home",
      t("See it as staff do", "Lihat seperti kakitangan"),
      t(
        "The Preview at the top of this page shows what staff see. Now go back to the home page (Main Page in the sidebar) to see it there.",
        "Preview di bahagian atas halaman ini menunjukkan apa yang dilihat oleh kakitangan. Sekarang kembali ke halaman utama (Main Page di bar sisi) untuk melihatnya di sana.",
      ),
      /^\/app\/?$/,
      { target: ['[data-tour="nav:/app"]', '[aria-label="Open portal navigation"]', '[aria-label="Show sidebar"]'] },
    ),
    {
      id: "wrap-up",
      title: t("Announcements, done", "Pengumuman, selesai"),
      body: t(
        "Edit changes an announcement; the menu beside it removes one. To take one down for a while, edit it and turn off \"Show on the home page\" instead of removing it.",
        "Edit mengubah pengumuman; menu di sebelahnya membuangnya. Untuk menurunkannya buat sementara, edit dan matikan \"Show on the home page\" dan bukannya membuangnya.",
      ),
      check: { kind: "next" },
    },
  ],
};
