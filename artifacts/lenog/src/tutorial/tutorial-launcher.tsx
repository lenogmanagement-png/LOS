import { lazy, Suspense, useState } from "react";
import { GraduationCap, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UI, tr } from "./i18n";
import { useOptionalTutorial, useTutorial } from "./tutorial-provider";
import type { Lang } from "./types";

// The lesson list loads with the lessons, the first time someone opens the picker.
const TutorialPicker = lazy(() => import("./tutorial-picker").then(m => ({ default: m.TutorialPicker })));

export function LangSwitch({ lang, setLang, short }: { lang: Lang; setLang: (l: Lang) => void; short?: boolean }) {
  return (
    <div className="flex shrink-0 overflow-hidden rounded-md border border-border text-[11px] font-semibold">
      {(["en", "ms"] as const).map(l => (
        <button
          key={l}
          type="button"
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          className={`px-2.5 py-1 ${lang === l ? "bg-amber-500 text-black" : "text-muted-foreground hover:bg-muted"}`}
        >
          {short ? (l === "en" ? "EN" : "BM") : l === "en" ? "English" : "Bahasa Melayu"}
        </button>
      ))}
    </div>
  );
}

/**
 * The header button, left of the account menu, on every signed-in page and
 * for every role. Icon only on phones. Renders nothing outside the tutorial
 * (screens rendered on their own in browser tests).
 */
export function TutorialButton() {
  const tutorial = useOptionalTutorial();
  if (!tutorial?.account) return null;
  const { setPickerOpen, pickerOpen, active, lang } = tutorial;
  const label = tr(UI.openTutorial, lang);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setPickerOpen(true)}
        data-tour="header-tutorial"
        aria-label={label}
        title={label}
        className={`h-8 gap-1.5 px-2 text-xs ${active ? "bg-amber-500/15 text-amber-700 hover:bg-amber-500/20" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
      >
        <GraduationCap className="h-4 w-4 text-amber-500" aria-hidden />
        <span className="hidden sm:inline">{tr(UI.tutorial, lang)}</span>
      </Button>
      {pickerOpen && <Suspense fallback={null}><TutorialPicker /></Suspense>}
    </>
  );
}

const WELCOME_KEY = "lenog.tutorial.welcomeDismissed";

/**
 * Offered once to someone who has never finished a lesson: a button alone is
 * easy to miss on a first visit. Dismissing it is remembered per person in
 * this browser; finishing any lesson hides it everywhere.
 */
export function TutorialWelcome() {
  const { progress, start, lang, setLang, account } = useTutorial();
  const key = `${WELCOME_KEY}.${account?.id ?? "anon"}`;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return true;
    }
  });
  if (!account || dismissed || progress.length > 0) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(key, "1");
    } catch {
      // ignore
    }
    setDismissed(true);
  };
  return (
    <div
      data-testid="tutorial-welcome"
      role="dialog"
      aria-label={tr(UI.welcomeTitle, lang)}
      className="fixed bottom-20 right-4 z-50 w-[340px] md:bottom-4 max-w-[calc(100vw-2rem)] space-y-3 rounded-xl border border-amber-500/60 bg-card p-4 text-card-foreground shadow-2xl"
    >
      <div className="flex items-start gap-2">
        <GraduationCap className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
        <div className="flex-1">
          <div className="text-sm font-semibold">{tr(UI.welcomeTitle, lang)}</div>
          <p className="mt-1 text-justify text-xs text-muted-foreground">{tr(UI.welcomeBody, lang)}</p>
        </div>
        <button type="button" onClick={dismiss} aria-label={tr(UI.welcomeLater, lang)} className="rounded p-1 text-muted-foreground hover:bg-muted">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="flex items-center gap-2">
        <LangSwitch lang={lang} setLang={setLang} short />
        <div className="flex-1" />
        <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={dismiss}>
          {tr(UI.welcomeLater, lang)}
        </Button>
        <Button
          size="sm"
          className="h-8 text-xs"
          data-testid="tutorial-welcome-start"
          onClick={() => {
            dismiss();
            start("basics");
          }}
        >
          {tr(UI.welcomeStart, lang)}
        </Button>
      </div>
    </div>
  );
}
