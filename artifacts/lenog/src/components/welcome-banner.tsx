import type { ReactNode } from "react";
import { useRouter } from "wouter";

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

// Full width banner at the top of the home page. `children` are the homepage shortcuts.
export function WelcomeBanner({ firstName, children }: { firstName?: string; children: ReactNode }) {
  const { base } = useRouter();
  return (
    <section aria-label="Welcome" className="portal-banner relative overflow-hidden px-4 pb-22 pt-7 sm:px-6 lg:px-7">
      <svg viewBox="0 0 900 400" preserveAspectRatio="xMaxYMid slice" aria-hidden className="absolute inset-0 size-full">
        <g fill="none" stroke="#6DE1BA" strokeOpacity=".22" strokeWidth="1.5">
          <path d="M470 420 L590 250 Q604 230 628 230 L760 230 Q790 230 774 254 L724 330 Q712 348 690 348 L560 348" />
          <path d="M640 170 L720 50 Q732 32 754 32 L920 32 M640 170 Q626 192 652 192 L920 192" />
        </g>
      </svg>
      <div className="relative flex items-center justify-between gap-6">
        <div className="min-w-0">
          <div>
            <p className="mb-1.5 text-[15px] font-semibold text-[#DDEEE9]">{greeting()}, {firstName}</p>
            <h1 className="portal-banner-title pb-1 text-[34px] font-extrabold leading-[1.12] tracking-tight sm:text-[44px]">
              Welcome<br />to your Lenog Portal
            </h1>
          </div>
          <div role="group" aria-label="Homepage shortcuts" className="mt-4 flex flex-wrap gap-2">{children}</div>
        </div>
        {/* The Lenog mark filled with photos of a rig, a refinery and a tank farm. Decorative. */}
        <img src={`${base}/portal/welcome-art.webp`} alt="" width={720} height={631}
          className="mr-4 hidden h-auto w-[236px] shrink-0 lg:block xl:mr-13" />
      </div>
    </section>
  );
}
