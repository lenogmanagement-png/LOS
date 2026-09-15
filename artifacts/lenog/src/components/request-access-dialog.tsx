import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRequestSystemAccess, getListAccountSystemsQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

// Asks the superadmin for access to one system, with an optional reason. Open while `system` is set.
export function RequestAccessDialog({ system, onClose }: { system: { id: number; name: string } | null; onClose: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const requestAccess = useRequestSystemAccess();
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (system) setReason("");
  }, [system]);

  const submit = () => {
    if (!system) return;
    requestAccess.mutate({ data: { systemId: system.id, ...(reason.trim() && { reason: reason.trim() }) } }, {
      onSuccess: ({ message }) => {
        toast({ title: "Request sent", description: message });
        onClose();
        queryClient.invalidateQueries({ queryKey: getListAccountSystemsQueryKey() });
      },
      onError: (err: any) => toast({ title: "Could not send request", description: err.message, variant: "destructive" }),
    });
  };

  return (
    <Dialog open={!!system} onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request access to {system?.name}</DialogTitle>
          <DialogDescription>The superadmin will review your request. Once approved, you can open {system?.name} from your home page.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 py-2">
          <Label htmlFor="access-reason">Reason (optional)</Label>
          <Textarea id="access-reason" rows={3} maxLength={500} value={reason} onChange={event => setReason(event.target.value)}
            placeholder="e.g. I handle payroll for Plant 1" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={requestAccess.isPending} className="bg-[#0D7259] text-white hover:bg-[#0A5C48]">
            {requestAccess.isPending ? "Sending..." : "Send request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
