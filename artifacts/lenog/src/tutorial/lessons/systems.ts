import type { Lesson } from "../types";
import { DEMO_SYSTEM } from "../fixtures";
import { askStep, goStep, navTarget, onScreen, readStep, rules, t, triedToOpen } from "./helpers";

const ODOS_TOGGLE = `[aria-controls="system-${DEMO_SYSTEM.odos}-details"]`;
const TMS = "Task Management System";

/** Opening systems: cards, details, Open System, pins, views and shortcuts. */
export const systemsLesson: Lesson = {
  id: "systems",
  group: "systems",
  title: t("Opening your systems", "Membuka sistem anda"),
  summary: t(
    "System cards, details and modules, Open System, pinning, simple view, shortcuts and the All Systems page.",
    "Kad sistem, butiran dan modul, Open System, pin, paparan ringkas, pintasan dan halaman All Systems.",
  ),
  minutes: 6,
  startPath: "/app",
  steps: [
    readStep(
      "intro",
      t("Every system in one place", "Semua sistem di satu tempat"),
      t(
        "Under \"Your systems\" each company system has a card. A green icon and an Open System button mean you can open it. A grey icon and a Request Access button mean you have no access to it yet. In this lesson you will open a system the way you will every day.",
        "Di bawah \"Your systems\" setiap sistem syarikat mempunyai kad. Ikon hijau dan butang Open System bermaksud anda boleh membukanya. Ikon kelabu dan butang Request Access bermaksud anda belum mempunyai akses. Dalam pelajaran ini anda akan membuka sistem seperti yang anda lakukan setiap hari.",
      ),
    ),
    askStep(
      "count",
      t("How many can you open?", "Berapa yang boleh anda buka?"),
      t(
        "Look at the two numbers under \"Your systems\". How many systems are available to you?",
        "Lihat dua nombor di bawah \"Your systems\". Berapa banyak sistem yang tersedia untuk anda?",
      ),
      [t("3", "3"), t("6", "6"), t("2", "2")],
      0,
      {
        target: '[data-tour="systems-count"]',
        page: "/app",
        why: t("Read the green number before \"available to you\", not the total.", "Baca nombor hijau sebelum \"available to you\", bukan jumlah keseluruhan."),
      },
    ),
    {
      id: "detailed-view",
      title: t("Detailed view", "Paparan terperinci"),
      body: t(
        "You see one small tile per system: that is the simple view. Turn \"Simple view\" off to get large cards with the details of each system.",
        "Anda melihat satu jubin kecil bagi setiap sistem: itulah paparan ringkas. Matikan \"Simple view\" untuk mendapatkan kad besar dengan butiran setiap sistem.",
      ),
      target: "#simple-systems-view",
      page: "/app",
      check: {
        kind: "request",
        method: "PUT",
        path: /^\/api\/account\/homepage-preferences\/systems-view$/,
        validate: req => rules([req.body?.systemsView === "detailed", t("Turn Simple view off.", "Matikan Simple view.")]),
      },
    },
    {
      id: "expand-odos",
      title: t("See what a system does", "Lihat fungsi sesuatu sistem"),
      body: t(
        "Click the ODOS card (its picture or name, not the button) to see its details and modules.",
        "Klik kad ODOS (gambar atau namanya, bukan butang) untuk melihat butiran dan modulnya.",
      ),
      target: ODOS_TOGGLE,
      page: "/app",
      check: { kind: "dom", test: () => onScreen(`${ODOS_TOGGLE}[aria-expanded="true"]`) },
    },
    askStep(
      "odos-modules",
      t("Read the modules", "Baca modulnya"),
      t(
        "The open card lists the system's modules. Which of these is a module of ODOS?",
        "Kad yang dibuka menyenaraikan modul sistem itu. Antara berikut, yang manakah modul ODOS?",
      ),
      [t("Leave", "Leave"), t("Facility Management", "Facility Management"), t("Incidents", "Incidents")],
      1,
      { target: `#system-${DEMO_SYSTEM.odos}-details`, page: "/app" },
    ),
    {
      id: "open-odos",
      title: t("Open a system", "Buka sistem"),
      body: t(
        "Click Open System on the ODOS card. In real use ODOS opens in this tab and signs you in automatically. During the lesson you stay here and a message tells you what would happen.",
        "Klik Open System pada kad ODOS. Dalam penggunaan sebenar ODOS dibuka dalam tab ini dan anda dilog masuk secara automatik. Semasa pelajaran anda kekal di sini dan mesej akan memberitahu apa yang akan berlaku.",
      ),
      target: '[aria-label="Open System: ODOS"]',
      page: "/app",
      check: { kind: "dom", test: () => triedToOpen("odos.demo.invalid") },
      hint: t("The green Open System button is at the bottom of the ODOS card.", "Butang hijau Open System berada di bahagian bawah kad ODOS."),
    },
    {
      id: "pin-tms",
      title: t("Pin a system you use often", "Pin sistem yang kerap digunakan"),
      body: t(
        `Pinned systems go to the front. Click the pin at the top right of the ${TMS} card.`,
        `Sistem yang dipin diletakkan di hadapan. Klik pin di bahagian atas kanan kad ${TMS}.`,
      ),
      target: `[aria-label="Pin System: ${TMS}"]`,
      page: "/app",
      check: {
        kind: "request",
        method: "PUT",
        path: /^\/api\/account\/system-pins\/\d+$/,
        validate: req => rules(
          [req.path.endsWith(`/${DEMO_SYSTEM.tms}`), t(`Pin the ${TMS} card, not another system.`, `Pin kad ${TMS}, bukan sistem lain.`)],
          [req.body?.pinned === true, t("That removed a pin. Click the pin again to pin it.", "Itu membuang pin. Klik pin sekali lagi untuk memasangnya.")],
        ),
      },
      answer: t(`Click the round pin button on the top right corner of the ${TMS} card.`, `Klik butang pin bulat di penjuru atas kanan kad ${TMS}.`),
    },
    {
      id: "pinned-tab",
      title: t("Show only your pinned systems", "Tunjuk sistem yang dipin sahaja"),
      body: t(
        "Click the My Pinned Systems tab above the cards. The portal remembers the tab you choose.",
        "Klik tab My Pinned Systems di atas kad. Portal akan mengingati tab yang anda pilih.",
      ),
      target: { selector: '[role="tab"]', text: "My Pinned Systems" },
      page: "/app",
      check: {
        kind: "request",
        method: "PUT",
        path: /^\/api\/account\/homepage-preferences$/,
        validate: req => rules([req.body?.tab === "pinned", t("Choose My Pinned Systems.", "Pilih My Pinned Systems.")]),
      },
    },
    {
      id: "all-tab",
      title: t("Back to all systems", "Kembali ke semua sistem"),
      body: t(
        "Only the pinned system shows now. Click the All Systems tab to see every card again.",
        "Hanya sistem yang dipin dipaparkan sekarang. Klik tab All Systems untuk melihat semua kad semula.",
      ),
      target: { selector: '[role="tab"]', text: "All Systems" },
      page: "/app",
      check: {
        kind: "request",
        method: "PUT",
        path: /^\/api\/account\/homepage-preferences$/,
        validate: req => rules([req.body?.tab === "all", t("Choose All Systems.", "Pilih All Systems.")]),
      },
    },
    {
      id: "simple-view",
      title: t("Back to simple view", "Kembali ke paparan ringkas"),
      body: t(
        "Turn \"Simple view\" on again to go back to the small tiles, handy on a phone. The portal remembers the view you choose.",
        "Hidupkan \"Simple view\" semula untuk kembali ke jubin kecil, sesuai untuk telefon. Portal akan mengingati paparan yang anda pilih.",
      ),
      target: "#simple-systems-view",
      page: "/app",
      check: {
        kind: "request",
        method: "PUT",
        path: /^\/api\/account\/homepage-preferences\/systems-view$/,
        validate: req => rules([req.body?.systemsView === "simple", t("Turn Simple view on.", "Hidupkan Simple view.")]),
      },
    },
    {
      id: "shortcut",
      title: t("Shortcuts", "Pintasan"),
      body: t(
        "The buttons under the greeting are shortcuts to common tasks inside a system. Click \"Apply for leave\".",
        "Butang di bawah ucapan ialah pintasan ke tugasan biasa dalam sesuatu sistem. Klik \"Apply for leave\".",
      ),
      target: { selector: '[aria-label="Homepage shortcuts"] button', text: "Apply for leave" },
      page: "/app",
      check: { kind: "dom", test: () => triedToOpen("hrms.demo.invalid") },
    },
    goStep(
      "all-systems-page",
      t("The All Systems page", "Halaman All Systems"),
      t(
        "All Systems in the sidebar lists every system on its own page, without the rest of the home page. Open it.",
        "All Systems di bar sisi menyenaraikan semua sistem di halamannya sendiri, tanpa bahagian lain halaman utama. Bukanya.",
      ),
      /^\/all-systems\/?$/,
      { target: navTarget("/all-systems") },
    ),
    readStep(
      "wrap-up",
      t("That's how you open systems", "Begitulah cara membuka sistem"),
      t(
        "Open System signs you in to the system with your portal account. If a system shows \"Request Access\", take the next lesson, \"Requesting access\".",
        "Open System melog masuk anda ke sistem itu menggunakan akaun portal anda. Jika sesuatu sistem menunjukkan \"Request Access\", ambil pelajaran seterusnya, \"Memohon akses\".",
      ),
    ),
  ],
};
