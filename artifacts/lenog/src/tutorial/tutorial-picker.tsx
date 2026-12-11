import { CheckCircle2, Clock, GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UI, tr } from "./i18n";
import { LESSONS } from "./lessons";
import { LangSwitch } from "./tutorial-launcher";
import { useTutorial } from "./tutorial-provider";
import { LESSON_GROUPS } from "./types";

/** Every lesson, grouped, with time needed and the date the learner finished it. */
export function TutorialPicker() {
  const { pickerOpen, setPickerOpen, progress, start, lang, setLang, run } = useTutorial();
  const done = new Map(progress.map(p => [p.lessonId, p.completedAt]));
  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === "ms" ? "ms-MY" : "en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto" data-testid="tutorial-picker">
        <DialogHeader>
          <div className="flex items-start gap-3 pr-6">
            <div className="flex-1">
              <DialogTitle className="flex items-center gap-2">
                <GraduationCap className="h-5 w-5 text-amber-500" />
                {tr(UI.pickerTitle, lang)}
              </DialogTitle>
              <DialogDescription className="mt-1.5 text-justify">{tr(UI.pickerIntro, lang)}</DialogDescription>
            </div>
            <LangSwitch lang={lang} setLang={setLang} />
          </div>
        </DialogHeader>
        <div className="mt-2 space-y-5">
          {LESSON_GROUPS.map(group => {
            const inGroup = LESSONS.filter(l => l.group === group);
            if (inGroup.length === 0) return null;
            return (
              <section key={group}>
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{tr(UI.group[group], lang)}</h3>
                <div className="space-y-2">
                  {inGroup.map(l => {
                    const completedAt = done.get(l.id);
                    const running = run?.lesson.id === l.id;
                    return (
                      <div key={l.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5" data-testid={`lesson-${l.id}`}>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 text-sm font-medium">
                            {tr(l.title, lang)}
                            {completedAt && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600">
                                <CheckCircle2 className="h-3 w-3" />
                                {tr(UI.completed, lang)} {fmt(completedAt)}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">{tr(l.summary, lang)}</div>
                        </div>
                        <span className="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          {l.minutes} {tr(UI.minutes, lang)}
                        </span>
                        <Button
                          size="sm"
                          className="h-8 shrink-0"
                          variant={completedAt ? "outline" : "default"}
                          onClick={() => start(l.id)}
                          data-testid={`start-${l.id}`}
                        >
                          {completedAt || running ? tr(UI.restart, lang) : tr(UI.start, lang)}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
