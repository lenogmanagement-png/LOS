import { useEffect, type ReactNode } from "react";
import { Link } from "wouter";
import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { isInstalledApp, phoneKind, useInstallPrompt } from "@/lib/phone-app";

// Install steps for staff. Open to everyone, so one link works before signing in.
const guides: { kind: "iphone" | "android"; title: string; steps: ReactNode[] }[] = [
  {
    kind: "iphone",
    title: "iPhone and iPad",
    steps: [
      <>Open this page in <b>Safari</b>.</>,
      <>Tap <b>Share</b>, the square with an arrow pointing up. If you don't see it, tap <b>•••</b> first.</>,
      <>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</>,
      <>Open Lenog Portal from your home screen and sign in.</>,
    ],
  },
  {
    kind: "android",
    title: "Android",
    steps: [
      <>Open this page in <b>Chrome</b>.</>,
      <>Tap <b>⋮</b> at the top right.</>,
      <>Choose <b>Add to Home screen</b> or <b>Install app</b>, then <b>Install</b>.</>,
      <>Open Lenog Portal from your home screen and sign in.</>,
    ],
  },
];

export default function PhoneApp() {
  const install = useInstallPrompt();
  const kind = phoneKind();
  const installed = isInstalledApp();
  // This phone's own steps come first.
  const ordered = [...guides].sort((a, b) => Number(b.kind === kind) - Number(a.kind === kind));

  useEffect(() => {
    const previous = document.title;
    document.title = "Lenog Portal on your phone";
    return () => { document.title = previous; };
  }, []);

  return (
    <AuthShell title="Lenog Portal on your phone" subtitle="Add it to your home screen and it opens like any other app. There is nothing to download from a store.">
      {installed ? (
        <p role="status" className="rounded-xl bg-[#0D7259]/10 p-4 text-sm text-[#0A5C48]">You are already using the app on this device.</p>
      ) : install ? (
        <Button type="button" onClick={install} className="h-12 w-full rounded-xl bg-[#0D7259] text-white hover:bg-[#0A5C48]">Install Lenog Portal</Button>
      ) : null}
      {!installed && (
        <div className={install ? "mt-8 space-y-8" : "space-y-8"}>
          {ordered.map(guide => (
            <section key={guide.kind} aria-labelledby={`${guide.kind}-steps`}>
              <h2 id={`${guide.kind}-steps`} className="text-base font-semibold text-gray-900">{guide.title}</h2>
              <ol className="mt-3 space-y-3">
                {guide.steps.map((step, index) => (
                  <li key={index} className="flex gap-3 text-sm leading-6 text-gray-700">
                    <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#0D7259]/10 text-xs font-semibold text-[#0D7259]">{index + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
      <Button asChild variant="outline" className="mt-8 h-11 w-full rounded-xl">
        <Link href="/app">Go to Lenog Portal</Link>
      </Button>
    </AuthShell>
  );
}
