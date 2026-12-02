import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Search, LogIn, Users, UserRoundX, AppWindow } from "lucide-react";
import {
  useGetLoginTracker,
  getGetLoginTrackerQueryKey,
  useListSystemVisits,
  getListSystemVisitsQueryKey,
  listSystemVisits,
  type SystemVisit,
} from "@workspace/api-client-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoginDashboard } from "@/components/login-dashboard";
import { roleLabel } from "@/lib/roles";

const dateLabel = (value: string | null) =>
  value ? format(new Date(value), "d MMM yyyy, HH:mm") : "—";

export function LoginTracker() {
  const [tab, setTab] = useState("users");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [systemId, setSystemId] = useState("all");
  const [accountId, setAccountId] = useState("all");
  const { data, isLoading, isError, refetch } = useGetLoginTracker({
    query: { queryKey: getGetLoginTrackerQueryKey(), refetchInterval: 120_000 },
  });
  const people = data?.users ?? [];
  const systems = useMemo(() => {
    const names = new Map<string, string>();
    for (const user of people)
      for (const system of user.systems)
        names.set(system.systemId, system.systemName);
    return [...names].sort((a, b) => a[1].localeCompare(b[1]));
  }, [data]);
  const filtered = people.filter(
    (user) =>
      (!search.trim() ||
        `${user.fullName} ${user.email}`
          .toLowerCase()
          .includes(search.trim().toLowerCase())) &&
      (status === "all" || user.status === status) &&
      (systemId === "all" ||
        user.systems.some((system) => system.systemId === systemId)),
  );
  const loggedIn = people.filter((user) => user.status === "logged_in").length;
  const never = people.filter((user) => user.status === "never").length;
  const visits = people.reduce(
    (total, user) =>
      total + user.systems.reduce((sum, system) => sum + system.visitCount, 0),
    0,
  );
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Registered users", value: people.length, icon: Users },
          { label: "Have logged in", value: loggedIn, icon: LogIn },
          { label: "Never logged in", value: never, icon: UserRoundX },
          { label: "System sign-ins recorded", value: visits, icon: AppWindow },
        ].map(({ label, value, icon: Icon }) => (
          <Card key={label}>
            <CardContent className="flex items-center justify-between pt-6">
              <div>
                <p className="text-sm text-gray-500">{label}</p>
                <p className="mt-2 text-3xl font-semibold text-gray-900">
                  {isLoading || isError ? "—" : value}
                </p>
              </div>
              <Icon className="h-8 w-8 text-[#0D7259]/60" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList
          aria-label="Login tracker views"
          className="flex h-auto w-fit max-w-full flex-wrap"
        >
          <TabsTrigger value="users">User logins</TabsTrigger>
          <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
          <TabsTrigger value="history">System history</TabsTrigger>
        </TabsList>
        <TabsContent value="dashboard">
          <LoginDashboard
            users={people}
            dailyLogins={data?.dailyLogins ?? []}
            isLoading={isLoading}
            isError={isError}
            onRetry={() => refetch()}
          />
        </TabsContent>
        <TabsContent value="users">
          <Card>
            <CardHeader>
              <CardTitle>User logins</CardTitle>
              <CardDescription>
                See who has signed in and which connected systems they use. Only
                superadmins can view this tracker.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-3">
                <div className="relative min-w-56 flex-1">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                  <Input
                    aria-label="Search users"
                    placeholder="Search name or email"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    className="pl-9"
                  />
                </div>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger className="w-48" aria-label="Login status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All login statuses</SelectItem>
                    <SelectItem value="logged_in">Have logged in</SelectItem>
                    <SelectItem value="never">Never logged in</SelectItem>
                    <SelectItem value="unknown">History unavailable</SelectItem>
                  </SelectContent>
                </Select>
                <Select
                  value={systemId}
                  onValueChange={(value) => {
                    setSystemId(value);
                    setAccountId("all");
                  }}
                >
                  <SelectTrigger className="w-52" aria-label="Filter by system">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All systems</SelectItem>
                    {systems.map(([id, name]) => (
                      <SelectItem key={id} value={id}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs text-gray-500">
                Last login includes the provider's existing sign-in history.
                Login counts and system history cover activity recorded since
                this tracker was enabled. Times are shown in your local
                timezone.
              </p>
              {isLoading ? (
                <p className="py-8 text-center text-sm text-gray-500">
                  Loading login activity...
                </p>
              ) : isError ? (
                <div role="alert" className="py-8 text-center">
                  <p className="mb-3 text-sm text-red-600">
                    Could not load login activity.
                  </p>
                  <Button variant="outline" onClick={() => refetch()}>
                    Try again
                  </Button>
                </div>
              ) : (
                <>
                  <p className="text-sm text-gray-500">
                    {filtered.length} of {people.length} users
                    {people.some((user) => user.status === "unknown") &&
                      " · Some accounts have no provider history available"}
                  </p>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>User</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Last login</TableHead>
                        <TableHead>Recorded logins</TableHead>
                        <TableHead>Systems used</TableHead>
                        <TableHead>History</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filtered.map((user) => (
                        <TableRow key={user.id}>
                          <TableCell>
                            <p className="font-medium">{user.fullName}</p>
                            <p className="text-xs text-gray-500">
                              {user.email}
                            </p>
                            <p className="text-xs text-gray-400">
                              {roleLabel(user.role)} · Registered{" "}
                              {format(new Date(user.createdAt), "d MMM yyyy")}
                            </p>
                          </TableCell>
                          <TableCell>
                            <span
                              className={`inline-flex whitespace-nowrap rounded-full px-2 py-1 text-xs font-medium ${user.status === "logged_in" ? "bg-emerald-50 text-emerald-700" : user.status === "never" ? "bg-amber-50 text-amber-700" : "bg-gray-100 text-gray-600"}`}
                            >
                              {user.status === "logged_in"
                                ? "Has logged in"
                                : user.status === "never"
                                  ? "Never logged in"
                                  : "History unavailable"}
                            </span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {dateLabel(user.lastLoginAt)}
                            {user.lastSeenAt && (
                              <p className="text-xs text-gray-400">
                                Last active {dateLabel(user.lastSeenAt)}
                              </p>
                            )}
                          </TableCell>
                          <TableCell>{user.loginCount}</TableCell>
                          <TableCell>
                            {user.systems.length ? (
                              <div className="space-y-1">
                                {user.systems.map((system) => (
                                  <div
                                    key={`${system.systemId}-${system.systemName}`}
                                    className="text-xs"
                                  >
                                    <span className="font-medium">
                                      {system.systemName}
                                    </span>{" "}
                                    · {system.visitCount} sign-ins
                                    <p className="text-gray-400">
                                      {dateLabel(system.lastVisitAt)}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-gray-400">
                                No system sign-ins recorded
                              </span>
                            )}
                          </TableCell>
                          <TableCell>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setAccountId(user.id);
                                setTab("history");
                              }}
                            >
                              View systems
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                      {filtered.length === 0 && (
                        <TableRow>
                          <TableCell
                            colSpan={6}
                            className="py-8 text-center text-gray-500"
                          >
                            No users match these filters.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="history">
          <SystemHistory
            key={`${accountId}:${systemId}`}
            accountId={accountId}
            systemId={systemId}
            personName={people.find((user) => user.id === accountId)?.fullName}
            onClear={() => setAccountId("all")}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function SystemHistory({
  accountId,
  systemId,
  personName,
  onClear,
}: {
  accountId: string;
  systemId: string;
  personName?: string;
  onClear: () => void;
}) {
  const params = {
    limit: 50,
    ...(accountId !== "all" && { accountId }),
    ...(systemId !== "all" && { systemId }),
  };
  const { data, isLoading, isError, refetch } = useListSystemVisits(params, {
    query: {
      queryKey: getListSystemVisitsQueryKey(params),
      refetchInterval: 30_000,
    },
  });
  const [older, setOlder] = useState<SystemVisit[]>([]);
  const [cursor, setCursor] = useState<number | null | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const entries = [
    ...new Map(
      [...(data?.entries ?? []), ...older].map((entry) => [entry.id, entry]),
    ).values(),
  ].sort((a, b) => b.id - a.id);
  const nextCursor = cursor === undefined ? data?.nextCursor : cursor;
  async function loadMore() {
    if (!nextCursor) return;
    setLoadingMore(true);
    setLoadError(false);
    try {
      const page = await listSystemVisits({ ...params, before: nextCursor });
      setOlder((current) => [...current, ...page.entries]);
      setCursor(page.nextCursor ?? null);
    } catch {
      setLoadError(true);
    } finally {
      setLoadingMore(false);
    }
  }
  return (
    <Card id="system-sign-in-history">
      <CardHeader className="sm:flex-row sm:justify-between">
        <div className="space-y-1.5">
          <CardTitle>System sign-in history</CardTitle>
          <CardDescription>
            {personName
              ? `Activity for ${personName}.`
              : "Recent activity across connected systems."}{" "}
            A sign-in is recorded when the system successfully exchanges its SSO
            code. Activity inside the system is not tracked.
          </CardDescription>
        </div>
        {accountId !== "all" && (
          <Button variant="outline" size="sm" onClick={onClear}>
            Show all users
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="py-8 text-center text-gray-500">
            Loading system history...
          </p>
        ) : isError ? (
          <div role="alert">
            <p className="mb-3 text-red-600">Could not load system history.</p>
            <Button variant="outline" onClick={() => refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>System</TableHead>
                  <TableHead>Signed in at</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell>
                      <p className="font-medium">{entry.fullName}</p>
                      <p className="text-xs text-gray-500">{entry.email}</p>
                    </TableCell>
                    <TableCell>{entry.systemName}</TableCell>
                    <TableCell>{dateLabel(entry.signedInAt)}</TableCell>
                  </TableRow>
                ))}
                {entries.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={3}
                      className="py-8 text-center text-gray-500"
                    >
                      No system sign-ins recorded for these filters.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            {loadError && (
              <p role="alert" className="mt-3 text-sm text-red-600">
                Could not load older history. Please try again.
              </p>
            )}
            {nextCursor && (
              <div className="mt-4 flex justify-center">
                <Button
                  variant="outline"
                  onClick={loadMore}
                  disabled={loadingMore}
                >
                  {loadingMore ? "Loading..." : "Load older history"}
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
