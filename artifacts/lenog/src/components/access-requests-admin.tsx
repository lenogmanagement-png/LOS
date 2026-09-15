import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  useResolveAccessRequest,
  getListAccessRequestsQueryKey,
  getListManagedSystemsQueryKey,
  getListMySystemsQueryKey,
  getListAccountSystemsQueryKey,
  type AccessRequest,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";

const statusStyles: Record<string, string> = {
  pending: "bg-yellow-100 text-yellow-800",
  approved: "bg-green-100 text-green-800",
  rejected: "bg-red-100 text-red-800",
};

export function AccessRequestsAdmin({ requests }: { requests: AccessRequest[] }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const resolve = useResolveAccessRequest();

  const onResolve = (request: AccessRequest, status: "approved" | "rejected") => {
    resolve.mutate({ id: request.id, data: { status } }, {
      onSuccess: ({ message }) => {
        toast({ title: status === "approved" ? "Access granted" : "Request rejected", description: message });
        for (const queryKey of [getListAccessRequestsQueryKey(), getListManagedSystemsQueryKey(), getListMySystemsQueryKey(), getListAccountSystemsQueryKey()]) {
          queryClient.invalidateQueries({ queryKey });
        }
      },
      onError: (err: any) => toast({ title: "Could not update request", description: err.message, variant: "destructive" }),
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Access Requests</CardTitle>
        <CardDescription>Approving gives the user access right away. You can remove it later under Systems → Access.</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>User</TableHead>
              <TableHead>System</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {requests.map(request => (
              <TableRow key={request.id}>
                <TableCell className="whitespace-nowrap">{format(new Date(request.createdAt), "MMM d, yyyy HH:mm")}</TableCell>
                <TableCell>
                  <div className="font-medium">{request.fullName}</div>
                  <div className="text-xs text-muted-foreground break-all">{request.email}</div>
                </TableCell>
                <TableCell>{request.systemName}</TableCell>
                <TableCell className="max-w-xs text-sm text-gray-600 break-words">{request.reason || <span className="text-muted-foreground">—</span>}</TableCell>
                <TableCell>
                  <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium capitalize ${statusStyles[request.status]}`}>
                    {request.status}
                  </span>
                  {request.status === "pending" && request.hasAccess && (
                    <div className="mt-1 text-xs text-muted-foreground">Already has access</div>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  {request.status === "pending" && (
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" className="text-red-600 border-red-200 hover:bg-red-50"
                        onClick={() => onResolve(request, "rejected")} disabled={resolve.isPending}>
                        Reject
                      </Button>
                      <Button size="sm" className="bg-[#0D7259] text-white hover:bg-[#0A5C48]"
                        onClick={() => onResolve(request, "approved")} disabled={resolve.isPending}>
                        Approve
                      </Button>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {requests.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">No access requests</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
