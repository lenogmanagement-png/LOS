import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { 
  useListDepartments,
  getListDepartmentsQueryKey,
  useGetProfile, 
  getGetProfileQueryKey,
  useListUsers,
  getListUsersQueryKey,
  useListResetRequests,
  getListResetRequestsQueryKey,
  useCreateUser,
  resolveResetRequest,
  type AccountRecoveryResult,
  getListDeletedUsersQueryKey,
  useDeleteUser,
  getListAuditLogQueryKey,
  getListPresenceQueryKey,
  getListManagedSystemsQueryKey,
  useListAccessRequests,
  getListAccessRequestsQueryKey,
  type Profile,
} from "@workspace/api-client-react";
import { format } from "date-fns";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { SystemsAdmin } from "@/components/systems-admin";
import { HomepageShortcutsAdmin } from "@/components/homepage-shortcuts-admin";
import { ImportUsers } from "@/components/import-users";
import { AccessRequestsAdmin } from "@/components/access-requests-admin";
import { DepartmentsAdmin, DepartmentSelect, UserDepartmentCell } from "@/components/departments-admin";
import { LoginTracker } from "@/components/login-tracker";
import { AdminRecoveryDialog, DeletedAccounts, TemporaryPasswordDialog, type RecoveryTarget } from "@/components/account-recovery";
import { ActivityLog } from "@/components/activity-log";
import { Megaphone, Trash2, KeyRound } from "lucide-react";
import { UserRoleBadges, UserRolesDropdown } from "@/components/user-roles-dropdown";
import { AnimatePresence, motion } from "framer-motion";
import { ease, spring } from "@/lib/motion";
import { TopBarIconLink } from "@/components/top-bar";
import { PortalLayout } from "@/components/portal-layout";

const createUserSchema = z.object({
  email: z.string().email("Valid email required"),
  fullName: z.string().min(2, "Min 2 chars"),
  password: z.string().min(12, "Password must be at least 12 characters"),
  departmentId: z.number().int().positive().nullable(),
});

export default function Admin() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"users" | "resets" | "access" | "systems" | "shortcuts" | "import" | "activity" | "logins" | "departments">("users");
  
  // Dialog state
  const [resolveDialogState, setResolveDialogState] = useState<{ 
    isOpen: boolean; 
    id: number | null; 
    status: "resolved" | "rejected" | null; 
  }>({ isOpen: false, id: null, status: null });
  const [resolvingReset, setResolvingReset] = useState(false);
  const [temporaryRecovery, setTemporaryRecovery] = useState<AccountRecoveryResult | null>(null);
  const [recoveryTarget, setRecoveryTarget] = useState<RecoveryTarget | null>(null);
  const [identityVerified, setIdentityVerified] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);
  
  const { data: profile, isLoading: profileLoading, isError } = useGetProfile({
    query: { queryKey: getGetProfileQueryKey(), retry: false }
  });

  const { data: users = [] } = useListUsers({
    query: {
      queryKey: getListUsersQueryKey(),
      enabled: profile?.role === "superadmin",
    }
  });

  const { data: departments = [], isLoading: departmentsLoading, isError: departmentsError, refetch: refetchDepartments } = useListDepartments({
    query: { queryKey: getListDepartmentsQueryKey(), enabled: profile?.role === "superadmin", refetchInterval: 30_000 },
  });

  const { data: resets = [] } = useListResetRequests({
    query: {
      queryKey: getListResetRequestsQueryKey(),
      enabled: profile?.role === "superadmin",
      refetchInterval: 30000, // Poll 30s
    }
  });

  const { data: accessRequests = [] } = useListAccessRequests({
    query: {
      queryKey: getListAccessRequestsQueryKey(),
      enabled: profile?.role === "superadmin",
      refetchInterval: 30000,
    }
  });
  const pendingAccess = accessRequests.filter(r => r.status === "pending").length;

  const createUser = useCreateUser();
  const deleteUser = useDeleteUser();
  const superadminCount = users.filter(user => user.role === "superadmin").length;
  const confirmDelete = () => {
    if (!deleteTarget || deleteUser.isPending) return;
    const target = deleteTarget;
    deleteUser.mutate({ id: target.id }, {
      onSuccess: result => {
        queryClient.setQueryData<Profile[]>(getListUsersQueryKey(), current => current?.filter(user => user.id !== target.id));
        for (const queryKey of [getListUsersQueryKey(), getListAuditLogQueryKey(), getListPresenceQueryKey(), getListManagedSystemsQueryKey(), getListDeletedUsersQueryKey()]) {
          queryClient.invalidateQueries({ queryKey });
        }
        setDeleteTarget(null);
        toast({ title: `${target.fullName} deleted`, description: result.message });
      },
      onError: (err: any) => toast({ title: "Could not delete user", description: err.message, variant: "destructive" }),
    });
  };

  const form = useForm<z.infer<typeof createUserSchema>>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { email: "", fullName: "", password: "", departmentId: null },
  });

  const onUserSubmit = (values: z.infer<typeof createUserSchema>) => {
    createUser.mutate({ data: values }, {
      onSuccess: () => {
        toast({ title: "User created successfully" });
        form.reset();
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
      },
      onError: (err: any) => {
        if (err.data?.code === "account_deleted" && err.data.account) {
          setRecoveryTarget({ user: err.data.account, mode: "reactivate" });
          toast({ title: "Reactivate the original account", description: "This email belongs to a deleted account. Its original identity and permissions can be restored." });
        } else toast({ title: "Creation failed", description: err.message, variant: "destructive" });
      }
    });
  };

  const promptResolve = (id: number, status: "resolved" | "rejected") => {
    setResolveDialogState({ isOpen: true, id, status });
    setIdentityVerified(false);
  };

  const handleConfirmResolve = async () => {
    if (!resolveDialogState.id || !resolveDialogState.status || !identityVerified || resolvingReset) return;
    setResolvingReset(true);
    try {
      const result = await resolveResetRequest(resolveDialogState.id, { status: resolveDialogState.status }, { cache: "no-store" });
      if ("temporaryPassword" in result) setTemporaryRecovery(result);
      toast({ title: `Request ${resolveDialogState.status}` });
      void queryClient.invalidateQueries({ queryKey: getListResetRequestsQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getListAuditLogQueryKey() });
      setResolveDialogState({ isOpen: false, id: null, status: null });
    } catch (err: any) { toast({ title: "Failed", description: err.message, variant: "destructive" }); }
    finally { setResolvingReset(false); }
  };

  const denied = !profileLoading && (isError || profile?.role !== "superadmin");
  useEffect(() => {
    if (denied) setLocation("/app");
  }, [denied, setLocation]);

  if (profileLoading) return <div className="p-8 text-center">Loading...</div>;

  if (denied) return null;

  return (
    <PortalLayout profile={profile} actions={<TopBarIconLink href="/manage/announcements" label="Manage announcements" icon={Megaphone} />}>
      <main className="w-full min-w-0 space-y-5 p-4 sm:px-6 sm:py-5">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease }}>
          <p className="text-xs font-semibold text-primary">Administration</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground">Superadmin Portal</h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage people, access requests and connected systems.</p>
        </motion.div>

        {/* Segmented tabs with a sliding highlight. */}
        <div className="portal-surface flex flex-wrap gap-1 p-1 sm:w-fit">
          {([
            { id: "users", label: "Users", count: 0 },
            { id: "departments", label: "Departments", count: 0 },
            { id: "resets", label: "Reset Requests", count: resets.filter(r => r.status === "pending").length },
            { id: "systems", label: "Systems", count: 0 },
            { id: "shortcuts", label: "Homepage shortcuts", count: 0 },
            { id: "access", label: "Access Requests", count: pendingAccess },
            { id: "import", label: "Import users", count: 0 },
            { id: "logins", label: "Login tracker", count: 0 },
            { id: "activity", label: "Activity log", count: 0 },
          ] as const).map(tab => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-pressed={active}
                className={`relative rounded-md px-3 py-1.5 text-xs font-semibold transition-[color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {active && (
                  <motion.span layoutId="admin-tab" transition={spring} className="absolute inset-0 rounded-md bg-primary shadow-sm" />
                )}
                <span className="relative flex items-center gap-2">
                  {tab.label}
                  {tab.count > 0 && (
                    <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ${active ? "bg-white/25 text-white" : "bg-red-500 text-white"}`}>
                      {tab.count}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22, ease }}
        >
        {activeTab === "departments" && <DepartmentsAdmin />}
        {activeTab === "systems" && <SystemsAdmin users={users} />}
        {activeTab === "shortcuts" && <HomepageShortcutsAdmin />}
        {activeTab === "import" && <ImportUsers />}
        {activeTab === "access" && <AccessRequestsAdmin requests={accessRequests} />}
        {activeTab === "logins" && <LoginTracker />}
        {activeTab === "activity" && <ActivityLog />}

        {activeTab === "users" && (
          <div className="space-y-6">
            <div className="min-w-0">
              <Card>
                <CardHeader>
                  <CardTitle>Create User</CardTitle>
                </CardHeader>
                <CardContent>
                  <Form {...form}>
                    <form onSubmit={form.handleSubmit(onUserSubmit)} className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 xl:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
                      <FormField control={form.control} name="email" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Work email</FormLabel>
                          <FormControl><Input {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={form.control} name="fullName" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Full name</FormLabel>
                          <FormControl><Input {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={form.control} name="password" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Initial password</FormLabel>
                          <FormControl><Input type="password" {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={form.control} name="departmentId" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Department</FormLabel>
                          <DepartmentSelect value={field.value} onChange={field.onChange} departments={departments} disabled={departmentsLoading || departmentsError} />
                          {!departments.length && !departmentsLoading && !departmentsError && <p className="text-xs text-muted-foreground">Add departments in the Departments tab.</p>}
                          <FormMessage />
                        </FormItem>
                      )} />
                      {departmentsError && <div role="alert"><p className="text-sm text-red-600">Could not load departments.</p><Button type="button" variant="link" onClick={() => refetchDepartments()}>Try again</Button></div>}
                      <Button type="submit" disabled={createUser.isPending} className="w-full bg-[#0D7259] text-white hover:bg-[#0A5C48]">
                        Create
                      </Button>
                    </form>
                  </Form>
                </CardContent>
              </Card>
            </div>
            <div className="min-w-0">
              <Card>
                <CardHeader>
                  <CardTitle>Registered Users</CardTitle>
                </CardHeader>
                <CardContent>
                  <Table className="min-w-[1100px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Email</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Department</TableHead>
                        <TableHead>Roles</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {users.map(user => (
                        <TableRow key={user.id}>
                          <TableCell>{user.email}</TableCell>
                          <TableCell>{user.fullName}</TableCell>
                          <TableCell><UserDepartmentCell user={user} departments={departments} disabled={departmentsLoading || departmentsError} /></TableCell>
                          <TableCell><UserRoleBadges user={user} /></TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-wrap justify-end gap-2">
                              <UserRolesDropdown user={user} currentUserId={profile?.id} lastSuperadmin={user.role === "superadmin" && superadminCount <= 1} />
                              {profile?.role === "superadmin" && <Button size="sm" variant="outline" aria-label={`Reset password for ${user.fullName}`} onClick={() => setRecoveryTarget({ user, mode: "reset" })}><KeyRound className="h-3.5 w-3.5" />Reset password</Button>}
                              {profile?.role === "superadmin" && (
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  aria-label={`Delete ${user.fullName}`}
                                  disabled={deleteUser.isPending || user.id === profile.id || (user.role === "superadmin" && superadminCount <= 1)}
                                  title={user.id === profile.id ? "You cannot delete your own account" : user.role === "superadmin" && superadminCount <= 1 ? "The last active superadmin cannot be deleted" : `Delete ${user.fullName}`}
                                  onClick={() => setDeleteTarget(user)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />Delete
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                      {users.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center text-muted-foreground">No users found</TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                  {profile?.role === "superadmin" && <DeletedAccounts onReactivate={user => setRecoveryTarget({ user, mode: "reactivate" })} />}
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {activeTab === "resets" && (
          <Card>
            <CardHeader>
              <CardTitle>Password Reset Requests</CardTitle>
              <CardDescription>Verify user identity before resolving.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resets.map(req => (
                    <TableRow key={req.id}>
                      <TableCell>{format(new Date(req.createdAt), 'MMM d, yyyy HH:mm')}</TableCell>
                      <TableCell>{req.email}</TableCell>
                      <TableCell>{req.fullName || <span className="text-muted-foreground">Not registered</span>}</TableCell>
                      <TableCell>
                        <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium capitalize
                          ${req.status === 'pending' ? 'bg-yellow-100 text-yellow-800' : 
                            req.status === 'resolved' ? 'bg-green-100 text-green-800' : 
                            'bg-red-100 text-red-800'}`}
                        >
                          {req.status}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        {req.status === "pending" && (
                          <div className="flex flex-wrap justify-end gap-2">
                            <Button 
                              size="sm" 
                              variant="outline"
                              className="text-red-600 border-red-200 hover:bg-red-50"
                              onClick={() => promptResolve(req.id, "rejected")}
                              disabled={resolvingReset}
                            >
                              Reject
                            </Button>
                            <Button 
                              size="sm"
                              className="bg-[#0D7259] text-white hover:bg-[#0A5C48]"
                              onClick={() => promptResolve(req.id, "resolved")}
                              disabled={resolvingReset}
                            >
                              Resolve
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {resets.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-muted-foreground">No reset requests</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
        </motion.div>
        </AnimatePresence>
      </main>

      <Dialog open={resolveDialogState.isOpen} onOpenChange={(open) => !open && setResolveDialogState({ isOpen: false, id: null, status: null })}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {resolveDialogState.status === "resolved" ? "Resolve Password Reset" : "Reject Password Reset"}
            </DialogTitle>
            <DialogDescription>
              {resolveDialogState.status === "resolved" 
                ? "Generate a new password for this user. You must verify their identity before proceeding."
                : "Are you sure you want to reject this password reset request?"}
            </DialogDescription>
          </DialogHeader>

          {resolveDialogState.status === "resolved" && <p className="py-4 text-sm">A single-use temporary password will be generated. The employee must choose a new password before portal access is restored.</p>}

          <div className="flex items-start space-x-2 py-4">
            <Checkbox 
              id="verify-identity" 
              checked={identityVerified} 
              onCheckedChange={(checked) => setIdentityVerified(checked as boolean)}
            />
            <Label htmlFor="verify-identity" className="text-sm leading-tight text-gray-700 font-normal">
              {resolveDialogState.status === "resolved"
                ? "I confirm that I have verified the user's identity and will share this password securely."
                : "I confirm that this request should be rejected and I have notified the user if necessary."}
            </Label>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setResolveDialogState({ isOpen: false, id: null, status: null })}>
              Cancel
            </Button>
            <Button 
              onClick={handleConfirmResolve}
              disabled={!identityVerified || resolvingReset}
              className={resolveDialogState.status === "resolved" ? "bg-[#0D7259] text-white hover:bg-[#0A5C48]" : "bg-red-600 text-white hover:bg-red-700"}
            >
              {resolvingReset ? "Processing..." : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {recoveryTarget && <AdminRecoveryDialog key={`${recoveryTarget.mode}:${recoveryTarget.user.id}`} target={recoveryTarget} onClose={() => setRecoveryTarget(null)} />}
      {temporaryRecovery && <TemporaryPasswordDialog result={temporaryRecovery} onClose={() => setTemporaryRecovery(null)} />}

      <Dialog open={!!deleteTarget} onOpenChange={open => { if (!open && !deleteUser.isPending) setDeleteTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete registered user?</DialogTitle>
            <DialogDescription>
              This disables portal access and removes the account from Registered Users. Historical records and activity logs will be preserved.
            </DialogDescription>
          </DialogHeader>
          <dl className="space-y-2 rounded-lg border p-4 text-sm">
            <div><dt className="text-muted-foreground">Full name</dt><dd className="font-medium">{deleteTarget?.fullName}</dd></div>
            <div><dt className="text-muted-foreground">Email address</dt><dd className="break-all">{deleteTarget?.email}</dd></div>
          </dl>
          <DialogFooter>
            <Button variant="outline" disabled={deleteUser.isPending} onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="destructive" disabled={deleteUser.isPending} onClick={confirmDelete}>
              <Trash2 className="h-4 w-4" />{deleteUser.isPending ? "Deleting..." : "Delete user"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


    </PortalLayout>
  );
}
