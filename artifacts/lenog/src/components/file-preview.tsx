import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { phoneKind } from "@/lib/phone-app";

export type StoredFile = { id: number; name: string; contentType: string; size: number; updatedAt: string };

/** Where a page's files come from: their address, and their content as text. */
export type FileSource = {
  url: (id: number, download?: boolean) => string;
  text: (id: number, signal: AbortSignal) => Promise<string>;
};

export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

export function DownloadButton({ file, source }: { file: StoredFile; source: FileSource }) {
  return (
    <Button asChild size="sm" variant="ghost">
      <a href={source.url(file.id, true)} download={file.name} aria-label={`Download ${file.name}`}><Download className="size-4" aria-hidden /> Download</a>
    </Button>
  );
}

export function FilePreview({ file, source }: { file: StoredFile; source: FileSource }) {
  const url = source.url(file.id);
  if (file.contentType.startsWith("image/")) {
    return <img src={url} alt={file.name} className="mx-auto max-h-[55vh] max-w-full rounded-md object-contain" />;
  }
  if (file.contentType.startsWith("text/")) return <TextPreview file={file} source={source} />;
  // Android cannot show a PDF inside a page, and an iPhone shows only its first page.
  if (phoneKind() !== "other") {
    return <p className="rounded-md border bg-gray-50 p-4 text-sm text-gray-700">Phones can’t show a whole PDF here. Tap Download to read every page.</p>;
  }
  return <iframe src={url} title={file.name} className="h-[55vh] w-full rounded-md border" />;
}

function TextPreview({ file, source }: { file: StoredFile; source: FileSource }) {
  const text = useQuery({
    queryKey: ["stored-file-text", source.url(file.id), file.updatedAt],
    queryFn: ({ signal }) => source.text(file.id, signal),
    gcTime: 0,
  });
  if (text.isPending) return <p className="text-sm text-gray-500" role="status">Loading preview…</p>;
  if (text.isError) return <p className="text-sm text-red-700" role="alert">Couldn’t load the preview.</p>;
  return <pre tabIndex={0} className="max-h-[55vh] overflow-auto rounded-md border bg-gray-50 p-4 text-sm wrap-anywhere whitespace-pre-wrap">{text.data}</pre>;
}
