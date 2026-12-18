import { BookOpenCheck, ChevronRight } from "lucide-react";
import { Link } from "wouter";
import { getListDevDiariesQueryKey, useListDevDiaries } from "@workspace/api-client-react";
import { formatDay, kindLabels, systemLabels } from "@/lib/dev-diaries";

export const LATEST_ROWS = 3;

// Home page card: the newest Max Dev Diaries entries, linking to the full diary. Hidden while empty.
export function DevDiariesPanel() {
  const { data, isError } = useListDevDiaries({
    query: { queryKey: getListDevDiariesQueryKey(), staleTime: 5 * 60_000, retry: false },
  });
  // Defensive: an older server during a publish may answer with something else; never break the home page.
  const latest = Array.isArray(data?.entries) ? data.entries.slice(0, LATEST_ROWS) : [];
  if (isError || latest.length === 0) return null;
  return (
    <section aria-labelledby="dev-diaries-heading" className="portal-surface p-4" data-tour="dev-diaries-panel">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h2 id="dev-diaries-heading" className="flex items-center gap-2 text-sm font-semibold text-gray-900">
          <BookOpenCheck className="size-4 text-[#0D7259]" aria-hidden /> Max Dev Diaries
        </h2>
        <Link href="/dev-diaries" className="inline-flex items-center gap-0.5 rounded text-xs font-medium text-[#0D7259] hover:underline focus-visible:outline-2 focus-visible:outline-primary">
          View all<ChevronRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      <p className="mt-0.5 text-xs text-gray-500">Latest improvements to our systems</p>
      <ul className="mt-2 divide-y divide-gray-100">
        {latest.map(entry => (
          <li key={entry.id} className="py-2 first:pt-1 last:pb-0">
            <Link href="/dev-diaries" className="group block rounded focus-visible:outline-2 focus-visible:outline-primary">
              <p className="text-sm font-medium break-words text-gray-900 group-hover:text-primary">{entry.title}</p>
              <p className="mt-0.5 text-xs text-gray-500">
                {systemLabels[entry.system]} · {kindLabels[entry.kind]} · {formatDay(entry.deliveredOn)}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
