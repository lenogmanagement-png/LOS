import { Link } from "wouter";
import { AppWindow } from "lucide-react";
import { useListMySystems, getListMySystemsQueryKey, type Profile } from "@workspace/api-client-react";
import { AccountLayout } from "@/components/account-layout";
import { assignedRoles, roleLabel } from "@/lib/roles";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function AccountProfile() {
  return (
    <AccountLayout title="Account profile" description="Your Lenog account. Ask your superadmin if your name or work email needs changing.">
      {profile => <ProfileDetails profile={profile} />}
    </AccountLayout>
  );
}

function ProfileDetails({ profile }: { profile: Profile }) {
  const { data: systems = [], isLoading } = useListMySystems({
    query: { queryKey: getListMySystemsQueryKey() }
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_1fr] sm:gap-y-3">
            <dt className="text-gray-500">Full name</dt>
            <dd className="mb-2 text-gray-900 sm:mb-0">{profile.fullName}</dd>
            <dt className="text-gray-500">Work email</dt>
            <dd className="mb-2 break-all text-gray-900 sm:mb-0">{profile.email}</dd>
            <dt className="text-gray-500">Roles</dt>
            <dd className="text-gray-900">{assignedRoles(profile).map(roleLabel).join(", ")}</dd>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Systems you can open</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-gray-500">Loading...</p>
          ) : systems.length === 0 ? (
            <p className="text-sm text-gray-500">
              None yet. <Link href="/account/request-access" className="text-[#0D7259] underline">Request access</Link> to a system.
            </p>
          ) : (
            <ul className="divide-y">
              {systems.map(system => (
                <li key={system.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="h-9 w-9 shrink-0 rounded-md bg-[#0D7259]/10 text-[#0D7259] flex items-center justify-center">
                    <AppWindow className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-medium text-gray-900">{system.name}</div>
                    {system.description && <p className="text-sm text-gray-500">{system.description}</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
