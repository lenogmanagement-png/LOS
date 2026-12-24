import { useState } from "react";
import { Smartphone, X } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { isInstalledApp, phoneKind, useInstallPrompt } from "@/lib/phone-app";
import { isTutorialActive } from "@/tutorial/mode";

const dismissedKey = "lenog-phone-app-card-dismissed";

function readDismissed() {
  try {
    return window.localStorage.getItem(dismissedKey) === "true";
  } catch {
    return false;
  }
}

// Home page invitation, only on a phone or tablet that is still using the browser.
export function PhoneAppCard() {
  const [dismissed, setDismissed] = useState(readDismissed);
  const install = useInstallPrompt();
  if (dismissed || phoneKind() === "other" || isInstalledApp() || isTutorialActive()) return null;

  function dismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(dismissedKey, "true");
    } catch {
      // It stays closed until the page reloads.
    }
  }

  return (
    <section aria-labelledby="phone-app-heading" className="portal-surface relative flex items-start gap-4 p-5 pr-14">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#0D7259]/10 text-[#0D7259]">
        <Smartphone className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <h2 id="phone-app-heading" className="text-base font-bold text-foreground">Use Lenog Portal as an app</h2>
        <p className="mt-1 text-sm leading-relaxed text-gray-600">Add it to your home screen and open it with one tap.</p>
        {install ? (
          <Button type="button" onClick={install} className="mt-3 h-11 rounded-xl bg-[#0D7259] px-5 text-white hover:bg-[#0A5C48]">Install</Button>
        ) : (
          <Button asChild className="mt-3 h-11 rounded-xl bg-[#0D7259] px-5 text-white hover:bg-[#0A5C48]">
            <Link href="/phone-app">Show me how</Link>
          </Button>
        )}
      </div>
      <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={dismiss}
        className="absolute right-1.5 top-1.5 size-11 text-muted-foreground hover:bg-muted hover:text-foreground">
        <X className="size-4" aria-hidden />
      </Button>
    </section>
  );
}
