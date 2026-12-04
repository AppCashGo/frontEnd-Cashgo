import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, Download, FileText, RefreshCw } from "lucide-react";
import { AppButton } from "@/shared/components/ui/AppButton";
import {
  downloadAlanubeSandboxInvoice,
  downloadSandboxCreditNote,
} from "../services/alanube-connection-api";
import { readSandboxPdf } from "../utils/read-sandbox-pdf";
import styles from "./SandboxPdfPreview.module.css";

export type SandboxPreviewDocument = { number: string; noteId?: number };

export function SandboxPdfPreview({
  businessId,
  saleId,
  document,
  english,
  onBack,
}: {
  businessId: string;
  saleId: number;
  document: SandboxPreviewDocument;
  english: boolean;
  onBack: () => void;
}) {
  const [url, setUrl] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const { number, noteId } = document;
  const query = useQuery({
    queryKey: ["alanube-sandbox-pdf", businessId, saleId, noteId ?? null, number],
    queryFn: async () => {
      const { blob } = noteId === undefined
        ? await downloadAlanubeSandboxInvoice(businessId, saleId)
        : await downloadSandboxCreditNote(businessId, saleId, noteId);
      return readSandboxPdf(blob, number);
    },
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest" });
  }, []);

  useEffect(() => {
    if (!query.data) return;
    const nextUrl = URL.createObjectURL(query.data);
    setUrl(nextUrl);

    return () => URL.revokeObjectURL(nextUrl);
  }, [query.data]);

  const type = noteId === undefined
    ? (english ? "Invoice" : "Factura")
    : (english ? "Credit note" : "Nota crédito");
  const title = `${type} ${number}`;

  return (
    <section aria-labelledby="sandbox-pdf-heading" className={styles.preview}>
      <header className={styles.header}>
        <AppButton size="sm" variant="secondary" onClick={onBack} startIcon={<ArrowLeft aria-hidden="true" />}>
          {english ? "Back to details" : "Volver al detalle"}
        </AppButton>
        <h2 id="sandbox-pdf-heading" ref={heading} tabIndex={-1}>
          <FileText aria-hidden="true" /> {title}
        </h2>
        {url && (
          <div className={styles.actions}>
            <a href={url} target="_blank" rel="noopener noreferrer">
              {english ? "Open in another tab" : "Abrir en otra pestaña"} <ArrowUpRight aria-hidden="true" />
            </a>
            <a download={`${number}.pdf`} href={url}>
              <Download aria-hidden="true" /> {english ? "Download PDF" : "Descargar PDF"}
            </a>
          </div>
        )}
      </header>

      {query.isPending || (query.data && !url) ? (
        <div className={styles.loading} role="status">
          {english ? "Loading PDF…" : "Cargando PDF…"}
        </div>
      ) : query.isError || !query.data ? (
        <div className={styles.feedback} role="alert">
          <p>{english
            ? "Could not display this PDF. You can still download the ZIP from the document details."
            : "No pudimos mostrar este PDF. Puedes descargar el ZIP desde el detalle del documento."}</p>
          {query.isError && (
            <AppButton size="sm" variant="secondary" onClick={() => void query.refetch()} startIcon={<RefreshCw aria-hidden="true" />}>
              {english ? "Retry" : "Reintentar"}
            </AppButton>
          )}
        </div>
      ) : (
        <iframe className={styles.frame} src={url} title={title} />
      )}
    </section>
  );
}
