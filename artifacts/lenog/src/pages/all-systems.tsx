import { AccountLayout } from "@/components/account-layout";
import { SystemsDirectory } from "@/components/systems-directory";
import { usePortalLaunch } from "@/hooks/use-portal-launch";

export default function AllSystems() {
  const launcher = usePortalLaunch();
  return (
    <AccountLayout>
      {() => <SystemsDirectory launcher={launcher} allOnly />}
    </AccountLayout>
  );
}
