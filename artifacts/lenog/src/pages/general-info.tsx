import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, FileText, FolderOpen, Pencil, Trash2, Upload } from "lucide-react";
import {
  deleteGeneralInfoFile, getGeneralInfoFileContent, getGetGeneralInfoFileContentUrl, getGetGeneralInfoQueryKey,
  renameGeneralInfo, replaceGeneralInfoFile, uploadGeneralInfoFile, useGetGeneralInfo,
} from "@workspace/api-client-react";
import { AccountLayout } from "@/components/account-layout";
import { DownloadButton, FilePreview, fileSize, type FileSource } from "@/components/file-preview";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { canManageGeneralInfo } from "@/lib/roles";

const queryKey = getGetGeneralInfoQueryKey();
const acceptedFiles = ".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv";
const maxFileSize = 10 * 1024 * 1024;
const source: FileSource = {
  url: (id, download) => getGetGeneralInfoFileContentUrl(id, download ? { download: "1" } : undefined),
  text: async (id, signal) => (await getGeneralInfoFileContent(id, undefined, { signal, responseType: "blob" })).text(),
};

type Change =
  | { kind: "rename"; title: string }
  | { kind: "upload"; file: File; replaceId?: number }
  | { kind: "remove"; id: number };

export default function GeneralInfo() {
  return (
    <AccountLayout eyebrow="Lenog PORTAL" title="General info" description="Shared documents for everyone in the portal.">
      {profile => <DocumentBox canManage={canManageGeneralInfo(profile)} />}
    </AccountLayout>
  );
}

function DocumentBox({ canManage }: { canManage: boolean }) {
  const queryClient = useQueryClient();
  const info = useGetGeneralInfo({ query: { queryKey, refetchInterval: 30_000 } });
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [previewId, setPreviewId] = useState<number>();
  const [removeId, setRemoveId] = useState<number>();
  const [feedback, setFeedback] = useState("");
  const [fileError, setFileError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const replaceId = useRef<number | undefined>(undefined);
  const title = info.data?.title ?? "Documents";
  const files = info.data?.files ?? [];
  const preview = files.find(file => file.id === previewId);
  const change = useMutation({
    mutationFn: async (action: Change) => {
      switch (action.kind) {
        case "rename": await renameGeneralInfo({ title: action.title }); break;
        case "upload": {
          const params = { name: action.file.name };
          if (action.replaceId === undefined) await uploadGeneralInfoFile(action.file, params);
          else await replaceGeneralInfoFile(action.replaceId, action.file, params);
          break;
        }
        case "remove": await deleteGeneralInfoFile(action.id); break;
      }
    },
    onSuccess: async (_data, action) => {
      await queryClient.invalidateQueries({ queryKey });
      if (action.kind === "rename") {
        setRenaming(false);
        setFeedback("Box renamed.");
      } else if (action.kind === "remove") {
        setRemoveId(undefined);
        setFeedback("File removed.");
      } else {
        setFeedback(action.replaceId === undefined ? "File uploaded." : "File replaced.");
      }
    },
  });
  const busy = change.isPending;

  function clearFeedback() {
    change.reset();
    setFeedback("");
    setFileError("");
  }

  function changeOpen(next: boolean) {
    if (busy && !next) return;
    setOpen(next);
    if (!next) {
      clearFeedback();
      setRenaming(false);
      setPreviewId(undefined);
      setRemoveId(undefined);
    }
  }

  function chooseFile(id?: number) {
    clearFeedback();
    setRemoveId(undefined);
    replaceId.current = id;
    fileInput.current?.click();
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || !canManage || busy) return;
    if (file.size > maxFileSize) {
      setFileError("Choose a file of up to 10 MB.");
      return;
    }
    change.mutate({ kind: "upload", file, replaceId: replaceId.current });
  }

  function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || busy) return;
    const values = new FormData(event.currentTarget);
    change.mutate({ kind: "rename", title: String(values.get("title")).trim() });
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <button type="button" className="portal-surface flex w-full max-w-sm items-center gap-3 p-4 text-left transition-colors hover:border-primary/30 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-[#0D7259]/10 text-[#0D7259]">
            <FolderOpen className="size-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold wrap-anywhere text-gray-900">{title}</span>
            {info.data && <span className="mt-0.5 block text-sm text-gray-600">{files.length} {files.length === 1 ? "file" : "files"}</span>}
          </span>
          <ChevronRight className="size-5 shrink-0 text-[#0D7259]" aria-hidden />
        </button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)] max-w-3xl min-w-0 rounded-xl">
        {preview ? (
          <>
            <div className="space-y-1.5 pr-7">
              <DialogTitle className="wrap-anywhere">{preview.name}</DialogTitle>
              <DialogDescription>File preview</DialogDescription>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setPreviewId(undefined)}><ArrowLeft aria-hidden /> Back to files</Button>
              <DownloadButton file={preview} source={source} />
            </div>
            <FilePreview key={`${preview.id}-${preview.updatedAt}`} file={preview} source={source} />
          </>
        ) : (
          <>
            <div className="space-y-1.5 pr-7">
              <DialogTitle className="wrap-anywhere">{title}</DialogTitle>
              <DialogDescription>View or download shared files.</DialogDescription>
            </div>

            {canManage && info.data && (
              <>
                <input ref={fileInput} type="file" accept={acceptedFiles} hidden onChange={onFileChange} />
                {renaming ? (
                  <form onSubmit={rename} className="space-y-2 rounded-lg border p-3">
                    <Label htmlFor="general-info-title">Box name</Label>
                    <Input id="general-info-title" name="title" required maxLength={120} defaultValue={title} />
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" size="sm" disabled={busy}>Save name</Button>
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setRenaming(false); clearFeedback(); }}>Cancel</Button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" disabled={busy} onClick={() => chooseFile()}><Upload aria-hidden /> Upload file</Button>
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { clearFeedback(); setRemoveId(undefined); setRenaming(true); }}><Pencil aria-hidden /> Rename box</Button>
                    </div>
                    <p className="text-xs text-gray-500">PDF, PNG, JPEG, WebP, TXT, or CSV up to 10 MB.</p>
                  </div>
                )}
              </>
            )}

            {busy && <p className="text-sm text-gray-600" role="status">Saving…</p>}
            {feedback && <p className="text-sm text-[#0D7259]" role="status">{feedback}</p>}
            {(fileError || change.isError) && <p className="text-sm text-red-700" role="alert">{fileError || change.error?.message}</p>}
            {info.isPending && <p className="text-sm text-gray-500" role="status">Loading files…</p>}
            {info.isError && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600" role="status">
                Couldn’t load files.
                <Button type="button" size="sm" variant="outline" onClick={() => void info.refetch()}>Retry</Button>
              </div>
            )}
            {info.isSuccess && files.length === 0 && <p className="text-sm text-gray-500">No files yet.</p>}
            {files.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {files.map(file => (
                  <li key={file.id} className="space-y-2 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <FileText className="size-4 shrink-0 text-[#0D7259]" aria-hidden />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium wrap-anywhere">{file.name}</span>
                          <span className="block text-xs text-gray-500">{fileSize(file.size)}</span>
                        </span>
                      </span>
                      <div className="flex flex-wrap gap-1">
                        <Button type="button" size="sm" variant="outline" aria-label={`View ${file.name}`} onClick={() => setPreviewId(file.id)}>View</Button>
                        <DownloadButton file={file} source={source} />
                      </div>
                    </div>
                    {canManage && !renaming && (
                      removeId === file.id ? (
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span>Remove this file?</span>
                          <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => change.mutate({ kind: "remove", id: file.id })}>Confirm removal</Button>
                          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setRemoveId(undefined); clearFeedback(); }}>Cancel</Button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          <Button type="button" size="sm" variant="ghost" disabled={busy} aria-label={`Replace ${file.name}`} onClick={() => chooseFile(file.id)}>Replace</Button>
                          <Button type="button" size="sm" variant="ghost" className="text-red-700" disabled={busy} aria-label={`Remove ${file.name}`} onClick={() => { clearFeedback(); setRemoveId(file.id); }}><Trash2 aria-hidden /> Remove</Button>
                        </div>
                      )
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
