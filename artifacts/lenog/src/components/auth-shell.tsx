import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { KeyRound, Layers, ShieldCheck } from "lucide-react";
import { ease } from "@/lib/motion";

const highlights = [
  { icon: ShieldCheck, text: "Secure sign-in with your work email" },
  { icon: Layers, text: "Every system and its modules in one place" },
  { icon: KeyRound, text: "Request access and manage your password" },
];

// Signed-out pages (sign in, reset password): a green brand panel on wide screens and the form card beside it.
export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen w-full lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-[#0D7259] via-[#0B6650] to-[#063D30] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="bg-dots-light absolute inset-0" aria-hidden />
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-3xl" aria-hidden />
        <div className="absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-emerald-300/10 blur-3xl" aria-hidden />

        <motion.span
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease }}
          className="relative inline-flex h-12 w-fit items-center rounded-xl bg-white px-3 shadow-sm"
        >
          <img src="/logo.png" alt="Lenog" className="h-8 object-contain" />
        </motion.span>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.1, ease }}
          className="relative max-w-md space-y-6"
        >
          <h2 className="text-4xl font-semibold leading-tight">One sign-in for every Lenog system.</h2>
          <p className="text-base text-white/75">
            Open the systems you work in, see what each one does, and manage your account from one place.
          </p>
          <ul className="space-y-3 text-sm text-white/85">
            {highlights.map(({ icon: Icon, text }, index) => (
              <motion.li
                key={text}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.5, delay: 0.3 + index * 0.08, ease }}
                className="flex items-center gap-3"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                  <Icon className="h-4 w-4" />
                </span>
                {text}
              </motion.li>
            ))}
          </ul>
        </motion.div>

        <p className="relative text-xs text-white/50">Lenog Operating System</p>
      </aside>

      <main className="bg-dots flex items-center justify-center p-4 sm:p-8">
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.5, ease }}
          className="w-full max-w-md rounded-2xl border border-gray-200/70 bg-white p-8 shadow-[0_1px_2px_rgb(16_24_40/0.04),0_24px_48px_-24px_rgb(16_24_40/0.18)] sm:p-10"
        >
          <div className="mb-8 space-y-2">
            <img src="/logo.png" alt="Lenog" className="mb-6 h-10 object-contain lg:hidden" />
            <h1 className="text-2xl font-semibold text-gray-900">{title}</h1>
            <p className="text-sm text-gray-500">{subtitle}</p>
          </div>
          {children}
        </motion.div>
      </main>
    </div>
  );
}
