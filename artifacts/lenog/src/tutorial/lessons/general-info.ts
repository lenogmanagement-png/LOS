import type { Lesson } from "../types";
import { DEMO_FILE, IT_SUPPORT_EXTENSION } from "../fixtures";
import { askStep, dialogText, goStep, navTarget, norm, rules, t } from "./helpers";

const BOX = "Company documents";

/** General info: the shared document box, then managing it as a General Info Admin. */
export const generalInfoLesson: Lesson = {
  id: "general-info",
  group: "sharing",
  title: t("General info documents", "Dokumen General info"),
  summary: t(
    "Open the shared documents, preview one, then rename the box and upload a file as a General Info Admin does.",
    "Buka dokumen bersama, pratonton satu dokumen, kemudian namakan semula kotak dan muat naik fail seperti General Info Admin.",
  ),
  minutes: 4,
  startPath: "/app",
  steps: [
    goStep(
      "open-page",
      t("Shared documents", "Dokumen bersama"),
      t(
        "General info holds documents for everyone: office hours, contacts, holiday lists. Click General info in the sidebar.",
        "General info menyimpan dokumen untuk semua: waktu pejabat, nombor hubungan, senarai cuti. Klik General info di bar sisi.",
      ),
      /^\/general-info\/?$/,
      { target: navTarget("/general-info") },
    ),
    {
      id: "open-box",
      title: t("Open the box", "Buka kotak"),
      body: t(`Click the \"${BOX}\" box to see its files.`, `Klik kotak \"${BOX}\" untuk melihat failnya.`),
      target: { selector: "button", text: BOX },
      page: "/general-info",
      check: { kind: "dom", test: () => dialogText().includes("View or download shared files") },
    },
    {
      id: "view-file",
      title: t("Preview a file", "Pratonton fail"),
      body: t(`Click View next to \"${DEMO_FILE.contacts}\".`, `Klik View di sebelah \"${DEMO_FILE.contacts}\".`),
      target: `[aria-label="View ${DEMO_FILE.contacts}"]`,
      page: "/general-info",
      check: { kind: "dom", test: () => dialogText().includes("File preview") && dialogText().includes("IT support") },
      hint: t("If the box closed, click it again first.", "Jika kotak tertutup, klik kotak itu sekali lagi dahulu."),
    },
    askStep(
      "file-question",
      t("Find the answer in the file", "Cari jawapan dalam fail"),
      t("Read the preview. Which extension do you call for IT support?", "Baca pratonton. Sambungan manakah yang anda hubungi untuk sokongan IT?"),
      [t("1000", "1000"), t(IT_SUPPORT_EXTENSION, IT_SUPPORT_EXTENSION), t("3100", "3100")],
      1,
      { page: "/general-info" },
    ),
    {
      id: "back-to-files",
      title: t("Back to the list", "Kembali ke senarai"),
      body: t(
        "Download saves the file to your computer (switched off in the lesson). Click Back to files.",
        "Download menyimpan fail ke komputer anda (dimatikan dalam pelajaran). Klik Back to files.",
      ),
      target: { selector: "button", text: "Back to files" },
      page: "/general-info",
      check: { kind: "dom", test: () => dialogText().includes("View or download shared files") },
      hint: t("If the box closed, open it again: the step passes once the file list shows.", "Jika kotak tertutup, buka semula: langkah ini lulus apabila senarai fail dipaparkan."),
    },
    {
      id: "rename",
      title: t("Rename the box", "Namakan semula kotak"),
      body: t(
        "General Info Admins look after these documents. Click Rename box, change the name to \"Company documents and forms\" and press Save name.",
        "General Info Admin menjaga dokumen ini. Klik Rename box, tukar nama kepada \"Company documents and forms\" dan tekan Save name.",
      ),
      target: [{ selector: "button", text: "Rename box" }, "#general-info-title"],
      page: "/general-info",
      check: {
        kind: "request",
        method: "PUT",
        path: /^\/api\/manage\/general-info$/,
        validate: req => rules([norm(req.body?.title) === "company documents and forms", t("The new name must be Company documents and forms.", "Nama baharu mestilah Company documents and forms.")]),
      },
      answer: t("Rename box, type \"Company documents and forms\", Save name.", "Rename box, taip \"Company documents and forms\", Save name."),
    },
    {
      id: "upload",
      title: t("Upload a file", "Muat naik fail"),
      body: t(
        "Click Upload file and pick any PDF, picture or text file of up to 10 MB from your computer. In the lesson the file stays on your computer: it is listed but never sent.",
        "Klik Upload file dan pilih mana-mana fail PDF, gambar atau teks sehingga 10 MB dari komputer anda. Dalam pelajaran, fail itu kekal di komputer anda: ia disenaraikan tetapi tidak dihantar.",
      ),
      target: { selector: "button", text: "Upload file" },
      page: "/general-info",
      check: { kind: "request", method: "POST", path: /^\/api\/manage\/general-info\/files$/ },
    },
    {
      id: "wrap-up",
      title: t("Documents for everyone", "Dokumen untuk semua"),
      body: t(
        "Everyone can view and download. General Info Admins can also rename the box and upload, replace or remove files. Ask the superadmin if you need that role.",
        "Semua boleh melihat dan memuat turun. General Info Admin juga boleh menamakan semula kotak dan memuat naik, mengganti atau membuang fail. Minta superadmin jika anda memerlukan peranan itu.",
      ),
      check: { kind: "next" },
    },
  ],
};
