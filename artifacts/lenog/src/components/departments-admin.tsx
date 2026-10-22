import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListDepartments,
  getListDepartmentsQueryKey,
  useCreateDepartment,
  useUpdateDepartment,
  useDeleteDepartment,
  getListAuditLogQueryKey,
  useSetUserDepartment,
  getListUsersQueryKey,
  getGetProfileQueryKey,
  type Department,
  type Profile,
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

export function DepartmentSelect({
  value,
  onChange,
  departments,
  disabled,
  label = "Department",
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  departments: Department[];
  disabled?: boolean;
  label?: string;
}) {
  return (
    <Select
      value={value === null ? "none" : String(value)}
      onValueChange={(value) =>
        onChange(value === "none" ? null : Number(value))
      }
      disabled={disabled}
    >
      <SelectTrigger aria-label={label} className="min-w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">Not assigned</SelectItem>
        {departments.map((department) => (
          <SelectItem key={department.id} value={String(department.id)}>
            {department.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function UserDepartmentCell({
  user,
  departments,
  disabled,
}: {
  user: Profile;
  departments: Department[];
  disabled?: boolean;
}) {
  const mutation = useSetUserDepartment();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return (
    <DepartmentSelect
      value={user.departmentId ?? null}
      departments={departments}
      disabled={disabled || mutation.isPending}
      label={`Department for ${user.fullName}`}
      onChange={(departmentId) => {
        mutation.mutate(
          { id: user.id, data: { departmentId } },
          {
            onSuccess: (updated) => {
              queryClient.setQueryData<Profile[]>(
                getListUsersQueryKey(),
                (current) =>
                  current?.map((person) =>
                    person.id === updated.id ? updated : person,
                  ),
              );
              for (const queryKey of [
                getListUsersQueryKey(),
                getGetProfileQueryKey(),
                getListAuditLogQueryKey(),
              ])
                void queryClient.invalidateQueries({ queryKey });
              toast({ title: `Department updated for ${updated.fullName}` });
            },
            onError: (error: Error) =>
              toast({
                title: "Could not update department",
                description: error.message,
                variant: "destructive",
              }),
          },
        );
      }}
    />
  );
}

export function DepartmentsAdmin() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const {
    data: departments = [],
    isLoading,
    isError,
    refetch,
  } = useListDepartments({
    query: { queryKey: getListDepartmentsQueryKey(), refetchInterval: 30_000 },
  });
  const create = useCreateDepartment();
  const update = useUpdateDepartment();
  const remove = useDeleteDepartment();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<Department | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Department | null>(null);
  const pending = create.isPending || update.isPending || remove.isPending;
  const refresh = () => {
    for (const queryKey of [
      getListDepartmentsQueryKey(),
      getListAuditLogQueryKey(),
    ])
      void queryClient.invalidateQueries({ queryKey });
  };
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || pending) return;
    const options = {
      onSuccess: () => {
        setName("");
        setEditing(null);
        refresh();
        toast({ title: editing ? "Department updated" : "Department added" });
      },
      onError: (error: Error) =>
        toast({
          title: "Could not save department",
          description: error.message,
          variant: "destructive",
        }),
    };
    if (editing)
      update.mutate({ id: editing.id, data: { name: name.trim() } }, options);
    else create.mutate({ data: { name: name.trim() } }, options);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Departments</CardTitle>
        <CardDescription>
          Maintain the department list used when registering users or updating
          their department.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <form onSubmit={save} className="flex flex-wrap items-end gap-3">
          <div className="min-w-52 flex-1 space-y-2">
            <Label htmlFor="department-name">
              {editing ? "Edit department name" : "Department name"}
            </Label>
            <Input
              id="department-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              required
              disabled={pending}
              placeholder="e.g. Finance"
            />
          </div>
          <Button type="submit" disabled={pending || !name.trim()}>
            {editing ? "Save department" : "Add department"}
          </Button>
          {editing && (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                setEditing(null);
                setName("");
              }}
            >
              Cancel
            </Button>
          )}
        </form>
        {isLoading ? (
          <p className="py-8 text-center text-sm text-gray-500">
            Loading departments...
          </p>
        ) : isError ? (
          <div role="alert">
            <p className="mb-3 text-sm text-red-600">
              Could not load departments.
            </p>
            <Button variant="outline" onClick={() => refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Department</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {departments.map((department) => (
                <TableRow key={department.id}>
                  <TableCell className="font-medium">
                    {department.name}
                  </TableCell>
                  <TableCell className="space-x-2 text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      aria-label={`Edit ${department.name}`}
                      onClick={() => {
                        setEditing(department);
                        setName(department.name);
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      aria-label={`Remove ${department.name}`}
                      onClick={() => setDeleteTarget(department)}
                    >
                      Remove
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {!departments.length && (
                <TableRow>
                  <TableCell
                    colSpan={2}
                    className="py-8 text-center text-gray-500"
                  >
                    No departments yet. Add one above to make it available for
                    users.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
        <p className="text-xs text-gray-500">
          Renaming a department updates its label for every assigned user.
          Departments assigned to users cannot be removed.
        </p>
      </CardContent>
      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open && !pending) setDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove department?</DialogTitle>
            <DialogDescription>
              Remove {deleteTarget?.name} from the list. Departments assigned to
              users cannot be removed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => {
                if (!deleteTarget || pending) return;
                remove.mutate(
                  { id: deleteTarget.id },
                  {
                    onSuccess: () => {
                      if (editing?.id === deleteTarget.id) {
                        setEditing(null);
                        setName("");
                      }
                      setDeleteTarget(null);
                      refresh();
                      toast({ title: "Department removed" });
                    },
                    onError: (error: Error) =>
                      toast({
                        title: "Could not remove department",
                        description: error.message,
                        variant: "destructive",
                      }),
                  },
                );
              }}
            >
              Remove department
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
