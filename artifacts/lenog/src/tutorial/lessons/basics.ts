import type { Lesson } from "../types";
import { DEMO_ANNOUNCEMENT, OVERDUE_TASK } from "../fixtures";
import { accountMenuTarget, askStep, dialogText, goStep, navTarget, onScreen, readStep, t } from "./helpers";

/**
 * Portal basics: signing in, the home page and finding your way around.
 * Every later lesson assumes it.
 */
export const basicsLesson: Lesson = {
  id: "basics",
  group: "basics",
  title: t("Lenog Portal basics", "Asas Lenog Portal"),
  summary: t(
    "Signing in, the home page, announcements, your TMS tasks, who is online, the sidebar and your account menu.",
    "Log masuk, halaman utama, pengumuman, tugasan TMS anda, siapa dalam talian, bar sisi dan menu akaun anda.",
  ),
  minutes: 5,
  startPath: "/app",
  steps: [
    readStep(
      "welcome",
      t("Welcome to Lenog Portal", "Selamat datang ke Lenog Portal"),
      t(
        "You are in tutorial mode. The orange frame means everything on screen is dummy data and nothing you do is saved. Each step tells you what to do, and the lesson moves on only when you have done it correctly.",
        "Anda berada dalam mod tutorial. Bingkai oren bermaksud semua di skrin ialah data contoh dan tiada apa yang anda lakukan akan disimpan. Setiap langkah memberitahu apa yang perlu dilakukan, dan pelajaran hanya diteruskan apabila anda melakukannya dengan betul.",
      ),
    ),
    readStep(
      "sign-in",
      t("One sign in for every system", "Satu log masuk untuk semua sistem"),
      t(
        "Lenog Portal is the one place you sign in, with your work email and password. Every company system you have access to opens from here without asking for another password. If you forget your password, use \"Forgot password?\" on the sign in page: the superadmin gives you a temporary password, and you then choose your own.",
        "Lenog Portal ialah satu-satunya tempat anda log masuk, menggunakan e-mel kerja dan kata laluan anda. Setiap sistem syarikat yang anda boleh akses dibuka dari sini tanpa meminta kata laluan lain. Jika anda terlupa kata laluan, gunakan \"Forgot password?\" di halaman log masuk: superadmin akan memberi kata laluan sementara, kemudian anda memilih kata laluan sendiri.",
      ),
    ),
    {
      id: "read-announcement",
      title: t("Read an announcement", "Baca pengumuman"),
      body: t(
        "Announcements for all staff are the picture cards under \"What's new\" on the home page. Click the first card to read the full announcement.",
        "Pengumuman untuk semua kakitangan ialah kad bergambar di bawah \"What's new\" di halaman utama. Klik kad pertama untuk membaca pengumuman penuh.",
      ),
      target: `[aria-label="Read announcement: ${DEMO_ANNOUNCEMENT.claims}"]`,
      page: "/app",
      check: { kind: "dom", test: () => dialogText().includes(DEMO_ANNOUNCEMENT.claims) },
      hint: t(
        "If the first card is out of view, use the left arrow beside \"What's new\" to go back to it.",
        "Jika kad pertama tidak kelihatan, gunakan anak panah kiri di sebelah \"What's new\" untuk kembali kepadanya.",
      ),
    },
    askStep(
      "announcement-question",
      t("What does it say?", "Apa yang dinyatakan?"),
      t(
        "Read the announcement you opened. By when must this year's claims be submitted?",
        "Baca pengumuman yang anda buka. Bilakah tarikh akhir untuk menghantar tuntutan tahun ini?",
      ),
      [t("31 December", "31 Disember"), t("19 December", "19 Disember"), t("With the January salary", "Bersama gaji Januari")],
      1,
      { why: t("Look at the first line of the announcement again.", "Lihat semula baris pertama pengumuman itu.") },
    ),
    askStep(
      "tms-tasks",
      t("Your TMS tasks", "Tugasan TMS anda"),
      t(
        "Close the announcement. On the right of the home page (further down on a small screen), \"My TMS tasks\" lists the open tasks where you are the person in charge, overdue ones first. Which task is overdue?",
        "Tutup pengumuman itu. Di sebelah kanan halaman utama (lebih ke bawah pada skrin kecil), \"My TMS tasks\" menyenaraikan tugasan terbuka di mana anda orang yang bertanggungjawab, yang lewat dahulu. Tugasan manakah yang sudah lewat?",
      ),
      [
        t("Prepare the toolbox talk slides", "Prepare the toolbox talk slides"),
        t(OVERDUE_TASK, OVERDUE_TASK),
        t("Review contractor permits", "Review contractor permits"),
      ],
      1,
      {
        target: 'section[aria-labelledby="tms-tasks-heading"]',
        page: "/app",
        why: t("Overdue tasks are marked in red with \"days overdue\".", "Tugasan lewat ditanda merah dengan \"days overdue\"."),
      },
    ),
    askStep(
      "who-is-online",
      t("Who's online", "Siapa dalam talian"),
      t(
        "\"Who's online\" shows who has the portal open now, and which system people last opened from it. How many people are online?",
        "\"Who's online\" menunjukkan siapa yang sedang membuka portal, dan sistem yang terakhir mereka buka darinya. Berapa orang dalam talian?",
      ),
      [t("1", "1"), t("3", "3"), t("4", "4")],
      1,
      {
        target: 'section[aria-labelledby="online-heading"]',
        page: "/app",
        why: t("Count only the people under \"online\", or read the green badge next to the heading.", "Kira hanya mereka yang \"online\", atau baca lencana hijau di sebelah tajuk."),
      },
    ),
    goStep(
      "sidebar",
      t("Use the sidebar", "Gunakan bar sisi"),
      t(
        "The sidebar on the left lists the portal pages. Click Calendar.",
        "Bar sisi di sebelah kiri menyenaraikan halaman portal. Klik Calendar.",
      ),
      /^\/calendar\/?$/,
      {
        target: navTarget("/calendar"),
        hint: t(
          "On a phone the pages are in the bar at the bottom of the screen, and More lists the rest.",
          "Pada telefon, halaman berada di bar di bahagian bawah skrin, dan More menyenaraikan yang lain.",
        ),
      },
    ),
    goStep(
      "back-home",
      t("Back to the home page", "Kembali ke halaman utama"),
      t(
        "Click Main Page in the sidebar, or the Lenog Portal logo, to go back to the home page.",
        "Klik Main Page di bar sisi, atau logo Lenog Portal, untuk kembali ke halaman utama.",
      ),
      /^\/app\/?$/,
      { target: navTarget("/app") },
    ),
    {
      id: "account-menu",
      title: t("Your account menu", "Menu akaun anda"),
      body: t(
        "My space, under the logo in the sidebar, opens your account menu. Click it. On a phone, click your picture at the top right.",
        "My space, di bawah logo di bar sisi, membuka menu akaun anda. Klik padanya. Pada telefon, klik gambar anda di bahagian atas kanan.",
      ),
      target: accountMenuTarget,
      check: { kind: "dom", test: () => onScreen('[role="menu"]') },
    },
    goStep(
      "account-profile",
      t("Open your profile", "Buka profil anda"),
      t(
        "Click Account profile in the menu.",
        "Klik Account profile dalam menu.",
      ),
      /^\/account\/?$/,
      {
        target: [{ selector: '[role="menuitem"]', text: "Account profile" }, accountMenuTarget],
        hint: t("If the menu closed, click My space again.", "Jika menu tertutup, klik My space sekali lagi."),
      },
    ),
    askStep(
      "profile-question",
      t("Changing your details", "Menukar butiran anda"),
      t(
        "Your profile shows your name, work email, roles and the systems you can open. Read the line under the page title: who changes your name or work email if they are wrong?",
        "Profil anda menunjukkan nama, e-mel kerja, peranan dan sistem yang boleh anda buka. Baca baris di bawah tajuk halaman: siapa yang menukar nama atau e-mel kerja anda jika salah?",
      ),
      [t("I edit them on this page", "Saya mengubahnya di halaman ini"), t("The superadmin", "Superadmin"), t("Nobody, they cannot change", "Tiada sesiapa, ia tidak boleh diubah")],
      1,
      { page: "/account" },
    ),
    readStep(
      "wrap-up",
      t("You know your way around", "Anda sudah tahu selok-belok portal"),
      t(
        "That is the portal: announcements and your tasks on the home page, pages in the sidebar, your account under My space. The Log out item at the bottom of the account menu signs you out of the portal. Next, take \"Opening your systems\" to learn how to get into each system.",
        "Itulah portal: pengumuman dan tugasan anda di halaman utama, halaman di bar sisi, akaun anda di bawah My space. Pilihan Log out di bahagian bawah menu akaun akan melog keluar anda dari portal. Seterusnya, ambil \"Membuka sistem anda\" untuk belajar cara masuk ke setiap sistem.",
      ),
    ),
  ],
};
