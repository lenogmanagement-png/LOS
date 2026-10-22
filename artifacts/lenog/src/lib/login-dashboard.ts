import type { DailyLoginTotal, TrackedUser } from "@workspace/api-client-react";

export type LoginTrendPoint = {
  date: string;
  registered: number;
  loggedIn: number;
  never: number;
};

const utcDay = (date: string) => new Date(date).toISOString().slice(0, 10);

// Reconstruct adoption from currently retained accounts and earliest login evidence.
export function buildLoginTrend(
  users: TrackedUser[],
  now = new Date(),
): LoginTrendPoint[] {
  const today = utcDay(now.toISOString());
  const changes = new Map<
    string,
    { registered: number; loggedIn: number; unknown: number }
  >();
  function increment(
    date: string,
    metric: "registered" | "loggedIn" | "unknown",
  ) {
    const day = utcDay(date);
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
      date: utcDay(baseline.toISOString()),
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
  const today = utcDay(now.toISOString());
  const byDay = new Map(
    totals
      .filter((point) => point.date <= today)
      .map((point) => [point.date, point.count]),
  );
  const start = [...byDay.keys()].sort()[0] ?? today;
  const cursor = new Date(`${start}T00:00:00Z`);
  // Include a zero baseline for a single day so a line is visible immediately.
  if (start === today) cursor.setUTCDate(cursor.getUTCDate() - 1);
  const result: DailyLoginTotal[] = [];
  while (utcDay(cursor.toISOString()) <= today) {
    const date = utcDay(cursor.toISOString());
    result.push({ date, count: byDay.get(date) ?? 0 });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}
