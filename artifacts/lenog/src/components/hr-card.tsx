import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { hrSections } from "@/lib/hr-sections";

// Home page feature for HR: the first weeks card above it, mirrored, with the picture on the left. Each button opens its section of the HR page.
export function HrCard() {
  return (
    <section aria-labelledby="hr-card-heading" className="portal-surface @container overflow-hidden">
      <div className="grid @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <div className="self-center p-6 sm:p-7">
          <h2 id="hr-card-heading" className="text-balance text-2xl font-extrabold leading-tight tracking-tight text-foreground">
            Handbook, memos and policies from HR
          </h2>
          <p className="mt-3 max-w-prose text-[15px] leading-relaxed text-gray-600">
            HR keeps the latest documents for every employee here. Open one to read it, or download it to your phone or computer.
          </p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            {hrSections.map(({ id, name }, index) => (
              <Button key={id} asChild variant={index === 0 ? "default" : "outline"} className={index === 0
                ? "h-11 rounded-xl bg-[#0D7259] px-5 text-white hover:bg-[#0A5C48]"
                : "h-11 rounded-xl border-[#0D7259] px-5 text-[#0D7259] hover:bg-[#0D7259]/5 hover:text-[#0A5C48]"}>
                <Link href={`/hr#${id}`}>{name}</Link>
              </Button>
            ))}
          </div>
        </div>
        {/* Left of the text when they fit side by side, below it on smaller screens. */}
        <div className="relative h-48 overflow-hidden bg-[#0B2E27] @xl:h-64 @4xl:order-first @4xl:h-auto @4xl:min-h-60" aria-hidden>
          <DocumentArt />
        </div>
      </div>
    </section>
  );
}

// Three documents on a desk, one for each section. Decorative.
function DocumentArt() {
  const line = (x: number, y: number, width: number) => <rect key={`${x}-${y}`} x={x} y={y} width={width} height="5" rx="2.5" fill="#C9D8D3" />;
  return (
    <svg viewBox="0 0 600 260" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
      <defs>
        <linearGradient id="hr-art-back" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0D7259" /><stop offset="1" stopColor="#0B2E27" />
        </linearGradient>
      </defs>
      <rect width="600" height="260" fill="url(#hr-art-back)" />
      <g transform="rotate(-7 175 150)">
        <rect x="105" y="58" width="142" height="190" rx="8" fill="#FFFFFF" />
        <rect x="123" y="78" width="62" height="9" rx="4.5" fill="#0D7259" />
        {[104, 118, 132, 154, 168, 182].map((y, i) => line(123, y, i % 3 === 2 ? 66 : 106))}
        <path d="M124 214c10-14 16 10 26-3s12 6 24-2" fill="none" stroke="#0D7259" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g transform="rotate(6 430 150)">
        <rect x="355" y="54" width="142" height="190" rx="8" fill="#FFFFFF" />
        <rect x="373" y="74" width="80" height="9" rx="4.5" fill="#0D7259" />
        {[102, 134, 166].map(y => (
          <g key={y}>
            <path d={`M375 ${y + 7}l5 5 9-11`} fill="none" stroke="#0D7259" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            {line(400, y, 78)}{line(400, y + 11, 52)}
          </g>
        ))}
      </g>
      <g>
        <rect x="222" y="34" width="156" height="208" rx="10" fill="#6DE1BA" />
        <rect x="222" y="34" width="20" height="208" rx="10" fill="#38B48C" />
        <rect x="262" y="66" width="96" height="56" rx="6" fill="#FFFFFF" />
        <rect x="276" y="81" width="68" height="8" rx="4" fill="#0B2E27" /><rect x="288" y="98" width="44" height="6" rx="3" fill="#0D7259" />
        <circle cx="310" cy="164" r="13" fill="#0B2E27" />
        <path d="M285 206c0-16 11-24 25-24s25 8 25 24z" fill="#0B2E27" />
      </g>
    </svg>
  );
}
