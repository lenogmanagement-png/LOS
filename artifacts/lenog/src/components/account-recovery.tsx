import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import {
  adminResetPassword, reactivateUser, useListDeletedUsers, getListDeletedUsersQueryKey,
  getListUsersQueryKey, getListAuditLogQueryKey, getListPresenceQueryKey, getListManagedSystemsQueryKey,
  type Profile, type AccountRecoveryResult,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { roleLabel } from "@/lib/roles";
import { useToast } from "@/hooks/use-toast";

export type RecoveryTarget = { user: Profile; mode: "reset" | "reactivate" };
export function TemporaryPasswordDetails({ result }: { result: AccountRecoveryResult }) {
  return <div className="space-y-3">
    <p className="text-sm">{result.message}</p>
    <Label htmlFor="temporary-password">Temporary password — shown once</Label>
    <Input id="temporary-password" value={result.temporaryPassword} readOnly autoComplete="off" spellCheck={false} className="font-mono" />
    <p className="text-sm text-muted-foreground">Expires {new Date(result.expiresAt).toLocaleString()}. Verify the employee using a known contact, then share through an approved one-time secret or a private live call. Never paste it into email, chat, or support tickets. It can be used once to choose a new password; portal and system access stay blocked until then.</p>
  </div>;
}
export function TemporaryPasswordDialog({ result, onClose }: { result: AccountRecoveryResult; onClose: () => void }) {
  return <Dialog open onOpenChange={open => !open && onClose()}><DialogContent>
    <DialogHeader><DialogTitle>Password reset prepared</DialogTitle><DialogDescription>Save this temporary password securely before closing. It cannot be retrieved afterward.</DialogDescription></DialogHeader>
    <TemporaryPasswordDetails result={result} />
    <DialogFooter><Button onClick={onClose}>Done</Button></DialogFooter>
  </DialogContent></Dialog>;
}
export function AdminRecoveryDialog({ target, onClose }: { target: RecoveryTarget; onClose: () => void }) {
  const client = useQueryClient();
  const { toast } = useToast();
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AccountRecoveryResult | null>(null);
  const submit = async () => {
    if (!verified || busy || result) return;
    setBusy(true);
    try {
      // Call directly so temporary credentials never enter the query/mutation cache.
      const response = await (target.mode === "reactivate" ? reactivateUser : adminResetPassword)(target.user.id, { cache: "no-store" });
      setResult(response);
      for (const queryKey of [getListUsersQueryKey(), getListDeletedUsersQueryKey(), getListAuditLogQueryKey(), getListPresenceQueryKey(), getListManagedSystemsQueryKey()]) void client.invalidateQueries({ queryKey });
      toast({ title: target.mode === "reactivate" ? "Original account reactivated" : "Password reset prepared" });
    } catch (error: any) { toast({ title: "Account recovery failed", description: error.message, variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent>
    <DialogHeader><DialogTitle>{result ? "Temporary password — shown once" : target.mode === "reactivate" ? "Reactivate original account?" : "Reset this user’s password?"}</DialogTitle>
      <DialogDescription>{target.user.fullName} · {target.user.email}</DialogDescription></DialogHeader>
    {result ? <TemporaryPasswordDetails result={result} /> : <>
      <p className="text-sm">{target.mode === "reactivate" ? `The original ${roleLabel(target.user.role)} account, permissions and history will be preserved. ` : "The account and its permissions will be preserved. "}Existing sessions will be invalidated. The employee must choose a new password using a single-use temporary password before accessing the portal or connected systems.</p>
      <div className="flex items-start gap-2"><Checkbox id="verify-recovery-identity" checked={verified} onCheckedChange={checked => setVerified(checked === true)} /><Label htmlFor="verify-recovery-identity">I have verified the employee’s identity and will share the temporary password securely.</Label></div>
    </>}
    <DialogFooter>{result ? <Button onClick={onClose}>Done</Button> : <>
      <Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
      <Button disabled={!verified || busy} onClick={submit}>{busy ? "Processing..." : target.mode === "reactivate" ? "Reactivate account" : "Generate temporary password"}</Button>
    </>}</DialogFooter>
  </DialogContent></Dialog>;
}
export function DeletedAccounts({ onReactivate }: { onReactivate: (user: Profile) => void }) {
  const { data: users = [], isPending, isError, refetch } = useListDeletedUsers({ query: { queryKey: getListDeletedUsersQueryKey(), retry: false }, request: { cache: "no-store" } });
  if (isError) return <div role="alert" className="mt-6 text-sm">Deleted accounts could not be loaded. <Button variant="outline" size="sm" onClick={() => void refetch()}>Try again</Button></div>;
  return <div className="mt-6 border-t pt-4"><h3 className="font-medium">Deleted accounts</h3><p className="mt-1 text-sm text-muted-foreground">Reactivate an original account instead of creating a duplicate.</p>
    {isPending ? <p className="mt-3 text-sm">Loading...</p> : users.length ? <ul className="mt-3 divide-y">{users.map(user => <li key={user.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0 text-sm"><p className="font-medium">{user.fullName}</p><p className="break-all text-muted-foreground">{user.email} · {roleLabel(user.role)}</p></div>
      <Button size="sm" variant="outline" onClick={() => onReactivate(user)} aria-label={`Reactivate ${user.fullName}`}><RotateCcw className="h-4 w-4" />Reactivate</Button>
    </li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">No deleted accounts.</p>}
  </div>;
}
