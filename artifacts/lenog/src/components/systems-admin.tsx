import { useRef, useState } from "react";
import { z } from "zod";
import { useFieldArray, useForm, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, ImagePlus, KeyRound, MoreHorizontal, Plug, Plus, Trash2, Users } from "lucide-react";
import {
  useListManagedSystems,
  getListManagedSystemsQueryKey,
  getListMySystemsQueryKey,
  getListAccountSystemsQueryKey,
  useGetOidcConfiguration,
  getGetOidcConfigurationQueryKey,
  useCreateSystem,
  useUpdateSystem,
  useRotateSystemSecret,
  uploadSystemPreview,
  deleteSystemPreview,
  uploadSystemIcon,
  deleteSystemIcon,
  useDeleteSystem,
  useSetSystemAccess,
  useUpdateSystemIntegration,
  useTestSystemIntegration,
  type IntegrationTestResult,
  type ManagedSystem,
  type Profile,
} from "@workspace/api-client-react";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { toPreviewDataUrl } from "@/lib/preview-image";
import { isHttpsUrl } from "@/lib/urls";

const toUris = (value: string) => value.split(/\s+/).filter(Boolean);

const moduleSchema = z.object({
  name: z.string().trim().min(1, "Enter a module name").max(100, "Max 100 chars"),
  description: z.string().trim().max(500, "Max 500 chars"),
});

const systemSchema = z.object({
  name: z.string().trim().min(2, "Min 2 chars").max(100, "Max 100 chars"),
  simpleViewName: z.string().trim().max(100, "Max 100 chars"),
  description: z.string().trim().max(300, "Max 300 chars"),
  details: z.string().trim().max(5000, "Max 5000 chars"),
  launchUrl: z.string().trim().refine(isHttpsUrl, "Enter a full address starting with https://"),
  redirectUris: z.string().refine(value => {
    const uris = toUris(value);
    return uris.length >= 1 && uris.length <= 10 && uris.every(isHttpsUrl);
  }, "Enter 1 to 10 addresses starting with https://, one per line"),
  modules: z.array(moduleSchema).max(50, "Max 50 modules"),
});
type SystemValues = z.infer<typeof systemSchema>;
const emptySystem: SystemValues = { name: "", simpleViewName: "", description: "", details: "", launchUrl: "", redirectUris: "", modules: [] };
const toBody = (values: SystemValues) => ({ ...values, redirectUris: toUris(values.redirectUris) });

type Secret = { name: string; clientId: string; clientSecret: string };

function SystemFields({ form }: { form: UseFormReturn<SystemValues> }) {
  const modules = useFieldArray({ control: form.control, name: "modules" });
  return (
    <>
      <FormField control={form.control} name="name" render={({ field }) => (
        <FormItem>
          <FormLabel>Name</FormLabel>
          <FormControl><Input {...field} /></FormControl>
          <FormMessage />
        </FormItem>
      )} />
      <FormField control={form.control} name="simpleViewName" render={({ field }) => (
        <FormItem>
          <FormLabel>Simple view name (optional)</FormLabel>
          <FormControl><Input {...field} /></FormControl>
          <FormDescription>Leave blank to use the system name.</FormDescription>
          <FormMessage />
        </FormItem>
      )} />
      <FormField control={form.control} name="description" render={({ field }) => (
        <FormItem>
          <FormLabel>Short description (optional)</FormLabel>
          <FormControl><Input {...field} /></FormControl>
          <FormDescription>Shown on the system's box on the home page.</FormDescription>
          <FormMessage />
        </FormItem>
      )} />
      <FormField control={form.control} name="details" render={({ field }) => (
        <FormItem>
          <FormLabel>Details (optional)</FormLabel>
          <FormControl><Textarea rows={4} placeholder="What the system is for, who uses it, support contact..." {...field} /></FormControl>
          <FormDescription>Shown when a user expands the system on their home page.</FormDescription>
          <FormMessage />
        </FormItem>
      )} />
      <div className="space-y-2">
        <Label className="block">Modules (optional)</Label>
        {modules.fields.map((item, index) => (
          <div key={item.id} className="space-y-2 rounded-md border border-gray-200 p-3">
            <div className="flex items-start gap-2">
              <FormField control={form.control} name={`modules.${index}.name`} render={({ field }) => (
                <FormItem className="flex-1">
                  <FormControl><Input placeholder="Module name" aria-label={`Module ${index + 1} name`} {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <Button type="button" size="icon" variant="ghost" aria-label={`Remove module ${index + 1}`} onClick={() => modules.remove(index)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <FormField control={form.control} name={`modules.${index}.description`} render={({ field }) => (
              <FormItem>
                <FormControl><Textarea rows={2} placeholder="What this module does (optional)" aria-label={`Module ${index + 1} description`} {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" disabled={modules.fields.length >= 50}
          onClick={() => modules.append({ name: "", description: "" })}>
          <Plus className="h-4 w-4" />
          Add module
        </Button>
      </div>
      <FormField control={form.control} name="launchUrl" render={({ field }) => (
        <FormItem>
          <FormLabel>Login-start address</FormLabel>
          <FormControl><Input placeholder="https://other-system.example.com/api/auth/sso/start" {...field} /></FormControl>
          <FormDescription>Opened when a user clicks this system on their home page.</FormDescription>
          <FormMessage />
        </FormItem>
      )} />
      <FormField control={form.control} name="redirectUris" render={({ field }) => (
        <FormItem>
          <FormLabel>Redirect addresses</FormLabel>
          <FormControl><Textarea rows={3} placeholder="https://other-system.example.com/api/auth/sso/callback" {...field} /></FormControl>
          <FormDescription>One per line. Must exactly match the system's redirect_uri.</FormDescription>
          <FormMessage />
        </FormItem>
      )} />
    </>
  );
}

// Images save immediately, separately from the rest of the Edit form.
function SystemImageEditor({ system, kind, onChanged }: { system: ManagedSystem; kind: "preview" | "icon"; onChanged: () => void }) {
  const { toast } = useToast();
  const isIcon = kind === "icon";
  const [imageUrl, setImageUrl] = useState(isIcon ? system.iconUrl : system.previewUrl);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const imageName = isIcon ? "Icon" : "Preview";

  const onFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy("upload");
    try {
      const image = await toPreviewDataUrl(file, isIcon ? 256 : undefined);
      const url = isIcon ? (await uploadSystemIcon(system.id, { image })).iconUrl :
        (await uploadSystemPreview(system.id, { image })).previewUrl;
      setImageUrl(url);
      onChanged();
      toast({ title: `${imageName} updated` });
    } catch (error) {
      toast({ title: `Could not update ${kind}`, description: error instanceof Error ? error.message : undefined, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const onRemove = async () => {
    setBusy("remove");
    try {
      await (isIcon ? deleteSystemIcon(system.id) : deleteSystemPreview(system.id));
      setImageUrl(undefined);
      onChanged();
      toast({ title: `${imageName} removed` });
    } catch (error) {
      toast({ title: `Could not remove ${kind}`, description: error instanceof Error ? error.message : undefined, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2">
      <Label>{isIcon ? "Simple view icon" : "Preview image"}</Label>
      <div className={`overflow-hidden rounded-md border bg-gray-50 ${isIcon ? "size-20" : "aspect-[16/10]"}`}>
        {imageUrl
          ? <img src={imageUrl} alt={`${system.name} ${kind}`} className={`h-full w-full ${isIcon ? "object-contain p-2" : "object-cover object-left-top"}`} />
          : <div className="flex h-full items-center justify-center text-sm text-muted-foreground">{isIcon ? "No icon" : "No preview yet"}</div>}
      </div>
      <p className="text-xs text-muted-foreground">PNG, JPEG or WebP. Images are resized automatically.</p>
      <div className="flex gap-2">
        <input ref={inputRef} type="file" aria-label={isIcon ? "Simple view icon file" : "Preview image file"}
          accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onFile} />
        <Button type="button" size="sm" variant="outline" onClick={() => inputRef.current?.click()} disabled={busy !== null}>
          <ImagePlus className="h-4 w-4" />
          {busy === "upload" ? "Uploading…" : imageUrl ? `Replace ${kind}` : isIcon ? "Upload icon" : "Upload screenshot"}
        </Button>
        {imageUrl && (
          <Button type="button" size="sm" variant="ghost" className="text-red-600 hover:text-red-700" onClick={() => void onRemove()} disabled={busy !== null}>
            {busy === "remove" ? "Removing…" : `Remove ${kind}`}
          </Button>
        )}
      </div>
    </div>
  );
}

// Server-to-server data connection. Saves separately from the rest of the Edit form, like the preview.
function IntegrationEditor({ system, onChanged }: { system: ManagedSystem; onChanged: () => void }) {
  const { toast } = useToast();
  const [enabled, setEnabled] = useState(system.integrationEnabled);
  const [url, setUrl] = useState(system.integrationUrl ?? "");
  const [saved, setSaved] = useState({ enabled: system.integrationEnabled, url: system.integrationUrl ?? "" });
  const [testResult, setTestResult] = useState<IntegrationTestResult | null>(null);
  const update = useUpdateSystemIntegration();
  const test = useTestSystemIntegration();
  const urlValid = !url.trim() || isHttpsUrl(url.trim());
  const dirty = enabled !== saved.enabled || url.trim() !== saved.url;

  const onSave = () => {
    update.mutate({ id: system.id, data: { enabled, url: url.trim() || null } }, {
      onSuccess: result => {
        setUrl(result.url ?? "");
        setSaved({ enabled: result.enabled, url: result.url ?? "" });
        setTestResult(null);
        onChanged();
        toast({ title: "Data connection saved" });
      },
      onError: (err: any) => toast({ title: "Could not save data connection", description: err.message, variant: "destructive" }),
    });
  };

  const onTest = () => {
    setTestResult(null);
    test.mutate({ id: system.id }, {
      onSuccess: setTestResult,
      onError: (err: any) => toast({ title: "Could not test connection", description: err.message, variant: "destructive" }),
    });
  };

  return (
    <div className="space-y-3 rounded-md border border-gray-200 p-3">
      <Label className="block">Data connection</Label>
      <div className="flex items-start space-x-2">
        <Checkbox id={`integration-${system.id}`} checked={enabled} onCheckedChange={checked => setEnabled(checked === true)} />
        <Label htmlFor={`integration-${system.id}`} className="font-normal leading-tight">
          Allow server-to-server connection
          <span className="block text-xs text-muted-foreground">The system can call Lenog's data API with its client ID and secret, and Lenog can call the system's API below.</span>
        </Label>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`integration-url-${system.id}`} className="font-normal">System API address (optional)</Label>
        <Input id={`integration-url-${system.id}`} value={url} onChange={event => setUrl(event.target.value)}
          placeholder="https://other-system.example.com/api/lenog-integration/v1" />
        {!urlValid && <p className="text-xs text-red-600">Enter a full address starting with https://</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={onSave} disabled={!dirty || !urlValid || update.isPending} className="bg-[#0D7259] text-white hover:bg-[#0A5C48]">
          {update.isPending ? "Saving..." : "Save connection"}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onTest} disabled={dirty || !saved.enabled || !saved.url || test.isPending}>
          <Plug className="h-4 w-4" />
          {test.isPending ? "Testing..." : "Test connection"}
        </Button>
      </div>
      {testResult && (
        <p role="status" className={`text-sm ${testResult.ok ? "text-[#0D7259]" : "text-red-600"}`}>
          {testResult.message} <span className="text-xs text-muted-foreground">({testResult.durationMs} ms)</span>
        </p>
      )}
    </div>
  );
}

function CopyRow({ label, value, onCopy }: { label: string; value: string; onCopy: (value: string, label: string) => void }) {
  return (
    <div className="space-y-1">
      <div className="text-gray-500">{label}</div>
      <div className="flex items-center gap-2">
        <code className="flex-1 break-all rounded bg-gray-50 px-2 py-1">{value}</code>
        <Button size="icon" variant="ghost" aria-label={`Copy ${label.toLowerCase()}`} onClick={() => onCopy(value, label)}><Copy className="h-4 w-4" /></Button>
      </div>
    </div>
  );
}

export function SystemsAdmin({ users }: { users: Profile[] }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [accessFor, setAccessFor] = useState<ManagedSystem | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [editFor, setEditFor] = useState<ManagedSystem | null>(null);
  const [rotateFor, setRotateFor] = useState<ManagedSystem | null>(null);
  const [deleteFor, setDeleteFor] = useState<ManagedSystem | null>(null);
  const [secret, setSecret] = useState<Secret | null>(null);

  const { data: systems = [] } = useListManagedSystems({
    query: { queryKey: getListManagedSystemsQueryKey() }
  });
  const { data: oidc } = useGetOidcConfiguration({
    query: { queryKey: getGetOidcConfigurationQueryKey() }
  });
  const createSystem = useCreateSystem();
  const updateSystem = useUpdateSystem();
  const rotateSecret = useRotateSystemSecret();
  const deleteSystem = useDeleteSystem();
  const setAccess = useSetSystemAccess();

  const form = useForm<SystemValues>({ resolver: zodResolver(systemSchema), defaultValues: emptySystem });
  const editForm = useForm<SystemValues>({ resolver: zodResolver(systemSchema), defaultValues: emptySystem });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: getListManagedSystemsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListMySystemsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListAccountSystemsQueryKey() });
  };
  const showError = (title: string) => (err: any) => {
    toast({ title, description: err.message, variant: "destructive" });
  };
  const copy = (value: string, label: string) => {
    navigator.clipboard.writeText(value).then(
      () => toast({ title: `${label} copied` }),
      () => toast({ title: "Copy failed", description: value, variant: "destructive" }),
    );
  };

  const onCreate = (values: SystemValues) => {
    createSystem.mutate({ data: toBody(values) }, {
      onSuccess: system => {
        setSecret({ name: system.name, clientId: system.clientId, clientSecret: system.clientSecret });
        form.reset(emptySystem);
        refresh();
      },
      onError: showError("Could not add system"),
    });
  };

  const openEdit = (system: ManagedSystem) => {
    editForm.reset({
      name: system.name,
      simpleViewName: system.simpleViewName ?? "",
      description: system.description,
      details: system.details,
      launchUrl: system.launchUrl,
      redirectUris: system.redirectUris.join("\n"),
      modules: system.modules.map(item => ({ name: item.name, description: item.description })),
    });
    setEditFor(system);
  };

  const onEdit = (values: SystemValues) => {
    if (!editFor) return;
    updateSystem.mutate({ id: editFor.id, data: toBody(values) }, {
      onSuccess: system => {
        queryClient.setQueryData<ManagedSystem[]>(getListManagedSystemsQueryKey(),
          current => current?.map(item => item.id === system.id ? system : item));
        toast({ title: "System updated" });
        setEditFor(null);
        refresh();
      },
      onError: showError("Could not update system"),
    });
  };

  const confirmRotate = () => {
    if (!rotateFor) return;
    const system = rotateFor;
    rotateSecret.mutate({ id: system.id }, {
      onSuccess: ({ clientSecret }) => {
        setRotateFor(null);
        setSecret({ name: system.name, clientId: system.clientId, clientSecret });
      },
      onError: showError("Could not create a new secret"),
    });
  };

  const openAccess = (system: ManagedSystem) => {
    setAccessFor(system);
    setSelected(system.accountIds);
  };

  const saveAccess = () => {
    if (!accessFor) return;
    setAccess.mutate({ id: accessFor.id, data: { accountIds: selected } }, {
      onSuccess: () => {
        toast({ title: "Access updated" });
        setAccessFor(null);
        refresh();
      },
      onError: showError("Could not update access"),
    });
  };

  const confirmDelete = () => {
    if (!deleteFor) return;
    deleteSystem.mutate({ id: deleteFor.id }, {
      onSuccess: () => {
        toast({ title: "System removed" });
        setDeleteFor(null);
        refresh();
      },
      onError: showError("Could not remove system"),
    });
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
      <div className="md:col-span-1 space-y-8">
        <Card>
          <CardHeader>
            <CardTitle>Add System</CardTitle>
            <CardDescription>After adding, use Edit to upload a screenshot or a simple view icon.</CardDescription>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onCreate)} className="space-y-4">
                <SystemFields form={form} />
                <Button type="submit" disabled={createSystem.isPending} className="w-full bg-[#0D7259] text-white hover:bg-[#0A5C48]">
                  Add
                </Button>
              </form>
            </Form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Connection Details</CardTitle>
            <CardDescription>
              Configure the other system's OpenID Connect client with this issuer. Development and published Lenog have different issuers and separate databases, so changes here only apply to this one.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {oidc ? (
              <>
                <CopyRow label="Issuer" value={oidc.issuer} onCopy={copy} />
                <CopyRow label="Discovery address" value={`${oidc.issuer}/.well-known/openid-configuration`} onCopy={copy} />
              </>
            ) : <p className="text-muted-foreground">Loading...</p>}
          </CardContent>
        </Card>
      </div>

      <div className="md:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle>Connected Systems</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Client ID</TableHead>
                  <TableHead>Users</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {systems.map(system => (
                  <TableRow key={system.id}>
                    <TableCell>
                      <div className="font-medium">{system.name}</div>
                      {system.integrationEnabled && <div className="text-xs font-medium text-[#0D7259]">Data connection on</div>}
                      <div className="max-w-[14rem] truncate text-xs text-muted-foreground" title={system.launchUrl}>Start: {system.launchUrl}</div>
                      {system.redirectUris.map(uri => (
                        <div key={uri} className="max-w-[14rem] truncate text-xs text-muted-foreground" title={uri}>Redirect: {uri}</div>
                      ))}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <code className="text-xs">{system.clientId}</code>
                        <Button size="icon" variant="ghost" aria-label="Copy client ID" onClick={() => copy(system.clientId, "Client ID")}><Copy className="h-4 w-4" /></Button>
                      </div>
                    </TableCell>
                    <TableCell>{system.accountIds.length}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => openEdit(system)}>Edit</Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="sm" variant="outline" className="px-2" aria-label={`More actions for ${system.name}`}>
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="rounded-xl p-1.5">
                            <DropdownMenuItem className="cursor-pointer gap-2" onSelect={() => openAccess(system)}>
                              <Users className="h-4 w-4" />Access
                            </DropdownMenuItem>
                            <DropdownMenuItem className="cursor-pointer gap-2" onSelect={() => setRotateFor(system)}>
                              <KeyRound className="h-4 w-4" />New secret
                            </DropdownMenuItem>
                            <DropdownMenuItem className="cursor-pointer gap-2 text-red-600 focus:text-red-600" onSelect={() => setDeleteFor(system)}>
                              <Trash2 className="h-4 w-4" />Remove
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {systems.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted-foreground">No systems connected</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!secret} onOpenChange={open => !open && setSecret(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Client credentials for {secret?.name}</DialogTitle>
            <DialogDescription>
              Copy the secret into the other system's Replit Secrets now. Lenog does not store it and cannot show it again. Never paste it into chat or email.
            </DialogDescription>
          </DialogHeader>
          {secret && (
            <div className="space-y-4 text-sm">
              <CopyRow label="Client ID" value={secret.clientId} onCopy={copy} />
              <CopyRow label="Client secret" value={secret.clientSecret} onCopy={copy} />
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setSecret(null)} className="bg-[#0D7259] text-white hover:bg-[#0A5C48]">I've saved it</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editFor} onOpenChange={open => !open && setEditFor(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit {editFor?.name}</DialogTitle>
          </DialogHeader>
          {editFor && <SystemImageEditor key={`icon-${editFor.id}`} kind="icon" system={editFor} onChanged={refresh} />}
          {editFor && <SystemImageEditor key={`preview-${editFor.id}`} kind="preview" system={editFor} onChanged={refresh} />}
          {editFor && <IntegrationEditor key={`integration-${editFor.id}`} system={editFor} onChanged={refresh} />}
          <Form {...editForm}>
            <form onSubmit={editForm.handleSubmit(onEdit)} className="space-y-4">
              <SystemFields form={editForm} />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditFor(null)}>Cancel</Button>
                <Button type="submit" disabled={updateSystem.isPending} className="bg-[#0D7259] text-white hover:bg-[#0A5C48]">
                  {updateSystem.isPending ? "Saving..." : "Save"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!rotateFor} onOpenChange={open => !open && setRotateFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create a new secret for {rotateFor?.name}?</DialogTitle>
            <DialogDescription>
              The current secret stops working immediately. Sign-in to this system will fail until the new secret is saved in its settings.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRotateFor(null)}>Cancel</Button>
            <Button onClick={confirmRotate} disabled={rotateSecret.isPending} className="bg-red-600 text-white hover:bg-red-700">
              {rotateSecret.isPending ? "Creating..." : "Create new secret"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!accessFor} onOpenChange={open => !open && setAccessFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Access to {accessFor?.name}</DialogTitle>
            <DialogDescription>Selected users will see this system on their home page and can sign in to it.</DialogDescription>
          </DialogHeader>
          <div className="max-h-72 overflow-y-auto space-y-3 py-2">
            {users.map(user => (
              <div key={user.id} className="flex items-start space-x-2">
                <Checkbox
                  id={`access-${user.id}`}
                  checked={selected.includes(user.id)}
                  onCheckedChange={checked => setSelected(current => checked === true ? [...current, user.id] : current.filter(id => id !== user.id))}
                />
                <Label htmlFor={`access-${user.id}`} className="font-normal leading-tight">
                  {user.fullName}
                  <span className="block text-xs text-muted-foreground">{user.email}</span>
                </Label>
              </div>
            ))}
            {users.length === 0 && <p className="text-sm text-muted-foreground">No users found</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAccessFor(null)}>Cancel</Button>
            <Button onClick={saveAccess} disabled={setAccess.isPending} className="bg-[#0D7259] text-white hover:bg-[#0A5C48]">
              {setAccess.isPending ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteFor} onOpenChange={open => !open && setDeleteFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {deleteFor?.name}?</DialogTitle>
            <DialogDescription>
              Users will no longer see this system or be able to sign in to it from Lenog. Sessions already open on the other system are not ended.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteFor(null)}>Cancel</Button>
            <Button onClick={confirmDelete} disabled={deleteSystem.isPending} className="bg-red-600 text-white hover:bg-red-700">
              {deleteSystem.isPending ? "Removing..." : "Remove"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
