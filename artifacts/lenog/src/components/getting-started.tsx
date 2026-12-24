import { Link, useRouter } from "wouter";
import { Button } from "@/components/ui/button";
import { useOptionalTutorial } from "@/tutorial/tutorial-provider";

// Home page feature that points new staff to the shared documents and the tutorial.
export function GettingStarted() {
  const { base } = useRouter();
  const tutorial = useOptionalTutorial();
  return (
    <section aria-labelledby="getting-started-heading" className="portal-surface @container overflow-hidden">
      <div className="grid @4xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="self-center p-6 sm:p-7">
          <h2 id="getting-started-heading" className="text-balance text-2xl font-extrabold leading-tight tracking-tight text-foreground">
            What you need to know in your first weeks
          </h2>
          <p className="mt-3 max-w-prose text-[15px] leading-relaxed text-gray-600">
            Documents for all staff are kept in General info. New to the portal? The tutorial shows you around on practice data, so nothing you do there is saved.
          </p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Button asChild className="h-11 rounded-xl bg-[#0D7259] px-5 text-white hover:bg-[#0A5C48]">
              <Link href="/general-info">Open General info</Link>
            </Button>
            {tutorial?.account && (
              <Button type="button" variant="outline" className="h-11 rounded-xl border-[#0D7259] px-5 text-[#0D7259] hover:bg-[#0D7259]/5 hover:text-[#0A5C48]"
                onClick={() => tutorial.setPickerOpen(true)}>
                Take the tutorial
              </Button>
            )}
          </div>
        </div>
        {/* Beside the text only when the card is wide enough to show all four people. Decorative. */}
        <div className="relative h-48 @xl:h-80 @4xl:h-auto @4xl:min-h-60">
          <img src={`${base}/portal/welcome-team.webp`} alt="" loading="lazy" width={1400} height={733} className="absolute inset-0 size-full object-cover object-[50%_25%]" />
        </div>
      </div>
    </section>
  );
}
