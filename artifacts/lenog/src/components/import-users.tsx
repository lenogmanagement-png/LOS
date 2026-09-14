import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListManagedSystems,
  getListManagedSystemsQueryKey,
  getListUsersQueryKey,
  useImportUsers,
  type ImportUsersInput,
  type ImportUsersResult,
} from "@workspace/api-client-react";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";

type ExportedUser = ImportUsersInput["users"][number];
const NO_SYSTEM = "none";
// Must match toClerkPassword in artifacts/api-server/src/lib/import-users.ts
const hasUsablePassword = (user: ExportedUser) =>
  /^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/.test(user.passwordHash ?? "") || /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(user.passwordHash ?? "");

// Creates Lenog accounts from a user export (e.g. ODOS) so staff keep their existing email and password.
export function ImportUsers() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const importUsers = useImportUsers();
  const { data: systems = [] } = useListManagedSystems({
    query: { queryKey: getListManagedSystemsQueryKey() }
  });
  const [file, setFile] = useState<{ name: string; users: ExportedUser[] } | null>(null);
  const [fileError, setFileError] = useState("");
  const [systemId, setSystemId] = useState(NO_SYSTEM);
  const [results, setResults] = useState<ImportUsersResult["results"] | null>(null);
  const systemDefaulted = useRef(false);

  useEffect(() => {
    if (systemDefaulted.current || !systems.length) return;
    systemDefaulted.current = true;
    const odos = systems.find(system => system.name.trim().toLowerCase() === "odos");
    if (odos) setSystemId(String(odos.id));
  }, [systems]);

  const onFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    setResults(null);
    setFileError("");
    setFile(null);
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;
    try {
      const data = JSON.parse(await selected.text());
      if (!Array.isArray(data?.users) || !data.users.length) throw new Error("No users");
      const users = data.users.map((user: any) => ({
        email: String(user?.email ?? "").trim(),
        fullName: String(user?.fullName ?? "").trim(),
        passwordHash: typeof user?.passwordHash === "string" ? user.passwordHash : null,
      }));
      setFile({ name: selected.name, users });
    } catch {
      setFileError("This file isn't a valid export. Choose the JSON file created by the other system.");
    }
  };

  const runImport = () => {
    if (!file) return;
    importUsers.mutate({ data: { users: file.users, ...(systemId !== NO_SYSTEM && { grantSystemId: Number(systemId) }) } }, {
      onSuccess: ({ results }) => {
        // Drop the hashes from memory as soon as the server has them.
        setFile(null);
        setResults(results);
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListManagedSystemsQueryKey() });
        toast({ title: "Import finished", description: "Delete the export file from the other system and your computer." });
      },
      onError: (err: any) => toast({ title: "Import failed", description: err.message, variant: "destructive" }),
    });
  };

  const count = (outcome: string) => results?.filter(result => result.outcome === outcome).length ?? 0;
  const withPassword = file?.users.filter(hasUsablePassword).length ?? 0;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
      <Card className="md:col-span-1 h-fit">
        <CardHeader>
          <CardTitle>Import Users</CardTitle>
          <CardDescription>
            Upload a user export to create Lenog accounts with the same email and password. Everyone is added as a regular user. Existing Lenog accounts are left unchanged.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="space-y-2">
            <Label htmlFor="import-file">Export file (.json)</Label>
            <Input id="import-file" type="file" accept="application/json,.json" onChange={onFile} disabled={importUsers.isPending} />
            {fileError && <p role="alert" className="text-red-600">{fileError}</p>}
            {file && (
              <p className="text-gray-600">
                {file.name}: {file.users.length} users, {withPassword} with a usable password
                {withPassword < file.users.length && `, ${file.users.length - withPassword} will need a password reset`}.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label>Also give access to</Label>
            <Select value={systemId} onValueChange={setSystemId} disabled={importUsers.isPending}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_SYSTEM}>No system</SelectItem>
                {systems.map(system => <SelectItem key={system.id} value={String(system.id)}>{system.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={runImport} disabled={!file || importUsers.isPending} className="w-full bg-[#116952] text-white hover:bg-[#0e5c47]">
            {importUsers.isPending ? "Importing..." : file ? `Import ${file.users.length} users` : "Import"}
          </Button>
        </CardContent>
      </Card>

      <Card className="md:col-span-2">
        <CardHeader>
          <CardTitle>Results</CardTitle>
          {results && (
            <CardDescription>
              {count("created")} created, {count("existing")} already had accounts, {count("skipped")} skipped, {count("failed")} failed.
            </CardDescription>
          )}
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Result</TableHead>
                <TableHead>Detail</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {results?.map((result, index) => (
                <TableRow key={`${result.email}-${index}`}>
                  <TableCell className="break-all">{result.email}</TableCell>
                  <TableCell className={result.outcome === "failed" ? "text-red-600 capitalize" : "capitalize"}>{result.outcome}</TableCell>
                  <TableCell className="text-muted-foreground">{result.detail}</TableCell>
                </TableRow>
              ))}
              {!results && (
                <TableRow>
                  <TableCell colSpan={3} className="text-center text-muted-foreground">No import run yet</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
