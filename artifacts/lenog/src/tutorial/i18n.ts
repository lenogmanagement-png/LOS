import type { Lang, Text } from "./types";

const LANG_KEY = "lenog.tutorial.lang";

export function readLang(): Lang {
  try {
    return localStorage.getItem(LANG_KEY) === "ms" ? "ms" : "en";
  } catch {
    return "en";
  }
}

export function storeLang(lang: Lang): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // Private mode: the choice simply lasts for this page.
  }
}

export function tr(text: Text, lang: Lang): string {
  return text[lang] || text.en;
}

/** Chrome around the lessons: the card, the picker, the welcome card. */
export const UI = {
  tutorial: { en: "Tutorial", ms: "Tutorial" },
  openTutorial: { en: "Open the Lenog Portal tutorial", ms: "Buka tutorial Lenog Portal" },
  pickerTitle: { en: "Lenog Portal tutorial", ms: "Tutorial Lenog Portal" },
  pickerIntro: {
    en: "Hands-on lessons on dummy data. Nothing you do in a lesson is saved, no other system is opened, and every portal feature is open to you while you learn, even ones your account does not normally use.",
    ms: "Pelajaran praktikal menggunakan data contoh. Tiada apa yang anda lakukan dalam pelajaran akan disimpan, tiada sistem lain dibuka, dan semua ciri portal dibuka untuk anda semasa belajar, termasuk ciri yang biasanya tiada dalam akaun anda.",
  },
  start: { en: "Start", ms: "Mula" },
  restart: { en: "Take again", ms: "Ulang semula" },
  completed: { en: "Completed", ms: "Selesai" },
  minutes: { en: "min", ms: "min" },
  modeBadge: {
    en: "Tutorial mode · dummy data · nothing is saved",
    ms: "Mod tutorial · data contoh · tiada yang disimpan",
  },
  exit: { en: "Exit tutorial", ms: "Keluar tutorial" },
  confirmExit: {
    en: "Leave the lesson? Your place in it is not kept.",
    ms: "Tinggalkan pelajaran? Kedudukan anda tidak akan disimpan.",
  },
  stepOf: { en: "Step {n} of {total}", ms: "Langkah {n} daripada {total}" },
  next: { en: "Next", ms: "Seterusnya" },
  minimise: { en: "Make the card smaller", ms: "Kecilkan kad" },
  expand: { en: "Show the whole card", ms: "Tunjuk kad penuh" },
  showHint: { en: "Show hint", ms: "Tunjuk petunjuk" },
  hint: { en: "Hint", ms: "Petunjuk" },
  answer: { en: "Answer", ms: "Jawapan" },
  notQuite: { en: "Not quite. Fix this and try again:", ms: "Belum tepat. Betulkan perkara ini dan cuba lagi:" },
  attempts: { en: "Wrong attempts: {n}", ms: "Percubaan salah: {n}" },
  answerAfter: {
    en: "The answer appears after 3 wrong attempts.",
    ms: "Jawapan akan dipaparkan selepas 3 percubaan salah.",
  },
  takeMeThere: { en: "Take me there", ms: "Bawa saya ke sana" },
  cantSeeTarget: {
    en: "The highlighted item is not on this page.",
    ms: "Item yang ditanda tiada di halaman ini.",
  },
  waiting: { en: "Do this on the screen to continue.", ms: "Lakukan ini pada skrin untuk teruskan." },
  done: { en: "Correct", ms: "Betul" },
  wrongChoice: {
    en: "That is not the right answer. Look at the screen again.",
    ms: "Itu bukan jawapan yang betul. Lihat skrin sekali lagi.",
  },
  lessonComplete: { en: "Lesson complete", ms: "Pelajaran selesai" },
  lessonCompleteBody: {
    en: "Well done. Nothing you entered was saved. Pick another lesson or go back to work.",
    ms: "Syabas. Tiada apa yang anda masukkan disimpan. Pilih pelajaran lain atau kembali bekerja.",
  },
  nextLesson: { en: "Next lesson", ms: "Pelajaran seterusnya" },
  backToWork: { en: "Back to work", ms: "Kembali bekerja" },
  restored: {
    en: "The page was reloaded, so this lesson started again from step 1 with fresh dummy data.",
    ms: "Halaman dimuat semula, jadi pelajaran ini bermula semula dari langkah 1 dengan data contoh baharu.",
  },
  welcomeTitle: { en: "New to Lenog Portal?", ms: "Baru menggunakan Lenog Portal?" },
  welcomeBody: {
    en: "Take the guided tutorial. It uses dummy data, saves nothing, and the first lesson takes about 5 minutes. You can open it any time from the Tutorial button at the top right.",
    ms: "Ikuti tutorial berpandu. Ia menggunakan data contoh, tidak menyimpan apa-apa, dan pelajaran pertama mengambil kira-kira 5 minit. Anda boleh membukanya bila-bila masa melalui butang Tutorial di bahagian atas kanan.",
  },
  welcomeStart: { en: "Start the tutorial", ms: "Mulakan tutorial" },
  welcomeLater: { en: "Not now", ms: "Bukan sekarang" },
  group: {
    basics: { en: "Getting started", ms: "Permulaan" },
    systems: { en: "Your systems", ms: "Sistem anda" },
    sharing: { en: "Working together", ms: "Bekerja bersama" },
    account: { en: "Your account", ms: "Akaun anda" },
    managing: { en: "For Announcers and document owners", ms: "Untuk Pengumum dan pemilik dokumen" },
  },
} satisfies Record<string, Text | Record<string, Text>>;

export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ""));
}
