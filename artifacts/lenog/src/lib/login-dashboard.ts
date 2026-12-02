import type { DailyLoginTotal, TrackedUser } from "@workspace/api-client-react";

export type LoginTrendPoint = {
  date: string;
  registered: number;
  loggedIn: number;
  never: number;
};

// Calendar day in Kuala Lumpur (UTC+8), matching the server's daily totals in routes/login-tracking.ts.
const businessDayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit",
});
const businessDay = (date: string | Date) => businessDayFormat.format(new Date(date));
// Steps between day labels ("YYYY-MM-DD"), which carry no time zone of their own.
const labelDay = (date: Date) => date.toISOString().slice(0, 10);

// Reconstruct adoption from currently retained accounts and earliest login evidence.
export function buildLoginTrend(
  users: TrackedUser[],
  now = new Date(),
): LoginTrendPoint[] {
  const today = businessDay(now);
  const changes = new Map<
    string,
    { registered: number; loggedIn: number; unknown: number }
  >();
  function increment(
    date: string,
    metric: "registered" | "loggedIn" | "unknown",
  ) {
    const day = businessDay(date);
    if (day > today) return;
    const point = changes.get(day) ?? {
      registered: 0,
      loggedIn: 0,
      unknown: 0,
    };
    point[metric]++;
    changes.set(day, point);
  }
  for (const user of users) {
    increment(user.createdAt, "registered");
    if (user.status === "unknown") increment(user.createdAt, "unknown");
    const firstLogin =
      user.firstKnownLoginAt ?? user.firstRecordedLoginAt ?? user.lastLoginAt;
    if (user.status === "logged_in" && firstLogin) {
      // Imported provider history may precede registration in this portal.
      increment(
        new Date(firstLogin) < new Date(user.createdAt)
          ? user.createdAt
          : firstLogin,
        "loggedIn",
      );
    }
  }
  if (!changes.size) return [];
  const days = [...changes.keys()].sort();
  const baseline = new Date(`${days[0]}T00:00:00Z`);
  baseline.setUTCDate(baseline.getUTCDate() - 1);
  const result: LoginTrendPoint[] = [
    {
      date: labelDay(baseline),
      registered: 0,
      loggedIn: 0,
      never: 0,
    },
  ];
  let registered = 0,
    loggedIn = 0,
    unknown = 0;
  for (const day of days) {
    const change = changes.get(day)!;
    registered += change.registered;
    loggedIn += change.loggedIn;
    unknown += change.unknown;
    result.push({
      date: day,
      registered,
      loggedIn,
      never: registered - loggedIn - unknown,
    });
  }
  if (days.at(-1) !== today) result.push({ ...result.at(-1)!, date: today });
  return result;
}

// Fill missing days so the daily chart drops to zero instead of bridging gaps.
export function buildDailyLoginTrend(
  totals: DailyLoginTotal[],
  now = new Date(),
): DailyLoginTotal[] {
  const today = businessDay(now);
  const byDay = new Map(
    totals
      .filter((point) => point.date <= today)
      .map((point) => [point.date, point]),
  );
  const start = [...byDay.keys()].sort()[0] ?? today;
  const cursor = new Date(`${start}T00:00:00Z`);
  const result: DailyLoginTotal[] = [];
  while (labelDay(cursor) <= today) {
    const date = labelDay(cursor);
    result.push(
      byDay.get(date) ?? { date, count: 0, portalOnly: 0, systems: [] },
    );
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}
