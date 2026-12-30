import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useSetUserRole,
  getListUsersQueryKey,
  getGetProfileQueryKey,
  getListAuditLogQueryKey,
  type Profile,
} from "@workspace/api-client-react";
import {
  assignedRoleLabels,
  assignedRoles,
  type AssignedRole,
} from "@/lib/roles";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

const hints: Record<AssignedRole, string> = {
  user: "Use systems they have access to",
  sysadmin: "Manage home page announcements",
  superadmin: "Full access to the Superadmin Portal",
  announcer: "Manage announcements",
  general_info_admin: "Rename the General info box and manage its files",
  hr_admin: "Upload the Employee Handbook, memos and policies",
};
const badgeColors: Record<AssignedRole, string> = {
  user: "bg-gray-100 text-gray-700",
  sysadmin: "bg-sky-50 text-sky-700",
  superadmin: "bg-[#0D7259]/10 text-[#0D7259]",
  announcer: "bg-violet-50 text-violet-700",
  general_info_admin: "bg-teal-50 text-teal-800",
  hr_admin: "bg-amber-50 text-amber-800",
};
export function UserRoleBadges({ user }: { user: Profile }) {
  return (
    <div
      className="flex flex-wrap gap-1.5"
      aria-label={`Roles for ${user.fullName}`}
    >
      {assignedRoles(user).map((role) => (
        <span
          key={role}
          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${badgeColors[role]}`}
        >
          {assignedRoleLabels[role]}
        </span>
      ))}
    </div>
  );
}
export function UserRolesDropdown({
  user,
  currentUserId,
  lastSuperadmin,
}: {
  user: Profile;
  currentUserId?: string;
  lastSuperadmin: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [draft, setDraft] = useState<AssignedRole[]>(() => assignedRoles(user));
  const mutation = useSetUserRole();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const changed =
    JSON.stringify([...draft].sort()) !==
    JSON.stringify([...assignedRoles(user)].sort());
  const losingAdmin =
    user.role === "superadmin" && !draft.includes("superadmin");
  const save = () => {
    if (!draft.length || !changed || mutation.isPending) return;
    mutation.mutate(
      { id: user.id, data: { roles: draft } },
      {
        onSuccess: (updated) => {
          setConfirming(false);
          queryClient.setQueryData<Profile[]>(
            getListUsersQueryKey(),
            (current) =>
              current?.map((person) =>
                person.id === updated.id ? updated : person,
              ),
          );
          void queryClient.invalidateQueries({
            queryKey: getListUsersQueryKey(),
          });
          void queryClient.invalidateQueries({
            queryKey: getListAuditLogQueryKey(),
          });
          if (user.id === currentUserId)
            void queryClient.invalidateQueries({
              queryKey: getGetProfileQueryKey(),
            });
          toast({ title: `Permissions updated for ${updated.fullName}` });
        },
        onError: (error: Error) =>
          toast({
            title: "Could not change roles",
            description: error.message,
            variant: "destructive",
          }),
      },
    );
  };
  return (
    <>
      <DropdownMenu
        open={open}
        onOpenChange={(next) => {
          if (next) setDraft(assignedRoles(user));
          setOpen(next);
        }}
      >
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant="outline"
            disabled={mutation.isPending}
            aria-label={`Change roles for ${user.fullName}`}
          >
            Change role
            <ChevronDown className="h-3.5 w-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72 rounded-xl p-1.5">
          <p className="px-2 py-2 text-xs text-muted-foreground">
            Select one or more roles.
          </p>
          {(Object.keys(assignedRoleLabels) as AssignedRole[]).map((role) => (
            <DropdownMenuCheckboxItem
              key={role}
              checked={draft.includes(role)}
              disabled={role === "superadmin" && lastSuperadmin}
              onSelect={(event) => event.preventDefault()}
              onCheckedChange={(checked) =>
                setDraft((current) =>
                  checked
                    ? [...current, role]
                    : current.filter((value) => value !== role),
                )
              }
              className="cursor-pointer items-start py-2"
            >
              <div className="space-y-0.5">
                <p className="font-medium">{assignedRoleLabels[role]}</p>
                <p className="text-xs text-muted-foreground">{hints[role]}</p>
              </div>
            </DropdownMenuCheckboxItem>
          ))}
          {lastSuperadmin && (
            <p className="px-2 py-1 text-xs text-muted-foreground">
              At least one Superadmin must remain.
            </p>
          )}
          {!draft.length && (
            <p role="status" className="px-2 py-1 text-xs text-red-600">
              Select at least one role.
            </p>
          )}
          <DropdownMenuSeparator />
          <div className="flex gap-2 p-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              className="flex-1"
              disabled={!draft.length || !changed}
              onClick={() => {
                setOpen(false);
                setConfirming(true);
              }}
            >
              Apply roles
            </Button>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        open={confirming}
        onOpenChange={(next) => {
          if (!mutation.isPending) setConfirming(next);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change roles for {user.fullName}?</DialogTitle>
            <DialogDescription>
              Selected roles:{" "}
              {draft.map((role) => assignedRoleLabels[role]).join(", ")}.
              Permissions from all selected roles apply. Connected-system access
              stays the same.
              {losingAdmin &&
                (user.id === currentUserId
                  ? " You will lose access to the Superadmin Portal immediately."
                  : " This user will lose access to the Superadmin Portal.")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
            <Button
              disabled={mutation.isPending}
              onClick={save}
              className={
                losingAdmin
                  ? "bg-red-600 text-white hover:bg-red-700"
                  : undefined
              }
            >
              {mutation.isPending ? "Saving..." : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
