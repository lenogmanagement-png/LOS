import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
import type { DailyLoginTotal, TrackedUser } from "@workspace/api-client-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { buildDailyLoginTrend, buildLoginTrend } from "@/lib/login-dashboard";

const adoptionConfig = {
  registered: { label: "Registered users", color: "#2563eb" },
  loggedIn: { label: "Have logged in", color: "#0D7259" },
  never: { label: "Haven't logged in", color: "#d97706" },
} satisfies ChartConfig;
const systemColors = [
  "#0D7259",
  "#2563eb",
  "#9333ea",
  "#db2777",
  "#0891b2",
  "#ea580c",
];
const dayLabel = (value: number) =>
  new Date(value).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

function LoginChart({
  data,
  config,
  label,
}: {
  data: { date: string }[];
  config: ChartConfig;
  label: string;
}) {
  const chartData = useMemo(
    () =>
      data.map((point) => ({
        ...point,
        date: new Date(`${point.date}T00:00:00Z`).getTime(),
      })),
    [data],
  );
  return (
    <ChartContainer
      config={config}
      className="h-[360px] w-full min-w-0 aspect-auto"
      role="img"
      aria-label={label}
    >
      <LineChart
        accessibilityLayer
        data={chartData}
        margin={{ top: 12, right: 16, bottom: 8, left: 0 }}
      >
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="date"
          type="number"
          scale="time"
          domain={["dataMin", "dataMax"]}
          tickFormatter={dayLabel}
          tickLine={false}
          axisLine={false}
          minTickGap={40}
        />
        <YAxis
          allowDecimals={false}
          domain={[0, "auto"]}
          tickLine={false}
          axisLine={false}
          width={45}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) =>
                dayLabel(payload[0]?.payload.date)
              }
              formatter={(value, name) => (
                <div className="flex w-full justify-between gap-4">
                  <span>{config[String(name)]?.label ?? name}</span>
                  <span className="font-mono font-medium">
                    {Number(value).toLocaleString()}
                  </span>
                </div>
              )}
            />
          }
        />
        <ChartLegend content={<ChartLegendContent className="flex-wrap" />} />
        {Object.keys(config).map((key) => (
          <Line
            key={key}
            dataKey={key}
            type="monotone"
            stroke={`var(--color-${key})`}
            strokeWidth={2.5}
            dot={false}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ChartContainer>
  );
}

function DailyLoginChart({ totals }: { totals: DailyLoginTotal[] }) {
  const { config, data } = useMemo(() => {
    const names = new Map<string, string>();
    for (const day of totals)
      for (const system of day.systems)
        names.set(system.systemId, system.systemName);
    const systems = [...names]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, name], index) => ({ id, name, key: `system_${index}` }));
    const config: ChartConfig = Object.fromEntries(
      systems.map((system, index) => [
        system.key,
        {
          label: system.name,
          color: systemColors[index % systemColors.length],
        },
      ]),
    );
    config.portalOnly = { label: "Portal only", color: "#64748b" };
    const data = totals.map((day) => ({
      date: day.date,
      total: day.count,
      portalOnly: day.portalOnly,
      ...Object.fromEntries(
        systems.map((system) => [
          system.key,
          day.systems.find((item) => item.systemId === system.id)?.count ?? 0,
        ]),
      ),
    }));
    return { config, data };
  }, [totals]);
  return (
    <ChartContainer
      config={config}
      className="h-[400px] w-full min-w-0 aspect-auto"
      role="img"
      aria-label="Daily logged-in users by connected system and portal only (Malaysia time), shown as grouped bars."
    >
      <BarChart
        accessibilityLayer
        data={data}
        barGap={2}
        margin={{ top: 12, right: 16, bottom: 8, left: 0 }}
      >
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="date"
          tickFormatter={(value) =>
            dayLabel(new Date(`${value}T00:00:00Z`).getTime())
          }
          tickLine={false}
          axisLine={false}
          minTickGap={40}
        />
        <YAxis
          allowDecimals={false}
          domain={[0, "auto"]}
          tickLine={false}
          axisLine={false}
          width={45}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => (
                <span>
                  {dayLabel(
                    new Date(`${payload[0]?.payload.date}T00:00:00Z`).getTime(),
                  )}{" "}
                  · {payload[0]?.payload.total} unique users
                </span>
              )}
              formatter={(value, name) => (
                <div className="flex w-full justify-between gap-4">
                  <span>{config[String(name)]?.label ?? name}</span>
                  <span className="font-mono font-medium">
                    {Number(value).toLocaleString()}
                  </span>
                </div>
              )}
            />
          }
        />
        <ChartLegend content={<ChartLegendContent className="flex-wrap" />} />
        {Object.keys(config).map((key) => (
          <Bar
            key={key}
            dataKey={key}
            fill={`var(--color-${key})`}
            radius={[3, 3, 0, 0]}
            maxBarSize={32}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ChartContainer>
  );
}

export function LoginDashboard({
  users,
  dailyLogins,
  isLoading,
  isError,
  onRetry,
}: {
  users: TrackedUser[];
  dailyLogins: DailyLoginTotal[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const trend = useMemo(() => buildLoginTrend(users), [users]);
  const dailyTrend = useMemo(
    () => buildDailyLoginTrend(dailyLogins),
    [dailyLogins],
  );
  const latest = trend.at(-1);
  const unknown = users.filter((user) => user.status === "unknown").length;
  if (isLoading || isError || !latest)
    return (
      <Card>
        <CardHeader>
          <CardTitle>Login dashboard</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="py-12 text-center text-sm text-gray-500">
              Loading dashboard...
            </p>
          ) : isError ? (
            <div role="alert" className="py-8 text-center">
              <p className="mb-3 text-sm text-red-600">
                Could not load the dashboard.
              </p>
              <Button variant="outline" onClick={onRetry}>
                Try again
              </Button>
            </div>
          ) : (
            <p className="py-12 text-center text-sm text-gray-500">
              No accounts to display yet.
            </p>
          )}
        </CardContent>
      </Card>
    );
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Registration and login overview</CardTitle>
          <CardDescription>
            Registered users, users who have logged in, and users who haven't
            logged in over time.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            {Object.entries(adoptionConfig).map(([key, item]) => (
              <div key={key} className="rounded-lg border p-4">
                <p className="flex items-center gap-2 text-sm text-gray-500">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.label}
                </p>
                <p
                  className="mt-2 text-3xl font-semibold"
                  aria-label={`${item.label}: ${latest[key as keyof typeof adoptionConfig]}`}
                >
                  {latest[key as keyof typeof adoptionConfig].toLocaleString()}
                </p>
              </div>
            ))}
          </div>
          <LoginChart
            data={trend}
            config={adoptionConfig}
            label={`Registration and login overview: ${latest.registered} registered users, ${latest.loggedIn} have logged in, ${latest.never} haven't logged in.`}
          />
          <div className="space-y-1 text-xs text-gray-500">
            <p>
              Counts cover current, non-deleted accounts. Historical login dates
              use the earliest available evidence and may be approximate for
              imported users.
            </p>
            {unknown > 0 && (
              <p>
                {unknown} {unknown === 1 ? "account has" : "accounts have"}{" "}
                unavailable login history and {unknown === 1 ? "is" : "are"}{" "}
                excluded from “Haven't logged in”.
              </p>
            )}
            <p>
              Dates use Malaysia time (UTC+8). Login evidence from before portal registration is
              counted on the registration date.
            </p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Total logged in per day</CardTitle>
          <CardDescription>
            Compare daily users across connected systems. Portal only shows
            users who logged into the portal without signing into another system
            that day.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <DailyLoginChart totals={dailyTrend} />
          {!dailyLogins.length && (
            <p className="text-sm text-gray-500">
              No login activity recorded yet.
            </p>
          )}
          <p className="text-xs text-gray-500">
            Covers the last 90 days. Each person counts once per system per
            day, Malaysia time (UTC+8). Someone using
            multiple systems appears in each system's bar; the tooltip shows the
            day's unique user total. Portal only excludes anyone with a recorded
            system sign-in that day. Existing portal sessions can also sign into
            systems on later days. Counts cover current, non-deleted accounts.
            Days without activity show zero; older provider history has no daily
            totals.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
