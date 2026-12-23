import type { Lesson } from "../types";
import { DEMO_SYSTEM } from "../fixtures";
import { accountMenuTarget, askStep, dialogText, goStep, norm, rules, t } from "./helpers";

const HRMS = "HR Management System";

/** Asking the superadmin for access to a system, and following the request. */
export const requestAccessLesson: Lesson = {
  id: "request-access",
  group: "systems",
  title: t("Requesting access", "Memohon akses"),
  summary: t(
    "Ask for access to a system you cannot open yet, see the request pending, and check your requests on the Request access page.",
    "Mohon akses ke sistem yang belum boleh anda buka, lihat permohonan yang belum diproses, dan semak permohonan anda di halaman Request access.",
  ),
  minutes: 4,
  startPath: "/app",
  steps: [
    {
      id: "intro",
      title: t("No access yet?", "Belum ada akses?"),
      body: t(
        `A card with a grey icon and a Request Access button is a system you cannot open yet. You ask the superadmin for access from the card. Click Request Access on the ${HRMS} card.`,
        `Kad dengan ikon kelabu dan butang Request Access ialah sistem yang belum boleh anda buka. Anda memohon akses daripada superadmin melalui kad itu. Klik Request Access pada kad ${HRMS}.`,
      ),
      target: `[aria-label="Request Access: ${HRMS}"]`,
      page: "/app",
      check: { kind: "dom", test: () => dialogText().includes(`Request access to ${HRMS}`) },
      hint: t("The systems you cannot open come last. The button is at the bottom of the card.", "Sistem yang belum boleh dibuka berada di hujung senarai. Butang berada di bahagian bawah kad."),
    },
    {
      id: "send-request",
      title: t("Say why you need it", "Nyatakan sebab anda memerlukannya"),
      body: t(
        "A short reason helps the superadmin decide quickly. Type a reason of at least a few words, for example \"I submit claims for my team\", then press Send request.",
        "Sebab yang ringkas membantu superadmin membuat keputusan dengan cepat. Taip sebab sekurang-kurangnya beberapa perkataan, contohnya \"I submit claims for my team\", kemudian tekan Send request.",
      ),
      target: "#access-reason",
      page: "/app",
      check: {
        kind: "request",
        method: "POST",
        path: /^\/api\/access-requests$/,
        validate: req => rules(
          [Number(req.body?.systemId) === DEMO_SYSTEM.hrms, t(`Request access to ${HRMS}, not another system.`, `Mohon akses ke ${HRMS}, bukan sistem lain.`)],
          [norm(req.body?.reason).split(" ").filter(Boolean).length >= 3, t("Give a reason of at least three words.", "Berikan sebab sekurang-kurangnya tiga perkataan.")],
        ),
      },
      answer: t("Type \"I submit claims for my team\" in the Reason box and press Send request.", "Taip \"I submit claims for my team\" dalam kotak Reason dan tekan Send request."),
    },
    askStep(
      "pending",
      t("What happens next", "Apa berlaku seterusnya"),
      t(
        `Look at the ${HRMS} card now. What does it show until the superadmin decides?`,
        `Lihat kad ${HRMS} sekarang. Apakah yang dipaparkan sehingga superadmin membuat keputusan?`,
      ),
      [t("Open System", "Open System"), t("Request pending", "Request pending"), t("Nothing changes", "Tiada perubahan")],
      1,
      { target: `[aria-label^="Request Access: ${HRMS}"]`, page: "/app" },
    ),
    goStep(
      "requests-page",
      t("All your requests in one list", "Semua permohonan anda dalam satu senarai"),
      t(
        "Open your account menu (My space in the sidebar, or your picture at the top right on a phone) and choose Request access.",
        "Buka menu akaun anda (My space di bar sisi, atau gambar anda di bahagian atas kanan pada telefon) dan pilih Request access.",
      ),
      /^\/account\/request-access\/?$/,
      { target: [{ selector: '[role="menuitem"]', text: "Request access" }, accountMenuTarget] },
    ),
    askStep(
      "rejected",
      t("A request that was turned down", "Permohonan yang ditolak"),
      t(
        "This page lists every system with your access or request status. Which system's last request was rejected? You can ask again for it.",
        "Halaman ini menyenaraikan setiap sistem dengan status akses atau permohonan anda. Sistem manakah yang permohonan terakhirnya ditolak? Anda boleh memohon sekali lagi.",
      ),
      [t("Finance Management System", "Finance Management System"), t("Customer Relationship System", "Customer Relationship System"), t(HRMS, HRMS)],
      1,
      {
        page: "/account/request-access",
        why: t("Look for the red line \"Your last request was rejected\".", "Cari baris merah \"Your last request was rejected\"."),
      },
    ),
    {
      id: "wrap-up",
      title: t("Requests go to the superadmin", "Permohonan dihantar kepada superadmin"),
      body: t(
        "Once your request is approved, the icon turns green and Open System appears. You don't need to do anything else.",
        "Selepas permohonan anda diluluskan, ikon bertukar hijau dan butang Open System dipaparkan. Anda tidak perlu melakukan apa-apa lagi.",
      ),
      check: { kind: "next" },
    },
  ],
};
