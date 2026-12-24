import type { Lesson } from "../types";
import { accountMenuTarget, askStep, goStep, onScreen, readStep, t } from "./helpers";

/**
 * Your account and password. The password form is practised without ever
 * sending it: the lesson stops at the form's own length check, and the fake
 * server refuses any password change anyway. Learners are told never to type
 * their real password here.
 */
export const accountLesson: Lesson = {
  id: "account",
  group: "account",
  title: t("Your password and signing out", "Kata laluan anda dan log keluar"),
  summary: t(
    "Where to change your password, the password rule, what happens to your other devices, and signing out.",
    "Tempat menukar kata laluan, peraturan kata laluan, apa yang berlaku kepada peranti lain anda, dan log keluar.",
  ),
  minutes: 3,
  startPath: "/app",
  steps: [
    goStep(
      "open-password",
      t("Change your password", "Tukar kata laluan anda"),
      t(
        "Open your account menu (My space in the sidebar, or your picture at the top right on a phone) and choose Reset password.",
        "Buka menu akaun anda (My space di bar sisi, atau gambar anda di bahagian atas kanan pada telefon) dan pilih Reset password.",
      ),
      /^\/account\/password\/?$/,
      { target: [{ selector: '[role="menuitem"]', text: "Reset password" }, accountMenuTarget] },
    ),
    {
      id: "password-rule",
      title: t("Practise the rule, not your password", "Berlatih peraturan, bukan kata laluan anda"),
      body: t(
        "Never type your real password in a lesson. Type \"practice\" in all three boxes and press Change password. The form will tell you what is wrong.",
        "Jangan sekali-kali taip kata laluan sebenar anda dalam pelajaran. Taip \"practice\" dalam ketiga-tiga kotak dan tekan Change password. Borang akan memberitahu apa yang salah.",
      ),
      target: { selector: "button", text: "Change password" },
      page: "/account/password",
      check: { kind: "dom", test: () => onScreen("form p", "Use at least 12 characters") || onScreen("form p", "different from your current one") },
      hint: t("The message appears under the New password box after you press Change password.", "Mesej dipaparkan di bawah kotak New password selepas anda menekan Change password."),
    },
    askStep(
      "rule-question",
      t("The password rule", "Peraturan kata laluan"),
      t("How long must a new password be?", "Berapa panjang kata laluan baharu mesti?"),
      [t("At least 8 characters", "Sekurang-kurangnya 8 aksara"), t("At least 12 characters", "Sekurang-kurangnya 12 aksara"), t("Exactly 10 characters", "Tepat 10 aksara")],
      1,
      { page: "/account/password", why: t("Read the label of the New password box.", "Baca label kotak New password.") },
    ),
    askStep(
      "devices-question",
      t("Your other devices", "Peranti lain anda"),
      t(
        "Read the line under the page title. When you change your password, what happens to your other devices, such as your phone?",
        "Baca baris di bawah tajuk halaman. Apabila anda menukar kata laluan, apa yang berlaku kepada peranti lain anda, seperti telefon?",
      ),
      [t("Nothing", "Tiada apa-apa"), t("They are signed out", "Ia dilog keluar"), t("They get the new password by email", "Ia menerima kata laluan baharu melalui e-mel")],
      1,
      { page: "/account/password" },
    ),
    askStep(
      "sign-out",
      t("Signing out", "Log keluar"),
      t(
        "On a shared computer, always sign out when you finish. Where is Log out?",
        "Pada komputer yang dikongsi, sentiasa log keluar apabila selesai. Di manakah Log out?",
      ),
      [t("On the General info page", "Di halaman General info"), t("At the bottom of the account menu (My space)", "Di bahagian bawah menu akaun (My space)"), t("On the home page under Your systems", "Di halaman utama di bawah Your systems")],
      1,
    ),
    readStep(
      "wrap-up",
      t("Your account is in your hands", "Akaun anda di tangan anda"),
      t(
        "Change your password from the account menu any time. If you are locked out, use \"Forgot password?\" on the sign in page and the superadmin will help.",
        "Tukar kata laluan anda melalui menu akaun bila-bila masa. Jika anda tidak dapat log masuk, gunakan \"Forgot password?\" di halaman log masuk dan superadmin akan membantu.",
      ),
    ),
  ],
};
