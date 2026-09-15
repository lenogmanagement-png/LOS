import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { formatDistanceToNowStrict } from "date-fns";
import { AppWindow } from "lucide-react";
import { useListPresence, getListPresenceQueryKey, type PresenceEntry } from "@workspace/api-client-react";
import { initials } from "@/lib/initials";
import { ease } from "@/lib/motion";

const ago = (value: string) => formatDistanceToNowStrict(new Date(value), { addSuffix: true });
// Short enough to stay visible next to a long system name.
const shortAgo = (value: string) => {
  const minutes = Math.floor((Date.now() - new Date(value).getTime()) / 60_000);
  return minutes < 1 ? "just now" : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} hr ago`;
};

// Right-hand panel on the home page: who has Lenog PORTAL open now, and which system people last opened from it.
export function OnlinePanel({ currentUserId }: { currentUserId?: string }) {
  const { data: people = [], isLoading } = useListPresence({
    query: { queryKey: getListPresenceQueryKey(), refetchInterval: 20_000 },
  });

  // Keeps "5 minutes ago" labels current between refreshes.
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick(tick => tick + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const online = people.filter(person => person.online);
  const recent = people.filter(person => !person.online);

  return (
    <section
      aria-labelledby="online-heading"
      className="rounded-2xl border border-gray-200/70 bg-white p-5 shadow-[0_1px_2px_rgb(16_24_40/0.04),0_8px_24px_-12px_rgb(16_24_40/0.12)]"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="online-heading" className="flex items-center gap-2 text-sm font-semibold text-gray-900">
          <span className="relative flex h-2.5 w-2.5" aria-hidden>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
          </span>
          Who's online
        </h2>
        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
          {online.length} online
        </span>
      </div>

      {isLoading ? (
        <div className="mt-4 space-y-3">
          {[0, 1, 2].map(index => (
            <div key={index} className="flex items-center gap-3">
              <div className="h-9 w-9 animate-pulse rounded-full bg-gray-100" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 w-2/3 animate-pulse rounded bg-gray-100" />
                <div className="h-2.5 w-1/2 animate-pulse rounded bg-gray-100" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          <PeopleGroup title="Online now" people={online} currentUserId={currentUserId} empty="Nobody is online right now." />
          {recent.length > 0 && <PeopleGroup title="Recently in a system" people={recent} currentUserId={currentUserId} />}
        </>
      )}

      <p className="mt-5 border-t border-gray-100 pt-3 text-xs leading-relaxed text-gray-400">
        Online means active in Lenog PORTAL in the last 2 minutes. Systems show when they were opened from here.
      </p>
    </section>
  );
}

function PeopleGroup({ title, people, currentUserId, empty }: {
  title: string;
  people: PresenceEntry[];
  currentUserId?: string;
  empty?: string;
}) {
  return (
    <div className="mt-5">
      <h3 className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">{title}</h3>
      {people.length === 0 && empty ? (
        <p className="px-2 py-2 text-sm text-gray-500">{empty}</p>
      ) : (
        <ul className="space-y-0.5">
          <AnimatePresence initial={false}>
            {people.map(person => (
              <PersonRow key={person.accountId} person={person} isYou={person.accountId === currentUserId} />
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}

function PersonRow({ person, isYou }: { person: PresenceEntry; isYou: boolean }) {
  return (
    <motion.li
      layout
      initial={{ opacity: 0, x: 8 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 8 }}
      transition={{ duration: 0.3, ease }}
      className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-gray-50"
    >
      <div className="relative shrink-0">
        <div className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold ${person.online
          ? "bg-[#0D7259]/10 text-[#0D7259]"
          : "bg-gray-100 text-gray-500"}`}
        >
          {initials(person.fullName)}
        </div>
        <span
          className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white ${person.online ? "bg-emerald-500" : "bg-gray-300"}`}
          aria-hidden
        />
        <span className="sr-only">{person.online ? "Online" : "Offline"}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium text-gray-900">{person.fullName}</span>
          {isYou && <span className="shrink-0 rounded bg-gray-100 px-1 text-[10px] font-medium text-gray-500">You</span>}
        </div>
        {person.systemName && person.systemOpenedAt ? (
          <div className="flex items-center gap-1 text-xs text-gray-500" title={`Opened ${person.systemName} ${ago(person.systemOpenedAt)}`}>
            <AppWindow className="h-3 w-3 shrink-0 text-[#0D7259]" />
            <span className="truncate">
              Opened <span className="font-medium text-gray-700">{person.systemName}</span>
            </span>
            <span className="shrink-0 text-gray-400">· {shortAgo(person.systemOpenedAt)}</span>
          </div>
        ) : (
          <div className="text-xs text-gray-500">On Lenog PORTAL</div>
        )}
      </div>
    </motion.li>
  );
}
