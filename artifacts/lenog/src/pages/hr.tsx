import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileText, RefreshCw, Trash2, Upload } from "lucide-react";
import { format } from "date-fns";
import {
  deleteHrDocument, getGetHrDocumentContentUrl, getHrDocumentContent, getListHrDocumentsQueryKey,
  replaceHrDocument, uploadHrDocument, useListHrDocuments, type HrDocument, type HrSection,
} from "@workspace/api-client-react";
import { AccountLayout } from "@/components/account-layout";
import { DownloadButton, FilePreview, fileSize, type FileSource } from "@/components/file-preview";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { hrSectionName, hrSections } from "@/lib/hr-sections";
import { canManageHrDocuments } from "@/lib/roles";

const queryKey = getListHrDocumentsQueryKey();
const acceptedFiles = ".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv";
const maxFileSize = 25 * 1024 * 1024;
const shortList = 6;
const source: FileSource = {
  url: (id, download) => getGetHrDocumentContentUrl(id, download ? { download: "1" } : undefined),
  text: async (id, signal) => (await getHrDocumentContent(id, undefined, { signal, responseType: "blob" })).text(),
};

export default function HrPage() {
  return (
    <AccountLayout eyebrow="Lenog PORTAL" title="HR" description="The Employee Handbook, memos and policies for every employee.">
      {profile => <HrDocuments canManage={canManageHrDocuments(profile)} />}
    </AccountLayout>
  );
}

function HrDocuments({ canManage }: { canManage: boolean }) {
  const documents = useListHrDocuments({ query: { queryKey, refetchInterval: 30_000 } });
  // The file stays set while the window closes, so it does not empty first.
  const [previewId, setPreviewId] = useState<number>();
  const [previewOpen, setPreviewOpen] = useState(false);
  const files = documents.data?.files ?? [];
  const preview = files.find(file => file.id === previewId);

  // The home page buttons open this page at one section, such as /hr#policies.
  const loaded = !documents.isPending;
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (loaded && hrSections.some(section => section.id === id)) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, [loaded]);

  return (
    <>
      {documents.isError && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-gray-600" role="alert">
          Couldn’t load the HR documents.
          <Button type="button" size="sm" variant="outline" onClick={() => void documents.refetch()}>Retry</Button>
        </div>
      )}
      <div className="max-w-4xl space-y-5">
        {hrSections.map(section => (
          <SectionFiles key={section.id} section={section} canManage={canManage} ready={documents.isSuccess} loading={documents.isPending}
            files={files.filter(file => file.section === section.id)} onView={id => { setPreviewId(id); setPreviewOpen(true); }} />
        ))}
      </div>
      <Dialog open={previewOpen && !!preview} onOpenChange={setPreviewOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-3xl min-w-0 rounded-xl">
          {preview && (
            <>
              <div className="space-y-1.5 pr-7">
                <DialogTitle className="wrap-anywhere">{preview.name}</DialogTitle>
                <DialogDescription>{hrSectionName(preview.section)}</DialogDescription>
              </div>
              <div><DownloadButton file={preview} source={source} /></div>
              <FilePreview key={`${preview.id}-${preview.updatedAt}`} file={preview} source={source} />
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

type Result = { done: string; failed: string[] };

function SectionFiles({ section, files, canManage, ready, loading, onView }: {
  section: (typeof hrSections)[number];
  files: HrDocument[];
  canManage: boolean;
  ready: boolean;
  loading: boolean;
  onView: (id: number) => void;
}) {
  const queryClient = useQueryClient();
  const addInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replaceId = useRef<number | undefined>(undefined);
  const [removeId, setRemoveId] = useState<number>();
  const [showAll, setShowAll] = useState(false);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState<Result>();
  const { id, name, description, icon: Icon } = section;

  // One file at a time, so one bad file never stops the others and the person sees which one failed.
  const upload = useMutation({
    mutationFn: async ({ chosen, replacing }: { chosen: File[]; replacing?: number }): Promise<Result> => {
      const failed: string[] = [];
      for (const [index, file] of chosen.entries()) {
        setProgress(chosen.length === 1 ? `Uploading ${file.name}…` : `Uploading ${index + 1} of ${chosen.length}: ${file.name}…`);
        try {
          if (file.size > maxFileSize) throw new Error("Choose a file of up to 25 MB.");
          if (replacing === undefined) await uploadHrDocument(file, { section: id, name: file.name });
          else await replaceHrDocument(replacing, file, { name: file.name });
        } catch (error) {
          failed.push(`${file.name}: ${error instanceof Error ? error.message : "Upload failed."}`);
        }
      }
      const saved = chosen.length - failed.length;
      return { failed, done: !saved ? "" : replacing !== undefined ? "File replaced." : saved === 1 ? "1 file uploaded." : `${saved} files uploaded.` };
    },
    onSuccess: setResult,
    onSettled: () => { setProgress(""); return queryClient.invalidateQueries({ queryKey }); },
  });
  const remove = useMutation({
    mutationFn: (fileId: number) => deleteHrDocument(fileId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
      setRemoveId(undefined);
      setResult({ done: "File removed.", failed: [] });
    },
    onError: (error: Error) => setResult({ done: "", failed: [error.message] }),
  });
  const busy = upload.isPending || remove.isPending;

  function choose(input: HTMLInputElement | null, replacing?: number) {
    setResult(undefined);
    setRemoveId(undefined);
    replaceId.current = replacing;
    input?.click();
  }

  function onChosen(event: ChangeEvent<HTMLInputElement>, replacing?: number) {
    const chosen = [...event.currentTarget.files ?? []];
    event.currentTarget.value = "";
    if (chosen.length && canManage && !busy) upload.mutate({ chosen, replacing });
  }

  const shown = showAll ? files : files.slice(0, shortList);
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="portal-surface scroll-mt-20 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-[#0D7259]/10 text-[#0D7259]"><Icon className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1 basis-48">
          <h2 id={`${id}-heading`} className="font-bold text-foreground">{name}</h2>
          <p className="text-sm text-gray-600">{description}</p>
        </div>
        {canManage && ready && (
          <>
            <input ref={addInput} type="file" accept={acceptedFiles} multiple hidden aria-label={`Files for ${name}`} onChange={event => onChosen(event)} />
            <input ref={replaceInput} type="file" accept={acceptedFiles} hidden aria-label={`Replacement file for ${name}`} onChange={event => onChosen(event, replaceId.current)} />
            <Button type="button" size="sm" className="h-10" disabled={busy} aria-label={`Upload files to ${name}`} onClick={() => choose(addInput.current)}><Upload className="size-4" aria-hidden /> Upload files</Button>
          </>
        )}
      </div>
      {canManage && ready && <p className="mt-2 text-xs text-gray-500">You can choose several files at once. PDF, PNG, JPEG, WebP, TXT, or CSV, up to 25 MB each.</p>}

      {progress && <p className="mt-3 text-sm wrap-anywhere text-gray-600" role="status">{progress}</p>}
      {!busy && result?.done && <p className="mt-3 text-sm text-[#0D7259]" role="status">{result.done}</p>}
      {!busy && !!result?.failed.length && (
        <ul className="mt-3 space-y-1 text-sm wrap-anywhere text-red-700" role="alert">{result.failed.map(message => <li key={message}>{message}</li>)}</ul>
      )}

      {loading && <p className="mt-3 text-sm text-gray-500" role="status">Loading files…</p>}
      {ready && !files.length && <p className="mt-3 text-sm text-gray-500">{canManage ? "No files yet. Upload the first one." : "HR has not added any files here yet."}</p>}
      {files.length > 0 && (
        <ul className="mt-4 divide-y rounded-lg border">
          {shown.map(file => (
            <li key={file.id} className="space-y-2 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <FileText className="size-4 shrink-0 text-[#0D7259]" aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium wrap-anywhere">{file.name}</span>
                    <span className="block text-xs text-gray-500">{format(new Date(file.updatedAt), "d MMM yyyy")}, {fileSize(file.size)}</span>
                  </span>
                </span>
                <span className="flex flex-wrap gap-1">
                  <Button type="button" size="sm" variant="outline" aria-label={`View ${file.name}`} onClick={() => onView(file.id)}>View</Button>
                  <DownloadButton file={file} source={source} />
                  {canManage && (
                    <>
                      <Button type="button" size="sm" variant="ghost" disabled={busy} aria-label={`Replace ${file.name}`} onClick={() => choose(replaceInput.current, file.id)}><RefreshCw className="size-4" aria-hidden /> Replace</Button>
                      <Button type="button" size="sm" variant="ghost" className="text-red-700" disabled={busy} aria-label={`Remove ${file.name}`}
                        onClick={() => { setResult(undefined); setRemoveId(file.id); }}><Trash2 className="size-4" aria-hidden /> Remove</Button>
                    </>
                  )}
                </span>
              </div>
              {canManage && removeId === file.id && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span>Remove this file for everyone?</span>
                  <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => remove.mutate(file.id)}>Confirm removal</Button>
                  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setRemoveId(undefined)}>Cancel</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {files.length > shortList && (
        <Button type="button" variant="ghost" size="sm" className="mt-2 text-[#0D7259]" aria-expanded={showAll} onClick={() => setShowAll(value => !value)}>
          {showAll ? "Show fewer" : `Show all ${files.length} files`}
        </Button>
      )}
    </section>
  );
}
