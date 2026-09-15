import { type ReactNode, useState } from "react";
import { AppWindow } from "lucide-react";
import { useListAccountSystems, getListAccountSystemsQueryKey, type AccountSystem } from "@workspace/api-client-react";
import { AccountLayout } from "@/components/account-layout";
import { RequestAccessDialog } from "@/components/request-access-dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const StatusBadge = ({ className, children }: { className: string; children: ReactNode }) => (
  <span className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ${className}`}>{children}</span>
);

export default function RequestAccess() {
  return (
    <AccountLayout title="Request access" description="Ask the superadmin for access to a system. Once approved, you can open it from your home page.">
      {() => <SystemRequests />}
    </AccountLayout>
  );
}

function SystemRequests() {
  const { data: systems = [], isLoading } = useListAccountSystems({
    query: { queryKey: getListAccountSystemsQueryKey() }
  });
  const [requestFor, setRequestFor] = useState<AccountSystem | null>(null);

  if (isLoading) return <p className="text-sm text-gray-500">Loading...</p>;
  if (!systems.length) return <p className="text-sm text-gray-500">No systems are connected to Lenog yet.</p>;

  return (
    <>
      <Card>
        <CardContent className="p-0">
          <ul className="divide-y">
            {systems.map(system => (
              <li key={system.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="h-10 w-10 shrink-0 rounded-md bg-[#0D7259]/10 text-[#0D7259] flex items-center justify-center">
                    <AppWindow className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-medium text-gray-900">{system.name}</div>
                    {system.description && <p className="text-sm text-gray-500">{system.description}</p>}
                    {!system.hasAccess && system.requestStatus === "rejected" && (
                      <p className="mt-1 text-xs text-red-600">Your last request was rejected. You can ask again.</p>
                    )}
                  </div>
                </div>
                <div className="shrink-0">
                  {system.hasAccess ? (
                    <StatusBadge className="bg-green-100 text-green-800">You have access</StatusBadge>
                  ) : system.requestStatus === "pending" ? (
                    <StatusBadge className="bg-yellow-100 text-yellow-800">Request pending</StatusBadge>
                  ) : (
                    <Button size="sm" onClick={() => setRequestFor(system)} className="bg-[#0D7259] text-white hover:bg-[#0A5C48]">
                      Request access
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <RequestAccessDialog system={requestFor} onClose={() => setRequestFor(null)} />
    </>
  );
}
